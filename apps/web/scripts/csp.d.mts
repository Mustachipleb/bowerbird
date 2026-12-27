// Types for scripts/csp.mjs (the CSP generator — TODO P4-6). The e2e web
// server is plain JS (dependency-free by design) and imports the module
// directly; this declaration keeps the TypeScript side (tests) honest.

export declare function extractInlineScripts(html: string): string[];
export declare function scriptHash(body: string): string;
export declare function cspPolicyFor(html: string): string;
export declare function nginxHeaderFor(policy: string): string;
