import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { SessionResponse } from "@bowerbird/contracts";

import { isSupportedLocale } from "~/i18n/locales";
import { clearUserScopedQueries, RequireSession } from "~/lib/session";
import { api } from "~/lib/api";

import { Button } from "~/components/ui/Button";
import { PageHeader } from "~/components/ui/PageHeader";
import { DataSection } from "~/components/DataSection";
import { InviteSection } from "~/components/InviteSection";
import { NotificationSettings } from "~/components/NotificationSettings";
import { PasskeySection } from "~/components/PasskeySection";
import { ReadingComfort } from "~/components/ReadingComfort";
import { RestingSection } from "~/components/RestingSection";
import { TrustSection } from "~/components/TrustSection";
import { MemberShell } from "~/components/shell/MemberShell";

/**
 * The signed-in area (M1 identity + M2 entry point): who you are, the four
 * doors of the product (bower, today's introductions, conversations, your
 * data), and the account plumbing — passkeys, invites, notifications, trust
 * & safety, data rights.
 *
 * Layout (docs/design.md §5): a calm dashboard — the identity line is plain
 * text (member status as a label, never a pill or badge), the four doors are
 * a 2×2 grid of quiet action cards, everything else is a carded secondary
 * section. No counters, no progress, nothing that measures you.
 */
export default function AccountPage() {
  const { t } = useTranslation();
  const { lang } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const locale = isSupportedLocale(lang) ? lang : "nl";

  const logoutMutation = useMutation({
    mutationFn: () => api.logout(),
    onSuccess: () => {
      // The cookie is gone. Drop the member's cached data (profile, photos,
      // passkeys, invite balance — audit F5) so it can never be served to
      // the next person who signs in on this tab, tell the shared session
      // query so every view updates without a refetch round-trip, then go
      // home.
      clearUserScopedQueries(queryClient);
      queryClient.setQueryData(["session"], null);
      navigate(`/${locale}`);
    },
  });

  // Account erasure (GDPR Art. 17, TODO P3-4): same post-state as logout —
  // the session rows are gone, so the cached member data is dropped and the
  // member lands home. The guard below keeps RequireSession from hijacking
  // the navigation with a redirect to the join page.
  const eraseMutation = useMutation({
    mutationFn: () => api.deleteAccount(),
    onSuccess: () => {
      clearUserScopedQueries(queryClient);
      queryClient.setQueryData(["session"], null);
      navigate(`/${locale}`);
    },
  });

  // Exception (kept from the old guard): right after a successful logout or
  // erasure, onSuccess is navigating to the landing page — the guard must
  // not hijack that navigation with a redirect to the join page. Render
  // nothing until we land there.
  if (logoutMutation.isSuccess || eraseMutation.isSuccess) return null;

  return (
    <RequireSession redirectTo={`/${locale}/join`}>
      {(session: SessionResponse) => (
        <MemberShell locale={locale}>
        <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 p-6">
          <PageHeader
            title={t("account.title")}
            className="pt-4"
            lede={
              <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                {/* Identity line — plain text, never a pill/badge (§5). */}
                <span className="text-small font-medium text-clay">
                  {session.role === "admin" ? t("account.roleAdmin") : t("account.roleMember")}
                </span>
                <span aria-hidden="true" className="text-ink-muted">
                  ·
                </span>
                <span className="text-small text-ink">{session.email}</span>
                <span aria-hidden="true" className="text-ink-muted">
                  ·
                </span>
                <span className="text-small text-ink-muted">{t(`locale.${session.locale}`)}</span>
              </span>
            }
          />

          {/* The four doors — a calm 2×2 on desktop, stacked on mobile. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <ActionCard
              title={t("bower.title")}
              body={t("bower.accountCta")}
              link={{ to: `/${locale}/bower`, label: t("bower.openBower") }}
            />
            <ActionCard
              title={t("introductions.title")}
              body={t("introductions.accountCta")}
              link={{ to: `/${locale}/introductions`, label: t("introductions.openIntroductions") }}
            />
            <ActionCard
              title={t("conversations.title")}
              body={t("conversations.accountCta")}
              link={{
                to: `/${locale}/conversations`,
                label: t("conversations.openConversations"),
              }}
            />
            <ActionCard
              title={t("data.title")}
              body={t("data.intro")}
              link={{ href: "#data-heading", label: t("account.dataCta") }}
            />
          </div>

          <PasskeySection />
          <InviteSection />
          <NotificationSettings />
          <RestingSection />
          <ReadingComfort />
          <TrustSection />
          <DataSection
            onErase={() => eraseMutation.mutate()}
            erasing={eraseMutation.isPending}
            eraseError={eraseMutation.isError}
          />

          {session.role === "admin" && (
            <ActionCard
              title={t("admin.title")}
              body={t("admin.intro")}
              link={{ to: `/${locale}/admin`, label: t("admin.queueTitle") }}
            />
          )}

          <ActionCard
            title={t("transparency.title")}
            body={t("transparency.intro")}
            link={{ to: `/${locale}/transparency`, label: t("transparency.open") }}
          />

          <div className="flex flex-col gap-3 border-t border-rule pt-6">
            <div>
              <Button
                variant="secondary"
                disabled={logoutMutation.isPending}
                onClick={() => logoutMutation.mutate()}
              >
                {logoutMutation.isPending ? t("account.signingOut") : t("account.signOut")}
              </Button>
            </div>
            <p className="text-small text-ink-muted">
              <Link
                to={`/${locale}`}
                className="text-clay underline underline-offset-4 hover:text-clay-hover"
              >
                {t("account.backHome")}
              </Link>
            </p>
          </div>
        </main>
        </MemberShell>
      )}
    </RequireSession>
  );
}

/** One quiet door on the dashboard: title, one line, one link. */
function ActionCard({
  title,
  body,
  link,
}: {
  title: ReactNode;
  body: ReactNode;
  link: { to: string; label: ReactNode } | { href: string; label: ReactNode };
}) {
  const linkClass =
    "text-small font-medium text-clay underline underline-offset-4 hover:text-clay-hover";
  return (
    <section className="flex flex-col gap-2 rounded-card border border-rule bg-surface p-5">
      <h2 className="font-serif text-h3 text-ink">{title}</h2>
      <p className="text-small text-ink-muted">{body}</p>
      <p className="mt-auto pt-1">
        {"to" in link ? (
          <Link to={link.to} className={linkClass}>
            {link.label}
          </Link>
        ) : (
          <a href={link.href} className={linkClass}>
            {link.label}
          </a>
        )}
      </p>
    </section>
  );
}