import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright-core";
import type { FlowDeckConfig } from "../../config.js";
import { ensureDir } from "../../config.js";
import { locateFirst } from "./selectors.js";
import { checkForChallenge, scrollToTop } from "./session.js";

const POLICY_RE = /polic|violat|prominent|safety|not allowed|guideline/i;

export function detectMediaFormat(buf: Buffer): { ext: string; mimeType: string } {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: ".png", mimeType: "image/png" };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: ".jpg", mimeType: "image/jpeg" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: ".webp", mimeType: "image/webp" };
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return { ext: ".mp4", mimeType: "video/mp4" };
  }
  if (buf.length >= 6 && buf.subarray(0, 4).toString("ascii") === "GIF8") {
    return { ext: ".gif", mimeType: "image/gif" };
  }
  return { ext: ".bin", mimeType: "application/octet-stream" };
}

export async function setDownloadDir(page: Page, downloadDir: string): Promise<void> {
  ensureDir(downloadDir);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Browser.setDownloadBehavior", {
      behavior: "allowAndName",
      downloadPath: downloadDir,
      eventsEnabled: true,
    });
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

export async function uploadLocalAsset(
  page: Page,
  config: FlowDeckConfig,
  sourcePath: string,
  tag: string,
): Promise<string> {
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Reference file not found: ${sourcePath}`);
  }
  const stagingDir = path.join(config.homeDir, "staging");
  ensureDir(stagingDir);
  const ext = path.extname(sourcePath) || ".png";
  const stagedName = `fd-${Date.now()}-${tag.replace(/[^a-zA-Z0-9_-]/g, "")}${ext}`;
  const stagedPath = path.join(stagingDir, stagedName);
  fs.copyFileSync(sourcePath, stagedPath);

  await scrollToTop(page);
  const chooserPromise = page.waitForEvent("filechooser", { timeout: 10_000 });

  const addMenu = await locateFirst(page, "addMediaMenu", { timeoutMs: 2500 });
  if (addMenu) {
    await addMenu.locator.click();
    const uploadItem = await locateFirst(page, "uploadMenuItem", { timeoutMs: 3000 });
    if (!uploadItem) {
      throw new Error('Could not find "Upload" menu item in Flow.');
    }
    await uploadItem.locator.click();
  } else {
    const addIng = await locateFirst(page, "addIngredientsButton", { timeoutMs: 2500 });
    if (!addIng) {
      throw new Error("Could not find Flow media upload button.");
    }
    await addIng.locator.click();
    const uploadBtn = await locateFirst(page, "uploadMediaButton", { timeoutMs: 3000 });
    if (!uploadBtn) {
      throw new Error('Could not find "Upload media" button in Flow.');
    }
    await uploadBtn.locator.click();
  }

  const chooser = await chooserPromise;
  await chooser.setFiles(stagedPath);

  const baseName = path.basename(stagedName, ext);
  await page
    .locator(`flow-grid-tile-container[aria-label*="${baseName}"]:has([data-media-id])`)
    .first()
    .waitFor({ state: "attached", timeout: 30_000 })
    .catch(() => undefined);
  await page.waitForTimeout(1000);
  await page.keyboard.press("Escape").catch(() => undefined);
  return baseName;
}

export async function attachUploadedAsset(
  page: Page,
  assetName: string,
  target: "start_frame" | "end_frame" | "reference",
): Promise<void> {
  const openerKey =
    target === "start_frame"
      ? "startFrameButton"
      : target === "end_frame"
        ? "endFrameButton"
        : "addIngredientsButton";

  for (let attempt = 0; attempt < 3; attempt++) {
    const opener = await locateFirst(page, openerKey, { timeoutMs: 2500 });
    if (!opener) {
      throw new Error(`Could not find Flow opener button for ${target}.`);
    }
    await opener.locator.click();
    await page.waitForTimeout(450);
    const list = await locateFirst(page, "assetList", { timeoutMs: 2000 });
    if (list) break;
    await page.keyboard.press("Escape").catch(() => undefined);
    await page.waitForTimeout(600);
  }

  const allTab = page.getByRole("tab", { name: "All" }).first();
  if (await allTab.isVisible().catch(() => false)) {
    const selected = await allTab.getAttribute("aria-selected").catch(() => "true");
    if (selected !== "true") {
      await allTab.click().catch(() => undefined);
      await page.waitForTimeout(300);
    }
  }

  const list = await locateFirst(page, "assetList", { timeoutMs: 4000 });
  if (!list) {
    throw new Error(`Asset picker listbox did not open for ${target}.`);
  }

  const option = list.locator
    .getByRole("option", { name: new RegExp(assetName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") })
    .first();
  await option.waitFor({ state: "visible", timeout: 8000 });
  await option.click();
  await page.waitForTimeout(300);

  const confirm = await locateFirst(page, "addToPromptButton", { timeoutMs: 1500 });
  if (confirm) {
    await confirm.locator.click().catch(() => undefined);
  }
  await page.waitForTimeout(500);
}

export interface TileInfo {
  id: string;
  label: string;
  kind: "image" | "video";
  busy: boolean;
  progressPct: number | null;
}

export async function snapshotTiles(page: Page): Promise<TileInfo[]> {
  return page.evaluate(() => {
    const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    const nodes = Array.from(document.querySelectorAll("flow-grid-tile-container"));
    const out: Array<{
      id: string;
      label: string;
      kind: "image" | "video";
      busy: boolean;
      progressPct: number | null;
    }> = [];

    for (const tile of nodes) {
      if (tile.querySelector("flow-collection-tile")) continue;
      const mediaEl = tile.querySelector("img[data-media-id], video[data-media-id]") as HTMLElement | null;
      const srcEl = tile.querySelector("img[src], video[src]") as HTMLElement | null;
      const src = srcEl?.getAttribute("src") ?? "";
      const uuidMatch = src.match(uuidRe);
      const label = tile.getAttribute("aria-label") ?? "";
      const id =
        mediaEl?.getAttribute("data-media-id") ??
        (uuidMatch ? uuidMatch[0] : label ? `title:${label}` : "");
      if (!id) continue;

      const isVideo = Boolean(tile.querySelector("flow-video-tile"));
      const text = (tile as HTMLElement).innerText ?? "";
      const pctMatch = text.match(/(\d{1,3})\s*%/);
      const progressPct = pctMatch ? Number.parseInt(pctMatch[1], 10) : null;
      const hasThumb = Boolean(
        tile.querySelector('img[alt="Generated video thumbnail"], video[src], img[src]'),
      );
      const busy = progressPct !== null || (isVideo && !hasThumb);

      out.push({
        id,
        label,
        kind: isVideo ? "video" : "image",
        busy,
        progressPct,
      });
    }
    return out;
  });
}

async function hoverTile(page: Page, tile: Locator): Promise<void> {
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const box = await tile.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
  }
}

export async function waitForNewMedia(
  page: Page,
  beforeIds: Set<string>,
  opts: {
    kind: "image" | "video";
    expectedCount: number;
    timeoutMs: number;
    onProgress?: (pct: number | null, message: string) => void | Promise<void>;
  },
): Promise<TileInfo[]> {
  const deadline = Date.now() + opts.timeoutMs;
  let lastStableKey = "";
  let stableStreak = 0;

  while (Date.now() < deadline) {
    await checkForChallenge(page);
    const tiles = await snapshotTiles(page);
    const fresh = tiles.filter(
      (t) =>
        !beforeIds.has(t.id) &&
        !t.label.startsWith("fd-") &&
        !t.label.startsWith("fm-") &&
        t.kind === opts.kind,
    );
    const ready = fresh.filter((t) => !t.busy);

    const activePct = fresh.find((t) => t.progressPct !== null)?.progressPct ?? null;
    if (activePct !== null) {
      await opts.onProgress?.(activePct, `Renderizando no Google Flow (${activePct}%)`);
    }

    if (ready.length >= opts.expectedCount) {
      const picked = ready.slice(0, opts.expectedCount);
      const hasRealIds = picked.every((t) => !t.id.startsWith("title:"));
      const key = picked.map((t) => t.id).join("|");
      if (hasRealIds) return picked;
      if (key === lastStableKey) {
        stableStreak++;
        if (stableStreak >= 1) return picked;
      } else {
        lastStableKey = key;
        stableStreak = 0;
      }
    }

    // Check error tiles when no progress is shown
    if (activePct === null && ready.length < opts.expectedCount) {
      const errTile = page.locator("flow-error-tile").first();
      if (await errTile.isVisible().catch(() => false)) {
        const errMsg = (
          await errTile.locator(".error-message-text").first().innerText().catch(() => "")
        ).trim();
        if (POLICY_RE.test(errMsg)) {
          throw new Error(`Google Flow rejected prompt due to policy: ${errMsg}`);
        }
        const retryBtn = errTile.getByRole("button", { name: "Retry" }).first();
        if (await retryBtn.isVisible().catch(() => false)) {
          await hoverTile(page, errTile);
          await retryBtn.click().catch(() => undefined);
          await page.waitForTimeout(1500);
          await scrollToTop(page);
        } else if (errMsg) {
          throw new Error(`Google Flow generation failed: ${errMsg}`);
        }
      }
    }

    await page.waitForTimeout(2000);
  }

  throw new Error(
    `Timed out waiting for ${opts.expectedCount} ${opts.kind}(s) from Google Flow after ${Math.round(opts.timeoutMs / 1000)}s.`,
  );
}

function listFiles(dir: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".") || name.endsWith(".crdownload") || name.endsWith(".tmp")) continue;
    try {
      const stat = fs.statSync(path.join(dir, name));
      if (stat.isFile()) out.set(name, stat.size);
    } catch {
      // ignore racing file
    }
  }
  return out;
}

async function waitForNewDownloadedFile(
  downloadDir: string,
  before: Map<string, number>,
  timeoutMs: number,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  const sizes = new Map<string, number>();

  while (Date.now() < deadline) {
    const now = listFiles(downloadDir);
    for (const [name, size] of now.entries()) {
      if (before.has(name) || size <= 0) continue;
      const prev = sizes.get(name);
      if (prev === size) {
        return path.join(downloadDir, name);
      }
      sizes.set(name, size);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Download timed out waiting for file in ${downloadDir}.`);
}

