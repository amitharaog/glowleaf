// Reads the uploaded roster (Excel workbook or JSON) and validates it.
// Pure processing: no AI, no emails. If anything is wrong the campaign never starts.

import * as XLSX from "xlsx";
import type { Creator, Invitation, Roster, ScriptedReply, ValidationProblem } from "./types";
import { parseFeeCell } from "./money";

type Rec = Record<string, unknown>;

export interface RawRoster {
  creators: Rec[] | null; // null = sheet missing
  invitations: Rec[] | null;
  replies: Rec[] | null; // optional sheet
  creatorsRowOffset: number; // excel row number of the first data row
  invitationsRowOffset: number;
}

export interface RosterResult {
  ok: boolean;
  roster: Roster | null;
  problems: ValidationProblem[];
  warnings: string[];
  manager_emails: string[]; // valid manager emails we found, so we can tell them what's wrong
}

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;
export const isEmail = (s: string) => EMAIL_RE.test(s.trim());

function norm(h: unknown): string {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// Accepted header spellings for each field (after normalisation).
const CREATOR_FIELDS: Record<keyof Creator, string[]> = {
  creator_id: ["creator_id", "creatorid", "id", "creator_code"],
  name: ["name", "creator_name", "full_name"],
  email: ["email", "creator_email", "email_id", "email_address", "e_mail"],
  niche: ["niche", "category"],
  standard_fee: ["standard_fee", "standard_fee_inr", "standard_fee_rs", "fee", "standard_rate", "base_fee"],
  max_fee: ["max_fee", "max_fee_inr", "maximum_fee", "max_approved_fee", "approved_max_fee", "max_rate", "maximum_approved_fee"],
};

const INVITATION_FIELDS: Record<keyof Invitation, string[]> = {
  invite_id: ["invite_id", "inviteid", "invitation_id", "id"],
  creator_id: ["creator_id", "creatorid", "creator"],
  campaign: ["campaign", "campaign_name"],
  product: ["product", "product_name"],
  deliverables: ["deliverables", "deliverable", "expected_deliverables"],
  post_deadline: ["post_deadline", "posting_deadline", "deadline"],
  manager_email: ["manager_email", "brand_manager_email", "report_to", "manager"],
};

const REPLY_FIELDS = {
  invite_id: ["invite_id", "inviteid", "invitation_id", "id"],
  body: ["reply", "body", "message", "reply_text", "response", "text"],
};

function pick(rec: Rec, aliases: string[]): unknown {
  for (const a of aliases) if (a in rec) return rec[a];
  return undefined;
}

function str(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (v instanceof Date) return v.toISOString();
  return String(v).trim();
}

function hasAnyHeader(rows: Rec[], headers: string[], aliases: string[]): boolean {
  return aliases.some((a) => headers.includes(a)) || rows.some((r) => aliases.some((a) => a in r));
}

// ---------- workbook -> raw records ----------

function sheetRecords(ws: XLSX.WorkSheet): { rows: Rec[]; headers: string[]; firstDataRow: number } {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "", blankrows: false });
  // header = first non-empty row
  let h = 0;
  while (h < matrix.length && matrix[h].every((c) => str(c) === "")) h++;
  if (h >= matrix.length) return { rows: [], headers: [], firstDataRow: 2 };
  const headers = matrix[h].map(norm);
  const rows: Rec[] = [];
  for (let i = h + 1; i < matrix.length; i++) {
    const cells = matrix[i];
    if (cells.every((c) => str(c) === "")) continue;
    const rec: Rec = { __row: i + 1 };
    headers.forEach((k, j) => {
      if (k) rec[k] = cells[j];
    });
    rows.push(rec);
  }
  return { rows, headers, firstDataRow: h + 2 };
}

function findSheet(wb: XLSX.WorkBook, test: (n: string) => boolean): XLSX.WorkSheet | null {
  const name = wb.SheetNames.find((n) => test(norm(n)));
  return name ? wb.Sheets[name] : null;
}

export class UnreadableFileError extends Error {}

