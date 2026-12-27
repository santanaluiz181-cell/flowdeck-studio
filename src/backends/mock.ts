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

function hslFromSeed(seed: string, offset: number): string {
  const hash = crypto.createHash("sha256").update(`${seed}:${offset}`).digest();
  const h = (hash[0] * 360) / 256;
  const s = 58 + (hash[1] % 28);
  const l = 32 + (hash[2] % 28);
  return `hsl(${Math.round(h)}, ${s}%, ${l}%)`;
}

function wrapLines(text: string, maxChars = 30, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["(empty prompt)"];
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length <= maxChars) {
      cur = (cur + " " + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
      if (lines.length === maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(1, maxChars - 1)) + "…";
  }
  return lines;
}

function renderSvg(opts: {
  seed: string;
  title: string;
  prompt: string;
  aspect: GenerateImageRequest["aspect"];
  model: string;
  badge: string;
  width: number;
  height: number;
  isVideo?: boolean;
}): string {
  const c1 = hslFromSeed(opts.seed, 1);
  const c2 = hslFromSeed(opts.seed, 2);
  const c3 = hslFromSeed(opts.seed, 3);
  const hash = crypto.createHash("sha256").update(opts.seed).digest();
  const cx1 = 20 + (hash[3] % 60);
  const cy1 = 20 + (hash[4] % 60);
  const cx2 = 20 + (hash[5] % 60);
  const cy2 = 20 + (hash[6] % 60);
  const r1 = 28 + (hash[7] % 22);
  const r2 = 22 + (hash[8] % 24);
  const lines = wrapLines(opts.prompt, opts.width < opts.height ? 22 : 34, 3);
  const fontSize = Math.max(20, Math.round(Math.min(opts.width, opts.height) * 0.045));
  const lineHeight = Math.round(fontSize * 1.28);
  const startY = Math.round(opts.height * 0.56) - ((lines.length - 1) * lineHeight) / 2;

  const textTspans = lines
    .map(
      (line, i) =>
        `<tspan x="50%" y="${startY + i * lineHeight}" text-anchor="middle">${escapeXml(line)}</tspan>`,
    )
    .join("");

  const playOverlay = opts.isVideo
    ? `<circle cx="50%" cy="38%" r="${Math.round(Math.min(opts.width, opts.height) * 0.09)}" fill="rgba(0,0,0,0.45)" stroke="rgba(255,255,255,0.85)" stroke-width="3"/>
       <polygon points="${Math.round(opts.width * 0.485)},${Math.round(opts.height * 0.345)} ${Math.round(opts.width * 0.485)},${Math.round(opts.height * 0.415)} ${Math.round(opts.width * 0.535)},${Math.round(opts.height * 0.38)}" fill="#fff"/>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${opts.height}" viewBox="0 0 ${opts.width} ${opts.height}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="55%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="orb1" cx="${cx1}%" cy="${cy1}%" r="${r1}%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.42)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
    </radialGradient>
    <radialGradient id="orb2" cx="${cx2}%" cy="${cy2}%" r="${r2}%">
      <stop offset="0%" stop-color="rgba(0,0,0,0.32)"/>
      <stop offset="100%" stop-color="rgba(0,0,0,0)"/>
    </radialGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <rect width="100%" height="100%" fill="url(#orb1)"/>
  <rect width="100%" height="100%" fill="url(#orb2)"/>
  ${playOverlay}
  <rect x="28" y="28" rx="14" ry="14" width="210" height="36" fill="rgba(0,0,0,0.42)" stroke="rgba(255,255,255,0.22)"/>
  <text x="44" y="52" font-family="system-ui,-apple-system,sans-serif" font-size="16" font-weight="600" fill="#fff">${escapeXml(opts.badge)}</text>
  <text font-family="system-ui,-apple-system,sans-serif" font-size="${fontSize}" font-weight="700" fill="#fff" style="filter:drop-shadow(0 2px 10px rgba(0,0,0,0.45))">${textTspans}</text>
  <text x="50%" y="${opts.height - 34}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="15" fill="rgba(255,255,255,0.78)">${escapeXml(opts.title)} · ${escapeXml(opts.aspect)} · ${escapeXml(opts.model)}</text>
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
      plan: "Mock Local (0 credits)",
      credits: 9999,
      reason: "Local placeholder backend for UI & workflow testing.",
    };
  }

  async generateImages(req: GenerateImageRequest): Promise<GeneratedMediaDraft[]> {
    const { width, height } = aspectToDimensions(req.aspect, 768);
    const model = req.model ?? "mock-nano-banana";
    const drafts: GeneratedMediaDraft[] = [];

    for (let i = 0; i < req.count; i++) {
      const seed = `${req.prompt}|${req.aspect}|${i}|${Date.now()}`;
      const svg = renderSvg({
        seed,
        title: `Mock #${i + 1}`,
        prompt: req.prompt,
        aspect: req.aspect,
        model,
        badge: "MOCK · 0 credits",
        width,
        height,
      });
      const thumbSvg = renderSvg({
        seed,
        title: `Mock #${i + 1}`,
        prompt: req.prompt,
        aspect: req.aspect,
        model,
        badge: "MOCK",
        width: Math.round(width / 2),
        height: Math.round(height / 2),
      });
      const buf = Buffer.from(svg, "utf8");
      drafts.push({
        kind: "image",
        buffer: buf,
        ext: ".svg",
        mimeType: "image/svg+xml",
        model,
        aspect: req.aspect,
        width,
        height,
        creditsUsed: 0,
        estimatedCostUsd: 0,
        thumbDataUri: `data:image/svg+xml;base64,${Buffer.from(thumbSvg, "utf8").toString("base64")}`,
        note: "Generated locally by mock backend (0 credits spent).",
      });
    }
    return drafts;
  }

  async generateVideo(
    req: GenerateVideoRequest,
    onProgress?: (update: VideoProgressUpdate) => void | Promise<void>,
  ): Promise<GeneratedMediaDraft> {
    const { width, height } = aspectToDimensions(req.aspect, 720);
    const model = req.model ?? "mock-veo-3.1";
    const durationSec = req.durationSec ?? 6;
    const steps = 3;
    const stepMs = Math.max(50, Math.round(this.videoDelayMs / steps));

    for (let i = 1; i <= steps; i++) {
      await onProgress?.({
        progressPct: Math.round((i / (steps + 1)) * 100),
        message: i === 1 ? "Preparing storyboard frame (mock)…" : i === 2 ? "Synthesizing motion (mock)…" : "Finalizing preview (mock)…",
        creditsQuoted: 0,
      });
      await new Promise((r) => setTimeout(r, stepMs));
    }

    const seed = `video|${req.prompt}|${req.aspect}|${Date.now()}`;
    const posterSvg = renderSvg({
      seed,
      title: `Mock video (${durationSec}s)`,
      prompt: req.prompt,
      aspect: req.aspect,
      model,
      badge: `MOCK VIDEO · ${durationSec}s`,
      width,
      height,
      isVideo: true,
    });
    const thumbSvg = renderSvg({
      seed,
      title: `Video ${durationSec}s`,
      prompt: req.prompt,
      aspect: req.aspect,
      model,
      badge: "MOCK VIDEO",
      width: Math.round(width / 2),
      height: Math.round(height / 2),
      isVideo: true,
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
      note: "Mock video poster generated locally (0 credits spent). Use backend='flow' for real Veo/Omni MP4.",
    };
  }
}