function findTileLocator(page: Page, info: TileInfo): Locator {
  if (!info.id.startsWith("title:")) {
    return page
      .locator(`flow-grid-tile-container:has([data-media-id="${info.id}"])`)
      .first();
  }
  return page
    .locator(`flow-grid-tile-container[aria-label="${info.label.replace(/"/g, '\\"')}"]:has([src])`)
    .first();
}

export async function downloadTileBuffer(
  page: Page,
  config: FlowDeckConfig,
  info: TileInfo,
): Promise<{ buffer: Buffer; ext: string; mimeType: string }> {
  const downloadDir = path.join(config.homeDir, "downloads");
  await setDownloadDir(page, downloadDir);
  await scrollToTop(page);
  await page.waitForTimeout(1500);

  const tile = findTileLocator(page, info);
  await tile.waitFor({ state: "visible", timeout: 15_000 });

  for (let attempt = 0; attempt < 3; attempt++) {
    const before = listFiles(downloadDir);
    await hoverTile(page, tile);
    const more = await locateFirst(tile, "moreOptions", { timeoutMs: 1500 });
    if (more) {
      await more.locator.click();
    } else {
      await tile.click({ button: "right" });
    }
    await page.waitForTimeout(300);

    const dlItem = await locateFirst(page, "downloadMenuItem", { timeoutMs: 2500 });
    if (!dlItem) {
      await page.keyboard.press("Escape").catch(() => undefined);
      await page.waitForTimeout(400);
      continue;
    }
    await dlItem.locator.click();
    await page.waitForTimeout(350);

    const original = page.getByRole("menuitem", { name: /original/i }).first();
    if (await original.isVisible().catch(() => false)) {
      await original.click();
    }

    try {
      const filePath = await waitForNewDownloadedFile(
        downloadDir,
        before,
        info.kind === "video" ? 600_000 : 180_000,
      );
      const buffer = await fs.promises.readFile(filePath);
      await fs.promises.unlink(filePath).catch(() => undefined);
      await page.keyboard.press("Escape").catch(() => undefined);
      const fmt = detectMediaFormat(buffer);
      return { buffer, ...fmt };
    } catch {
      await page.keyboard.press("Escape").catch(() => undefined);
      await scrollToTop(page);
    }
  }
  throw new Error(`Failed to download ${info.kind} (${info.id}) from Google Flow after 3 attempts.`);
}

