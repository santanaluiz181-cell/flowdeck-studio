import type {
  BackendSessionStatus,
  GenerateImageRequest,
  GenerateVideoRequest,
  GeneratedMediaDraft,
  GenerationBackend,
  VideoProgressUpdate,
} from "../types.js";
import type { GemFlowConfig } from "../../config.js";

/**
 * Placeholder Flow backend wired in Phase 1.
 * Full Chrome CDP UI driver is implemented in Phase 2.
 */
export class FlowBackend implements GenerationBackend {
  readonly name = "flow" as const;
  private readonly config: GemFlowConfig;

  constructor(config: GemFlowConfig) {
    this.config = config;
  }

  async checkStatus(): Promise<BackendSessionStatus> {
    if (!this.config.chromePath && !this.config.cdpUrl) {
      return {
        backend: "flow",
        available: false,
        loggedIn: false,
        reason: "Google Chrome not found. Install Chrome or set GEMFLOW_CHROME / GEMFLOW_CDP_URL.",
      };
    }
    return {
      backend: "flow",
      available: true,
      loggedIn: false,
      credits: null,
      reason: "Flow browser driver ready for Phase 2 connection. Run gemflow_login to sign in.",
    };
  }

  async generateImages(_req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    throw new Error(
      "Flow backend driver is scheduled for Phase 2. For now, use backend='mock' to test the inline gallery or wait for Phase 2.",
    );
  }

  async generateVideo(
    _req: GenerateVideoRequest,
    _onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    throw new Error(
      "Flow backend driver is scheduled for Phase 2. For now, use backend='mock' to test async jobs or wait for Phase 2.",
    );
  }
}
