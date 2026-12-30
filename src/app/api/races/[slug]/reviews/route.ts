import { NextResponse } from "next/server";
import { z } from "zod";
import { addReviewToRace } from "@/lib/races-repository";

const createReviewSchema = z.object({
  editionYear: z.number().int().min(2000).max(2030),
  distanceCategory: z.enum(["marathon", "half_marathon", "10k", "5k", "ultra", "other"]),
  runnerName: z.string().trim().min(2).max(60),
  runnerLocation: z.string().trim().max(60).optional(),
  finishTimeSec: z.number().int().positive().max(86400).optional(),
  wasPr: z.boolean().default(false),
  wouldRunAgain: z.boolean().default(true),
  likedRace: z.boolean().optional(),
  isRerun: z.boolean().optional(),
  ratingOverall: z.number().min(0.5).max(5).optional(),
  ratingCourseTruth: z.number().int().min(1).max(5),
  ratingCrowdSupport: z.number().int().min(1).max(5),
  ratingLogistics: z.number().int().min(1).max(5),
  ratingAidStations: z.number().int().min(1).max(5),
  ratingSwagMedal: z.number().int().min(1).max(5),
  watchDistanceMi: z.number().min(1).max(150).optional(),
  headline: z.string().trim().min(4).max(140),
  pros: z.string().trim().min(4).max(600),
  cons: z.string().trim().min(4).max(600),
  raceMorningTip: z.string().trim().min(4).max(400),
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
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const review = await addReviewToRace(slug, parsed.data);
  if (!review) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }

  return NextResponse.json({ review }, { status: 201 });
}
