export const LOCALES = ["nl", "fr", "en"] as const;

export type Locale = (typeof LOCALES)[number];

/** Launch default: Belgium, Dutch-first (spec §3). */
export const DEFAULT_LOCALE: Locale = "nl";

export function isSupportedLocale(value: string | undefined): value is Locale {
  return value !== undefined && (LOCALES as readonly string[]).includes(value);
}

/** Replace (or add) the locale segment of a path: "/fr/x" + "en" → "/en/x". */
export function pathWithLocale(pathname: string, locale: Locale): string {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length > 0 && (LOCALES as readonly string[]).includes(segments[0]!)) {
    segments[0] = locale;
  } else {
    segments.unshift(locale);
  }
  return `/${segments.join("/")}`;
}
