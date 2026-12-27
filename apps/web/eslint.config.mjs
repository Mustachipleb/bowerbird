import base from "@bowerbird/config/eslint/base";

export default [
  ...base,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // CLI scripts legitimately write to stdout.
    files: ["scripts/**/*.mjs"],
    rules: {
      "no-console": "off",
    },
  },
  {
    // The service worker (app/sw.js) runs in the worker global scope, not
    // Node's — the base config's node globals would false-positive on
    // `self`/`caches`/`clients`.
    files: ["app/sw.js"],
    languageOptions: {
      globals: {
        self: "readonly",
        caches: "readonly",
        clients: "readonly",
      },
    },
  },
];
