import { aspectToDimensions, type AspectRatio } from "./types.js";

export interface MediaFormat {
  ext: string;
  mimeType: string;
}

export function detectMediaFormat(buf: Buffer): MediaFormat {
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

export function fallbackVideoThumb(aspect: string): string {
  const w = aspect === "9:16" ? 270 : aspect === "1:1" ? 360 : 480;
  const h = aspect === "9:16" ? 480 : aspect === "1:1" ? 360 : aspect === "4:3" ? 360 : aspect === "3:4" ? 480 : 270;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#161718"/><circle cx="${w / 2}" cy="${h / 2}" r="28" fill="#252628" stroke="rgba(255,255,255,0.22)"/><polygon points="${w / 2 - 7},${h / 2 - 11} ${w / 2 - 7},${h / 2 + 11} ${w / 2 + 12},${h / 2}" fill="#fff"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export function buildImageThumbDataUri(
  buf: Buffer,
  mimeType: string,
  aspect: AspectRatio,
  label = "IMAGE",
): string {
  if (mimeType.startsWith("image/") && buf.length > 0) {
    const direct = `data:${mimeType};base64,${buf.toString("base64")}`;
    if (direct.length <= 55_000) {
      return direct;
    }
  }
  const dims = aspectToDimensions(aspect, 320);
  const w = dims.width;
  const h = dims.height;
  const safeLabel = label.replace(/[<>&"']/g, "").slice(0, 24) || "IMAGE";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="#161718"/><stop offset="100%" stop-color="#252628"/>` +
    `</linearGradient></defs>` +
    `<rect width="100%" height="100%" fill="url(#g)"/>` +
    `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="none" stroke="rgba(255,255,255,0.12)"/>` +
    `<text x="${w - 14}" y="${h - 14}" text-anchor="end" fill="rgba(255,255,255,0.55)" font-family="system-ui,sans-serif" font-size="11" letter-spacing="0.08em">${safeLabel}</text>` +
    `</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
