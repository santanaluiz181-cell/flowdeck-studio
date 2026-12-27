import type { AppContext } from "../context.js";

export async function runLogin(ctx: AppContext) {
  const backends = await ctx.registry.statusAll();
  const hasChrome = Boolean(ctx.config.chromePath || ctx.config.cdpUrl);
  const msg = hasChrome
    ? `Google Chrome detected (${ctx.config.chromePath ?? ctx.config.cdpUrl}). Dedicated profile: ${ctx.config.chromeProfileDir}. Phase 2 connects the interactive login window; until then, test the UI with backend="mock".`
    : "Google Chrome was not detected on this system. Install Chrome or set GEMFLOW_CHROME / GEMFLOW_CDP_URL.";

  return {
    content: [{ type: "text" as const, text: msg }],
    structuredContent: {
      kind: "status" as const,
      version: "0.1.0",
      homeDir: ctx.config.homeDir,
      outputsDir: ctx.config.outputsDir,
      cdpPort: ctx.config.cdpPort,
      chromeDetected: hasChrome,
      chromePath: ctx.config.chromePath ?? null,
      loginInstruction: msg,
      backends,
    },
  };
}
