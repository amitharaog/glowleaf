// Orchestration used by the API routes: read input -> validate -> run engine -> deliver -> save.

import type { Campaign, Email, Interpretation, InviteState } from "./types";
import { readJson, readWorkbook, validateRoster, problemsToText, UnreadableFileError } from "./roster";
import { interpretRules, isUnclear } from "./interpret";
import { aiEnabled, interpretWithAI } from "./ai";
import { applyReply, DecisionError, resolveEscalation, campaignNow, createCampaign, fastForwardToEnd, isFinal, runClockTo, runScript, summaryLines, tick, SUMMARY_SUBJECT } from "./engine";
import { findCampaignByInvite, getCampaign, getCampaignVersioned, saveCampaign, saveCampaignIf } from "./store";
import { deliver } from "./mailer";

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

export async function interpret(body: string, s?: InviteState): Promise<Interpretation> {
  const rules = interpretRules(body);
  if (!isUnclear(rules) || !aiEnabled()) return rules;
  const ai = await interpretWithAI(body, s?.current_offer ?? 0);
  if (!ai || isUnclear(ai)) return rules;
  return { ...ai, opt_out: ai.opt_out || rules.opt_out };
}

// ---------- public view ----------

export function view(c: Campaign) {
  const done = c.invites.every(isFinal);
  return {
    campaign_id: c.id,
    file_name: c.file_name,
    created_at: c.created_at,
    clock: new Date(campaignNow(c)).toISOString(),
    status: done ? "COMPLETE" : "IN_PROGRESS",
    counts: countBy(c.invites.map((i) => i.status)),
    budget: budget(c),
    awaiting_decision: c.invites.filter((i) => i.status === "ESCALATED" && !i.manager_decision).map((i) => i.invite_id),
    invitations: c.invites.map((s) => ({
      invite_id: s.invite_id,
      creator_id: s.creator_id,
      creator_name: s.creator_name,
      creator_email: s.creator_email,
      campaign: s.campaign,
      status: s.status,
      fee: s.status === "CONFIRMED" ? s.agreed_fee : null,
      standard_fee: s.standard_fee,
      max_fee: s.max_fee,
      current_offer: s.current_offer,
      reminded: s.reminded,
      clarification_asked: s.clarification_asked,
      counter_offer_made: s.counter_made,
      opted_out: s.opted_out,
      manager_decision: s.manager_decision ?? null,
      reason: s.outcome_reason,
      history: s.history,
    })),
    summary: done
      ? { subject: SUMMARY_SUBJECT, lines: summaryLines(c), text: summaryLines(c).join("\n") }
      : null,
    emails: c.outbox,
  };
}

function budget(c: Campaign) {
  const committed = c.invites.reduce(
    (a, s) => a + (s.agreed_fee !== null && (s.status === "CONFIRMED" || s.manager_decision?.decision === "approved") ? s.agreed_fee : 0),
    0,
  );
  const standard_total = c.invites.reduce((a, s) => a + s.standard_fee, 0);
  const max_total = c.invites.reduce((a, s) => a + s.max_fee, 0);
  const confirmed = c.invites.filter((s) => s.status === "CONFIRMED" || s.manager_decision?.decision === "approved");
  const max_of_confirmed = confirmed.reduce((a, s) => a + s.max_fee, 0);
  return {
    committed,
    standard_total,
    max_total,
    saved_vs_max: max_of_confirmed - committed,
    over_max_deals: confirmed.filter((s) => (s.agreed_fee ?? 0) > s.max_fee).length, // always 0 by construction
  };
}

function countBy(xs: string[]) {
  return xs.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {});
}

// ---------- upload ----------

export interface UploadInput {
  kind: "xlsx" | "json";
  data: Buffer | unknown;
  fileName: string;
  fastForward?: boolean;
}

