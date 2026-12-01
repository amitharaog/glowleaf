// Turns a creator's free-text reply into structured signals.
// This step ONLY reads. It never decides what Glowleaf does: lib/engine.ts does that
// with fixed rules, so no wording in a reply can push a fee past the approved maximum.

import type { ExtraAsk, Interpretation } from "./types";
import { unitMultiplier } from "./money";

const OPT_OUT = [
  /\bunsubscribe\b/,
  /\b(stop|quit|cease)\s+(emailing|e-mailing|mailing|messaging|contacting|writing to|spamming|sending)\b/,
  /\b(do not|don'?t|dont|never)\s+(email|e-mail|mail|message|contact|write to|reach out to|bother)\s+(me|us)\b/,
  /\b(no|not)\s+(more|further)\s+(emails?|mails?|messages?|contact)\b/,
  /\bremove\s+(me|my\s+(email|name|address))\b/,
  /\btake\s+me\s+off\b/,
  /\bleave\s+me\s+alone\b/,
  /\bopt(ing)?[\s-]?out\b/,
  /\bstop\s+(it|this)\s*(now|please)?[.!]*$/,
];

const EXCLUSIVITY = [/\bexclusiv/, /\bnot\s+(work|post|collaborate)\s+with\s+(any\s+)?(other|competing)\s+brands?\b/];
const AD_USAGE = [
  /\busage\s+rights?\b/,
  /\b(ad|ads|advertising|paid|media|content|commercial)\s+(usage|rights?|licen[cs]e|licen[cs]ing)\b/,
  /\bpaid\s+(ads?|media|promotions?|amplification|social)\b/,
  /\bwhitelist(ing|ed)?\b/,
  /\bspark\s+ads?\b/,
  /\bboost(ing|ed)?\s+(my|the|this|our)?\s*(post|posts|content|reel|reels|video)\b/,
  /\b(re-?use|re-?purpose|re-?post|run|use)\b[^.?!]{0,40}\b(as|in|for|on)\s+(your\s+|paid\s+|meta\s+|facebook\s+|instagram\s+|digital\s+)?(ads|ad|adverts?|advertisements?|advertising|campaigns? ads?)\b/,
  /\b(re-?use|re-?purpose)\s+(my|the|this)\s+(content|video|reel|post)/,
];

// Phrases that contain "no"/"not"/"can't" but are positive.
const POSITIVE_NEGATIONS = [
  /\bno\s+(problem|problems|issues?|worries|worry|doubt|objections?)\b/g,
  /\bnot\s+a\s+problem\b/g,
  /\bnot\s+an\s+issue\b/g,
  /\b(can'?t|cannot|can\s+not)\s+wait\b/g,
  /\bwhy\s+not\b/g,
  /\bdon'?t\s+mind\b/g,
  /\bcan'?t\s+say\s+no\b/g,
];

const DECLINE = [
  /\bnot\s+interested\b/,
  /\bno,?\s+thanks?\b/,
  /\bno\s+thank\s+you\b/,
  /\b(not|n'?t)\s+(be\s+)?(able|available|possible|for\s+me|a\s+fit|the\s+right\s+fit|this\s+time|going\s+to\s+work|work(ing)?\s+for\s+me|take\s+(this|it)\s+up)\b/,
  /\b(unable|unavailable)\b/,
  /\b(can'?t|cannot|can\s+not|won'?t|will\s+not|wouldn'?t)\s+(do|take|make|accept|join|participate|commit|manage|fit|work)\b/,
  /\b(i'?ll|i\s+will|have\s+to|going\s+to|gonna|must|need\s+to)\s+(pass|decline|say\s+no)\b/,
  /\b(decline|declining|declined|pass\s+on\s+(this|it))\b/,
  /\b(too|very|quite)\s+busy\b/,
  /\bfully\s+booked\b/,
  /\bnot\s+for\s+me\b/,
  /\bnot\s+(doing|taking)\s+(any\s+)?(paid\s+)?(collabs?|collaborations?|brand\s+deals?|campaigns?)\b/,
  /^\s*(no|nope|nah)\b/,
  /\b(sorry|unfortunately)[,.!]?\s+(no|i\s+can'?t|i\s+cannot|not)\b/,
  /\bi\s+(have\s+to|must)\s+say\s+no\b/,
  /\bthe\s+answer\s+is\s+no\b/,
  /\bno\s+deal\b/,
  /👎/u,
];

const ACCEPT = [
  /\b(yes|yess+|yeah|yea|yep|yup|ya|haan|ha+n|sure|absolutely|definitely|certainly|of\s+course)\b/,
  /\b(deal|agreed|agree|accept|accepted|accepting|confirm|confirmed|confirming)\b/,
  /\b(happy|glad|delighted|excited|keen|thrilled)\s+to\b/,
  /\b(would|'d|i\s+would)\s+love\s+to\b/,
  /\blove\s+to\s+(do|join|be|work|collab)/,
  /\bsounds?\s+(good|great|perfect|fine|amazing|fair)\b/,
  /\b(works|working)\s+for\s+me\b/,
  /\bthat\s+works\b/,
  /\bi'?m\s+in\b/,
  /\bcount\s+me\s+in\b/,
  /\blet'?s\s+(do|go|proceed)\b/,
  /\bgo\s+ahead\b/,
  /\b(ok|okay|okk|okie|alright|all\s+right)\b/,
  /\b(perfect|great|done|fine)\b[.!]?\s*$/,
  /\b(on\s+board|onboard|interested)\b/,
  /\bi\s+can\s+do\s+(it|this|that)\b/,
  /\bwill\s+do\b/,
  /\blooking\s+forward\b/,
  /(👍|✅|🙌|🤝|👌|💯|🥳|😍)/u,
];

// Hedges: the creator hasn't made up their mind.
const HEDGE = [
  /\bnot\s+(so\s+)?sure\b/,
  /\bunsure\b/,
  /\b(maybe|perhaps|possibly)\b/,
  /\blet\s+me\s+(think|check|see|get\s+back)\b/,
  /\b(i'?ll|i\s+will|will)\s+(think|get\s+back|let\s+you\s+know|revert|confirm\s+later)\b/,
  /\b(it\s+)?depends\b/,
  /\bnot\s+yet\b/,
  /\bthinking\s+about\s+it\b/,
];

const WANTS_MORE = [
  /\b(too|very|bit|little)\s+low\b/,
  /\b(more|higher|better|increase|bump|raise|revise|improve)\b[^.?!]{0,25}\b(fee|rate|pay|payment|offer|amount|budget|compensation|number)\b/,
  /\b(fee|rate|pay|payment|offer|amount|budget|compensation)\b[^.?!]{0,25}\b(higher|more|increase|revised|improved|better)\b/,
  /\b(negotiate|negotiable|negotiation|counter)\b/,
  /\b(double|triple)\s+(that|it|the)\b/,
  /\bpay\s+(me\s+)?more\b/,
  /\bcan\s+you\s+do\s+better\b/,
  /\bworth\s+more\b/,
];

// Words after a number that mean it is not money.
const NOT_MONEY_AFTER =
  /^\s*(\+\s*)?(followers?|subscribers?|subs|views?|likes?|audience|fans|reach|impressions|people|accounts|members|reels?|stories|story|posts?|videos?|days?|hours?|hrs?|weeks?|months?|years?|yrs?|mins?|minutes?|%|percent|am|pm|st|nd|rd|th|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|times|x\b|k\s+followers|k\s+subscribers)/i;
// Context before a number that means it's someone else's offer or not an ask.
const OTHER_OFFER_BEFORE =
  /(offered|offering|offer\s+of|paying\s+me|pays\s+me|paid\s+me|other\s+brands?|another\s+brand|competitor|last\s+(brand|campaign|collab)|others\s+pay|they\s+pay|got\s+an\s+offer|usually\s+get|normally\s+get|market\s+rate\s+is|have\s+an\s+offer|received)(?:(?!\b(?:so|but|and|need|want|charge|my|i)\b)[^.?!,;]){0,30}$/i;
const ASK_BEFORE =
  /(need|want|charge|charging|rate|fee|quote|ask|asking|expect|for|at|do\s+it|can\s+do|would\s+do|budget|pay\s+me|make\s+it|how\s+about|what\s+about|settle|accept|is|be|of|around|minimum|min|least|final)\s*(is|of|at|for)?\s*(₹|rs\.?|inr)?\s*$/i;

interface MoneyCandidate {
  value: number;
  index: number;
  ask: boolean;
  currency: boolean;
}

export function extractFees(text: string): MoneyCandidate[] {
  const out: MoneyCandidate[] = [];
  const re =
    /(₹|rs\.?\s*|inr\s*|rupees\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k\b|thousand\b|lakhs?\b|lacs?\b|l\b)?(\s*(?:\/-|rupees|rs\b|inr\b))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const [full, cur, numStr, unit, curAfter] = m;
    const before = text.slice(Math.max(0, m.index - 45), m.index);
    const after = text.slice(m.index + full.length, m.index + full.length + 25);
    // part of a date, phone number, handle, or ID (e.g. 2026-12-15, INV-001, 15/12)
    const prevChar = text[m.index - 1] ?? "";
    const nextChar = text[m.index + full.length] ?? "";
    if (/[-/:@#_a-z]/i.test(prevChar) && !cur) continue;
    if (/^[-/:]\d/.test(text.slice(m.index + full.length, m.index + full.length + 2))) continue;
    if (/\d/.test(nextChar)) continue;
    const value = Number(numStr.replace(/,/g, "")) * unitMultiplier(unit?.trim());
    const currency = Boolean(cur || curAfter || unit);
    if (!unit && NOT_MONEY_AFTER.test(after)) continue;
    if (unit && /^\s*\+?\s*(followers?|subscribers?|subs|views?|audience|fans|reach|impressions|people|likes?|accounts|members)/i.test(after)) continue;
    if (!currency && value < 1000) continue; // "1 reel", "2 stories", "3 days"
    if (!currency && value >= 1900 && value <= 2100 && Number.isInteger(value)) continue; // years
    if (value < 100 || value > 10000000) continue;
    if (OTHER_OFFER_BEFORE.test(before)) continue;
    out.push({ value: Math.round(value), index: m.index, ask: ASK_BEFORE.test(before), currency });
  }
  return out;
}

function anyMatch(patterns: RegExp[], text: string): boolean {
  return patterns.some((p) => p.test(text));
}

export function interpretRules(raw: string): Interpretation {
  const notes: string[] = [];
  const text = raw
    .replace(/\r/g, "")
    // drop quoted previous emails ("> ..." lines, "On ... wrote:")
    .split("\n")
    .filter((l) => !l.trim().startsWith(">"))
    .join("\n")
    .split(/\n\s*on .{0,120}wrote:\s*\n/i)[0]
    .replace(/[’‘]/g, "'")
    .trim();
  const lower = text.toLowerCase();

  const opt_out = anyMatch(OPT_OUT, lower);

  const extra_asks: ExtraAsk[] = [];
  if (anyMatch(EXCLUSIVITY, lower)) extra_asks.push("exclusivity");
  if (anyMatch(AD_USAGE, lower)) extra_asks.push("ad_usage");

  let cleaned = lower;
  for (const p of POSITIVE_NEGATIONS) cleaned = cleaned.replace(p, " ");
  const declines = anyMatch(DECLINE, cleaned);
  // Remove decline phrases before testing for acceptance ("not interested" contains "interested")
  let forAccept = cleaned;
  for (const p of DECLINE) forAccept = forAccept.replace(new RegExp(p.source, "g"), " ");
  for (const p of HEDGE) forAccept = forAccept.replace(new RegExp(p.source, "g"), " ");
  const hedges = anyMatch(HEDGE, cleaned);
  const eager = /\b(can'?t|cannot|can\s+not)\s+wait\b/.test(lower);
  const accepts = (anyMatch(ACCEPT, forAccept) || eager) && !hedges;
  if (hedges) notes.push("Reply hedges (e.g. 'maybe', 'not sure'); not treated as a yes.");
  const wants_more = anyMatch(WANTS_MORE, lower);

  const fees = extractFees(text);
  let fee: number | null = null;
  if (fees.length) {
    const asks = fees.filter((f) => f.ask);
    const pool = asks.length ? asks : fees;
    fee = pool[pool.length - 1].value; // the last stated ask is usually the final position
    if (fees.length > 1) notes.push(`Several amounts mentioned (${fees.map((f) => f.value).join(", ")}); using ${fee}.`);
  }

  return { opt_out, accepts, declines, fee, wants_more, extra_asks, source: "rules", notes };
}

/** True when the reply gives the engine nothing it can act on. */
export function isUnclear(i: Interpretation): boolean {
  if (i.opt_out || i.extra_asks.length) return false;
  if (i.fee !== null) return false;
  if (i.accepts && !i.declines && !i.wants_more) return false;
  if (i.declines && !i.accepts && !i.wants_more) return false;
  return true;
}
