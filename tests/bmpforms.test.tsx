// BMP Forms screens (surveyjs/BMPFORMS_PLAN.md, step 5): the forms-admin menu, the builder's list
// and clone, the locked (read-only) builder, cycles, the "no current cycle" warning, submissions and
// the Embedded forms source picker. Survey Creator is replaced by a stand-in (it can't run in jsdom).

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { renderAt } from "./render";
import { API, server, staffMe } from "./server";

// The stand-in builder: remembers the last one made, and shows whether it's read-only.
const creators: { readOnly: boolean; saveSurveyFunc?: (no: number, done: (no: number, ok: boolean) => void) => void }[] = [];
vi.mock("survey-creator-react", () => ({
  SurveyCreator: class {
    readOnly = false;
    JSON = {};
    theme = {};
    toolbarItems = [];
    survey = { title: "" };
    showLicenseBanner = true;
    licenseText = 'Please purchase a <a href="https://surveyjs.io">SurveyJS</a> licence.';
    onUploadFile = { add: () => {}, remove: () => {} };
    saveSurveyFunc?: unknown;
    constructor() { creators.push(this as never); }
    getPlugin() { return undefined; }
  },
  SurveyCreatorComponent: ({ creator }: { creator: { readOnly: boolean } }) =>
    <div>Survey Creator{creator.readOnly ? " (read-only)" : ""}</div>,
}));
vi.mock("survey-creator-core", () => ({ registerSurveyTheme: () => {} }));

const lock = { entry_id: 3, entry_title: "DMV 2027", closes_at: "2027-05-01T17:00:00",
               detail: "Open for answers in “DMV 2027” until 1 May 2027. Clone it to work on a new version." };
const form = (over: Record<string, unknown> = {}) => ({
  id: 1, title: "DMV application", created_at: "2026-12-01T10:00:00", updated_at: "2026-12-10T10:00:00",
  created_by_name: "Sam Staff", cloned_from: null, entries: [{ id: 3, title: "DMV 2027" }], locked: null, answers: 0,
  definition: { pages: [] }, theme: {}, ...over,
});
const cycle = (over: Record<string, unknown> = {}) => ({
  id: 7, name: "2027", starts_on: "2026-09-08", ends_on: "2027-08-20", is_current: true, answers: 4,
  created_at: "2026-12-01T10:00:00", updated_at: "2026-12-01T10:00:00", ...over,
});
const answer = {
  id: 11, entry_id: 3, entry_title: "DMV 2027", cycle_id: 7, cycle_name: "2027",
  person: { user_id: 5, name: "Dusty Rhodes", email: "dusty@example.org", bpguid: "G-5" },
  status_id: "SVD27-12-11-4821", submitted_at: "2026-12-11T18:00:00", updated_at: "2026-12-11T18:00:00",
};

function as(permissions: string[]) {
  server.use(http.get(`${API}/v1/me`, () => HttpResponse.json({ ...staffMe, permissions })));
}
function cycles(items: unknown[]) {
  server.use(http.get(`${API}/v1/admin/cycles`, () => HttpResponse.json({ items, total: items.length })));
}
function forms(items: unknown[]) {
  server.use(http.get(`${API}/v1/admin/bmpforms`, () => HttpResponse.json({ items, total: items.length })));
}

