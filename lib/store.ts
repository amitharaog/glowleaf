// Campaign persistence: Postgres (Neon) when DATABASE_URL is set, in-memory otherwise (local dev/tests).

import { neon } from "@neondatabase/serverless";
import type { Campaign } from "./types";

type MemRow = { c: Campaign; v: number };
const g = globalThis as unknown as { __glowleafMem2?: Map<string, MemRow>; __glowleafTable?: Promise<void> };
const mem = (g.__glowleafMem2 ??= new Map<string, MemRow>());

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
    await sql`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 0`;
  })().catch((e) => {
    g.__glowleafTable = undefined;
    throw e;
  });
  return g.__glowleafTable;
}

export function storageMode(): "postgres" | "memory" {
  return db() ? "postgres" : "memory";
}

/** Insert or overwrite unconditionally (new campaigns, showcase rebuilds). */
export async function saveCampaign(c: Campaign): Promise<void> {
  const sql = db();
  if (!sql) {
    const prev = mem.get(c.id);
    mem.set(c.id, { c: structuredClone(c), v: (prev?.v ?? 0) + 1 });
    return;
  }
  await ensureTable(sql);
  await sql`INSERT INTO campaigns (id, data) VALUES (${c.id}, ${JSON.stringify(c)}::jsonb)
            ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now(), version = campaigns.version + 1`;
}

/**
 * Optimistic save: only succeeds if nobody else saved since we read `version`.
 * Returns false on a conflict so the caller can re-read and re-apply its change.
 */
export async function saveCampaignIf(c: Campaign, version: number): Promise<boolean> {
  const sql = db();
  if (!sql) {
    const prev = mem.get(c.id);
    if (!prev || prev.v !== version) return false;
    mem.set(c.id, { c: structuredClone(c), v: version + 1 });
    return true;
  }
  await ensureTable(sql);
  const rows = await sql`UPDATE campaigns SET data = ${JSON.stringify(c)}::jsonb, updated_at = now(), version = version + 1
                         WHERE id = ${c.id} AND version = ${version} RETURNING id`;
  return rows.length === 1;
}

export async function getCampaignVersioned(id: string): Promise<{ c: Campaign; version: number } | null> {
  const sql = db();
  if (!sql) {
    const row = mem.get(id);
    return row ? { c: structuredClone(row.c), version: row.v } : null;
  }
  await ensureTable(sql);
  const rows = await sql`SELECT data, version FROM campaigns WHERE id = ${id}`;
  return rows.length ? { c: rows[0].data as Campaign, version: Number(rows[0].version) } : null;
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  return (await getCampaignVersioned(id))?.c ?? null;
}

export async function listCampaigns(limit = 20): Promise<Campaign[]> {
  const sql = db();
  if (!sql) return [...mem.values()].map((r) => r.c).sort((a, b) => b.started_ms - a.started_ms).slice(0, limit);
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
        .map((r) => r.c)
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
