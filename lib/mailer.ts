// Optional real email delivery over SMTP (e.g. Gmail with an app password).
// Every email is always recorded in the campaign outbox; SMTP only adds real delivery.
// EMAIL_REDIRECT_TO sends every real email to one test inbox instead of the real recipient.

import type { Email } from "./types";

export function smtpEnabled(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function deliver(emails: Email[]): Promise<void> {
  if (!smtpEnabled() || emails.length === 0) return;
  const nodemailer = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  const redirect = process.env.EMAIL_REDIRECT_TO?.trim();
  const from = process.env.EMAIL_FROM || `Glowleaf Partnerships <${process.env.SMTP_USER}>`;
  await Promise.all(
    emails.map(async (e) => {
      try {
        await transport.sendMail({
          from,
          to: redirect || e.to,
          subject: e.subject,
          text: redirect ? `[Test mode – originally addressed to ${e.to}]\n\n${e.body}` : e.body,
        });
        e.delivery = "sent";
        e.delivery_note = redirect ? `redirected to test inbox` : undefined;
      } catch (err) {
        e.delivery = "failed";
        e.delivery_note = err instanceof Error ? err.message.slice(0, 200) : "send failed";
      }
    }),
  );
}
