/**
 * The matching domain barrel (M3): pure functions only — no Nest, no DB.
 * The API layer (P1-3) imports from here; the domain never imports upward.
 */
export * from "./alignment.js";
export * from "./eligibility.js";
export * from "./fairness.js";
export * from "./interests.js";
export * from "./types.js";
