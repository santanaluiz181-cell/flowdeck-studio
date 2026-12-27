import { PACKAGE_VERSION } from "../config.js";
import type { AppContext } from "../context.js";

export async function runStatus(ctx: AppContext) {
  const backends = await ctx.registry.statusAll();
  const library = await ctx.library.list(1);
  const flow = backends.find((b) => b.backend === "flow");
  const structuredContent = {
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
    backends,
  };

  const summaryLines = [
    `FlowDeck Studio v${PACKAGE_VERSION}`,
    `Flow: ${flow?.loggedIn ? `logged in${flow.plan ? ` (${flow.plan})` : ""}${flow.credits != null ? ` ${flow.credits} credits` : ""}` : flow?.reason ?? "not logged in"}`,
    `Gemini API: ${backends.find((b) => b.backend === "gemini_api")?.available ? "configured" : "no GEMINI_API_KEY"}`,
    `Mock: ready (0 credits)`,
    `Outputs: ${ctx.config.outputsDir} (${library.total} items)`,
  ];

  return {
    content: [{ type: "text" as const, text: summaryLines.join("\n") }],
    structuredContent,
  };
}
