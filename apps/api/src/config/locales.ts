import { LOCALES, type Locale } from "@bowerbird/contracts";

/** Launch default: Belgium, Dutch-first (spec §3). Mirrors the web app. */
export const DEFAULT_LOCALE: Locale = "nl";

export function isSupportedLocale(value: string | undefined): value is Locale {
  return value !== undefined && (LOCALES as readonly string[]).includes(value);
}
