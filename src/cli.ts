#!/usr/bin/env node
import { createAppContext } from "./context.js";
import { startStdioServer } from "./server.js";
import { runStatus } from "./tools/status.js";
import { runLogin } from "./tools/login.js";
import { disconnectCachedBrowsers } from "./backends/flow/chrome.js";

function parseArgs(argv: string[]) {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "serve";
  const flags = new Set(argv.filter((a) => a.startsWith("-")));
  return { command, flags, rest: argv.slice(command === argv[0] ? 1 : 0) };
}

function buildSnippets(entryPath: string, homeDir: string) {
  return {
    antigravity: {
      mcpServers: {
        flowdeck: {
          command: "node",
          args: [entryPath],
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
  };
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2));
  const asJson = flags.has("--json");

  if (command === "serve") {
    await startStdioServer();
    return;
  }

  const ctx = createAppContext();

  if (command === "status") {
    try {
      const res = await runStatus(ctx);
      if (asJson) {
        process.stdout.write(JSON.stringify(res.structuredContent, null, 2) + "\n");
      } else {
        process.stdout.write(res.content[0].text + "\n");
      }
    } finally {
      await disconnectCachedBrowsers();
    }
    return;
  }

  if (command === "login") {
    try {
      const res = await runLogin(ctx);
      if (asJson) {
        process.stdout.write(JSON.stringify(res.structuredContent, null, 2) + "\n");
      } else {
        process.stdout.write(res.content[0].text + "\n");
      }
    } finally {
      await disconnectCachedBrowsers();
    }
    return;
  }

  if (command === "doctor") {
    try {
      const report = await ctx.flowBackend.runDoctor();
      const payload = {
        chromeDetected: Boolean(ctx.config.chromePath || ctx.config.cdpUrl),
        chromePath: ctx.config.chromePath ?? null,
        homeDir: ctx.config.homeDir,
        ...report,
      };
      process.stdout.write(JSON.stringify(payload, null, 2) + "\n");
      if (!report.ok) {
        process.exitCode = 1;
      }
    } finally {
      await disconnectCachedBrowsers();
    }
    return;
  }

  if (command === "setup") {
    const entryPath = new URL("./server.js", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
    const snippets = buildSnippets(entryPath, ctx.config.homeDir);
    process.stdout.write(JSON.stringify(snippets, null, 2) + "\n");
    return;
  }

  process.stderr.write(`Unknown command: ${command}\nUsage: flowdeck [serve|status|login|doctor|setup] [--json]\n`);
  process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`[flowdeck] ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
