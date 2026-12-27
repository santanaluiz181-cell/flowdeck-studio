export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const BACKEND_NAMES = ["flow", "gemini_api", "mock"] as const;
export type BackendName = (typeof BACKEND_NAMES)[number];
export type BackendChoice = BackendName | "auto";

export interface MediaItem {
  id: string;
  kind: "image" | "video";
  path: string;
  mimeType: string;
  prompt: string;
  backend: BackendName;
  model: string;
  aspect: AspectRatio;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  creditsUsed?: number;
  estimatedCostUsd?: number;
  /** Small preview data URI (kept well under 60 KB so tool results stay < 1 MiB). */
  thumbDataUri: string;
  durationSec?: number;
  note?: string;
}

export interface BackendSessionStatus {
  backend: BackendName;
  available: boolean;
  loggedIn?: boolean;
  plan?: string;
  credits?: number | null;
  reason?: string;
}

export interface GenerateImageRequest {
  prompt: string;
  count: number;
  aspect: AspectRatio;
  model?: string;
  referenceImages?: string[];
  maxCredits: number;
}

export interface GenerateVideoRequest {
  prompt: string;
  startFrame?: string;
  endFrame?: string;
  aspect: AspectRatio;
  durationSec?: number;
  model?: string;
  maxCredits: number;
}

export interface GeneratedMediaDraft {
  kind: "image" | "video";
  buffer: Buffer;
  ext: string;
  mimeType: string;
  model: string;
  aspect: AspectRatio;
  width: number;
  height: number;
  thumbDataUri: string;
  creditsUsed?: number;
  estimatedCostUsd?: number;
  durationSec?: number;
  note?: string;
}

export interface VideoProgressUpdate {
  progressPct?: number;
  message?: string;
  needsUser?: boolean;
  creditsQuoted?: number;
}

export interface GenerationBackend {
  readonly name: BackendName;
  checkStatus(): Promise<BackendSessionStatus>;
  generateImages(req: GenerateImageRequest): Promise<GeneratedMediaDraft[]>;
  generateVideo(
    req: GenerateVideoRequest,
    onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft>;
}

export function aspectToDimensions(aspect: AspectRatio, base = 768): { width: number; height: number } {
  switch (aspect) {
    case "16:9":
      return { width: Math.round((base * 16) / 9), height: base };
    case "9:16":
      return { width: base, height: Math.round((base * 16) / 9) };
    case "4:3":
      return { width: Math.round((base * 4) / 3), height: base };
    case "3:4":
      return { width: base, height: Math.round((base * 4) / 3) };
    case "1:1":
    default:
      return { width: base, height: base };
  }
}
