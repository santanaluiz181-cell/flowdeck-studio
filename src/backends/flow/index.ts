import fs from "node:fs";
import type {
  BackendSessionStatus,
  GenerateImageRequest,
  GenerateVideoRequest,
  GeneratedMediaDraft,
  GenerationBackend,
  VideoProgressUpdate,
} from "../types.js";
import type { FlowDeckConfig } from "../../config.js";
import { getFlowPage, humanPause, isCdpUp, resolveCdpUrl } from "./chrome.js";
import { runSelectorDoctor, locateFirst, type DoctorReport } from "./selectors.js";
import { checkForChallenge, ensureInProject, getFlowState, scrollToTop } from "./session.js";
import { applySettingsAndReadQuote, isAgentFirstLayout } from "./quote.js";
import {
  attachUploadedAsset,
  downloadTileBuffer,
  makeThumbnailDataUri,
  snapshotTiles,
  uploadLocalAsset,
  waitForNewMedia,
} from "./download.js";

export interface LoginWindowResult {
  opened: boolean;
  signedIn: boolean;
  plan?: string;
  credits: number | null;
  profileDir: string;
  cdpUrl: string;
  message: string;
}

export class FlowBackend implements GenerationBackend {
  readonly name = "flow" as const;
  private readonly config: FlowDeckConfig;

  constructor(config: FlowDeckConfig) {
    this.config = config;
  }

