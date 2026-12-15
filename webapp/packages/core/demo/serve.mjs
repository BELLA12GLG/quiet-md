// The engine's demo page (demo/index.html) on http://localhost:5179: the package's own files
// (wasm/ from scripts/build-wasm.sh) and the repository's all-blocks.xml as /fixture.xml.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const pkg = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".xml": "text/xml; charset=utf-8", ".css": "text/css" };
const port = Number(process.env.PORT ?? 5179);
createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path === "/") { res.writeHead(302, { location: "/demo/" }).end(); return; }
  if (path.endsWith("/")) path += "index.html";
  const file = path === "/fixture.xml" ? join(pkg, "../../../crates/core/tests/fixtures/all-blocks.xml") : normalize(join(pkg, path));
  if (!file.startsWith(normalize(join(pkg, "../../.."))) ) { res.writeHead(403).end(); return; }
  try { const b = await readFile(file); res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(b); }
  catch { res.writeHead(404).end("not found"); }
}).listen(port, () => console.log(`demo on http://localhost:${port}`));
