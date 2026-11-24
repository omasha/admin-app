import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { renderAt } from "./render";
import { API, server, staffMe } from "./server";

const person = (id: number, name: string) => ({ id, bpguid: `G-${id}`, name });
const row = (over: Record<string, unknown> = {}) => ({
  id: 1, person: person(7, "Dusty Rhodes"), target: "salesforce", action: "profile_changed", status: "failed",
  attempts: 5, last_error: "The Zapier webhook answered 500.", next_attempt_at: null, done_at: null,
  created_at: "2026-11-20T10:00:00", updated_at: "2026-11-20T11:00:00", ...over,
});
const okta = row({ id: 2, person: person(8, "Bea Burner"), target: "okta", action: "update", attempts: 5, last_error: "Okta couldn't be reached." });

const summary = (counts: { target: string; status: string; count: number }[]) =>
  HttpResponse.json({ failed: counts.filter((c) => c.status === "failed").reduce((n, c) => n + c.count, 0), counts });

const asked: URL[] = [];
function listing(rows: unknown[]) {
  server.use(http.get(`${API}/v1/admin/outbox`, ({ request }) => {
    asked.push(new URL(request.url));
    return HttpResponse.json({ items: rows, total: rows.length });
  }));
}

describe("Failed syncs", () => {
  it("lists the failed rows, asking for the failed ones by default", async () => {
    asked.length = 0;
    listing([row(), okta]);
    renderAt("/outbox");
    expect(await screen.findByRole("heading", { name: "Failed syncs" })).toBeInTheDocument();
    expect(await screen.findByText("Dusty Rhodes")).toBeInTheDocument();
    expect(screen.getByText("Bea Burner")).toBeInTheDocument();
    expect(screen.getByText("The Zapier webhook answered 500.")).toBeInTheDocument();
    expect(screen.getByText("Okta couldn't be reached.")).toBeInTheDocument();
    expect(screen.getByText("tell it the profile changed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dusty Rhodes" })).toHaveAttribute("href", "/users/show/7");
    await waitFor(() => expect(asked.at(-1)!.searchParams.get("status")).toBe("failed"));
  });

  it("shows how many have failed on the menu item", async () => {
    server.use(http.get(`${API}/v1/admin/outbox/summary`, () => summary([
      { target: "okta", status: "failed", count: 2 }, { target: "salesforce", status: "failed", count: 1 }])));
    renderAt("/");
    expect(await screen.findByLabelText("3 failed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Failed syncs/ })).toBeInTheDocument();
  });

  it("has no badge when nothing has failed", async () => {
    renderAt("/");
    await screen.findByRole("link", { name: /Failed syncs/ });
    expect(screen.queryByLabelText(/failed$/)).not.toBeInTheDocument();
  });

  it("resends one row", async () => {
    listing([row()]);
    let resent = 0;
    server.use(http.post(`${API}/v1/admin/outbox/1/resend`, () => {
      resent += 1;
      return HttpResponse.json(row({ status: "pending", attempts: 0, last_error: null }));
    }));
    renderAt("/outbox");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Resend Dusty Rhodes: Salesforce/ }));
    await waitFor(() => expect(resent).toBe(1));
  });

  it("dismisses a row after asking", async () => {
    listing([row()]);
    let deleted = false;
    server.use(http.delete(`${API}/v1/admin/outbox/1`, () => { deleted = true; return new HttpResponse(null, { status: 204 }); }));
    renderAt("/outbox");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Dismiss Dusty Rhodes: Salesforce/ }));
    expect(deleted).toBe(false); // asks first
    await user.click(await screen.findByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(deleted).toBe(true));
  });

  it("offers 'resend all' only for systems with failed rows, and asks first", async () => {
    server.use(http.get(`${API}/v1/admin/outbox/summary`, () => summary([
      { target: "okta", status: "failed", count: 2 }, { target: "salesforce", status: "pending", count: 4 }])));
    listing([okta]);
    let sent: unknown = null;
    server.use(http.post(`${API}/v1/admin/outbox/resend`, async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ resent: 2 });
    }));
    renderAt("/outbox");
    const user = userEvent.setup();
    const button = await screen.findByRole("button", { name: "Resend all failed Okta (2)" });
    expect(screen.queryByRole("button", { name: /Resend all failed Salesforce/ })).not.toBeInTheDocument();
    await user.click(button);
    expect(sent).toBeNull(); // not until confirmed
    expect(await screen.findByText(/Send all 2 failed Okta syncs again\?/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Resend all" }));
    await waitFor(() => expect(sent).toEqual({ target: "okta" }));
  });

  it("only failed rows get a Resend button", async () => {
    listing([row(), row({ id: 3, person: person(9, "Pat Pending"), status: "pending", attempts: 1 })]);
    renderAt("/outbox");
    await screen.findByText("Pat Pending");
    expect(screen.getAllByRole("button", { name: /^Resend / })).toHaveLength(1);
    const pending = screen.getByRole("row", { name: /Pat Pending/ });
    expect(within(pending).getByText("Waiting (will be tried)")).toBeInTheDocument();
  });

  it("is for staff admins only", async () => {
    server.use(http.get(`${API}/v1/me`, () => HttpResponse.json({ ...staffMe, permissions: ["fuser"] })));
    renderAt("/outbox");
    expect(await screen.findByRole("heading", { name: "No access" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Failed syncs/ })).not.toBeInTheDocument();
  });
});
