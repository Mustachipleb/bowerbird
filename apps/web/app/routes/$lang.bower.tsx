import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";

import type { Locale } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { DealbreakersSection } from "~/components/bower/DealbreakersSection";
import { BowerGlyph } from "~/components/bower/BowerGlyph";
import { IdentitySection } from "~/components/bower/IdentitySection";
import { LookingForSection } from "~/components/bower/LookingForSection";
import { PhotosSection } from "~/components/bower/PhotosSection";
import { QuestionnaireSection } from "~/components/bower/QuestionnaireSection";
import { StorySection } from "~/components/bower/StorySection";
import { MemberShell } from "~/components/shell/MemberShell";
import { PageHeader } from "~/components/ui/PageHeader";

/**
 * The bower editor (M2, spec §4.1/§4.2): identity, looking-for, story,
 * photos, dealbreakers and the questionnaire — each its own card with its own
 * save. No completeness metric anywhere: the bower is built up over weeks and
 * nothing measures how "done" it is.
 *
 * Layout (docs/design.md §5): desktop gets a sticky section index on the
 * left (anchor links to each card's id) with the editor column on the
 * right; mobile stacks the cards. The signed-in area is guarded by
 * {@link RequireSession}: while it resolves, the profile query stays
 * disabled, so a signed-out visitor never fetches profile data.
 */
export default function BowerPage() {
  const { lang } = useParams();
  const locale: Locale = isSupportedLocale(lang) ? lang : "nl";

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {() => (
        <MemberShell locale={locale}>
        <BowerContent locale={locale} />
        </MemberShell>
      )}
    </RequireSession>
  );
}

function BowerContent({ locale }: { locale: Locale }) {
  const { t } = useTranslation();

  const profileQuery = useQuery({ queryKey: ["profile"], queryFn: () => api.getProfile() });

  // The section index mirrors the card ids below — one list, both surfaces.
  const sections = [
    { id: "bower-identity", label: t("bower.identity.title") },
    { id: "bower-looking-for", label: t("bower.lookingFor.title") },
    { id: "bower-story", label: t("bower.story.title") },
    { id: "bower-photos", label: t("bower.photos.title") },
    { id: "bower-dealbreakers", label: t("bower.dealbreakers.title") },
    { id: "bower-questionnaire", label: t("bower.questionnaire.title") },
  ] as const;

  return (
    <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-6">
      <div className="flex items-start justify-between gap-6">
        <PageHeader title={t("bower.title")} lede={t("bower.intro")} className="pt-4" />
        {/* The private bower glyph (P6-4): a deterministic emblem drawn
            from the member's own declarations — personal only, never on
            any surface another member sees, and nothing when nothing is
            declared yet. */}
        {profileQuery.data !== undefined ? (
          <figure className="flex shrink-0 flex-col items-center gap-2 pt-6">
            <BowerGlyph
              values={profileQuery.data.questionnaire.values ?? []}
              languages={profileQuery.data.languages}
              className="h-24 w-24 text-clay"
            />
            <figcaption className="caption-serif max-w-56 text-center text-small text-ink-muted">
              {t("bower.glyphCaption")}
            </figcaption>
          </figure>
        ) : null}
      </div>

      {profileQuery.isLoading ? (
        <p className="text-body text-ink-muted">{t("bower.loading")}</p>
      ) : profileQuery.isError ? (
        <p role="alert" className="text-small text-oxblood">
          {t("errors.generic")}
        </p>
      ) : profileQuery.data !== undefined ? (
        <div className="flex flex-col gap-8 lg:flex-row lg:gap-12">
          {/* Sticky section index (desktop) — anchors to the card ids. */}
          <nav aria-label={t("bower.sectionIndex")} className="hidden w-48 shrink-0 lg:block">
            <div className="sticky top-8 flex flex-col gap-3 border-l border-rule pl-4">
              <p className="text-eyebrow font-medium text-ink-muted uppercase">
                {t("bower.sectionIndex")}
              </p>
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="text-small text-ink-muted underline-offset-4 transition-colors hover:text-clay hover:underline"
                >
                  {section.label}
                </a>
              ))}
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col gap-6">
            <IdentitySection profile={profileQuery.data} />
            <LookingForSection profile={profileQuery.data} />
            <StorySection profile={profileQuery.data} />
            <PhotosSection />
            <DealbreakersSection profile={profileQuery.data} />
            <QuestionnaireSection profile={profileQuery.data} />
          </div>
        </div>
      ) : null}

      <footer className="border-t border-rule pt-6">
        <Link
          to={`/${locale}/account`}
          className="text-small text-clay underline underline-offset-4 hover:text-clay-hover"
        >
          {t("bower.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}