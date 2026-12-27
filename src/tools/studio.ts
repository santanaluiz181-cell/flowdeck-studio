import { z } from "zod";
import type { AppContext } from "../context.js";

export const studioInputSchema = {
  limit: z.number().int().min(1).max(100).optional().default(24),
  cursor: z.string().optional(),
};

const validator = z.object(studioInputSchema);

export async function runStudio(ctx: AppContext, rawArgs: z.input<typeof validator> = {}) {
  const args = validator.parse(rawArgs ?? {});
  const page = await ctx.library.list(args.limit, args.cursor);
  const backends = await ctx.registry.statusAll();
  const text = `FlowDeck Studio: ${page.total} item(s) in library (showing ${page.items.length}). Outputs: ${ctx.config.outputsDir}`;

  return {
    content: [{ type: "text" as const, text }],
    structuredContent: {
      kind: "library" as const,
      total: page.total,
      nextCursor: page.nextCursor,
      items: page.items,
      outputsDir: ctx.config.outputsDir,
      backends,
    },
  };
}
