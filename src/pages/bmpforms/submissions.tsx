// Submissions: every answer sent to a BMP form (surveyjs/BMPFORMS_PLAN.md, step 5). Search by a
// person's email or bpguid to see everything they've sent, in every cycle; filter by form and
// cycle; download one form's answers for one cycle as CSV. An answer opens read-only in the form
// as the person saw it (submissions-show.tsx), with Delete. `?entry=` opens the list with that form chosen.

import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useTable } from "@refinedev/core";
import { Alert, Anchor, Button, Code, Group, Pagination, Select, Stack, Table, Text, TextInput, Title } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { downloadCsv, useBmpFormEntries, useCycles } from "../../api/bmpforms";
import type { SubmissionRow } from "../../api/generated/types.gen";
import { CycleWarning } from "./CycleWarning";

export const RESOURCE = "bmpforms-responses";
export const when = (iso: string) => new Date(iso.endsWith("Z") ? iso : `${iso}Z`).toLocaleString(); // sent as UTC

export function SubmissionList() {
  const [params, setParams] = useSearchParams();
  const entry = params.get("entry");
  const cycle = params.get("cycle");
  const [person, setPerson] = useState(params.get("person") ?? "");
  const [debounced] = useDebouncedValue(person.trim(), 400);
  const entries = useBmpFormEntries();
  const cycles = useCycles();
  const [downloading, setDownloading] = useState(false);

  const { tableQuery, result, currentPage, setCurrentPage, pageCount } = useTable<SubmissionRow>({
    resource: RESOURCE,
    syncWithLocation: false,
    pagination: { pageSize: 25 },
    filters: {
      permanent: [
        { field: "entry", operator: "eq", value: entry ?? undefined },
        { field: "cycle", operator: "eq", value: cycle ?? undefined },
        { field: "person", operator: "eq", value: debounced || undefined },
      ],
    },
  });

  const choose = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
    setCurrentPage(1);
  };

  const entryTitle = entries.data?.find((e) => String(e.id) === entry)?.title ?? "answers";
  const cycleName = cycles.data?.find((c) => String(c.id) === cycle)?.name ?? "";

  async function download() {
    setDownloading(true);
    try {
      await downloadCsv(Number(entry), Number(cycle), `${entryTitle} ${cycleName}`);
    } catch (e) {
      notifications.show({ color: "bmpRed", title: "Couldn't download", message: (e as Error).message });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Stack>
      <CycleWarning />
      <Group justify="space-between">
        <Title order={2}>Submissions</Title>
        {entry && cycle ? <Button onClick={download} loading={downloading}>Download CSV</Button>
          : <Text size="sm" c="dimmed">Choose a form and a cycle to download them as CSV.</Text>}
      </Group>
      <Group align="end">
        <TextInput label="Person" placeholder="Email or bpguid" w={300} value={person}
                   description="Everything they've sent, in every cycle"
                   onChange={(e) => setPerson(e.currentTarget.value)} />
        <Select label="Form" placeholder="All" clearable w={240} value={entry}
                data={(entries.data ?? []).map((e) => ({ value: String(e.id), label: e.title }))}
                onChange={(v) => choose("entry", v)} />
        <Select label="Cycle" placeholder="All" clearable w={160} value={cycle}
                data={(cycles.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))}
                onChange={(v) => choose("cycle", v)} />
      </Group>

      {tableQuery.isError && <Alert color="bmpRed" title="Couldn't load the list">{tableQuery.error?.message}</Alert>}

      <Table striped highlightOnHover withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Sent</Table.Th><Table.Th>Person</Table.Th><Table.Th>bpguid</Table.Th><Table.Th>Form</Table.Th>
            <Table.Th>Cycle</Table.Th><Table.Th>Status ID</Table.Th><Table.Th>Last changed</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {result.data.map((r) => (
            <Table.Tr key={r.id}>
              <Table.Td><Anchor component={Link} to={`/${RESOURCE}/show/${r.id}`}>{when(r.submitted_at)}</Anchor></Table.Td>
              <Table.Td>{r.person.name || "—"}<Text size="xs" c="dimmed">{r.person.email}</Text></Table.Td>
              <Table.Td><Code>{r.person.bpguid}</Code></Table.Td>
              <Table.Td>{r.entry_title}</Table.Td>
              <Table.Td>{r.cycle_name}</Table.Td>
              <Table.Td>{r.status_id ?? "—"}</Table.Td>
              <Table.Td>{r.updated_at !== r.submitted_at ? when(r.updated_at) : "—"}</Table.Td>
            </Table.Tr>
          ))}
          {!tableQuery.isLoading && result.data.length === 0 && (
            <Table.Tr><Table.Td colSpan={7}><Text c="dimmed">
              {debounced ? `Nothing sent by ${debounced}.` : "Nothing found."}
            </Text></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">{result.total ?? 0} in all</Text>
        {pageCount > 1 && <Pagination total={pageCount} value={currentPage} onChange={setCurrentPage} />}
      </Group>
    </Stack>
  );
}
