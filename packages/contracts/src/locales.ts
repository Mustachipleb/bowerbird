import { z } from "zod";

/**
 * Supported UI languages (spec §3: nl/fr/en from day one, German deferred).
 * The canonical list lives here so the API (emails, validation) and the web
 * app derive from one source; the web app re-exports its own routing copy.
 */
export const LOCALES = ["nl", "fr", "en"] as const;

export const localeSchema = z.enum(LOCALES);

export type Locale = (typeof LOCALES)[number];
