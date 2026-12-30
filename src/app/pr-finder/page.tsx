import { listRaces } from "@/lib/races-repository";
import { PrMatcherClient } from "@/components/PrMatcherClient";

export const dynamic = "force-dynamic";

export default async function PrFinderPage() {
  const races = await listRaces({ sort: "pr_score" });
  return <PrMatcherClient races={races} />;
}
