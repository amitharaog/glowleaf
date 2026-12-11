// End-to-end tests: a real browser replays the main user journeys.
// Usage: node scripts/e2e.mjs [base-url]   (needs Playwright + Chromium installed)

import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const BASE = (process.argv[2] || "https://glowleaf-eta.vercel.app").replace(/\/$/, "");
const dir = mkdtempSync(join(tmpdir(), "lumera-e2e-"));
let failed = 0;
const pageErrors = [];

function file(name, sheets) {
  const wb = XLSX.utils.book_new();
  for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n);
  const p = join(dir, name);
  writeFileSync(p, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  return p;
}
const CH = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
const IH = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];
const valid = file("qa-e2e.xlsx", {
  Creators: [CH, ["C001", "Riya Kapoor", "riya@example.com", "Skincare", 10000, 14000], ["C002", "Arjun Mehta", "arjun@example.com", "Grooming", 8000, 11000], ["C003", "Meera Iyer", "meera@example.com", "Wellness", 9000, 12000]],
  Invitations: [IH, ["INV-001", "C001", "QA E2E Launch", "1 Reel", "2027-01-15", "manager@example.com"], ["INV-002", "C002", "QA E2E Launch", "1 Reel", "2027-01-15", "manager@example.com"], ["INV-003", "C003", "QA E2E Launch", "1 Reel", "2027-01-15", "manager@example.com"]],
});
const broken = file("qa-e2e-broken.xlsx", { Creators: [CH, ["C001", "No Email", "", "x", 1000, 2000]], Invitations: [IH, ["INV-001", "C999", "X", "1 Reel", "2027-01-15", ""]] });

