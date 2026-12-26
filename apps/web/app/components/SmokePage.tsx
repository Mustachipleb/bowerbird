import { useTranslation } from "react-i18next";

import { LanguageSwitcher } from "./LanguageSwitcher";

/**
 * M0 smoke page: proves the app shell, routing, Tailwind and i18n wiring.
 * Deliberately minimal — no product features until M1 (see HANDOFF.md §6).
 */
export function SmokePage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto flex min-h-dvh max-w-prose flex-col justify-center gap-6 p-6">
      <header className="flex flex-col gap-2">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("smoke.title")}</h1>
      </header>

      <p className="text-lg leading-relaxed text-pretty">{t("smoke.body")}</p>

      <LanguageSwitcher />
    </main>
  );
}

export default SmokePage;
