// The Salesforce tab's mapping and its checks (portal-api-v2 bmpforms/salesforce_map.py has the shape).
// Kept in the form's JSON as the survey property `bmpSalesforce`; the server only checks its shape, so
// everything that needs the form's questions or Salesforce's fields is checked here, as warnings.

import type { SalesforceField } from "../../api/generated/types.gen";

export const PROPERTY = "bmpSalesforce";

export type Source = "question" | "fixed" | "portal";

export interface MappingRow {
  sfField: string;
  source: Source;
  question?: string;
  fileNumber?: number;
  value?: string;
  default?: string;
  createOnly?: boolean;
}

export interface Mapping {
  object?: string;
  rows: MappingRow[];
}

/** What the tab needs to know about a question on the form. */
export interface FormQuestion {
  name: string;
  title: string;
  type: string;
  inputType?: string;
  maxLength?: number; // the question's own, or the form's "Restrict answer length"; 0: none
  choices?: string[]; // values; undefined when they aren't all in the form (loaded from a web address…)
  maxFiles?: number;
}

export function readMapping(value: unknown): Mapping {
  if (!value || typeof value !== "object") return { rows: [] };
  const m = value as Partial<Mapping>;
  return { object: m.object || undefined, rows: Array.isArray(m.rows) ? m.rows : [] };
}

/** Drops empty optional keys so the saved JSON stays tidy (and the server's shape check is happy). */
export function cleanMapping(m: Mapping): Mapping | undefined {
  if (!m.object && m.rows.length === 0) return undefined;
  const rows = m.rows.map((r) => {
    const out: MappingRow = { sfField: r.sfField, source: r.source };
    if (r.source === "question") {
      if (r.question) out.question = r.question;
      if (r.fileNumber) out.fileNumber = r.fileNumber;
    } else if (r.value !== undefined && r.value !== "") {
      out.value = r.value;
    }
    if (r.default) out.default = r.default;
    if (r.createOnly) out.createOnly = true;
    return out;
  });
  return { ...(m.object ? { object: m.object } : {}), rows };
}

/** A row the server would refuse (it would stop the form saving): not saved until it's finished. */
export function isComplete(r: MappingRow): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(r.sfField)) return false;
  if (r.source === "question") return !!r.question;
  if (r.source === "portal") return !!r.value;
  return true;
}

const NUMBER_TYPES = new Set(["double", "int", "long", "currency", "percent"]);
const TEXT_TYPES = new Set(["string", "textarea", "url", "email", "phone", "encryptedstring"]);
const SALESFORCE_ID = /^[0-9A-Za-z]{15}([0-9A-Za-z]{3})?$/;

function whatFits(field: SalesforceField, q: FormQuestion, row: MappingRow): string | null {
  const t = field.type;
  if (q.type === "file") {
    if (!row.fileNumber) return "Pick which file (1, 2…) goes in this field.";
    if (q.maxFiles !== undefined && row.fileNumber > q.maxFiles) {
      return `The question takes only ${q.maxFiles} ${q.maxFiles === 1 ? "file" : "files"}.`;
    }
    return TEXT_TYPES.has(t) ? null : `A file is sent as a link; this field is ${t}.`;
  }
  if (t === "boolean") {
    if (q.type === "boolean") return null;
    if (q.type === "checkbox" && q.choices?.length === 1) return null; // ticked → true
    return "A yes/no field needs a Yes/No question, or a checkbox with one choice (ticked = yes).";
  }
  if (t === "multipicklist" && !["checkbox", "tagbox"].includes(q.type)) {
    return "A multi-select picklist needs a Checkboxes or Tag box question.";
  }
  if (t === "picklist" || t === "multipicklist") {
    if (!q.choices) return null;
    const allowed = new Set(field.picklist.map((p) => p.value));
    const missing = q.choices.filter((c) => !allowed.has(c));
    if (missing.length) return `Not in Salesforce's picklist: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}.`;
    return null;
  }
  if (NUMBER_TYPES.has(t)) {
    const numeric = (q.type === "text" && (q.inputType === "number" || q.inputType === "range")) || q.type === "rating";
    return numeric ? null : `A ${t} field needs a number question (Single-Line Input, type Number).`;
  }
  if (t === "date" || t === "datetime") {
    return q.type === "text" && (q.inputType === "date" || q.inputType === "datetime-local")
      ? null : `A ${t} field needs a date question.`;
  }
  if (TEXT_TYPES.has(t) && field.length) {
    const textual = ["text", "comment"].includes(q.type) && !["number", "range", "date"].includes(q.inputType ?? "");
    if (textual && (!q.maxLength || q.maxLength > field.length)) {
      return `Salesforce keeps up to ${field.length} characters; set the question's "Maximum character limit" to ${field.length} or less.`;
    }
    if (q.type === "checkbox" || q.type === "tagbox") return null; // sent as "a;b;c"
  }
  return null;
}

