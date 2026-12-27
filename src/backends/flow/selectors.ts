import type { Locator, Page } from "playwright-core";

export type SelectorRoot = Page | Locator;

export interface SelectorStrategy {
  label: string;
  build: (root: SelectorRoot) => Locator;
}

export interface SelectorEntry {
  description: string;
  scope: "any" | "home" | "project" | "overlay";
  required: boolean;
  strategies: SelectorStrategy[];
}

export const FLOW_SELECTORS = {
  accountDetails: {
    description: "Account menu button showing plan and credits",
    scope: "any",
    required: true,
    strategies: [
      {
        label: 'role=button[name="Account details"]',
        build: (r) => r.getByRole("button", { name: "Account details" }),
      },
      {
        label: "css .header-user-button",
        build: (r) => r.locator(".header-user-button"),
      },
      {
        label: 'role=button[name=/account details|google account/i]',
        build: (r) => r.getByRole("button", { name: /account details|google account/i }),
      },
      {
        label: 'css button[aria-label*="Account"]',
        build: (r) => r.locator('button[aria-label*="Account" i]'),
      },
    ],
  },
  creditsLink: {
    description: "Credits balance link or label inside account panel",
    scope: "overlay",
    required: true,
    strategies: [
      {
        label: 'role=link[name=/Google Flow credits/i]',
        build: (r) => r.getByRole("link", { name: /Google Flow credits/i }),
      },
      {
        label: 'role=link[name=/\\bcredits?\\b/i]',
        build: (r) => r.getByRole("link", { name: /\bcredits?\b/i }),
      },
      {
        label: "css .cdk-overlay-pane text=/Google Flow credits/i",
        build: (r) => r.locator(".cdk-overlay-pane", { hasText: /Google Flow credits/i }),
      },
    ],
  },
  closeAccountPanel: {
    description: "Close button for account overlay",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Close account panel"]',
        build: (r) => r.getByRole("button", { name: "Close account panel" }),
      },
      {
        label: 'css button[aria-label*="Close account" i]',
        build: (r) => r.locator('button[aria-label*="Close account" i]'),
      },
    ],
  },
  projectsTab: {
    description: "Projects tab on Flow homepage",
    scope: "home",
    required: false,
    strategies: [
      {
        label: 'tablist[Homepage sections] > tab[Projects]',
        build: (r) =>
          r
            .getByRole("tablist", { name: "Homepage sections" })
            .getByRole("tab", { name: "Projects" }),
      },
      {
        label: 'role=tab[name=/Projects/i]',
        build: (r) => r.getByRole("tab", { name: /Projects/i }),
      },
    ],
  },
  newProjectButton: {
    description: "Button to create a new Flow project",
    scope: "home",
    required: true,
    strategies: [
      {
        label: 'role=button[name=/new project/i]',
        build: (r) => r.getByRole("button", { name: /new project/i }),
      },
      {
        label: 'role=button[name=/create project|start creating/i]',
        build: (r) => r.getByRole("button", { name: /create project|start creating/i }),
      },
      {
        label: 'css button[aria-label*="project" i]',
        build: (r) => r.locator('button[aria-label*="project" i]'),
      },
    ],
  },
  settingsTrigger: {
    description: "Composer settings popover trigger",
    scope: "project",
    required: true,
    strategies: [
      {
        label: 'role=button[name="Settings trigger"]',
        build: (r) => r.getByRole("button", { name: "Settings trigger" }),
      },
      {
        label: 'role=button[name=/settings|generation settings/i]',
        build: (r) => r.getByRole("button", { name: /settings|generation settings/i }),
      },
      {
        label: 'css button[aria-label*="Settings" i]',
        build: (r) => r.locator('button[aria-label*="Settings" i]'),
      },
    ],
  },
  promptBox: {
    description: "ProseMirror rich text prompt editor",
    scope: "project",
    required: true,
    strategies: [
      {
        label: "css flow-project-page flow-prompt-box .ProseMirror",
        build: (r) => r.locator("flow-project-page flow-prompt-box .ProseMirror"),
      },
      {
        label: "css flow-prompt-box .ProseMirror",
        build: (r) => r.locator("flow-prompt-box .ProseMirror"),
      },
      {
        label: 'css [contenteditable="true"]',
        build: (r) => r.locator('[contenteditable="true"]'),
      },
    ],
  },
  startGeneration: {
    description: "Submit/Generate button inside prompt composer",
    scope: "project",
    required: true,
    strategies: [
      {
        label: 'role=button[name="Start generation"]',
        build: (r) => r.getByRole("button", { name: "Start generation" }),
      },
      {
        label: 'role=button[name=/generate|create/i]',
        build: (r) => r.getByRole("button", { name: /\b(generate|start generation)\b/i }),
      },
      {
        label: 'css button[aria-label*="generation" i]',
        build: (r) => r.locator('button[aria-label*="generation" i]'),
      },
    ],
  },
  quoteLink: {
    description: "Credit quote link shown in composer settings overlay",
    scope: "overlay",
    required: true,
    strategies: [
      {
        label: 'role=link[name=/^\\d[\\d,]*\\s+credits?$/i]',
        build: (r) => r.getByRole("link", { name: /^\d[\d,]*\s+credits?$/i }),
      },
      {
        label: "css .credit-cost-label",
        build: (r) => r.locator(".credit-cost-label"),
      },
    ],
  },
  addMediaMenu: {
    description: "Add media dropdown button in project toolbar",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Add media menu"]',
        build: (r) => r.getByRole("button", { name: "Add media menu" }),
      },
      {
        label: 'role=button[name=/add media|upload/i]',
        build: (r) => r.getByRole("button", { name: /add media/i }),
      },
    ],
  },
  uploadMenuItem: {
    description: "Upload menu item under Add media",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=menuitem[name="Upload"]',
        build: (r) => r.getByRole("menuitem", { name: "Upload" }),
      },
      {
        label: 'role=menuitem[name=/upload/i]',
        build: (r) => r.getByRole("menuitem", { name: /upload/i }),
      },
    ],
  },
  uploadMediaButton: {
    description: "Upload media button (agent-first layout)",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Upload media"]',
        build: (r) => r.getByRole("button", { name: "Upload media" }),
      },
      {
        label: 'role=button[name=/upload/i]',
        build: (r) => r.getByRole("button", { name: /^upload/i }),
      },
    ],
  },
  addIngredientsButton: {
    description: "Add ingredients / reference images button",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Add ingredients to the prompt box"]',
        build: (r) => r.getByRole("button", { name: "Add ingredients to the prompt box" }),
      },
      {
        label: 'role=button[name=/add ingredients/i]',
        build: (r) => r.getByRole("button", { name: /add ingredients/i }),
      },
    ],
  },
  startFrameButton: {
    description: "Start keyframe picker button (video Frames mode)",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Start"]',
        build: (r) => r.getByRole("button", { name: "Start", exact: true }),
      },
      {
        label: 'css button[aria-label="Start"]',
        build: (r) => r.locator('button[aria-label="Start"]'),
      },
    ],
  },
  endFrameButton: {
    description: "End keyframe picker button (video Frames mode)",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="End"]',
        build: (r) => r.getByRole("button", { name: "End", exact: true }),
      },
      {
        label: 'css button[aria-label="End"]',
        build: (r) => r.locator('button[aria-label="End"]'),
      },
    ],
  },
  assetList: {
    description: "Asset picker listbox",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=listbox[name="Asset list"]',
        build: (r) => r.getByRole("listbox", { name: "Asset list" }),
      },
      {
        label: "role=listbox",
        build: (r) => r.getByRole("listbox"),
      },
    ],
  },
  addToPromptButton: {
    description: "Confirm attaching selected asset to prompt",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Add to prompt"]',
        build: (r) => r.getByRole("button", { name: "Add to prompt" }),
      },
      {
        label: 'role=button[name=/add to prompt|insert/i]',
        build: (r) => r.getByRole("button", { name: /add to prompt|insert/i }),
      },
    ],
  },
  gridTile: {
    description: "Generated media tile container in project grid",
    scope: "project",
    required: false,
    strategies: [
      {
        label: "css flow-grid-tile-container",
        build: (r) => r.locator("flow-grid-tile-container"),
      },
      {
        label: "css [data-media-id]",
        build: (r) => r.locator("[data-media-id]"),
      },
    ],
  },
  errorTile: {
    description: "Error tile rendered when a generation fails",
    scope: "project",
    required: false,
    strategies: [
      {
        label: "css flow-error-tile",
        build: (r) => r.locator("flow-error-tile"),
      },
      {
        label: "css .error-message-text",
        build: (r) => r.locator(".error-message-text"),
      },
    ],
  },
  downloadButton: {
    description: "Direct download icon button on hovered media tile",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'css button[aria-label="Download"]',
        build: (r) => r.locator('button[aria-label="Download"]'),
      },
      {
        label: 'role=button[name="Download"]',
        build: (r) => r.getByRole("button", { name: "Download", exact: true }),
      },
    ],
  },
  moreOptions: {
    description: "Tile overflow menu button",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="More options"]',
        build: (r) => r.getByRole("button", { name: "More options" }),
      },
      {
        label: 'css button[aria-label*="More options" i]',
        build: (r) => r.locator('button[aria-label*="More options" i]'),
      },
    ],
  },
  downloadMenuItem: {
    description: "Download action inside tile menu",
    scope: "overlay",
    required: false,
    strategies: [
      {
        label: 'role=menuitem[name="Download"]',
        build: (r) => r.getByRole("menuitem", { name: "Download" }),
      },
      {
        label: 'role=menuitem[name=/download/i]',
        build: (r) => r.getByRole("menuitem", { name: /download/i }),
      },
    ],
  },
  removeCommandButton: {
    description: "Remove slash command button (agent-first layout)",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Remove command"]',
        build: (r) => r.getByRole("button", { name: "Remove command" }),
      },
      {
        label: 'css button[aria-label*="Remove command" i]',
        build: (r) => r.locator('button[aria-label*="Remove command" i]'),
      },
    ],
  },
  clearPromptButton: {
    description: "Clear prompt button (classic layout)",
    scope: "project",
    required: false,
    strategies: [
      {
        label: 'role=button[name="Clear prompt"]',
        build: (r) => r.getByRole("button", { name: "Clear prompt" }),
      },
      {
        label: 'css button[aria-label*="Clear prompt" i]',
        build: (r) => r.locator('button[aria-label*="Clear prompt" i]'),
      },
    ],
  },
} satisfies Record<string, SelectorEntry>;

