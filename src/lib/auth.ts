import crypto from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import type { RunnerSessionUser } from "@/lib/types";

export const SESSION_COOKIE_NAME = "cc_session";
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    "coursecheck-dev-only-session-secret-change-in-production"
  );
}

export function normalizeHandle(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]+/g, "")
    .slice(0, 24);
  return cleaned || "runner";
}

export function signSessionPayload(user: RunnerSessionUser): string {
  const payload = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): RunnerSessionUser | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      user?: RunnerSessionUser;
      exp?: number;
    };
    if (!parsed.user || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<RunnerSessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function setServerSession(user: RunnerSessionUser): Promise<void> {
  const cookieStore = await cookies();
  const token = signSessionPayload(user);
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

export async function clearServerSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Finds or creates a runner account in PostgreSQL when DATABASE_URL is configured,
 * or constructs a clean session user in zero-config demo mode.
 */
export async function upsertRunnerUser(params: {
  email: string;
  name: string;
  handle?: string;
  homeCity?: string;
  homeState?: string;
  stravaConnected?: boolean;
}): Promise<RunnerSessionUser> {
  const email = params.email.trim().toLowerCase();
  const name = params.name.trim();
  const handle = normalizeHandle(params.handle || name.split(" ")[0] || email.split("@")[0]);

  const db = getDb();
  if (!db) {
    return {
      id: `runner-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 12)}`,
      email,
      name,
      handle,
      homeCity: params.homeCity?.trim() || undefined,
      homeState: params.homeState?.trim().toUpperCase() || undefined,
      stravaConnected: Boolean(params.stravaConnected),
    };
  }

  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      handle: row.handle,
      homeCity: row.homeCity ?? undefined,
      homeState: row.homeState ?? undefined,
      bio: row.bio,
      stravaConnected: Boolean(row.stravaAccessToken || params.stravaConnected),
    };
  }

  const id = `usr-${crypto.randomUUID().slice(0, 12)}`;
  await db.insert(users).values({
    id,
    email,
    name,
    handle,
    homeCity: params.homeCity?.trim() || null,
    homeState: params.homeState?.trim().toUpperCase() || null,
    bio: "Chasing flat courses, cool starts, and new PRs.",
  });

  return {
    id,
    email,
    name,
    handle,
    homeCity: params.homeCity?.trim() || undefined,
    homeState: params.homeState?.trim().toUpperCase() || undefined,
    bio: "Chasing flat courses, cool starts, and new PRs.",
    stravaConnected: Boolean(params.stravaConnected),
  };
}
