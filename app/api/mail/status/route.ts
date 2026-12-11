import { json } from "@/lib/http";
import { mailStatus } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ ok: true, ...(await mailStatus()) });
}
