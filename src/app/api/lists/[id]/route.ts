import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceLists, raceListItems, raceSeries } from "@/db/schema";

const patchListSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle_item"),
    raceSlug: z.string().min(1),
    curatorNote: z.string().max(300).optional(),
  }),
  z.object({
    action: z.literal("like"),
    delta: z.union([z.literal(1), z.literal(-1)]),
  }),
]);

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  if (!db) {
    return NextResponse.json({ persisted: false });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = patchListSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid patch payload" }, { status: 400 });
  }

  if (parsed.data.action === "like") {
    await db
      .update(raceLists)
      .set({
        likesCount: sql`GREATEST(0, ${raceLists.likesCount} + ${parsed.data.delta})`,
      })
      .where(eq(raceLists.id, id));
    return NextResponse.json({ persisted: true });
  }

  // Toggle race item in list
  const series = await db
    .select({ id: raceSeries.id })
    .from(raceSeries)
    .where(eq(raceSeries.slug, parsed.data.raceSlug))
    .limit(1);

  if (!series[0]) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }

  const existing = await db
    .select()
    .from(raceListItems)
    .where(and(eq(raceListItems.listId, id), eq(raceListItems.seriesId, series[0].id)))
    .limit(1);

  if (existing[0]) {
    await db.delete(raceListItems).where(eq(raceListItems.id, existing[0].id));
    return NextResponse.json({ persisted: true, status: "removed" });
  }

  const currentItems = await db
    .select({ id: raceListItems.id })
    .from(raceListItems)
    .where(eq(raceListItems.listId, id));

  await db.insert(raceListItems).values({
    id: `${id}-item-${Date.now()}`,
    listId: id,
    seriesId: series[0].id,
    position: currentItems.length,
    curatorNote: parsed.data.curatorNote ?? null,
  });

  return NextResponse.json({ persisted: true, status: "added" });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  if (!db) {
    return NextResponse.json({ persisted: false });
  }

  await db.delete(raceLists).where(eq(raceLists.id, id));
  return NextResponse.json({ persisted: true });
}
