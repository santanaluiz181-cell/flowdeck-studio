import type { Page } from "playwright-core";
import type { FlowDeckConfig } from "../../config.js";
import { NeedsUserError } from "../../jobs.js";
import { detectChallengeText } from "./challenge.js";
import { FLOW_URL, humanPause, inEnglish } from "./chrome.js";
import { locateFirst } from "./selectors.js";

export function parseCreditsText(text: string | null | undefined): number | null {
  if (!text) return null;
  const labeled = text.match(/(\d[\d,]*)\s+Google Flow credits/i);
  if (labeled) {
    const value = Number.parseInt(labeled[1].replace(/,/g, ""), 10);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const anyCredits = text.match(/(\d[\d,]*)\s+credits?\b/i);
  if (anyCredits) {
    const value = Number.parseInt(anyCredits[1].replace(/,/g, ""), 10);
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const cleaned = text.replace(/[^\d]/g, "");
  if (!cleaned) return null;
  const value = Number.parseInt(cleaned, 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function parsePlanFromPanelText(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const match = text.match(/\b(ULTRA|PRO|PLUS|FREE)\b/i);
  return match ? `Google AI ${match[1].toUpperCase()}` : undefined;
}

export async function checkForChallenge(page: Page): Promise<void> {
  const url = page.url();
  const bodyText = await page
    .evaluate(() => document.body?.innerText ?? "")
    .catch(() => "");
  const signal = detectChallengeText(bodyText, url);
  if (signal.detected) {
    await page.bringToFront().catch(() => undefined);
    throw new NeedsUserError(
      signal.reason ??
        "Verificação solicitada no Google Flow. Conclua na janela do Chrome e tente novamente.",
    );
  }
}

export async function scrollToTop(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0)).catch(() => undefined);
}

export async function closeWhatsNew(page: Page): Promise<void> {
  const modal = page.locator("flow-change-log-modal").first();
  if ((await modal.count().catch(() => 0)) === 0) return;

  for (let i = 0; i < 6; i++) {
    const getStarted = page.getByRole("button", { name: "Get started" }).first();
    if ((await getStarted.isVisible().catch(() => false)) && (await getStarted.isEnabled().catch(() => false))) {
      await getStarted.click().catch(() => undefined);
      await page.waitForTimeout(400);
      return;
    }
    const iframeNext = page
      .frameLocator("iframe")
      .getByRole("button", { name: "Next" })
      .locator("visible=true")
      .first();
    if (await iframeNext.isVisible().catch(() => false)) {
      await iframeNext.click().catch(() => undefined);
      await page.waitForTimeout(600);
      continue;
    }
    const viewAll = page.getByRole("button", { name: "View all changelogs" }).first();
    if (await viewAll.isVisible().catch(() => false)) {
      const back = page.url();
      await viewAll.click().catch(() => undefined);
      await page.waitForURL(/\/changelogs/, { timeout: 6000 }).catch(() => undefined);
      await page.goto(inEnglish(back), { waitUntil: "domcontentloaded" });
      return;
    }
    break;
  }
}

export async function dismissOverlays(page: Page): Promise<void> {
  await closeWhatsNew(page).catch(() => undefined);
  const closeBtn = await locateFirst(page, "closeAccountPanel", { timeoutMs: 400 });
  if (closeBtn) {
    await closeBtn.locator.click().catch(() => undefined);
    await page.waitForTimeout(150);
  }
  await page.keyboard.press("Escape").catch(() => undefined);
  const backdrop = page.locator(".cdk-overlay-backdrop.cdk-overlay-backdrop-showing").first();
  if (await backdrop.isVisible().catch(() => false)) {
    await backdrop.click({ position: { x: 4, y: 4 } }).catch(() => undefined);
  }
}

export async function readCredits(page: Page): Promise<{ plan?: string; credits: number | null }> {
  await dismissOverlays(page);
  await scrollToTop(page);

  const accountBtn = await locateFirst(page, "accountDetails", { timeoutMs: 1500 });
  if (!accountBtn) {
    return { credits: null };
  }

  let plan: string | undefined;
  try {
    const txt = (await accountBtn.locator.innerText({ timeout: 2000 })).trim();
    plan = parsePlanFromPanelText(txt) ?? txt.split("\n").map((l) => l.trim()).find(Boolean);
  } catch {
    // ignore
  }

  if (accountBtn.label === "css .header-user-button") {
    const box = await accountBtn.locator.boundingBox().catch(() => null);
    if (box && box.width > 40) {
      await accountBtn.locator.click({
        position: { x: Math.max(4, box.width - 20), y: box.height / 2 },
        timeout: 5000,
      });
    } else {
      await accountBtn.locator.click({ timeout: 5000 });
    }
  } else {
    await accountBtn.locator.click({ timeout: 5000 });
  }
  let credits: number | null = null;
  try {
    const pane = page.locator(".cdk-overlay-pane", { hasText: /credits?/i }).first();
    await pane.waitFor({ state: "visible", timeout: 4000 }).catch(() => undefined);
    const panelText = (await pane.innerText({ timeout: 2000 }).catch(() => "")).trim();
    if (panelText) {
      credits = parseCreditsText(panelText);
      plan = parsePlanFromPanelText(panelText) ?? plan;
    }
    if (credits === null) {
      const link = await locateFirst(page, "creditsLink", { timeoutMs: 1500 });
      if (link) {
        const raw = await link.locator.innerText({ timeout: 1500 }).catch(() => "");
        credits = parseCreditsText(raw);
        plan = parsePlanFromPanelText(raw) ?? plan;
      }
    }
  } finally {
    await dismissOverlays(page);
  }
  return { plan, credits };
}

export interface FlowSessionState {
  signedIn: boolean;
  inProject: boolean;
  url: string;
  plan?: string;
  credits: number | null;
  composerSummary?: string;
}

export async function getFlowState(
  page: Page,
  detailed = true,
): Promise<FlowSessionState> {
  const url = page.url();
  const signedIn = !/\/about|accounts\.google\.com/.test(url);
  const inProject = /\/project\//.test(url);

  if (!signedIn) {
    return { signedIn: false, inProject: false, url, credits: null };
  }
  if (!detailed) {
    return { signedIn: true, inProject, url, credits: null };
  }

  const { plan, credits } = await readCredits(page).catch(() => ({
    plan: undefined,
    credits: null,
  }));

  let composerSummary: string | undefined;
  if (inProject) {
    const trigger = await locateFirst(page, "settingsTrigger", { timeoutMs: 400 });
    if (trigger) {
      composerSummary = (await trigger.locator.innerText().catch(() => "")).trim() || undefined;
    }
  }

  return {
    signedIn: true,
    inProject,
    url,
    plan,
    credits,
    composerSummary,
  };
}

export async function ensureInProject(page: Page, config: FlowDeckConfig): Promise<void> {
  await checkForChallenge(page);
  if (/\/project\//.test(page.url())) {
    await dismissOverlays(page);
    return;
  }

  await page.goto(inEnglish(FLOW_URL), { waitUntil: "domcontentloaded" });
  await humanPause(config, 900);
  await checkForChallenge(page);
  await dismissOverlays(page);

  const projectsTab = await locateFirst(page, "projectsTab", { timeoutMs: 1200 });
  if (projectsTab) {
    await projectsTab.locator.click().catch(() => undefined);
    await humanPause(config, 400);
  }

  const newBtn = await locateFirst(page, "newProjectButton", { timeoutMs: 5000 });
  if (!newBtn) {
    throw new Error(
      'Could not find the "New project" button in Google Flow. Run "flowdeck doctor" to inspect selectors.',
    );
  }

  await newBtn.locator.click();
  await page.waitForURL(/\/project\/[0-9a-f-]{36}/, { timeout: 25_000 });
  await humanPause(config, 800);
  await dismissOverlays(page);
}
