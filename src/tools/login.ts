import { PACKAGE_VERSION } from "../config.js";
import type { AppContext } from "../context.js";

export async function runLogin(ctx: AppContext) {
  const loginRes = await ctx.flowBackend.openLoginWindow();
  const backends = await ctx.registry.statusAll();
  const library = await ctx.library.list(1);

  return {
    content: [{ type: "text" as const, text: loginRes.message }],
    structuredContent: {
      kind: "status" as const,
      version: PACKAGE_VERSION,
      homeDir: ctx.config.homeDir,
      outputsDir: ctx.config.outputsDir,
      cdpPort: ctx.config.cdpPort,
      chromeDetected: Boolean(ctx.config.chromePath || ctx.config.cdpUrl),
      chromePath: ctx.config.chromePath ?? null,
      totalMediaItems: library.total,
      defaultLimits: {
        imageMaxCredits: ctx.config.defaultImageMaxCredits,
        videoMaxCredits: ctx.config.defaultVideoMaxCredits,
      },
      loginInstruction: loginRes.message,
      backends,
    },
  };
}
