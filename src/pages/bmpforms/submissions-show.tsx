// One answer, read-only in the form as the person saw it (the form version it was given on), with
// Delete. Its own file: it loads the SurveyJS form library, which the list doesn't need.

import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useDelete, useOne } from "@refinedev/core";
import { Alert, Anchor, Button, Code, Group, Paper, Popover, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import type { SubmissionOut } from "../../api/generated/types.gen";
import { FormView } from "./FormView";
import { RESOURCE, when } from "./submissions";

export function SubmissionShow() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { query, result: answer } = useOne<SubmissionOut>({ resource: RESOURCE, id });
  const { mutate, mutation } = useDelete();
  const [asking, setAsking] = useState(false);

  if (query.isError) return <Alert color="bmpRed" title="Couldn't load this answer">{query.error?.message}</Alert>;
  if (!answer) return null;
  const back = `/${RESOURCE}?entry=${answer.entry_id}&cycle=${answer.cycle_id}`;
  return (
    <Stack maw={960}>
      <Anchor component={Link} to={back} size="sm">← Submissions</Anchor>
      <Group justify="space-between">
        <Title order={2}>{answer.entry_title}, {answer.cycle_name}</Title>
        <Popover opened={asking} onChange={setAsking} position="bottom-end" withArrow>
          <Popover.Target><Button color="bmpRed" variant="light" onClick={() => setAsking(true)}>Delete</Button></Popover.Target>
          <Popover.Dropdown>
            <Text size="sm" mb="xs">Delete this answer? {answer.person.name || answer.person.email} can then send a new one this cycle.</Text>
            <Group gap="xs">
              <Button size="xs" color="bmpRed" loading={mutation.isPending}
                      onClick={() => mutate({ resource: RESOURCE, id: answer.id }, { onSuccess: () => navigate(back) })}>
                Delete
              </Button>
              <Button size="xs" variant="default" onClick={() => setAsking(false)}>Cancel</Button>
            </Group>
          </Popover.Dropdown>
        </Popover>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Text size="sm"><b>Person:</b> {answer.person.name || "—"} ({answer.person.email})<br /><Code>{answer.person.bpguid}</Code></Text>
        <Text size="sm"><b>Sent:</b> {when(answer.submitted_at)}<br /><b>Last changed:</b> {when(answer.updated_at)}</Text>
        <Text size="sm"><b>Status ID:</b> {answer.status_id ?? "—"}<br />
          <b>Form version:</b> {new Date(answer.form_version.saved_at).toLocaleString()}</Text>
      </SimpleGrid>
      <Text size="sm">
        <Anchor component={Link} to={`/${RESOURCE}?person=${encodeURIComponent(answer.person.email)}`}>
          Everything this person has sent
        </Anchor>
      </Text>
      <Paper withBorder>
        <FormView definition={answer.form_version.definition} theme={answer.form_version.theme} data={answer.data} />
      </Paper>
    </Stack>
  );
}
