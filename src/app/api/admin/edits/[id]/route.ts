import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { raceEditSuggestions, raceSeries } from "@/db/schema";

const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
});

const ALLOWED_SERIES_FIELDS = new Set([
  "parkingNotes",
  "shuttleNotes",
  "portaPottyNotes",
  "aidStationNotes",
  "medalSwagNotes",
  "courseSummary",
]);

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
    .from(raceEditSuggestions)
    .where(eq(raceEditSuggestions.id, id))
    .limit(1);

  const edit = rows[0];
  if (!edit) {
    return NextResponse.json({ error: "Edit suggestion not found" }, { status: 404 });
  }

  await db
    .update(raceEditSuggestions)
    .set({ status: parsed.data.decision })
    .where(eq(raceEditSuggestions.id, id));

  let appliedToRace = false;
  if (
    parsed.data.decision === "approved" &&
    edit.seriesId &&
    ALLOWED_SERIES_FIELDS.has(edit.field)
  ) {
    const patch: Record<string, unknown> = {
      [edit.field]: edit.proposedValue,
      updatedAt: new Date(),
    };
    await db
      .update(raceSeries)
      .set(patch)
      .where(eq(raceSeries.id, edit.seriesId));
    appliedToRace = true;
  }

  return NextResponse.json({
    id,
    status: parsed.data.decision,
    appliedToRace,
  });
}
