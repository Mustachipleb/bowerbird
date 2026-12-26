import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";

import { isSupportedLocale } from "~/i18n/locales";
import { useSession } from "~/lib/session";
import { api } from "~/lib/api";

import { DealbreakersSection } from "~/components/bower/DealbreakersSection";
import { IdentitySection } from "~/components/bower/IdentitySection";
import { LookingForSection } from "~/components/bower/LookingForSection";
import { PhotosSection } from "~/components/bower/PhotosSection";
import { QuestionnaireSection } from "~/components/bower/QuestionnaireSection";
import { StorySection } from "~/components/bower/StorySection";

/**
 * The bower editor (M2, spec §4.1/§4.2): identity, looking-for, story,
 * photos, dealbreakers and the questionnaire — each its own card with its own
 * save. No completeness metric anywhere: the bower is built up over weeks and
 * nothing measures how "done" it is.
 */
export default function BowerPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  const { session, isLoading } = useSession();

  const profileQuery = useQuery({
    queryKey: ["profile"],
    queryFn: () => api.getProfile(),
    enabled: session !== undefined && session !== null,
  });

  if (isLoading) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl items-center p-6">
        <p className="text-stone-500">{t("account.loading")}</p>
      </main>
    );
  }

  // Same guard as the account page: no session → the join page.
  if (session === null || session === undefined) {
    return <Navigate to={`/${locale}/join`} replace />;
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 p-6">
      <header className="flex flex-col gap-2 pt-8">
        <p className="text-sm font-medium tracking-wide text-emerald-800 uppercase">Bowerbird</p>
        <h1 className="text-3xl font-semibold text-balance">{t("bower.title")}</h1>
        <p className="text-stone-600">{t("bower.intro")}</p>
      </header>

      {profileQuery.isLoading ? (
        <p className="text-stone-500">{t("bower.loading")}</p>
      ) : profileQuery.isError ? (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.generic")}
        </p>
      ) : profileQuery.data !== undefined ? (
        <div className="flex flex-col gap-6">
          <IdentitySection profile={profileQuery.data} />
          <LookingForSection profile={profileQuery.data} />
          <StorySection profile={profileQuery.data} />
          <PhotosSection />
          <DealbreakersSection profile={profileQuery.data} />
          <QuestionnaireSection profile={profileQuery.data} />
        </div>
      ) : null}

      <footer className="border-t border-stone-200 pt-6">
        <Link to={`/${locale}/account`} className="text-sm text-emerald-900 underline underline-offset-4">
          {t("bower.backToAccount")}
        </Link>
      </footer>
    </main>
  );
}