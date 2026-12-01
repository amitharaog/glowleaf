import { HttpError, loadCampaign, toCsv } from "@/lib/service";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Results as CSV, one row per invitation. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const c = await loadCampaign(id);
    return new Response(toCsv(c), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="glowleaf-${c.id}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, error: e.message }, e.status);
    return json({ ok: false, error: "Something went wrong." }, 500);
  }
}
