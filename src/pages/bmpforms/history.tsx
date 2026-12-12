// A BMP form's history: every saved version (one person's saves within 10 minutes share one),
// newest first, with a read-only preview. Restoring puts an earlier version's questions and theme
// back; the current one stays in the history. Not while the form is open for answers.

import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Anchor, Badge, Button, Grid, Group, NavLink, Paper, Stack, Text, Title } from "@mantine/core";
import { bmpforms } from "../../api/bmpforms";
import type { BmpFormOut, VersionOut, VersionSummary } from "../../api/generated/types.gen";
import { FormView } from "./FormView";
import { LockBadge } from "./list";

export function BmpFormHistory() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [form, setForm] = useState<BmpFormOut | null>(null);
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [selected, setSelected] = useState<VersionOut | null>(null);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState(false);

  const show = (versionId: number) => bmpforms.version(id, versionId).then(setSelected, (e: Error) => setError(e.message));

  useEffect(() => {
    Promise.all([bmpforms.get(id), bmpforms.versions(id)]).then(([f, v]) => {
      setForm(f);
      setVersions(v);
      if (v.length) show(v[0].id);
    }, (e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function restore() {
    if (!selected) return;
    setRestoring(true);
    try {
      await bmpforms.restore(id, selected.id);
      navigate(`/bmpforms/edit/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setRestoring(false);
    }
  }

  const current = versions?.[0]?.id;
  return (
    <Stack>
      <Anchor component={Link} to={`/bmpforms/edit/${id}`} size="sm">← Back to the builder</Anchor>
      <Group gap="sm">
        <Title order={2}>History{form ? `: ${form.title}` : ""}</Title>
        {form && <LockBadge form={form} />}
      </Group>
      {error && <Alert color="bmpRed">{error}</Alert>}
      <Grid>
        <Grid.Col span={{ base: 12, md: 3 }}>
          <Paper withBorder>
            {versions?.map((v) => (
              <NavLink key={v.id} active={selected?.id === v.id} onClick={() => show(v.id)}
                       label={<Group gap={6}>{new Date(v.saved_at).toLocaleString()}{v.id === current && <Badge size="xs">Current</Badge>}</Group>}
                       description={`${v.saved_by_name ?? "Unknown"}${v.note ? ` · ${v.note}` : ""}`} />
            ))}
          </Paper>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 9 }}>
          {selected && (
            <Stack>
              <Group justify="space-between">
                <Text c="dimmed">Preview of “{selected.title}”</Text>
                {selected.id !== current && (
                  <Button onClick={restore} loading={restoring} disabled={!!form?.locked}
                          title={form?.locked ? "Not while the form is open for answers" : undefined}>
                    Restore this version
                  </Button>
                )}
              </Group>
              <Paper withBorder><FormView definition={selected.definition} theme={selected.theme} /></Paper>
            </Stack>
          )}
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
