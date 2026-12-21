import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve, extname} from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
const prefixes = ["/Verification/BrowserImportParity/", "/JavaScript/src/", "/JavaScript/test/api.js", "/JavaScript/test/gif-writer.js", "/Verification/Browser/", "/Tests/CRTDisplayKitTests/Resources/VICE/TestImages/", "/Tests/CRTDisplayKitTests/Resources/CRTGeomDeluxe/"];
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
        !prefixes.some((prefix) => path.startsWith(prefix))) {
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
