// Embedded forms (API_ENDPOINTS §4): list, add, edit. All of DB_SCHEMA §4's fields.
//
// Source "BMP Forms" (surveyjs/BMPFORMS_PLAN.md): the entry shows a form built on the BMP Forms
// screens, picked from a list, in place of an embed address. Its open and close dates must fall
// inside one cycle, and its form can't be switched while it has answers this cycle.

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Alert, Anchor, Divider, Group, NumberInput, Select, SimpleGrid, Switch, Text, TextInput } from "@mantine/core";
import { useAnswersThisCycle, useBmpFormChoices, useCycles } from "../api/bmpforms";
import type { EmbeddedFormIn, EmbeddedFormOut } from "../api/generated/types.gen";
import { FormPage, orNull } from "../components/FormPage";
import { ResourceList } from "../components/ResourceList";
import { RichTextField } from "../components/RichTextField";
import { useResourceForm } from "../components/useResourceForm";
import { Published } from "./contentBlocks";
import { embedTypes, formSources, yesNo } from "./options";

const RESOURCE = "embedded-forms";

export function EmbeddedFormList() {
  return (
    <ResourceList<EmbeddedFormOut>
      resource={RESOURCE}
      title="Embedded forms"
      searchPlaceholder="Title or URL path"
      rowLabel={(f) => f.title}
      filters={[
        { field: "source", label: "Source", options: formSources },
        { field: "published", label: "Published", options: yesNo },
      ]}
      columns={[
        { key: "title", label: "Title", sortable: true },
        { key: "url_path", label: "Address", render: (f) => f.url_path ? `/participate/${f.url_path}` : "—" },
        { key: "display_order", label: "Order", sortable: true, render: (f) => f.display_order ?? "—" },
        { key: "closes_at", label: "Closes", sortable: true, render: (f) => f.closes_at ? new Date(f.closes_at).toLocaleString() : "—" },
        { key: "published", label: "Status", render: (f) => <Published value={f.published} /> },
      ]}
    />
  );
}

type Values = {
  title: string;
  name_in_link: string;
  source: EmbeddedFormIn["source"] | null;
  embed_type: EmbeddedFormIn["embed_type"] | null;
  embed_url: string;
  bmpform_id: string | null; // the BMP form shown (source "bmpforms")
  url_path: string;
  profile_fields: string;
  instructions: string;
  sample_link: string;
  opens_at: string; // "YYYY-MM-DDTHH:mm", as the datetime-local input gives it
  opens_label: string;
  closes_at: string;
  closes_label: string;
  embed_closed: boolean;
  display_order: number | "";
  list_display: boolean;
  list_art_display: boolean;
  height: number | "";
  css_class: string;
  published: boolean;
};

const empty: Values = {
  title: "", name_in_link: "", source: "surveygizmo", embed_type: "iframe", embed_url: "", bmpform_id: null, url_path: "",
  profile_fields: "", instructions: "", sample_link: "", opens_at: "", opens_label: "",
  closes_at: "", closes_label: "", embed_closed: false, display_order: "", list_display: false,
  list_art_display: false, height: "", css_class: "", published: false,
};

const toLocalInput = (iso: string | null) => (iso ? iso.slice(0, 16) : "");
const s = (value: string | null | undefined) => value ?? "";

const fromRecord = (f: EmbeddedFormOut): Values => ({
  title: f.title, name_in_link: s(f.name_in_link), source: f.source, embed_type: f.embed_type ?? null,
  embed_url: s(f.embed_url), bmpform_id: f.bmpform_id ? String(f.bmpform_id) : null, url_path: s(f.url_path), profile_fields: s(f.profile_fields),
  instructions: s(f.instructions), sample_link: s(f.sample_link), opens_at: toLocalInput(f.opens_at ?? null),
  opens_label: s(f.opens_label), closes_at: toLocalInput(f.closes_at ?? null), closes_label: s(f.closes_label),
  embed_closed: f.embed_closed, display_order: f.display_order ?? "", list_display: f.list_display,
  list_art_display: f.list_art_display, height: f.height ?? "", css_class: s(f.css_class), published: f.published,
});

