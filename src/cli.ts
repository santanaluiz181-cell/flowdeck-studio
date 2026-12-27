#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PACKAGE_VERSION } from "./config.js";
import { createAppContext } from "./context.js";
import { startStdioServer } from "./server.js";
import { runStatus } from "./tools/status.js";
import { runLogin } from "./tools/login.js";

export type SetupClient = "all" | "antigravity" | "claude" | "claude-code" | "cursor" | "vscode";

export interface CliParsedArgs {
  command: string;
  flags: Set<string>;
  options: Record<string, string>;
}

function parseArgs(argv: string[]): CliParsedArgs {
  let command = "serve";
  let startIdx = 0;
  if (argv[0] && !argv[0].startsWith("-")) {
    command = argv[0];
    startIdx = 1;
  }
  const flags = new Set<string>();
  const options: Record<string, string> = {};
  for (let i = startIdx; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("-")) continue;
    const eq = arg.indexOf("=");
    if (eq > 0) {
      const k = arg.slice(0, eq);
      const v = arg.slice(eq + 1);
      options[k] = v;
      flags.add(k);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("-")) {
      options[arg] = argv[i + 1];
      flags.add(arg);
      i++;
    } else {
      flags.add(arg);
    }
  }
  return { command, flags, options };
}

export function buildSetupSnippets(homeDir: string, client: SetupClient = "all") {
  const all = {
    antigravity: {
      mcpServers: {
        flowdeck: {
          command: "npx",
          args: ["-y", "flowdeck-studio"],
          env: { FLOWDECK_HOME: homeDir },
        },
      },
    },
    claudeDesktop: {
      mcpServers: {
        flowdeck: {
          command: "npx",
          args: ["-y", "flowdeck-studio"],
          env: { FLOWDECK_HOME: homeDir },
        },
      },
    },
    claudeCode: `claude mcp add flowdeck -e FLOWDECK_HOME="${homeDir}" -- npx -y flowdeck-studio`,
    cursor: {
      mcpServers: {
        flowdeck: {
          command: "npx",
          args: ["-y", "flowdeck-studio"],
          env: { FLOWDECK_HOME: homeDir },
        },
      },
    },
    vscode: {
      servers: {
        flowdeck: {
          type: "stdio",
          command: "npx",
          args: ["-y", "flowdeck-studio"],
          env: { FLOWDECK_HOME: homeDir },
        },
      },
    },
  };

  if (client === "antigravity") return { antigravity: all.antigravity };
  if (client === "claude") return { claudeDesktop: all.claudeDesktop };
  if (client === "claude-code") return { claudeCode: all.claudeCode };
  if (client === "cursor") return { cursor: all.cursor };
  if (client === "vscode") return { vscode: all.vscode };
  return all;
}

export interface WritePluginResult {
  targetDir: string;
  files: string[];
}

export function writeAntigravityPlugin(homeDir: string, targetDir?: string): WritePluginResult {
  const destDir = path.resolve(
    targetDir ?? path.join(os.homedir(), ".gemini", "config", "plugins", "flowdeck"),
  );
  const assetsDir = path.join(destDir, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });

  const pluginJsonPath = path.join(destDir, "plugin.json");
  const mcpConfigPath = path.join(destDir, "mcp_config.json");
  const pluginMeta = {
    name: "flowdeck",
    description: "FlowDeck Studio — Google Flow (Veo, Omni, Nano Banana) and Gemini API MCP App.",
    version: PACKAGE_VERSION,
  };
  const mcpConfig = buildSetupSnippets(homeDir, "antigravity").antigravity;

  fs.writeFileSync(pluginJsonPath, JSON.stringify(pluginMeta, null, 2) + "\n", "utf8");
  fs.writeFileSync(mcpConfigPath, JSON.stringify(mcpConfig, null, 2) + "\n", "utf8");

  const files = [pluginJsonPath, mcpConfigPath];
  const logoSrc = path.resolve(import.meta.dirname, "..", "plugin", "assets", "logo.svg");
  if (fs.existsSync(logoSrc)) {
    const logoDest = path.join(assetsDir, "logo.svg");
    fs.copyFileSync(logoSrc, logoDest);
    files.push(logoDest);
  }
  return { targetDir: destDir, files };
}

