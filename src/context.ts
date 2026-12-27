import { loadConfig, type GemFlowConfig } from "./config.js";
import { JobStore } from "./jobs.js";
import { LibraryStore } from "./library.js";
import { BackendRegistry } from "./backends/registry.js";
import { FlowBackend } from "./backends/flow/index.js";
import { GeminiApiBackend } from "./backends/gemini-api.js";
import { MockBackend } from "./backends/mock.js";

export interface AppContext {
  config: GemFlowConfig;
  jobs: JobStore;
  library: LibraryStore;
  registry: BackendRegistry;
}

export function createAppContext(overrides: Partial<GemFlowConfig> = {}): AppContext {
  const config = loadConfig(overrides);
  const jobs = new JobStore(config.jobsFile);
  const library = new LibraryStore(config.libraryFile, config.outputsDir);
  const registry = new BackendRegistry({
    flow: new FlowBackend(config),
    gemini_api: new GeminiApiBackend(config),
    mock: new MockBackend(),
  });
  return { config, jobs, library, registry };
}
