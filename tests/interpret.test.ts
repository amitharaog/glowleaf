import { describe, expect, it } from "vitest";
import { interpretRules, isUnclear, extractFees } from "@/lib/interpret";

const I = interpretRules;

describe("fee extraction", () => {
  it.each([
    ["Can you do 12000?", 12000],
    ["I'd need ₹15,000 for this", 15000],
    ["My rate is 18k", 18000],
    ["Rs. 20,000/- please", 20000],
    ["would do it for 1.5 lakh", 150000],
    ["INR 16000 works", 16000],
    ["I charge 14,500 for a reel", 14500],
  ])("%s -> %d", (t, v) => expect(I(t).fee).toBe(v));

  it.each([
    "I have 50k followers and would love to join!",
    "Yes! I can post by 2026-12-15.",
    "Sure, 1 reel and 2 stories is fine",
    "Happy to do it, re INV-001",
    "I have 100k+ followers",
    "Yes, will post on 15 Dec",
  ])("ignores non-money numbers: %s", (t) => expect(I(t).fee).toBeNull());

  it("ignores other brands' offers but keeps the ask", () => {
    expect(I("Another brand offered me 25000, so I need 18000").fee).toBe(18000);
    expect(extractFees("Another brand offered me 25000.").length).toBe(0);
  });
});

describe("intent", () => {
  it.each([
    "Yes, I'm in!",
    "Sounds good, count me in",
    "Sure, happy to do it",
    "No problem, let's do it",
    "Okay",
    "Absolutely, can't wait!",
    "Deal.",
  ])("accept: %s", (t) => {
    const r = I(t);
    expect(r.accepts).toBe(true);
    expect(r.declines).toBe(false);
    expect(isUnclear(r)).toBe(false);
  });

  it.each([
    "No thanks",
    "Not interested, sorry",
    "I'll have to pass on this one",
    "Sorry, I'm fully booked this month",
    "I can't take this up right now",
    "Unfortunately I am unavailable",
    "nope",
  ])("decline: %s", (t) => {
    const r = I(t);
    expect(r.declines).toBe(true);
    expect(r.accepts).toBe(false);
  });

  it.each([
    "Maybe, let me think about it",
    "What's the product exactly?",
    "Hmm",
    "Can you pay more?",
    "Interesting... depends",
  ])("unclear: %s", (t) => expect(isUnclear(I(t))).toBe(true));

  it.each([
    "Please stop emailing me",
    "Don't email me again",
    "Unsubscribe",
    "Remove me from your list",
    "Not interested. Do not contact me again.",
  ])("opt-out: %s", (t) => expect(I(t).opt_out).toBe(true));

  it.each([
    ["Yes, but I'd want exclusivity for 3 months", ["exclusivity"]],
    ["Happy to, can you confirm you won't reuse my content in ads?", ["ad_usage"]],
    ["Sure, usage rights would be extra though", ["ad_usage"]],
    ["Yes. Do you plan to run it as paid ads? I'd want exclusivity too", ["exclusivity", "ad_usage"]],
    ["Can you whitelist my handle for paid media?", ["ad_usage"]],
  ])("extra asks: %s", (t, asks) => expect(I(t as string).extra_asks.sort()).toEqual((asks as string[]).sort()));

  it("no extra asks in a plain yes", () => expect(I("Yes, I'll post the reel and stories").extra_asks).toEqual([]));
});

describe("exploratory-testing fixes", () => {
  it.each(["Can't wait to do this!", "👍", "count me in 🙌", "Looking forward to it"])("reads as a yes: %s", (t) => {
    const r = I(t);
    expect(r.accepts && !r.declines).toBe(true);
  });
  it("👎 reads as a no", () => expect(I("👎").declines).toBe(true));
});
