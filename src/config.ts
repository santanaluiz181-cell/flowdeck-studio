import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PACKAGE_VERSION = "0.1.0";
export const APP_RESOURCE_URI = "ui://flowdeck/app.html";
export const APP_MIME_TYPE = "text/html;profile=mcp-app";

export interface FlowDeckConfig {
  homeDir: string;
  chromeProfileDir: string;
  outputsDir: string;
  jobsFile: string;
  libraryFile: string;
  cdpPort: number;
  cdpUrl?: string;
  chromePath?: string;
  defaultImageMaxCredits: number;
  defaultVideoMaxCredits: number;
  pauseMinMs: number;
  pauseMaxMs: number;
  geminiApiKey?: string;
  appHtmlOverride?: string;
}

/** @deprecated Use FlowDeckConfig */
export type GemFlowConfig = FlowDeckConfig;

export function detectChromePath(): string | undefined {
  const candidates: string[] = [];
  const custom = process.env.FLOWDECK_CHROME || process.env.GEMFLOW_CHROME;
  if (custom) {
    candidates.push(custom);
  }
  if (process.platform === "win32") {
    const pf = process.env.ProgramFiles ?? "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
    const local = process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local");
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(local, "Google", "Chrome", "Application", "chrome.exe"),
    );
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
    );
  }
  return candidates.find((p) => {
    try {
      return fs.existsSync(p);
    } catch {
      return false;
    }
  });
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(overrides: Partial<FlowDeckConfig> = {}): FlowDeckConfig {
  const defaultHome =
    process.env.FLOWDECK_HOME ||
    process.env.GEMFLOW_HOME ||
    path.join(os.homedir(), ".flowdeck");
  const homeDir = path.resolve(overrides.homeDir ?? defaultHome);
  const cdpPort =
    overrides.cdpPort ??
    parsePositiveInt(process.env.FLOWDECK_CDP_PORT ?? process.env.GEMFLOW_CDP_PORT, 9333);
  const pauseMinMs =
    overrides.pauseMinMs ??
    parsePositiveInt(process.env.FLOWDECK_PAUSE_MIN_MS ?? process.env.GEMFLOW_PAUSE_MIN_MS, 700);
  const pauseMaxMs =
    overrides.pauseMaxMs ??
    Math.max(
      pauseMinMs,
      parsePositiveInt(process.env.FLOWDECK_PAUSE_MAX_MS ?? process.env.GEMFLOW_PAUSE_MAX_MS, 1800),
    );

  return {
    homeDir,
    chromeProfileDir: overrides.chromeProfileDir ?? path.join(homeDir, "chrome-profile"),
    outputsDir: overrides.outputsDir ?? path.join(homeDir, "outputs"),
    jobsFile: overrides.jobsFile ?? path.join(homeDir, "jobs.json"),
    libraryFile: overrides.libraryFile ?? path.join(homeDir, "library.json"),
    cdpPort,
    cdpUrl:
      overrides.cdpUrl ??
      process.env.FLOWDECK_CDP_URL ??
      process.env.GEMFLOW_CDP_URL ??
      undefined,
    chromePath: overrides.chromePath ?? detectChromePath(),
    defaultImageMaxCredits:
      overrides.defaultImageMaxCredits ??
      parsePositiveInt(
        process.env.FLOWDECK_MAX_IMAGE_CREDITS ?? process.env.GEMFLOW_MAX_IMAGE_CREDITS,
        5,
      ),
    defaultVideoMaxCredits:
      overrides.defaultVideoMaxCredits ??
      parsePositiveInt(
        process.env.FLOWDECK_MAX_VIDEO_CREDITS ?? process.env.GEMFLOW_MAX_VIDEO_CREDITS,
        20,
      ),
    pauseMinMs,
    pauseMaxMs,
    geminiApiKey: overrides.geminiApiKey ?? (process.env.GEMINI_API_KEY || undefined),
    appHtmlOverride:
      overrides.appHtmlOverride ??
      (process.env.FLOWDECK_APP_HTML || process.env.GEMFLOW_APP_HTML || undefined),
  };
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

export async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  await fs.promises.writeFile(tmpPath, payload, "utf8");
  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.promises.rename(tmpPath, filePath);
      return;
    } catch (err) {
      lastErr = err;
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES") {
        break;
      }
      await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
    }
  }
  await fs.promises.unlink(tmpPath).catch(() => undefined);
  throw lastErr;
}
