import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import {
  aspectToDimensions,
  type BackendSessionStatus,
  type GenerateImageRequest,
  type GenerateVideoRequest,
  type GeneratedMediaDraft,
  type GenerationBackend,
  type VideoProgressUpdate,
} from "./types.js";
import { buildImageThumbDataUri, detectMediaFormat, fallbackVideoThumb } from "./media-format.js";
import type { FlowDeckConfig } from "../config.js";

export const DEFAULT_GEMINI_IMAGE_MODEL = "gemini-nano-banana-3";
export const DEFAULT_GEMINI_VIDEO_MODEL = "gemini-omni-1.2-flash";

const IMAGE_TIMEOUT_MS = 300_000;
const VIDEO_TIMEOUT_MS = 600_000;

export interface InteractionStepContent {
  type?: string;
  data?: string;
  uri?: string;
  mime_type?: string;
  text?: string;
}

export interface InteractionResponseLike {
  id?: string;
  status?: string;
  output_image?: { data?: string; uri?: string; mime_type?: string } | null;
  output_video?: { data?: string; uri?: string; mime_type?: string } | null;
  steps?: Array<{ type?: string; content?: InteractionStepContent[] }>;
}

export interface UploadedFileLike {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: string;
}

export interface GenAIClientLike {
  interactions: {
    create(params: Record<string, unknown>): Promise<InteractionResponseLike>;
    get(id: string): Promise<InteractionResponseLike>;
  };
  files: {
    upload(params: { file: string; config?: { mimeType?: string } }): Promise<UploadedFileLike>;
    get(params: { name: string }): Promise<UploadedFileLike>;
  };
}

export interface GeminiApiBackendOptions {
  clientFactory?: (apiKey: string, timeoutMs: number) => GenAIClientLike;
  fetchFn?: typeof fetch;
  pollIntervalMs?: number;
}

export function sanitizeApiError(err: unknown, apiKey?: string): string {
  let text = err instanceof Error ? err.message : String(err);
  if (apiKey && apiKey.length >= 6) {
    text = text.split(apiKey).join("[REDACTED_KEY]");
  }
  text = text.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]");
  text = text.replace(/AQ\.[0-9A-Za-z_-]{16,}/g, "[REDACTED_KEY]");
  text = text.replace(/Bearer\s+[A-Za-z0-9_.-]+/gi, "Bearer [REDACTED_TOKEN]");
  text = text.replace(
    /([?&](?:key|api_key|apiKey|access_token)=)[^&\s"'<>()]+/g,
    "$1[REDACTED]",
  );
  text = text.replace(/\s+/g, " ").trim();
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

export function validateOmniDuration(
  durationSec: number | undefined,
  hasBothFrames: boolean,
): number {
  const chosen = durationSec ?? 6;
  if (!Number.isInteger(chosen)) {
    throw new Error(`Invalid video duration (${chosen}). Must be an integer between 3 and 15 seconds.`);
  }
  const maxAllowed = hasBothFrames ? 10 : 15;
  if (chosen < 3 || chosen > maxAllowed) {
    const scope = hasBothFrames ? "3–10 seconds when using both start and end frames" : "3–15 seconds";
    throw new Error(`Invalid video duration (${chosen}s). Gemini Omni 1.2 Flash supports ${scope}.`);
  }
  return chosen;
}

function defaultClientFactory(apiKey: string, timeoutMs: number): GenAIClientLike {
  const sdk = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta", timeout: timeoutMs },
  });
  return {
    interactions: {
      create: (params) =>
        sdk.interactions.create(
          params as unknown as Parameters<typeof sdk.interactions.create>[0],
        ) as Promise<InteractionResponseLike>,
      get: (id) => sdk.interactions.get(id) as Promise<InteractionResponseLike>,
    },
    files: {
      upload: (params) => sdk.files.upload(params) as Promise<UploadedFileLike>,
      get: (params) => sdk.files.get(params) as Promise<UploadedFileLike>,
    },
  };
}

function extractImageFromInteraction(
  resp: InteractionResponseLike,
): { data: string; mimeType?: string } | null {
  if (resp.output_image?.data) {
    return { data: resp.output_image.data, mimeType: resp.output_image.mime_type };
  }
  for (const step of resp.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const item of step.content ?? []) {
      if (item.type === "image" && item.data) {
        return { data: item.data, mimeType: item.mime_type };
      }
    }
  }
  return null;
}

function extractVideoFromInteraction(
  resp: InteractionResponseLike,
): { data?: string; uri?: string; mimeType?: string } | null {
  if (resp.output_video?.data || resp.output_video?.uri) {
    return {
      data: resp.output_video.data,
      uri: resp.output_video.uri,
      mimeType: resp.output_video.mime_type,
    };
  }
  for (const step of resp.steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const item of step.content ?? []) {
      if (item.type === "video" && (item.data || item.uri)) {
        return { data: item.data, uri: item.uri, mimeType: item.mime_type };
      }
    }
  }
  return null;
}

