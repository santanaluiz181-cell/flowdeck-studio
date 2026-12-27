import type {
  BackendSessionStatus,
  GenerateImageRequest,
  GenerateVideoRequest,
  GeneratedMediaDraft,
  GenerationBackend,
  VideoProgressUpdate,
} from "./types.js";
import type { GemFlowConfig } from "../config.js";

/**
 * Official Gemini API backend (Phase 3 wires live calls with @google/genai).
 */
export class GeminiApiBackend implements GenerationBackend {
  readonly name = "gemini_api" as const;
  private readonly config: GemFlowConfig;

  constructor(config: GemFlowConfig) {
    this.config = config;
  }

  async checkStatus(): Promise<BackendSessionStatus> {
    if (!this.config.geminiApiKey) {
      return {
        backend: "gemini_api",
        available: false,
        loggedIn: false,
        reason: "GEMINI_API_KEY is not set in the environment.",
      };
    }
    return {
      backend: "gemini_api",
      available: true,
      loggedIn: true,
      plan: "Gemini API (pay-as-you-go)",
      credits: null,
      reason: "GEMINI_API_KEY detected. Live API calls are wired in Phase 3.",
    };
  }

  async generateImages(_req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    if (!this.config.geminiApiKey) {
      throw new Error("GEMINI_API_KEY is not set. Set it to use backend='gemini_api'.");
    }
    throw new Error("Gemini API live image generation is scheduled for Phase 3.");
  }

  async generateVideo(
    _req: GenerateVideoRequest,
    _onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    if (!this.config.geminiApiKey) {
      throw new Error("GEMINI_API_KEY is not set. Set it to use backend='gemini_api'.");
    }
    throw new Error("Gemini API live video generation is scheduled for Phase 3.");
  }
}
