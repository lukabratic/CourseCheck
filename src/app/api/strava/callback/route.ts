import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getServerSession, setServerSession, upsertRunnerUser } from "@/lib/auth";
import { exchangeStravaCode } from "@/lib/pipelines/strava";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.nextUrl.origin;

  if (!code) {
    return NextResponse.redirect(`${origin}/passport?strava=denied`);
  }

  try {
    const tokens = await exchangeStravaCode(code);
    const fullName =
      [tokens.athlete.firstname, tokens.athlete.lastname].filter(Boolean).join(" ") ||
      "Strava Runner";

    const existing = await getServerSession();
    const user =
      existing ??
      (await upsertRunnerUser({
        email: `strava-${tokens.athlete.id}@coursecheck.local`,
        name: fullName,
        homeCity: tokens.athlete.city,
        homeState: tokens.athlete.state,
        stravaConnected: true,
      }));

    const updatedUser = { ...user, stravaConnected: true };
    await setServerSession(updatedUser);

    const db = getDb();
    if (db) {
      await db
        .update(users)
        .set({
          stravaAthleteId: String(tokens.athlete.id),
          stravaAccessToken: tokens.accessToken,
          stravaRefreshToken: tokens.refreshToken,
          stravaExpiresAt: tokens.expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(users.id, updatedUser.id));
    }

    return NextResponse.redirect(`${origin}/passport?strava=connected`);
  } catch {
    return NextResponse.redirect(`${origin}/passport?strava=error`);
  }
}
