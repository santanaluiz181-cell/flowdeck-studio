import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { assertWithinCreditLimit, CreditLimitExceededError } from "../src/backends/credit-guard.js";
import { JobStore } from "../src/jobs.js";
import { LibraryStore } from "../src/library.js";
import { MockBackend } from "../src/backends/mock.js";
import { createAppContext } from "../src/context.js";
import { runGenerateImage } from "../src/tools/generate-image.js";
import { runGenerateVideo } from "../src/tools/generate-video.js";
import { runJob } from "../src/tools/job.js";
import { detectChallengeText } from "../src/backends/flow/challenge.js";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("credit guard (mutation-sensitive)", () => {
  it("accepts quotes at or below max_credits", () => {
    expect(assertWithinCreditLimit(0, 5, "img")).toBe(0);
    expect(assertWithinCreditLimit(5, 5, "img")).toBe(5);
    expect(assertWithinCreditLimit(19, 20, "video")).toBe(19);
  });

  it("rejects quotes above max_credits with CreditLimitExceededError", () => {
    expect(() => assertWithinCreditLimit(6, 5, "img")).toThrow(CreditLimitExceededError);
    expect(() => assertWithinCreditLimit(21, 20, "video")).toThrow(CreditLimitExceededError);
    expect(() => assertWithinCreditLimit(1, 0, "free")).toThrow(CreditLimitExceededError);
  });

  it("rejects missing, NaN, or negative quotes", () => {
    expect(() => assertWithinCreditLimit(null, 10)).toThrow();
    expect(() => assertWithinCreditLimit(undefined, 10)).toThrow();
    expect(() => assertWithinCreditLimit(Number.NaN, 10)).toThrow();
    expect(() => assertWithinCreditLimit(-1, 10)).toThrow();
  });
});

describe("JobStore concurrency & persistence", () => {
  it("survives concurrent creates and updates without corrupting jobs.json", async () => {
    const dir = makeTempDir("gemflow-jobs-");
    const file = path.join(dir, "jobs.json");
    const store = new JobStore(file);

    const created = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        store.create({
          kind: "video",
          backend: "mock",
          prompt: `prompt-${i}`,
          aspect: "16:9",
        }),
      ),
    );

    await Promise.all(
      created.map((job, i) =>
        store.update(job.id, {
          status: i % 2 === 0 ? "done" : "running",
          progressPct: i % 2 === 0 ? 100 : 40,
          message: `updated-${i}`,
        }),
      ),
    );

    const reloaded = new JobStore(file);
    const list = await reloaded.list(50);
    expect(list).toHaveLength(12);
    expect(list.filter((j) => j.status === "done")).toHaveLength(6);
    expect(list.filter((j) => j.status === "running")).toHaveLength(6);
  });
});

describe("LibraryStore & path traversal defense", () => {
  it("saves drafts, reads chunks, paginates, and rejects traversal IDs", async () => {
    const dir = makeTempDir("gemflow-lib-");
    const lib = new LibraryStore(path.join(dir, "library.json"), path.join(dir, "outputs"));
    const mock = new MockBackend();
    const drafts = await mock.generateImages({
      prompt: "neon skyline",
      count: 2,
      aspect: "16:9",
      maxCredits: 5,
    });

    const a = await lib.add("neon skyline", "mock", drafts[0]);
    const b = await lib.add("neon skyline", "mock", drafts[1]);
    expect(fs.existsSync(a.path)).toBe(true);
    expect(fs.existsSync(b.path)).toBe(true);

    const page1 = await lib.list(1);
    expect(page1.total).toBe(2);
    expect(page1.items).toHaveLength(1);
    expect(page1.nextCursor).toBe("1");

    const chunk = await lib.readChunk(a.id, 0, 128);
    expect(chunk.totalBytes).toBeGreaterThan(0);
    expect(Buffer.from(chunk.base64, "base64").length).toBe(chunk.length);

    expect(await lib.get("../secret")).toBeUndefined();
    await expect(lib.readChunk("../secret")).rejects.toThrow();
    expect(await lib.delete(a.id)).toBe(true);
    expect(fs.existsSync(a.path)).toBe(false);
  });
});

describe("tool input validation & mock end-to-end", () => {
  it("rejects empty prompt and out-of-range count", async () => {
    const dir = makeTempDir("gemflow-val-");
    const ctx = createAppContext({ homeDir: dir });

    await expect(
      runGenerateImage(ctx, { prompt: "   ", count: 2, backend: "mock" }),
    ).rejects.toThrow();
    await expect(
      runGenerateImage(ctx, { prompt: "ok", count: 0, backend: "mock" }),
    ).rejects.toThrow();
    await expect(
      runGenerateImage(ctx, { prompt: "ok", count: 5, backend: "mock" }),
    ).rejects.toThrow();
  });

  it("generates mock images and async mock video through job polling", async () => {
    const dir = makeTempDir("gemflow-e2e-");
    const ctx = createAppContext({ homeDir: dir });

    const imgRes = await runGenerateImage(ctx, {
      prompt: "cyberpunk street market in rain",
      count: 2,
      aspect: "1:1",
      backend: "mock",
    });
    expect(imgRes.structuredContent.kind).toBe("gallery");
    expect(imgRes.structuredContent.items).toHaveLength(2);
    for (const item of imgRes.structuredContent.items) {
      expect(fs.existsSync(item.path)).toBe(true);
      expect(item.thumbDataUri.length).toBeLessThan(60 * 1024);
    }

    const vidStart = await runGenerateVideo(ctx, {
      prompt: "slow drone pan over misty mountains",
      aspect: "16:9",
      duration: 5,
      backend: "mock",
    });
    expect(vidStart.structuredContent.kind).toBe("job");
    const jobId = vidStart.structuredContent.job.id;

    const vidDone = await runJob(ctx, { job_id: jobId, wait_seconds: 10 });
    expect(vidDone.structuredContent.job.status).toBe("done");
    expect(vidDone.structuredContent.items).toHaveLength(1);
    expect(fs.existsSync(vidDone.structuredContent.items[0].path)).toBe(true);
  });
});

describe("challenge detector", () => {
  it("flags visible verification text and ignores clean pages", () => {
    expect(detectChallengeText("Welcome to Google Flow studio", "https://flow.google.com/").detected).toBe(false);
    expect(detectChallengeText("Please verify you are human to continue", "https://flow.google.com/").detected).toBe(true);
    expect(detectChallengeText("", "https://accounts.google.com/v3/signin/challenge/pwd").detected).toBe(true);
  });
});
