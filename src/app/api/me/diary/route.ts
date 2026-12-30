import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceSeries, runnerRaceLogs, userRaceStates } from "@/db/schema";
import { getServerSession } from "@/lib/auth";

const createDiarySchema = z.object({
  id: z.string().optional(),
  seriesSlug: z.string().optional(),
  raceName: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(2),
  editionYear: z.number().int().min(1980).max(2030),
  distanceCategory: z.enum(["marathon", "half_marathon", "10k", "5k", "ultra", "other"]),
  finishTimeSec: z.number().int().positive().max(86400),
  isPr: z.boolean().default(false),
  starRating: z.number().min(0.5).max(5).optional(),
  likedRace: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export async function POST(request: Request) {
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

  const parsed = createDiarySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid diary entry", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let seriesId: string | null = null;
  if (parsed.data.seriesSlug) {
    const found = await db
      .select({ id: raceSeries.id })
      .from(raceSeries)
      .where(eq(raceSeries.slug, parsed.data.seriesSlug))
      .limit(1);
    seriesId = found[0]?.id ?? null;
  }

  const id = parsed.data.id || `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  await db
    .insert(runnerRaceLogs)
    .values({
      id,
      userId: session.id,
      seriesId,
      customRaceName: parsed.data.raceName,
      raceState: parsed.data.state.toUpperCase(),
      editionYear: parsed.data.editionYear,
      distanceCategory: parsed.data.distanceCategory,
      finishTimeSec: parsed.data.finishTimeSec,
      isPr: parsed.data.isPr,
      notes: parsed.data.notes ?? null,
    })
    .onConflictDoNothing();

  if (seriesId) {
    await db
      .insert(userRaceStates)
      .values({
        id: `urs-${session.id}-${seriesId}`,
        userId: session.id,
        seriesId,
        hasRun: true,
        isLiked: parsed.data.likedRace ?? true,
        isBucketList: false,
        starRating: parsed.data.starRating ?? null,
        runCount: 1,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userRaceStates.userId, userRaceStates.seriesId],
        set: {
          hasRun: true,
          isBucketList: false,
          isLiked: parsed.data.likedRace ?? true,
          starRating: parsed.data.starRating ?? undefined,
          updatedAt: new Date(),
        },
      });
  }

  return NextResponse.json({ persisted: true, id }, { status: 201 });
}

export async function DELETE(request: Request) {
  const session = await getServerSession();
  const db = getDb();
  if (!session || !db) {
    return NextResponse.json({ persisted: false });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }

  await db
    .delete(runnerRaceLogs)
    .where(and(eq(runnerRaceLogs.id, id), eq(runnerRaceLogs.userId, session.id)));

  return NextResponse.json({ persisted: true });
}
