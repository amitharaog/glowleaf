import { json } from "@/lib/http";
import { storageMode } from "@/lib/store";
import { aiEnabled } from "@/lib/ai";
import { mailStatus } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET() {
  const mail = await mailStatus();
  return json({
    ok: true,
    storage: storageMode(),
    ai_reader: aiEnabled(),
    real_email: mail.mode !== "simulated",
    email_mode: mail.mode,
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null, // lets CI confirm the live site runs the repo's code
  });
}
