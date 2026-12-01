// Performance test: response times under concurrent load and with a large roster.
// Usage: node scripts/perf.mjs [base-url]
import * as XLSX from "xlsx";
const BASE = (process.argv[2] || "https://glowleaf-eta.vercel.app").replace(/\/$/, "");
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const fmt = (a) => `p50 ${pct(a, 50)} ms · p95 ${pct(a, 95)} ms · max ${Math.max(...a)} ms`;
function roster(n, name) {
  const wb = XLSX.utils.book_new();
  const c = [["creator_id","name","email","niche","standard_fee","max_fee"]], i = [["invite_id","creator_id","campaign","deliverables","post_deadline","manager_email"]];
  for (let k = 1; k <= n; k++) { c.push([`C${k}`,`Creator ${k}`,`c${k}@example.com`,"Skincare",10000,14000]); i.push([`INV-${String(k).padStart(4,"0")}`,`C${k}`,"QA Perf","1 Reel","2027-01-15","manager@example.com"]); }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(c), "Creators"); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(i), "Invitations");
  const fd = new FormData(); fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), name); return fd;
}
const timed = async (fn) => { const s = performance.now(); const r = await fn(); return [Math.round(performance.now() - s), r]; };
const results = {}; let problems = 0;
console.log(`Performance test: ${BASE}`);

// warm up (cold start excluded)
await fetch(BASE + "/api/health"); await fetch(BASE + "/app");

// 1. Page and health latency, 40 requests at concurrency 10
for (const path of ["/", "/app", "/api/health"]) {
  const times = [];
  for (let b = 0; b < 4; b++) times.push(...(await Promise.all(Array.from({ length: 10 }, () => timed(() => fetch(BASE + path).then((r) => r.status))))).map(([t, s]) => { if (s !== 200) problems++; return t; }));
  results[path] = fmt(times); console.log(`  GET ${path.padEnd(12)} ×40 (10 concurrent): ${results[path]}`);
}

// 2. Typical campaign: 15 creators (brief: 12–15 per campaign), 10 uploads in parallel
const up = await Promise.all(Array.from({ length: 10 }, (_, k) => timed(() => fetch(BASE + "/api/campaigns", { method: "POST", body: roster(15, `qa-perf-15-${k}.xlsx`) }).then((r) => r.json()))));
up.forEach(([, j]) => { if (!j.ok) problems++; });
console.log(`  Upload 15-creator roster ×10 in parallel: ${fmt(up.map(([t]) => t))}`);

// 3. Reply burst: all 15 creators of one campaign reply at the same moment
const id = up[0][1].campaign_id;
const bodies = ["yes", "Could you do 12000?", "no thanks", "My rate is 20000", "hmm maybe", "Yes but I want exclusivity"];
const burst = await Promise.all(Array.from({ length: 15 }, (_, k) => timed(() => fetch(`${BASE}/api/campaigns/${id}/replies`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invite_id: `INV-${String(k + 1).padStart(4, "0")}`, body: bodies[k % bodies.length] }) }).then((r) => r.json()))));
const failedReplies = burst.filter(([, j]) => !j.ok).length;
console.log(`  15 simultaneous replies to one campaign: ${fmt(burst.map(([t]) => t))} · failed ${failedReplies}`);
const after = await (await fetch(`${BASE}/api/campaigns/${id}`)).json();
const replied = after.invitations.filter((i) => i.status !== "INVITED").length;
console.log(`  …all 15 replies kept after the burst: ${replied === 15 ? "yes" : `NO (${replied}/15)`}`);
if (replied !== 15 || failedReplies) problems++;

// 4. Large roster: 500 creators in one file
const [tBig, big] = await timed(() => fetch(BASE + "/api/campaigns", { method: "POST", body: roster(500, "qa-perf-500.xlsx") }).then((r) => r.json()));
console.log(`  Upload 500-creator roster: ${tBig} ms (${big.ok ? `${big.invitations.length} invites` : big.error})`);
if (!big.ok) problems++;
const [tSettle, settled] = await timed(() => fetch(`${BASE}/api/campaigns/${big.campaign_id}/advance`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then((r) => r.json()));
console.log(`  Settle 500-creator campaign (reminders + closures + summary): ${tSettle} ms (${settled.status}, ${settled.summary?.lines?.length} summary lines)`);
if (settled.status !== "COMPLETE") problems++;

console.log(problems ? `Performance run finished with ${problems} problem(s)` : "Performance run finished with no errors");
process.exitCode = problems ? 1 : 0;
