import { HttpError, loadCampaign } from "@/lib/service";
import { isFinal, summaryLines } from "@/lib/engine";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Plain-text summary (one line per invitation). 409 while invitations are still open. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const c = await loadCampaign(id);
    if (!c.invites.every(isFinal)) {
      return json({ ok: false, error: "Not all invitations are settled yet.", open: c.invites.filter((i) => !isFinal(i)).map((i) => i.invite_id) }, 409);
    }
    return new Response(summaryLines(c).join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, error: e.message }, e.status);
    return json({ ok: false, error: "Something went wrong." }, 500);
  }
}