function fallbackVideoThumb(aspect: string): string {
  const w = aspect === "9:16" ? 270 : 480;
  const h = aspect === "9:16" ? 480 : 270;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#161718"/><circle cx="${w / 2}" cy="${h / 2}" r="28" fill="#252628" stroke="rgba(255,255,255,0.22)"/><polygon points="${w / 2 - 7},${h / 2 - 11} ${w / 2 - 7},${h / 2 + 11} ${w / 2 + 12},${h / 2}" fill="#fff"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export async function makeThumbnailDataUri(
  page: Page,
  buf: Buffer,
  mimeType: string,
  aspect: string,
): Promise<{ thumbDataUri: string; width: number; height: number }> {
  if (!mimeType.startsWith("image/")) {
    return {
      thumbDataUri: fallbackVideoThumb(aspect),
      width: aspect === "9:16" ? 720 : 1280,
      height: aspect === "9:16" ? 1280 : 720,
    };
  }
  try {
    const b64 = buf.toString("base64");
    const result = await page.evaluate(
      async ({ dataUrl }) => {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("img load failed"));
          img.src = dataUrl;
        });
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const tw = Math.max(1, Math.round(img.naturalWidth * scale));
        const th = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d context");
        ctx.drawImage(img, 0, 0, tw, th);
        return {
          thumbDataUri: canvas.toDataURL("image/jpeg", 0.72),
          width: img.naturalWidth,
          height: img.naturalHeight,
        };
      },
      { dataUrl: `data:${mimeType};base64,${b64}` },
    );
    return result;
  } catch {
    return {
      thumbDataUri: fallbackVideoThumb(aspect),
      width: aspect === "9:16" ? 720 : 1280,
      height: aspect === "9:16" ? 1280 : 720,
    };
  }
}