export type SelectorKey = keyof typeof FLOW_SELECTORS;

export interface MatchResult {
  locator: Locator;
  strategyIndex: number;
  label: string;
}

export async function locateFirst(
  root: SelectorRoot,
  key: SelectorKey,
  opts: { visible?: boolean; timeoutMs?: number } = {},
): Promise<MatchResult | null> {
  const entry = FLOW_SELECTORS[key];
  const visible = opts.visible ?? true;
  const timeoutMs = opts.timeoutMs ?? 600;

  for (let i = 0; i < entry.strategies.length; i++) {
    const strat = entry.strategies[i];
    const candidate = strat.build(root).first();
    try {
      const count = await candidate.count();
      if (count === 0) continue;
      if (visible) {
        await candidate.waitFor({ state: "visible", timeout: timeoutMs });
      }
      return { locator: candidate, strategyIndex: i, label: strat.label };
    } catch {
      // try next strategy
    }
  }
  return null;
}

export interface DoctorSelectorResult {
  key: SelectorKey;
  scope: SelectorEntry["scope"];
  required: boolean;
  found: boolean;
  strategyIndex: number | null;
  matchedLabel: string | null;
}

export interface DoctorReport {
  ok: boolean;
  url: string;
  context: "signed_out" | "home" | "project";
  selectors: DoctorSelectorResult[];
  missingRequired: SelectorKey[];
}

