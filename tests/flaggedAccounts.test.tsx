import { describe, expect, it } from "vitest";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { renderAt } from "./render";
import { API, server, staffMe } from "./server";

const row = (over: Record<string, unknown> = {}) => ({
  id: 7, bpguid: "G-7", email: "dusty@example.org", username: "dusty", first_name: "Dusty", last_name: "Rhodes",
  flagged_at: "2026-12-20T18:00:00", unfinished: null, ...over,
});
const listing = (...rows: unknown[]) =>
  server.use(http.get(`${API}/v1/admin/flagged-accounts`, () => HttpResponse.json({ items: rows, total: rows.length })));
const answer = (body: Record<string, unknown>, calls: string[]) =>
  server.use(http.post(`${API}/v1/admin/users/:id/anonymize`, ({ params }) => {
    calls.push(String(params.id));
    return HttpResponse.json(body);
  }));

describe("Flagged accounts", () => {
  it("removes a person's details only after asking", async () => {
    const calls: string[] = [];
    listing(row());
    answer({ result: "anonymized", error: null }, calls);
    renderAt("/flagged-accounts");
    const user = userEvent.setup();
    expect(await screen.findByText("Login closed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove details of Dusty Rhodes" }));
    expect(calls).toEqual([]);
    listing();
    await user.click(await screen.findByRole("button", { name: "Remove permanently" }));
    await waitFor(() => expect(calls).toEqual(["7"]));
    expect(await screen.findByText("Nothing found.")).toBeInTheDocument();
  });

  it("says nothing was removed when Okta fails", async () => {
    listing(row());
    answer({ result: "retrying", error: "Okta couldn't be reached." }, []);
    renderAt("/flagged-accounts");
    render(<MantineProvider><Notifications /></MantineProvider>); // mounted by main.tsx in the app
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Remove details of/ }));
    await user.click(await screen.findByRole("button", { name: "Remove permanently" }));
    expect(await screen.findByText(/Nothing was removed here\. It will be tried again/)).toBeInTheDocument();
  });

  it("shows what is still being retried, and doesn't offer it twice", async () => {
    listing(row({ unfinished: { action: "delete_account", status: "retrying", last_error: "Okta answered 500." } }));
    renderAt("/flagged-accounts");
    expect(await screen.findByText("Removing details: will be retried")).toBeInTheDocument();
    expect(screen.getByText("Okta answered 500.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove details of/ })).not.toBeInTheDocument();
  });

  it("is only for staff admins", async () => {
    server.use(http.get(`${API}/v1/me`, () => HttpResponse.json({ ...staffMe, permissions: ["fuser", "fuser_details"] })));
    renderAt("/flagged-accounts");
    await screen.findByRole("link", { name: "People" });
    expect(screen.queryByRole("link", { name: "Flagged accounts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Flagged accounts" })).not.toBeInTheDocument();
  });
});
