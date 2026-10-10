// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve, extname} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
export function createDemoServer() {
  return createServer(async (request, response) => {
    try {
      let path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (path === "/") { response.writeHead(302, {Location: "/Examples/Browser/"}); response.end(); return; }
      if (path.startsWith("/Examples/Browser/") && path.endsWith("/")) path += "index.html";
      if (request.method !== "GET" || path.includes("..") ||
          !(path.startsWith("/Examples/Browser/") || path.startsWith("/Browser/src/"))) {
        response.writeHead(404); response.end("Not found"); return;
      }
      const file = resolve(root, "." + path);
      if (!file.startsWith(root)) throw new Error("invalid example path");
      const bytes = await readFile(file);
      const type = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png"}[extname(file)] ?? "application/octet-stream";
      response.writeHead(200, {"Content-Type": type, "Cache-Control": "no-store"}); response.end(bytes);
    } catch { response.writeHead(404); response.end("Not found"); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.argv[2] ?? 8765);
  createDemoServer().listen(port, "127.0.0.1", () => console.log(`C64DisplayKit visual demo: http://127.0.0.1:${port}/Examples/Browser/`));
}
