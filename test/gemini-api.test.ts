import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import {
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_GEMINI_VIDEO_MODEL,
  GeminiApiBackend,
  sanitizeApiError,
  validateOmniDuration,
  type GenAIClientLike,
} from "../src/backends/gemini-api.js";

const TINY_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const TINY_MP4 = Buffer.from("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", "latin1");

const tmpDirs: string[] = [];

function makeTempFile(name: string, content: Buffer): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flowdeck-gemini-"));
  tmpDirs.push(dir);
  const full = path.join(dir, name);
  fs.writeFileSync(full, content);
  return full;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("GeminiApiBackend (Phase 3)", () => {
  it("reports unavailable when GEMINI_API_KEY is missing and available when set", async () => {
    const noKey = new GeminiApiBackend(loadConfig({ homeDir: os.tmpdir(), geminiApiKey: "" }));
    expect(await noKey.checkStatus()).toMatchObject({
      backend: "gemini_api",
      available: false,
      loggedIn: false,
    });

    const withKey = new GeminiApiBackend(
      loadConfig({ homeDir: os.tmpdir(), geminiApiKey: "AIzaFakeKey1234567890123456789012" }),
    );
    expect(await withKey.checkStatus()).toMatchObject({
      backend: "gemini_api",
      available: true,
      loggedIn: true,
      plan: "Gemini API (pay-as-you-go)",
    });
  });

  it("rejects calls when GEMINI_API_KEY is missing", async () => {
    const backend = new GeminiApiBackend(loadConfig({ homeDir: os.tmpdir(), geminiApiKey: "" }));
    await expect(
      backend.generateImages({ prompt: "test", count: 1, aspect: "16:9", maxCredits: 5 }),
    ).rejects.toThrow(/GEMINI_API_KEY/);
    await expect(
      backend.generateVideo({ prompt: "test", aspect: "16:9", maxCredits: 20 }),
    ).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it("generates multiple images with reference image and steps fallback", async () => {
    const refPath = makeTempFile("ref.png", TINY_PNG);
    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        output_image: { data: TINY_PNG.toString("base64"), mime_type: "image/png" },
      })
      .mockResolvedValueOnce({
        steps: [
          {
            type: "model_output",
            content: [{ type: "image", data: TINY_PNG.toString("base64"), mime_type: "image/png" }],
          },
        ],
      });

    const mockClient: GenAIClientLike = {
      interactions: { create: createMock, get: vi.fn() },
      files: { upload: vi.fn(), get: vi.fn() },
    };

    const backend = new GeminiApiBackend(
      loadConfig({ homeDir: os.tmpdir(), geminiApiKey: "test-key-123456" }),
      { clientFactory: () => mockClient },
    );

    const drafts = await backend.generateImages({
      prompt: "Concrete courtyard",
      count: 2,
      aspect: "16:9",
      referenceImages: [refPath],
      maxCredits: 5,
    });

    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({
      kind: "image",
      ext: ".png",
      mimeType: "image/png",
      model: DEFAULT_GEMINI_IMAGE_MODEL,
      aspect: "16:9",
      creditsUsed: 0,
    });
    expect(drafts[0].thumbDataUri.startsWith("data:image/png;base64,")).toBe(true);
    expect(createMock).toHaveBeenCalledTimes(2);
    const firstCall = createMock.mock.calls[0][0];
    expect(firstCall.model).toBe(DEFAULT_GEMINI_IMAGE_MODEL);
    expect(Array.isArray(firstCall.input)).toBe(true);
    expect(firstCall.input[0].type).toBe("image");
    expect(firstCall.input[1]).toEqual({ type: "text", text: "Concrete courtyard" });
    expect("max_output_tokens" in firstCall).toBe(false);
  });

  it("uploads start/end frames, calls Omni 1.2 Flash, downloads video via URI with api key header, and emits progress", async () => {
    const startPath = makeTempFile("start.png", TINY_PNG);
    const endPath = makeTempFile("end.png", TINY_PNG);
    const apiKey = "AIzaTestKey12345678901234567890123";

    const uploadMock = vi
      .fn()
      .mockResolvedValueOnce({ name: "files/start1", uri: "https://generativelanguage.googleapis.com/files/start1", mimeType: "image/png", state: "PROCESSING" })
      .mockResolvedValueOnce({ name: "files/end1", uri: "https://generativelanguage.googleapis.com/files/end1", mimeType: "image/png", state: "ACTIVE" });
    const getFileMock = vi.fn().mockResolvedValueOnce({
      name: "files/start1",
      uri: "https://generativelanguage.googleapis.com/files/start1",
      mimeType: "image/png",
      state: "ACTIVE",
    });
    const createMock = vi.fn().mockResolvedValueOnce({
      id: "v1_test",
      output_video: { uri: "https://generativelanguage.googleapis.com/v1beta/files/out1:download", mime_type: "video/mp4" },
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(TINY_MP4, { status: 200, headers: { "content-type": "video/mp4" } }),
    );

    const mockClient: GenAIClientLike = {
      interactions: { create: createMock, get: vi.fn() },
      files: { upload: uploadMock, get: getFileMock },
    };

    const progressPcts: number[] = [];
    const backend = new GeminiApiBackend(
      loadConfig({ homeDir: os.tmpdir(), geminiApiKey: apiKey }),
      { clientFactory: () => mockClient, fetchFn: fetchMock, pollIntervalMs: 1 },
    );

    const draft = await backend.generateVideo(
      {
        prompt: "Camera glides from dawn to dusk",
        startFrame: startPath,
        endFrame: endPath,
        aspect: "16:9",
        durationSec: 8,
        maxCredits: 20,
      },
      (u) => {
        if (typeof u.progressPct === "number") progressPcts.push(u.progressPct);
      },
    );

    expect(draft).toMatchObject({
      kind: "video",
      ext: ".mp4",
      mimeType: "video/mp4",
      model: DEFAULT_GEMINI_VIDEO_MODEL,
      durationSec: 8,
      creditsUsed: 0,
    });
    expect(uploadMock).toHaveBeenCalledTimes(2);
    expect(getFileMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/files/out1:download",
      { headers: { "x-goog-api-key": apiKey } },
    );
    expect(progressPcts).toEqual([10, 50, 85]);
    const callArg = createMock.mock.calls[0][0];
    expect(callArg.response_format).toEqual({
      type: "video",
      delivery: "uri",
      aspect_ratio: "16:9",
      duration: "8s",
      resolution: "720p",
    });
  });

  it("enforces Omni duration bounds and rejects empty responses", async () => {
    expect(validateOmniDuration(undefined, false)).toBe(6);
    expect(validateOmniDuration(15, false)).toBe(15);
    expect(() => validateOmniDuration(12, true)).toThrow(/3–10 seconds/);
    expect(() => validateOmniDuration(2, false)).toThrow(/3–15 seconds/);
    expect(() => validateOmniDuration(6.5, false)).toThrow(/integer/);

    const emptyClient: GenAIClientLike = {
      interactions: { create: vi.fn().mockResolvedValue({}), get: vi.fn() },
      files: { upload: vi.fn(), get: vi.fn() },
    };
    const backend = new GeminiApiBackend(
      loadConfig({ homeDir: os.tmpdir(), geminiApiKey: "test-key-abcdef" }),
      { clientFactory: () => emptyClient },
    );

    await expect(
      backend.generateImages({ prompt: "empty", count: 1, aspect: "1:1", maxCredits: 5 }),
    ).rejects.toThrow(/no image output/i);
    await expect(
      backend.generateVideo({ prompt: "empty", aspect: "16:9", maxCredits: 20 }),
    ).rejects.toThrow(/no video output/i);
  });

  it("redacts API keys, bearer tokens, and query secrets from error messages", () => {
    const raw =
      "Request failed for https://example.com/v1?key=secret123&api_key=abc with Bearer tok_999 and AIzaSyD1234567890123456789012345 and AQ.AbcDef123456789012345 and my-active-secret";
    const clean = sanitizeApiError(new Error(raw), "my-active-secret");
    expect(clean).not.toContain("secret123");
    expect(clean).not.toContain("tok_999");
    expect(clean).not.toContain("AIzaSyD1234567890123456789012345");
    expect(clean).not.toContain("AQ.AbcDef123456789012345");
    expect(clean).not.toContain("my-active-secret");
    expect(clean).toContain("[REDACTED_KEY]");
    expect(clean).toContain("[REDACTED_TOKEN]");
  });
});
