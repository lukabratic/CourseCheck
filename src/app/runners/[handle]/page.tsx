import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { SEED_PUBLIC_RUNNERS } from "@/data/seed-runners";
import { getDb } from "@/db";
import { raceSeries, runnerRaceLogs, userRaceStates, users } from "@/db/schema";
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

  let profile: PublicRunnerProfile | undefined;

  // 1. Check PostgreSQL `users` table first so real registered runners have live profiles!
  const db = getDb();
  if (db) {
    try {
      const foundUsers = await db
        .select()
        .from(users)
        .where(eq(users.handle, cleanHandle))
        .limit(1);

      if (foundUsers[0]) {
        const u = foundUsers[0];
        const [states, logs, seriesRows] = await Promise.all([
          db.select().from(userRaceStates).where(eq(userRaceStates.userId, u.id)),
          db
            .select()
            .from(runnerRaceLogs)
            .where(eq(runnerRaceLogs.userId, u.id))
            .orderBy(desc(runnerRaceLogs.editionYear), desc(runnerRaceLogs.createdAt)),
          db.select({ id: raceSeries.id, slug: raceSeries.slug, name: raceSeries.name }).from(raceSeries),
        ]);

        const seriesById = new Map(seriesRows.map((s) => [s.id, s]));
        const stateBySlug = new Map<string, (typeof states)[number]>();
        const favs: Array<{ slot: number; slug: string }> = [];
        const ranSlugs: string[] = [];
        const bucketSlugs: string[] = [];

        for (const st of states) {
          const s = seriesById.get(st.seriesId);
          if (!s) continue;
          stateBySlug.set(s.slug, st);
          if (st.hasRun) ranSlugs.push(s.slug);
          if (st.isBucketList) bucketSlugs.push(s.slug);
          if (st.isFavoriteSlot) favs.push({ slot: st.isFavoriteSlot, slug: s.slug });
        }

        profile = {
          handle: u.handle,
          name: u.name,
          location: [u.homeCity, u.homeState].filter(Boolean).join(", ") || "United States",
          bio: u.bio || "CourseCheck runner logging races, elevation profiles, and PRs.",
          stravaConnected: Boolean(u.stravaAccessToken),
          fourFavorites: favs.sort((a, b) => a.slot - b.slot).map((f) => f.slug),
          racesRunSlugs: ranSlugs,
          bucketListSlugs: bucketSlugs,
          diaryLogs: logs.map((l) => {
            const s = l.seriesId ? seriesById.get(l.seriesId) : undefined;
            const st = s ? stateBySlug.get(s.slug) : undefined;
            return {
              id: l.id,
              seriesSlug: s?.slug,
              raceName: l.customRaceName || s?.name || "Logged Race",
              state: l.raceState,
              editionYear: l.editionYear,
              distanceCategory: l.distanceCategory,
              finishTimeSec: l.finishTimeSec,
              isPr: l.isPr,
              starRating: st?.starRating ?? undefined,
              likedRace: st?.isLiked,
              notes: l.notes ?? undefined,
            };
          }),
        };
      }
    } catch {
      // fall through to curated runner profiles
    }
  }

  // 2. Fall back to curated community curator profiles
  if (!profile) {
    profile = SEED_PUBLIC_RUNNERS[cleanHandle];
  }

  // 3. Fall back to demo session user when running without Postgres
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
