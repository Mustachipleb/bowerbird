import { useTranslation } from "react-i18next";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { useMemo, type ReactNode } from "react";

import { ApiError, fetchSession } from "~/lib/api";
import type { SessionResponse } from "@bowerbird/contracts";

import { Button } from "~/components/ui/Button";

/**
 * Session state via TanStack Query: one `["session"]` query shared by every
 * page. `null` data means "not signed in" (the API's clean 401), so callers
 * branch on `data === null` rather than catching errors.
 */

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Auth/session state changes fast (magic link → account page);
        // retries and background refetch noise are worse than a manual
        // refetch after mutations.
        retry: false,
        refetchOnWindowFocus: false,
        staleTime: 30_000,
      },
    },
  });
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // One client per provider instance (a module-level client would leak state
  // across tests; useMemo keeps it stable across renders).
  const client = useMemo(() => createQueryClient(), []);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export interface SessionState {
  /** undefined while loading, null when signed out. */
  session: SessionResponse | null | undefined;
  isLoading: boolean;
  isError: boolean;
}

/**
 * The shared `["session"]` query function: the API's clean 401 becomes
 * `null` ("not signed in"); only transport/server failures propagate, so a
 * failed check never masquerades as a signed-out state.
 */
export async function sessionQueryFn(): Promise<SessionResponse | null> {
  try {
    return await fetchSession();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export function useSession(): SessionState {
  const query = useQuery({ queryKey: ["session"], queryFn: sessionQueryFn });
  return {
    session: query.data,
    isLoading: query.isPending,
    isError: query.isError,
  };
}

/**
 * Drop every cached query that belongs to the signed-in member (profile,
 * photos, passkeys, invite balance, …) so a different member signing in on
 * this tab can never be served the previous member's data from cache — the
 * audit F5 leak. The `["session"]` query itself survives; callers set its
 * data explicitly (null on sign-out, the new user on passkey sign-in).
 *
 * Keying on the first query-key segment keeps this correct as new
 * user-scoped queries (matching, conversations, …) are added.
 */
export function clearUserScopedQueries(client: QueryClient): void {
  const cache = client.getQueryCache();
  for (const query of cache.getAll()) {
    if (query.queryKey[0] !== "session") {
      cache.remove(query);
    }
  }
}

/**
 * Route guard for the signed-in area (audit F5/F3): one place that decides
 * loading vs. error vs. signed-out vs. signed-in, shared by the account and
 * bower pages.
 *
 * A transport/server failure while checking the session shows a localized
 * error with a retry — it does NOT redirect to the join page: the session
 * may well exist, we just couldn't ask, and bouncing a signed-in member
 * would be worse than a transient message.
 */
export function RequireSession({
  redirectTo,
  children,
}: {
  /** Where to send a signed-out member. */
  redirectTo: string;
  children: (session: SessionResponse) => ReactNode;
}) {
  const { t } = useTranslation();
  const query = useQuery({ queryKey: ["session"], queryFn: sessionQueryFn });

  if (query.isPending) {
    return (
      <main id="main" className="mx-auto flex min-h-dvh max-w-prose items-center p-6">
        <p className="text-body text-ink-muted">{t("account.loading")}</p>
      </main>
    );
  }

  if (query.isError) {
    return (
      <main id="main" className="mx-auto flex min-h-dvh max-w-prose flex-col items-start gap-4 p-6">
        <p role="alert" className="text-small text-oxblood">
          {t("account.sessionError")}
        </p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t("account.sessionRetry")}
        </Button>
      </main>
    );
  }

  if (query.data === null || query.data === undefined) {
    return <Navigate to={redirectTo} replace />;
  }

  return <>{children(query.data)}</>;
}
