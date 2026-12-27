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

const root = document.getElementById("root")!;
const lightbox = document.getElementById("lightbox")!;
const lbMedia = document.getElementById("lb-media")!;
const lbMeta = document.getElementById("lb-meta")!;
const lbClose = document.getElementById("lb-close")!;
const toastEl = document.getElementById("toast")!;

const app = new App({ name: "GemFlow", version: "0.1.0" }, {});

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
  }, 2400);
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
    case "9:16":
      return "9 / 16";
    case "1:1":
      return "1 / 1";
    case "4:3":
      return "4 / 3";
    case "3:4":
      return "3 / 4";
    default:
      return "16 / 9";
  }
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
    // Fallback below for hosts without toggle-aux-pane
  }
  try {
    await app.openLink({ url: uri });
  } catch {
    showToast(`Arquivo salvo em: ${filePath}`);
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
  showToast("Prompt enviado para a conversa");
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
            label: `Ref: ${item.id}`,
            description: item.prompt.slice(0, 120),
          },
        },
      },
    ],
  });
  showToast(`Adicionado como referência (${item.id})`);
}

function makeBrandHeader(title: string, subtitle: string, badges: HTMLElement[]): HTMLElement {
  const header = el("div", "gf-header");
  const brand = el("div", "gf-brand");
  const logo = el("div", "gf-logo", "✦");
  const titles = el("div");
  titles.append(el("h2", "gf-title", title));
  if (subtitle) {
    titles.append(el("p", "gf-subtitle", subtitle));
  }
  brand.append(logo, titles);
  const badgeRow = el("div", "gf-badges");
  for (const b of badges) badgeRow.append(b);
  header.append(brand, badgeRow);
  return header;
}

function makePill(text: string, tone?: "ok" | "warn" | "err" | "accent", dot = false): HTMLElement {
  const cls = tone ? `gf-pill gf-pill-${tone}` : "gf-pill";
  const pill = el("span", cls);
  if (dot) pill.append(el("span", "gf-dot"));
  pill.append(document.createTextNode(text));
  return pill;
}

function renderLoading(promptText?: string) {
  clearTimers();
  root.replaceChildren();
  const card = el("section", "gf-card");
  card.append(
    makeBrandHeader(
      "GemFlow",
      promptText ? `Preparando: ${promptText}` : "Processando…",
      [makePill("gerando", "accent", true)],
    ),
  );
  const grid = el("div", "gf-grid gf-count-2");
  grid.append(el("div", "gf-skeleton"), el("div", "gf-skeleton"));
  card.append(grid);
  root.append(card);
}

function openLightbox(item: MediaItem) {
  lbMedia.replaceChildren();
  lbMeta.replaceChildren();

  const mediaWrap = el("div");
  if (item.mimeType.startsWith("video/")) {
    const v = el("video");
    v.controls = true;
    v.autoplay = true;
    v.loop = true;
    v.src = item.thumbDataUri;
    mediaWrap.append(v);
    void fetchFullMediaUrl(item).then((url) => {
      v.src = url;
    });
  } else {
    const img = el("img");
    img.alt = item.prompt;
    img.src = item.thumbDataUri;
    mediaWrap.append(img);
    void fetchFullMediaUrl(item).then((url) => {
      img.src = url;
    });
  }
  lbMedia.append(mediaWrap);

  const info = el("div");
  info.append(el("div", "gf-title", item.prompt.slice(0, 140)));
  info.append(
    el(
      "div",
      "gf-subtitle",
      `${item.backend} · ${item.model} · ${item.aspect} · ${item.width}×${item.height}`,
    ),
  );

  const actions = el("div", "gf-badges");
  const openBtn = el("button", "gf-btn", "Abrir arquivo");
  openBtn.type = "button";
  openBtn.onclick = () => void openOutputFile(item.path);
  actions.append(openBtn);

  const dlBtn = el("button", "gf-btn", "Baixar");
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
    const varyBtn = el("button", "gf-btn gf-btn-primary", "Variar");
    varyBtn.type = "button";
    varyBtn.onclick = () =>
      void sendPromptMessage(
        `Use gemflow_generate_image to create 2 fresh variations of: "${item.prompt}" (aspect ${item.aspect}, backend "${item.backend}").`,
      );
    actions.append(varyBtn);
  }

  lbMeta.append(info, actions);
  lightbox.hidden = false;
}

