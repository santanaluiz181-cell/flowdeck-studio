import { z } from "zod";
import { ASPECT_RATIOS, BACKEND_NAMES } from "../backends/types.js";
import { NeedsUserError } from "../jobs.js";
import type { AppContext } from "../context.js";

export const generateVideoInputSchema = {
  prompt: z.string().trim().min(1, "prompt cannot be empty").max(4000),
  start_frame: z.string().trim().min(1).optional(),
  end_frame: z.string().trim().min(1).optional(),
  aspect: z.enum(ASPECT_RATIOS).optional().default("16:9"),
  duration: z.number().int().min(3).max(15).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  backend: z.enum(["auto", ...BACKEND_NAMES]).optional().default("auto"),
  max_credits: z.number().finite().min(0).max(500).optional(),
};

const validator = z.object(generateVideoInputSchema);

export type GenerateVideoArgs = z.input<typeof validator>;

export async function runGenerateVideo(ctx: AppContext, rawArgs: GenerateVideoArgs) {
  const args = validator.parse(rawArgs);
  const backend = await ctx.registry.resolve(args.backend);
  const maxCredits = args.max_credits ?? ctx.config.defaultVideoMaxCredits;

  const job = await ctx.jobs.create({
    kind: "video",
    backend: backend.name,
    prompt: args.prompt,
    aspect: args.aspect,
    model: args.model,
    message: `Queued on ${backend.name}`,
  });

  // Fire-and-forget background task so MCP clients with 60s tool timeouts get the job ID immediately.
  void (async () => {
    try {
      await ctx.jobs.update(job.id, {
        status: "running",
        progressPct: 5,
        message: `Starting video generation on ${backend.name}…`,
      });
      const draft = await ctx.registry.runSerialized(backend.name, () =>
        backend.generateVideo(
          {
            prompt: args.prompt,
            startFrame: args.start_frame,
            endFrame: args.end_frame,
            aspect: args.aspect,
            durationSec: args.duration,
            model: args.model,
            maxCredits,
          },
          async (update) => {
            if (update.needsUser) {
              await ctx.jobs.update(job.id, {
                status: "needs_user",
                message: update.message ?? "Action required in the Chrome window.",
                progressPct: update.progressPct ?? 10,
                creditsQuoted: update.creditsQuoted,
              });
            } else {
              await ctx.jobs.update(job.id, {
                status: "running",
                message: update.message ?? "Rendering video…",
                progressPct: update.progressPct ?? 25,
                creditsQuoted: update.creditsQuoted,
              });
            }
          },
        ),
      );
      const saved = await ctx.library.add(args.prompt, backend.name, draft);
      await ctx.jobs.update(job.id, {
        status: "done",
        progressPct: 100,
        message: `Video ready (${saved.path})`,
        mediaIds: [saved.id],
      });
    } catch (err) {
      if (err instanceof NeedsUserError) {
        await ctx.jobs.update(job.id, {
          status: "needs_user",
          message: err.message,
        });
      } else {
        await ctx.jobs.update(job.id, {
          status: "error",
          message: "Video generation failed.",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  })();

  return {
    content: [
      {
        type: "text" as const,
        text: `Started video job ${job.id} on ${backend.name} (${args.aspect}). Poll with flowdeck_job({ job_id: "${job.id}" }).`,
      },
    ],
    structuredContent: {
      kind: "job" as const,
      job,
      items: [],
    },
  };
}