export function readWorkbook(buf: Buffer | Uint8Array): RawRoster & { headers: { creators: string[]; invitations: string[] } } {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellDates: true });
  } catch {
    throw new UnreadableFileError("The file could not be read as an Excel workbook (.xlsx). Please upload the Glowleaf roster template.");
  }
  if (!wb.SheetNames.length) throw new UnreadableFileError("The workbook has no sheets.");
  const cs = findSheet(wb, (n) => n.includes("creator") || n === "roster");
  const is = findSheet(wb, (n) => n.includes("invit"));
  const rs = findSheet(wb, (n) => n.includes("repl") || n.includes("respons"));
  const c = cs ? sheetRecords(cs) : null;
  const i = is ? sheetRecords(is) : null;
  const r = rs ? sheetRecords(rs) : null;
  return {
    creators: c ? c.rows : null,
    invitations: i ? i.rows : null,
    replies: r ? r.rows : null,
    creatorsRowOffset: c?.firstDataRow ?? 2,
    invitationsRowOffset: i?.firstDataRow ?? 2,
    headers: { creators: c?.headers ?? [], invitations: i?.headers ?? [] },
  };
}

/** JSON body: { creators: [...], invitations: [...], replies?: [...] } with template column names. */
export function readJson(body: unknown): RawRoster & { headers: { creators: string[]; invitations: string[] } } {
  const b = (body && typeof body === "object" ? body : {}) as Rec;
  const get = (keys: string[]) => {
    for (const k of Object.keys(b)) if (keys.includes(norm(k))) return b[k];
    return undefined;
  };
  const toRecs = (v: unknown): Rec[] | null => {
    if (!Array.isArray(v)) return null;
    return v
      .filter((x) => x && typeof x === "object")
      .map((x, idx) => {
        const rec: Rec = { __row: idx + 2 };
        for (const [k, val] of Object.entries(x as Rec)) rec[norm(k)] = val;
        return rec;
      });
  };
  const creators = toRecs(get(["creators", "creator", "creator_list", "roster"]));
  const invitations = toRecs(get(["invitations", "invitation", "invites"]));
  const replies = toRecs(get(["replies", "responses"]));
  return {
    creators,
    invitations,
    replies,
    creatorsRowOffset: 2,
    invitationsRowOffset: 2,
    headers: {
      creators: creators?.[0] ? Object.keys(creators[0]) : [],
      invitations: invitations?.[0] ? Object.keys(invitations[0]) : [],
    },
  };
}

// ---------- validation ----------

