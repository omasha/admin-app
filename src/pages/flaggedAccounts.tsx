// Flagged accounts: people who asked, in the portal, for their account to be deleted (REFACTOR_PLAN
// decision #17). Their Okta account is deactivated when they ask; a staff admin finishes the job
// here by removing their details. If Okta fails, the server keeps trying in the background, and
// this list says so. Staff admins only.

import { useState } from "react";
import { Badge, Button, Group, Popover, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { FlaggedAccount } from "../api/generated/types.gen";
import { useAnonymize } from "../api/flaggedAccounts";
import { ResourceList } from "../components/ResourceList";
import { fullName } from "./users";

const nameOf = (u: FlaggedAccount) => fullName(u) || u.username;

function OktaState({ row }: { row: FlaggedAccount }) {
  const step = row.unfinished;
  if (!step) return <Badge color="bmpGreen" variant="light">Login closed</Badge>;
  const what = step.action === "delete_account" ? "Removing details" : "Closing login";
  return (
    <Stack gap={2}>
      <Badge color={step.status === "failed" ? "bmpRed" : "bmpYellow"} variant="light">
        {what}: {step.status === "failed" ? "failed" : "will be retried"}
      </Badge>
      {step.last_error && <Text size="xs" c="dimmed">{step.last_error}</Text>}
    </Stack>
  );
}

function AnonymizeButton({ row }: { row: FlaggedAccount }) {
  const [open, setOpen] = useState(false);
  const { mutate, isPending } = useAnonymize();
  if (row.unfinished?.action === "delete_account" && row.unfinished.status === "retrying") return null; // already asked for
  const run = () => mutate(row.id, {
    onSuccess: ({ result, error }) => {
      if (result === "anonymized") notifications.show({ color: "bmpGreen", title: "Details removed", message: "The account is deleted." });
      else notifications.show({
        color: "bmpYellow", title: "Not done yet: Okta didn't accept it",
        message: `${error ?? ""} ${result === "retrying" ? "Nothing was removed here. It will be tried again in the background." : "Nothing was removed here."}`.trim(),
      });
    },
    onError: (e) => notifications.show({ color: "bmpRed", title: "Not removed", message: e.message }),
    onSettled: () => setOpen(false),
  });
  return (
    <Popover opened={open} onChange={setOpen} position="left" withArrow hideDetached={false}>
      <Popover.Target>
        <Button size="xs" variant="light" color="bmpRed" onClick={() => setOpen((o) => !o)}
                aria-label={`Remove details of ${nameOf(row)}`}>
          Remove details
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" mb="xs" maw={300}>
          Permanently remove the name, email, username and whole profile of “{nameOf(row)}”? This can't be undone.
        </Text>
        <Group gap="xs">
          <Button size="xs" color="bmpRed" loading={isPending} onClick={run}>Remove permanently</Button>
          <Button size="xs" variant="default" onClick={() => setOpen(false)}>Cancel</Button>
        </Group>
      </Popover.Dropdown>
    </Popover>
  );
}

export function FlaggedAccountList() {
  return (
    <ResourceList<FlaggedAccount>
      resource="flagged-accounts"
      title="Flagged accounts"
      description="People who asked for their account to be deleted, longest waiting first. Their login is closed when they ask. “Remove details” finishes the deletion: their name, email, username and profile are removed, and only the bpguid stays."
      searchPlaceholder="Name, email or username"
      rowLabel={nameOf}
      addLabel={null}
      deleteLabel={null}
      rowLink={(r) => `/users/show/${r.id}`}
      rowActions={(r) => <AnonymizeButton row={r} />}
      columns={[
        { key: "last_name", label: "Name", sortable: true, render: nameOf },
        { key: "email", label: "Email", sortable: true },
        { key: "username", label: "Username" },
        { key: "flagged_at", label: "Asked on", sortable: true,
          render: (r) => r.flagged_at ? new Date(r.flagged_at + "Z").toLocaleDateString() : <Text span c="dimmed">unknown</Text> },
        { key: "unfinished", label: "Progress", render: (r) => <OktaState row={r} /> },
      ]}
    />
  );
}
