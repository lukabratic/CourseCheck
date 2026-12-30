import { NextResponse } from "next/server";
import { z } from "zod";
import { setServerSession, upsertRunnerUser } from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().email(),
  name: z.string().trim().min(2).max(60),
  handle: z.string().trim().min(2).max(24).optional(),
  homeCity: z.string().trim().max(50).optional(),
  homeState: z.string().trim().max(2).optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid email and display name.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const user = await upsertRunnerUser(parsed.data);
  await setServerSession(user);
  return NextResponse.json({ user });
}
