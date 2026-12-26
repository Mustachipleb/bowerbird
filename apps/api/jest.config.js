/** @type {import('jest').Config} */
export default {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: "src",
  testRegex: ".*\\.spec\\.ts$",
  extensionsToTreatAsEsm: [".ts"],
  // Pre-evaluates the ESM-only @nestjs packages so CJS deps (throttler)
  // don't trip Jest's require(esm) cycle guard. See the file's header.
  setupFiles: ["../test/setup-esm-preload.ts"],
  // ESM TypeScript writes `./x.js` for `./x.ts`; teach Jest's resolver about it.
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },
  transform: {
    "^.+\\.(t|j)s$": ["ts-jest", { useESM: true, tsconfig: "tsconfig.json" }],
  },
  collectCoverageFrom: ["**/*.(t|j)s"],
  coverageDirectory: "../coverage",
  testEnvironment: "node",
};
