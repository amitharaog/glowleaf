import { handle, readJsonBody } from "@/lib/http";
import { advance } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Move the campaign clock forward: {"minutes": 30} or {} / {"to_end": true} to settle everything. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(async () => {
    const b = await readJsonBody(req);
    const minutes = b.minutes === undefined || b.minutes === "" ? undefined : Number(b.minutes);
    return advance(id, { minutes, toEnd: b.to_end === true || b.to_end === "true" });
  });
}
