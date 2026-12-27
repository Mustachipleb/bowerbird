import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { BowerbirdMark } from "~/components/ui/motifs";

/**
 * Admin shell (docs/design.md §4): a dense, utility header — wordmark +
 * the admin eyebrow on a tinted band, one back link — on the same tokens
 * as the rest of the app. The moderation surface is internal; nothing
 * here is member-facing (the queue carries member ids and report
 * details, and never renders on a member surface).
 */
export function AdminShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-rule bg-panel">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-6 py-3">
          <div className="flex items-center gap-2.5">
            <BowerbirdMark className="h-6 w-6 shrink-0 text-clay" />
            <span className="font-serif text-h3 font-medium text-ink">Bowerbird</span>
            <span className="text-eyebrow font-medium text-ink-muted uppercase">
              {t("admin.title")}
            </span>
          </div>
          <Link
            to={`/${locale}/account`}
            className="text-small font-medium text-clay underline underline-offset-4 hover:text-clay-hover"
          >
            {t("admin.backToAccount")}
          </Link>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}

export default AdminShell;
