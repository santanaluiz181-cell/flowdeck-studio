import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

type AspectRatio = "16:9" | "9:16" | "1:1" | "4:3" | "3:4";

interface MediaItem {
  id: string;
  kind: "image" | "video";
  path: string;
  mimeType: string;
  prompt: string;
  backend: string;
  model: string;
  aspect: AspectRatio;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
  creditsUsed?: number;
  thumbDataUri: string;
  durationSec?: number;
  note?: string;
}

interface BackendSessionStatus {
  backend: string;
  available: boolean;
  loggedIn?: boolean;
  plan?: string;
  credits?: number | null;
  reason?: string;
}

interface JobRecord {
  id: string;
  kind: "video" | "image";
  status: "queued" | "running" | "needs_user" | "done" | "error";
  backend: string;
  prompt: string;
  aspect: string;
  model?: string;
  progressPct: number;
  message: string;
  error?: string;
  creditsQuoted?: number;
  mediaIds: string[];
  createdAt: string;
  updatedAt: string;
}

interface StatusPayload {
  kind: "status";
  version: string;
  outputsDir: string;
  cdpPort?: number;
  chromeDetected?: boolean;
  totalMediaItems?: number;
  loginInstruction?: string;
  defaultLimits?: { imageMaxCredits: number; videoMaxCredits: number };
  backends: BackendSessionStatus[];
}

interface GalleryPayload {
  kind: "gallery";
  prompt: string;
  backend: string;
  aspect: AspectRatio;
  totalCredits: number;
  items: MediaItem[];
}

interface JobPayload {
  kind: "job";
  job: JobRecord;
  items: MediaItem[];
}

interface LibraryPayload {
  kind: "library";
  total: number;
  nextCursor: string | null;
  items: MediaItem[];
  outputsDir: string;
  backends?: BackendSessionStatus[];
}

type ViewPayload = StatusPayload | GalleryPayload | JobPayload | LibraryPayload;

const SVG_NS = "http://www.w3.org/2000/svg";

function svgIcon(paths: string[], viewBox = "0 0 24 24", strokeWidth = 1.75): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

function brandMark(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.classList.add("fd-brand-mark");
  svg.setAttribute("aria-hidden", "true");

  const back = document.createElementNS(SVG_NS, "rect");
  back.setAttribute("x", "7");
  back.setAttribute("y", "4");
  back.setAttribute("width", "14");
  back.setAttribute("height", "11");
  back.setAttribute("rx", "2.5");
  back.setAttribute("stroke", "currentColor");
  back.setAttribute("stroke-opacity", "0.45");
  back.setAttribute("stroke-width", "1.75");

  const front = document.createElementNS(SVG_NS, "rect");
  front.setAttribute("x", "3");
  front.setAttribute("y", "9");
  front.setAttribute("width", "14");
  front.setAttribute("height", "11");
  front.setAttribute("rx", "2.5");
  front.setAttribute("fill", "var(--fd-surface)");
  front.setAttribute("stroke", "currentColor");
  front.setAttribute("stroke-width", "1.85");

  const tri = document.createElementNS(SVG_NS, "path");
  tri.setAttribute("d", "M8.6 12.6 L12.4 14.5 L8.6 16.4 Z");
  tri.setAttribute("fill", "currentColor");

  svg.append(back, front, tri);
  return svg;
}

const ICONS = {
  open: () => svgIcon(["M15 3h6v6", "M10 14L21 3", "M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"]),
  download: () => svgIcon(["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M7 10l5 5 5-5", "M12 15V3"]),
  trash: () => svgIcon(["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6"]),
  refresh: () => svgIcon(["M21 12a9 9 0 1 1-3-6.7L21 8", "M21 3v5h-5"]),
  vary: () => svgIcon(["M16 3h5v5", "M4 20L21 3", "M21 16v5h-5", "M15 15l6 6", "M4 4l5 5"]),
  animate: () => svgIcon(["M5 3l14 9-14 9V3z"]),
  ref: () => svgIcon(["M21 15l-5-5L5 21", "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z"]),
  close: () => svgIcon(["M18 6L6 18", "M6 6l12 12"]),
};