  async checkStatus(): Promise<BackendSessionStatus> {
    if (!this.config.chromePath && !this.config.cdpUrl) {
      return {
        backend: "flow",
        available: false,
        loggedIn: false,
        reason: "Google Chrome não encontrado. Instale o Chrome ou defina FLOWDECK_CHROME.",
      };
    }

    const cdpUrl = resolveCdpUrl(this.config);
    if (!(await isCdpUp(cdpUrl))) {
      const hasProfile = fs.existsSync(this.config.chromeProfileDir);
      return {
        backend: "flow",
        available: true,
        loggedIn: false,
        credits: null,
        reason: hasProfile
          ? "Chrome dedicado fechado. Use flowdeck_login para reconectar."
          : "Aguardando primeiro login. Use flowdeck_login para abrir o Chrome dedicado.",
      };
    }

    try {
      const page = await getFlowPage(this.config, { launchIfClosed: false });
      const state = await getFlowState(page, true);
      if (!state.signedIn) {
        return {
          backend: "flow",
          available: true,
          loggedIn: false,
          credits: null,
          reason: "Janela aberta em login. Conclua o login na conta Google.",
        };
      }
      return {
        backend: "flow",
        available: true,
        loggedIn: true,
        plan: state.plan ?? "Google Flow",
        credits: state.credits,
        reason: state.inProject ? "Sessão ativa no projeto." : "Sessão ativa.",
      };
    } catch (err) {
      return {
        backend: "flow",
        available: true,
        loggedIn: false,
        credits: null,
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async openLoginWindow(): Promise<LoginWindowResult> {
    const cdpUrl = resolveCdpUrl(this.config);
    const page = await getFlowPage(this.config, {
      launchIfClosed: true,
      bringToFront: true,
    });
    // Wait briefly so flow.google.com finishes any redirect to /about when signed out.
    await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => undefined);
    await page.waitForTimeout(800);
    const state = await getFlowState(page, true).catch(() => ({
      signedIn: false,
      inProject: false,
      url: page.url(),
      plan: undefined,
      credits: null,
    }));

    const message = state.signedIn
      ? `Google Flow já está conectado${state.credits != null ? ` (${state.credits} créditos)` : ""}.`
      : `Janela dedicada do Chrome aberta em flow.google.com/?hl=en (perfil isolado em ${this.config.chromeProfileDir}). Faça login na sua conta Google e me avise quando terminar.`;

    return {
      opened: true,
      signedIn: state.signedIn,
      plan: state.plan,
      credits: state.credits,
      profileDir: this.config.chromeProfileDir,
      cdpUrl,
      message,
    };
  }

  async runDoctor(): Promise<DoctorReport & { cdpUp: boolean; cdpUrl: string }> {
    const cdpUrl = resolveCdpUrl(this.config);
    if (!(await isCdpUp(cdpUrl))) {
      return {
        ok: false,
        cdpUp: false,
        cdpUrl,
        url: "",
        context: "signed_out",
        selectors: [],
        missingRequired: [],
      };
    }
    const page = await getFlowPage(this.config, { launchIfClosed: false });
    const report = await runSelectorDoctor(page);
    return { ...report, cdpUp: true, cdpUrl };
  }

  private async prepareAndSubmit(
    page: Awaited<ReturnType<typeof getFlowPage>>,
    prompt: string,
    mode: "image" | "video",
  ): Promise<Set<string>> {
    const agentFirst = await isAgentFirstLayout(page);
    if (agentFirst) {
      const rm = await locateFirst(page, "removeCommandButton", { timeoutMs: 400 });
      if (rm) await rm.locator.click().catch(() => undefined);
      await page.waitForTimeout(250);
    } else {
      const clear = await locateFirst(page, "clearPromptButton", { timeoutMs: 400 });
      if (clear) await clear.locator.click().catch(() => undefined);
    }

    const box = await locateFirst(page, "promptBox", { timeoutMs: 6000 });
    if (!box) {
      throw new Error(
        'Could not find Flow prompt editor (.ProseMirror). Run "flowdeck doctor" to check selectors.',
      );
    }

    await box.locator.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    if (agentFirst) {
      await page.keyboard.type("/", { delay: 12 });
      const cmdOpt = page
        .getByRole("listbox", { name: "Commands" })
        .getByRole("option", { name: new RegExp(`^/${mode}\\b`, "i") })
        .first();
      if (await cmdOpt.isVisible({ timeout: 2000 }).catch(() => false)) {
        await cmdOpt.click();
        await page.waitForTimeout(250);
      }
    }

    const normalized = prompt.replace(/\s*\n+\s*/g, " ").trim();
    await page.keyboard.type(normalized, { delay: 8 });
    await humanPause(this.config, 500);

    const submit = await locateFirst(page, "startGeneration", { timeoutMs: 4000 });
    if (!submit) {
      throw new Error('Could not find "Start generation" button in Google Flow.');
    }
    if (!(await submit.locator.isEnabled().catch(() => false))) {
      throw new Error('Google Flow "Start generation" button is disabled.');
    }

    await scrollToTop(page);
    const before = new Set((await snapshotTiles(page)).map((t) => t.id));
    await submit.locator.click();
    return before;
  }

  async generateImages(req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    const page = await getFlowPage(this.config, { launchIfClosed: false });
    await ensureInProject(page, this.config);

    const uploadedNames: string[] = [];
    for (let i = 0; i < (req.referenceImages?.length ?? 0); i++) {
      uploadedNames.push(
        await uploadLocalAsset(page, this.config, req.referenceImages![i], `ref${i}`),
      );
    }

    const quotedCredits = await applySettingsAndReadQuote(page, this.config, {
      mode: "image",
      aspect: req.aspect,
      count: req.count,
      model: req.model,
      maxCredits: req.maxCredits,
    });

    for (const name of uploadedNames) {
      await attachUploadedAsset(page, name, "reference");
    }

    const beforeIds = await this.prepareAndSubmit(page, req.prompt, "image");
    const created = await waitForNewMedia(page, beforeIds, {
      kind: "image",
      expectedCount: req.count,
      timeoutMs: 180_000,
    });

    const perImageCredits =
      created.length > 0 ? Math.round((quotedCredits / created.length) * 100) / 100 : quotedCredits;

    const drafts: GeneratedMediaDraft[] = [];
    for (const tile of created) {
      const dl = await downloadTileBuffer(page, this.config, tile);
      const thumb = await makeThumbnailDataUri(page, dl.buffer, dl.mimeType, req.aspect);
      drafts.push({
        kind: "image",
        buffer: dl.buffer,
        ext: dl.ext,
        mimeType: dl.mimeType,
        model: req.model ?? "flow-image",
        aspect: req.aspect,
        width: thumb.width,
        height: thumb.height,
        creditsUsed: perImageCredits,
        thumbDataUri: thumb.thumbDataUri,
      });
    }
    return drafts;
  }

  async generateVideo(
    req: GenerateVideoRequest,
    onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    const page = await getFlowPage(this.config, { launchIfClosed: false });
    await ensureInProject(page, this.config);

    let startName: string | undefined;
    let endName: string | undefined;
    if (req.startFrame) {
      startName = await uploadLocalAsset(page, this.config, req.startFrame, "start");
    }
    if (req.endFrame) {
      endName = await uploadLocalAsset(page, this.config, req.endFrame, "end");
    }

    const quotedCredits = await applySettingsAndReadQuote(page, this.config, {
      mode: "video",
      aspect: req.aspect,
      durationSec: req.durationSec,
      model: req.model,
      useFramesMode: Boolean(startName || endName),
      maxCredits: req.maxCredits,
    });

    await onProgress?.({
      progressPct: 10,
      message: `Cotação confirmada (${quotedCredits} créditos). Enviando prompt…`,
      creditsQuoted: quotedCredits,
    });

    if (startName) await attachUploadedAsset(page, startName, "start_frame");
    if (endName) await attachUploadedAsset(page, endName, "end_frame");

    await checkForChallenge(page);
    const beforeIds = await this.prepareAndSubmit(page, req.prompt, "video");
    const [tile] = await waitForNewMedia(page, beforeIds, {
      kind: "video",
      expectedCount: 1,
      timeoutMs: 720_000,
      onProgress: async (pct, message) => {
        await onProgress?.({
          progressPct: pct ?? 30,
          message,
          creditsQuoted: quotedCredits,
        });
      },
    });

    await onProgress?.({
      progressPct: 92,
      message: "Baixando vídeo do Google Flow…",
      creditsQuoted: quotedCredits,
    });

    const dl = await downloadTileBuffer(page, this.config, tile);
    const thumb = await makeThumbnailDataUri(page, dl.buffer, dl.mimeType, req.aspect);

    return {
      kind: "video",
      buffer: dl.buffer,
      ext: dl.ext,
      mimeType: dl.mimeType,
      model: req.model ?? "flow-video",
      aspect: req.aspect,
      width: thumb.width,
      height: thumb.height,
      durationSec: req.durationSec,
      creditsUsed: quotedCredits,
      thumbDataUri: thumb.thumbDataUri,
    };
  }
}
