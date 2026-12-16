// The builder's Salesforce tab (SalesforceTab.tsx, salesforceMapping.ts): the mapping's checks, and
// the tab itself against a stand-in builder and a stand-in Salesforce (through the API).

import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";

import "../src/api/client";
import { theme } from "../src/theme";
import { SalesforceTab } from "../src/pages/bmpforms/SalesforceTab";
import { checkMapping, cleanMapping, type FormQuestion, type Mapping } from "../src/pages/bmpforms/salesforceMapping";
import { API, server } from "./server";

const field = (name: string, type: string, over: Record<string, unknown> = {}) => ({
  name, label: name.replace(/__c$/, "").replace(/_/g, " "), type, length: null, required: false,
  createable: true, updateable: true, picklist: [], reference_to: [], ...over,
});
const FIELDS = [
  field("License_Number__c", "string", { length: 15 }),
  field("Has_Accepted_Agreement__c", "boolean"),
  field("Years_Vehicle_Attended__c", "multipicklist", { picklist: [{ value: "2019", label: "2019" }] }),
  field("License_State__c", "picklist", { picklist: [{ value: "CA", label: "California" }, { value: "NV", label: "Nevada" }] }),
  field("Length_in_Feet__c", "textarea", { length: 255 }),
  field("Placard_Image_1__c", "url", { length: 255 }),
  field("RecordTypeId", "reference", { reference_to: ["RecordType"] }),
  field("Name", "string", { length: 80, required: true }),
  field("Application_Status__c", "picklist", { updateable: false, picklist: [{ value: "Gatekeeper", label: "Gatekeeper" }] }),
] as never[];

const QUESTIONS: FormQuestion[] = [
  { name: "vehicleLicenseNumber", title: "Vehicle License Number", type: "text", maxLength: 15 },
  { name: "dvDescription", title: "Description", type: "text", maxLength: 0 },
  { name: "agreeTOC", title: "I agree", type: "checkbox", choices: ["true"] },
  { name: "streetLegal", title: "Street legal", type: "boolean" },
  { name: "yearsAtBM", title: "Years", type: "checkbox", choices: ["2019", "1999"] },
  { name: "stateOfLicense", title: "State", type: "dropdown", choices: ["CA", "XX"] },
  { name: "imageUpload", title: "Photos", type: "file", maxFiles: 2 },
];

const warningsFor = (m: Mapping) => checkMapping(m, QUESTIONS, FIELDS);

describe("Salesforce mapping checks", () => {
  it("passes rows that fit", () => {
    const w = warningsFor({ object: "DMV_Applications__c", rows: [
      { sfField: "License_Number__c", source: "question", question: "vehicleLicenseNumber" },
      { sfField: "Has_Accepted_Agreement__c", source: "question", question: "agreeTOC" },
      { sfField: "Placard_Image_1__c", source: "question", question: "imageUpload", fileNumber: 2 },
      { sfField: "RecordTypeId", source: "fixed", value: "0121L000001QT9vQAG", createOnly: true },
      { sfField: "Application_Status__c", source: "fixed", value: "Gatekeeper", createOnly: true },
      { sfField: "Name", source: "portal", value: "status_id" },
    ] });
    expect(w.rows.flat()).toEqual([]);
    expect(w.form).toEqual([]);
  });

  it("names what doesn't fit", () => {
    const w = warningsFor({ object: "DMV_Applications__c", rows: [
      { sfField: "License_Number__c", source: "question", question: "dvDescription" },        // no limit set
      { sfField: "Has_Accepted_Agreement__c", source: "question", question: "yearsAtBM" },    // 2 choices
      { sfField: "Years_Vehicle_Attended__c", source: "question", question: "yearsAtBM" },    // 1999 missing
      { sfField: "License_State__c", source: "question", question: "stateOfLicense" },        // XX missing
      { sfField: "Placard_Image_1__c", source: "question", question: "imageUpload", fileNumber: 3 },
      { sfField: "RecordTypeId", source: "fixed", value: "Disabled" },
      { sfField: "Application_Status__c", source: "fixed", value: "Gatekeeper" },             // not updateable
      { sfField: "Gone__c", source: "question", question: "deleted" },
      { sfField: "License_Number__c", source: "question", question: "vehicleLicenseNumber" }, // used twice
    ] });
    expect(w.rows[0].join()).toMatch(/up to 15 characters/);
    expect(w.rows[1].join()).toMatch(/yes\/no field/);
    expect(w.rows[2].join()).toMatch(/Not in Salesforce's picklist: 1999/);
    expect(w.rows[3].join()).toMatch(/picklist: XX/);
    expect(w.rows[4].join()).toMatch(/only 2 files/);
    expect(w.rows[5].join()).toMatch(/record ID/);
    expect(w.rows[6].join()).toMatch(/Only on create/);
    expect(w.rows[7].join()).toMatch(/no writable field Gone__c.*no question “deleted”/);
    expect(w.rows[8].join()).toMatch(/more than one row/);
    expect(w.form.join()).toMatch(/needs a value for Name/);
  });

  it("saves only what the server takes", () => {
    expect(cleanMapping({ rows: [] })).toBeUndefined();
    expect(cleanMapping({ object: "X__c", rows: [
      { sfField: "A__c", source: "fixed", value: "1", question: "stale", default: "", createOnly: false },
    ] })).toEqual({ object: "X__c", rows: [{ sfField: "A__c", source: "fixed", value: "1" }] });
  });
});

// ------------------------------------------------------------------ the tab

function fakeCreator(mapping?: unknown, readOnly = false) {
  const survey: Record<string, unknown> = {
    bmpSalesforce: mapping,
    getAllQuestions: () => QUESTIONS.map((q) => ({
      ...q, getType: () => q.type, choices: q.choices?.map((value) => ({ value })),
      allowMultiple: q.type === "file", maxFiles: q.maxFiles,
    })),
  };
  return { survey, readOnly, setModified: vi.fn() };
}

function renderTab(creator: ReturnType<typeof fakeCreator>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={client}><SalesforceTab creator={creator as never} /></QueryClientProvider>
    </MantineProvider>,
  );
}

