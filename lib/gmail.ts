// Gmail via Google OAuth: send as the connected account and read replies from its inbox.
// Plain REST calls (no SDK). Needs GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET.

import { getMailAccount } from "./mailstore";

const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];
const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export function oauthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function redirectUri(origin: string): string {
  return `${(process.env.APP_URL || origin).replace(/\/$/, "")}/api/mail/callback`;
}

export function authUrl(origin: string, state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID as string,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  const hint = process.env.MAIL_ALLOWED_SENDER;
  if (hint) p.set("login_hint", hint);
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code: string, origin: string): Promise<{ email: string; refreshToken: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
      redirect_uri: redirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  const j = (await res.json()) as { refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !j.refresh_token || !j.id_token) throw new Error(j.error_description || j.error || "Google did not return a refresh token.");
  // The id_token comes straight from Google's token endpoint over TLS; we only read its email claim.
  const payload = JSON.parse(Buffer.from(j.id_token.split(".")[1], "base64url").toString("utf8")) as { email?: string; email_verified?: boolean };
  if (!payload.email || payload.email_verified === false) throw new Error("Google did not confirm the account's email address.");
  return { email: payload.email.toLowerCase(), refreshToken: j.refresh_token };
}

let cached: { token: string; exp: number; for: string } | null = null;

async function accessToken(): Promise<{ token: string; email: string }> {
  const acct = await getMailAccount();
  if (!acct) throw new Error("Gmail is not connected.");
  if (cached && cached.for === acct.email && cached.exp > Date.now() + 60_000) return { token: cached.token, email: acct.email };
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
      refresh_token: acct.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Gmail sign-in expired or was revoked (${j.error_description || j.error}). Reconnect Gmail.`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3000) * 1000, for: acct.email };
  return { token: j.access_token, email: acct.email };
}

async function gmail<T>(path: string, init?: RequestInit): Promise<T> {
  const { token } = await accessToken();
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...(init?.headers || {}), authorization: `Bearer ${token}`, "content-type": "application/json" } });
  const j = await res.json();
  if (!res.ok) throw new Error(`Gmail API ${res.status}: ${j?.error?.message ?? "request failed"}`);
  return j as T;
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** Send a plain-text email from the connected account. Returns Gmail's message + thread ids. */
export async function sendMail(to: string, subject: string, body: string): Promise<{ id: string; threadId: string; from: string }> {
  const { email } = await accessToken();
  const mime = [
    `From: ${encodeHeader("Glowleaf Partnerships")} <${email}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(body).replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
  const raw = Buffer.from(mime, "utf8").toString("base64url");
  const r = await gmail<{ id: string; threadId: string }>("/messages/send", { method: "POST", body: JSON.stringify({ raw }) });
  return { ...r, from: email };
}

export type Inbound = { id: string; threadId: string; from: string; subject: string; text: string; date: number };

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] };

function findText(p: Part): string | null {
  if (p.mimeType === "text/plain" && p.body?.data) return Buffer.from(p.body.data, "base64url").toString("utf8");
  for (const c of p.parts ?? []) {
    const t = findText(c);
    if (t) return t;
  }
  if (p.mimeType === "text/html" && p.body?.data)
    return Buffer.from(p.body.data, "base64url").toString("utf8").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ");
  return null;
}

/** Keep only what the person typed: drop quoted history, forwarded headers and signatures. */
export function replyText(full: string): string {
  let t = full.replace(/\r/g, "");
  const cuts = [
    /\n\s*On [^\n]{0,200}(\n[^\n]{0,200})?\bwrote:\s*\n/i, // Gmail / Apple Mail
    /\n-{2,}\s*Original Message\s*-{2,}/i, // Outlook
    /\n\s*From:\s[^\n]+\n\s*(Sent|Date):/i, // Outlook headers
    /\n--\s*\n/, // signature delimiter
  ];
  for (const re of cuts) {
    const m = re.exec("\n" + t);
    if (m) t = ("\n" + t).slice(0, m.index).trim();
  }
  return t
    .split("\n")
    .filter((l) => !l.trim().startsWith(">"))
    .join("\n")
    .trim();
}

/** Ids of recent inbox messages that weren't sent by the connected account (oldest first). */
export async function listInboundIds(max = 25): Promise<{ id: string; threadId: string }[]> {
  const q = encodeURIComponent("in:inbox -from:me newer_than:3d");
  const list = await gmail<{ messages?: { id: string; threadId: string }[] }>(`/messages?q=${q}&maxResults=${max}`);
  return (list.messages ?? []).reverse();
}

export async function getInbound(id: string): Promise<Inbound> {
  const full = await gmail<{ id: string; threadId: string; internalDate: string; payload: Part }>(`/messages/${id}?format=full`);
  const h = (n: string) => full.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
  return { id: full.id, threadId: full.threadId, from: h("from"), subject: h("subject"), text: replyText(findText(full.payload) ?? ""), date: Number(full.internalDate) };
}
