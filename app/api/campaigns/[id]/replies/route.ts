import { handle, readJsonBody } from "@/lib/http";
import { receiveReply } from "@/lib/service";

export const dynamic = "force-dynamic";

/** A creator's reply: {"invite_id": "INV-001", "body": "Yes, happy to!"} */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(async () => {
    const b = await readJsonBody(req);
    return receiveReply({
      campaignId: id,
      inviteId: String(b.invite_id ?? b.inviteId ?? ""),
      subject: typeof b.subject === "string" ? b.subject : undefined,
      body: String(b.body ?? b.reply ?? b.message ?? b.text ?? ""),
      from: typeof b.from === "string" ? b.from : undefined,
    });
  });
}
