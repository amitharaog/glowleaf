import { handle } from "@/lib/http";
import { loadCampaign, view } from "@/lib/service";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(async () => ({ ok: true, ...view(await loadCampaign(id)) }));
}
