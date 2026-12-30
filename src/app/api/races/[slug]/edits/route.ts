import { NextResponse } from "next/server";
import { z } from "zod";
import { addEditSuggestion } from "@/lib/races-repository";

const editSuggestionSchema = z.object({
  submittedBy: z.string().trim().min(2).max(60),
  field: z.enum([
    "parkingNotes",
    "shuttleNotes",
    "portaPottyNotes",
    "aidStationNotes",
    "medalSwagNotes",
    "courseSummary",
    "raceDate",
  ]),
  proposedValue: z.string().trim().min(4).max(800),
  rationale: z.string().trim().min(4).max(400),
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

  const parsed = editSuggestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const suggestion = await addEditSuggestion({ slug, ...parsed.data });
  return NextResponse.json({ suggestion }, { status: 201 });
}
