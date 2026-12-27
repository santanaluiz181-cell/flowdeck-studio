import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const serverPath = path.resolve(import.meta.dirname, "..", "dist", "server.js");
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "flowdeck-smoke-"));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  env: {
    ...process.env,
    FLOWDECK_HOME: tmpHome,
  },
});

const client = new Client({ name: "flowdeck-smoke", version: "0.1.0" });

try {
  await client.connect(transport);

  const listed = await client.listTools();
  const names = listed.tools.map((t) => t.name).sort();
  const expectedModel = [
    "flowdeck_generate_image",
    "flowdeck_generate_video",
    "flowdeck_job",
    "flowdeck_login",
    "flowdeck_status",
    "flowdeck_studio",
  ];
  const expectedApp = [
    "app_delete_item",
    "app_get_media",
    "app_job_status",
    "app_list_library",
  ];
  assert.deepEqual(names, [...expectedApp, ...expectedModel].sort(), `Unexpected tools: ${names.join(", ")}`);

  const resources = await client.listResources();
  const appRes = resources.resources.find((r) => r.uri === "ui://flowdeck/app.html");
  assert.ok(appRes, "Missing ui://flowdeck/app.html resource");
  assert.equal(appRes.mimeType, "text/html;profile=mcp-app");

  const readRes = await client.readResource({ uri: "ui://flowdeck/app.html" });
  const html = readRes.contents[0]?.text ?? "";
  assert.ok(html.length > 5000, `App HTML unexpectedly small: ${html.length}`);
  assert.equal(readRes.contents[0]?.mimeType, "text/html;profile=mcp-app");

  const statusRes = await client.callTool({ name: "flowdeck_status", arguments: {} });
  assert.equal(statusRes.structuredContent.kind, "status");

  const imgRes = await client.callTool({
    name: "flowdeck_generate_image",
    arguments: { prompt: "smoke test skyline", count: 2, aspect: "16:9", backend: "mock" },
  });
  const scImg = imgRes.structuredContent;
  assert.equal(scImg.kind, "gallery");
  assert.equal(scImg.items.length, 2);
  for (const item of scImg.items) {
    assert.ok(fs.existsSync(item.path), `Output file missing: ${item.path}`);
  }
  assert.ok(JSON.stringify(scImg).length < 900_000, "Gallery payload too large");

  const vidStart = await client.callTool({
    name: "flowdeck_generate_video",
    arguments: { prompt: "smoke test coastal fog", aspect: "9:16", backend: "mock" },
  });
  assert.equal(vidStart.structuredContent.kind, "job");
  const jobId = vidStart.structuredContent.job.id;

  const vidDone = await client.callTool({
    name: "flowdeck_job",
    arguments: { job_id: jobId, wait_seconds: 10 },
  });
  assert.equal(vidDone.structuredContent.job.status, "done");
  assert.equal(vidDone.structuredContent.items.length, 1);
  assert.ok(fs.existsSync(vidDone.structuredContent.items[0].path), "Video mock output missing");

  const chunkRes = await client.callTool({
    name: "app_get_media",
    arguments: { id: scImg.items[0].id },
  });
  assert.ok(chunkRes.structuredContent.base64.length > 0);

  console.log(
    JSON.stringify(
      {
        ok: true,
        tools: names.length,
        modelTools: expectedModel.length,
        appTools: expectedApp.length,
        appHtmlBytes: Buffer.byteLength(html, "utf8"),
        galleryItems: scImg.items.length,
        videoJobStatus: vidDone.structuredContent.job.status,
      },
      null,
      2,
    ),
  );
} finally {
  await client.close().catch(() => undefined);
  fs.rmSync(tmpHome, { recursive: true, force: true });
}
