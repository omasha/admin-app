// The builder's Salesforce tab: where this form's answers go in Salesforce, like Alchemer's
// "Field Mapping" (surveyjs/BMPFORMS_PLAN.md, step 13). Pick an object, then row by row which field
// gets a question's answer, a fixed value or something the portal knows.
//
// The mapping is saved with the form (survey property `bmpSalesforce`) by the builder's autosave, so
// it has the form's history and is locked with it. Unfinished rows stay on the tab but aren't saved.
// Salesforce's objects and fields come through portal-api-v2 from bmapi-server; when Salesforce
// can't be reached, API names can be typed instead.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon, Alert, Anchor, Button, Checkbox, Group, List, NumberInput, Select, Stack, Table, Text, TextInput, Title,
} from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import type { HttpError } from "@refinedev/core";
import type { SurveyCreator } from "survey-creator-react";

import { bmpforms } from "../../api/bmpforms";
import type { SalesforceField } from "../../api/generated/types.gen";
import {
  PROPERTY, checkMapping, cleanMapping, formQuestions, isComplete, readMapping,
  type Mapping, type MappingRow, type Source,
} from "./salesforceMapping";

const SAVE_DELAY_MS = 600; // typing in a box saves once it pauses

type Survey = SurveyCreator["survey"] & Record<string, unknown>;

