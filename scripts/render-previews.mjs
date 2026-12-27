import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createAppContext } from "../dist/context.js";
import { runStatus } from "../dist/tools/status.js";
import { runGenerateImage } from "../dist/tools/generate-image.js";
import { runGenerateVideo } from "../dist/tools/generate-video.js";
import { runJob } from "../dist/tools/job.js";
import { runStudio } from "../dist/tools/studio.js";

const ARTIFACT_DIR =
  "C:\\Users\\tharcio\\.gemini\\antigravity\\brain\\38e6cafb-8059-4512-b031-3d06daa6d341";
const APP_HTML_PATH = path.resolve(import.meta.dirname, "..", "dist", "app", "index.html");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const HOST_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>FlowDeck Preview Host</title>
  <style>
    html, body {
      margin: 0;
      padding: 12px;
      background: #0c0c0d;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    iframe {
      width: 740px;
      height: 520px;
      border: 0;
      display: block;
      background: transparent;
    }
  </style>
</head>
<body>
  <iframe id="app" src="/app.html" allow="clipboard-write"></iframe>
  <script>
    const iframe = document.getElementById("app");
    window.addEventListener("message", (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") return;
      if (msg.method === "ui/initialize") {
        iframe.contentWindow.postMessage({
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            protocolVersion: (msg.params && msg.params.protocolVersion) || "2026-01-26",
            hostInfo: { name: "antigravity-preview", version: "1.0.0" },
            hostCapabilities: {
              message: {},
              updateModelContext: {},
              openLinks: {},
              serverTools: {}
            },
            hostContext: {
              theme: "dark",
              platform: "web",
              displayMode: "inline",
              styles: {
                variables: {
                  "--color-background-primary": "#0c0c0d",
                  "--color-background-secondary": "#161718",
                  "--color-background-tertiary": "#1e1f20",
                  "--color-text-primary": "#f1f3f4",
                  "--color-text-secondary": "#bdc1c6",
                  "--color-text-tertiary": "#80868b"
                }
              }
            }
          }
        }, "*");
      } else if (msg.method === "ui/notifications/initialized") {
        iframe.contentWindow.postMessage({
          jsonrpc: "2.0",
          method: "ui/notifications/tool-result",
          params: {
            content: [],
            structuredContent: window.__PAYLOAD__
          }
        }, "*");
      } else if (msg.method === "ui/notifications/size-changed" && msg.params && msg.params.height) {
        iframe.style.height = Math.max(180, Math.ceil(msg.params.height) + 8) + "px";
      } else if (msg.method === "tools/call" && msg.id !== undefined) {
        const toolName = msg.params && msg.params.name;
        if (toolName === "app_job_status" && window.__PAYLOAD__ && window.__PAYLOAD__.kind === "job") {
          iframe.contentWindow.postMessage({
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [],
              structuredContent: window.__PAYLOAD__
            }
          }, "*");
        }
      }
    });
  </script>
</body>
</html>`;

async function main() {
  if (!fs.existsSync(APP_HTML_PATH)) {
    throw new Error(`Missing built app HTML at ${APP_HTML_PATH}`);
  }
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Chrome not found at ${CHROME_PATH}`);
  }

  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const appHtml = fs.readFileSync(APP_HTML_PATH, "utf8");
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "flowdeck-preview-"));

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    if (urlPath === "/app.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(appHtml);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HOST_HTML);
  });

  let browser;
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const ctx = createAppContext({ homeDir: tmpHome });
    const statusRes = await runStatus(ctx);
    const galleryRes = await runGenerateImage(ctx, {
      prompt: "arquitetura brutalista em concreto sob luz rasante de fim de tarde",
      count: 2,
      aspect: "16:9",
      backend: "mock",
    });
    const videoStart = await runGenerateVideo(ctx, {
      prompt: "travelling lento sobre serra com neblina ao amanhecer",
      aspect: "16:9",
      duration: 6,
      backend: "mock",
    });
    const videoDoneRes = await runJob(ctx, {
      job_id: videoStart.structuredContent.job.id,
      wait_seconds: 15,
    });
    const studioRes = await runStudio(ctx, { limit: 24 });

    const jobRunningPayload = {
      kind: "job",
      job: {
        ...videoDoneRes.structuredContent.job,
        status: "running",
        progressPct: 58,
        message: "Gerando movimento",
        mediaIds: [],
        createdAt: new Date(Date.now() - 18_000).toISOString(),
        updatedAt: new Date().toISOString(),
      },
      items: [],
    };

    const views = [
      {
        file: "preview_01_status.png",
        payload: {
          ...statusRes.structuredContent,
          totalMediaItems: studioRes.structuredContent.total,
        },
        waitTexts: ["FlowDeck", "Google Flow"],
        hoverTile: false,
      },
      {
        file: "preview_02_gallery.png",
        payload: galleryRes.structuredContent,
        waitTexts: ["FlowDeck", "16:9"],
        hoverTile: true,
      },
      {
        file: "preview_03_job_running.png",
        payload: jobRunningPayload,
        waitTexts: ["58%", "Gerando movimento"],
        hoverTile: false,
      },
      {
        file: "preview_04_job_done.png",
        payload: videoDoneRes.structuredContent,
        waitTexts: ["Abrir arquivo"],
        hoverTile: false,
      },
      {
        file: "preview_05_studio.png",
        payload: studioRes.structuredContent,
        waitTexts: ["FlowDeck Studio", "Tudo"],
        hoverTile: true,
      },
    ];

    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--disable-gpu-sandbox", "--no-sandbox"],
    });

    const context = await browser.newContext({
      viewport: { width: 820, height: 900 },
      deviceScaleFactor: 2,
    });

    const results = [];
    for (const view of views) {
      const page = await context.newPage();
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.addInitScript((payload) => {
        window.__PAYLOAD__ = payload;
      }, view.payload);

      await page.goto(`${baseUrl}/host.html`, { waitUntil: "domcontentloaded" });

      const frame = page.frameLocator("#app");
      for (const expectedText of view.waitTexts) {
        await frame.locator("#root").getByText(expectedText).first().waitFor({
          state: "visible",
          timeout: 8000,
        });
      }

      if (view.hoverTile) {
        await frame.locator(".fd-tile").first().hover();
      }

      await page.waitForTimeout(300);

      const contentHeight = await frame.locator("html").evaluate((el) => {
        return Math.ceil(Math.max(el.scrollHeight, document.body ? document.body.scrollHeight : 0));
      });
      await page.evaluate((h) => {
        const ifr = document.getElementById("app");
        if (ifr) ifr.style.height = `${Math.max(180, h)}px`;
      }, contentHeight);
      await page.waitForTimeout(150);

      const outPath = path.join(ARTIFACT_DIR, view.file);
      await page.locator("#app").screenshot({ path: outPath });
      const size = fs.statSync(outPath).size;
      results.push({ file: view.file, sizeBytes: size, consoleErrors });
      await page.close();
    }

    console.log(JSON.stringify({ ok: true, results }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