/**
 * Official Gemini API backend using @google/genai >= 3.8.0 (Interactions API v1beta).
 * Image default: gemini-nano-banana-3 | Video default: gemini-omni-1.2-flash.
 */
export class GeminiApiBackend implements GenerationBackend {
  readonly name = "gemini_api" as const;
  private readonly config: FlowDeckConfig;
  private readonly clientFactory: (apiKey: string, timeoutMs: number) => GenAIClientLike;
  private readonly fetchFn: typeof fetch;
  private readonly pollIntervalMs: number;

  constructor(config: FlowDeckConfig, options: GeminiApiBackendOptions = {}) {
    this.config = config;
    this.clientFactory = options.clientFactory ?? defaultClientFactory;
    this.fetchFn = options.fetchFn ?? fetch;
    this.pollIntervalMs = options.pollIntervalMs ?? 2000;
  }

  private requireApiKey(): string {
    const key = this.config.geminiApiKey?.trim();
    if (!key) {
      throw new Error("GEMINI_API_KEY is not set. Set it to use backend='gemini_api'.");
    }
    return key;
  }

  async checkStatus(): Promise<BackendSessionStatus> {
    if (!this.config.geminiApiKey?.trim()) {
      return {
        backend: "gemini_api",
        available: false,
        loggedIn: false,
        reason: "GEMINI_API_KEY não configurada no ambiente.",
      };
    }
    return {
      backend: "gemini_api",
      available: true,
      loggedIn: true,
      plan: "Gemini API (pay-as-you-go)",
      credits: null,
      reason: "GEMINI_API_KEY configurada (Nano Banana 3 + Omni 1.2 Flash).",
    };
  }

