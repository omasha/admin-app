// Only exactly our API's file addresses are fetched with the login (pages/bmpforms/FormView.tsx).
import { describe, expect, it } from "vitest";
import { ourFileUrl } from "../src/pages/bmpforms/FormView";

const API = "https://api.example.org";

describe("ourFileUrl", () => {
  it("accepts our API's file addresses", () => {
    expect(ourFileUrl(`${API}/v1/bmpforms/files/12`, API)).toBe(`${API}/v1/bmpforms/files/12`);
  });

  it.each([
    "https://bad.example/v1/bmpforms/files/12",             // someone else's server
    `${API}.bad.example/v1/bmpforms/files/12`,              // looks like ours, isn't
    `https://bad.example/?x=${API}/v1/bmpforms/files/12`,   // ours only in the query
    `${API}/v1/bmpforms/files/12/../../admin/users`,        // another of our routes
    `${API}/v1/bmpforms/files/12?next=https://bad.example`, // extras
    "/v1/bmpforms/files/12",                                 // no origin
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    null,
  ])("refuses %s", (raw) => {
    expect(ourFileUrl(raw, API)).toBeNull();
  });
});