function usageText(): string {
  return [
    `FlowDeck Studio v${PACKAGE_VERSION}`,
    "",
    "Usage:",
    "  flowdeck [serve]                       Start MCP stdio server (default)",
    "  flowdeck status [--json]               Check Google Flow, Gemini API, and Mock backends",
    "  flowdeck login [--json]                Open dedicated Chrome window for Google Flow login",
    "  flowdeck doctor                        Inspect Google Flow selectors against live Chrome CDP",
    "  flowdeck setup [options]               Print MCP configuration snippets",
    "",
    "Setup options:",
    "  --client <all|antigravity|claude|claude-code|cursor|vscode>",
    "  --write antigravity [--dir <path>]     Write Antigravity plugin files to disk",
    "",
    "General options:",
    "  -h, --help                             Show help",
    "  -v, --version                          Show version",
    "",
  ].join("\n");
}

function isValidClient(raw: string): raw is SetupClient {
  return ["all", "antigravity", "claude", "claude-code", "cursor", "vscode"].includes(raw);
}

async function main() {
  const { command, flags, options } = parseArgs(process.argv.slice(2));

  if (flags.has("--help") || flags.has("-h") || command === "help") {
    process.stdout.write(usageText());
    return;
  }
  if (flags.has("--version") || flags.has("-v") || command === "version") {
    process.stdout.write(`${PACKAGE_VERSION}\n`);
    return;
  }

  const asJson = flags.has("--json");

  if (command === "serve") {
    await startStdioServer();
    return;
  }

  const ctx = createAppContext();

  if (command === "status") {
    const res = await runStatus(ctx);
    const out = asJson
      ? JSON.stringify(res.structuredContent, null, 2) + "\n"
      : res.content[0].text + "\n";
    process.stdout.write(out, () => process.exit(0));
    return;
  }

  if (command === "login") {
    const res = await runLogin(ctx);
    const out = asJson
      ? JSON.stringify(res.structuredContent, null, 2) + "\n"
      : res.content[0].text + "\n";
    process.stdout.write(out, () => process.exit(0));
    return;
  }

  if (command === "doctor") {
    const report = await ctx.flowBackend.runDoctor();
    const payload = {
      chromeDetected: Boolean(ctx.config.chromePath || ctx.config.cdpUrl),
      chromePath: ctx.config.chromePath ?? null,
      homeDir: ctx.config.homeDir,
      ...report,
    };
    const code = report.ok ? 0 : 1;
    process.stdout.write(JSON.stringify(payload, null, 2) + "\n", () => process.exit(code));
    return;
  }

  if (command === "setup") {
    const rawWrite = options["--write"];
    if (rawWrite) {
      if (rawWrite !== "antigravity") {
        throw new Error(`Unsupported --write target "${rawWrite}". Currently supported: antigravity.`);
      }
      const written = writeAntigravityPlugin(ctx.config.homeDir, options["--dir"]);
      process.stdout.write(JSON.stringify({ ok: true, ...written }, null, 2) + "\n");
      return;
    }

    const rawClient = options["--client"] ?? "all";
    if (!isValidClient(rawClient)) {
      throw new Error(
        `Invalid --client "${rawClient}". Use: all, antigravity, claude, claude-code, cursor, vscode.`,
      );
    }
    const snippets = buildSetupSnippets(ctx.config.homeDir, rawClient);
    process.stdout.write(JSON.stringify(snippets, null, 2) + "\n");
    return;
  }

  process.stderr.write(`Unknown command: ${command}\n\n${usageText()}`);
  process.exit(1);
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[flowdeck] ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
