import { listRaces } from "@/lib/races-repository";
import { PassportClient } from "@/components/PassportClient";

export const dynamic = "force-dynamic";

export default async function PassportPage() {
  const races = await listRaces({ sort: "pr_score" });
  return <PassportClient races={races} />;
}
