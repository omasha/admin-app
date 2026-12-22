// BMP Forms: the builder's list of forms (surveyjs/BMPFORMS_PLAN.md, step 5). New, import, clone,
// open in the builder, history, submissions, delete. A form open for answers is "Locked": it can
// be viewed and cloned, not changed. Forms are put in the portal on the Embedded forms screen.

import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useInvalidate } from "@refinedev/core";
import { Anchor, Badge, Button, FileButton, Group, Text, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { bmpforms } from "../../api/bmpforms";
import type { BmpFormSummary } from "../../api/generated/types.gen";
import { ResourceList } from "../../components/ResourceList";
import { CycleWarning } from "./CycleWarning";

const RESOURCE = "bmpforms";

export function LockBadge({ form }: { form: Pick<BmpFormSummary, "locked"> }) {
  return form.locked ? (
    <Tooltip label={form.locked.detail} multiline w={300}>
      <Badge color="bmpOrange">Locked</Badge>
    </Tooltip>
  ) : <Badge variant="light" color="bmpGreen">Can be edited</Badge>;
}

function failed(error: unknown) {
  notifications.show({ color: "bmpRed", title: "That didn't work", message: (error as Error)?.message ?? "" });
}

/** Reads a SurveyJS JSON file. Throws with a readable message if it isn't one. */
export async function readFormFile(file: File): Promise<Record<string, unknown>> {
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    throw new Error(`${file.name} isn't a JSON file.`);
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error(`${file.name} isn't a SurveyJS form.`);
  return json as Record<string, unknown>;
}

export function BmpFormList() {
  const navigate = useNavigate();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState(false);
  const resetImport = useRef<() => void>(null);

  async function make(work: () => Promise<{ id: number }>) {
    setBusy(true);
    try {
      const form = await work();
      invalidate({ resource: RESOURCE, invalidates: ["list"] });
      navigate(`/${RESOURCE}/edit/${form.id}`);
    } catch (error) {
      failed(error);
    } finally {
      setBusy(false);
      resetImport.current?.();
    }
  }

  return (
    <>
      <CycleWarning />
      <ResourceList<BmpFormSummary>
        resource={RESOURCE}
        title="BMP Forms"
        description={<>
          Forms built here are put in the portal on the <Anchor component={Link} to="/embedded-forms">Embedded forms</Anchor>{" "}
          screen (source “BMP Forms”). A form can't be changed while it's open for answers: clone it to work on a new version.
        </>}
        searchPlaceholder="Name"
        rowLabel={(f) => f.title}
        addLabel={null}
        actions={<>
          <FileButton resetRef={resetImport} accept="application/json,.json"
                      onChange={(file) => file && make(async () => bmpforms.create(await readFormFile(file)))}>
            {(props) => <Button variant="default" loading={busy} {...props}>Import JSON file</Button>}
          </FileButton>
          <Button loading={busy} onClick={() => make(() => bmpforms.create())}>New form</Button>
        </>}
        initialSort={[{ field: "updated_at", order: "desc" }]}
        columns={[
          { key: "title", label: "Name", sortable: true },
          { key: "locked", label: "Status", render: (f) => <LockBadge form={f} /> },
          { key: "entries", label: "In the portal as",
            render: (f) => f.entries.length ? f.entries.map((e) => (
              <Group key={e.id} gap={6} wrap="nowrap">
                <Anchor component={Link} to={`/embedded-forms/edit/${e.id}`} size="sm">{e.title}</Anchor>
                <Anchor component={Link} to={`/bmpforms-responses?entry=${e.id}`} size="xs" c="dimmed">submissions</Anchor>
              </Group>
            )) : <Text size="sm" c="dimmed">Not in the portal</Text> },
          { key: "cloned_from", label: "Cloned from",
            render: (f) => f.cloned_from
              ? <Anchor component={Link} to={`/${RESOURCE}/edit/${f.cloned_from.id}`} size="sm">{f.cloned_from.title}</Anchor> : "—" },
          { key: "answers", label: "Answers" },
          { key: "updated_at", label: "Changed", sortable: true, render: (f) => new Date(f.updated_at).toLocaleString() },
        ]}
        rowActions={(f) => (
          <Group gap={4} wrap="nowrap">
            <Button size="xs" variant="default" component={Link} to={`/${RESOURCE}/history/${f.id}`}>History</Button>
            <Button size="xs" variant="default" aria-label={`Clone ${f.title}`} loading={busy}
                    onClick={() => make(() => bmpforms.clone(f.id))}>Clone</Button>
          </Group>
        )}
      />
    </>
  );
}
