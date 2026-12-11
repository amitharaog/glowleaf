// Real email delivery. Every email is always recorded in the campaign outbox; this adds real sending.
//
// Order of preference: Gmail (OAuth-connected account) → SMTP (SMTP_USER/SMTP_PASS) → simulated.
// Safety: real email is only sent when EMAIL_REDIRECT_TO is set; every message then goes to that
// one test inbox (e.g. the instructors' squad inbox) with the original recipient noted at the top.
// The console is public, so this stops anyone from using the connected account to email strangers.
// Automated test runs ("qa-*" files, "QA …" campaigns), simulations (a Replies sheet of pretend
// replies, or "fast-forward") and the landing-page showcase never send.

import type { Campaign, Email } from "./types";
import { getMailAccount, rememberThread } from "./mailstore";
import { oauthConfigured, sendMail } from "./gmail";

export function smtpEnabled(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function redirectTarget(): string | null {
  return process.env.EMAIL_REDIRECT_TO?.trim() || null;
}

export async function mailStatus() {
  const acct = oauthConfigured() ? await getMailAccount().catch(() => null) : null;
  const redirect = redirectTarget();
  const mode = acct && redirect ? "gmail" : smtpEnabled() && redirect ? "smtp" : "simulated";
  return {
    mode,
    oauth_configured: oauthConfigured(),
    connected_as: acct?.email ?? null,
    sends_to: mode === "simulated" ? null : redirect,
    allowed_sender: process.env.MAIL_ALLOWED_SENDER ?? null,
  };
}

export function isTestRun(c: Pick<Campaign, "id" | "file_name" | "invites"> & { simulated?: boolean }): boolean {
  return Boolean(c.simulated) || /^qa-/i.test(c.file_name) || /^QA /.test(c.invites[0]?.campaign ?? "") || c.id === "cmp_showcase";
}

function testModeBody(e: Email) {
  return `[Test mode – originally addressed to ${e.to}]\n\n${e.body}`;
}

export async function deliver(c: Pick<Campaign, "id" | "file_name" | "invites"> & { simulated?: boolean }, emails: Email[]): Promise<void> {
  if (emails.length === 0 || isTestRun(c)) return;
  const status = await mailStatus();
  const to = status.sends_to;
  if (!to) return;

  if (status.mode === "gmail") {
    for (const e of emails) {
      try {
        const r = await sendMail(to, e.subject, testModeBody(e));
        e.delivery = "sent";
        e.delivery_note = `Gmail · from ${r.from} to ${to}`;
        await rememberThread(r.threadId, { campaignId: c.id, inviteId: e.invite_id, kind: e.kind });
      } catch (err) {
        e.delivery = "failed";
        e.delivery_note = err instanceof Error ? err.message.slice(0, 200) : "send failed";
      }
    }
    return;
  }

  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const from = process.env.EMAIL_FROM || `Glowleaf Partnerships <${process.env.SMTP_USER}>`;
  for (const e of emails) {
    try {
      await transport.sendMail({ from, to, subject: e.subject, text: testModeBody(e) });
      e.delivery = "sent";
      e.delivery_note = `SMTP · to ${to}`;
    } catch (err) {
      e.delivery = "failed";
      e.delivery_note = err instanceof Error ? err.message.slice(0, 200) : "send failed";
    }
  }
}
