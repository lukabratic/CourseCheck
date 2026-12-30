import { listRaces } from "@/lib/races-repository";
import { ListDetailClient } from "@/components/ListDetailClient";

export const dynamic = "force-dynamic";

export default async function ListDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const races = await listRaces({ sort: "pr_score" });
  return <ListDetailClient slug={slug} races={races} />;
}
