// BMP Forms calls that aren't plain list/view/save/delete (those go through dataProvider.ts):
// the builder's autosave, clone, history and images; the CSV download; and the small lists the
// screens share (cycles, BMP Forms entries, forms to pick from).

import { useQuery } from "@tanstack/react-query";
import type { HttpError } from "@refinedev/core";
import * as sdk from "./generated/sdk.gen";
import type {
  BmpFormOut, BmpFormSummary, EmbeddedFormOut, FileOut, PortalCycleOut, SalesforceObjectFields, SalesforceObjects,
  VersionOut, VersionSummary,
} from "./generated/types.gen";
import { toHttpError } from "./client";

type Result<T> = Promise<{ data?: T; error?: unknown; response?: Response }>;

async function run<T>(call: Result<T>): Promise<T> {
  const { data, error, response } = await call;
  if (error !== undefined || (response && !response.ok)) throw toHttpError(error, response);
  return data as T;
}

type Json = Record<string, unknown>;

export const bmpforms = {
  create: (definition?: Json) =>
    run<BmpFormOut>(sdk.createBmpForm({ body: definition ? { definition } : {} })),
  get: (id: number) => run<BmpFormOut>(sdk.getBmpForm({ path: { form_id: id } })),
  clone: (id: number) => run<BmpFormOut>(sdk.cloneBmpForm({ path: { form_id: id } })),
  rename: (id: number, title: string) =>
    run<BmpFormOut>(sdk.renameBmpForm({ path: { form_id: id }, body: { title } })),
  saveDefinition: (id: number, definition: Json) =>
    run<BmpFormOut>(sdk.saveBmpFormDefinition({ path: { form_id: id }, body: { definition } })),
  versions: (id: number) => run<VersionSummary[]>(sdk.listBmpFormVersions({ path: { form_id: id } })),
  version: (id: number, versionId: number) =>
    run<VersionOut>(sdk.getBmpFormVersion({ path: { form_id: id, version_id: versionId } })),
  restore: (id: number, versionId: number) =>
    run<BmpFormOut>(sdk.restoreBmpFormVersion({ path: { form_id: id, version_id: versionId } })),
  profileFields: () => run<{ value: string; label: string }[]>(sdk.listBmpFormProfileFields()),
  uploadImage: (id: number, file: File) =>
    run<FileOut>(sdk.uploadBmpFormImage({ path: { form_id: id }, body: { file } })),
  // The Salesforce tab: objects and fields come from Salesforce through bmapi-server.
  salesforceObjects: (refresh = false) =>
    run<SalesforceObjects>(sdk.listSalesforceObjects({ query: { refresh } })),
  salesforceObject: (name: string, refresh = false) =>
    run<SalesforceObjectFields>(sdk.getSalesforceObjectFields({ path: { name }, query: { refresh } })),
  portalValues: () => run<{ value: string; label: string }[]>(sdk.listSalesforcePortalValues()),
};

/** True when the API refused because the form is open for answers (it's read-only then). */
export const isLocked = (error: unknown) => (error as HttpError | undefined)?.code === "form_locked";

/** Downloads one entry's answers in one cycle as a CSV file. */
export async function downloadCsv(entry: number, cycle: number, fileName: string): Promise<void> {
  // The API description calls the CSV a string; asked for as a blob, it arrives as one.
  const blob = (await run(sdk.exportBmpFormResponses({ query: { entry, cycle }, parseAs: "blob" }))) as unknown as Blob;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName.replace(/[\\/:*?"<>|]+/g, " ").trim() || "answers"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const ALL = { page: 1, per_page: 100 };

/** Every cycle, newest first (there are only ever a few). */
export function useCycles() {
  return useQuery<PortalCycleOut[], HttpError>({
    queryKey: ["bmpforms", "cycles"],
    queryFn: async () => (await run<{ items: PortalCycleOut[] }>(sdk.listPortalCycles({ query: ALL }))).items,
  });
}

/** The portal forms-list entries that show a BMP form. */
export function useBmpFormEntries() {
  return useQuery<EmbeddedFormOut[], HttpError>({
    queryKey: ["bmpforms", "entries"],
    queryFn: async () => (await run<{ items: EmbeddedFormOut[] }>(
      sdk.listEmbeddedForms({ query: { ...ALL, source: "bmpforms", sort: "title" } }))).items,
  });
}

/** The builder's forms, to pick one for a forms-list entry. */
export function useBmpFormChoices() {
  return useQuery<BmpFormSummary[], HttpError>({
    queryKey: ["bmpforms", "choices"],
    queryFn: async () => (await run<{ items: BmpFormSummary[] }>(
      sdk.listBmpForms({ query: { ...ALL, sort: "title" } }))).items,
  });
}

/** How many answers an entry has in the current cycle (its form can't be switched while it has any). */
export function useAnswersThisCycle(entryId: number | undefined) {
  const cycles = useCycles();
  const current = cycles.data?.find((c) => c.is_current);
  return useQuery<number, HttpError>({
    queryKey: ["bmpforms", "answers-this-cycle", entryId, current?.id],
    enabled: entryId !== undefined && cycles.isSuccess,
    queryFn: async () => current === undefined ? 0 : (await run<{ total: number }>(
      sdk.listBmpFormResponses({ query: { entry: entryId, cycle: current.id, page: 1, per_page: 1 } }))).total,
  });
}
