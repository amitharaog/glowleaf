// Money helpers shared by the roster parser and the reply interpreter.

/** Parse a fee cell from the roster: 10000, "10,000", "₹10,000", "Rs. 10000", "10k", "1.2 lakh". */
export function parseFeeCell(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  if (typeof value !== "string") return null;
  const s = value.trim().toLowerCase().replace(/(₹|rs\.?|inr|rupees?|\/-)/g, "").replace(/,/g, "").trim();
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(k|thousand|l|lakh|lakhs|lac|lacs)?$/);
  if (!m) return null;
  return Math.round(Number(m[1]) * unitMultiplier(m[2]));
}

export function unitMultiplier(unit: string | undefined): number {
  if (!unit) return 1;
  const u = unit.toLowerCase();
  if (u === "k" || u === "thousand") return 1000;
  if (["l", "lakh", "lakhs", "lac", "lacs"].includes(u)) return 100000;
  return 1;
}

/** ₹12,000 style (Indian grouping) for human-facing emails. */
export function inr(n: number): string {
  return "₹" + Math.round(n).toLocaleString("en-IN");
}
