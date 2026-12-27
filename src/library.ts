import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { GeneratedMediaDraft, MediaItem } from "./backends/types.js";
import { atomicWriteJson, ensureDir } from "./config.js";

const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

export interface MediaChunk {
  id: string;
  mimeType: string;
  totalBytes: number;
  offset: number;
  length: number;
  nextOffset: number | null;
  base64: string;
}

export class LibraryStore {
  private readonly libraryFile: string;
  private readonly outputsDir: string;
  private items: MediaItem[] = [];
  private loaded = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(libraryFile: string, outputsDir: string) {
    this.libraryFile = libraryFile;
    this.outputsDir = outputsDir;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await fs.promises.readFile(this.libraryFile, "utf8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.items = parsed.filter((x) => x && typeof x.id === "string" && typeof x.path === "string");
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") {
        process.stderr.write(`[flowdeck] Warning: could not read ${this.libraryFile}: ${String(err)}\n`);
      }
    }
  }

  private enqueuePersist(): Promise<void> {
    const snapshot = [...this.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    this.writeChain = this.writeChain
      .catch(() => undefined)
      .then(() => atomicWriteJson(this.libraryFile, snapshot));
    return this.writeChain;
  }

  async add(prompt: string, backend: MediaItem["backend"], draft: GeneratedMediaDraft): Promise<MediaItem> {
    await this.ensureLoaded();
    ensureDir(this.outputsDir);

    const id = `gf_${crypto.randomBytes(6).toString("hex")}`;
    const safeExt = draft.ext.startsWith(".") ? draft.ext.replace(/[^a-zA-Z0-9.]/g, "") : `.${draft.ext.replace(/[^a-zA-Z0-9]/g, "")}`;
    const fileName = `${id}${safeExt || ".bin"}`;
    const filePath = path.join(this.outputsDir, fileName);

    await fs.promises.writeFile(filePath, draft.buffer);

    const item: MediaItem = {
      id,
      kind: draft.kind,
      path: filePath,
      mimeType: draft.mimeType,
      prompt,
      backend,
      model: draft.model,
      aspect: draft.aspect,
      width: draft.width,
      height: draft.height,
      sizeBytes: draft.buffer.byteLength,
      createdAt: new Date().toISOString(),
      creditsUsed: draft.creditsUsed,
      estimatedCostUsd: draft.estimatedCostUsd,
      thumbDataUri: draft.thumbDataUri,
      durationSec: draft.durationSec,
      note: draft.note,
    };

    this.items.unshift(item);
    await this.enqueuePersist();
    return { ...item };
  }

  async get(id: string): Promise<MediaItem | undefined> {
    if (!SAFE_ID_RE.test(id)) return undefined;
    await this.ensureLoaded();
    const item = this.items.find((x) => x.id === id);
    return item ? { ...item } : undefined;
  }

  async getMany(ids: string[]): Promise<MediaItem[]> {
    await this.ensureLoaded();
    const byId = new Map(this.items.map((i) => [i.id, i]));
    return ids
      .filter((id) => SAFE_ID_RE.test(id))
      .map((id) => byId.get(id))
      .filter((x): x is MediaItem => Boolean(x))
      .map((x) => ({ ...x }));
  }

  async list(limit = 24, cursor?: string): Promise<{ items: MediaItem[]; nextCursor: string | null; total: number }> {
    await this.ensureLoaded();
    const sorted = [...this.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const cappedLimit = Math.max(1, Math.min(100, limit));
    let start = 0;
    if (cursor) {
      const parsed = Number.parseInt(cursor, 10);
      if (Number.isFinite(parsed) && parsed >= 0) start = parsed;
    }
    const slice = sorted.slice(start, start + cappedLimit).map((x) => ({ ...x }));
    const nextIdx = start + slice.length;
    return {
      items: slice,
      nextCursor: nextIdx < sorted.length ? String(nextIdx) : null,
      total: sorted.length,
    };
  }

  async readChunk(id: string, offset = 0, length = MAX_CHUNK_BYTES): Promise<MediaChunk> {
    const item = await this.get(id);
    if (!item) throw new Error(`Media item not found: ${id}`);

    const resolvedOutputs = path.resolve(this.outputsDir);
    const resolvedFile = path.resolve(item.path);
    if (!resolvedFile.startsWith(resolvedOutputs + path.sep) && resolvedFile !== resolvedOutputs) {
      throw new Error(`Refusing to read path outside outputsDir for item ${id}`);
    }

    const stat = await fs.promises.stat(resolvedFile);
    const safeOffset = Math.max(0, Math.min(stat.size, Math.floor(offset)));
    const safeLength = Math.max(1, Math.min(MAX_CHUNK_BYTES, Math.floor(length)));
    const toRead = Math.min(safeLength, Math.max(0, stat.size - safeOffset));

    const buf = Buffer.alloc(toRead);
    if (toRead > 0) {
      const fh = await fs.promises.open(resolvedFile, "r");
      try {
        await fh.read(buf, 0, toRead, safeOffset);
      } finally {
        await fh.close();
      }
    }

    const end = safeOffset + toRead;
    return {
      id: item.id,
      mimeType: item.mimeType,
      totalBytes: stat.size,
      offset: safeOffset,
      length: toRead,
      nextOffset: end < stat.size ? end : null,
      base64: buf.toString("base64"),
    };
  }

  async delete(id: string): Promise<boolean> {
    if (!SAFE_ID_RE.test(id)) return false;
    await this.ensureLoaded();
    const idx = this.items.findIndex((x) => x.id === id);
    if (idx === -1) return false;
    const [removed] = this.items.splice(idx, 1);
    const resolvedOutputs = path.resolve(this.outputsDir);
    const resolvedFile = path.resolve(removed.path);
    if (resolvedFile.startsWith(resolvedOutputs + path.sep)) {
      await fs.promises.unlink(resolvedFile).catch(() => undefined);
    }
    await this.enqueuePersist();
    return true;
  }
}
