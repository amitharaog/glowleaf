import { describe, expect, it } from "vitest";
import { readWorkbook, validateRoster, UnreadableFileError } from "@/lib/roster";
import { makeXlsx, roster, CREATOR_HEADERS, INVITE_HEADERS } from "./helpers";

const validate = (sheets: Record<string, unknown[][]>) => validateRoster(readWorkbook(makeXlsx(sheets)));

describe("roster validation", () => {
  it("accepts the template", () => {
    const r = validate({
      Creators: [CREATOR_HEADERS, ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]],
      Invitations: [INVITE_HEADERS, ["INV-001", "C001", "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]],
    });
    expect(r.ok).toBe(true);
    expect(r.roster!.invitations[0].post_deadline).toBe("2026-12-15");
  });

  it("missing sheet", () => {
    const r = validate({ Creators: roster().Creators });
    expect(r.ok).toBe(false);
    expect(r.problems[0].message).toMatch(/Invitations sheet is missing/);
  });

  it("invitation for unknown creator", () => {
    const s = roster(2);
    s.Invitations[2][1] = "C999";
    const r = validate(s);
    expect(r.ok).toBe(false);
    expect(r.problems.map((p) => p.message).join()).toMatch(/C999, who is not on the Creators sheet/);
    expect(r.manager_emails).toEqual(["manager@example.com"]);
  });

  it("creator with no email", () => {
    const s = roster(2);
    s.Creators[1][2] = "";
    const r = validate(s);
    expect(r.ok).toBe(false);
    expect(r.problems.map((p) => p.message).join()).toMatch(/C001 \(Creator 1\) has no email/);
  });

  it("invitation with no manager email", () => {
    const s = roster(2);
    s.Invitations[1][5] = "";
    const r = validate(s);
    expect(r.ok).toBe(false);
    expect(r.problems.map((p) => p.message).join()).toMatch(/INV-001 has no manager email/);
  });

  it("bad fees, duplicates, bad dates", () => {
    const s = roster(3);
    s.Creators[1][5] = 5000; // max < standard
    s.Creators[2][4] = "abc";
    s.Invitations[3][0] = "INV-001";
    s.Invitations[2][4] = "someday";
    const msgs = validate(s).problems.map((p) => p.message).join("\n");
    expect(msgs).toMatch(/lower than the standard_fee/);
    expect(msgs).toMatch(/invalid standard_fee/);
    expect(msgs).toMatch(/INV-001 appears more than once/);
    expect(msgs).toMatch(/not a date/);
  });

  it("empty invitations sheet", () => {
    const r = validate({ Creators: roster().Creators, Invitations: [INVITE_HEADERS] });
    expect(r.ok).toBe(false);
  });

  it("garbage file", () => {
    let ok = true;
    try {
      ok = validateRoster(readWorkbook(Buffer.from([0, 1, 2, 3, 255, 254]))).ok;
    } catch (e) {
      expect(e).toBeInstanceOf(UnreadableFileError);
      ok = false;
    }
    expect(ok).toBe(false);
  });

  it("tolerates fee strings and case/spacing in headers", () => {
    const r = validate({
      "creators ": [["Creator ID", "Name", "Email", "Niche", "Standard Fee", "Max Fee"], ["C001", "A", "a@example.com", "x", "₹10,000", "14k"]],
      INVITATIONS: [["Invite ID", "Creator ID", "Campaign", "Deliverables", "Post Deadline", "Manager Email"], ["INV-001", "c001", "X", "1 reel", "15/12/2026", "m@example.com"]],
    });
    expect(r.ok).toBe(true);
    expect(r.roster!.creators[0].max_fee).toBe(14000);
    expect(r.roster!.invitations[0].post_deadline).toBe("2026-12-15");
  });
});
