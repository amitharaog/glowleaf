// Shared types for the Glowleaf outreach engine.

export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";
export type OpenStatus = "INVITED" | "AWAITING_CLARIFICATION" | "COUNTER_OFFERED";
export type InviteStatus = OpenStatus | FinalStatus;

export const FINAL_STATUSES: FinalStatus[] = ["CONFIRMED", "DECLINED", "NO_RESPONSE", "ESCALATED"];

export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface Invitation {
  invite_id: string;
  creator_id: string;
  campaign: string;
  product: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
}

export interface ScriptedReply {
  invite_id: string;
  body: string; // empty string = creator stays silent at this step
}

export interface Roster {
  creators: Creator[];
  invitations: Invitation[];
  replies: ScriptedReply[];
}

export type EmailKind =
  | "invite"
  | "reminder"
  | "clarification"
  | "counter_offer"
  | "confirmation"
  | "decline"
  | "holding"
  | "escalation"
  | "summary"
  | "validation_error";

export interface Email {
  id: string;
  at: string; // ISO timestamp (campaign clock)
  to: string;
  subject: string;
  body: string;
  invite_id: string | null;
  kind: EmailKind;
  delivery: "simulated" | "sent" | "failed";
  delivery_note?: string;
}

export type ExtraAsk = "exclusivity" | "ad_usage";

export interface Interpretation {
  opt_out: boolean;
  accepts: boolean;
  declines: boolean;
  fee: number | null;
  wants_more: boolean;
  extra_asks: ExtraAsk[];
  source: "rules" | "ai";
  notes: string[];
}

export interface HistoryEntry {
  at: string;
  from: "system" | "creator";
  text: string;
  action?: string;
  interpretation?: Interpretation;
}

export interface InviteState {
  invite_id: string;
  creator_id: string;
  creator_name: string;
  creator_email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
  campaign: string;
  product: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;

  status: InviteStatus;
  current_offer: number;
  agreed_fee: number | null;
  counter_made: boolean;
  clarification_asked: boolean;
  reminded: boolean;
  replied: boolean;
  opted_out: boolean;
  awaiting_since: number; // campaign-clock ms when we last asked the creator something
  outcome_reason: string;
  manager_decision?: ManagerDecision | null;
  history: HistoryEntry[];
}

export interface Campaign {
  id: string;
  created_at: string; // real time ISO
  started_ms: number; // real ms at upload
  offset_ms: number; // simulated fast-forward added to real time
  file_name: string;
  invites: InviteState[];
  outbox: Email[];
  summary_sent: boolean;
  simulated?: boolean; // pretend replies (Replies sheet) or fast-forwarded: never sends real email
  completed_at: string | null;
}

export interface ValidationProblem {
  sheet: string;
  row: number | null; // Excel row number (1-based, header = 1) when applicable
  field: string | null;
  message: string;
}

export interface ManagerDecision {
  decision: "approved" | "declined";
  fee: number | null;
  note: string;
  at: string;
}
