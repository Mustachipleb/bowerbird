// Static server for the built SPA + a reverse proxy for /api — the e2e
// stand-in for Caddy (production) / the Vite dev proxy (development): the
// web app talks to the API on relative /api paths, same-origin.
//
// It also serves the SAME generated Content-Security-Policy as production
// (apps/web/scripts/csp.mjs — per-build script hashes; in production nginx
// includes the snippet the web image generates), so the browser suite
// exercises the real CSP: a policy that blocks the app's bootstrap scripts
// fails these tests instead of only production.
import { createServer, request as httpRequest } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";

import { cspPolicyFor } from "../../web/scripts/csp.mjs";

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
  // Same policy production nginx serves with index.html (see the header
  // note above); index.html existence is guaranteed by the stack bootstrap.
  const csp = cspPolicyFor(readFileSync(join(root, "index.html"), "utf8"));
  const server = createServer((req, res) => {
    const url = req.url ?? "/";

    if (url.startsWith("/api/") || url === "/api") {
      proxy(req, res, apiPort);
      return;
    }

    serveStatic(req, res, root, url, csp);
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

function serveStatic(req, res, root, url, csp) {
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
  const headers = { "content-type": type, "cache-control": "no-store" };
  // Production nginx applies the CSP to the HTML shell (location =
  // /index.html, which also serves every SPA-fallback route) — mirror that.
  if (filePath.endsWith("index.html")) headers["content-security-policy"] = csp;
  res.writeHead(200, headers);
  createReadStream(filePath).pipe(res);
}