async function step(name, fn) {
  const s = Date.now();
  try {
    await fn();
    console.log(`  PASS  ${name} (${Date.now() - s} ms)`);
  } catch (e) {
    failed++;
    console.log(`  FAIL  ${name}: ${e.message.split("\n")[0]}`);
  }
}
const must = (c, m) => { if (!c) throw new Error(m); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on("pageerror", (e) => pageErrors.push(`${page.url()}: ${e.message}`));
page.on("console", (m) => m.type() === "error" && !/favicon|Failed to load resource/.test(m.text()) && pageErrors.push(`${page.url()}: ${m.text()}`));
console.log(`End-to-end: ${BASE}`);

await step("Landing page: logo, headline and moving creator cards", async () => {
  await page.goto(BASE + "/welcome");
  await page.waitForSelector("text=LUMÉRA");
  await page.waitForSelector("h1:has-text('Lock creator deals')");
  const before = await page.locator("a.rcard").first().evaluate((n) => n.style.transform);
  await page.waitForTimeout(800);
  const after = await page.locator("a.rcard").first().evaluate((n) => n.style.transform);
  must(before !== after, "ribbon is not animating");
});

await step("Clicking a creator card opens that creator's chat in the console", async () => {
  await page.mouse.move(720, 640);
  await page.waitForTimeout(500);
  const label = await page.evaluate(() => document.elementFromPoint(720, 640)?.closest("a.rcard")?.getAttribute("aria-label") ?? "");
  await page.mouse.click(720, 640);
  await page.waitForSelector(".drawer", { timeout: 20000 });
  const name = await page.locator(".drawer-name").innerText();
  must(label.startsWith(name), `clicked "${label}" but chat shows "${name}"`);
  must(/\/app\?c=cmp_showcase/.test(page.url()), page.url());
});

await step("The submitted link (/) opens straight on the upload screen", async () => {
  await page.goto(BASE + "/");
  await page.waitForSelector("text=Drop the roster here");
  must((await page.locator("input[type=file]").count()) === 1, "no file input at /");
});

await step("'Open console' button navigates to the console", async () => {
  await page.goto(BASE + "/welcome");
  await page.click("text=Open console");
  await page.waitForURL(/\/app/);
  await page.waitForSelector("text=Drop the roster here");
});

await step("Uploading a bad roster shows the problems and starts nothing", async () => {
  await page.setInputFiles("input[type=file]", broken);
  await page.click("text=Start outreach");
  await page.waitForSelector(".alert.bad");
  const text = await page.locator("main").innerText();
  must(/no email address/i.test(text) && /not on the Creators sheet/i.test(text) && /no manager email/i.test(text), "missing problem rows");
  must(/No email was sent to any creator/.test(text), "missing 'nothing sent' message");
});

await step("Uploading a valid roster starts outreach and lists every invitation", async () => {
  await page.click('button[aria-label="Remove file"]').catch(() => {});
  await page.setInputFiles("input[type=file]", valid);
  await page.click("text=Start outreach");
  await page.waitForSelector("text=Outreach progress");
  must((await page.locator("table.grid tbody tr").count()) === 3, "expected 3 rows");
});

await step("Replying as a creator in the chat updates the status", async () => {
  await page.click("tr:has-text('INV-001')");
  await page.waitForSelector(".drawer");
  await page.click(".chip:has-text('Could you do 12000?')");
  await page.click("text=Send reply");
  await page.waitForSelector(".drawer .badge:has-text('Confirmed')", { timeout: 15000 });
  await page.keyboard.press("Escape");
});

await step("Exclusivity request appears as 'needs your decision' and can be approved", async () => {
  await page.click("tr:has-text('INV-003')");
  await page.fill(".drawer textarea", "Yes, but I'd want exclusivity for 3 months.");
  await page.click("text=Send reply");
  await page.waitForSelector(".decide", { timeout: 15000 });
  await page.fill('input[aria-label="Fee to approve"]', "11000");
  await page.click("button:has-text('Approve at')");
  await page.waitForSelector(".decided.approved", { timeout: 15000 });
  await page.keyboard.press("Escape");
});

await step("Status filter and search narrow the table", async () => {
  await page.click(".seg button:has-text('Confirmed')");
  must((await page.locator("table.grid tbody tr").count()) === 1, "filter should leave 1 row");
  await page.click(".seg button:has-text('All')");
  await page.fill('input[aria-label="Search invitations"]', "arjun");
  must((await page.locator("table.grid tbody tr").count()) === 1, "search should leave 1 row");
  await page.fill('input[aria-label="Search invitations"]', "");
});

await step("'Settle now' completes the campaign and shows the summary email", async () => {
  await page.click("button:has-text('Settle now')");
  await page.waitForSelector(".mail-head", { timeout: 20000 });
  const lines = await page.locator(".sum-line .mono").allInnerTexts();
  must(JSON.stringify(lines) === JSON.stringify(["INV-001 | CONFIRMED | 12000", "INV-002 | NO_RESPONSE | -", "INV-003 | ESCALATED | -"]), JSON.stringify(lines));
});

await step("Outbox shows the escalation and summary emails to the manager", async () => {
  await page.click(".seg button:has-text('Manager')");
  const subjects = await page.locator(".log-subj").allInnerTexts();
  must(subjects.includes("ESCALATION [INV-003]") && subjects.includes("Creator outreach summary"), subjects.join(" | "));
});

await step("Export CSV downloads one row per invitation", async () => {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("text=Export CSV")]);
  const csv = readFileSync(await dl.path(), "utf8").trim().split("\n");
  must(csv.length === 4 && csv[0].startsWith("invite_id,"), `${csv.length} lines`);
});

await step("Reloading the page keeps the campaign (saved in the database)", async () => {
  await page.reload();
  await page.waitForSelector("text=Outreach progress");
  must((await page.locator(".sum-line").count()) === 3, "summary lost after reload");
});

await step("Phone layout: landing and console fit the screen with no sideways scroll", async () => {
  const m = await browser.newContext({ ...devices["iPhone 13"] });
  const p = await m.newPage();
  for (const path of ["/", "/welcome", "/app"]) {
    await p.goto(BASE + path);
    await p.waitForTimeout(800);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    must(overflow <= 1, `${path} overflows by ${overflow}px`);
  }
  await m.close();
});

await step("No JavaScript errors on any page during the run", async () => {
  must(pageErrors.length === 0, pageErrors.slice(0, 3).join(" || "));
});

await browser.close();
console.log(failed ? `${failed} end-to-end step(s) FAILED` : "All end-to-end journeys passed");
process.exitCode = failed ? 1 : 0;