const num = (value: number | "") => (value === "" ? null : value);

const toPayload = (v: Values): EmbeddedFormIn => {
  const linkOnly = v.source === "link-only";
  const bmp = v.source === "bmpforms";
  return {
    title: v.title, name_in_link: orNull(v.name_in_link), source: v.source as EmbeddedFormIn["source"],
    embed_type: linkOnly || bmp ? null : v.embed_type, embed_url: bmp ? null : v.embed_url,
    bmpform_id: bmp && v.bmpform_id ? Number(v.bmpform_id) : null, url_path: orNull(v.url_path),
    profile_fields: bmp ? null : orNull(v.profile_fields), instructions: orNull(v.instructions),
    sample_link: orNull(v.sample_link), opens_at: orNull(v.opens_at), opens_label: orNull(v.opens_label),
    closes_at: orNull(v.closes_at), closes_label: orNull(v.closes_label), embed_closed: v.embed_closed,
    display_order: num(v.display_order), list_display: v.list_display, list_art_display: v.list_art_display,
    height: bmp ? null : num(v.height), css_class: orNull(v.css_class), published: v.published,
  };
};

export function EmbeddedFormForm({ action }: { action: "create" | "edit" }) {
  const { id } = useParams();
  const { form, onSubmit, loading, saving, loadError } = useResourceForm<Values, EmbeddedFormOut>({
    resource: RESOURCE, action, id, initialValues: empty, fromRecord, toPayload,
  });
  const [limits, setLimits] = useState<{ min?: string; max?: string }>({});
  const v = form.getValues();
  const linkOnly = v.source === "link-only";
  const bmp = v.source === "bmpforms";

  return (
    <FormPage title={action === "create" ? "Add embedded form" : "Edit embedded form"} backTo={`/${RESOURCE}`}
              backLabel="Embedded forms" onSubmit={onSubmit} loading={loading} saving={saving} loadError={loadError}>
      <TextInput label="Title" required {...form.getInputProps("title")} />
      <SimpleGrid cols={{ base: 1, sm: linkOnly || bmp ? 1 : 2 }}>
        <Select label="Source" required data={formSources} allowDeselect={false} {...form.getInputProps("source")} />
        {!linkOnly && !bmp && <Select label="Embed type" required data={embedTypes} {...form.getInputProps("embed_type")} />}
      </SimpleGrid>
      {bmp ? <BmpFormPicker entryId={action === "edit" ? Number(id) : undefined} value={v.bmpform_id}
                            error={form.errors.bmpform_id as string | undefined}
                            onChange={(value) => form.setFieldValue("bmpform_id", value)} />
        : <TextInput label={linkOnly ? "Link" : "Embed address"} required description="https://…"
                     {...form.getInputProps("embed_url")} />}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput label="URL path" required={!linkOnly}
                   description={v.url_path ? `Opens at /participate/${v.url_path} (people must log in)` : "Letters, digits, - and _"}
                   {...form.getInputProps("url_path")} />
        <TextInput label="Name in link"
                   description="Shown in forms list"
                   {...form.getInputProps("name_in_link")} />
      </SimpleGrid>
      <RichTextField label="Instructions" description="Shown above the form"
                     value={v.instructions} onChange={(html) => form.setFieldValue("instructions", html)}
                     error={form.errors.instructions as string | undefined} />

      <Divider label="Dates" labelPosition="left" />
      {bmp && <CyclePicker opensAt={v.opens_at} onLimits={setLimits} />}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput type="datetime-local" label="Opens" {...limits} {...form.getInputProps("opens_at")} />
        <TextInput label="Opens (shown as)" placeholder="e.g. March 1 at noon PT" {...form.getInputProps("opens_label")} />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <TextInput type="datetime-local" label="Closes" {...limits} {...form.getInputProps("closes_at")} />
        <TextInput label="Closes (shown as)" {...form.getInputProps("closes_label")} />
      </SimpleGrid>
      <Switch label="Closed" description="The portal says the form doesn't accept submissions, whatever the dates say"
              {...form.getInputProps("embed_closed", { type: "checkbox" })} />
      <Text size="xs" c="dimmed">Times are Pacific time, stored as typed.</Text>

      <Divider label="Lists and display" labelPosition="left" />
      <Group>
        <Switch label="In the forms list" {...form.getInputProps("list_display", { type: "checkbox" })} />
        <Switch label="In the art forms list" {...form.getInputProps("list_art_display", { type: "checkbox" })} />
      </Group>
      <SimpleGrid cols={{ base: 1, sm: bmp ? 2 : 3 }}>
        <NumberInput label="Order in lists" {...form.getInputProps("display_order")} />
        {!bmp && <NumberInput label="Frame height (px)" min={0} {...form.getInputProps("height")} />}
        <TextInput label="CSS class" {...form.getInputProps("css_class")} />
      </SimpleGrid>
      {/* BMP Forms fill questions from the profile on the server ("Fill from profile" in the builder). */}
      {!bmp && <TextInput label="Profile fields to pass in" description="Prefill, kept as today's comma-separated list"
                          {...form.getInputProps("profile_fields")} />}
      <TextInput label="Sample link" description="https://… or mailto:…" {...form.getInputProps("sample_link")} />
      <Switch label="Published" {...form.getInputProps("published", { type: "checkbox" })} />
    </FormPage>
  );
}

