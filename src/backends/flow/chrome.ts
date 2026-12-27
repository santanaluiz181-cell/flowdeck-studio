import { spawn } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright-core";
import { ensureDir, type FlowDeckConfig } from "../../config.js";

export const FLOW_URL = "https://flow.google.com/";
export const FLOW_HOSTS = /^https:\/\/(flow\.google\.com|labs\.google\/fx)/;

export function inEnglish(url: string): string {
  const u = new URL(url);
  u.searchParams.set("hl", "en");
  return u.toString();
}

export function resolveCdpUrl(config: FlowDeckConfig): string {
  return (config.cdpUrl ?? `http://127.0.0.1:${config.cdpPort}`).replace(/\/+$/, "");
}

export async function isCdpUp(cdpUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${cdpUrl}/json/version`, {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function humanPause(config: FlowDeckConfig, minOverrideMs?: number): Promise<void> {
  const min = Math.max(50, minOverrideMs ?? config.pauseMinMs);
  const max = Math.max(min, config.pauseMaxMs);
  const delay = Math.round(min + Math.random() * (max - min));
  await new Promise((r) => setTimeout(r, delay));
}

const cachedBrowsers = new Map<string, Browser>();

export async function launchDedicatedChrome(config: FlowDeckConfig): Promise<void> {
  const chromePath = config.chromePath;
  if (!chromePath) {
    throw new Error(
      "Google Chrome not found. Install Chrome or set FLOWDECK_CHROME to chrome.exe.",
    );
  }
  const cdpUrl = resolveCdpUrl(config);
  if (await isCdpUp(cdpUrl)) return;

  ensureDir(config.chromeProfileDir);
  const args = [
    `--user-data-dir=${config.chromeProfileDir}`,
    `--remote-debugging-port=${config.cdpPort}`,
    "--no-first-run",
    "--no-default-browser-check",
    inEnglish(FLOW_URL),
  ];

  const child = spawn(chromePath, args, {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  for (let i = 0; i < 40; i++) {
    if (await isCdpUp(cdpUrl)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `Chrome started with profile "${config.chromeProfileDir}", but CDP endpoint ${cdpUrl} did not respond within 20s.`,
  );
}

export async function connectBrowser(
  config: FlowDeckConfig,
  opts: { launchIfClosed?: boolean } = {},
): Promise<Browser> {
  const cdpUrl = resolveCdpUrl(config);
  const existing = cachedBrowsers.get(cdpUrl);
  if (existing?.isConnected()) return existing;

  const up = await isCdpUp(cdpUrl);
  if (!up) {
    if (!opts.launchIfClosed) {
      throw new Error(
        `Dedicated Chrome is not running at ${cdpUrl}. Call flowdeck_login or run "flowdeck login".`,
      );
    }
    await launchDedicatedChrome(config);
  }

  let browser: Browser;
  try {
    browser = await chromium.connectOverCDP(cdpUrl);
  } catch (err) {
    if (!/context management is not supported/i.test(String(err))) {
      throw err;
    }
    await fetch(`${cdpUrl}/json/new?${encodeURIComponent(inEnglish(FLOW_URL))}`, {
      method: "PUT",
    }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 2500));
    browser = await chromium.connectOverCDP(cdpUrl);
  }

  browser.on("disconnected", () => {
    if (cachedBrowsers.get(cdpUrl) === browser) {
      cachedBrowsers.delete(cdpUrl);
    }
  });
  cachedBrowsers.set(cdpUrl, browser);
  return browser;
}

export async function ensureEnglish(page: Page): Promise<void> {
  if (!/^https:\/\/flow\.google\.com\//.test(page.url())) return;
  const readLang = () =>
    page.evaluate(() => document.documentElement.lang).catch(() => "");
  const current = await readLang();
  if (!current || /^en\b/i.test(current)) return;

  await page.goto(inEnglish(page.url()), { waitUntil: "domcontentloaded" });
  await page
    .waitForFunction(() => Boolean(document.documentElement.lang), null, {
      timeout: 15_000,
    })
    .catch(() => undefined);

  const after = await readLang();
  if (after && !/^en\b/i.test(after)) {
    throw new Error(
      `Flow stayed in "${after}" instead of English. FlowDeck matches Flow UI buttons by English labels — open ${inEnglish(page.url())} or switch your Google account language to English.`,
    );
  }
}

export async function disconnectCachedBrowsers(): Promise<void> {
  const all = Array.from(cachedBrowsers.values());
  cachedBrowsers.clear();
  await Promise.all(all.map((b) => b.close().catch(() => undefined)));
}

export async function getFlowPage(
  config: FlowDeckConfig,
  opts: { launchIfClosed?: boolean; bringToFront?: boolean } = {},
): Promise<Page> {
  const browser = await connectBrowser(config, {
    launchIfClosed: opts.launchIfClosed,
  });
  const context = browser.contexts()[0];
  if (!context) {
    throw new Error("Chrome has no browser context. Close and re-run flowdeck_login.");
  }

  const existing = context.pages().find((p) => FLOW_HOSTS.test(p.url()));
  let page: Page;
  if (existing) {
    page = existing;
    await page.waitForLoadState("domcontentloaded", { timeout: 10_000 }).catch(() => undefined);
    await ensureEnglish(page);
  } else {
    page = await context.newPage();
    await page.goto(inEnglish(FLOW_URL), { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
    await ensureEnglish(page);
  }

  if (opts.bringToFront) {
    await page.bringToFront().catch(() => undefined);
  }
  return page;
}
