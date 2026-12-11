// Smoke test: fast checks that the major features of a deployment work. Run right after a deploy.
// Usage: node scripts/smoke.mjs [base-url]
import * as XLSX from "xlsx";
const BASE = (process.argv[2] || "https://glowleaf-eta.vercel.app").replace(/\/$/, "");
const t0 = Date.now();
let failed = 0;
const check = async (name, fn) => {
  const s = Date.now();
  try { await fn(); console.log(`  PASS  ${name} (${Date.now() - s} ms)`); }
  catch (e) { failed++; console.log(`  FAIL  ${name}: ${e.message}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

console.log(`Smoke test: ${BASE}`);
await check("Submitted link (/) is the app, with an upload box", async () => { const r = await fetch(BASE + "/"); expect(r.status === 200 && (await r.text()).includes('type="file"'), `status ${r.status}`); });
await check("Landing page loads", async () => { const r = await fetch(BASE + "/welcome"); expect(r.status === 200 && (await r.text()).includes("LUMÉRA"), `status ${r.status}`); });
await check("Console loads", async () => { const r = await fetch(BASE + "/app"); expect(r.status === 200, `status ${r.status}`); });
await check("API healthy, database connected", async () => { const j = await (await fetch(BASE + "/api/health")).json(); expect(j.ok && j.storage === "postgres", JSON.stringify(j)); });
await check("Template download is a real workbook", async () => {
  const r = await fetch(BASE + "/api/template"); const wb = XLSX.read(Buffer.from(await r.arrayBuffer()));
  expect(wb.SheetNames.includes("Creators") && wb.SheetNames.includes("Invitations"), wb.SheetNames.join());
});
await check("Upload → reply → summary", async () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["creator_id","name","email","niche","standard_fee","max_fee"],["C001","Smoke","smoke@example.com","Skincare",10000,14000]]), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"],["INV-001","C001","QA Smoke","1 Reel","2027-01-15","manager@example.com"]]), "Invitations");
  const fd = new FormData(); fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "qa-smoke.xlsx");
  const up = await (await fetch(BASE + "/api/campaigns", { method: "POST", body: fd })).json();
  expect(up.ok, up.error);
  const r = await (await fetch(`${BASE}/api/campaigns/${up.campaign_id}/replies`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invite_id: "INV-001", body: "Yes!" }) })).json();
  expect(r.summary?.text === "INV-001 | CONFIRMED | 10000", JSON.stringify(r.summary));
});
await check("Bad input gives a clear error", async () => { const r = await fetch(BASE + "/api/campaigns", { method: "POST" }); const j = await r.json(); expect(r.status === 400 && j.ok === false && j.error, `${r.status}`); });
console.log(`${failed ? "SMOKE FAILED" : "Smoke passed"} in ${Date.now() - t0} ms`);
process.exitCode = failed ? 1 : 0;
