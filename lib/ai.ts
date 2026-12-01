// Optional AI second opinion for replies the rules can't read.
// Only used when ANTHROPIC_API_KEY is set AND the rule-based reader found the reply unclear.
// The AI only labels the reply; it cannot approve fees. Its output is checked before use.

import type { Interpretation } from "./types";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) && process.env.DISABLE_AI !== "1";
}

export async function interpretWithAI(reply: string, offer: number): Promise<Interpretation | null> {
  if (!aiEnabled()) return null;
  const prompt = `You label a creator's email reply to a paid collaboration offer of INR ${offer}.
Return ONLY a JSON object with these keys:
"accepts": true if they clearly agree to do the collaboration,
"declines": true if they clearly say no,
"fee": the fee in rupees THEY are asking for as an integer, or null (ignore follower counts and other brands' offers),
"wants_more": true if they want more money but give no number,
"opt_out": true if they ask not to be emailed again,
"exclusivity": true if they mention exclusivity,
"ad_usage": true if they mention using/reusing their content in ads or usage rights.
If the reply is ambiguous, set accepts and declines both false.

Reply:
"""${reply.slice(0, 4000)}"""`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY as string,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 200, messages: [{ role: "user", content: prompt }] }),
    });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = data.content?.find((c) => c.type === "text")?.text ?? "";
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    let fee: number | null = Number.isInteger(json.fee) && json.fee > 0 ? json.fee : null;
    // Guardrail: the fee must actually appear in the reply (as digits, or as "Nk").
    if (fee !== null) {
      const digits = reply.replace(/[,\s]/g, "");
      const k = fee % 1000 === 0 ? new RegExp(`\\b${fee / 1000}\\s*k\\b`, "i") : null;
      if (!digits.includes(String(fee)) && !(k && k.test(reply))) fee = null;
    }
    return {
      accepts: json.accepts === true,
      declines: json.declines === true,
      fee,
      wants_more: json.wants_more === true,
      opt_out: json.opt_out === true,
      extra_asks: [
        ...(json.exclusivity === true ? (["exclusivity"] as const) : []),
        ...(json.ad_usage === true ? (["ad_usage"] as const) : []),
      ],
      source: "ai",
      notes: ["Read by AI because the rule-based reader found the reply unclear."],
    };
  } catch {
    return null;
  }
}