const root = document.getElementById("root")!;
const lightbox = document.getElementById("lightbox")!;
const lbMedia = document.getElementById("lb-media")!;
const lbBar = document.getElementById("lb-bar")!;
const lbClose = document.getElementById("lb-close")!;
const toastEl = document.getElementById("toast")!;
lbClose.append(ICONS.close());

const app = new App({ name: "FlowDeck", version: "0.1.0" }, {});

let pollTimer: number | null = null;
let elapsedTimer: number | null = null;
let libraryFilter: "all" | "image" | "video" = "all";
let currentLibrary: LibraryPayload | null = null;
let toastTimer: number | null = null;
const blobCache = new Map<string, string>();

function clearTimers() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  if (elapsedTimer !== null) {
    window.clearInterval(elapsedTimer);
    elapsedTimer = null;
  }
}

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function caps() {
  return app.getHostCapabilities() as Record<string, unknown> | undefined;
}

function canSendMessage(): boolean {
  return Boolean(caps()?.message);
}

function canUpdateContext(): boolean {
  return Boolean(caps()?.updateModelContext);
}

function aspectCss(aspect: string): string {
  switch (aspect) {
    case "9:16": return "9 / 16";
    case "1:1": return "1 / 1";
    case "4:3": return "4 / 3";
    case "3:4": return "3 / 4";
    default: return "16 / 9";
  }
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function toFileUri(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  return /^[A-Za-z]:\//.test(normalized)
    ? `file:///${encodeURI(normalized)}`
    : `file://${encodeURI(normalized)}`;
}

async function openOutputFile(filePath: string) {
  const uri = toFileUri(filePath);
  try {
    const res = await (app as unknown as {
      request: (req: unknown, schema?: unknown) => Promise<{ isError?: boolean }>;
    }).request({
      method: "com.google.antigravity/toggle-aux-pane",
      params: { tabType: "fileView", uri },
    });
    if (!res?.isError) return;
  } catch {
    // Host does not support toggle-aux-pane; fall back to openLink
  }
  try {
    await app.openLink({ url: uri });
  } catch {
    showToast(filePath);
  }
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function fetchFullMediaUrl(item: MediaItem): Promise<string> {
  const cached = blobCache.get(item.id);
  if (cached) return cached;

  const chunks: Uint8Array[] = [];
  let offset = 0;
  let mimeType = item.mimeType;

  while (true) {
    const res = await app.callServerTool({
      name: "app_get_media",
      arguments: { id: item.id, offset, length: 4 * 1024 * 1024 },
    });
    const sc = res.structuredContent as {
      base64: string;
      mimeType: string;
      nextOffset: number | null;
    } | undefined;
    if (!sc?.base64) break;
    mimeType = sc.mimeType || mimeType;
    chunks.push(decodeBase64ToBytes(sc.base64));
    if (sc.nextOffset === null || sc.nextOffset === undefined) break;
    offset = sc.nextOffset;
  }

  const blob = new Blob(chunks as BlobPart[], { type: mimeType });
  const url = URL.createObjectURL(blob);
  blobCache.set(item.id, url);
  return url;
}

async function sendPromptMessage(text: string) {
  if (!canSendMessage()) return;
  await app.sendMessage({
    role: "user",
    content: [{ type: "text", text }],
  });
  showToast("Enviado para a conversa");
}

async function attachAsReference(item: MediaItem) {
  if (!canUpdateContext()) return;
  await app.updateModelContext({
    content: [
      {
        type: "text",
        text: `Reference ${item.kind} (${item.id}) saved at: ${item.path}\nOriginal prompt: ${item.prompt}`,
        _meta: {
          "com.google.antigravity/ui": {
            label: `Ref ${item.id}`,
            description: item.prompt.slice(0, 120),
          },
        },
      },
    ],
  });
  showToast(`Referência anexada (${item.id})`);
}

function makeBrand(label = "FlowDeck"): HTMLElement {
  const wrap = el("div", "fd-brand");
  wrap.append(brandMark(), el("span", "fd-wordmark", label));
  return wrap;
}

function renderLoading(promptText?: string) {
  clearTimers();
  root.replaceChildren();
  const shell = el("section", "fd-shell");
  const top = el("div", "fd-topbar");
  top.append(makeBrand("FlowDeck"));
  if (promptText) {
    top.append(el("span", "fd-prompt-inline", promptText));
  }
  const tags = el("div", "fd-tags");
  tags.append(el("span", "fd-tag", "Gerando"));
  top.append(tags);
  shell.append(top);

  const gridWrap = el("div", "fd-grid-wrap");
  const grid = el("div", "fd-grid fd-count-2");
  grid.append(el("div", "fd-skeleton"), el("div", "fd-skeleton"));
  gridWrap.append(grid);
  shell.append(gridWrap);
  root.append(shell);
}

function openLightbox(item: MediaItem) {
  lbMedia.replaceChildren();
  lbBar.replaceChildren();

  if (item.mimeType.startsWith("video/")) {
    const v = el("video");
    v.controls = true;
    v.autoplay = true;
    v.loop = true;
    v.src = item.thumbDataUri;
    lbMedia.append(v);
    void fetchFullMediaUrl(item).then((url) => { v.src = url; });
  } else {
    const img = el("img");
    img.alt = item.prompt;
    img.src = item.thumbDataUri;
    lbMedia.append(img);
    void fetchFullMediaUrl(item).then((url) => { img.src = url; });
  }

  lbBar.append(el("span", "fd-lb-prompt", item.prompt));
  const actions = el("div", "fd-stage-actions");

  const openBtn = el("button", "fd-btn", "Abrir");
  openBtn.type = "button";
  openBtn.onclick = () => void openOutputFile(item.path);
  actions.append(openBtn);

  const dlBtn = el("button", "fd-btn", "Baixar");
  dlBtn.type = "button";
  dlBtn.onclick = async () => {
    const url = await fetchFullMediaUrl(item);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${item.id}${item.path.slice(item.path.lastIndexOf("."))}`;
    a.click();
  };
  actions.append(dlBtn);

  if (canSendMessage()) {
    const varyBtn = el("button", "fd-btn fd-btn-primary", "Variar");
    varyBtn.type = "button";
    varyBtn.onclick = () =>
      void sendPromptMessage(
        `Gere 2 novas variações com flowdeck_generate_image (backend "${item.backend}", aspect "${item.aspect}"): "${item.prompt}"`,
      );
    actions.append(varyBtn);
  }

  lbBar.append(actions);
  lightbox.hidden = false;
}

function closeLightbox() {
  lightbox.hidden = true;
  lbMedia.replaceChildren();
}

function createMediaTile(item: MediaItem, allowDelete = false, onDeleted?: () => void): HTMLElement {
  const tile = el("div", "fd-tile");
  tile.style.aspectRatio = aspectCss(item.aspect);
  tile.tabIndex = 0;

  if (item.mimeType.startsWith("video/")) {
    const vid = el("video");
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = "metadata";
    void fetchFullMediaUrl(item).then((url) => { vid.src = url; });
    tile.addEventListener("mouseenter", () => void vid.play().catch(() => undefined));
    tile.addEventListener("mouseleave", () => vid.pause());
    tile.append(vid);
  } else {
    const img = el("img");
    img.src = item.thumbDataUri;
    img.alt = item.prompt;
    img.loading = "lazy";
    tile.append(img);
  }

  tile.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    openLightbox(item);
  });

  const scrim = el("div", "fd-tile-scrim");
  const top = el("div", "fd-tile-top");
  top.append(
    el(
      "span",
      "fd-tile-meta",
      item.kind === "video" ? `${item.durationSec ?? 6}s` : item.aspect,
    ),
  );

  const topActions = el("div", "fd-tile-top-actions");

  const openCircle = el("button", "fd-icon-circle");
  openCircle.type = "button";
  openCircle.title = "Abrir arquivo";
  openCircle.setAttribute("aria-label", "Abrir arquivo");
  openCircle.append(ICONS.open());
  openCircle.onclick = (e) => {
    e.stopPropagation();
    void openOutputFile(item.path);
  };
  topActions.append(openCircle);

  const dlCircle = el("button", "fd-icon-circle");
  dlCircle.type = "button";
  dlCircle.title = "Baixar";
  dlCircle.setAttribute("aria-label", "Baixar");
  dlCircle.append(ICONS.download());
  dlCircle.onclick = async (e) => {
    e.stopPropagation();
    const url = await fetchFullMediaUrl(item);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${item.id}${item.path.slice(item.path.lastIndexOf("."))}`;
    a.click();
  };
  topActions.append(dlCircle);

  if (allowDelete) {
    const delCircle = el("button", "fd-icon-circle fd-danger");
    delCircle.type = "button";
    delCircle.title = "Excluir";
    delCircle.setAttribute("aria-label", "Excluir");
    delCircle.append(ICONS.trash());
    delCircle.onclick = async (e) => {
      e.stopPropagation();
      if (delCircle.dataset.confirm !== "1") {
        delCircle.dataset.confirm = "1";
        showToast("Clique novamente para confirmar exclusão");
        window.setTimeout(() => { delCircle.dataset.confirm = ""; }, 3000);
        return;
      }
      await app.callServerTool({ name: "app_delete_item", arguments: { id: item.id } });
      showToast("Item excluído");
      onDeleted?.();
    };
    topActions.append(delCircle);
  }

  top.append(topActions);

  const dock = el("div", "fd-tile-dock");
  if (canSendMessage()) {
    const varyBtn = el("button", "fd-dock-btn");
    varyBtn.type = "button";
    varyBtn.append(ICONS.vary(), document.createTextNode("Variar"));
    varyBtn.onclick = (e) => {
      e.stopPropagation();
      void sendPromptMessage(
        `Gere 2 novas variações usando flowdeck_generate_image (backend "${item.backend}", aspect "${item.aspect}"): "${item.prompt}"`,
      );
    };
    dock.append(varyBtn);

    if (item.kind === "image") {
      const animBtn = el("button", "fd-dock-btn");
      animBtn.type = "button";
      animBtn.append(ICONS.animate(), document.createTextNode("Animar"));
      animBtn.onclick = (e) => {
        e.stopPropagation();
        void sendPromptMessage(
          `Anime este frame com flowdeck_generate_video usando start_frame "${item.path}" (backend "${item.backend}", aspect "${item.aspect}"): "${item.prompt}"`,
        );
      };
      dock.append(animBtn);
    }
  }

  if (canUpdateContext()) {
    const refBtn = el("button", "fd-dock-btn");
    refBtn.type = "button";
    refBtn.append(ICONS.ref(), document.createTextNode("Referência"));
    refBtn.onclick = (e) => {
      e.stopPropagation();
      void attachAsReference(item);
    };
    dock.append(refBtn);
  }

  scrim.append(top, dock);
  tile.append(scrim);
  return tile;
}

function renderStatus(data: StatusPayload) {
  clearTimers();
  root.replaceChildren();
  const shell = el("section", "fd-shell fd-shell-padded");

  const flow = data.backends.find((b) => b.backend === "flow");
  const hero = el("div", "fd-status-hero");
  const left = el("div");
  left.append(makeBrand("FlowDeck"));

  const metricStack = el("div", "fd-metric-stack");
  if (flow?.loggedIn && flow.credits != null) {
    metricStack.append(
      el("div", "fd-metric-value", String(flow.credits)),
      el("div", "fd-metric-label", "créditos disponíveis no Google Flow"),
    );
  } else if (flow?.loggedIn) {
    metricStack.append(
      el("div", "fd-metric-value", "Conectado"),
      el("div", "fd-metric-label", flow.plan ?? "Sessão Google Flow ativa"),
    );
  } else {
    metricStack.append(
      el("div", "fd-metric-value", "Offline"),
      el("div", "fd-metric-label", "Google Flow ainda não conectado"),
    );
  }
  left.append(metricStack);

  const actions = el("div", "fd-stage-actions");
  if (canSendMessage()) {
    if (!flow?.loggedIn) {
      const loginBtn = el("button", "fd-btn fd-btn-primary", "Conectar Google Flow");
      loginBtn.type = "button";
      loginBtn.onclick = () => void sendPromptMessage("Execute flowdeck_login para eu conectar minha conta do Google Flow.");
      actions.append(loginBtn);
    } else {
      const studioBtn = el("button", "fd-btn fd-btn-primary", "Abrir Studio");
      studioBtn.type = "button";
      studioBtn.onclick = () => void sendPromptMessage("Abra flowdeck_studio para mostrar minha biblioteca.");
      actions.append(studioBtn);
    }
  }
  hero.append(left, actions);
  shell.append(hero);

  if (data.loginInstruction) {
    const notice = el("div", "fd-notice", data.loginInstruction);
    notice.style.margin = "14px 0 0";
    shell.append(notice);
  }

  const rows = el("div", "fd-rows");
  for (const b of data.backends) {
    const row = el("div", "fd-row");
    const nameWrap = el("div", "fd-row-name");
    const dotClass = b.loggedIn ? "fd-dot-ok" : b.available ? "fd-dot-warn" : "fd-dot-off";
    nameWrap.append(el("span", `fd-status-dot ${dotClass}`));
    const label = b.backend === "flow" ? "Google Flow" : b.backend === "gemini_api" ? "Gemini API" : "Mock Local";
    nameWrap.append(document.createTextNode(label));

    const detailText = b.reason || b.plan || "";
    const detail = el("div", "fd-row-detail", detailText);
    const stateLabel = b.loggedIn
      ? b.backend === "mock"
        ? "Preview"
        : "Ativo"
      : b.available
        ? "Pronto"
        : "Inativo";
    const state = el("div", "fd-row-state", stateLabel);
    row.append(nameWrap, detail, state);
    rows.append(row);
  }
  shell.append(rows);

  const footer = el("div", "fd-status-footer");
  footer.append(el("span", undefined, data.outputsDir));
  footer.append(
    el(
      "span",
      undefined,
      `Limites: ${data.defaultLimits?.imageMaxCredits ?? 5} img / ${data.defaultLimits?.videoMaxCredits ?? 20} vídeo`,
    ),
  );
  shell.append(footer);
  root.append(shell);
}

function renderGallery(data: GalleryPayload) {
  clearTimers();
  root.replaceChildren();
  const shell = el("section", "fd-shell");

  const top = el("div", "fd-topbar");
  top.append(makeBrand("FlowDeck"));
  top.append(el("span", "fd-prompt-inline", data.prompt));
  const tags = el("div", "fd-tags");
  tags.append(el("span", "fd-tag", data.aspect));
  tags.append(el("span", "fd-tag", data.backend));
  top.append(tags);
  shell.append(top);

  const wrap = el("div", "fd-grid-wrap");
  if (data.items.length === 0) {
    wrap.append(el("div", "fd-empty", "Nenhuma mídia retornada."));
  } else {
    const countClass =
      data.items.length === 1 ? "fd-count-1" : data.items.length === 3 ? "fd-count-3" : "fd-count-2";
    const grid = el("div", `fd-grid ${countClass}`);
    for (const item of data.items) {
      grid.append(createMediaTile(item));
    }
    wrap.append(grid);
  }
  shell.append(wrap);
  root.append(shell);
}

function renderJob(data: JobPayload) {
  clearTimers();
  root.replaceChildren();
  const { job, items } = data;
  const shell = el("section", "fd-shell");

  const top = el("div", "fd-topbar");
  top.append(makeBrand("FlowDeck"));
  top.append(el("span", "fd-prompt-inline", job.prompt));
  const tags = el("div", "fd-tags");
  tags.append(el("span", "fd-tag", job.aspect));
  tags.append(el("span", "fd-tag", job.backend));
  top.append(tags);
  shell.append(top);

  const startMs = Date.parse(job.createdAt) || Date.now();

  if (job.status === "queued" || job.status === "running") {
    const wrap = el("div", "fd-stage-wrap");
    const vf = el("div", "fd-viewfinder");
    vf.append(
      el("span", "fd-vf-corner fd-vf-tl"),
      el("span", "fd-vf-corner fd-vf-tr"),
      el("span", "fd-vf-corner fd-vf-bl"),
      el("span", "fd-vf-corner fd-vf-br"),
    );

    const pct = Math.max(4, Math.min(99, Math.round(job.progressPct)));
    vf.append(el("div", "fd-vf-pct", `${pct}%`));
    vf.append(el("div", "fd-vf-label", job.message));

    const timer = el("div", "fd-vf-timer", formatClock((Date.now() - startMs) / 1000));
    vf.append(timer);

    const progress = el("div", "fd-vf-progress");
    const bar = el("div", "fd-vf-progress-bar");
    bar.style.width = `${pct}%`;
    progress.append(bar);
    vf.append(progress);

    wrap.append(vf);
    shell.append(wrap);

    elapsedTimer = window.setInterval(() => {
      timer.textContent = formatClock((Date.now() - startMs) / 1000);
    }, 1000);
    pollTimer = window.setInterval(async () => {
      try {
        const res = await app.callServerTool({
          name: "app_job_status",
          arguments: { job_id: job.id },
        });
        if (res.structuredContent) {
          renderPayload(res.structuredContent as unknown as ViewPayload);
        }
      } catch {
        // Retry next interval
      }
    }, 3000);
  } else if (job.status === "needs_user") {
    shell.append(el("div", "fd-notice fd-notice-warn", job.message));
  } else if (job.status === "error") {
    shell.append(
      el(
        "div",
        "fd-notice fd-notice-err",
        `${job.message}${job.error ? ` (${job.error})` : ""}`,
      ),
    );
  } else if (job.status === "done" && items.length > 0) {
    const item = items[0];
    const wrap = el("div", "fd-stage-wrap");
    const stage = el("div", "fd-media-stage");
    if (item.mimeType.startsWith("video/")) {
      const video = el("video");
      video.controls = true;
      video.playsInline = true;
      void fetchFullMediaUrl(item).then((url) => { video.src = url; });
      stage.append(video);
    } else {
      const img = el("img");
      img.src = item.thumbDataUri;
      img.alt = item.prompt;
      img.onclick = () => openLightbox(item);
      stage.append(img);

      const playOverlay = el("div", "fd-stage-play");
      playOverlay.append(ICONS.animate());
      stage.append(playOverlay);
    }
    const durBadge = el("div", "fd-stage-badge", `Vídeo ${formatClock(item.durationSec ?? 6)}`);
    stage.append(durBadge);
    wrap.append(stage);
    shell.append(wrap);

    const footer = el("div", "fd-stage-footer");
    footer.append(el("span", "fd-stage-note", item.note ?? item.path));
    const actions = el("div", "fd-stage-actions");
    if (canUpdateContext()) {
      const refBtn = el("button", "fd-btn", "Referência");
      refBtn.type = "button";
      refBtn.onclick = () => void attachAsReference(item);
      actions.append(refBtn);
    }
    const openBtn = el("button", "fd-btn fd-btn-primary", "Abrir arquivo");
    openBtn.type = "button";
    openBtn.onclick = () => void openOutputFile(item.path);
    actions.append(openBtn);
    footer.append(actions);
    shell.append(footer);
  }

  root.append(shell);
}

function renderLibrary(data: LibraryPayload) {
  clearTimers();
  currentLibrary = data;
  root.replaceChildren();
  const shell = el("section", "fd-shell");

  const top = el("div", "fd-topbar");
  top.append(makeBrand("FlowDeck Studio"));

  const right = el("div", "fd-studio-right");
  right.append(el("span", "fd-studio-count", `${data.total} itens`));

  const seg = el("div", "fd-segmented");
  for (const [key, label] of [
    ["all", "Tudo"],
    ["image", "Imagens"],
    ["video", "Vídeos"],
  ] as const) {
    const b = el("button", `fd-seg-btn ${libraryFilter === key ? "is-active" : ""}`, label);
    b.type = "button";
    b.onclick = () => {
      libraryFilter = key;
      renderLibrary(data);
    };
    seg.append(b);
  }
  right.append(seg);

  const refreshBtn = el("button", "fd-icon-circle fd-icon-circle-flat");
  refreshBtn.type = "button";
  refreshBtn.title = "Atualizar";
  refreshBtn.setAttribute("aria-label", "Atualizar");
  refreshBtn.append(ICONS.refresh());
  refreshBtn.onclick = async () => {
    const res = await app.callServerTool({
      name: "app_list_library",
      arguments: { limit: 24 },
    });
    if (res.structuredContent) {
      renderLibrary(res.structuredContent as unknown as LibraryPayload);
    }
  };
  right.append(refreshBtn);
  top.append(right);
  shell.append(top);

  const wrap = el("div", "fd-grid-wrap");
  const visible = data.items.filter((i) => libraryFilter === "all" || i.kind === libraryFilter);
  if (visible.length === 0) {
    wrap.append(el("div", "fd-empty", "Nenhum item nesta categoria."));
  } else {
    const countClass = visible.length === 3 ? "fd-count-3" : visible.length === 2 ? "fd-count-2" : "";
    const grid = el("div", `fd-grid ${countClass}`.trim());
    for (const item of visible) {
      grid.append(
        createMediaTile(item, true, async () => {
          const res = await app.callServerTool({
            name: "app_list_library",
            arguments: { limit: 24 },
          });
          if (res.structuredContent) {
            renderLibrary(res.structuredContent as unknown as LibraryPayload);
          }
        }),
      );
    }
    wrap.append(grid);
  }
  shell.append(wrap);

  if (data.nextCursor && currentLibrary) {
    const moreWrap = el("div", "fd-more-wrap");
    const moreBtn = el("button", "fd-btn", "Carregar mais");
    moreBtn.type = "button";
    moreBtn.onclick = async () => {
      const res = await app.callServerTool({
        name: "app_list_library",
        arguments: { limit: 24, cursor: data.nextCursor },
      });
      const next = res.structuredContent as unknown as LibraryPayload | undefined;
      if (next) {
        renderLibrary({
          ...next,
          items: [...data.items, ...next.items],
        });
      }
    };
    moreWrap.append(moreBtn);
    shell.append(moreWrap);
  }

  root.append(shell);
}

function renderPayload(payload: ViewPayload | undefined) {
  if (!payload || typeof payload !== "object") {
    renderLoading();
    return;
  }
  switch (payload.kind) {
    case "status": renderStatus(payload); break;
    case "gallery": renderGallery(payload); break;
    case "job": renderJob(payload); break;
    case "library": renderLibrary(payload); break;
    default: renderLoading();
  }
}

lbClose.addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).dataset.close === "1") closeLightbox();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
});

app.ontoolinput = ({ arguments: args }) => {
  const prompt = typeof (args as { prompt?: unknown })?.prompt === "string"
    ? (args as { prompt: string }).prompt
    : undefined;
  renderLoading(prompt);
};

app.ontoolresult = (result) => {
  renderPayload(result.structuredContent as unknown as ViewPayload | undefined);
};

app.ontoolcancelled = () => {
  clearTimers();
  root.replaceChildren(el("div", "fd-notice fd-notice-warn", "Execução cancelada."));
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function boot() {
  renderLoading();
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

void boot();
