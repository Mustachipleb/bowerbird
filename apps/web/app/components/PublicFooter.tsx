import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import type { Locale } from "@bowerbird/contracts";

import { BowerbirdMark } from "~/components/ui/motifs";

/**
 * Footer shared by the public pages (landing, Funding & Promises, safety,
 * community guidelines). Every link is a page a signed-out visitor can read —
 * the product's promises and safety machinery are public by design (spec §8:
 * the Funding & Promises page is "live from day one"). The transparency page
 * keeps its own footer (it predates this component and carries a back-home
 * link); this one is the canonical public navigation.
 *
 * No language switcher here: the header is the switcher's one canonical
 * home (design.md §4). A second `Kies je taal` <nav> in the footer made two
 * same-named navigation landmarks on every public page (axe
 * landmark-unique, and a genuinely noisy screen-reader landmark list).
 */
export function PublicFooter({ locale }: { locale: Locale }) {
  const { t } = useTranslation();

  const linkClass =
    "text-small text-clay underline underline-offset-4 hover:text-clay-hover";

  return (
    <footer className="mt-auto flex flex-col gap-4 border-t border-rule pt-6 pb-2">
      <div className="flex items-center gap-3">
        {/* Footer colophon: the mark stamps the public promises. */}
        <BowerbirdMark className="h-6 w-6 shrink-0 text-clay" />
        <nav aria-label={t("footer.nav")} className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to={`/${locale}/how-it-works`} className={linkClass}>
            {t("footer.howItWorks")}
          </Link>
          <Link to={`/${locale}/funding`} className={linkClass}>
            {t("footer.funding")}
          </Link>
          <Link to={`/${locale}/safety`} className={linkClass}>
            {t("footer.safety")}
          </Link>
          <Link to={`/${locale}/guidelines`} className={linkClass}>
            {t("footer.guidelines")}
          </Link>
          <Link to={`/${locale}/transparency`} className={linkClass}>
            {t("footer.transparency")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export default PublicFooter;