function salesforce(up = true) {
  server.use(
    http.get(`${API}/v1/admin/bmpforms/salesforce/objects`, () => up
      ? HttpResponse.json({ objects: [{ name: "DMV_Applications__c", label: "DMV Applications", custom: true }] })
      : HttpResponse.json({ status: 503, code: "salesforce_unavailable", title: "Service Unavailable",
                            detail: "Salesforce can't be reached from here right now. You can still type the API names yourself." },
                          { status: 503 })),
    http.get(`${API}/v1/admin/bmpforms/salesforce/objects/:name`, () =>
      HttpResponse.json({ name: "DMV_Applications__c", label: "DMV Applications", fields: FIELDS })),
    http.get(`${API}/v1/admin/bmpforms/salesforce/portal-values`, () =>
      HttpResponse.json([{ value: "bpguid", label: "Person's bpguid" }, { value: "status_id", label: "Status ID" }])),
  );
}

describe("Salesforce tab", () => {
  it("shows the saved mapping with Salesforce's fields and its warnings", async () => {
    salesforce();
    renderTab(fakeCreator({ object: "DMV_Applications__c", rows: [
      { sfField: "License_State__c", source: "question", question: "stateOfLicense" },
    ] }));
    expect(await screen.findByText(/Not in Salesforce's picklist: XX/)).toBeInTheDocument();
    expect(screen.getByText(/needs a value for Name/)).toBeInTheDocument();
    expect(screen.getByDisplayValue("DMV Applications (DMV_Applications__c)")).toBeInTheDocument();
  });

  it("adds a row for each question, but saves rows only once they're finished", async () => {
    salesforce();
    const creator = fakeCreator({ object: "DMV_Applications__c", rows: [] });
    renderTab(creator);
    await userEvent.click(await screen.findByRole("button", { name: /Add a row for each question not mapped yet \(7\)/ }));
    expect(screen.getAllByLabelText("Remove row")).toHaveLength(7);
    expect(creator.setModified).toHaveBeenCalled();
    // No Salesforce field picked yet: nothing but the object is saved.
    expect(creator.survey.bmpSalesforce).toEqual({ object: "DMV_Applications__c", rows: [] });
  });

  it("lets API names be typed when Salesforce can't be reached, and saves when typing stops", async () => {
    salesforce(false);
    const creator = fakeCreator({ object: "DMV_Applications__c", rows: [
      { sfField: "Type__c", source: "fixed", value: "" },
    ] });
    renderTab(creator);
    expect(await screen.findByText(/type the API names yourself/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Fixed value"), "Disabled");
    await waitFor(() => expect(creator.survey.bmpSalesforce).toEqual({
      object: "DMV_Applications__c", rows: [{ sfField: "Type__c", source: "fixed", value: "Disabled" }],
    }), { timeout: 2000 });
  });

  it("lists questions and the portal's own values in one dropdown", async () => {
    salesforce();
    const creator = fakeCreator({ object: "DMV_Applications__c", rows: [
      { sfField: "Survey_Number__c", source: "question" },
    ] });
    renderTab(creator);
    await userEvent.click((await screen.findAllByLabelText("Question or portal value"))[0]);
    expect(await screen.findByText("Filled in by the portal")).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: /Vehicle License Number/, hidden: true })).toBeInTheDocument();
    // Mantine keeps its dropdowns in the page; jsdom counts the open one as hidden mid-animation.
    await userEvent.click(await screen.findByRole("option", { name: "Status ID", hidden: true }));
    expect(creator.survey.bmpSalesforce).toEqual({
      object: "DMV_Applications__c", rows: [{ sfField: "Survey_Number__c", source: "portal", value: "status_id" }],
    });
    await waitFor(() => expect(screen.getAllByLabelText("Question or portal value")
      .some((el) => (el as HTMLInputElement).value === "Status ID")).toBe(true));
  });

  it("is read-only while the form is open for answers", async () => {
    salesforce();
    renderTab(fakeCreator({ object: "DMV_Applications__c", rows: [
      { sfField: "License_Number__c", source: "question", question: "vehicleLicenseNumber" },
    ] }, true));
    await screen.findByDisplayValue("DMV Applications (DMV_Applications__c)");
    expect(screen.queryByRole("button", { name: "Add a row" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Remove row")).not.toBeInTheDocument();
  });
});
