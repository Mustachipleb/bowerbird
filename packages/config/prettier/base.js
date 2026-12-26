/**
 * Shared Prettier config. The repo root re-exports this via prettier.config.mjs
 * so every workspace formats identically.
 *
 * @type {import("prettier").Config}
 */
const base = {
  semi: true,
  singleQuote: false,
  printWidth: 100,
  tabWidth: 2,
  trailingComma: "all",
};

export default base;
