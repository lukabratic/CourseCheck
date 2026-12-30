import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  raceLists,
  raceListItems,
  raceSeries,
  runnerRaceLogs,
  userRaceStates,
} from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import type { RaceList, RunnerRaceLogEntry, UserRaceState } from "@/lib/types";

const upsertStateSchema = z.object({
  raceSlug: z.string().min(1).max(120),
  hasRun: z.boolean(),
  isLiked: z.boolean(),
  isBucketList: z.boolean(),
  starRating: z.number().min(0.5).max(5).nullable(),
});

const updateFavoritesSchema = z.object({
  favorites: z.array(z.string().min(1).max(120)).max(4),
});

export async function GET() {
  const session = await getServerSession();
  const db = getDb();

  if (!session || !db) {
    return NextResponse.json({
      authenticated: Boolean(session),
      persisted: false,
      user: session,
    });
  }

  const [stateRows, logRows, seriesRows, listRows, itemRows] = await Promise.all([
    db.select().from(userRaceStates).where(eq(userRaceStates.userId, session.id)),
    db
      .select()
      .from(runnerRaceLogs)
      .where(eq(runnerRaceLogs.userId, session.id))
      .orderBy(desc(runnerRaceLogs.editionYear), desc(runnerRaceLogs.createdAt)),
    db.select({ id: raceSeries.id, slug: raceSeries.slug, name: raceSeries.name }).from(raceSeries),
    db
      .select()
      .from(raceLists)
      .where(eq(raceLists.curatorHandle, `@${session.handle}`))
      .orderBy(desc(raceLists.createdAt)),
    db.select().from(raceListItems),
  ]);

  const seriesById = new Map(seriesRows.map((s) => [s.id, s]));

  const raceStates: Record<string, UserRaceState> = {};
  const favSlots: Array<{ slot: number; slug: string }> = [];

  for (const row of stateRows) {
    const series = seriesById.get(row.seriesId);
    if (!series) continue;
    raceStates[series.slug] = {
      hasRun: row.hasRun,
      isLiked: row.isLiked,
      isBucketList: row.isBucketList,
      starRating: row.starRating ?? null,
    };
    if (row.isFavoriteSlot && row.isFavoriteSlot >= 1 && row.isFavoriteSlot <= 4) {
      favSlots.push({ slot: row.isFavoriteSlot, slug: series.slug });
    }
  }

  const fourFavorites = favSlots
    .sort((a, b) => a.slot - b.slot)
    .map((f) => f.slug);

  const diaryLogs: RunnerRaceLogEntry[] = logRows.map((log) => {
    const series = log.seriesId ? seriesById.get(log.seriesId) : undefined;
    const matchedState = series ? raceStates[series.slug] : undefined;
    return {
      id: log.id,
      seriesSlug: series?.slug,
      raceName: log.customRaceName || series?.name || "Logged Race",
      state: log.raceState,
      editionYear: log.editionYear,
      distanceCategory: log.distanceCategory,
      finishTimeSec: log.finishTimeSec,
      isPr: log.isPr,
      starRating: matchedState?.starRating ?? undefined,
      likedRace: matchedState?.isLiked,
      notes: log.notes ?? undefined,
    };
  });

  const customLists: RaceList[] = listRows.map((list) => ({
    id: list.id,
    slug: list.slug,
    title: list.title,
    description: list.description,
    curatorName: list.curatorName,
    curatorHandle: list.curatorHandle,
    isRanked: list.isRanked,
    tags: list.tags,
    likesCount: list.likesCount,
    createdAt: list.createdAt.toISOString(),
    isCustom: true,
    items: itemRows
      .filter((i) => i.listId === list.id)
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        raceSlug: seriesById.get(i.seriesId)?.slug ?? i.seriesId,
        curatorNote: i.curatorNote ?? undefined,
      })),
  }));

  return NextResponse.json({
    authenticated: true,
    persisted: true,
    user: session,
    raceStates,
    fourFavorites,
    diaryLogs,
    customLists,
  });
}

export async function PUT(request: Request) {
  const session = await getServerSession();
  const db = getDb();

  if (!session || !db) {
    return NextResponse.json({ persisted: false });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Handle Four Favorites batch update
  if (typeof body === "object" && body !== null && "favorites" in body) {
    const parsedFav = updateFavoritesSchema.safeParse(body);
    if (!parsedFav.success) {
      return NextResponse.json({ error: "Invalid favorites payload" }, { status: 400 });
    }

    // Clear existing slots for this user
    await db
      .update(userRaceStates)
      .set({ isFavoriteSlot: null, updatedAt: new Date() })
      .where(eq(userRaceStates.userId, session.id));

    for (let idx = 0; idx < parsedFav.data.favorites.length; idx++) {
      const slug = parsedFav.data.favorites[idx];
      const series = await db
        .select({ id: raceSeries.id })
        .from(raceSeries)
        .where(eq(raceSeries.slug, slug))
        .limit(1);
      if (!series[0]) continue;

      const seriesId = series[0].id;
      const existing = await db
        .select()
        .from(userRaceStates)
        .where(
          and(eq(userRaceStates.userId, session.id), eq(userRaceStates.seriesId, seriesId))
        )
        .limit(1);

      if (existing[0]) {
        await db
          .update(userRaceStates)
          .set({ isFavoriteSlot: idx + 1, updatedAt: new Date() })
          .where(eq(userRaceStates.id, existing[0].id));
      } else {
        await db.insert(userRaceStates).values({
          id: `urs-${session.id}-${seriesId}`,
          userId: session.id,
          seriesId,
          hasRun: false,
          isLiked: true,
          isBucketList: false,
          isFavoriteSlot: idx + 1,
          starRating: null,
        });
      }
    }

    return NextResponse.json({ persisted: true, favorites: parsedFav.data.favorites });
  }

  // Handle single race state upsert
  const parsed = upsertStateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid race state payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const series = await db
    .select({ id: raceSeries.id })
    .from(raceSeries)
    .where(eq(raceSeries.slug, parsed.data.raceSlug))
    .limit(1);

  if (!series[0]) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }

  const seriesId = series[0].id;
  const starRating =
    parsed.data.starRating !== null
      ? Math.max(0.5, Math.min(5, Math.round(parsed.data.starRating * 2) / 2))
      : null;

  await db
    .insert(userRaceStates)
    .values({
      id: `urs-${session.id}-${seriesId}`,
      userId: session.id,
      seriesId,
      hasRun: parsed.data.hasRun,
      isLiked: parsed.data.isLiked,
      isBucketList: parsed.data.isBucketList,
      starRating,
      runCount: parsed.data.hasRun ? 1 : 0,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [userRaceStates.userId, userRaceStates.seriesId],
      set: {
        hasRun: parsed.data.hasRun,
        isLiked: parsed.data.isLiked,
        isBucketList: parsed.data.isBucketList,
        starRating,
        runCount: parsed.data.hasRun ? 1 : 0,
        updatedAt: new Date(),
      },
    });

  return NextResponse.json({ persisted: true });
}
