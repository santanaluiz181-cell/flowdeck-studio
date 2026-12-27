import type {
  BackendChoice,
  BackendName,
  BackendSessionStatus,
  GenerationBackend,
} from "./types.js";

export class SerialQueue {
  private chain: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.chain.catch(() => undefined).then(task);
    this.chain = next.catch(() => undefined);
    return next;
  }
}

export class BackendRegistry {
  private readonly backends: Record<BackendName, GenerationBackend>;
  private readonly flowQueue = new SerialQueue();

  constructor(backends: Record<BackendName, GenerationBackend>) {
    this.backends = backends;
  }

  get(name: BackendName): GenerationBackend {
    return this.backends[name];
  }

  async statusAll(): Promise<BackendSessionStatus[]> {
    return Promise.all([
      this.backends.flow.checkStatus(),
      this.backends.gemini_api.checkStatus(),
      this.backends.mock.checkStatus(),
    ]);
  }

  async resolve(choice: BackendChoice = "auto"): Promise<GenerationBackend> {
    if (choice !== "auto") {
      return this.backends[choice];
    }
    const flowStatus = await this.backends.flow.checkStatus();
    if (flowStatus.available && flowStatus.loggedIn) {
      return this.backends.flow;
    }
    const apiStatus = await this.backends.gemini_api.checkStatus();
    if (apiStatus.available && apiStatus.loggedIn) {
      return this.backends.gemini_api;
    }
    throw new Error(
      "No active generation backend found. Call flowdeck_login to sign in to Google Flow, set GEMINI_API_KEY, or pass backend='mock' to test the UI with 0 credits.",
    );
  }

  runSerialized<T>(backend: BackendName, task: () => Promise<T>): Promise<T> {
    if (backend === "flow") {
      return this.flowQueue.run(task);
    }
    return task();
  }
}
