import crypto from "node:crypto";
import {
  aspectToDimensions,
  type BackendSessionStatus,
  type GenerateImageRequest,
  type GenerateVideoRequest,
  type GeneratedMediaDraft,
  type GenerationBackend,
  type VideoProgressUpdate,
} from "./types.js";

function escapeXml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface Palette {
  name: string;
  skyTop: string;
  skyMid: string;
  skyBot: string;
  sun: string;
  far: string;
  mid: string;
  near: string;
  accent: string;
}

const PALETTES: Palette[] = [
  {
    name: "dusk-ridge",
    skyTop: "#131722",
    skyMid: "#363b47",
    skyBot: "#c49468",
    sun: "#f4dec1",
    far: "#2b303a",
    mid: "#1b1e24",
    near: "#0f1013",
    accent: "#e5c29b",
  },
  {
    name: "nordic-fog",
    skyTop: "#1e262c",
    skyMid: "#4d5d66",
    skyBot: "#b7c4c9",
    sun: "#e6eef0",
    far: "#49565e",
    mid: "#2b343a",
    near: "#13171a",
    accent: "#d6e2e6",
  },
  {
    name: "warm-concrete",
    skyTop: "#1c1a18",
    skyMid: "#4f4840",
    skyBot: "#b0a393",
    sun: "#efe8dc",
    far: "#3f3a34",
    mid: "#262320",
    near: "#121110",
    accent: "#d6cbbd",
  },
  {
    name: "ocean-steel",
    skyTop: "#11181f",
    skyMid: "#2c3d4a",
    skyBot: "#8ea0a8",
    sun: "#dde7ea",
    far: "#24323c",
    mid: "#162028",
    near: "#0c1115",
    accent: "#c6d4da",
  },
];

