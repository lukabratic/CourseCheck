import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import {
  raceCourses,
  raceDirectorClaims,
  raceEditSuggestions,
  raceLists,
  raceSeries,
  reviews,
  users,
} from "@/db/schema";

export async function GET() {
  const db = getDb();
  if (!db) {
    return NextResponse.json({
      connected: false,
      stats: {
        totalRaces: 0,
        runsignupRaces: 0,
        curatedRaces: 0,
        verifiedGpxCount: 0,
        totalReviews: 0,
        totalUsers: 0,
        totalLists: 0,
        pendingEdits: 0,
        pendingClaims: 0,
      },
      edits: [],
      claims: [],
      recentCourses: [],
    });
  }

  const [seriesRows, editRows, claimRows, courseRows, reviewRows, userRows, listRows] =
    await Promise.all([
      db
        .select({
          id: raceSeries.id,
          slug: raceSeries.slug,
          name: raceSeries.name,
          city: raceSeries.city,
          state: raceSeries.state,
          externalSource: raceSeries.externalSource,
          directorVerified: raceSeries.directorVerified,
        })
        .from(raceSeries),
      db
        .select()
        .from(raceEditSuggestions)
        .orderBy(desc(raceEditSuggestions.createdAt))
        .limit(100),
      db
        .select()
        .from(raceDirectorClaims)
        .orderBy(desc(raceDirectorClaims.createdAt))
        .limit(100),
      db
        .select({
          id: raceCourses.id,
          seriesId: raceCourses.seriesId,
          distanceCategory: raceCourses.distanceCategory,
          source: raceCourses.source,
          totalGainFt: raceCourses.totalGainFt,
          measuredMiles: raceCourses.measuredMiles,
          verified: raceCourses.verified,
          uploadedBy: raceCourses.uploadedBy,
          createdAt: raceCourses.createdAt,
        })
        .from(raceCourses)
        .orderBy(desc(raceCourses.createdAt))
        .limit(30),
      db.select({ id: reviews.id }).from(reviews),
      db.select({ id: users.id }).from(users),
      db.select({ id: raceLists.id }).from(raceLists),
    ]);

  const seriesById = new Map(seriesRows.map((s) => [s.id, s]));

  const edits = editRows.map((e) => {
    const s = e.seriesId ? seriesById.get(e.seriesId) : undefined;
    return {
      id: e.id,
      seriesId: e.seriesId,
      raceName: s?.name ?? "Unknown Race",
      raceSlug: s?.slug ?? "",
      submittedBy: e.submittedBy,
      field: e.field,
      proposedValue: e.proposedValue,
      rationale: e.rationale,
      status: e.status,
      createdAt: e.createdAt.toISOString(),
    };
  });

  const claims = claimRows.map((c) => {
    const s = seriesById.get(c.seriesId);
    return {
      id: c.id,
      seriesId: c.seriesId,
      raceName: s?.name ?? "Unknown Race",
      raceSlug: s?.slug ?? "",
      directorName: c.directorName,
      directorEmail: c.directorEmail,
      organization: c.organization,
      proofUrl: c.proofUrl,
      notes: c.notes,
      status: c.status,
      reviewedAt: c.reviewedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    };
  });

  const recentCourses = courseRows.map((c) => {
    const s = seriesById.get(c.seriesId);
    return {
      ...c,
      raceName: s?.name ?? "Unknown Race",
      raceSlug: s?.slug ?? "",
      createdAt: c.createdAt.toISOString(),
    };
  });

  const verifiedSeriesIds = new Set(
    courseRows.filter((c) => c.verified).map((c) => c.seriesId)
  );

  return NextResponse.json({
    connected: true,
    stats: {
      totalRaces: seriesRows.length,
      runsignupRaces: seriesRows.filter((s) => s.externalSource === "runsignup").length,
      curatedRaces: seriesRows.filter((s) => s.externalSource === "curated").length,
      verifiedGpxCount: verifiedSeriesIds.size,
      totalReviews: reviewRows.length,
      totalUsers: userRows.length,
      totalLists: listRows.length,
      pendingEdits: edits.filter((e) => e.status === "pending").length,
      pendingClaims: claims.filter((c) => c.status === "pending").length,
    },
    edits,
    claims,
    recentCourses,
  });
}
