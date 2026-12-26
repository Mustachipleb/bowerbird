import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";

import { ApiError, fetchSession } from "~/lib/api";
import type { SessionResponse } from "@bowerbird/contracts";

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

export function useSession(): SessionState {
  const query = useQuery({
    queryKey: ["session"],
    queryFn: async (): Promise<SessionResponse | null> => {
      try {
        return await fetchSession();
      } catch (err) {
        // Only transport/5xx errors propagate; 401 is handled inside
        // fetchSession (null = signed out).
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
  });
  return {
    session: query.data,
    isLoading: query.isPending,
    isError: query.isError,
  };
}