function renderSceneSvg(opts: {
  seed: string;
  aspect: GenerateImageRequest["aspect"];
  width: number;
  height: number;
  labelLeft: string;
  labelRight?: string;
  isVideo?: boolean;
  minimal?: boolean;
  forcePalette?: number;
  forceScene?: number;
}): string {
  const hash = crypto.createHash("sha256").update(opts.seed).digest();
  const palette = PALETTES[(opts.forcePalette ?? hash[0]) % PALETTES.length];
  const sceneType = (opts.forceScene ?? hash[1]) % 3;
  const uid = hash.subarray(0, 4).toString("hex");
  const w = opts.width;
  const h = opts.height;
  const sunX = Math.round(w * (0.28 + (hash[2] / 255) * 0.44));
  const sunY = Math.round(h * (0.34 + (hash[3] / 255) * 0.22));
  const sunR = Math.round(Math.min(w, h) * (0.08 + (hash[4] / 255) * 0.06));
  const horizonY = Math.round(h * (0.56 + (hash[5] / 255) * 0.08));

  let sceneLayers = "";

  if (sceneType === 0) {
    // Layered mountain ridges with atmospheric haze
    const p1 = `M 0 ${horizonY + 10} Q ${w * 0.18} ${horizonY - h * 0.16} ${w * 0.36} ${horizonY - h * 0.04} T ${w * 0.72} ${horizonY - h * 0.12} T ${w} ${horizonY - h * 0.02} L ${w} ${h} L 0 ${h} Z`;
    const p2 = `M 0 ${horizonY + h * 0.09} Q ${w * 0.22} ${horizonY - h * 0.05} ${w * 0.48} ${horizonY + h * 0.06} T ${w * 0.85} ${horizonY - h * 0.02} L ${w} ${horizonY + h * 0.08} L ${w} ${h} L 0 ${h} Z`;
    const p3 = `M 0 ${horizonY + h * 0.2} Q ${w * 0.32} ${horizonY + h * 0.1} ${w * 0.6} ${horizonY + h * 0.22} T ${w} ${horizonY + h * 0.14} L ${w} ${h} L 0 ${h} Z`;
    sceneLayers = `
      <circle cx="${sunX}" cy="${sunY}" r="${sunR * 2.4}" fill="url(#glow-${uid})"/>
      <circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${palette.sun}" opacity="0.9"/>
      <path d="${p1}" fill="${palette.far}"/>
      <rect x="0" y="${horizonY - h * 0.04}" width="${w}" height="${h * 0.22}" fill="url(#haze-${uid})"/>
      <path d="${p2}" fill="${palette.mid}"/>
      <path d="${p3}" fill="${palette.near}"/>`;
  } else if (sceneType === 1) {
    // Minimal brutalist architectural shadows & light shaft
    const col1X = Math.round(w * 0.14);
    const col1W = Math.round(w * 0.24);
    const col2X = Math.round(w * 0.62);
    const col2W = Math.round(w * 0.28);
    const beamTopX = Math.round(w * (0.35 + (hash[6] / 255) * 0.2));
    sceneLayers = `
      <polygon points="${beamTopX},0 ${beamTopX + w * 0.26},0 ${w * 0.92},${h} ${w * 0.18},${h}" fill="${palette.sun}" opacity="0.16"/>
      <rect x="${col1X}" y="${Math.round(h * 0.12)}" width="${col1W}" height="${h}" fill="${palette.far}"/>
      <rect x="${col1X + col1W}" y="${Math.round(h * 0.26)}" width="${Math.round(w * 0.07)}" height="${h}" fill="${palette.mid}"/>
      <rect x="${col2X}" y="0" width="${col2W}" height="${h}" fill="${palette.mid}"/>
      <rect x="${Math.round(w * 0.44)}" y="${Math.round(h * 0.62)}" width="${Math.round(w * 0.12)}" height="${Math.round(h * 0.38)}" fill="${palette.accent}" opacity="0.72"/>
      <polygon points="0,${Math.round(h * 0.78)} ${w},${Math.round(h * 0.68)} ${w},${h} 0,${h}" fill="${palette.near}"/>`;
  } else {
    // Still water horizon with soft vertical sun reflection
    const reflW = Math.round(sunR * 1.9);
    const bars = Array.from({ length: 7 }, (_, i) => {
      const y = horizonY + 10 + i * Math.round((h - horizonY) / 9);
      const bw = Math.round(reflW * (1 - i * 0.06) * (0.7 + ((hash[6 + i] ?? 128) / 255) * 0.5));
      return `<rect x="${sunX - Math.round(bw / 2)}" y="${y}" width="${bw}" height="${Math.max(2, Math.round(h * 0.008))}" rx="2" fill="${palette.sun}" opacity="${(0.5 - i * 0.06).toFixed(2)}"/>`;
    }).join("");
    sceneLayers = `
      <circle cx="${sunX}" cy="${horizonY - sunR * 0.55}" r="${sunR * 2.5}" fill="url(#glow-${uid})"/>
      <circle cx="${sunX}" cy="${horizonY - sunR * 0.55}" r="${sunR}" fill="${palette.sun}" opacity="0.92"/>
      <rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="url(#sea-${uid})"/>
      ${bars}
      <line x1="0" y1="${horizonY}" x2="${w}" y2="${horizonY}" stroke="${palette.sun}" stroke-opacity="0.22" stroke-width="1"/>`;
  }

  const cornerPad = Math.round(Math.min(w, h) * 0.045);
  const cornerLen = Math.round(Math.min(w, h) * 0.04);
  const hud = opts.minimal
    ? ""
    : `
      <g stroke="rgba(255,255,255,0.22)" stroke-width="1.2" fill="none">
        <path d="M ${cornerPad} ${cornerPad + cornerLen} L ${cornerPad} ${cornerPad} L ${cornerPad + cornerLen} ${cornerPad}"/>
        <path d="M ${w - cornerPad - cornerLen} ${cornerPad} L ${w - cornerPad} ${cornerPad} L ${w - cornerPad} ${cornerPad + cornerLen}"/>
        <path d="M ${cornerPad} ${h - cornerPad - cornerLen} L ${cornerPad} ${h - cornerPad} L ${cornerPad + cornerLen} ${h - cornerPad}"/>
        <path d="M ${w - cornerPad - cornerLen} ${h - cornerPad} L ${w - cornerPad} ${h - cornerPad} L ${w - cornerPad} ${h - cornerPad - cornerLen}"/>
      </g>
      <text x="${cornerPad + 4}" y="${h - cornerPad - 6}" font-family="ui-monospace,SFMono-Regular,Consolas,monospace" font-size="${Math.max(10, Math.round(Math.min(w, h) * 0.017))}" letter-spacing="0.08em" fill="rgba(255,255,255,0.62)">${escapeXml(opts.labelLeft)}</text>
      ${opts.labelRight ? `<text x="${w - cornerPad - 4}" y="${h - cornerPad - 6}" text-anchor="end" font-family="ui-monospace,SFMono-Regular,Consolas,monospace" font-size="${Math.max(10, Math.round(Math.min(w, h) * 0.017))}" letter-spacing="0.08em" fill="rgba(255,255,255,0.62)">${escapeXml(opts.labelRight)}</text>` : ""}`;

  const playIcon = opts.isVideo && !opts.minimal
    ? `<g transform="translate(${w / 2}, ${h / 2})">
         <circle r="${Math.round(Math.min(w, h) * 0.075)}" fill="rgba(22,23,24,0.72)" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>
         <polygon points="-7,-11 -7,11 13,0" fill="#ffffff"/>
       </g>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="sky-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.skyTop}"/>
      <stop offset="56%" stop-color="${palette.skyMid}"/>
      <stop offset="100%" stop-color="${palette.skyBot}"/>
    </linearGradient>
    <radialGradient id="glow-${uid}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${palette.sun}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${palette.sun}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="haze-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.skyBot}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${palette.skyBot}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="${palette.skyBot}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="sea-${uid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.far}"/>
      <stop offset="100%" stop-color="${palette.near}"/>
    </linearGradient>
    <radialGradient id="vig-${uid}" cx="50%" cy="50%" r="70%">
      <stop offset="55%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0.48)"/>
    </radialGradient>
    <filter id="grain-${uid}">
      <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="2" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.06"/></feComponentTransfer>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky-${uid})"/>
  ${sceneLayers}
  <rect width="${w}" height="${h}" fill="url(#vig-${uid})"/>
  <rect width="${w}" height="${h}" filter="url(#grain-${uid})" opacity="0.6"/>
  ${playIcon}
  ${hud}
</svg>`;
}

