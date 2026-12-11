import { readFileSync } from "node:fs";
import { uploadRoster as up, loadCampaign, view } from "@/lib/service";

export async function uploadRoster(fileName: string) {
  const data = readFileSync(new URL("../../samples/Glowleaf_Input_Template.xlsx", import.meta.url));
  return up({ kind: "xlsx", data, fileName });
}
export async function getCampaignView(id: string) {
  return view(await loadCampaign(id));
}
