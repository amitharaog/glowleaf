import { describe, expect, it } from "vitest";
import { ensureShowcase, inviteForCard } from "@/lib/showcase";

describe("showcase campaign behind the landing cards", () => {
  it("each card's conversation matches the status shown on the card", async () => {
    const c = await ensureShowcase(Date.now());
    const by = (card: string) => c.invites.find((i) => i.invite_id === inviteForCard(card))!;
    expect([by("c01").status, by("c01").agreed_fee]).toEqual(["CONFIRMED", 12000]);
    expect(by("c02").status).toBe("INVITED");
    expect([by("c03").status, by("c03").current_offer]).toEqual(["COUNTER_OFFERED", 9000]);
    expect(by("c04").status).toBe("ESCALATED");
    expect([by("c05").status, by("c05").agreed_fee]).toEqual(["CONFIRMED", 14000]);
    expect([by("c06").status, by("c06").reminded]).toEqual(["INVITED", true]);
    expect(by("c08").status).toBe("AWAITING_CLARIFICATION");
    expect(by("c10").status).toBe("DECLINED");
    expect(inviteForCard("nope")).toBeNull();
  });
});
