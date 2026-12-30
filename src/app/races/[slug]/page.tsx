import { notFound } from "next/navigation";
import { getRaceBySlug } from "@/lib/races-repository";
import { RaceDetailClient } from "@/components/RaceDetailClient";

export const dynamic = "force-dynamic";

export default async function RaceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const race = await getRaceBySlug(slug);
  if (!race) {
    notFound();
  }

  return <RaceDetailClient initialRace={race} />;
}
