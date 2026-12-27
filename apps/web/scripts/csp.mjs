// Content-Security-Policy generator (TODO P4-6 — final hardening).
//
// The app is a client-only React Router SPA: index.html carries a few
// INLINE bootstrap scripts (window.__reactRouterContext, the module graph,
// the stream controller). A strict `script-src 'self'` would block them,
// and 'unsafe-inline' would defeat the point of the CSP. So the policy is
// generated AT BUILD TIME: every inline script gets its sha256 hash, and
// the header is emitted as an nginx snippet that the web image includes
// (apps/web/Dockerfile → /etc/nginx/csp.conf). Hashes therefore always
// match the shipped index.html — no hand-maintained list to drift.
//
// Directives (what the app actually needs — verified against the build and
// exercised in the browser e2e suite, whose static server sets the same
// header):
//   default-src 'self'      everything else same-origin
//   script-src 'self' + hashes
//   style-src 'self'        Tailwind ships as bundled CSS; no inline <style>
//                           in the SPA build (the API's magic-link landing
//                           page carries its own per-page CSP meta tag)
//   img-src 'self'          photos (/api/photos/*), icons — no data:/blob:
//   font-src 'self'         system font stack; no webfont files
//   connect-src 'self'      /api/* same-origin; web push goes through the
//                           browser, not page fetch
//   manifest-src 'self'     manifest.webmanifest
//   worker-src 'self'       (the service worker registers same-origin)
//   object-src 'none'       no plugins, ever
//   frame-ancestors 'none'  anti-clickjacking (modern successor of
//                           X-Frame-Options; Caddy also sets the legacy
//                           header for older clients)
//   base-uri 'self'         no <base> hijacking
//   form-action 'self'      forms (if any) post same-origin
//
// Deliberately NOT included: upgrade-insecure-requests (the e2e stack and
// local dev serve plain http on 127.0.0.1; Caddy enforces https in
// production, and HSTS covers return visits).
//
// Usage:
//   node scripts/csp.mjs                     # print the policy
//   node scripts/csp.mjs --emit-nginx        # nginx add_header line
//   node scripts/csp.mjs --html <path>       # a different index.html
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const defaultHtml = resolve(here, "..", "build", "client", "index.html");

/**
 * Extract the contents of every INLINE <script> (no src attribute) from an
 * HTML document, in document order. Empty scripts are dropped.
 */
export function extractInlineScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(re)) {
    const attrs = match[1] ?? "";
    if (/\bsrc\s*=/i.test(attrs)) continue; // external — governed by 'self'
    const body = match[2] ?? "";
    if (body.trim().length > 0) out.push(body);
  }
  return out;
}

/**
 * sha256 CSP hash of a script body. CSP3 requires hash sources to be
 * single-quoted ('sha256-<base64>') — unquoted, a browser parses the value
 * as a (nonsensical) host source and NO inline script is allowed. This
 * exact bug was caught by the browser e2e suite (the whole shell failed to
 * hydrate); the quotes are load-bearing.
 */
export function scriptHash(body) {
  return `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
}

/**
 * The full CSP for a built index.html: 'self' plus one hash per unique
 * inline script. Pure — same input always yields the same policy.
 */
export function cspPolicyFor(html) {
  const hashes = [...new Set(extractInlineScripts(html).map(scriptHash))];
  const parts = [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(" ")}`.trimEnd(),
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];
  return parts.join("; ");
}

/** nginx add_header directive for the policy (web container, index.html). */
export function nginxHeaderFor(policy) {
  return `add_header Content-Security-Policy ${JSON.stringify(policy)} always;`;
}

const isDirectRun =
  process.argv[1] !== undefined &&
  import.meta.url === new URL(`file://${resolve(process.argv[1])}`).href;

if (isDirectRun) {
  const argv = process.argv.slice(2);
  const htmlPath = argv.includes("--html") ? argv[argv.indexOf("--html") + 1] : defaultHtml;
  if (htmlPath === undefined) {
    console.error("csp.mjs: --html requires a path");
    process.exit(1);
  }
  const html = readFileSync(htmlPath, "utf8");
  const policy = cspPolicyFor(html);
  console.log(argv.includes("--emit-nginx") ? nginxHeaderFor(policy) : policy);
}
