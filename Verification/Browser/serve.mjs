// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createServer} from "node:http";
import {readFile, writeFile} from "node:fs/promises";
import {fileURLToPath, pathToFileURL} from "node:url";
import {resolve, extname} from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const prefixes = ["/Verification/BrowserImportParity/", "/Browser/src/", "/Verification/Browser/", "/Tests/C64DisplayKitTests/Resources/Goldens/"];
const exactPaths = ["/ReferenceFixtures/Colodore/colodore.html", "/Verification/Browser/reference.json"];
const types = {".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".png": "image/png"};
export function createVerificationServer({onReport, onProgress = () => {}}) {
  return createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    if (request.method === "POST" && ["/report", "/progress"].includes(path)) {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 2_000_000) throw new Error("verification report too large");
      }
      const data = JSON.parse(body);
      if (path === "/report") {
        await onReport(data);
      } else await onProgress(data);
      response.writeHead(200, {"Content-Type": "application/json"});
      response.end('{"saved":true}');
      return;
    }
    if (request.method !== "GET" || path.includes("..") ||
        !(prefixes.some((prefix) => path.startsWith(prefix)) || exactPaths.includes(path))) {
      response.writeHead(404); response.end("Not found"); return;
    }
    const file = resolve(root, "." + path);
    if (!file.startsWith(root)) throw new Error("invalid verification path");
    const bytes = await readFile(file);
    response.writeHead(200, {"Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store"});
    response.end(bytes);
  } catch (error) {
    response.writeHead(500); response.end(String(error));
  }
});
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const reportPath = process.argv[2];
  if (!reportPath) throw new Error("usage: node Verification/Browser/serve.mjs /tmp/report.json [port]");
  const port = Number(process.argv[3] ?? 8765);
  const server = createVerificationServer({
    async onReport(data) {
      await writeFile(reportPath, JSON.stringify(data, null, 2) + "\n");
      console.log(`Report: ${data.status}; ${data.comparisons?.length ?? 0} comparisons; ${reportPath}`);
    },
    onProgress(data) { console.log(`Progress: ${data.completed}`); },
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Canvas core verification: http://127.0.0.1:${port}/Verification/Browser/core.html`);
    console.log(`Canvas API verification: http://127.0.0.1:${port}/Verification/Browser/renderer.html`);
    console.log(`Canvas golden verification: http://127.0.0.1:${port}/Verification/Browser/goldens.html`);
  });
}
