#!/usr/bin/env node
// A local static server that behaves like GitHub Pages, for testing a multi-site folder:
// every file gets Access-Control-Allow-Origin: *, nothing blocks framing, and folders
// serve their index.html. It binds to 127.0.0.1 only.
//
//   node tools/serve.mjs <folder> --port 8080 [--log requests.jsonl]
//
// The log has one JSON line per request: path, status, the Origin header, whether an
// Authorization header was sent and the cookie names. It never logs a key or a cookie value.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { appendFileSync } from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

const root = path.resolve(process.argv[2] || ".");
const port = Number(arg("--port", "8080"));
const log = arg("--log", "");

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : fallback;
}

async function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  const file = path.resolve(root, `.${clean}`);
  if (!file.startsWith(root)) return null;
  try {
    const info = await stat(file);
    if (info.isDirectory()) {
      return clean.endsWith("/") ? path.join(file, "index.html") : { redirect: `${clean}/` };
    }
    return file;
  } catch {
    return null;
  }
}

http.createServer(async (req, res) => {
  const urlPath = new URL(req.url, "http://x").pathname;
  let status = 200;
  const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-cache" };
  if (urlPath.endsWith("/runtime/sandbox-worker.js")) {
    headers["Content-Security-Policy"] = "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'";
  }
  const target = await resolveFile(urlPath);
  if (target && target.redirect) {
    status = 301;
    res.writeHead(status, { ...headers, Location: target.redirect });
    res.end();
  } else {
    try {
      const body = await readFile(target);
      headers["Content-Type"] = TYPES[path.extname(target).toLowerCase()] || "application/octet-stream";
      res.writeHead(status, headers);
      res.end(req.method === "HEAD" ? undefined : body);
    } catch {
      status = 404;
      res.writeHead(status, { ...headers, "Content-Type": "text/plain" });
      res.end("Not found");
    }
  }
  if (log) {
    const cookies = String(req.headers.cookie || "").split(";").map((c) => c.split("=")[0].trim()).filter(Boolean);
    appendFileSync(log, `${JSON.stringify({ method: req.method, path: urlPath, status, origin: req.headers.origin || "", authorization: req.headers.authorization !== undefined, cookies })}\n`);
  }
}).listen(port, "127.0.0.1", () => console.log(`Serving ${root} on http://127.0.0.1:${port}/`));
