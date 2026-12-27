// Static server for the built SPA + a reverse proxy for /api — the e2e
// stand-in for Caddy (production) / the Vite dev proxy (development): the
// web app talks to the API on relative /api paths, same-origin.
import { createServer, request as httpRequest } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

/**
 * Serve `root` (the built SPA) on `port`, proxying `/api/*` to
 * `127.0.0.1:apiPort`. Unknown non-API paths fall back to index.html
 * (SPA routing). Returns `{ port, close }`.
 */
export function startWebServer({ root, port, apiPort }) {
  const server = createServer((req, res) => {
    const url = req.url ?? "/";

    if (url.startsWith("/api/") || url === "/api") {
      proxy(req, res, apiPort);
      return;
    }

    serveStatic(req, res, root, url);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();
      const actualPort = typeof address === "object" && address !== null ? address.port : port;
      resolve({
        port: actualPort,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

/** Forward everything (cookies, status, redirects, streams) to the API. */
function proxy(req, res, apiPort) {
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: apiPort,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: `127.0.0.1:${apiPort}` },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain" });
    }
    res.end("e2e proxy: API unreachable");
  });
  req.pipe(upstream);
}

function serveStatic(req, res, root, url) {
  const pathname = decodeURIComponent((url.split("?")[0] ?? "/").split("#")[0] ?? "/");
  const relative = normalize(pathname).replace(/^([/\\])+/, "");
  let filePath = join(root, relative);
  if (!filePath.startsWith(root + sep) && filePath !== root) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    // SPA fallback: client-side routes render from index.html.
    filePath = join(root, "index.html");
  }
  const type = MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream";
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  createReadStream(filePath).pipe(res);
}