function normaliseDate(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) {
    // SheetJS dates can land a few hours off midnight; round to the nearest day.
    const d = new Date(v.getTime() + 12 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = str(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // DD/MM/YYYY (India)
  if (m) return valid(+m[3], +m[2], +m[1]);
  const t = Date.parse(s);
  if (!isNaN(t)) return new Date(t + 12 * 3600 * 1000).toISOString().slice(0, 10);
  return null;

  function valid(y: number, mo: number, d: number): string | null {
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt.toISOString().slice(0, 10);
  }
}

export function validateRoster(raw: RawRoster & { headers: { creators: string[]; invitations: string[] } }): RosterResult {
  const problems: ValidationProblem[] = [];
  const warnings: string[] = [];
  const P = (sheet: string, row: number | null, field: string | null, message: string) =>
    problems.push({ sheet, row, field, message });

  // Manager emails we can use to report problems, even if the file is broken.
  const managerEmails = new Set<string>();
  for (const r of raw.invitations ?? []) {
    const e = str(pick(r, INVITATION_FIELDS.manager_email));
    if (isEmail(e)) managerEmails.add(e.toLowerCase());
  }

  if (raw.creators === null) P("Creators", null, null, "The Creators sheet is missing.");
  if (raw.invitations === null) P("Invitations", null, null, "The Invitations sheet is missing.");
  if (raw.creators === null || raw.invitations === null) {
    return { ok: false, roster: null, problems, warnings, manager_emails: [...managerEmails] };
  }

  // Required columns
  const requiredCreator: (keyof Creator)[] = ["creator_id", "email", "standard_fee", "max_fee"];
  for (const f of requiredCreator)
    if (!hasAnyHeader(raw.creators, raw.headers.creators, CREATOR_FIELDS[f]))
      P("Creators", null, f, `The Creators sheet has no "${f}" column.`);
  const requiredInv: (keyof Invitation)[] = ["invite_id", "creator_id", "deliverables", "post_deadline", "manager_email"];
  for (const f of requiredInv)
    if (!hasAnyHeader(raw.invitations, raw.headers.invitations, INVITATION_FIELDS[f]))
      P("Invitations", null, f, `The Invitations sheet has no "${f}" column.`);
  if (problems.length) return { ok: false, roster: null, problems, warnings, manager_emails: [...managerEmails] };

  if (raw.creators.length === 0) P("Creators", null, null, "The Creators sheet has no creators listed.");
  if (raw.invitations.length === 0) P("Invitations", null, null, "The Invitations sheet has no invitations listed.");

  // Creators
  const creators: Creator[] = [];
  const byId = new Map<string, Creator>();
  for (const r of raw.creators) {
    const row = Number(r.__row) || null;
    const id = str(pick(r, CREATOR_FIELDS.creator_id));
    const name = str(pick(r, CREATOR_FIELDS.name));
    const email = str(pick(r, CREATOR_FIELDS.email));
    const niche = str(pick(r, CREATOR_FIELDS.niche));
    const stdRaw = pick(r, CREATOR_FIELDS.standard_fee);
    const maxRaw = pick(r, CREATOR_FIELDS.max_fee);
    const std = parseFeeCell(stdRaw);
    const max = parseFeeCell(maxRaw);
    const who = id ? `Creator ${id}` : `Creator on row ${row}`;
    let bad = false;
    if (!id) { P("Creators", row, "creator_id", `${who} has no creator_id.`); bad = true; }
    else if (byId.has(id.toUpperCase())) { P("Creators", row, "creator_id", `Creator ID ${id} appears more than once.`); bad = true; }
    if (!email) { P("Creators", row, "email", `${who}${name ? ` (${name})` : ""} has no email address.`); bad = true; }
    else if (!isEmail(email)) { P("Creators", row, "email", `${who} has an invalid email address: "${email}".`); bad = true; }
    if (str(stdRaw) === "") { P("Creators", row, "standard_fee", `${who} has no standard_fee.`); bad = true; }
    else if (std === null || std <= 0) { P("Creators", row, "standard_fee", `${who} has an invalid standard_fee: "${str(stdRaw)}".`); bad = true; }
    if (str(maxRaw) === "") { P("Creators", row, "max_fee", `${who} has no max_fee.`); bad = true; }
    else if (max === null || max <= 0) { P("Creators", row, "max_fee", `${who} has an invalid max_fee: "${str(maxRaw)}".`); bad = true; }
    if (std !== null && max !== null && std > 0 && max > 0 && max < std) {
      P("Creators", row, "max_fee", `${who} has a max_fee (${max}) lower than the standard_fee (${std}).`);
      bad = true;
    }
    if (!name && id) warnings.push(`${who} has no name; emails will greet them generically.`);
    if (!bad) {
      const c: Creator = { creator_id: id, name, email, niche, standard_fee: std!, max_fee: max! };
      creators.push(c);
      byId.set(id.toUpperCase(), c);
    } else if (id && !byId.has(id.toUpperCase())) {
      // keep a placeholder so invitations referencing it don't also say "not on the list"
      byId.set(id.toUpperCase(), null as unknown as Creator);
    }
  }

  // Invitations
  const invitations: Invitation[] = [];
  const seenInv = new Set<string>();
  const seenCreatorInCampaign = new Set<string>();
  for (const r of raw.invitations) {
    const row = Number(r.__row) || null;
    const inv: Invitation = {
      invite_id: str(pick(r, INVITATION_FIELDS.invite_id)),
      creator_id: str(pick(r, INVITATION_FIELDS.creator_id)),
      campaign: str(pick(r, INVITATION_FIELDS.campaign)),
      product: str(pick(r, INVITATION_FIELDS.product)),
      deliverables: str(pick(r, INVITATION_FIELDS.deliverables)),
      post_deadline: "",
      manager_email: str(pick(r, INVITATION_FIELDS.manager_email)),
    };
    const who = inv.invite_id ? `Invitation ${inv.invite_id}` : `Invitation on row ${row}`;
    let bad = false;
    if (!inv.invite_id) { P("Invitations", row, "invite_id", `${who} has no invite_id.`); bad = true; }
    else if (seenInv.has(inv.invite_id.toUpperCase())) { P("Invitations", row, "invite_id", `Invite ID ${inv.invite_id} appears more than once.`); bad = true; }
    if (inv.invite_id) seenInv.add(inv.invite_id.toUpperCase());
    if (!inv.creator_id) { P("Invitations", row, "creator_id", `${who} has no creator_id.`); bad = true; }
    else if (!byId.has(inv.creator_id.toUpperCase())) {
      P("Invitations", row, "creator_id", `${who} is for creator ${inv.creator_id}, who is not on the Creators sheet.`);
      bad = true;
    } else if (byId.get(inv.creator_id.toUpperCase()) === null) {
      P("Invitations", row, "creator_id", `${who} is for creator ${inv.creator_id}, whose details on the Creators sheet are invalid (see above).`);
      bad = true;
    }
    if (!inv.manager_email) { P("Invitations", row, "manager_email", `${who} has no manager email.`); bad = true; }
    else if (!isEmail(inv.manager_email)) { P("Invitations", row, "manager_email", `${who} has an invalid manager email: "${inv.manager_email}".`); bad = true; }
    if (!inv.campaign) { P("Invitations", row, "campaign", `${who} has no campaign.`); bad = true; }
    if (!inv.deliverables) { P("Invitations", row, "deliverables", `${who} has no deliverables.`); bad = true; }
    const rawDeadline = pick(r, INVITATION_FIELDS.post_deadline);
    const deadline = normaliseDate(rawDeadline);
    if (str(rawDeadline) === "") { P("Invitations", row, "post_deadline", `${who} has no post_deadline.`); bad = true; }
    else if (!deadline) { P("Invitations", row, "post_deadline", `${who} has a post_deadline that is not a date: "${str(rawDeadline)}".`); bad = true; }
    else inv.post_deadline = deadline;
    if (deadline && deadline < new Date().toISOString().slice(0, 10))
      warnings.push(`${who} has a posting deadline in the past (${deadline}).`);
    const key = `${inv.creator_id.toUpperCase()}|${inv.campaign.toLowerCase()}`;
    if (inv.creator_id && seenCreatorInCampaign.has(key))
      warnings.push(`${who}: creator ${inv.creator_id} is invited more than once to "${inv.campaign}".`);
    seenCreatorInCampaign.add(key);
    if (!bad) invitations.push(inv);
  }

  // Optional scripted replies (for one-shot test runs)
  const replies: ScriptedReply[] = [];
  for (const r of raw.replies ?? []) {
    const id = str(pick(r, REPLY_FIELDS.invite_id));
    if (!id) continue;
    if (!seenInv.has(id.toUpperCase())) {
      P("Replies", Number(r.__row) || null, "invite_id", `Reply for ${id}, which is not on the Invitations sheet.`);
      continue;
    }
    replies.push({ invite_id: id, body: str(pick(r, REPLY_FIELDS.body)) });
  }

  if (problems.length) return { ok: false, roster: null, problems, warnings, manager_emails: [...managerEmails] };
  return { ok: true, roster: { creators, invitations, replies }, problems, warnings, manager_emails: [...managerEmails] };
}

export function problemsToText(problems: ValidationProblem[]): string {
  return problems
    .map((p) => `- ${p.sheet}${p.row ? ` sheet, row ${p.row}` : " sheet"}: ${p.message}`)
    .join("\n");
}
