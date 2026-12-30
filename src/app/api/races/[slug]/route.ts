import { NextResponse } from "next/server";
import { getRaceBySlug } from "@/lib/races-repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const race = await getRaceBySlug(slug);
  if (!race) {
    return NextResponse.json({ error: "Race not found" }, { status: 404 });
  }
  return NextResponse.json({ race });
}
