import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession, setServerSession, upsertRunnerUser } from "@/lib/auth";
import { buildStravaAuthorizeUrl, isStravaOAuthConfigured } from "@/lib/pipelines/strava";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = process.env.NEXT_PUBLIC_APP_URL || url.origin;

  if (isStravaOAuthConfigured()) {
    const state = crypto.randomBytes(12).toString("hex");
    return NextResponse.redirect(buildStravaAuthorizeUrl(state));
  }

  // Zero-config local demo mode: connect Strava flag on session so user can test import right away
  const existing = await getServerSession();
  const user = existing
    ? { ...existing, stravaConnected: true }
    : await upsertRunnerUser({
        email: "runner@coursecheck.local",
        name: "Alex Runner",
        handle: "alexruns",
        homeCity: "Chicago",
        homeState: "IL",
        stravaConnected: true,
      });

  await setServerSession(user);
  return NextResponse.redirect(`${origin}/passport?strava=connected`);
}