function fixedFits(field: SalesforceField, value: string): string | null {
  if (field.type === "boolean" && !["true", "false"].includes(value.toLowerCase())) return "Use true or false.";
  if (field.type === "picklist" && !field.picklist.some((p) => p.value === value)) {
    return `Not in Salesforce's picklist (${field.picklist.slice(0, 6).map((p) => p.value).join(", ")}…).`;
  }
  if (field.type === "reference" && !SALESFORCE_ID.test(value)) return "Use a Salesforce record ID (15 or 18 characters).";
  if (NUMBER_TYPES.has(field.type) && Number.isNaN(Number(value))) return "Use a number.";
  if (field.length && TEXT_TYPES.has(field.type) && value.length > field.length) {
    return `Salesforce keeps up to ${field.length} characters.`;
  }
  return null;
}

export interface Warnings {
  rows: string[][]; // per row
  form: string[]; // about the whole mapping
}

/** What's worth a look, row by row. `fields` is undefined while Salesforce's fields aren't known. */
export function checkMapping(m: Mapping, questions: FormQuestion[], fields: SalesforceField[] | undefined): Warnings {
  const byName = new Map(questions.map((q) => [q.name, q]));
  const byField = new Map((fields ?? []).map((f) => [f.name, f]));
  const used = new Map<string, number>();
  for (const r of m.rows) if (r.sfField) used.set(r.sfField, (used.get(r.sfField) ?? 0) + 1);

  const rows = m.rows.map((r) => {
    const out: string[] = [];
    if (!r.sfField) out.push("Pick a Salesforce field.");
    else if (!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(r.sfField)) out.push("Not a Salesforce API name (letters, digits and _).");
    else if (!isComplete(r)) out.push("Not saved until it's finished.");
    if (r.sfField && (used.get(r.sfField) ?? 0) > 1) out.push("This Salesforce field is used in more than one row.");
    const field = byField.get(r.sfField);
    if (fields && r.sfField && !field) out.push(`${m.object ?? "The object"} has no writable field ${r.sfField}.`);
    if (field) {
      if (!field.createable && r.createOnly) out.push("Salesforce doesn't let this field be set when a record is created.");
      if (!field.updateable && !r.createOnly) out.push("Salesforce only lets this field be set on create: tick “Only on create”.");
    }
    if (r.source === "question" && r.question) {
      const q = byName.get(r.question);
      if (!q) out.push(`There's no question “${r.question}” on the form any more.`);
      else if (field) {
        const problem = whatFits(field, q, r);
        if (problem) out.push(problem);
      }
    }
    if (r.source === "fixed" && field) {
      const problem = fixedFits(field, r.value ?? "");
      if (problem) out.push(problem);
    }
    if (r.default && field) {
      const problem = fixedFits(field, r.default);
      if (problem) out.push(`Default: ${problem}`);
    }
    return out;
  });

  const form: string[] = [];
  if (m.rows.length && !m.object) form.push("Pick the Salesforce object the answers go to.");
  for (const f of fields ?? []) {
    if (f.required && !used.has(f.name)) form.push(`Salesforce needs a value for ${f.label} (${f.name}) when a record is made.`);
  }
  return { rows, form };
}

/** The questions on the form, as the tab needs them (`survey` is the builder's survey). */
export function formQuestions(survey: {
  getAllQuestions: (visibleOnly?: boolean, includeDesignTime?: boolean, includeNested?: boolean) => unknown[];
  maxTextLength?: number;
}): FormQuestion[] {
  const out: FormQuestion[] = [];
  for (const raw of survey.getAllQuestions(false, false, true)) {
    const q = raw as Record<string, unknown> & { getType: () => string; name: string; title?: string };
    const type = q.getType();
    if (type === "html" || type === "image") continue;
    const own = typeof q.maxLength === "number" ? q.maxLength : -1;
    const choiceList = Array.isArray(q.choices) ? (q.choices as { value: unknown }[]) : undefined;
    const fromElsewhere = !!q.choicesByUrl && !!(q.choicesByUrl as { url?: string }).url || !!q.choicesFromQuestion;
    out.push({
      name: q.name,
      title: (q.title as string) || q.name,
      type,
      inputType: typeof q.inputType === "string" ? q.inputType : undefined,
      maxLength: own >= 0 ? own : survey.maxTextLength ?? 0,
      choices: choiceList && !fromElsewhere ? choiceList.map((c) => String(c.value)) : undefined,
      maxFiles: type === "file" ? (q.allowMultiple ? (Number(q.maxFiles) || undefined) : 1) : undefined,
    });
  }
  return out;
}
