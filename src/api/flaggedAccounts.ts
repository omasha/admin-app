// Finishing an account deletion (POST /v1/admin/users/{id}/anonymize). The list is a Refine
// resource ("flagged-accounts", see dataProvider.ts).

import { useMutation } from "@tanstack/react-query";
import { useInvalidate } from "@refinedev/core";
import { anonymizeUser } from "./generated/sdk.gen";
import type { AnonymizeResult } from "./generated/types.gen";
import { toHttpError } from "./client";
import { useRefreshOutbox } from "./outbox";

export function useAnonymize() {
  const invalidate = useInvalidate();
  const refreshOutbox = useRefreshOutbox();
  return useMutation<AnonymizeResult, Error, number>({
    mutationFn: async (id) => {
      const { data, error, response } = await anonymizeUser({ path: { user_id: id } });
      if (error !== undefined || !data) throw toHttpError(error, response);
      return data;
    },
    onSettled: (_data, _error, id) => {
      void invalidate({ resource: "flagged-accounts", invalidates: ["list"] });
      void invalidate({ resource: "users", id, invalidates: ["detail"] });
      void invalidate({ resource: "user-profiles", id, invalidates: ["detail"] });
      refreshOutbox();
    },
  });
}
