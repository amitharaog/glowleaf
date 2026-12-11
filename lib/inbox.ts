// Reads creator replies from the connected Gmail inbox and feeds them into the negotiation,
// then brings open campaigns' timers up to date (reminders, closures, the summary email).

import { getInbound, listInboundIds } from "./gmail";
import { claimMessage, lookupThread } from "./mailstore";
import { isTestRun, mailStatus } from "./mailer";
import { loadCampaign, receiveReply } from "./service";
import { findCampaignByInvite, listCampaigns } from "./store";

const MANAGER_KINDS = new Set(["escalation", "summary", "validation_error"]);

export interface PollResult {
  mode: string;
  checked: number;
  applied: { message_id: string; invite_id: string; campaign_id: string; reply: string; status: string; action: string }[];
  skipped: { message_id: string; subject: string; reason: string }[];
  timers_checked: number;
  error?: string;
}

export async function pollInbox(): Promise<PollResult> {
  const status = await mailStatus();
  const out: PollResult = { mode: status.mode, checked: 0, applied: [], skipped: [], timers_checked: 0 };

  if (status.mode === "gmail") {
    try {
      for (const ref of await listInboundIds()) {
        if (!(await claimMessage(ref.id))) continue; // already handled by an earlier poll
        out.checked++;
        const m = await getInbound(ref.id);
        const thread = await lookupThread(m.threadId);
        let campaignId: string | null = null;
        let inviteId: string | null = null;
        if (thread) {
          if (MANAGER_KINDS.has(thread.kind) || !thread.inviteId) {
            out.skipped.push({ message_id: m.id, subject: m.subject, reason: "reply to a manager email (escalation/summary), not a creator thread" });
            continue;
          }
          campaignId = thread.campaignId;
          inviteId = thread.inviteId;
        } else {
          // Not one of our threads: accept it only if the subject names an invite, e.g. "Re: [INV-001] …"
          const inv = m.subject.match(/\[(INV-[^\]\s]+)\]/i)?.[1];
          if (!inv || /ESCALATION|outreach summary/i.test(m.subject)) {
            out.skipped.push({ message_id: m.id, subject: m.subject, reason: "not a reply to a Glowleaf email" });
            continue;
          }
          const c = await findCampaignByInvite(inv);
          if (!c) {
            out.skipped.push({ message_id: m.id, subject: m.subject, reason: `no campaign has ${inv}` });
            continue;
          }
          campaignId = c.id;
          inviteId = inv;
        }
        if (!m.text) {
          out.skipped.push({ message_id: m.id, subject: m.subject, reason: "empty reply" });
          continue;
        }
        try {
          const r = await receiveReply({ campaignId, inviteId, body: m.text });
          out.applied.push({ message_id: m.id, invite_id: r.invite_id, campaign_id: r.campaign_id, reply: m.text.slice(0, 200), status: r.status, action: r.action });
        } catch (e) {
          out.skipped.push({ message_id: m.id, subject: m.subject, reason: e instanceof Error ? e.message : "could not apply" });
        }
      }
    } catch (e) {
      out.error = e instanceof Error ? e.message : "inbox check failed";
    }
  }

  // Timers: reminders after 30 min, closures, and the summary, for campaigns still running.
  const now = Date.now();
  const open = (await listCampaigns(40)).filter((c) => !c.completed_at && now - c.started_ms < 4 * 3600_000 && !isTestRun(c));
  for (const c of open) {
    try {
      await loadCampaign(c.id);
      out.timers_checked++;
    } catch {
      /* next poll retries */
    }
  }
  return out;
}
