import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { listRaces } from "@/lib/races-repository";
import {
  fetchStravaRaceCandidates,
  getDemoStravaRaceCandidates,
  isStravaOAuthConfigured,
} from "@/lib/pipelines/strava";

export async function GET() {
  const races = await listRaces({ sort: "pr_score" });
  const session = await getServerSession();

  if (session && isStravaOAuthConfigured()) {
    const db = getDb();
    if (db) {
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, session.id))
        .limit(1);
      const token = rows[0]?.stravaAccessToken;
      if (token) {
        try {
          const activities = await fetchStravaRaceCandidates(token, races);
          return NextResponse.json({ mode: "live", activities });
        } catch {
          // Fall through to demo sample on expired/revoked token
        }
      }
    }
  }

  return NextResponse.json({
    mode: "demo",
    activities: getDemoStravaRaceCandidates(races),
  });
}
