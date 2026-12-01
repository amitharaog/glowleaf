import { json } from "@/lib/http";
import { storageMode } from "@/lib/store";
import { aiEnabled } from "@/lib/ai";
import { smtpEnabled } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ ok: true, storage: storageMode(), ai_reader: aiEnabled(), real_email: smtpEnabled() });
}
