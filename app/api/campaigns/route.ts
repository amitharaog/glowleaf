import { handle } from "@/lib/http";
import { readUpload } from "@/lib/http";
import { uploadRoster, view } from "@/lib/service";
import { listCampaigns } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Upload a roster (.xlsx as multipart field "file", raw bytes, or JSON) and start outreach. */
export async function POST(req: Request) {
  return handle(async () => uploadRoster(await readUpload(req)), 201);
}

/** Recent campaigns. */
export async function GET() {
  return handle(async () => ({
    ok: true,
    campaigns: (await listCampaigns(60))
      // automated test runs (CI, QA scripts) upload "qa-*" files / "QA …" campaigns; keep them out of the list
      .filter((c) => !/^qa-/i.test(c.file_name) && !/^QA /.test(c.invites[0]?.campaign ?? ""))
      .slice(0, 20)
      .map((c) => {
      const v = view(c);
      return { campaign_id: v.campaign_id, file_name: v.file_name, created_at: v.created_at, status: v.status, counts: v.counts };
    }),
  }));
}
