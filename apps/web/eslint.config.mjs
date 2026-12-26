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
];
