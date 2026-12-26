import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Base ESLint flat config for the whole monorepo: JavaScript + TypeScript
 * recommended rules and a few house style rules. Apps and packages extend it
 * with their own environment/rules, e.g.:
 *
 *   import base from "@bowerbird/config/eslint/base";
 *   export default [...base, { rules: { ... } }];
 */
export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/node_modules/**",
      "**/.react-router/**",
      "**/coverage/**",
    ],
  },
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    // TypeScript itself reports undefined variables; ESLint's no-undef
    // double-reports and false-positives on type-only constructs.
    files: ["**/*.ts", "**/*.tsx"],
    rules: { "no-undef": "off" },
  },
  {
    // Node scripts and config files (scripts/, *.config.mjs, …).
    files: ["**/*.js", "**/*.mjs", "**/*.cjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node },
    },
  },
  {
    rules: {
      eqeqeq: ["error", "smart"],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      "prefer-const": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