describe("BMP Forms", () => {
  it("shows a forms admin only the BMP Forms screens and Embedded forms", async () => {
    as(["forms_admin"]);
    cycles([cycle()]);
    server.use(http.get(`${API}/v1/admin/embedded-forms`, () => HttpResponse.json({ items: [], total: 0 })));
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Embedded forms" })).toBeInTheDocument();
    for (const shown of ["Embedded forms", "BMP Forms", "Submissions", "Cycles"]) {
      expect(screen.getByRole("link", { name: shown })).toBeInTheDocument();
    }
    for (const hidden of ["Content blocks", "Widgets", "People", "Permissions", "Systems with access", "Statistics"]) {
      expect(screen.queryByRole("link", { name: hidden })).not.toBeInTheDocument();
    }
  });

  it("lists forms with their lock, where they're used, and clones one into the builder", async () => {
    cycles([cycle()]);
    forms([form({ locked: lock }), form({ id: 2, title: "Copy of DMV", entries: [], cloned_from: { id: 1, title: "DMV application" } })]);
    let cloned = 0;
    server.use(
      http.post(`${API}/v1/admin/bmpforms/1/clone`, () => { cloned += 1; return HttpResponse.json(form({ id: 9, title: "Copy of DMV application", entries: [] }), { status: 201 }); }),
      http.get(`${API}/v1/admin/bmpforms/9`, () => HttpResponse.json(form({ id: 9, title: "Copy of DMV application", entries: [] }))),
    );
    renderAt("/bmpforms");
    const locked = await screen.findByRole("row", { name: /DMV application Locked/ });
    expect(within(locked).getByRole("link", { name: "DMV 2027" })).toHaveAttribute("href", "/embedded-forms/edit/3");
    const copy = screen.getByRole("row", { name: /Copy of DMV/ });
    expect(within(copy).getByText("Can be edited")).toBeInTheDocument();
    expect(within(copy).getByText("Not in the portal")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(locked).getByRole("button", { name: "Clone DMV application" }));
    await waitFor(() => expect(cloned).toBe(1));
    expect(await screen.findByRole("textbox", { name: "Form name" })).toHaveValue("Copy of DMV application");
  });

  it("shows SurveyJS's licence notice in small print under the menu", async () => {
    server.use(http.get(`${API}/v1/admin/bmpforms/1`, () => HttpResponse.json(form())));
    renderAt("/bmpforms/edit/1");
    const note = await screen.findByText(/Please purchase a/);
    expect(note.closest("#sidebar-notes")).not.toBeNull();
    expect(within(note).getByRole("link", { name: "SurveyJS" })).toHaveAttribute("href", "https://surveyjs.io");
  });

  it("opens a locked form read-only, with the reason", async () => {
    server.use(http.get(`${API}/v1/admin/bmpforms/1`, () => HttpResponse.json(form({ locked: lock }))));
    renderAt("/bmpforms/edit/1");
    expect(await screen.findByText("This form is open for answers")).toBeInTheDocument();
    expect(screen.getByText(/until 1 May 2027/)).toBeInTheDocument();
    expect(screen.getByText("Survey Creator (read-only)")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Form name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clone" })).toBeEnabled();
  });

  it("switches to read-only when a save is refused because the form opened for answers", async () => {
    let opened = false;
    server.use(
      http.get(`${API}/v1/admin/bmpforms/1`, () => HttpResponse.json(form({ locked: opened ? lock : null }))),
      http.put(`${API}/v1/admin/bmpforms/1/definition`, () => {
        opened = true;
        return HttpResponse.json({ type: "about:blank", title: "Conflict", status: 409, code: "form_locked", detail: lock.detail },
                                 { status: 409, headers: { "Content-Type": "application/problem+json" } });
      }),
    );
    renderAt("/bmpforms/edit/1");
    expect(await screen.findByText("All changes saved")).toBeInTheDocument();
    const results: boolean[] = [];
    creators.at(-1)!.saveSurveyFunc!(1, (_no, ok) => results.push(ok));
    expect(await screen.findByText("This form is open for answers")).toBeInTheDocument();
    expect(results).toEqual([false]);
    expect(creators.at(-1)!.readOnly).toBe(true);
    expect(screen.getByText("Read-only")).toBeInTheDocument();
  });

  it("warns when no cycle is current", async () => {
    cycles([cycle({ is_current: false, starts_on: "2025-09-08", ends_on: "2026-08-20", name: "2026" })]);
    forms([]);
    renderAt("/bmpforms");
    expect(await screen.findByText("No cycle is current")).toBeInTheDocument();
  });
});

describe("Cycles", () => {
  it("lets staff admins add and change cycles", async () => {
    cycles([cycle()]);
    renderAt("/cycles");
    expect(await screen.findByRole("link", { name: "Add cycle" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "2027" })).toHaveAttribute("href", "/cycles/edit/7");
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("shows forms admins the list only", async () => {
    as(["forms_admin"]);
    cycles([cycle()]);
    renderAt("/cycles");
    expect(await screen.findByText("2027")).toBeInTheDocument();
    expect(screen.getByText(/Only staff admins can change cycles/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add cycle" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "2027" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });
});

describe("Submissions", () => {
  it("searches by person, and offers the CSV once a form and a cycle are chosen", async () => {
    cycles([cycle()]);
    const asked: URL[] = [];
    server.use(
      http.get(`${API}/v1/admin/embedded-forms`, () => HttpResponse.json({ items: [{ id: 3, title: "DMV 2027" }], total: 1 })),
      http.get(`${API}/v1/admin/bmpforms/responses`, ({ request }) => {
        asked.push(new URL(request.url));
        return HttpResponse.json({ items: [answer], total: 1 });
      }),
    );
    renderAt("/bmpforms-responses?entry=3");
    expect(await screen.findByText("Dusty Rhodes")).toBeInTheDocument();
    expect(screen.getByText("SVD27-12-11-4821")).toBeInTheDocument();
    expect(asked.at(-1)!.searchParams.get("entry")).toBe("3");
    expect(screen.queryByRole("button", { name: "Download CSV" })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: /Person/ }), "Dusty@Example.org");
    await waitFor(() => expect(asked.at(-1)!.searchParams.get("person")).toBe("Dusty@Example.org"));
    await user.click(screen.getByRole("textbox", { name: "Cycle" }));
    await user.click(await screen.findByRole("option", { name: "2027", hidden: true }));
    expect(await screen.findByRole("button", { name: "Download CSV" })).toBeInTheDocument();
    await waitFor(() => expect(asked.at(-1)!.searchParams.get("cycle")).toBe("7"));
  });
});

describe("Embedded forms: the BMP Forms source", () => {
  const entry = {
    id: 3, title: "DMV 2027", name_in_link: null, source: "bmpforms", embed_type: null, embed_url: null, bmpform_id: 1,
    url_path: "dmv", profile_fields: null, instructions: null, sample_link: null, opens_at: "2026-12-01T09:00:00",
    opens_label: null, closes_at: "2027-05-01T17:00:00", closes_label: null, embed_closed: false, display_order: null,
    list_display: true, list_art_display: false, height: null, css_class: null, published: true,
    created_at: "2026-12-01T10:00:00", updated_at: "2026-12-01T10:00:00",
  };

  function setup(answersThisCycle: number) {
    cycles([cycle()]);
    forms([form(), form({ id: 2, title: "DMV 2028", entries: [] })]);
    server.use(
      http.get(`${API}/v1/admin/embedded-forms/3`, () => HttpResponse.json(entry)),
      http.get(`${API}/v1/admin/bmpforms/responses`, () => HttpResponse.json({ items: [], total: answersThisCycle })),
    );
  }

  it("shows the form picker in place of the embed address, and saves the form's id", async () => {
    setup(0);
    let sent: Record<string, unknown> | null = null;
    server.use(http.put(`${API}/v1/admin/embedded-forms/3`, async ({ request }) => {
      sent = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(entry);
    }));
    renderAt("/embedded-forms/edit/3");
    const picker = await screen.findByRole("textbox", { name: "BMP form" });
    await waitFor(() => expect(picker).toHaveValue("DMV application"));
    expect(screen.queryByLabelText(/Embed address/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Build / edit this form" })).toHaveAttribute("href", "/bmpforms/edit/1");
    expect(await screen.findByText(/between 2026-09-08 and 2027-08-20/)).toBeInTheDocument();
    expect(screen.getByLabelText("Opens")).toHaveAttribute("min", "2026-09-08T00:00");

    const user = userEvent.setup();
    await user.click(picker);
    await user.click(await screen.findByRole("option", { name: "DMV 2028", hidden: true }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toMatchObject({ source: "bmpforms", bmpform_id: 2, embed_url: null, embed_type: null, height: null });
  });

  it("won't switch the form while the entry has answers this cycle", async () => {
    setup(4);
    renderAt("/embedded-forms/edit/3");
    expect(await screen.findByText(/has 4 answers this cycle/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "BMP form" })).toBeDisabled();
  });
});
