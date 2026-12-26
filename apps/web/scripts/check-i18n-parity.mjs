#!/usr/bin/env node
/**
 * i18n key-parity check (spec §3: nl/fr/en from day one; HANDOFF §3: CI checks key parity).
 *
 * Fails when the three message catalogues drift apart: a key missing in any
 * locale, or an unexpected key that exists only outside the reference (en).
 * Runs in CI (`pnpm i18n:check`) and locally.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALES = ["nl", "fr", "en"];
const REFERENCE = "en";

/** Flatten a nested catalogue into dotted key paths. */
function flattenKeys(value, prefix = "") {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return child !== null && typeof child === "object" && !Array.isArray(child)
      ? flattenKeys(child, path)
      : [path];
  });
}

const catalogues = new Map();
for (const locale of LOCALES) {
  const file = join(repoRoot, "app", "i18n", "locales", locale, "common.json");
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    catalogues.set(locale, new Set(flattenKeys(parsed)));
  } catch (error) {
    console.error(`i18n parity check: cannot read ${file}: ${error.message}`);
    process.exit(1);
  }
}

const reference = catalogues.get(REFERENCE);
const problems = [];
for (const locale of LOCALES) {
  const keys = catalogues.get(locale);
  for (const key of reference) {
    if (!keys.has(key)) problems.push(`${locale}: missing key "${key}"`);
  }
  for (const key of keys) {
    if (!reference.has(key))
      problems.push(`${locale}: unexpected key "${key}" (absent from ${REFERENCE})`);
  }
}

if (problems.length > 0) {
  console.error(`i18n key-parity check FAILED:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}

console.log(
  `i18n key-parity OK: ${reference.size} keys x ${LOCALES.length} locales (${LOCALES.join(", ")})`,
);
