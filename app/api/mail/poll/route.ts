import { handle } from "@/lib/http";
import { pollInbox } from "@/lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Check the connected inbox for creator replies and run due timers. Called by a scheduled job and by the open console. */
export async function GET() {
  return handle(async () => ({ ok: true, ...(await pollInbox()) }));
}
export const POST = GET;
