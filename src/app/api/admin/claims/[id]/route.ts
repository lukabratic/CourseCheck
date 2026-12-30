import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceDirectorClaims, raceSeries } from "@/db/schema";

const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  if (!db) {
    return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
  }

  const rows = await db
    .select()
    .from(raceDirectorClaims)
    .where(eq(raceDirectorClaims.id, id))
    .limit(1);

  const claim = rows[0];
  if (!claim) {
    return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  }

  await db
    .update(raceDirectorClaims)
    .set({
      status: parsed.data.decision,
      reviewedAt: new Date(),
    })
    .where(eq(raceDirectorClaims.id, id));

  if (parsed.data.decision === "approved") {
    await db
      .update(raceSeries)
      .set({
        directorVerified: true,
        claimedByDirector: `${claim.directorName} (${claim.organization})`,
        updatedAt: new Date(),
      })
      .where(eq(raceSeries.id, claim.seriesId));
  }

  return NextResponse.json({ id, status: parsed.data.decision });
}