export async function uploadRoster(input: UploadInput) {
  let raw;
  try {
    raw = input.kind === "xlsx" ? readWorkbook(input.data as Buffer) : readJson(input.data);
  } catch (e) {
    if (e instanceof UnreadableFileError) {
      throw new HttpError(400, e.message, {
        errors: [{ sheet: "File", row: null, field: null, message: e.message }],
        emails_to_creators: 0,
      });
    }
    throw e;
  }
  const result = validateRoster(raw);
  if (!result.ok || !result.roster) {
    // Tell the manager what's wrong; nothing goes to creators.
    const now = Date.now();
    const body = `Hi,\n\nThe creator roster "${input.fileName}" could not be processed, so no emails have been sent to any creator.\n\nPlease fix the following and upload it again:\n${problemsToText(result.problems)}\n\nGlowleaf outreach system`;
    const emails: Email[] = result.manager_emails.map((to, k) => ({
      id: `eml_err_${now}_${k}`,
      at: new Date(now).toISOString(),
      to,
      subject: `Roster upload rejected: ${result.problems.length} problem${result.problems.length === 1 ? "" : "s"} found`,
      body,
      invite_id: null,
      kind: "validation_error" as const,
      delivery: "simulated" as const,
    }));
    await deliver({ id: "rejected-upload", file_name: input.fileName, invites: [] }, emails);
    throw new HttpError(422, `The roster has ${result.problems.length} problem${result.problems.length === 1 ? "" : "s"}. Nothing was sent to creators.`, {
      errors: result.problems,
      warnings: result.warnings,
      emails_to_creators: 0,
      manager_notified: emails.map((e) => e.to),
      emails,
    });
  }

  const c = createCampaign(result.roster, input.fileName);
  const scripted = result.roster.replies.length > 0;
  if (scripted || input.fastForward) c.simulated = true;
  if (scripted) await runScript(c, result.roster.replies, interpret);
  else if (input.fastForward) fastForwardToEnd(c);
  await saveCampaign(c);
  await deliverAndRecord(c, c.outbox);
  return { ok: true, warnings: result.warnings, mode: scripted ? "scripted_replies" : input.fastForward ? "fast_forward" : "live", ...view(c) };
}

// ---------- safe read-modify-write ----------

/**
 * Load a campaign, bring its timers up to date, apply `fn`, and save only if nobody else
 * saved in between. On a conflict, re-read and re-apply (fn must only touch `c`).
 * Emails are delivered once, after the winning save.
 */
async function mutate<T>(id: string, fn: (c: Campaign, now: number) => T | Promise<T>): Promise<{ c: Campaign; result: T; fresh: Email[] }> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const got = await getCampaignVersioned(id);
    if (!got) throw new HttpError(404, `No campaign with id "${id}".`);
    const { c, version } = got;
    const before = c.outbox.length;
    const snapshot = JSON.stringify(c);
    const now = campaignNow(c);
    runClockTo(c, now); // lazy timers: reminders / closures that fell due
    const result = await fn(c, campaignNow(c));
    const fresh = c.outbox.slice(before);
    if (JSON.stringify(c) === snapshot) return { c, result, fresh };
    if (await saveCampaignIf(c, version)) {
      if (fresh.length) await deliverAndRecord(c, fresh);
      return { c, result, fresh };
    }
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 40 * (attempt + 1)));
  }
  throw new HttpError(503, "The campaign is busy with other updates; please retry.");
}

/** Real delivery (only when SMTP is configured), then record delivery status. */
async function deliverAndRecord(c: Campaign, emails: Email[]) {
  const id = c.id;
  const copies = emails.map((e) => ({ ...e }));
  await deliver(c, copies);
  const changed = copies.filter((e) => e.delivery !== "simulated");
  if (!changed.length) return;
  const status = new Map(changed.map((e) => [e.id, e]));
  try {
    await mutate(id, (c) => {
      for (const e of c.outbox) {
        const d = status.get(e.id);
        if (d) {
          e.delivery = d.delivery;
          e.delivery_note = d.delivery_note;
        }
      }
    });
  } catch {
    /* delivery status is informational */
  }
}

// ---------- load with lazy timers ----------

export async function loadCampaign(id: string): Promise<Campaign> {
  return (await mutate(id, () => undefined)).c;
}

// ---------- replies ----------

