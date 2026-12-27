import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  APP_MIME_TYPE,
  APP_RESOURCE_URI,
  PACKAGE_VERSION,
} from "./config.js";
import { createAppContext, type AppContext } from "./context.js";
import { runStatus } from "./tools/status.js";
import { runLogin } from "./tools/login.js";
import { generateImageInputSchema, runGenerateImage } from "./tools/generate-image.js";
import { generateVideoInputSchema, runGenerateVideo } from "./tools/generate-video.js";
import { jobInputSchema, runJob } from "./tools/job.js";
import { studioInputSchema, runStudio } from "./tools/studio.js";
import {
  appDeleteItemSchema,
  appGetMediaSchema,
  appJobStatusSchema,
  appListLibrarySchema,
  runAppDeleteItem,
  runAppGetMedia,
  runAppJobStatus,
  runAppListLibrary,
} from "./tools/app-tools.js";

const INLINE_META = {
  ui: { resourceUri: APP_RESOURCE_URI },
};

const STUDIO_META = {
  ui: { resourceUri: APP_RESOURCE_URI },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "FlowDeck Studio" },
      { type: "global", title: "FlowDeck" },
    ],
  },
};

const APP_ONLY_META = {
  ui: { visibility: ["app"] },
};

function readAppHtml(ctx: AppContext): string {
  const candidates: string[] = [];
  if (ctx.config.appHtmlOverride) {
    candidates.push(ctx.config.appHtmlOverride);
  }
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  candidates.push(path.join(thisDir, "app", "index.html"));
  candidates.push(path.resolve(thisDir, "..", "dist", "app", "index.html"));

  for (const file of candidates) {
    try {
      const html = fs.readFileSync(file, "utf8");
      if (html.trim().length > 0) return html;
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    `FlowDeck UI HTML not found. Run "npm run build" or set FLOWDECK_APP_HTML. Checked: ${candidates.join(", ")}`,
  );
}

export function createFlowDeckServer(ctx: AppContext = createAppContext()): McpServer {
  const server = new McpServer(
    {
      name: "flowdeck-studio",
      version: PACKAGE_VERSION,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
      },
    },
  );

  server.registerResource(
    "flowdeck_app",
    APP_RESOURCE_URI,
    {
      title: "FlowDeck Studio UI",
      description: "Inline gallery, video monitor, and media library for FlowDeck.",
      mimeType: APP_MIME_TYPE,
      _meta: {
        ui: { prefersBorder: false },
      },
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: APP_MIME_TYPE,
          text: readAppHtml(ctx),
          _meta: {
            ui: { prefersBorder: false },
          },
        },
      ],
    }),
  );

  // Model-visible tools (6)
  server.registerTool(
    "flowdeck_status",
    {
      title: "FlowDeck status",
      description: "Check available backends (Google Flow, Gemini API, mock), session state, credits, and output directory.",
      inputSchema: {},
      _meta: INLINE_META,
    },
    async () => runStatus(ctx),
  );

  server.registerTool(
    "flowdeck_login",
    {
      title: "Connect Google Flow",
      description: "Open the dedicated FlowDeck Chrome profile at flow.google.com so you can sign in with your Google account.",
      inputSchema: {},
      _meta: INLINE_META,
    },
    async () => runLogin(ctx),
  );

  server.registerTool(
    "flowdeck_generate_image",
    {
      title: "Generate images",
      description: "Generate 1 to 4 images via Google Flow, Gemini API, or local mock backend and display them in an inline gallery.",
      inputSchema: generateImageInputSchema,
      _meta: INLINE_META,
    },
    async (args) => runGenerateImage(ctx, args),
  );

  server.registerTool(
    "flowdeck_generate_video",
    {
      title: "Generate video (async)",
      description: "Start an asynchronous video generation job and return immediately with a job_id. Poll progress with flowdeck_job or watch live inside the inline monitor.",
      inputSchema: generateVideoInputSchema,
      _meta: INLINE_META,
    },
    async (args) => runGenerateVideo(ctx, args),
  );

  server.registerTool(
    "flowdeck_job",
    {
      title: "Check video job",
      description: "Inspect or wait (up to 50s) for a FlowDeck background generation job and display its preview when ready.",
      inputSchema: jobInputSchema,
      _meta: INLINE_META,
    },
    async (args) => runJob(ctx, args),
  );

  server.registerTool(
    "flowdeck_studio",
    {
      title: "FlowDeck Studio",
      description: "Open the media library of all generated FlowDeck images and videos.",
      inputSchema: studioInputSchema,
      _meta: STUDIO_META,
    },
    async (args) => runStudio(ctx, args ?? {}),
  );

  // App-only tools (4)
  server.registerTool(
    "app_job_status",
    {
      title: "App: job status",
      description: "Internal UI polling endpoint for job status.",
      inputSchema: appJobStatusSchema,
      _meta: APP_ONLY_META,
    },
    async (args) => runAppJobStatus(ctx, args),
  );

  server.registerTool(
    "app_get_media",
    {
      title: "App: get media chunk",
      description: "Internal UI endpoint to stream full-resolution media bytes in chunks <= 4 MiB.",
      inputSchema: appGetMediaSchema,
      _meta: APP_ONLY_META,
    },
    async (args) => runAppGetMedia(ctx, args),
  );

  server.registerTool(
    "app_list_library",
    {
      title: "App: list library",
      description: "Internal UI endpoint for paginated library listing.",
      inputSchema: appListLibrarySchema,
      _meta: APP_ONLY_META,
    },
    async (args) => runAppListLibrary(ctx, args ?? {}),
  );

  server.registerTool(
    "app_delete_item",
    {
      title: "App: delete media item",
      description: "Internal UI endpoint to delete a generated item from the library and disk.",
      inputSchema: appDeleteItemSchema,
      _meta: APP_ONLY_META,
    },
    async (args) => runAppDeleteItem(ctx, args),
  );

  return server;
}

export async function startStdioServer(): Promise<void> {
  const ctx = createAppContext();
  const server = createFlowDeckServer(ctx);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  startStdioServer().catch((err) => {
    process.stderr.write(`[flowdeck] Fatal: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
    process.exit(1);
  });
}
