import { notFound } from "next/navigation";
import { SEED_PUBLIC_RUNNERS } from "@/data/seed-runners";
import { getServerSession } from "@/lib/auth";
import { listCuratedLists, listRaces } from "@/lib/races-repository";
import { PublicRunnerClient } from "@/components/PublicRunnerClient";
import type { PublicRunnerProfile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function RunnerProfilePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const cleanHandle = handle.replace(/^@/, "").toLowerCase();

  const [races, allLists, session] = await Promise.all([
    listRaces({ sort: "pr_score" }),
    listCuratedLists(),
    getServerSession(),
  ]);

  let profile: PublicRunnerProfile | undefined = SEED_PUBLIC_RUNNERS[cleanHandle];

  if (!profile && session && session.handle.toLowerCase() === cleanHandle) {
    profile = {
      handle: session.handle,
      name: session.name,
      location:
        [session.homeCity, session.homeState].filter(Boolean).join(", ") || "United States",
      bio: session.bio || "CourseCheck runner logging races, elevation profiles, and PRs.",
      stravaConnected: session.stravaConnected,
      fourFavorites: ["indianapolis-monumental-marathon", "bayshore-marathon-traverse-city"],
      racesRunSlugs: ["indianapolis-monumental-marathon", "bayshore-marathon-traverse-city"],
      bucketListSlugs: ["chicago-marathon", "big-sur-international-marathon"],
      diaryLogs: [],
    };
  }

  if (!profile) {
    notFound();
  }

  const runnerLists = allLists.filter(
    (l) => l.curatorHandle.replace(/^@/, "").toLowerCase() === cleanHandle
  );

  return <PublicRunnerClient profile={profile} races={races} curatedLists={runnerLists} />;
}
