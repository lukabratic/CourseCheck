import { listRaces } from "@/lib/races-repository";
import { ListsHubClient } from "@/components/ListsHubClient";

export const dynamic = "force-dynamic";

export default async function ListsPage() {
  const races = await listRaces({ sort: "pr_score" });
  return <ListsHubClient races={races} />;
}
