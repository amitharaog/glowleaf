// The showcase campaign behind the landing page's creator cards.
// Each card links to its creator's conversation; the conversation matches the card's status.
// It is rebuilt every 20 minutes so "in progress" threads stay open for visitors to reply to.

import type { Campaign, Roster } from "./types";
import { applyReply, createCampaign, REMINDER_AFTER_MS, tick } from "./engine";
import { interpret } from "./service";
import { getCampaign, saveCampaign } from "./store";
import { SEEDS } from "./showcase-data";

export { SHOWCASE_AVATARS, inviteForCard } from "./showcase-data";

export const SHOWCASE_ID = "cmp_showcase";
const MAX_AGE_MS = 20 * 60 * 1000;
const MANAGER = "manager@glowleaf.example";

async function build(now: number): Promise<Campaign> {
  const deadline = new Date(now + 14 * 86400000).toISOString().slice(0, 10);
  const roster: Roster = {
    creators: SEEDS.map((s, i) => ({
      creator_id: `S${String(i + 1).padStart(3, "0")}`,
      name: `@${s.handle}`,
      email: `${s.handle}@example.com`,
      niche: s.niche,
      standard_fee: s.std,
      max_fee: s.max,
    })),
    invitations: SEEDS.map((s, i) => ({
      invite_id: `INV-${String(i + 1).padStart(3, "0")}`,
      creator_id: `S${String(i + 1).padStart(3, "0")}`,
      campaign: "Glow Serum Launch",
      product: "Glow Vitamin C Serum",
      deliverables: "1 Reel and 2 Stories",
      post_deadline: deadline,
      manager_email: MANAGER,
    })),
    replies: [],
  };
  const start = now - 6 * 60 * 1000; // conversations happened a few minutes ago
  const c = createCampaign(roster, "Showcase · Glow Serum Launch", start);
  c.id = SHOWCASE_ID;
  let t = start;
  for (const [i, s] of SEEDS.entries()) {
    const inv = c.invites[i];
    for (const body of s.replies) {
      t += 20_000;
      applyReply(c, inv.invite_id, body, await interpret(body, inv), t);
    }
    if (s.remind) inv.awaiting_since = start - REMINDER_AFTER_MS; // silent long enough for the one reminder
  }
  tick(c, t);
  return c;
}

/** Returns the showcase campaign, rebuilding it when missing or older than 20 minutes. */
export async function ensureShowcase(now = Date.now()): Promise<Campaign> {
  const existing = await getCampaign(SHOWCASE_ID);
  if (existing && now - existing.started_ms < MAX_AGE_MS) return existing;
  const c = await build(now);
  await saveCampaign(c);
  return c;
}
