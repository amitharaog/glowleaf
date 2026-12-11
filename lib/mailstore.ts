// Storage for the Gmail connection: the account's refresh token (encrypted), which Gmail
// thread belongs to which campaign/invite, and which inbound messages were already processed.

import { neon } from "@neondatabase/serverless";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

type Acct = { email: string; refreshToken: string; connectedAt: string };
type Thread = { campaignId: string; inviteId: string | null; kind: string };

const g = globalThis as unknown as { __mailMem?: { acct: Acct | null; threads: Map<string, Thread>; seen: Set<string> }; __mailTables?: Promise<void> };
const mem = (g.__mailMem ??= { acct: null, threads: new Map(), seen: new Set() });

function db() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return url ? neon(url) : null;
}

async function ready(sql: NonNullable<ReturnType<typeof db>>) {
  g.__mailTables ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS mail_account (id text PRIMARY KEY, email text NOT NULL, token_enc text NOT NULL, connected_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS mail_threads (thread_id text PRIMARY KEY, campaign_id text NOT NULL, invite_id text, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`;
    await sql`CREATE TABLE IF NOT EXISTS mail_seen (message_id text PRIMARY KEY, seen_at timestamptz NOT NULL DEFAULT now())`;
  })().catch((e) => {
    g.__mailTables = undefined;
    throw e;
  });
  return g.__mailTables;
}

// Refresh token is encrypted at rest with a key derived from the OAuth client secret.
function key() {
  return createHash("sha256").update(`lumera-mail:${process.env.GOOGLE_CLIENT_SECRET ?? ""}`).digest();
}
function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
function open(sealed: string) {
  const [iv, tag, enc] = sealed.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = createDecipheriv("aes-256-gcm", key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export async function saveMailAccount(email: string, refreshToken: string) {
  const sql = db();
  if (!sql) {
    mem.acct = { email, refreshToken, connectedAt: new Date().toISOString() };
    return;
  }
  await ready(sql);
  await sql`INSERT INTO mail_account (id, email, token_enc) VALUES ('default', ${email}, ${seal(refreshToken)})
            ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, token_enc = EXCLUDED.token_enc, connected_at = now()`;
}

export async function getMailAccount(): Promise<Acct | null> {
  const sql = db();
  if (!sql) return mem.acct;
  await ready(sql);
  const rows = await sql`SELECT email, token_enc, connected_at FROM mail_account WHERE id = 'default'`;
  if (!rows.length) return null;
  try {
    return { email: rows[0].email, refreshToken: open(rows[0].token_enc), connectedAt: new Date(rows[0].connected_at).toISOString() };
  } catch {
    return null; // client secret changed: reconnect needed
  }
}

export async function clearMailAccount() {
  const sql = db();
  if (!sql) {
    mem.acct = null;
    return;
  }
  await ready(sql);
  await sql`DELETE FROM mail_account WHERE id = 'default'`;
}

export async function rememberThread(threadId: string, t: Thread) {
  const sql = db();
  if (!sql) {
    mem.threads.set(threadId, t);
    return;
  }
  await ready(sql);
  await sql`INSERT INTO mail_threads (thread_id, campaign_id, invite_id, kind) VALUES (${threadId}, ${t.campaignId}, ${t.inviteId}, ${t.kind})
            ON CONFLICT (thread_id) DO NOTHING`;
}

export async function lookupThread(threadId: string): Promise<Thread | null> {
  const sql = db();
  if (!sql) return mem.threads.get(threadId) ?? null;
  await ready(sql);
  const rows = await sql`SELECT campaign_id, invite_id, kind FROM mail_threads WHERE thread_id = ${threadId}`;
  return rows.length ? { campaignId: rows[0].campaign_id, inviteId: rows[0].invite_id, kind: rows[0].kind } : null;
}

/** Atomically claim an inbound message; false if another poll already took it. */
export async function claimMessage(messageId: string): Promise<boolean> {
  const sql = db();
  if (!sql) {
    if (mem.seen.has(messageId)) return false;
    mem.seen.add(messageId);
    return true;
  }
  await ready(sql);
  const rows = await sql`INSERT INTO mail_seen (message_id) VALUES (${messageId}) ON CONFLICT DO NOTHING RETURNING message_id`;
  return rows.length === 1;
}
