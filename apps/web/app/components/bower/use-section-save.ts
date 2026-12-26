import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Profile, ProfileUpdate } from "@bowerbird/contracts";

import { api, type ApiError } from "~/lib/api";

/**
 * Section-wise save for the bower editor (spec §4.1): one mutation per
 * section, so each section shows its own "Saved"/error feedback. The server
 * merges — only the fields in the patch are written — and the fresh profile
 * replaces the cached one, so sibling sections never need a refetch.
 *
 * TError is ApiError (what the API client throws); TanStack can't infer it.
 */
export function useSectionSave() {
  const queryClient = useQueryClient();
  return useMutation<Profile, ApiError, ProfileUpdate>({
    mutationFn: (patch: ProfileUpdate) => api.updateProfile(patch),
    onSuccess: (profile) => {
      queryClient.setQueryData(["profile"], profile);
    },
  });
}