export function SalesforceTab({ creator }: { creator: SurveyCreator }) {
  const survey = creator.survey as Survey;
  const readOnly = creator.readOnly;
  const [mapping, setMapping] = useState<Mapping>(() => readMapping(survey[PROPERTY]));
  const [refresh, setRefresh] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const questions = useMemo(() => formQuestions(survey as never), [survey]);

  const objects = useQuery({
    queryKey: ["salesforce", "objects", refresh],
    queryFn: () => bmpforms.salesforceObjects(refresh > 0),
    staleTime: 15 * 60_000,
    retry: false,
  });
  const fields = useQuery({
    queryKey: ["salesforce", "object", mapping.object, refresh],
    queryFn: () => bmpforms.salesforceObject(mapping.object!, refresh > 0),
    enabled: !!mapping.object,
    staleTime: 15 * 60_000,
    retry: false,
  });
  const portalValues = useQuery({ queryKey: ["salesforce", "portal-values"], queryFn: bmpforms.portalValues });
  const fieldList = fields.data?.fields;
  const byField = useMemo(() => new Map((fieldList ?? []).map((f) => [f.name, f])), [fieldList]);
  const warnings = useMemo(() => checkMapping(mapping, questions, fieldList), [mapping, questions, fieldList]);

  function write(next: Mapping) {
    survey[PROPERTY] = cleanMapping({ ...next, rows: next.rows.filter(isComplete) });
    creator.setModified({ type: "PROPERTY_CHANGED", name: PROPERTY, target: creator.survey });
  }
  function change(next: Mapping, typing = false) {
    setMapping(next);
    if (timer.current) clearTimeout(timer.current);
    if (typing) timer.current = setTimeout(() => write(next), SAVE_DELAY_MS);
    else write(next);
  }
  // Leaving the tab mid-typing still saves.
  const latest = useRef(mapping);
  latest.current = mapping;
  useEffect(() => () => {
    if (timer.current) { clearTimeout(timer.current); write(latest.current); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setRow = (i: number, patch: Partial<MappingRow>, typing = false) =>
    change({ ...mapping, rows: mapping.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }, typing);
  const addRow = (row: MappingRow = { sfField: "", source: "question" }) => change({ ...mapping, rows: [...mapping.rows, row] });
  const removeRow = (i: number) => change({ ...mapping, rows: mapping.rows.filter((_, j) => j !== i) });
  const unmapped = questions.filter((q) => !mapping.rows.some((r) => r.source === "question" && r.question === q.name));

  const objectData = (objects.data?.objects ?? []).map((o) => ({ value: o.name, label: `${o.label} (${o.name})` }));
  if (mapping.object && !objectData.some((o) => o.value === mapping.object)) {
    objectData.unshift({ value: mapping.object, label: mapping.object });
  }
  const unreachable = objects.isError ? (objects.error as unknown as HttpError).message : null;

  return (
    <Stack gap="md" p="lg" style={{ overflow: "auto", height: "100%" }} data-testid="salesforce-tab">
      <div>
        <Title order={3}>Salesforce</Title>
        <Text size="sm" c="dimmed" maw={820}>
          Where this form's answers go in Salesforce. When someone sends the form, a record is made in the object
          below, and it's updated when they change their answer. Rows marked “Only on create” are never changed
          afterwards, so what staff set in Salesforce stays. Answers aren't sent to Salesforce yet: this sets up where
          they will go.
        </Text>
      </div>

      {unreachable && <Alert color="bmpOrange">{unreachable}</Alert>}

      <Group align="end" gap="sm">
        {unreachable ? (
          <TextInput label="Salesforce object (API name)" w={360} disabled={readOnly} placeholder="DMV_Applications__c"
                     value={mapping.object ?? ""}
                     onChange={(e) => change({ ...mapping, object: e.currentTarget.value.trim() || undefined }, true)} />
        ) : (
          <Select label="Salesforce object" w={420} searchable clearable disabled={readOnly}
                  placeholder={objects.isLoading ? "Loading Salesforce's objects…" : "Pick an object"}
                  data={objectData} value={mapping.object ?? null} nothingFoundMessage="No such object"
                  onChange={(v) => change({ ...mapping, object: v ?? undefined })} />
        )}
        <Button variant="default" size="sm" loading={objects.isFetching || fields.isFetching}
                onClick={() => setRefresh((n) => n + 1)}>
          Reload from Salesforce
        </Button>
      </Group>
      {fields.isError && <Alert color="bmpOrange">{(fields.error as unknown as HttpError).message}</Alert>}

      {warnings.form.length > 0 && (
        <Alert color="bmpOrange" title="Worth a look">
          <List size="sm">{warnings.form.map((w) => <List.Item key={w}>{w}</List.Item>)}</List>
        </Alert>
      )}

      <Table withTableBorder verticalSpacing="xs" style={{ minWidth: 980 }}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th w="14%">Gets its value from</Table.Th>
            <Table.Th w="28%">Value</Table.Th>
            <Table.Th w="3%" />
            <Table.Th w="26%">Salesforce field</Table.Th>
            <Table.Th w="15%">Default value</Table.Th>
            <Table.Th w="10%">Only on create</Table.Th>
            <Table.Th w="4%" />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {mapping.rows.length === 0 && (
            <Table.Tr><Table.Td colSpan={7}><Text size="sm" c="dimmed">No fields mapped yet.</Text></Table.Td></Table.Tr>
          )}
          {mapping.rows.map((row, i) => (
            <Row key={i} row={row} index={i} readOnly={readOnly} fieldList={fieldList} field={byField.get(row.sfField)}
                 questions={questions} portalValues={portalValues.data ?? []} warnings={warnings.rows[i] ?? []}
                 onChange={(patch, typing) => setRow(i, patch, typing)} onRemove={() => removeRow(i)} />
          ))}
        </Table.Tbody>
      </Table>

      {!readOnly && (
        <Group gap="sm">
          <Button size="sm" onClick={() => addRow()}>Add a row</Button>
          <Button size="sm" variant="default" disabled={unmapped.length === 0}
                  onClick={() => change({ ...mapping, rows: [...mapping.rows, ...unmapped.map((q) => ({
                    sfField: "", source: "question" as Source, question: q.name, ...(q.type === "file" ? { fileNumber: 1 } : {}),
                  }))] })}>
            Add a row for each question not mapped yet ({unmapped.length})
          </Button>
        </Group>
      )}
      <Text size="xs" c="dimmed" maw={820}>
        How answers are sent: a Yes/No question, or a checkbox with one choice, as true/false; Checkboxes as
        “a;b;c” (multi-select picklist); numbers and dates as they are; a file as a link to it (pick which file
        for each field). The default value is used when the question wasn't answered. See the{" "}
        <Anchor size="xs" href="https://help.salesforce.com/s/articleView?id=sf.custom_field_types.htm" target="_blank">
          Salesforce field types
        </Anchor>.
      </Text>
    </Stack>
  );
}

function Row({ row, readOnly, fieldList, field, questions, portalValues, warnings, onChange, onRemove }: {
  row: MappingRow;
  index: number;
  readOnly: boolean;
  fieldList: SalesforceField[] | undefined;
  field: SalesforceField | undefined;
  questions: ReturnType<typeof formQuestions>;
  portalValues: { value: string; label: string }[];
  warnings: string[];
  onChange: (patch: Partial<MappingRow>, typing?: boolean) => void;
  onRemove: () => void;
}) {
  const fieldData = (fieldList ?? []).map((f) => ({
    value: f.name, label: `${f.label} · ${f.type}${f.length ? ` (${f.length})` : ""}${f.required ? " · required" : ""}`,
  }));
  if (row.sfField && !fieldData.some((f) => f.value === row.sfField)) fieldData.unshift({ value: row.sfField, label: row.sfField });
  // One list for everything the form gives: its questions, then what the portal fills in itself
  // (as Alchemer listed its hidden values with the questions). "q:<name>" / "p:<value>".
  const questionItems = questions.map((q) => ({ value: `q:${q.name}`, label: q.title === q.name ? q.name : `${q.title} (${q.name})` }));
  if (row.question && !questions.some((q) => q.name === row.question)) {
    questionItems.unshift({ value: `q:${row.question}`, label: `${row.question} (not on the form)` });
  }
  const formData = [
    { group: "Questions", items: questionItems },
    { group: "Filled in by the portal", items: portalValues.map((p) => ({ value: `p:${p.value}`, label: p.label })) },
  ];
  const formValue = row.source === "question" && row.question ? `q:${row.question}`
    : row.source === "portal" && row.value ? `p:${row.value}` : null;
  const question = questions.find((q) => q.name === row.question);
  const pickable = field && (field.type === "picklist" || field.type === "boolean");
  const choicesOf = (f: SalesforceField) =>
    f.type === "boolean" ? ["true", "false"] : f.picklist.map((p) => p.value);

  const valueBox = (value: string | undefined, set: (v: string) => void, label: string) =>
    pickable ? (
      <Select aria-label={label} size="xs" disabled={readOnly} clearable searchable data={choicesOf(field!)}
              value={value || null} onChange={(v) => set(v ?? "")} />
    ) : (
      <TextInput aria-label={label} size="xs" disabled={readOnly} value={value ?? ""}
                 onChange={(e) => set(e.currentTarget.value)} />
    );

  return (
    <>
      <Table.Tr style={warnings.length ? { borderBottom: "none" } : undefined}>
        <Table.Td>
          <Select aria-label="Gets its value from" size="xs" disabled={readOnly} allowDeselect={false}
                  data={[{ value: "form", label: "The form" }, { value: "fixed", label: "A fixed value" }]}
                  value={row.source === "fixed" ? "fixed" : "form"}
                  onChange={(v) => onChange({
                    source: (v === "fixed" ? "fixed" : "question") as Source, question: undefined, fileNumber: undefined, value: undefined,
                  })} />
        </Table.Td>
        <Table.Td>
          {row.source !== "fixed" && (
            <Group gap={4} wrap="nowrap">
              <Select aria-label="Question or portal value" size="xs" searchable disabled={readOnly} data={formData}
                      style={{ flex: 1 }} value={formValue} placeholder="Pick a question or portal value"
                      nothingFoundMessage="Nothing matches"
                      onChange={(v) => {
                        if (v?.startsWith("p:")) {
                          onChange({ source: "portal", value: v.slice(2), question: undefined, fileNumber: undefined });
                          return;
                        }
                        const name = v ? v.slice(2) : undefined;
                        const q = questions.find((x) => x.name === name);
                        onChange({ source: "question", question: name, value: undefined, fileNumber: q?.type === "file" ? 1 : undefined });
                      }} />
              {row.source === "question" && question?.type === "file" && (
                <NumberInput aria-label="File number" size="xs" w={80} min={1} max={question.maxFiles ?? 50}
                             disabled={readOnly} prefix="file " value={row.fileNumber ?? 1}
                             onChange={(v) => onChange({ fileNumber: Number(v) || 1 })} />
              )}
            </Group>
          )}
          {row.source === "fixed" && valueBox(row.value, (v) => onChange({ value: v }, !pickable), "Fixed value")}
        </Table.Td>
        <Table.Td ta="center" c="dimmed" aria-hidden>→</Table.Td>
        <Table.Td>
          {fieldList ? (
            <Select aria-label="Salesforce field" size="xs" searchable disabled={readOnly} data={fieldData}
                    value={row.sfField || null} placeholder="Pick a field" nothingFoundMessage="No such field"
                    onChange={(v) => onChange({ sfField: v ?? "" })} />
          ) : (
            <TextInput aria-label="Salesforce field" size="xs" disabled={readOnly} placeholder="API name, e.g. License_Number__c"
                       value={row.sfField} onChange={(e) => onChange({ sfField: e.currentTarget.value.trim() }, true)} />
          )}
        </Table.Td>
        <Table.Td>
          {row.source !== "fixed" && valueBox(row.default, (v) => onChange({ default: v || undefined }, !pickable), "Default value")}
        </Table.Td>
        <Table.Td>
          <Checkbox aria-label="Only on create" disabled={readOnly} checked={!!row.createOnly}
                    onChange={(e) => onChange({ createOnly: e.currentTarget.checked })} />
        </Table.Td>
        <Table.Td>
          {!readOnly && (
            <ActionIcon variant="subtle" color="bmpRed" aria-label="Remove row" onClick={onRemove}>✕</ActionIcon>
          )}
        </Table.Td>
      </Table.Tr>
      {warnings.length > 0 && (
        <Table.Tr>
          <Table.Td colSpan={7} pt={0}>
            {warnings.map((w) => <Text key={w} size="xs" c="bmpOrange.8">⚠ {w}</Text>)}
          </Table.Td>
        </Table.Tr>
      )}
    </>
  );
}
