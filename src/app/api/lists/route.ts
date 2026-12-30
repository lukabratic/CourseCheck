import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceLists, raceListItems, raceSeries } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { listCuratedLists } from "@/lib/races-repository";

const createListSchema = z.object({
  id: z.string().optional(),
  slug: z.string().optional(),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).default(""),
  isRanked: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(30)).max(8).default([]),
  raceSlugs: z.array(z.string().min(1)).max(100).default([]),
});

export async function GET() {
  const lists = await listCuratedLists();
  return NextResponse.json({ lists });
}

export async function POST(request: Request) {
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

  const parsed = createListSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid list payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const session = await getServerSession();
  const slugBase = parsed.data.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

  const id = parsed.data.id || `list-${Date.now()}`;
  const slug =
    parsed.data.slug || `${slugBase || "list"}-${Math.random().toString(36).slice(2, 6)}`;

  await db
    .insert(raceLists)
    .values({
      id,
      slug,
      title: parsed.data.title,
      description: parsed.data.description || "Curated running race list.",
      curatorName: session?.name ?? "Community Runner",
      curatorHandle: session ? `@${session.handle}` : "@runner",
      isRanked: parsed.data.isRanked,
      tags: parsed.data.tags.length ? parsed.data.tags : ["Community"],
      likesCount: 1,
    })
    .onConflictDoNothing();

  for (let idx = 0; idx < parsed.data.raceSlugs.length; idx++) {
    const raceSlug = parsed.data.raceSlugs[idx];
    const found = await db
      .select({ id: raceSeries.id })
      .from(raceSeries)
      .where(eq(raceSeries.slug, raceSlug))
      .limit(1);
    if (!found[0]) continue;

    await db
      .insert(raceListItems)
      .values({
        id: `${id}-item-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        listId: id,
        seriesId: found[0].id,
        position: idx,
        curatorNote: null,
      })
      .onConflictDoNothing();
  }

  return NextResponse.json({ persisted: true, id, slug }, { status: 201 });
}