  private async uploadAndWait(
    client: GenAIClientLike,
    filePath: string,
    apiKey: string,
  ): Promise<{ uri: string; mimeType: string }> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Input media file not found: ${filePath}`);
    }
    const buf = await fs.promises.readFile(filePath);
    const detected = detectMediaFormat(buf);
    const mimeType = detected.mimeType === "application/octet-stream" ? "image/png" : detected.mimeType;
    let uploaded: UploadedFileLike;
    try {
      uploaded = await client.files.upload({ file: filePath, config: { mimeType } });
    } catch (err) {
      throw new Error(`Gemini Files upload failed: ${sanitizeApiError(err, apiKey)}`);
    }

    let current = uploaded;
    for (let attempt = 0; attempt < 30 && current.state === "PROCESSING"; attempt++) {
      if (!current.name) break;
      await new Promise((r) => setTimeout(r, this.pollIntervalMs));
      current = await client.files.get({ name: current.name });
    }
    if (current.state === "FAILED") {
      throw new Error(`Gemini Files processing failed for ${filePath}.`);
    }
    if (!current.uri) {
      throw new Error(`Gemini Files upload returned no URI for ${filePath}.`);
    }
    return { uri: current.uri, mimeType: current.mimeType ?? mimeType };
  }

  async generateImages(req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    const apiKey = this.requireApiKey();
    const model = req.model?.trim() || DEFAULT_GEMINI_IMAGE_MODEL;
    const client = this.clientFactory(apiKey, IMAGE_TIMEOUT_MS);

    let input: string | Array<Record<string, unknown>> = req.prompt;
    if (req.referenceImages && req.referenceImages.length > 0) {
      const parts: Array<Record<string, unknown>> = [];
      for (const refPath of req.referenceImages) {
        if (!fs.existsSync(refPath)) {
          throw new Error(`Reference image not found: ${refPath}`);
        }
        const refBuf = await fs.promises.readFile(refPath);
        const fmt = detectMediaFormat(refBuf);
        const mimeType = fmt.mimeType.startsWith("image/") ? fmt.mimeType : "image/png";
        parts.push({
          type: "image",
          mime_type: mimeType,
          data: refBuf.toString("base64"),
        });
      }
      parts.push({ type: "text", text: req.prompt });
      input = parts;
    }

    const count = Math.max(1, Math.min(4, req.count));
    const dims = aspectToDimensions(req.aspect, 1024);
    const drafts: GeneratedMediaDraft[] = [];

    for (let i = 0; i < count; i++) {
      let resp: InteractionResponseLike;
      try {
        resp = await client.interactions.create({
          model,
          input,
          response_modalities: ["image"],
          response_format: {
            type: "image",
            mime_type: "image/png",
            aspect_ratio: req.aspect,
            image_size: "2K",
          },
        });
      } catch (err) {
        throw new Error(`Gemini API image generation failed: ${sanitizeApiError(err, apiKey)}`);
      }

      const img = extractImageFromInteraction(resp);
      if (!img) {
        throw new Error(`Gemini API returned no image output for model '${model}'.`);
      }

      const buffer = Buffer.from(img.data, "base64");
      const fmt = detectMediaFormat(buffer);
      const ext = fmt.ext === ".bin" ? ".png" : fmt.ext;
      const mimeType = fmt.mimeType === "application/octet-stream" ? (img.mimeType ?? "image/png") : fmt.mimeType;

      drafts.push({
        kind: "image",
        buffer,
        ext,
        mimeType,
        model,
        aspect: req.aspect,
        width: dims.width,
        height: dims.height,
        creditsUsed: 0,
        thumbDataUri: buildImageThumbDataUri(buffer, mimeType, req.aspect, model.replace(/^gemini-/, "").toUpperCase()),
      });
    }

    return drafts;
  }

  async generateVideo(
    req: GenerateVideoRequest,
    onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    const apiKey = this.requireApiKey();
    const hasBothFrames = Boolean(req.startFrame && req.endFrame);
    const durationSec = validateOmniDuration(req.durationSec, hasBothFrames);
    const model = req.model?.trim() || DEFAULT_GEMINI_VIDEO_MODEL;
    const client = this.clientFactory(apiKey, VIDEO_TIMEOUT_MS);

    await onProgress?.({
      progressPct: 10,
      message: "Preparando mídia e enviando para Gemini Omni 1.2 Flash…",
    });

    const parts: Array<Record<string, unknown>> = [];
    if (req.startFrame) {
      const startFile = await this.uploadAndWait(client, req.startFrame, apiKey);
      parts.push({ type: "image", uri: startFile.uri, mime_type: startFile.mimeType });
    }
    if (req.endFrame) {
      const endFile = await this.uploadAndWait(client, req.endFrame, apiKey);
      parts.push({ type: "image", uri: endFile.uri, mime_type: endFile.mimeType });
    }

    let promptText = req.prompt.trim();
    const sep = /[.!?]$/.test(promptText) ? "" : ".";
    if (req.startFrame && req.endFrame) {
      promptText = `${promptText}${sep} Use the first image as the starting frame and the second image as the final frame.`;
    } else if (req.startFrame) {
      promptText = `${promptText}${sep} Use this image as the starting frame.`;
    } else if (req.endFrame) {
      promptText = `${promptText}${sep} Use this image as the final frame.`;
    }
    parts.push({ type: "text", text: promptText });

    await onProgress?.({
      progressPct: 50,
      message: `Renderizando vídeo (${durationSec}s, ${req.aspect}) via Gemini API…`,
    });

    let resp: InteractionResponseLike;
    try {
      resp = await client.interactions.create({
        model,
        input: parts,
        response_format: {
          type: "video",
          delivery: "uri",
          aspect_ratio: req.aspect,
          duration: `${durationSec}s`,
          resolution: "720p",
        },
      });
    } catch (err) {
      throw new Error(`Gemini API video generation failed: ${sanitizeApiError(err, apiKey)}`);
    }

    const vid = extractVideoFromInteraction(resp);
    if (!vid) {
      throw new Error(`Gemini API returned no video output for model '${model}'.`);
    }

    await onProgress?.({
      progressPct: 85,
      message: "Baixando vídeo da Gemini API…",
    });

    let buffer: Buffer;
    if (vid.data) {
      buffer = Buffer.from(vid.data, "base64");
    } else if (vid.uri) {
      let httpRes: Response;
      try {
        httpRes = await this.fetchFn(vid.uri, {
          headers: { "x-goog-api-key": apiKey },
        });
      } catch (err) {
        throw new Error(`Failed to download Gemini video: ${sanitizeApiError(err, apiKey)}`);
      }
      if (!httpRes.ok) {
        throw new Error(`Failed to download Gemini video: HTTP ${httpRes.status} ${httpRes.statusText}`);
      }
      buffer = Buffer.from(await httpRes.arrayBuffer());
    } else {
      throw new Error(`Gemini API returned empty video reference for model '${model}'.`);
    }

    const fmt = detectMediaFormat(buffer);
    const ext = fmt.ext === ".bin" ? ".mp4" : fmt.ext;
    const mimeType = fmt.mimeType === "application/octet-stream" ? (vid.mimeType ?? "video/mp4") : fmt.mimeType;
    const dims = aspectToDimensions(req.aspect, 720);

    return {
      kind: "video",
      buffer,
      ext,
      mimeType,
      model,
      aspect: req.aspect,
      width: dims.width,
      height: dims.height,
      durationSec,
      creditsUsed: 0,
      thumbDataUri: fallbackVideoThumb(req.aspect),
    };
  }
}
