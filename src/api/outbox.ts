// Failed syncs (GET /v1/admin/outbox/summary and the resend calls). The list itself is a Refine
// resource ("outbox", see dataProvider.ts); these are the parts that aren't plain list/delete.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useInvalidate } from "@refinedev/core";
import { outboxSummary, resendOutboxRow, resendOutboxRows } from "./generated/sdk.gen";
import type { OutboxOut, OutboxSummary, ResendFilter, Resent } from "./generated/types.gen";
import { toHttpError } from "./client";

const SUMMARY_KEY = ["outbox-summary"];

/** Counts for the menu badge and the "resend all" buttons. Refreshed every 30 seconds. */
export function useOutboxSummary() {
  return useQuery<OutboxSummary, Error>({
    queryKey: SUMMARY_KEY,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error, response } = await outboxSummary();
      if (error !== undefined || !data) throw toHttpError(error, response);
      return data;
    },
  });
}

/** After anything that changes a row: the list and the counts are stale. */
export function useRefreshOutbox() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  return () => {
    void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    void invalidate({ resource: "outbox", invalidates: ["list", "detail"] });
  };
}

export function useResendOne() {
  const refresh = useRefreshOutbox();
  return useMutation<OutboxOut, Error, number>({
    mutationFn: async (id) => {
      const { data, error, response } = await resendOutboxRow({ path: { outbox_id: id } });
      if (error !== undefined || !data) throw toHttpError(error, response);
      return data;
    },
    onSettled: refresh,
  });
}

export function useResendMany() {
  const refresh = useRefreshOutbox();
  return useMutation<Resent, Error, ResendFilter>({
    mutationFn: async (body) => {
      const { data, error, response } = await resendOutboxRows({ body });
      if (error !== undefined || !data) throw toHttpError(error, response);
      return data;
    },
    onSettled: refresh,
  });
}