function closeLightbox() {
  lightbox.hidden = true;
  lbMedia.replaceChildren();
}

function createMediaTile(item: MediaItem, allowDelete = false, onDeleted?: () => void): HTMLElement {
  const tile = el("div", "gf-tile");
  tile.style.aspectRatio = aspectCss(item.aspect);
  tile.tabIndex = 0;

  if (item.mimeType.startsWith("video/")) {
    const vid = el("video");
    vid.muted = true;
    vid.loop = true;
    vid.playsInline = true;
    vid.preload = "metadata";
    void fetchFullMediaUrl(item).then((url) => {
      vid.src = url;
    });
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

  const overlay = el("div", "gf-tile-overlay");
  const top = el("div", "gf-tile-top");
  top.append(el("span", "gf-tile-badge", item.kind === "video" ? `VIDEO ${item.durationSec ?? ""}s` : item.aspect));
  top.append(el("span", "gf-tile-badge", item.backend));

  const actions = el("div", "gf-tile-actions");

  const openBtn = el("button", "gf-chip", "Abrir");
  openBtn.type = "button";
  openBtn.onclick = (e) => {
    e.stopPropagation();
    void openOutputFile(item.path);
  };
  actions.append(openBtn);

  if (canSendMessage()) {
    const varyBtn = el("button", "gf-chip", "Variar");
    varyBtn.type = "button";
    varyBtn.onclick = (e) => {
      e.stopPropagation();
      void sendPromptMessage(
        `Gere 2 novas variações usando gemflow_generate_image com backend "${item.backend}", aspect "${item.aspect}", prompt: "${item.prompt}".`,
      );
    };
    actions.append(varyBtn);

    if (item.kind === "image") {
      const animBtn = el("button", "gf-chip", "Animar");
      animBtn.type = "button";
      animBtn.onclick = (e) => {
        e.stopPropagation();
        void sendPromptMessage(
          `Anime esta imagem com gemflow_generate_video usando start_frame "${item.path}", backend "${item.backend}", aspect "${item.aspect}", prompt: "${item.prompt}".`,
        );
      };
      actions.append(animBtn);
    }
  }

  if (canUpdateContext()) {
    const refBtn = el("button", "gf-chip", "Usar ref");
    refBtn.type = "button";
    refBtn.onclick = (e) => {
      e.stopPropagation();
      void attachAsReference(item);
    };
    actions.append(refBtn);
  }

  if (allowDelete) {
    const delBtn = el("button", "gf-chip gf-chip-danger", "Excluir");
    delBtn.type = "button";
    delBtn.onclick = async (e) => {
      e.stopPropagation();
      if (delBtn.dataset.confirm !== "1") {
        delBtn.dataset.confirm = "1";
        delBtn.textContent = "Confirmar?";
        window.setTimeout(() => {
          if (delBtn.isConnected) {
            delBtn.dataset.confirm = "";
            delBtn.textContent = "Excluir";
          }
        }, 3000);
        return;
      }
      await app.callServerTool({ name: "app_delete_item", arguments: { id: item.id } });
      showToast("Item excluído");
      onDeleted?.();
    };
    actions.append(delBtn);
  }

  overlay.append(top, actions);
  tile.append(overlay);
  return tile;
}

function renderStatus(data: StatusPayload) {
  clearTimers();
  root.replaceChildren();
  const card = el("section", "gf-card");
  const flow = data.backends.find((b) => b.backend === "flow");
  const badges: HTMLElement[] = [makePill(`v${data.version}`)];
  if (flow?.loggedIn) {
    badges.push(makePill(flow.credits != null ? `${flow.credits} créditos` : "Flow conectado", "ok", true));
  } else {
    badges.push(makePill("Flow offline", "warn", true));
  }

  card.append(makeBrandHeader("GemFlow Studio", data.outputsDir, badges));

  if (data.loginInstruction) {
    card.append(el("div", "gf-callout", data.loginInstruction));
  }

  const grid = el("div", "gf-backends");
  for (const b of data.backends) {
    const bc = el("div", "gf-backend-card");
    const head = el("div", "gf-backend-head");
    const label = b.backend === "flow" ? "Google Flow" : b.backend === "gemini_api" ? "Gemini API" : "Mock Local";
    head.append(el("span", "gf-backend-name", label));
    head.append(
      b.loggedIn
        ? makePill("ativo", "ok", true)
        : b.available
          ? makePill("pronto", "warn")
          : makePill("inativo", "err"),
    );
    bc.append(head);
    if (b.plan) bc.append(el("div", "gf-backend-desc", b.plan));
    if (b.credits != null) bc.append(el("div", "gf-backend-desc", `Saldo: ${b.credits} créditos`));
    if (b.reason) bc.append(el("div", "gf-backend-desc", b.reason));
    grid.append(bc);
  }
  card.append(grid);

  const footer = el("div", "gf-meta-row");
  const left = el(
    "span",
    undefined,
    `Teto padrão: ${data.defaultLimits?.imageMaxCredits ?? 5} créd (img) · ${data.defaultLimits?.videoMaxCredits ?? 20} créd (vídeo) · ${data.totalMediaItems ?? 0} mídias`,
  );
  const actions = el("div", "gf-badges");
  if (canSendMessage()) {
    if (!flow?.loggedIn) {
      const loginBtn = el("button", "gf-btn gf-btn-primary", "Fazer login no Flow");
      loginBtn.type = "button";
      loginBtn.onclick = () => void sendPromptMessage("Execute gemflow_login para eu conectar minha conta do Google Flow.");
      actions.append(loginBtn);
    }
    const studioBtn = el("button", "gf-btn", "Abrir Studio");
    studioBtn.type = "button";
    studioBtn.onclick = () => void sendPromptMessage("Abra gemflow_studio para mostrar minha biblioteca.");
    actions.append(studioBtn);
  }
  footer.append(left, actions);
  card.append(footer);
  root.append(card);
}

function renderGallery(data: GalleryPayload) {
  clearTimers();
  root.replaceChildren();
  const card = el("section", "gf-card");
  const badges = [
    makePill(data.backend, "accent"),
    makePill(data.aspect),
    makePill(`${data.totalCredits} créd`),
  ];
  card.append(makeBrandHeader("Galeria GemFlow", data.prompt, badges));

  if (data.items.length === 0) {
    card.append(el("div", "gf-empty", "Nenhuma mídia retornada."));
  } else {
    const countClass = data.items.length === 1 ? "gf-count-1" : "gf-count-2";
    const grid = el("div", `gf-grid ${countClass}`);
    for (const item of data.items) {
      grid.append(createMediaTile(item));
    }
    card.append(grid);
  }
  root.append(card);
}

function renderJob(data: JobPayload) {
  clearTimers();
  root.replaceChildren();
  const { job, items } = data;
  const card = el("section", "gf-card");

  const tone =
    job.status === "done"
      ? "ok"
      : job.status === "error"
        ? "err"
        : job.status === "needs_user"
          ? "warn"
          : "accent";

  const elapsedNode = makePill("0s");
  const badges = [makePill(job.status, tone, true), makePill(job.backend), elapsedNode];
  card.append(makeBrandHeader("Geração de Vídeo", job.prompt, badges));

  const startMs = Date.parse(job.createdAt) || Date.now();
  const updateElapsed = () => {
    const secs = Math.max(0, Math.round((Date.now() - startMs) / 1000));
    elapsedNode.textContent = `${secs}s`;
  };
  updateElapsed();

  if (job.status === "queued" || job.status === "running") {
    const track = el("div", "gf-progress-track");
    const fill = el("div", "gf-progress-fill");
    fill.style.width = `${Math.max(8, Math.min(98, job.progressPct))}%`;
    track.append(fill);
    card.append(track);
    card.append(el("div", "gf-meta-row", job.message));

    elapsedTimer = window.setInterval(updateElapsed, 1000);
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
        // Retry next tick while view stays alive.
      }
    }, 3000);
  } else if (job.status === "needs_user") {
    card.append(
      el(
        "div",
        "gf-callout gf-callout-warn",
        `Ação necessária na janela do Chrome: ${job.message}`,
      ),
    );
  } else if (job.status === "error") {
    card.append(
      el(
        "div",
        "gf-callout gf-callout-err",
        `${job.message}${job.error ? ` — ${job.error}` : ""}`,
      ),
    );
  } else if (job.status === "done" && items.length > 0) {
    const item = items[0];
    const stage = el("div", "gf-video-stage");
    if (item.mimeType.startsWith("video/")) {
      const video = el("video");
      video.controls = true;
      video.playsInline = true;
      void fetchFullMediaUrl(item).then((url) => {
        video.src = url;
      });
      stage.append(video);
    } else {
      const img = el("img");
      img.src = item.thumbDataUri;
      img.alt = item.prompt;
      img.style.cursor = "zoom-in";
      img.onclick = () => openLightbox(item);
      stage.append(img);
    }
    card.append(stage);

    const footer = el("div", "gf-meta-row");
    footer.append(el("span", undefined, item.note ?? item.path));
    const actions = el("div", "gf-badges");
    const openBtn = el("button", "gf-btn", "Abrir arquivo");
    openBtn.type = "button";
    openBtn.onclick = () => void openOutputFile(item.path);
    actions.append(openBtn);
    if (canUpdateContext()) {
      const refBtn = el("button", "gf-btn", "Usar ref");
      refBtn.type = "button";
      refBtn.onclick = () => void attachAsReference(item);
      actions.append(refBtn);
    }
    footer.append(actions);
    card.append(footer);
  }

  root.append(card);
}

