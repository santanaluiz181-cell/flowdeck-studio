export type JobStatus = "queued" | "running" | "needs_user" | "done" | "error";

export interface JobRecord {
  id: string;
  kind: "video" | "image";
  status: JobStatus;
  backend: string;
  prompt: string;
  aspect: string;
  model?: string;
  progressPct: number;
  message: string;
  error?: string;
  creditsQuoted?: number;
  mediaIds: string[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
}

export class NeedsUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NeedsUserError";
  }
}

import crypto from "node:crypto";
import fs from "node:fs";
import { atomicWriteJson } from "./config.js";

export class JobStore {
  private readonly filePath: string;
  private jobs = new Map<string, JobRecord>();
  private loaded = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.promises.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.id === "string") {
            this.jobs.set(item.id, item as JobRecord);
          }
        }
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") {
        // Keep store usable even if file is corrupted; caller can inspect stderr.
        process.stderr.write(`[flowdeck] Warning: could not read ${this.filePath}: ${String(err)}\n`);
      }
    }
  }

  private enqueuePersist(): Promise<void> {
    const snapshot = Array.from(this.jobs.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    this.writeChain = this.writeChain
      .catch(() => undefined)
      .then(() => atomicWriteJson(this.filePath, snapshot));
    return this.writeChain;
  }

  async create(input: {
    id?: string;
    kind: "video" | "image";
    backend: string;
    prompt: string;
    aspect: string;
    model?: string;
    message?: string;
  }): Promise<JobRecord> {
    await this.ensureLoaded();
    const now = new Date().toISOString();
    const job: JobRecord = {
      id: input.id ?? `job_${crypto.randomBytes(6).toString("hex")}`,
      kind: input.kind,
      status: "queued",
      backend: input.backend,
      prompt: input.prompt,
      aspect: input.aspect,
      model: input.model,
      progressPct: 0,
      message: input.message ?? "Queued",
      mediaIds: [],
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job);
    await this.enqueuePersist();
    return { ...job, mediaIds: [...job.mediaIds] };
  }

  async get(id: string): Promise<JobRecord | undefined> {
    await this.ensureLoaded();
    const found = this.jobs.get(id);
    return found ? { ...found, mediaIds: [...found.mediaIds] } : undefined;
  }

  async list(limit = 50): Promise<JobRecord[]> {
    await this.ensureLoaded();
    return Array.from(this.jobs.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, limit))
      .map((j) => ({ ...j, mediaIds: [...j.mediaIds] }));
  }

  async update(
    id: string,
    patch: Partial<Omit<JobRecord, "id" | "createdAt">>,
  ): Promise<JobRecord> {
    await this.ensureLoaded();
    const existing = this.jobs.get(id);
    if (!existing) {
      throw new Error(`Job not found: ${id}`);
    }
    const now = new Date().toISOString();
    const next: JobRecord = {
      ...existing,
      ...patch,
      mediaIds: patch.mediaIds ? [...patch.mediaIds] : [...existing.mediaIds],
      updatedAt: now,
    };
    if (patch.status === "running" && !next.startedAt) {
      next.startedAt = now;
    }
    if ((patch.status === "done" || patch.status === "error") && !next.completedAt) {
      next.completedAt = now;
    }
    this.jobs.set(id, next);
    await this.enqueuePersist();
    return { ...next, mediaIds: [...next.mediaIds] };
  }

  async waitFor(
    id: string,
    waitSeconds: number,
    pollMs = 250,
  ): Promise<JobRecord | undefined> {
    const cappedMs = Math.max(0, Math.min(50, waitSeconds)) * 1000;
    const deadline = Date.now() + cappedMs;
    while (true) {
      const job = await this.get(id);
      if (!job) return undefined;
      if (job.status === "done" || job.status === "error" || job.status === "needs_user") {
        return job;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) return job;
      await new Promise((r) => setTimeout(r, Math.min(pollMs, remaining)));
    }
  }
}
