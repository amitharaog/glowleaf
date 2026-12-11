// Integration tests: real route handlers + service + engine + store wired together.
// Runs against Postgres when DATABASE_URL is set (npm run test:integration), else the in-memory store.

import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { POST as upload, GET as listCampaigns } from "@/app/api/campaigns/route";
import { GET as getCampaign } from "@/app/api/campaigns/[id]/route";
import { POST as postReply } from "@/app/api/campaigns/[id]/replies/route";
import { POST as advance } from "@/app/api/campaigns/[id]/advance/route";
import { GET as summary } from "@/app/api/campaigns/[id]/summary/route";
import { GET as exportCsv } from "@/app/api/campaigns/[id]/export/route";
import { POST as decide } from "@/app/api/campaigns/[id]/escalations/[inviteId]/route";
import { POST as globalReply } from "@/app/api/replies/route";
import { GET as health } from "@/app/api/health/route";
import { getCampaign as readStored, storageMode } from "@/lib/store";

const B = "http://test.local";
const params = <T extends object>(p: T) => ({ params: Promise.resolve(p) });
const json = (path: string, body: unknown) =>
  new Request(B + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function rosterFile(rows: number) {
  const wb = XLSX.utils.book_new();
  const c: unknown[][] = [["creator_id", "name", "email", "niche", "standard_fee", "max_fee"]];
  const i: unknown[][] = [["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]];
  for (let n = 1; n <= rows; n++) {
    c.push([`C${n}`, `Creator ${n}`, `c${n}@example.com`, "Skincare", 10000, 14000]);
    i.push([`INV-${String(n).padStart(3, "0")}`, `C${n}`, "QA Integration", "1 Reel", "2027-01-15", "manager@example.com"]);
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(c), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(i), "Invitations");
  const fd = new FormData();
  fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "qa-integration.xlsx");
  return new Request(B + "/api/campaigns", { method: "POST", body: fd });
}

describe(`integration (${storageMode()} store)`, () => {
  it("health reports the storage in use", async () => {
    const r = await (await health()).json();
    expect(r.ok).toBe(true);
    expect(r.storage).toBe(storageMode());
  });

  it("upload → store → reply → advance → summary → export, through the real handlers", async () => {
    const up = await upload(rosterFile(3));
    expect(up.status).toBe(201);
    const u = await up.json();
    const id = u.campaign_id as string;

    // persisted
    const stored = await readStored(id);
    expect(stored?.invites).toHaveLength(3);

    let r = await (await postReply(json(`/x`, { invite_id: "INV-001", body: "Could you do 12000?" }), params({ id }))).json();
    expect(r.status).toBe("CONFIRMED");
    r = await (await globalReply(json(`/api/replies`, { campaign_id: id, invite_id: "INV-002", body: "Yes, but I want exclusivity" }))).json();
    expect(r.status).toBe("ESCALATED");

    // state survives a fresh read from the store
    const g = await (await getCampaign(new Request(B), params({ id }))).json();
    expect(g.invitations.map((x: { status: string }) => x.status)).toEqual(["CONFIRMED", "ESCALATED", "INVITED"]);

    const a = await (await advance(json(`/x`, {}), params({ id }))).json();
    expect(a.status).toBe("COMPLETE");

    const s = await summary(new Request(B), params({ id }));
    expect(await s.text()).toBe("INV-001 | CONFIRMED | 12000\nINV-002 | ESCALATED | -\nINV-003 | NO_RESPONSE | -\n");

    const d = await (await decide(json(`/x`, { decision: "approve", fee: 13000 }), params({ id, inviteId: "INV-002" }))).json();
    expect(d.manager_decision.decision).toBe("approved");

    const csv = await (await exportCsv(new Request(B), params({ id }))).text();
    expect(csv.split("\n")[2]).toContain("INV-002");
    expect(csv).toContain("approved,13000");

    const list = await (await listCampaigns()).json();
    // automated "qa-*" test uploads are kept out of the Recent campaigns list
    expect(list.campaigns.some((c: { campaign_id: string }) => c.campaign_id === id)).toBe(false);
  });

  it("replies arriving at the same moment to different invites are all kept (no lost updates)", async () => {
    const n = 6;
    const u = await (await upload(rosterFile(n))).json();
    const id = u.campaign_id;
    const bodies = ["yes", "no thanks", "Could you do 12000?", "yes!", "not interested", "count me in"];
    await Promise.all(
      bodies.map((body, k) => postReply(json("/x", { invite_id: `INV-${String(k + 1).padStart(3, "0")}`, body }), params({ id }))),
    );
    const g = await (await getCampaign(new Request(B), params({ id }))).json();
    expect(g.invitations.map((x: { status: string }) => x.status)).toEqual(["CONFIRMED", "DECLINED", "CONFIRMED", "CONFIRMED", "DECLINED", "CONFIRMED"]);
    expect(g.status).toBe("COMPLETE");
    expect(g.emails.filter((e: { kind: string }) => e.kind === "summary")).toHaveLength(1);
  });

  it("CSV export neutralises spreadsheet formulas in names (CSV injection)", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id", "name", "email", "niche", "standard_fee", "max_fee"], ["C1", '=HYPERLINK("http://evil.example")', "c1@example.com", "x", 1000, 2000]]), "Creators");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"], ["INV-001", "C1", "@cmd", "1 Reel", "2027-01-15", "manager@example.com"]]), "Invitations");
    const fd = new FormData();
    fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "qa-csv.xlsx");
    const u = await (await upload(new Request(B + "/api/campaigns", { method: "POST", body: fd }))).json();
    const csv = await (await exportCsv(new Request(B), params({ id: u.campaign_id }))).text();
    const row = csv.split("\n")[1];
    expect(row).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(row).toContain("'@cmd");
  });

  it("unknown campaign id with SQL-looking characters is a clean 404", async () => {
    const r = await getCampaign(new Request(B), params({ id: "x' OR '1'='1" }));
    expect(r.status).toBe(404);
  });
});