/** The BMP form an entry shows. Can't be switched while the entry has answers this cycle. */
function BmpFormPicker({ entryId, value, error, onChange }: {
  entryId?: number; value: string | null; error?: string; onChange: (value: string | null) => void;
}) {
  const choices = useBmpFormChoices();
  const answers = useAnswersThisCycle(entryId);
  const held = (answers.data ?? 0) > 0;
  return (
    <>
      <Select label="BMP form" required searchable placeholder="Pick a form built on the BMP Forms screen"
              data={(choices.data ?? []).map((f) => ({ value: String(f.id), label: f.locked ? `${f.title} (locked)` : f.title }))}
              value={value} onChange={onChange} error={error} disabled={held}
              description={held ? `This entry has ${answers.data} answers this cycle, so its form can be switched only between cycles.` : undefined} />
      <Group gap="md">
        {value ? <Anchor component={Link} to={`/bmpforms/edit/${value}`} size="sm">Build / edit this form</Anchor>
          : <Anchor component={Link} to="/bmpforms" size="sm">Build a new form</Anchor>}
        {entryId !== undefined && (
          <Anchor component={Link} to={`/bmpforms-responses?entry=${entryId}`} size="sm">Submissions</Anchor>
        )}
      </Group>
    </>
  );
}

const cycleOf = (cycles: { id: number; starts_on: string; ends_on: string; is_current: boolean }[], day: string) =>
  cycles.find((c) => day && c.starts_on <= day && day <= c.ends_on) ?? cycles.find((c) => c.is_current);

/** A BMP form's dates must fall inside one cycle: picking it limits both date fields to it. */
function CyclePicker({ opensAt, onLimits }: { opensAt: string; onLimits: (limits: { min?: string; max?: string }) => void }) {
  const { data: cycles } = useCycles();
  const [picked, setPicked] = useState<string | null>(null);
  const cycle = cycles?.find((c) => String(c.id) === picked) ?? (cycles ? cycleOf(cycles, opensAt.slice(0, 10)) : undefined);
  useEffect(() => {
    onLimits(cycle ? { min: `${cycle.starts_on}T00:00`, max: `${cycle.ends_on}T23:59` } : {});
  }, [cycle?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (cycles && cycles.length === 0) {
    return <Alert color="bmpOrange">No cycles are set up, so this form can't open yet. A staff admin adds them on the Cycles screen.</Alert>;
  }
  return (
    <Select label="Cycle" w={260} allowDeselect={false} value={cycle ? String(cycle.id) : null} onChange={setPicked}
            description={cycle ? `Open and close dates between ${cycle.starts_on} and ${cycle.ends_on}` : undefined}
            data={(cycles ?? []).map((c) => ({ value: String(c.id), label: c.is_current ? `${c.name} (current)` : c.name }))} />
  );
}
