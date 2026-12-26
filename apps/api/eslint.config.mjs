import base from "@bowerbird/config/eslint/base";

export default [
  ...base,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-extraneous-class": "off",
      // NestJS DI relies on emitDecoratorMetadata: constructor-injected
      // classes must remain value imports even though they only appear in
      // type positions syntactically. `import type` would erase them at
      // runtime and break dependency injection.
      "@typescript-eslint/consistent-type-imports": "off",
    },
  },
];
