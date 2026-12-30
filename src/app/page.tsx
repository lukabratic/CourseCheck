import { getDataSourceMode, listRaces } from "@/lib/races-repository";
import { RaceFinderClient } from "@/components/RaceFinderClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const races = await listRaces({ sort: "pr_score" });
  const dataMode = getDataSourceMode();

  return <RaceFinderClient initialRaces={races} dataMode={dataMode} />;
}
