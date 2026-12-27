import { loadConfig, type FlowDeckConfig } from "./config.js";
import { JobStore } from "./jobs.js";
import { LibraryStore } from "./library.js";
import { BackendRegistry } from "./backends/registry.js";
import { FlowBackend } from "./backends/flow/index.js";
import { GeminiApiBackend } from "./backends/gemini-api.js";
import { MockBackend } from "./backends/mock.js";

export interface AppContext {
  config: FlowDeckConfig;
  jobs: JobStore;
  library: LibraryStore;
  flowBackend: FlowBackend;
  registry: BackendRegistry;
}

export function createAppContext(overrides: Partial<FlowDeckConfig> = {}): AppContext {
  const config = loadConfig(overrides);
  const jobs = new JobStore(config.jobsFile);
  const library = new LibraryStore(config.libraryFile, config.outputsDir);
  const flowBackend = new FlowBackend(config);
  const registry = new BackendRegistry({
    flow: flowBackend,
    gemini_api: new GeminiApiBackend(config),
    mock: new MockBackend(),
  });
  return { config, jobs, library, flowBackend, registry };
}