export async function runSelectorDoctor(page: Page): Promise<DoctorReport> {
  const url = page.url();
  const signedIn = !/\/about|accounts\.google\.com/.test(url);
  const inProject = /\/project\//.test(url);
  const context: DoctorReport["context"] = !signedIn
    ? "signed_out"
    : inProject
      ? "project"
      : "home";

  // On the Flow home page, switch to the Projects tab (0 credits) so "New project" is rendered.
  if (context === "home") {
    const projectsTab = await locateFirst(page, "projectsTab", { timeoutMs: 1200 });
    if (projectsTab) {
      const selected = await projectsTab.locator.getAttribute("aria-selected").catch(() => "false");
      if (selected !== "true") {
        await projectsTab.locator.click().catch(() => undefined);
        await page.waitForTimeout(800);
      }
    }
  }

  const selectors: DoctorSelectorResult[] = [];
  const missingRequired: SelectorKey[] = [];

  for (const key of Object.keys(FLOW_SELECTORS) as SelectorKey[]) {
    const entry = FLOW_SELECTORS[key];
    if (entry.scope === "overlay") continue;
    if (context === "home" && entry.scope === "project") continue;
    if (context === "project" && entry.scope === "home") continue;
    if (context === "signed_out") continue;

    const match = await locateFirst(page, key, { visible: true, timeoutMs: 400 });
    const found = Boolean(match);
    selectors.push({
      key,
      scope: entry.scope,
      required: entry.required,
      found,
      strategyIndex: match ? match.strategyIndex : null,
      matchedLabel: match ? match.label : null,
    });
    if (entry.required && !found) {
      missingRequired.push(key);
    }
  }

  return {
    ok: signedIn && missingRequired.length === 0,
    url,
    context,
    selectors,
    missingRequired,
  };
}
