import { describe, expect, it } from "vitest";

import { cspPolicyFor, extractInlineScripts, nginxHeaderFor, scriptHash } from "../scripts/csp.mjs";

/**
 * CSP generator contract (TODO P4-6). The policy is generated from the
 * built index.html so the script hashes always match the shipped inline
 * React Router bootstrap scripts; these tests pin the pure functions. The
 * real-build validation happens in the browser e2e suite, whose static
 * server serves the same generated header.
 */

const SAMPLE = `<!doctype html>
<html>
  <head>
    <script>window.a = 1;</script>
    <script src="/assets/app-abc123.js"></script>
    <script type="module">import "/assets/entry.js";</script>
    <script></script>
  </head>
  <body></body>
</html>`;

describe("extractInlineScripts", () => {
  it("keeps inline scripts in document order, skips src and empty ones", () => {
    expect(extractInlineScripts(SAMPLE)).toEqual(["window.a = 1;", `import "/assets/entry.js";`]);
  });

  it("returns nothing for a document without inline scripts", () => {
    expect(extractInlineScripts('<script src="/a.js"></script>')).toEqual([]);
  });
});

describe("scriptHash", () => {
  it("is deterministic and CSP-shaped (single-quoted per CSP3)", () => {
    const h1 = scriptHash("window.a = 1;");
    expect(h1).toBe(scriptHash("window.a = 1;"));
    // CSP3 hash sources MUST be single-quoted — unquoted, browsers parse
    // them as host sources and block every inline script (caught by e2e).
    expect(h1).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
    expect(h1).not.toBe(scriptHash("window.a = 2;"));
  });
});

describe("cspPolicyFor", () => {
  const policy = cspPolicyFor(SAMPLE);

  it("allows 'self' plus one quoted hash per unique inline script", () => {
    expect(policy).toContain("script-src 'self'");
    const hashes = policy.match(/'sha256-[^']+'/g) ?? [];
    expect(hashes).toHaveLength(2);
    expect(hashes).toContain(scriptHash("window.a = 1;"));
  });

  it("never contains unsafe-inline or unsafe-eval", () => {
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
  });

  it("pins the anti-clickjacking and plugin directives", () => {
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("default-src 'self'");
  });

  it("deduplicates identical inline scripts", () => {
    const dup = `<script>a=1;</script><script>a=1;</script>`;
    const hashes = cspPolicyFor(dup).match(/'sha256-[^']+'/g) ?? [];
    expect(hashes).toHaveLength(1);
  });

  it("is a single semicolon-separated directive list", () => {
    for (const part of policy.split("; ")) {
      expect(part).toMatch(/^[a-z-]+ /);
    }
  });
});

describe("nginxHeaderFor", () => {
  it("emits a quoted add_header directive", () => {
    const line = nginxHeaderFor("default-src 'self'");
    expect(line.startsWith("add_header Content-Security-Policy ")).toBe(true);
    expect(line.endsWith(" always;")).toBe(true);
  });
});
