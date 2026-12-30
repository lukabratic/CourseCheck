import { listRaces } from "@/lib/races-repository";
import { GpxLabClient } from "@/components/GpxLabClient";

export const dynamic = "force-dynamic";

export default async function GpxLabPage() {
  const races = await listRaces({ sort: "pr_score" });
  const raceOptions = races.map((r) => ({
    slug: r.slug,
    name: r.name,
    city: r.city,
    state: r.state,
    hasVerifiedGpx: r.course.verified,
  }));

  return <GpxLabClient raceOptions={raceOptions} />;
}