export async function receiveReply(opts: { campaignId?: string; inviteId?: string; subject?: string; body?: string; from?: string }) {
  let inviteId = (opts.inviteId ?? "").trim();
  if (!inviteId && opts.subject) inviteId = opts.subject.match(/\[([^\]]+)\]/)?.[1]?.trim() ?? "";
  const body = typeof opts.body === "string" ? opts.body : "";
  if (!inviteId) throw new HttpError(400, 'Missing "invite_id" (or a subject containing [INV-xxx]).');
  if (!body.trim()) throw new HttpError(400, 'Missing "body": the text of the creator\'s reply.');

  let campaignId = opts.campaignId;
  if (!campaignId) {
    const found = await findCampaignByInvite(inviteId);
    if (!found) throw new HttpError(404, `No campaign contains invite "${inviteId}".`);
    campaignId = found.id;
  }

  const { c, result } = await mutate(campaignId, async (c, now) => {
    const s = c.invites.find((i) => i.invite_id.toUpperCase() === inviteId.toUpperCase());
    if (!s) throw new HttpError(404, `Campaign ${c.id} has no invite "${inviteId}".`);
    if (opts.from && opts.from.trim() && opts.from.trim().toLowerCase() !== s.creator_email.toLowerCase()) {
      throw new HttpError(403, `Reply for ${s.invite_id} came from ${opts.from}, not the invited creator.`);
    }
    const interp = await interpret(body, s);
    const before = c.outbox.length;
    const r = applyReply(c, s.invite_id, body, interp, now);
    tick(c, now); // may complete the campaign and send the summary
    return { r, interp, emails: c.outbox.slice(before) };
  });
  const { r, interp, emails } = result;
  return {
    ok: true,
    campaign_id: c.id,
    invite_id: r.invite_id,
    action: r.action,
    status: r.status,
    ignored: r.ignored ?? false,
    reason: r.reason,
    interpretation: interp,
    emails,
    campaign_status: c.invites.every(isFinal) ? "COMPLETE" : "IN_PROGRESS",
    summary: c.invites.every(isFinal) ? { subject: SUMMARY_SUBJECT, lines: summaryLines(c), text: summaryLines(c).join("\n") } : null,
  };
}

// ---------- clock ----------

export async function advance(id: string, opts: { minutes?: number; toEnd?: boolean }) {
  let minutes: number | undefined;
  if (!(opts.toEnd || opts.minutes === undefined)) {
    minutes = Number(opts.minutes);
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 24 * 60)
      throw new HttpError(400, '"minutes" must be a number between 1 and 1440.');
  }
  const { c, result } = await mutate(id, (c) => {
    const before = c.outbox.length;
    if (minutes === undefined) fastForwardToEnd(c);
    else {
      c.offset_ms += minutes * 60 * 1000;
      runClockTo(c, campaignNow(c));
    }
    return c.outbox.slice(before);
  });
  return { ok: true, new_emails: result, ...view(c) };
}

// ---------- manager decisions ----------

export async function decideEscalation(id: string, inviteId: string, b: Record<string, unknown>) {
  const raw = String(b.decision ?? "").toLowerCase();
  const decision = ["approve", "approved", "yes", "accept"].includes(raw) ? "approve" : ["decline", "declined", "no", "reject"].includes(raw) ? "decline" : null;
  if (!decision) throw new HttpError(400, '"decision" must be "approve" or "decline".');
  const fee = b.fee === undefined || b.fee === null || b.fee === "" ? null : Number(b.fee);
  if (fee !== null && !Number.isFinite(fee)) throw new HttpError(400, '"fee" must be a number.');
  const { c, result: r } = await mutate(id, (c, now) => {
    try {
      return resolveEscalation(c, inviteId, { decision, fee, note: typeof b.note === "string" ? b.note : "" }, now);
    } catch (e) {
      if (e instanceof DecisionError) throw new HttpError(409, e.message);
      throw e;
    }
  });
  return { ok: true, invite_id: r.invite.invite_id, manager_decision: r.invite.manager_decision, new_emails: r.emails, ...view(c) };
}

// ---------- export ----------

export function toCsv(c: Campaign): string {
  const esc = (v: unknown) => {
    let t = v === null || v === undefined ? "" : String(v);
    // Neutralise spreadsheet formulas (CSV injection): text starting with = + - @ is shown, never run.
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const head = ["invite_id", "creator_id", "creator_name", "creator_email", "campaign", "status", "agreed_fee", "standard_fee", "max_fee", "reminded", "counter_offer_made", "clarification_asked", "opted_out", "manager_decision", "manager_fee", "outcome"];
  const rows = c.invites.map((s) => [
    s.invite_id, s.creator_id, s.creator_name, s.creator_email, s.campaign, s.status,
    s.status === "CONFIRMED" ? s.agreed_fee : "", s.standard_fee, s.max_fee, s.reminded, s.counter_made, s.clarification_asked, s.opted_out,
    s.manager_decision?.decision ?? "", s.manager_decision?.fee ?? "", s.outcome_reason,
  ]);
  return [head, ...rows].map((r) => r.map(esc).join(",")).join("\n") + "\n";
}
