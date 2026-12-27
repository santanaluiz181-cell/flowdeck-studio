import type { Page } from "playwright-core";
import type { AspectRatio } from "../types.js";
import { assertWithinCreditLimit } from "../credit-guard.js";
import type { FlowDeckConfig } from "../../config.js";
import { humanPause } from "./chrome.js";
import { locateFirst } from "./selectors.js";

export function parseQuoteCredits(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.match(/(\d[\d,]*)\s+credits?\b/i);
  if (!match) return null;
  const n = Number.parseInt(match[1].replace(/,/g, ""), 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export async function isAgentFirstLayout(page: Page): Promise<boolean> {
  const agentBtn = page.getByRole("button", { name: /^(Flow )?Agent$/i }).first();
  if (await agentBtn.isVisible().catch(() => false)) return false;
  const removeCmd = await locateFirst(page, "removeCommandButton", { timeoutMs: 300 });
  if (removeCmd) return true;
  const directBox = page.getByRole("textbox", { name: /for direct prompting/i }).first();
  return directBox.isVisible().catch(() => false);
}

async function pickRadio(page: Page, name: string | RegExp): Promise<boolean> {
  const radio = page.getByRole("radio", { name }).first();
  if (!(await radio.isVisible().catch(() => false))) return false;
  const checked = await radio.isChecked().catch(() => false);
  if (!checked) {
    await radio.click();
    await page.waitForTimeout(250);
  }
  return true;
}

async function selectAspect(page: Page, aspect: AspectRatio): Promise<void> {
  const dropdown = page.getByRole("button", { name: /^Aspect ratio:/i }).first();
  if (await dropdown.isVisible().catch(() => false)) {
    await dropdown.click();
    await page.waitForTimeout(250);
    const opt = page
      .getByRole("menuitemradio", { name: new RegExp(`^${aspect}(\\s|$)`) })
      .first();
    if (await opt.isVisible().catch(() => false)) {
      await opt.click();
      await page.waitForTimeout(450);
      return;
    }
    await page.keyboard.press("Escape").catch(() => undefined);
  }
  await pickRadio(page, new RegExp(`^${aspect}(\\s|$)`));
}

async function selectModel(page: Page, model?: string): Promise<void> {
  const trigger = page.getByRole("button", { name: "Select model family" }).first();
  if (!(await trigger.isVisible().catch(() => false))) return;
  if (!model) return;

  await trigger.click();
  await page.waitForTimeout(250);
  const items = page.getByRole("menuitem");
  const count = await items.count();
  const needle = model.toLowerCase();
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    const txt = (await item.innerText().catch(() => "")).toLowerCase();
    if (txt.includes(needle)) {
      await item.click();
      await page.waitForTimeout(350);
      return;
    }
  }
  await page.keyboard.press("Escape").catch(() => undefined);
}

async function closeSettings(page: Page): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const panes = page.locator(".cdk-overlay-pane:has(.credit-cost-label)");
    if ((await panes.count().catch(() => 0)) === 0) return;
    await page.keyboard.press("Escape").catch(() => undefined);
    await page.waitForTimeout(220);
  }
  const trigger = await locateFirst(page, "settingsTrigger", { timeoutMs: 300 });
  if (trigger) {
    await trigger.locator.click().catch(() => undefined);
  }
}

export interface SettingsQuoteOptions {
  mode: "image" | "video";
  aspect: AspectRatio;
  count?: number;
  model?: string;
  durationSec?: number;
  useFramesMode?: boolean;
  maxCredits: number;
}

export async function applySettingsAndReadQuote(
  page: Page,
  config: FlowDeckConfig,
  opts: SettingsQuoteOptions,
): Promise<number> {
  const trigger = await locateFirst(page, "settingsTrigger", { timeoutMs: 5000 });
  if (!trigger) {
    throw new Error(
      'Could not find Flow "Settings trigger" button. Run "flowdeck doctor" to inspect selectors.',
    );
  }

  // Open settings popover
  for (let attempt = 0; attempt < 3; attempt++) {
    await trigger.locator.click();
    await page.waitForTimeout(300);
    const ready =
      (await page.getByRole("radio", { name: "Image" }).first().isVisible().catch(() => false)) ||
      (await page
        .locator(".cdk-overlay-pane")
        .getByRole("radio", { name: /^x[1-4]$/ })
        .first()
        .isVisible()
        .catch(() => false));
    if (ready) break;
  }

  try {
    await pickRadio(page, opts.mode === "image" ? "Image" : "Video");
    if (opts.mode === "video") {
      await pickRadio(page, opts.useFramesMode ? "Frames" : "Ingredients");
    }

    await selectModel(page, opts.model);
    await selectAspect(page, opts.aspect);

    if (opts.mode === "video" && opts.durationSec) {
      await pickRadio(page, `${opts.durationSec}s`);
    }

    if (opts.count && opts.count >= 1 && opts.count <= 4) {
      await pickRadio(page, `x${opts.count}`);
    }

    await humanPause(config, 600);

    const quoteMatch = await locateFirst(page, "quoteLink", { timeoutMs: 3000 });
    const rawQuote = quoteMatch ? await quoteMatch.locator.innerText().catch(() => "") : "";
    const parsed = parseQuoteCredits(rawQuote);
    return assertWithinCreditLimit(parsed, opts.maxCredits, `${opts.mode} generation`);
  } finally {
    await closeSettings(page);
  }
}
