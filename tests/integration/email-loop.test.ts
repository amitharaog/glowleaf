// The real-email loop with a fake Gmail: invites go out from the connected account to the test inbox,
// a reply in the thread is read back, negotiated, and answered by email.

import { beforeAll, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; body: string; threadId: string }[] = [];
let inbox: { id: string; threadId: string; from: string; subject: string; text: string; date: number }[] = [];
let n = 0;

vi.mock("@/lib/gmail", async (orig) => {
  const real = await orig<typeof import("@/lib/gmail")>();
  return {
    ...real,
    oauthConfigured: () => true,
    sendMail: async (to: string, subject: string, body: string) => {
      const threadId = `t${++n}`;
      sent.push({ to, subject, body, threadId });
      return { id: `m${n}`, threadId, from: "sender@school.example" };
    },
    listInboundIds: async () => inbox.map((m) => ({ id: m.id, threadId: m.threadId })),
    getInbound: async (id: string) => inbox.find((m) => m.id === id)!,
  };
});

import { saveMailAccount } from "@/lib/mailstore";
import { mailStatus } from "@/lib/mailer";
import { uploadRoster, getCampaignView } from "./helpers-email";
import { pollInbox } from "@/lib/inbox";
import { replyText } from "@/lib/gmail";

const SQUAD = "squad-inbox@school.example";

// Never run against a real database: it would overwrite the live Gmail connection with a fake one.
const onRealDb = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL);

beforeAll(async () => {
  if (onRealDb) return;
  process.env.EMAIL_REDIRECT_TO = SQUAD;
  process.env.MAIL_ALLOWED_SENDER = "sender@school.example";
  await saveMailAccount("sender@school.example", "fake-refresh-token");
});

describe.skipIf(onRealDb)("email loop (Gmail mocked)", () => {
  it("reports Gmail mode, sending to the test inbox", async () => {
    const s = await mailStatus();
    expect(s.mode).toBe("gmail");
    expect(s.connected_as).toBe("sender@school.example");
    expect(s.sends_to).toBe(SQUAD);
  });

  it("invite is sent to squad_1 with the [INV-001] subject and the original recipient noted", async () => {
    const u = await uploadRoster("Glowleaf_Input_Template.xlsx");
    expect(u.ok).toBe(true);
    const invite = sent.find((m) => m.subject.startsWith("[INV-001] Collaboration invite"))!;
    expect(invite.to).toBe(SQUAD);
    expect(invite.body).toContain("originally addressed to riya.kapoor@example.com");
    const v = await getCampaignView(u.campaign_id);
    expect(v.emails[0].delivery).toBe("sent");

    // squad_1 replies in that thread
    inbox = [{ id: "r1", threadId: invite.threadId, from: SQUAD, subject: "Re: " + invite.subject, text: "Could you do 12000?", date: Date.now() }];
    const p = await pollInbox();
    expect(p.applied).toHaveLength(1);
    expect(p.applied[0].status).toBe("CONFIRMED");
    expect(sent.some((m) => m.subject === "[INV-001] Confirmed: Glow Serum Launch at ₹12,000" && m.to === SQUAD)).toBe(true);
    expect(sent.some((m) => m.subject === "Creator outreach summary" && m.body.includes("INV-001 | CONFIRMED | 12000"))).toBe(true);

    // the same message is never processed twice
    const again = await pollInbox();
    expect(again.applied).toHaveLength(0);
  });

  it("replies to the manager's summary/escalation threads are ignored", async () => {
    const summary = sent.find((m) => m.subject === "Creator outreach summary")!;
    inbox = [{ id: "r2", threadId: summary.threadId, from: SQUAD, subject: "Re: Creator outreach summary", text: "Thanks!", date: Date.now() }];
    const p = await pollInbox();
    expect(p.applied).toHaveLength(0);
    expect(p.skipped[0].reason).toMatch(/manager email/);
  });

  it("automated test runs (qa-*) never send real email", async () => {
    const before = sent.length;
    const u = await uploadRoster("qa-anything.xlsx");
    expect(u.ok).toBe(true);
    expect(sent.length).toBe(before);
  });
});

describe("reading the typed part of a reply", () => {
  it.each([
    ["Could you do 12000?\n\nOn Fri, 11 Dec 2026 at 10:04 PM Glowleaf Partnerships <sender@school.example> wrote:\n> Hi Riya,\n> Fee: ₹10,000", "Could you do 12000?"],
    ["Yes!\r\n\r\nOn Fri, 11 Dec 2026 at 10:04 PM, Glowleaf Partnerships <\r\nsender@school.example> wrote:\r\n\r\n> old", "Yes!"],
    ["Not interested.\n-----Original Message-----\nFrom: x", "Not interested."],
    ["Sure, count me in\n--\nRiya | Skincare creator", "Sure, count me in"],
  ])("%j", (raw, expected) => expect(replyText(raw)).toBe(expected));
});
