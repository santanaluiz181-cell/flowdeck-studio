import { z } from "zod";
import type { AppContext } from "../context.js";

export const jobInputSchema = {
  job_id: z.string().trim().min(1),
  wait_seconds: z.number().finite().min(0).max(50).optional().default(0),
};

const validator = z.object(jobInputSchema);

export async function runJob(ctx: AppContext, rawArgs: z.input<typeof validator>) {
  const args = validator.parse(rawArgs);
  const job = args.wait_seconds > 0
    ? await ctx.jobs.waitFor(args.job_id, args.wait_seconds)
    : await ctx.jobs.get(args.job_id);

  if (!job) {
    throw new Error(`Job not found: ${args.job_id}`);
  }

  const items = await ctx.library.getMany(job.mediaIds);
  const text = `Job ${job.id} [${job.status}] ${job.progressPct}% — ${job.message}${job.error ? `\nError: ${job.error}` : ""}${items.length ? `\nOutputs:\n${items.map((i) => `- ${i.id}: ${i.path}`).join("\n")}` : ""}`;

  return {
    content: [{ type: "text" as const, text }],
    structuredContent: {
      kind: "job" as const,
      job,
      items,
    },
  };
}
