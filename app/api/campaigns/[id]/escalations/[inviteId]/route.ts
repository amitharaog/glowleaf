import { handle, readJsonBody } from "@/lib/http";
import { decideEscalation } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Manager decision on an escalated invitation: {"decision": "approve", "fee": 12000, "note": "..."} or {"decision": "decline"}. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; inviteId: string }> }) {
  const { id, inviteId } = await params;
  return handle(async () => decideEscalation(id, inviteId, await readJsonBody(req)));
}