function renderLibrary(data: LibraryPayload) {
  clearTimers();
  currentLibrary = data;
  root.replaceChildren();
  const card = el("section", "gf-card");
  card.append(
    makeBrandHeader(
      "GemFlow Studio",
      data.outputsDir,
      [makePill(`${data.total} mídias`, "accent")],
    ),
  );

  const toolbar = el("div", "gf-toolbar");
  const filterGroup = el("div", "gf-badges");
  for (const [key, label] of [
    ["all", "Tudo"],
    ["image", "Imagens"],
    ["video", "Vídeos"],
  ] as const) {
    const b = el("button", `gf-btn ${libraryFilter === key ? "gf-btn-active" : ""}`, label);
    b.type = "button";
    b.onclick = () => {
      libraryFilter = key;
      renderLibrary(data);
    };
    filterGroup.append(b);
  }
  toolbar.append(filterGroup);

  const refreshBtn = el("button", "gf-btn", "Atualizar");
  refreshBtn.type = "button";
  refreshBtn.onclick = async () => {
    const res = await app.callServerTool({
      name: "app_list_library",
      arguments: { limit: 24 },
    });
    if (res.structuredContent) {
      renderLibrary(res.structuredContent as unknown as LibraryPayload);
    }
  };
  toolbar.append(refreshBtn);
  card.append(toolbar);

  const visible = data.items.filter((i) => libraryFilter === "all" || i.kind === libraryFilter);
  if (visible.length === 0) {
    card.append(el("div", "gf-empty", "Nenhuma mídia nesta categoria ainda. Peça uma imagem ou vídeo no chat!"));
  } else {
    const grid = el("div", "gf-grid");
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
    card.append(grid);
  }

  if (data.nextCursor && currentLibrary) {
    const moreBtn = el("button", "gf-btn", "Carregar mais");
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
    card.append(moreBtn);
  }

  root.append(card);
}

function renderPayload(payload: ViewPayload | undefined) {
  if (!payload || typeof payload !== "object") {
    renderLoading();
    return;
  }
  switch (payload.kind) {
    case "status":
      renderStatus(payload);
      break;
    case "gallery":
      renderGallery(payload);
      break;
    case "job":
      renderJob(payload);
      break;
    case "library":
      renderLibrary(payload);
      break;
    default:
      renderLoading();
  }
}

lbClose.addEventListener("click", closeLightbox);
lightbox.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).dataset.close === "1") closeLightbox();
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !lightbox.hidden) closeLightbox();
});

// Register all handlers BEFORE app.connect() so no notification is missed.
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
  root.replaceChildren(el("div", "gf-callout gf-callout-warn", "Execução cancelada."));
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
