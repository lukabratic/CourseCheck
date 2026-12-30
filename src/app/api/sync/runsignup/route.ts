import { NextRequest, NextResponse } from "next/server";
import { fetchRunSignupRaces } from "@/lib/pipelines/runsignup";

/**
 * Webhook / Cron endpoint to trigger a RunSignup API sync.
 * Guarded by CRON_SECRET if set in environment variables.
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const body = (await request.json().catch(() => ({}))) as {
    state?: string;
    page?: number;
    resultsPerPage?: number;
  };

  try {
    const races = await fetchRunSignupRaces({
      apiKey: process.env.RUNSIGNUP_API_KEY,
      apiSecret: process.env.RUNSIGNUP_API_SECRET,
      affiliateToken: process.env.RUNSIGNUP_AFFILIATE_TOKEN,
      state: body.state,
      startDate: new Date().toISOString().slice(0, 10),
      page: body.page ?? 1,
      resultsPerPage: body.resultsPerPage ?? 50,
      onlyHalfAndFull: true,
    });

    return NextResponse.json({
      syncedCount: races.length,
      affiliateEnabled: Boolean(process.env.RUNSIGNUP_AFFILIATE_TOKEN),
      sample: races.slice(0, 5),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "RunSignup sync failed" },
      { status: 502 }
    );
  }
}
