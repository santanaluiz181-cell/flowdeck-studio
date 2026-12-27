import { z } from "zod";
import type { AppContext } from "../context.js";

export const appJobStatusSchema = {
  job_id: z.string().trim().min(1),
};

export const appGetMediaSchema = {
  id: z.string().trim().min(1),
  offset: z.number().int().min(0).optional().default(0),
  length: z.number().int().min(1).max(4 * 1024 * 1024).optional().default(4 * 1024 * 1024),
};

export const appListLibrarySchema = {
  limit: z.number().int().min(1).max(100).optional().default(24),
  cursor: z.string().optional(),
};

export const appDeleteItemSchema = {
  id: z.string().trim().min(1),
};

export async function runAppJobStatus(ctx: AppContext, rawArgs: { job_id: string }) {
  const args = z.object(appJobStatusSchema).parse(rawArgs);
  const job = await ctx.jobs.get(args.job_id);
  if (!job) {
    throw new Error(`Job not found: ${args.job_id}`);
  }
  const items = await ctx.library.getMany(job.mediaIds);
  return {
    content: [{ type: "text" as const, text: `Job ${job.id}: ${job.status} (${job.progressPct}%)` }],
    structuredContent: {
      kind: "job" as const,
      job,
      items,
    },
  };
}

export async function runAppGetMedia(
  ctx: AppContext,
  rawArgs: { id: string; offset?: number; length?: number },
) {
  const args = z.object(appGetMediaSchema).parse(rawArgs);
  const chunk = await ctx.library.readChunk(args.id, args.offset, args.length);
  return {
    content: [
      {
        type: "text" as const,
        text: `Chunk ${chunk.offset}..${chunk.offset + chunk.length}/${chunk.totalBytes} (${chunk.mimeType})`,
      },
    ],
    structuredContent: { ...chunk },
  };
}

export async function runAppListLibrary(
  ctx: AppContext,
  rawArgs: { limit?: number; cursor?: string },
) {
  const args = z.object(appListLibrarySchema).parse(rawArgs ?? {});
  const page = await ctx.library.list(args.limit, args.cursor);
  return {
    content: [{ type: "text" as const, text: `${page.items.length}/${page.total} items` }],
    structuredContent: {
      kind: "library" as const,
      total: page.total,
      nextCursor: page.nextCursor,
      items: page.items,
      outputsDir: ctx.config.outputsDir,
    },
  };
}

export async function runAppDeleteItem(ctx: AppContext, rawArgs: { id: string }) {
  const args = z.object(appDeleteItemSchema).parse(rawArgs);
  const deleted = await ctx.library.delete(args.id);
  return {
    content: [{ type: "text" as const, text: deleted ? `Deleted ${args.id}` : `Not found: ${args.id}` }],
    structuredContent: { deleted, id: args.id },
  };
}
