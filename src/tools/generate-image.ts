import { z } from "zod";
import { ASPECT_RATIOS, BACKEND_NAMES } from "../backends/types.js";
import type { AppContext } from "../context.js";

export const generateImageInputSchema = {
  prompt: z.string().trim().min(1, "prompt cannot be empty").max(4000),
  count: z.number().int().min(1).max(4).optional().default(2),
  aspect: z.enum(ASPECT_RATIOS).optional().default("16:9"),
  model: z.string().trim().min(1).max(120).optional(),
  reference_images: z.array(z.string().trim().min(1)).max(6).optional(),
  backend: z.enum(["auto", ...BACKEND_NAMES]).optional().default("auto"),
  max_credits: z.number().finite().min(0).max(500).optional(),
};

const validator = z.object(generateImageInputSchema);

export type GenerateImageArgs = z.input<typeof validator>;

export async function runGenerateImage(ctx: AppContext, rawArgs: GenerateImageArgs) {
  const args = validator.parse(rawArgs);
  const backend = await ctx.registry.resolve(args.backend);
  const maxCredits = args.max_credits ?? ctx.config.defaultImageMaxCredits;

  const drafts = await ctx.registry.runSerialized(backend.name, () =>
    backend.generateImages({
      prompt: args.prompt,
      count: args.count,
      aspect: args.aspect,
      model: args.model,
      referenceImages: args.reference_images,
      maxCredits,
    }),
  );

  const items = [];
  for (const draft of drafts) {
    items.push(await ctx.library.add(args.prompt, backend.name, draft));
  }

  const totalCredits = items.reduce((sum, i) => sum + (i.creditsUsed ?? 0), 0);
  const text = `Generated ${items.length} image(s) via ${backend.name} (${args.aspect}, ${totalCredits} credits).\n${items.map((i) => `- ${i.id}: ${i.path}`).join("\n")}`;

  return {
    content: [{ type: "text" as const, text }],
    structuredContent: {
      kind: "gallery" as const,
      prompt: args.prompt,
      backend: backend.name,
      aspect: args.aspect,
      totalCredits,
      items,
    },
  };
}
