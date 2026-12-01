import { handle } from "@/lib/http";
import { HttpError } from "@/lib/service";
import { ensureShowcase, inviteForCard } from "@/lib/showcase";

export const dynamic = "force-dynamic";

/** Resolve a landing-page creator card (?card=c01) to its conversation in the showcase campaign. */
export async function GET(req: Request) {
  return handle(async () => {
    const card = new URL(req.url).searchParams.get("card") ?? "";
    const invite = inviteForCard(card);
    if (card && !invite) throw new HttpError(404, `No showcase creator "${card}".`);
    const c = await ensureShowcase();
    return { ok: true, campaign_id: c.id, invite_id: invite };
  });
}
