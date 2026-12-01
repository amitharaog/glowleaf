// Pure data shared by the server (lib/showcase.ts) and the console (photos for showcase creators).

export type Seed = { card: string; handle: string; niche: string; std: number; max: number; replies: string[]; remind?: boolean };

// Order matches app/landing/Ribbon.tsx (c01 → INV-001, …).
export const SEEDS: Seed[] = [
  { card: "c01", handle: "riya.glows", niche: "Skincare", std: 10000, max: 14000, replies: ["Love Glowleaf! Could you do 12000?"] },
  { card: "c02", handle: "smileswithsam", niche: "Lifestyle", std: 9000, max: 12000, replies: [] },
  { card: "c03", handle: "dev.grooms", niche: "Men's grooming", std: 7000, max: 9000, replies: ["My rate for a reel plus stories is 15k."] },
  { card: "c04", handle: "spa.sundays", niche: "Self-care", std: 9000, max: 12000, replies: ["Yes! But I'd want category exclusivity for 3 months."] },
  { card: "c05", handle: "melanin.routine", niche: "Beauty", std: 12000, max: 15000, replies: ["₹14,000 and I'm in."] },
  { card: "c06", handle: "outdoors.ana", niche: "Travel", std: 8000, max: 10000, replies: [], remind: true },
  { card: "c07", handle: "golden.hour.skin", niche: "Skincare", std: 11000, max: 13000, replies: ["Yes, happy to do it!"] },
  { card: "c08", handle: "makeup.drawer", niche: "Makeup", std: 10000, max: 13000, replies: ["Hmm, maybe? What exactly would I need to post?"] },
  { card: "c09", handle: "clean.mira", niche: "Wellness", std: 8500, max: 10000, replies: ["Sounds good, count me in."] },
  { card: "c10", handle: "redhead.rituals", niche: "Beauty", std: 9000, max: 11000, replies: ["I'd need 20k for this.", "Still 20k, that's final."] },
  { card: "c11", handle: "studio.lin", niche: "Minimal skin", std: 10000, max: 12000, replies: ["Yes!"] },
  { card: "c12", handle: "arjun.daily", niche: "Lifestyle", std: 8000, max: 10000, replies: [] },
];

export const SHOWCASE_AVATARS: Record<string, string> = Object.fromEntries(
  SEEDS.map((s) => [`${s.handle}@example.com`, `/creators/${s.card}.jpg`]),
);

export function inviteForCard(card: string): string | null {
  const i = SEEDS.findIndex((s) => s.card === card);
  return i < 0 ? null : `INV-${String(i + 1).padStart(3, "0")}`;
}

