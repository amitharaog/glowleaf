// The negotiation engine: a deterministic state machine per invitation.
// Every fee decision is made here by fixed rules; the reply interpreter only supplies signals.

import type { Campaign, Email, EmailKind, Interpretation, InviteState, Roster } from "./types";
import { FINAL_STATUSES } from "./types";
import { inr } from "./money";

export const REMINDER_AFTER_MS = 30 * 60 * 1000; // silence before the single reminder
export const CLOSE_AFTER_MS = 30 * 60 * 1000; // silence after the reminder before we stop
export const HARD_DEADLINE_MS = 110 * 60 * 1000; // everything settled well inside 2 hours
export const SUMMARY_SUBJECT = "Creator outreach summary";
const SIGNATURE = "Warm regards,\nGlowleaf Partnerships Team";

export function isFinal(s: InviteState): boolean {
  return (FINAL_STATUSES as string[]).includes(s.status);
}

export function campaignNow(c: Campaign, realNow = Date.now()): number {
  return realNow + c.offset_ms;
}

function iso(ms: number) {
  return new Date(ms).toISOString();
}

function uid(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function firstName(s: InviteState) {
  return s.creator_name ? s.creator_name.split(/\s+/)[0] : "there";
}

function offerLine(s: InviteState) {
  const product = s.product ? ` featuring ${s.product}` : "";
  return `Campaign: ${s.campaign}${product}\nDeliverables: ${s.deliverables}\nPosting deadline: ${s.post_deadline}`;
}

function send(c: Campaign, now: number, kind: EmailKind, to: string, subject: string, body: string, inviteId: string | null): Email {
  const e: Email = { id: uid("eml"), at: iso(now), to, subject, body, invite_id: inviteId, kind, delivery: "simulated" };
  c.outbox.push(e);
  if (inviteId) {
    const s = c.invites.find((i) => i.invite_id === inviteId);
    s?.history.push({ at: e.at, from: "system", text: `${subject}\n\n${body}`, action: kind });
  }
  return e;
}

function toCreator(c: Campaign, s: InviteState, now: number, kind: EmailKind, subjectTail: string, body: string) {
  if (s.opted_out) return null; // a creator who asked not to be emailed is never emailed
  return send(c, now, kind, s.creator_email, `[${s.invite_id}] ${subjectTail}`, body, s.invite_id);
}

// ---------------- campaign creation ----------------

export function createCampaign(roster: Roster, fileName: string, realNow = Date.now()): Campaign {
  const c: Campaign = {
    id: uid("cmp"),
    created_at: iso(realNow),
    started_ms: realNow,
    offset_ms: 0,
    file_name: fileName,
    invites: [],
    outbox: [],
    summary_sent: false,
    completed_at: null,
  };
  const byId = new Map(roster.creators.map((cr) => [cr.creator_id.toUpperCase(), cr]));
  for (const inv of roster.invitations) {
    const cr = byId.get(inv.creator_id.toUpperCase())!;
    c.invites.push({
      invite_id: inv.invite_id,
      creator_id: cr.creator_id,
      creator_name: cr.name,
      creator_email: cr.email,
      niche: cr.niche,
      standard_fee: cr.standard_fee,
      max_fee: cr.max_fee,
      campaign: inv.campaign,
      product: inv.product,
      deliverables: inv.deliverables,
      post_deadline: inv.post_deadline,
      manager_email: inv.manager_email,
      status: "INVITED",
      current_offer: cr.standard_fee,
      agreed_fee: null,
      counter_made: false,
      clarification_asked: false,
      reminded: false,
      replied: false,
      opted_out: false,
      awaiting_since: realNow,
      outcome_reason: "Invitation sent; waiting for reply.",
      history: [],
    });
  }
  for (const s of c.invites) {
    toCreator(
      c, s, realNow, "invite",
      `Collaboration invite: ${s.campaign} – ${inr(s.standard_fee)}`,
      `Hi ${firstName(s)},\n\nWe love your ${s.niche ? s.niche.toLowerCase() + " " : ""}content and would like you to be part of Glowleaf's next campaign.\n\n${offerLine(s)}\nFee: ${inr(s.standard_fee)}\n\nCould you reply to let us know if you're in at ${inr(s.standard_fee)}? If you have a different fee in mind, just tell us the amount.\n\n${SIGNATURE}`,
    );
  }
  return c;
}

// ---------------- replies ----------------

export interface ReplyResult {
  invite_id: string;
  action: string;
  status: InviteState["status"];
  emails: Email[];
  ignored?: boolean;
  reason: string;
}

function briefCovers(s: InviteState, ask: "exclusivity" | "ad_usage"): boolean {
  const brief = `${s.campaign} ${s.product} ${s.deliverables}`.toLowerCase();
  if (ask === "exclusivity") return /exclusiv/.test(brief);
  return /(usage|\bads?\b|advert|whitelist|paid media|repurpose|reuse)/.test(brief);
}

export function applyReply(c: Campaign, inviteId: string, body: string, interp: Interpretation, now: number): ReplyResult {
  const s = c.invites.find((i) => i.invite_id.toUpperCase() === inviteId.toUpperCase());
  if (!s) throw new Error(`Unknown invite ${inviteId}`);
  const before = c.outbox.length;
  s.history.push({ at: iso(now), from: "creator", text: body, interpretation: interp });
  const result = (action: string, reason: string, ignored = false): ReplyResult => {
    if (!ignored) s.outcome_reason = reason;
    return { invite_id: s.invite_id, action, status: s.status, emails: c.outbox.slice(before), ignored, reason };
  };

  // 1. "Don't email me again" is honoured at any stage.
  if (interp.opt_out) {
    s.opted_out = true;
    s.replied = true;
    if (!isFinal(s)) {
      s.status = "DECLINED";
      return result("opted_out", "Creator asked not to be emailed again. No further emails will be sent.");
    }
    return result("opted_out", "Creator asked not to be emailed again (after the invitation was already settled).", true);
  }

  // Replies after the invitation is settled are recorded but change nothing.
  if (isFinal(s)) {
    return result("ignored", `Invitation already ${s.status}; reply recorded for the manager, nothing changed.`, true);
  }
  s.replied = true;

  // 2. Requests the brief doesn't cover go to the manager: we neither agree nor refuse.
  const uncovered = interp.extra_asks.filter((a) => !briefCovers(s, a));
  if (uncovered.length && !(interp.declines && !interp.accepts && interp.fee === null)) {
    const what = uncovered.map((a) => (a === "exclusivity" ? "exclusivity" : "the right to reuse their content in ads")).join(" and ");
    s.status = "ESCALATED";
    send(
      c, now, "escalation", s.manager_email, `ESCALATION [${s.invite_id}]`,
      `Hi,\n\n${s.creator_name || s.creator_id} (${s.creator_email}) has asked for ${what}, which the brief for "${s.campaign}" does not cover. This needs your decision; the system has not agreed to it or turned it down.\n\nInvite: ${s.invite_id}\nCreator: ${s.creator_name} (${s.creator_id}), ${s.niche}\n${offerLine(s)}\nFee on the table: ${inr(s.current_offer)} (standard ${inr(s.standard_fee)}, approved max ${inr(s.max_fee)})${interp.fee !== null ? `\nFee the creator mentioned: ${inr(interp.fee)}` : ""}\n\nCreator's reply:\n"""\n${body.trim()}\n"""\n\nThe creator has been told that the team will get back to them. Please reply to them directly on the [${s.invite_id}] thread.\n\nGlowleaf outreach system`,
      s.invite_id,
    );
    toCreator(
      c, s, now, "holding", `Thanks – checking with our team`,
      `Hi ${firstName(s)},\n\nThanks for getting back to us. Your request about ${what} needs a decision from our brand manager, so we've passed it on. She will get back to you on this thread.\n\n${SIGNATURE}`,
    );
    return result("escalated", `Creator asked for ${what}, which the brief doesn't cover. Escalated to the manager.`);
  }

  const fee = interp.fee;

  // 3. A specific fee was named.
  if (fee !== null) {
    if (fee > s.current_offer) {
      if (fee <= s.max_fee) {
        return confirm(fee, `Creator asked for ${inr(fee)}, within the approved maximum of ${inr(s.max_fee)}. Agreed.`);
      }
      if (!s.counter_made) {
        s.counter_made = true;
        s.current_offer = s.max_fee;
        s.status = "COUNTER_OFFERED";
        s.awaiting_since = now;
        toCreator(
          c, s, now, "counter_offer", `Our best offer: ${inr(s.max_fee)}`,
          `Hi ${firstName(s)},\n\nThank you for coming back to us. ${inr(fee)} is above what we can pay for this campaign. The most we can offer is ${inr(s.max_fee)}, and this is our final offer.\n\n${offerLine(s)}\nFee: ${inr(s.max_fee)}\n\nCould you reply "yes" if ${inr(s.max_fee)} works for you?\n\n${SIGNATURE}`,
        );
        return result("counter_offered", `Creator asked for ${inr(fee)}, above the approved maximum. Offered the maximum ${inr(s.max_fee)} once.`);
      }
      return politeNo(`Creator still asked for ${inr(fee)} after our final offer of ${inr(s.max_fee)}. Declined politely.`);
    }
    // fee at or below what's on the table
    if (interp.declines && !interp.accepts) {
      return politeNo(`Creator declined.`, "plain");
    }
    // A deal is a clear yes to a specific fee: if they named a lower number, that is the deal.
    if (fee < s.current_offer) return confirm(fee, `Creator proposed ${inr(fee)}, below the ${inr(s.current_offer)} offered. Agreed at their fee.`);
    return confirm(s.current_offer, `Creator agreed to ${inr(s.current_offer)}.`);
  }

  // 4. No number: a clear yes or a clear no.
  if (interp.accepts && !interp.declines && !interp.wants_more) {
    return confirm(s.current_offer, `Creator said yes to ${inr(s.current_offer)}.`);
  }
  if (interp.declines && !interp.accepts && !interp.wants_more) {
    if (s.status === "COUNTER_OFFERED") return politeNo(`Creator turned down our final offer of ${inr(s.current_offer)}.`);
    return politeNo(`Creator declined.`, "plain");
  }
  if (interp.wants_more && s.status === "COUNTER_OFFERED") {
    return politeNo(`Creator wanted more than our final offer of ${inr(s.max_fee)}. Declined politely.`);
  }

  // 5. Unclear: ask once, then treat as a no.
  if (!s.clarification_asked) {
    s.clarification_asked = true;
    s.status = "AWAITING_CLARIFICATION";
    s.awaiting_since = now;
    const ask = interp.wants_more
      ? `If you have a fee in mind, could you tell us the exact amount? Otherwise, just reply "yes" to confirm at ${inr(s.current_offer)}.`
      : `Could you confirm with a simple "yes" if you'd like to go ahead at ${inr(s.current_offer)}, or "no" if not? If you'd like a different fee, please tell us the exact amount.`;
    toCreator(
      c, s, now, "clarification", `Quick clarification`,
      `Hi ${firstName(s)},\n\nThanks for your reply. We want to make sure we've understood you correctly.\n\n${offerLine(s)}\nFee: ${inr(s.current_offer)}\n\n${ask}\n\n${SIGNATURE}`,
    );
    return result("clarification_requested", "Reply was unclear. Asked once for clarification.");
  }
  return politeNo("Reply was still unclear after one clarification, so it is treated as a no.", "unclear");

  function confirm(amount: number, reason: string): ReplyResult {
    s!.status = "CONFIRMED";
    s!.agreed_fee = amount;
    toCreator(
      c, s!, now, "confirmation", `Confirmed: ${s!.campaign} at ${inr(amount)}`,
      `Hi ${firstName(s!)},\n\nWonderful – you're confirmed for ${s!.campaign}.\n\n${offerLine(s!)}\nAgreed fee: ${inr(amount)}\n\nOur brand manager (${s!.manager_email}) will share the product and briefing details shortly.\n\n${SIGNATURE}`,
    );
    return result("confirmed", reason);
  }

  function politeNo(reason: string, variant: "price" | "plain" | "unclear" = "price"): ReplyResult {
    s!.status = "DECLINED";
    const text =
      variant === "price"
        ? `Thank you for considering this. Unfortunately we aren't able to go beyond ${inr(Math.max(s!.current_offer, s!.standard_fee))} for this campaign, so we'll have to leave it here this time. We'd love to work with you on a future campaign.`
        : variant === "unclear"
          ? `Thanks for your reply. As we weren't able to confirm the collaboration, we'll close this invitation for now. We'd love to work with you on a future campaign.`
          : `Thanks for letting us know. We hope to work with you on a future campaign.`;
    toCreator(c, s!, now, "decline", `Thank you`, `Hi ${firstName(s!)},\n\n${text}\n\n${SIGNATURE}`);
    return result("declined", reason);
  }
}

// ---------------- manager decisions on escalations ----------------

export class DecisionError extends Error {}

/**
 * The human review gate: the manager approves or declines an escalated request.
 * Approval still cannot exceed the approved maximum. The summary line stays ESCALATED
 * (that is what the system did); the decision is recorded alongside it.
 */
export function resolveEscalation(
  c: Campaign,
  inviteId: string,
  input: { decision: "approve" | "decline"; fee?: number | null; note?: string },
  now: number,
): { invite: InviteState; emails: Email[] } {
  const s = c.invites.find((i) => i.invite_id.toUpperCase() === inviteId.toUpperCase());
  if (!s) throw new DecisionError(`No invitation ${inviteId} in this campaign.`);
  if (s.status !== "ESCALATED") throw new DecisionError(`${s.invite_id} is ${s.status}, not escalated; there is nothing to decide.`);
  if (s.manager_decision) throw new DecisionError(`${s.invite_id} was already ${s.manager_decision.decision} by the manager.`);
  const note = (input.note ?? "").trim().slice(0, 1000);
  const before = c.outbox.length;
  if (input.decision === "approve") {
    const fee = input.fee ?? s.current_offer;
    if (!Number.isFinite(fee) || fee <= 0) throw new DecisionError("Enter a valid fee to approve.");
    if (fee > s.max_fee) throw new DecisionError(`${inr(fee)} is above the approved maximum of ${inr(s.max_fee)} for this creator.`);
    s.agreed_fee = Math.round(fee);
    s.manager_decision = { decision: "approved", fee: s.agreed_fee, note, at: iso(now) };
    s.outcome_reason = `Escalated; the manager approved the request at ${inr(s.agreed_fee)}.`;
    toCreator(
      c, s, now, "confirmation", `Confirmed: ${s.campaign} at ${inr(s.agreed_fee)}`,
      `Hi ${firstName(s)},\n\nThanks for your patience. Our brand manager has reviewed your request and we're happy to go ahead.${note ? `\n\nNote from the brand manager: ${note}` : ""}\n\n${offerLine(s)}\nAgreed fee: ${inr(s.agreed_fee)}\n\nShe will share the product and briefing details shortly.\n\n${SIGNATURE}`,
    );
  } else {
    s.manager_decision = { decision: "declined", fee: null, note, at: iso(now) };
    s.outcome_reason = "Escalated; the manager declined the request.";
    toCreator(
      c, s, now, "decline", `Update on your request`,
      `Hi ${firstName(s)},\n\nThanks for your patience. Our brand manager has reviewed your request, and unfortunately we can't accommodate it for this campaign, so we'll leave this one here.${note ? `\n\nNote from the brand manager: ${note}` : ""}\n\nWe'd love to work with you on a future campaign.\n\n${SIGNATURE}`,
    );
  }
  return { invite: s, emails: c.outbox.slice(before) };
}

// ---------------- timers ----------------

/** Sends due reminders, closes silent invitations, and sends the summary when everything is settled. */
export function tick(c: Campaign, now: number): Email[] {
  const before = c.outbox.length;
  const hardStop = now - c.started_ms >= HARD_DEADLINE_MS;
  for (const s of c.invites) {
    if (isFinal(s)) continue;
    const silentFor = now - s.awaiting_since;
    // The one reminder is only for creators who have never replied (brief: "a creator who hasn't replied").
    if (!s.replied && !s.reminded && silentFor >= REMINDER_AFTER_MS && !hardStop) {
      s.reminded = true;
      s.awaiting_since = now;
      toCreator(
        c, s, now, "reminder", `Reminder: ${s.campaign} collaboration`,
        `Hi ${firstName(s)},\n\nJust a gentle reminder about our message below – we'd love to have you on board.\n\n${offerLine(s)}\nFee: ${inr(s.current_offer)}\n\nA quick "yes" (or your fee) is all we need.\n\n${SIGNATURE}`,
      );
      s.outcome_reason = "One reminder sent; waiting for reply.";
      continue;
    }
    // Close: after the reminder (never replied), or after the same total wait if they replied
    // but went quiet on our clarification or final offer.
    const closeDue = s.replied ? silentFor >= REMINDER_AFTER_MS + CLOSE_AFTER_MS : s.reminded && silentFor >= CLOSE_AFTER_MS;
    if (closeDue || hardStop) {
      if (!s.replied) {
        s.status = "NO_RESPONSE";
        s.outcome_reason = s.reminded ? "No reply after one reminder. Not contacted again." : "No reply before the deadline. Not contacted again.";
      } else {
        s.status = "DECLINED";
        s.outcome_reason = s.counter_made
            ? `No answer to our final offer of ${inr(s.max_fee)}; treated as a no.`
            : "No answer to our clarification; treated as a no.";
      }
    }
  }
  maybeSendSummary(c, now);
  return c.outbox.slice(before);
}

export function summaryLine(s: InviteState): string {
  const fee = s.status === "CONFIRMED" && s.agreed_fee !== null ? String(s.agreed_fee) : "-";
  return `${s.invite_id} | ${s.status} | ${fee}`;
}

export function summaryLines(c: Campaign): string[] {
  return c.invites.map(summaryLine);
}

function maybeSendSummary(c: Campaign, now: number) {
  if (c.summary_sent || !c.invites.every(isFinal)) return;
  c.summary_sent = true;
  c.completed_at = iso(now);
  const managers = [...new Set(c.invites.map((s) => s.manager_email.toLowerCase()))];
  for (const m of managers) {
    const lines = c.invites.filter((s) => s.manager_email.toLowerCase() === m).map(summaryLine);
    send(c, now, "summary", m, SUMMARY_SUBJECT, lines.join("\n"), null);
  }
}

/** Plays scripted replies (from a Replies sheet / JSON) in order, then runs the clock to the end. */
export async function runScript(
  c: Campaign,
  replies: { invite_id: string; body: string }[],
  interpret: (body: string, s: InviteState) => Promise<Interpretation>,
): Promise<void> {
  let now = c.started_ms;
  const step = 60 * 1000; // one minute between scripted replies
  for (const r of replies) {
    const s = c.invites.find((i) => i.invite_id.toUpperCase() === r.invite_id.toUpperCase());
    if (!s) continue;
    if (!r.body.trim()) {
      // a blank row = the creator stays silent long enough for the reminder to go out
      if (!isFinal(s) && !s.reminded) {
        now = Math.max(now, s.awaiting_since + REMINDER_AFTER_MS);
        tick(c, now);
      }
      continue;
    }
    now += step;
    applyReply(c, s.invite_id, r.body, await interpret(r.body, s), now);
  }
  fastForwardToEnd(c, now);
}

function nextEventAt(c: Campaign): number {
  const open = c.invites.filter((s) => !isFinal(s));
  if (!open.length) return Infinity;
  return Math.min(
    ...open.map((s) => s.awaiting_since + (s.replied ? REMINDER_AFTER_MS + CLOSE_AFTER_MS : s.reminded ? CLOSE_AFTER_MS : REMINDER_AFTER_MS)),
    c.started_ms + HARD_DEADLINE_MS,
  );
}

/** Process every timer that falls due up to `target`, in order. Returns the emails sent. */
export function runClockTo(c: Campaign, target: number): Email[] {
  const before = c.outbox.length;
  for (let guard = 0; guard < 50; guard++) {
    const next = nextEventAt(c);
    if (next > target) break;
    tick(c, next);
  }
  tick(c, target);
  return c.outbox.slice(before);
}

/** Advance the campaign clock until every invitation is settled (reminders and closures happen on the way). */
export function fastForwardToEnd(c: Campaign, fromMs?: number): void {
  const now = Math.max(fromMs ?? 0, campaignNow(c));
  const end = Math.max(now, c.started_ms + HARD_DEADLINE_MS);
  runClockTo(c, end);
  const settledAt = c.completed_at ? Date.parse(c.completed_at) : now;
  c.offset_ms = Math.max(c.offset_ms, Math.max(now, settledAt) - Date.now());
}
