import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { signShareToken } from "@purplestar/auth";
import { createHandler, type Env } from "../src/index.js";
import type { ProposalData } from "../src/client.js";

const SECRET = "test-share-secret-0123456789abcdef";
const CSS = readFileSync(new URL("../src/page.css", import.meta.url), "utf8");
const DATA: ProposalData = {
  quote: { id: "Q-1042", name: "Northwind refresh quote", opportunityId: "006-8KX2", account: "Northwind <Logistics>", opportunityName: "VMware refresh", capacityTb: 350, termMonths: 36, workload: "vmware", workloadLabel: "VMware", product: { title: "PurpleBlock", tag: "//Stor65", rackUnits: 3 }, status: "draft" },
  customer: { lines: [{ id: "g-1", kind: "group", sku: "TA-C70R4-CTO" }, { id: "l-1.1", kind: "sub", sku: "CHASS-G2-TA-3RU", qty: 1, unitPrice: 8312.68, lineTotal: 8312.68 }], total: 135831.33, facts: [{ label: "Capacity", value: "350 TB" }, { label: "Term", value: "36 months" }] },
  tco: { competitor: "Generic legacy array", chart: "data:image/svg+xml;base64,PHN2Zy8+", figures: [{ label: "Estimated saving", value: "$394,191" }], rows: [{ id: "r0", cells: { item: "Acquisition and subscription", ours: "$226,386", theirs: "$254,800" } }, { id: "total", cells: { item: "Total, 5 years", ours: "$235,255", theirs: "$629,446" } }] },
};

function setup(data: ProposalData | null = DATA, fail = false) {
  const asked: string[] = [];
  const h = createHandler({ css: CSS, now: () => new Date("2026-11-29T00:00:00Z"), source: () => ({ async get(id) { asked.push(id); if (fail) throw new Error("down"); return data; } }) });
  const env = { PROPOSAL_SHARE_SECRET: SECRET } as Env;
  return { asked, get: (path: string, method = "GET") => h(new Request(`https://proposal-portal.test${path}`, { method }), env) };
}

describe("proposal portal", () => {
  it("renders the proposal for a valid link, customer prices only, with no-referrer and no-store", async () => {
    const t = setup();
    const r = await t.get(`/proposals/Q-1042?t=${await signShareToken(SECRET, "proposal", "Q-1042")}`);
    expect(r.status).toBe(200);
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await r.text();
    for (const s of ["Prepared for Northwind &lt;Logistics&gt;", "Proposal Q-1042", "Sized for your workload", "Your investment", "$135,831.33", "$394,191", "data-ps-theme=\"proposal\"", "@media print"]) expect(html, s).toContain(s);
    expect(html).not.toContain("<Logistics>");
    for (const w of ["margin:", "discount", "partner", "123,480"]) expect(html.toLowerCase().replace(/margin(-[a-z]+)?:/g, ""), w).not.toContain(w === "margin:" ? "margin" : w);
  });

  it("answers 404 for a missing, expired, tampered or other quote's token, without reading anything", async () => {
    const t = setup();
    const good = await signShareToken(SECRET, "proposal", "Q-1042");
    const [exp, sig] = good.split(".");
    for (const path of ["/proposals/Q-1042", "/proposals/Q-1042?t=", `/proposals/Q-1042?t=${await signShareToken(SECRET, "proposal", "Q-1043")}`, `/proposals/Q-1042?t=${Number(exp) + 60}.${sig}`,
      `/proposals/Q-1042?t=${await signShareToken(SECRET, "proposal", "Q-1042", 1_700_000_000)}`, `/proposals/Q-1042?t=${await signShareToken(SECRET + "x", "proposal", "Q-1042")}`, `/proposals/Q-1043?t=${good}`]) {
      const r = await t.get(path);
      expect(r.status, path).toBe(404);
      expect(await r.text()).toContain("This link isn't valid.");
    }
    expect(t.asked).toEqual([]);
  });

  it("has no other routes and only GET", async () => {
    const t = setup();
    const good = await signShareToken(SECRET, "proposal", "Q-1042");
    for (const p of ["/", "/proposals", "/proposals/../etc", "/bff/quotes", `/proposals/Q-1042/data?t=${good}`]) expect((await t.get(p)).status, p).toBe(404);
    expect((await t.get(`/proposals/Q-1042?t=${good}`, "POST")).status).toBe(405);
    expect(await (await t.get("/health")).json()).toEqual({ ok: true });
  });

  it("an unknown quote is a 404 and an upstream failure a 503", async () => {
    const t = setup(null);
    expect((await t.get(`/proposals/Q-1042?t=${await signShareToken(SECRET, "proposal", "Q-1042")}`)).status).toBe(404);
    const f = setup(DATA, true);
    expect((await f.get(`/proposals/Q-1042?t=${await signShareToken(SECRET, "proposal", "Q-1042")}`)).status).toBe(503);
  });
});
