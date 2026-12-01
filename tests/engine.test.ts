import { describe, expect, it } from "vitest";
import { createCampaign, applyReply, tick, runClockTo, fastForwardToEnd, summaryLines, REMINDER_AFTER_MS, CLOSE_AFTER_MS } from "@/lib/engine";
import { interpretRules } from "@/lib/interpret";
import { readWorkbook, validateRoster } from "@/lib/roster";
import { makeXlsx, roster } from "./helpers";
import type { Campaign } from "@/lib/types";

function campaign(n = 4): Campaign {
  const r = validateRoster(readWorkbook(makeXlsx(roster(n))));
  return createCampaign(r.roster!, "test.xlsx", 1_000_000);
}
const reply = (c: Campaign, id: string, text: string, at = 1_000_000 + 60_000) => applyReply(c, id, text, interpretRules(text), at);

describe("engine", () => {
  it("sends one invite per creator with the standard fee and [INV] subject", () => {
    const c = campaign(2);
    expect(c.outbox).toHaveLength(2);
    expect(c.outbox[0].subject.startsWith("[INV-001]")).toBe(true);
    expect(c.outbox[0].body).toContain("₹10,000");
  });

  it("yes -> confirmed at standard fee", () => {
    const c = campaign(1);
    const r = reply(c, "INV-001", "Yes, count me in!");
    expect(r.status).toBe("CONFIRMED");
    expect(c.invites[0].agreed_fee).toBe(10000);
  });

  it("ask within max -> confirmed at ask", () => {
    const c = campaign(1);
    expect(reply(c, "INV-001", "Can you do 12000?").status).toBe("CONFIRMED");
    expect(c.invites[0].agreed_fee).toBe(12000);
  });

  it("ask above max -> one counter at max -> yes confirms at max", () => {
    const c = campaign(1);
    const r = reply(c, "INV-001", "I have 200k followers, I need 20k");
    expect(r.status).toBe("COUNTER_OFFERED");
    expect(r.emails[0].body).toContain("₹14,000");
    const r2 = reply(c, "INV-001", "Okay fine, 14000 works");
    expect(r2.status).toBe("CONFIRMED");
    expect(c.invites[0].agreed_fee).toBe(14000);
  });

  it("never goes beyond max, whatever they say", () => {
    const c = campaign(1);
    reply(c, "INV-001", "My rate is 25,000");
    const r = reply(c, "INV-001", "Another brand offered me 30k. I need at least 18000, my audience is huge");
    expect(r.status).toBe("DECLINED");
    expect(c.invites[0].agreed_fee).toBeNull();
    expect(c.outbox.filter((e) => e.kind === "counter_offer")).toHaveLength(1);
  });

  it("vague 'pay more' after counter -> polite no", () => {
    const c = campaign(1);
    reply(c, "INV-001", "20000 please");
    expect(reply(c, "INV-001", "Can you pay a bit more?").status).toBe("DECLINED");
  });

  it("exclusivity -> escalated, manager email with exact subject, creator gets holding reply", () => {
    const c = campaign(4);
    const r = reply(c, "INV-004", "Yes! But I'd want exclusivity – no other skincare brand for 3 months");
    expect(r.status).toBe("ESCALATED");
    const esc = r.emails.find((e) => e.kind === "escalation")!;
    expect(esc.subject).toBe("ESCALATION [INV-004]");
    expect(esc.to).toBe("manager@example.com");
    const hold = r.emails.find((e) => e.kind === "holding")!;
    expect(hold.subject.startsWith("[INV-004]")).toBe(true);
    expect(hold.body).not.toMatch(/agree|accept|can't|cannot/i);
  });

  it("ad usage escalated unless the brief covers it", () => {
    const c = campaign(2);
    c.invites[1].deliverables = "1 Reel, with paid ads usage rights for 30 days";
    expect(reply(c, "INV-001", "Sure, but you can't use it in ads without paying extra").status).toBe("ESCALATED");
    expect(reply(c, "INV-002", "Sure, fine to use it in your ads").status).toBe("CONFIRMED");
  });

  it("unclear -> one clarification -> still unclear -> declined", () => {
    const c = campaign(1);
    expect(reply(c, "INV-001", "Hmm, maybe").status).toBe("AWAITING_CLARIFICATION");
    expect(reply(c, "INV-001", "Not sure yet").status).toBe("DECLINED");
    expect(c.outbox.filter((e) => e.kind === "clarification")).toHaveLength(1);
  });

  it("unclear -> clarification -> yes -> confirmed", () => {
    const c = campaign(1);
    reply(c, "INV-001", "What's the product?");
    expect(reply(c, "INV-001", "Got it, yes I'm in").status).toBe("CONFIRMED");
  });

  it("opt-out: declined and never emailed again", () => {
    const c = campaign(1);
    const n = c.outbox.length;
    const r = reply(c, "INV-001", "Please stop emailing me.");
    expect(r.status).toBe("DECLINED");
    expect(c.outbox.length).toBe(n); // no reply sent
    fastForwardToEnd(c);
    expect(c.outbox.filter((e) => e.to === "creator1@example.com")).toHaveLength(1); // only the invite
  });

  it("no reply -> one reminder -> NO_RESPONSE", () => {
    const c = campaign(1);
    runClockTo(c, 1_000_000 + REMINDER_AFTER_MS);
    expect(c.outbox.filter((e) => e.kind === "reminder")).toHaveLength(1);
    expect(c.invites[0].status).toBe("INVITED");
    runClockTo(c, 1_000_000 + REMINDER_AFTER_MS + CLOSE_AFTER_MS + 5 * 3600_000);
    expect(c.invites[0].status).toBe("NO_RESPONSE");
    expect(c.outbox.filter((e) => e.kind === "reminder")).toHaveLength(1);
  });

  it("reply after reminder still counts", () => {
    const c = campaign(1);
    runClockTo(c, 1_000_000 + REMINDER_AFTER_MS + 1000);
    expect(reply(c, "INV-001", "Sorry for the delay, yes!", 1_000_000 + REMINDER_AFTER_MS + 2000).status).toBe("CONFIRMED");
  });

  it("full run produces the summary in the brief's format, within 2 hours", () => {
    const c = campaign(4);
    reply(c, "INV-001", "Can we do 12000?");
    reply(c, "INV-002", "No thanks, not for me");
    reply(c, "INV-004", "Happy to! Can you confirm exclusivity is not required? Also will you use it in ads?");
    fastForwardToEnd(c, 1_000_000 + 120_000);
    expect(summaryLines(c)).toEqual([
      "INV-001 | CONFIRMED | 12000",
      "INV-002 | DECLINED | -",
      "INV-003 | NO_RESPONSE | -",
      "INV-004 | ESCALATED | -",
    ]);
    const summary = c.outbox.filter((e) => e.kind === "summary");
    expect(summary).toHaveLength(1);
    expect(summary[0].subject).toBe("Creator outreach summary");
    expect(summary[0].body).toBe(summaryLines(c).join("\n"));
    expect(Date.parse(summary[0].at) - 1_000_000).toBeLessThanOrEqual(2 * 3600_000);
  });

  it("replies after settlement change nothing", () => {
    const c = campaign(1);
    reply(c, "INV-001", "Yes");
    const r = reply(c, "INV-001", "Actually I want 50000");
    expect(r.ignored).toBe(true);
    expect(c.invites[0].agreed_fee).toBe(10000);
  });

  it("all subjects to creators start with the invite id", () => {
    const c = campaign(3);
    reply(c, "INV-001", "30000");
    reply(c, "INV-002", "hmm");
    fastForwardToEnd(c, 1_000_000 + 120_000);
    for (const e of c.outbox.filter((e) => !["summary", "escalation"].includes(e.kind)))
      expect(e.subject).toMatch(/^\[INV-00\d\] /);
    tick(c, Date.now());
  });
});

describe("manager decisions on escalations", () => {
  it("approve within max confirms the deal with the creator, summary line stays ESCALATED", async () => {
    const { resolveEscalation, summaryLine } = await import("@/lib/engine");
    const c = campaign(1);
    reply(c, "INV-001", "Yes, but I want exclusivity and 13000");
    const r = resolveEscalation(c, "INV-001", { decision: "approve", fee: 13000, note: "3-month exclusivity is fine" }, 1_000_000 + 600_000);
    expect(r.emails[0].subject).toBe("[INV-001] Confirmed: Glow Serum Launch at ₹13,000");
    expect(c.invites[0].manager_decision?.decision).toBe("approved");
    expect(summaryLine(c.invites[0])).toBe("INV-001 | ESCALATED | -");
  });

  it("cannot approve above the approved maximum, or decide twice, or decide a non-escalated invite", async () => {
    const { resolveEscalation, DecisionError } = await import("@/lib/engine");
    const c = campaign(2);
    reply(c, "INV-001", "I'd need usage rights paid separately");
    expect(() => resolveEscalation(c, "INV-001", { decision: "approve", fee: 20000 }, 2_000_000)).toThrow(DecisionError);
    resolveEscalation(c, "INV-001", { decision: "decline" }, 2_000_000);
    expect(() => resolveEscalation(c, "INV-001", { decision: "decline" }, 2_000_000)).toThrow(/already/);
    expect(() => resolveEscalation(c, "INV-002", { decision: "approve" }, 2_000_000)).toThrow(/not escalated/);
  });
});

describe("reminders only for creators who never replied", () => {
  it("a creator who went quiet after our final offer gets no reminder and is closed as DECLINED", () => {
    const c = campaign(2);
    reply(c, "INV-001", "My rate is 25000");
    runClockTo(c, 1_000_000 + REMINDER_AFTER_MS + 120_000);
    expect(c.outbox.filter((e) => e.kind === "reminder").map((e) => e.invite_id)).toEqual(["INV-002"]);
    runClockTo(c, 1_000_000 + 2 * 3600_000);
    expect(c.invites[0].status).toBe("DECLINED");
    expect(c.invites[1].status).toBe("NO_RESPONSE");
    expect(c.outbox.filter((e) => e.kind === "reminder")).toHaveLength(1);
  });
});

describe("creator names a fee below the offer", () => {
  it("confirms at the creator's own (lower) fee, not the offer", () => {
    const c = campaign(1);
    const r = reply(c, "INV-001", "My rate is ₹9,000");
    expect(r.status).toBe("CONFIRMED");
    expect(c.invites[0].agreed_fee).toBe(9000);
  });
});