export class MockBackend implements GenerationBackend {
  readonly name = "mock" as const;
  private readonly videoDelayMs: number;

  constructor(options?: { videoDelayMs?: number }) {
    this.videoDelayMs = options?.videoDelayMs ?? 1800;
  }

  async checkStatus(): Promise<BackendSessionStatus> {
    return {
      backend: "mock",
      available: true,
      loggedIn: true,
      plan: "Preview local",
      credits: 0,
      reason: "Render local para testar galeria e fluxos sem gasto.",
    };
  }

  async generateImages(req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    const { width, height } = aspectToDimensions(req.aspect, 768);
    const model = req.model ?? "nano-banana-preview";
    const drafts: GeneratedMediaDraft[] = [];

    for (let i = 0; i < req.count; i++) {
      const seed = `${req.prompt}|${req.aspect}|frame-${i}|${i * 97}`;
      const svg = renderSceneSvg({
        seed,
        aspect: req.aspect,
        width,
        height,
        labelLeft: `${i === 0 ? "35MM" : "50MM"}  ${req.aspect}`,
        labelRight: "MOCK PREVIEW",
        forcePalette: i % PALETTES.length,
        forceScene: i % 3,
      });
      const thumbSvg = renderSceneSvg({
        seed,
        aspect: req.aspect,
        width: Math.round(width / 2),
        height: Math.round(height / 2),
        labelLeft: req.aspect,
        minimal: true,
        forcePalette: i % PALETTES.length,
        forceScene: i % 3,
      });
      drafts.push({
        kind: "image",
        buffer: Buffer.from(svg, "utf8"),
        ext: ".svg",
        mimeType: "image/svg+xml",
        model,
        aspect: req.aspect,
        width,
        height,
        creditsUsed: 0,
        estimatedCostUsd: 0,
        thumbDataUri: `data:image/svg+xml;base64,${Buffer.from(thumbSvg, "utf8").toString("base64")}`,
        note: "Preview local (0 créditos).",
      });
    }
    return drafts;
  }

  async generateVideo(
    req: GenerateVideoRequest,
    onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    const { width, height } = aspectToDimensions(req.aspect, 720);
    const model = req.model ?? "veo-3.1-preview";
    const durationSec = req.durationSec ?? 6;
    const steps = 3;
    const stepMs = Math.max(50, Math.round(this.videoDelayMs / steps));

    for (let i = 1; i <= steps; i++) {
      await onProgress?.({
        progressPct: Math.round((i / (steps + 1)) * 100),
        message:
          i === 1
            ? "Preparando enquadramento"
            : i === 2
              ? "Gerando movimento"
              : "Finalizando preview",
        creditsQuoted: 0,
      });
      await new Promise((r) => setTimeout(r, stepMs));
    }

    const seed = `video|${req.prompt}|${req.aspect}|cinematic`;
    const posterSvg = renderSceneSvg({
      seed,
      aspect: req.aspect,
      width,
      height,
      labelLeft: `24FPS  00:0${Math.min(9, durationSec)}  ${req.aspect}`,
      labelRight: "MOCK VIDEO",
      isVideo: true,
      forcePalette: 3,
      forceScene: 2,
    });
    const thumbSvg = renderSceneSvg({
      seed,
      aspect: req.aspect,
      width: Math.round(width / 2),
      height: Math.round(height / 2),
      labelLeft: `${durationSec}s`,
      isVideo: true,
      minimal: true,
      forcePalette: 3,
      forceScene: 2,
    });

    return {
      kind: "video",
      buffer: Buffer.from(posterSvg, "utf8"),
      ext: ".svg",
      mimeType: "image/svg+xml",
      model,
      aspect: req.aspect,
      width,
      height,
      durationSec,
      creditsUsed: 0,
      estimatedCostUsd: 0,
      thumbDataUri: `data:image/svg+xml;base64,${Buffer.from(thumbSvg, "utf8").toString("base64")}`,
      note: "Preview local em poster (0 créditos). Conecte o Google Flow na Fase 2 para MP4 real.",
    };
  }
}
