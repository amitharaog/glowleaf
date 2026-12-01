import * as XLSX from "xlsx";

export const CREATOR_HEADERS = ["creator_id", "name", "email", "niche", "standard_fee", "max_fee"];
export const INVITE_HEADERS = ["invite_id", "creator_id", "campaign", "deliverables", "post_deadline", "manager_email"];

export function makeXlsx(sheets: Record<string, unknown[][]>): Buffer {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export function roster(n = 4) {
  const creators: unknown[][] = [CREATOR_HEADERS];
  const invites: unknown[][] = [INVITE_HEADERS];
  for (let i = 1; i <= n; i++) {
    const id = `C00${i}`;
    creators.push([id, `Creator ${i}`, `creator${i}@example.com`, "Skincare", 10000, 14000]);
    invites.push([`INV-00${i}`, id, "Glow Serum Launch", "1 Reel and 2 Stories", "2027-12-15", "manager@example.com"]);
  }
  return { Creators: creators, Invitations: invites };
}
