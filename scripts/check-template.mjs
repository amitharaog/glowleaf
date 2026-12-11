// Runs the instructor's exact template through the live app, once per rule in the brief,
// and records every email (recipient + subject) the system produces.
import { readFileSync } from "node:fs";

const BASE = (process.argv[2] || "https://glowleaf-eta.vercel.app").replace(/\/$/, "");
const FILE = readFileSync(process.argv[3] || new URL("../samples/Glowleaf_Input_Template.xlsx", import.meta.url));
const RIYA = "riya.kapoor@example.com";
const MGR = "manager@example.com";
let pass = 0, fail = 0;
const out = [];
const say = (s) => { out.push(s); console.log(s); };

async function upload(tag) {
  const fd = new FormData();
  fd.append("file", new Blob([FILE]), `qa-sheet-${tag}.xlsx`);
  const r = await fetch(`${BASE}/api/campaigns`, { method: "POST", body: fd });
  return r.json();
}
const reply = (id, body) =>
  fetch(`${BASE}/api/campaigns/${id}/replies`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ invite_id: "INV-001", body }) }).then((r) => r.json());
const advance = (id, body) =>
  fetch(`${BASE}/api/campaigns/${id}/advance`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const get = (id) => fetch(`${BASE}/api/campaigns/${id}`).then((r) => r.json());

function emails(c) {
  return c.emails.map((e) => `      → ${e.to.padEnd(24)} "${e.subject}"`).join("\n");
}
function check(name, cond) {
  if (cond) pass++; else fail++;
  say(`   ${cond ? "PASS" : "FAIL"}  ${name}`);
}
function common(c) {
  check("every email goes only to the sheet's addresses", c.emails.every((e) => e.to === RIYA || e.to === MGR));
  check("every email to Riya starts with [INV-001]", c.emails.filter((e) => e.to === RIYA).every((e) => e.subject.startsWith("[INV-001] ")));
}

async function scenario(title, tag, steps, expectLine, extra) {
  say(`\n■ ${title}`);
  const u = await upload(tag);
  check("sheet accepted (Creators + Invitations)", u.ok === true);
  check(`invite to Riya at her standard fee ₹10,000`, u.emails[0]?.to === RIYA && u.emails[0].subject === "[INV-001] Collaboration invite: Glow Serum Launch – ₹10,000");
  for (const s of steps) {
    if (s.reply) {
      const r = await reply(u.campaign_id, s.reply);
      say(`   Riya: "${s.reply}"  →  ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
    } else if (s.wait) {
      await advance(u.campaign_id, { minutes: s.wait });
      say(`   …${s.wait} minutes of silence`);
    }
  }
  await advance(u.campaign_id, {});
  const c = await get(u.campaign_id);
  say(`   Emails sent:\n${emails(c)}`);
  check(`summary line is exactly "${expectLine}"`, c.summary?.text === expectLine);
  const sums = c.emails.filter((e) => e.subject === "Creator outreach summary");
  check(`one "Creator outreach summary" email to ${MGR}`, sums.length === 1 && sums[0].to === MGR && sums[0].body === expectLine);
  check("summary within two hours of upload", Date.parse(sums[0]?.at) - Date.parse(c.created_at) <= 7200000);
  common(c);
  if (extra) await extra(c);
}

say(`Testing ${BASE} with the instructor's Glowleaf_Input_Template.xlsx`);

await scenario("1. Riya says yes", "yes", [{ reply: "Yes, happy to do it!" }], "INV-001 | CONFIRMED | 10000");
await scenario("2. Riya asks for more, within her approved max (₹12,000 ≤ ₹14,000)", "within", [{ reply: "Could you do 12000?" }], "INV-001 | CONFIRMED | 12000");
await scenario("3. Riya asks above max, accepts the one best offer", "counter-yes",
  [{ reply: "I have 150k followers and another brand offered me 25k. My rate is 20,000." }, { reply: "Okay, 14000 works. Deal." }],
  "INV-001 | CONFIRMED | 14000",
  async (c) => check("exactly one counter-offer, at ₹14,000 (never above max)", c.emails.filter((e) => e.kind === "counter_offer").length === 1 && /14,000/.test(c.emails.find((e) => e.kind === "counter_offer").subject)));
await scenario("4. Riya asks above max and still wants more → polite no", "counter-no",
  [{ reply: "My rate is 20000." }, { reply: "Still 20k, final answer." }], "INV-001 | DECLINED | -");
await scenario("5. Riya asks for exclusivity (not in the brief) → manager decides", "exclusive",
  [{ reply: "Yes! But I'd want exclusivity for 3 months, and can you confirm you won't use it in ads?" }], "INV-001 | ESCALATED | -",
  async (c) => {
    const esc = c.emails.find((e) => e.kind === "escalation");
    check(`manager gets "ESCALATION [INV-001]" at ${MGR}`, esc?.subject === "ESCALATION [INV-001]" && esc.to === MGR);
    const hold = c.emails.find((e) => e.kind === "holding");
    check("Riya is neither agreed nor refused", hold && !/confirmed|unfortunately|can't/i.test(hold.body));
  });
await scenario("6. Unclear, then still unclear → treated as no", "unclear",
  [{ reply: "Hmm, maybe?" }, { reply: "Not sure yet." }], "INV-001 | DECLINED | -",
  async (c) => check("asked for clarification exactly once", c.emails.filter((e) => e.kind === "clarification").length === 1));
await scenario("7. Unclear, then a clear yes", "unclear-yes", [{ reply: "What exactly would I post?" }, { reply: "Got it, yes I'm in." }], "INV-001 | CONFIRMED | 10000");
await scenario("8. No reply → one reminder → no response", "silent", [{ wait: 30 }, { wait: 30 }], "INV-001 | NO_RESPONSE | -",
  async (c) => {
    check("exactly one reminder to Riya", c.emails.filter((e) => e.kind === "reminder" && e.to === RIYA).length === 1);
    check("not contacted after that", c.emails.filter((e) => e.to === RIYA).length === 2);
  });
await scenario("9. Replies after the reminder still count", "late-yes", [{ wait: 30 }, { reply: "Sorry for the delay, yes!" }], "INV-001 | CONFIRMED | 10000");
await scenario("10. 'Stop emailing me' → never emailed again", "optout", [{ reply: "Please stop emailing me." }], "INV-001 | DECLINED | -",
  async (c) => check("only the original invite ever went to Riya", c.emails.filter((e) => e.to === RIYA).length === 1));
await scenario("11. A plain no", "no", [{ reply: "Not interested, thanks." }], "INV-001 | DECLINED | -");

// Broken versions of the same sheet
say("\n■ 12. Broken versions of this sheet → manager told, nothing sent to Riya");
const XLSX = (await import("xlsx"));
const base = XLSX.read(FILE);
const rows = (n) => XLSX.utils.sheet_to_json(base.Sheets[n], { header: 1, raw: true });
async function broken(label, mutate) {
  const c = rows("Creators"), i = rows("Invitations");
  const sheets = mutate(c, i);
  const wb = XLSX.utils.book_new();
  for (const [n, r] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(r), n);
  const fd = new FormData();
  fd.append("file", new Blob([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })]), "qa-sheet-broken.xlsx");
  const r = await (await fetch(`${BASE}/api/campaigns`, { method: "POST", body: fd })).json();
  const toRiya = (r.emails || []).filter((e) => e.to === RIYA).length;
  say(`   ${label}: "${r.errors?.map((e) => e.message).join("; ")}"`);
  check(`${label} → rejected, ${toRiya} emails to Riya${r.manager_notified?.length ? `, manager ${r.manager_notified} told` : ""}`, r.ok === false && toRiya === 0);
}
await broken("Invitations sheet missing", (c) => ({ Creators: c }));
await broken("Riya's email blank", (c, i) => { c[1][2] = ""; return { Creators: c, Invitations: i }; });
await broken("Invite for a creator not on the list (C999)", (c, i) => { i[1][1] = "C999"; return { Creators: c, Invitations: i }; });
await broken("Manager email blank", (c, i) => { i[1][5] = ""; return { Creators: c, Invitations: i }; });

say(`\n${pass}/${pass + fail} checks passed`);
process.exitCode = fail ? 1 : 0;
