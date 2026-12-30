import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceDirectorClaims, raceSeries } from "@/db/schema";

const claimSchema = z.object({
  directorName: z.string().trim().min(2).max(80),
  directorEmail: z.string().email(),
  organization: z.string().trim().min(2).max(120),
  proofUrl: z.string().trim().url().optional().or(z.literal("")),
  notes: z.string().trim().max(500).default(""),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid name, email, and race organization.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = getDb();
  if (!db) {
    return NextResponse.json(
      {
        persisted: false,
        claim: {
          id: `claim-demo-${Date.now()}`,
          ...parsed.data,
          status: "pending",
        },
      },
      { status: 201 }
    );
  }

  const found = await db
    .select({ id: raceSeries.id })
    .from(raceSeries)
    .where(eq(raceSeries.slug, slug))
    .limit(1);

  if (!found[0]) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }

  const id = `claim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await db.insert(raceDirectorClaims).values({
    id,
    seriesId: found[0].id,
    directorName: parsed.data.directorName,
    directorEmail: parsed.data.directorEmail.toLowerCase(),
    organization: parsed.data.organization,
    proofUrl: parsed.data.proofUrl || null,
    notes: parsed.data.notes,
    status: "pending",
  });

  return NextResponse.json({ persisted: true, id, status: "pending" }, { status: 201 });
}
