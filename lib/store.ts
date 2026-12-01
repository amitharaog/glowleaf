// Campaign persistence: Postgres (Neon) when DATABASE_URL is set, in-memory otherwise (local dev/tests).

import { neon } from "@neondatabase/serverless";
import type { Campaign } from "./types";

const g = globalThis as unknown as { __glowleafMem?: Map<string, Campaign>; __glowleafTable?: Promise<void> };
const mem = (g.__glowleafMem ??= new Map<string, Campaign>());

function db() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return url ? neon(url) : null;
}

async function ensureTable(sql: NonNullable<ReturnType<typeof db>>) {
  g.__glowleafTable ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS campaigns (
      id text PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      data jsonb NOT NULL
    )`;
  })().catch((e) => {
    g.__glowleafTable = undefined;
    throw e;
  });
  return g.__glowleafTable;
}

export function storageMode(): "postgres" | "memory" {
  return db() ? "postgres" : "memory";
}

export async function saveCampaign(c: Campaign): Promise<void> {
  const sql = db();
  if (!sql) {
    mem.set(c.id, structuredClone(c));
    return;
  }
  await ensureTable(sql);
  await sql`INSERT INTO campaigns (id, data) VALUES (${c.id}, ${JSON.stringify(c)}::jsonb)
            ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`;
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  const sql = db();
  if (!sql) {
    const c = mem.get(id);
    return c ? structuredClone(c) : null;
  }
  await ensureTable(sql);
  const rows = await sql`SELECT data FROM campaigns WHERE id = ${id}`;
  return rows.length ? (rows[0].data as Campaign) : null;
}

export async function listCampaigns(limit = 20): Promise<Campaign[]> {
  const sql = db();
  if (!sql) return [...mem.values()].sort((a, b) => b.started_ms - a.started_ms).slice(0, limit);
  await ensureTable(sql);
  const rows = await sql`SELECT data FROM campaigns ORDER BY created_at DESC LIMIT ${limit}`;
  return rows.map((r) => r.data as Campaign);
}

/** Most recent campaign that contains this invite ID (lets a reply arrive without a campaign ID). */
export async function findCampaignByInvite(inviteId: string): Promise<Campaign | null> {
  const id = inviteId.toUpperCase();
  const sql = db();
  if (!sql) {
    return (
      [...mem.values()]
        .sort((a, b) => b.started_ms - a.started_ms)
        .find((c) => c.invites.some((i) => i.invite_id.toUpperCase() === id)) ?? null
    );
  }
  await ensureTable(sql);
  const rows = await sql`SELECT data FROM campaigns
    WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(data->'invites') i WHERE upper(i->>'invite_id') = ${id})
    ORDER BY created_at DESC LIMIT 1`;
  return rows.length ? (rows[0].data as Campaign) : null;
}
