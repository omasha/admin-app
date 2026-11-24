// Failed syncs: changes to people that couldn't be sent to Okta or Salesforce (API_ENDPOINTS §11,
// REFACTOR_PLAN §4.4). Staff admins only. Rows are written by the server when it changes a person; a
// background worker sends them, retrying a few times, and a row that runs out of tries lands here as
// "failed". From here staff can send one again, send every failed one for a system again (after an
// outage on its side), or dismiss one that no longer matters.

import { useState } from "react";
import { Badge, Button, Group, Popover, Text } from "@mantine/core";
import type { OutboxOut } from "../api/generated/types.gen";
import { useOutboxSummary, useRefreshOutbox, useResendMany, useResendOne } from "../api/outbox";
import { ResourceList } from "../components/ResourceList";
import { labelFor, outboxActions, outboxStatuses, outboxTargets } from "./options";

const RESOURCE = "outbox";

const statusBadge = (status: OutboxOut["status"]) =>
  status === "failed" ? <Badge color="bmpRed">Failed</Badge>
    : status === "done" ? <Badge color="bmpGreen">Done</Badge>
      : <Badge color="gray" variant="light">{labelFor(outboxStatuses, status)}</Badge>;

const when = (iso: string) => new Date(iso + "Z").toLocaleString();

function ResendButton({ row }: { row: OutboxOut }) {
  const { mutate, isPending } = useResendOne();
  if (row.status !== "failed") return null;
  return (
    <Button size="xs" variant="light" loading={isPending} onClick={() => mutate(row.id)}
            aria-label={`Resend ${row.person.name}: ${labelFor(outboxTargets, row.target)}`}>
      Resend
    </Button>
  );
}

/** One button per system that has failed rows, each asking first: it makes the server write to that system again. */
function ResendAll() {
  const { data } = useOutboxSummary();
  const failedFor = (target: string) =>
    (data?.counts ?? []).filter((c) => c.target === target && c.status === "failed").reduce((n, c) => n + c.count, 0);
  return (
    <>
      {outboxTargets.map((t) => failedFor(t.value) > 0 && (
        <ResendAllFor key={t.value} target={t.value} label={t.label} count={failedFor(t.value)} />
      ))}
    </>
  );
}

function ResendAllFor({ target, label, count }: { target: OutboxOut["target"]; label: string; count: number }) {
  const [open, setOpen] = useState(false);
  const { mutate, isPending } = useResendMany();
  return (
    <Popover opened={open} onChange={setOpen} position="bottom-end" withArrow hideDetached={false}>
      <Popover.Target>
        <Button variant="default" onClick={() => setOpen((o) => !o)}>Resend all failed {label} ({count})</Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" mb="xs" maw={280}>
          Send all {count} failed {label} {count === 1 ? "sync" : "syncs"} again? Use this once {label} is working again.
        </Text>
        <Group gap="xs">
          <Button size="xs" loading={isPending} onClick={() => mutate({ target }, { onSettled: () => setOpen(false) })}>
            Resend all
          </Button>
          <Button size="xs" variant="default" onClick={() => setOpen(false)}>Cancel</Button>
        </Group>
      </Popover.Dropdown>
    </Popover>
  );
}

export function OutboxList() {
  const refresh = useRefreshOutbox();
  return (
    <ResourceList<OutboxOut>
      resource={RESOURCE}
      title="Failed syncs"
      description="Changes to people that couldn't be sent to Okta or Salesforce after several tries. Resend tries again within a few seconds, if the background worker is running. Dismiss a row that no longer matters."
      searchPlaceholder="Person's name, email or username"
      rowLabel={(r) => `${r.person.name}: ${labelFor(outboxTargets, r.target)}`}
      addLabel={null}
      deleteLabel="Dismiss"
      rowLink={(r) => `/users/show/${r.person.id}`}
      initialFilters={[{ field: "status", operator: "eq", value: "failed" }]}
      actions={<ResendAll />}
      rowActions={(r) => <ResendButton row={r} />}
      onRowsChanged={refresh}
      filters={[
        { field: "status", label: "Status", options: outboxStatuses, clearable: false },
        { field: "target", label: "System", options: outboxTargets },
      ]}
      columns={[
        { key: "person", label: "Person", render: (r) => r.person.name },
        { key: "target", label: "System", sortable: true, render: (r) => labelFor(outboxTargets, r.target) },
        { key: "action", label: "What", render: (r) => labelFor(outboxActions, r.action) },
        { key: "status", label: "Status", render: (r) => statusBadge(r.status) },
        { key: "attempts", label: "Tries", sortable: true },
        { key: "last_error", label: "Error", render: (r) => r.last_error ?? <Text span c="dimmed">—</Text> },
        { key: "updated_at", label: "Last tried", sortable: true, render: (r) => when(r.updated_at) },
      ]}
    />
  );
}
