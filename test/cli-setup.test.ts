import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildSetupSnippets, writeAntigravityPlugin } from "../src/cli.js";

const tmpDirs: string[] = [];

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe("CLI setup helpers (Phase 4)", () => {
  it("builds client-specific snippets using npx flowdeck-studio", () => {
    const all = buildSetupSnippets("/tmp/flowdeck-home", "all");
    expect(all).toHaveProperty("antigravity");
    expect(all).toHaveProperty("claudeDesktop");
    expect(all).toHaveProperty("claudeCode");
    expect(all).toHaveProperty("cursor");
    expect(all).toHaveProperty("vscode");

    const cursorOnly = buildSetupSnippets("/tmp/flowdeck-home", "cursor");
    expect(Object.keys(cursorOnly)).toEqual(["cursor"]);
    expect(cursorOnly.cursor?.mcpServers.flowdeck.command).toBe("npx");
    expect(cursorOnly.cursor?.mcpServers.flowdeck.args).toEqual(["-y", "flowdeck-studio"]);

    const vscodeOnly = buildSetupSnippets("/tmp/flowdeck-home", "vscode");
    expect(vscodeOnly.vscode?.servers.flowdeck.type).toBe("stdio");
  });

  it("writes Antigravity plugin files cleanly into target directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flowdeck-plugin-"));
    tmpDirs.push(dir);
    const result = writeAntigravityPlugin("/data/flowdeck", dir);
    expect(fs.existsSync(path.join(dir, "plugin.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "mcp_config.json"))).toBe(true);
    expect(result.files.length).toBeGreaterThanOrEqual(2);

    const mcp = JSON.parse(fs.readFileSync(path.join(dir, "mcp_config.json"), "utf8"));
    expect(mcp.mcpServers.flowdeck.env.FLOWDECK_HOME).toBe("/data/flowdeck");
  });
});
