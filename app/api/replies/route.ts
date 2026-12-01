import { handle, readJsonBody } from "@/lib/http";
import { receiveReply } from "@/lib/service";

export const dynamic = "force-dynamic";

/** A creator's reply without a campaign id: routed to the latest campaign containing the invite. */
export async function POST(req: Request) {
  return handle(async () => {
    const b = await readJsonBody(req);
    return receiveReply({
      campaignId: typeof b.campaign_id === "string" && b.campaign_id ? b.campaign_id : undefined,
      inviteId: String(b.invite_id ?? b.inviteId ?? ""),
      subject: typeof b.subject === "string" ? b.subject : undefined,
      body: String(b.body ?? b.reply ?? b.message ?? b.text ?? ""),
      from: typeof b.from === "string" ? b.from : undefined,
    });
  });
}
