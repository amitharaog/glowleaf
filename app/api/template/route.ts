import * as XLSX from "xlsx";

export const dynamic = "force-dynamic";

/** Download a roster template. ?demo=1 adds sample creators and a Replies sheet for a one-shot test run. */
export async function GET(req: Request) {
  const demo = new URL(req.url).searchParams.get("demo") === "1";
  const wb = XLSX.utils.book_new();
  const creators: (string | number)[][] = [["creator_id", "name", "email", "niche", "standard_fee", "max_fee"]];
  const invites: string[][] = [["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"]];
  const people = demo
    ? [
        ["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000],
        ["C002", "Arjun Mehta", "arjun.mehta@example.com", "Men's grooming", 8000, 11000],
        ["C003", "Sana Sheikh", "sana.sheikh@example.com", "Beauty", 12000, 15000],
        ["C004", "Meera Iyer", "meera.iyer@example.com", "Wellness", 9000, 12000],
        ["C005", "Kabir Rao", "kabir.rao@example.com", "Lifestyle", 7000, 9000],
        ["C006", "Tara Nair", "tara.nair@example.com", "Skincare", 11000, 13000],
      ]
    : [["C001", "Riya Kapoor", "riya.kapoor@example.com", "Skincare", 10000, 14000]];
  people.forEach((p, i) => {
    creators.push(p);
    invites.push([`INV-00${i + 1}`, String(p[0]), "Glow Serum Launch", "1 Reel and 2 Stories", "2026-12-15", "manager@example.com"]);
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(creators), "Creators");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(invites), "Invitations");
  if (demo) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["invite_id", "reply"],
        ["INV-001", "Love Glowleaf! Could you do 12000?"],
        ["INV-002", "Sorry, not interested in paid collabs right now."],
        ["INV-004", "Happy to do it, but I'd need exclusivity terms and to know if you'll use it in ads."],
        ["INV-005", "I have 80k followers and another brand offered me 15k. I'd need 14000."],
        ["INV-005", "Still 14000, that's my final."],
        ["INV-006", "Hmm, maybe?"],
        ["INV-006", "Yes, 11000 works for me!"],
      ]),
      "Replies",
    );
  }
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${demo ? "Glowleaf_Demo_Roster" : "Glowleaf_Input_Template"}.xlsx"`,
    },
  });
}
