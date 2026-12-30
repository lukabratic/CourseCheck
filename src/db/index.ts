import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

let cachedDb: NodePgDatabase<typeof schema> | null = null;
let cachedPool: Pool | null = null;

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getDb(): NodePgDatabase<typeof schema> | null {
  if (!hasDatabaseUrl()) {
    return null;
  }

  if (!cachedDb) {
    cachedPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
    });
    cachedDb = drizzle(cachedPool, { schema });
  }

  return cachedDb;
}

export async function closeDb(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
    cachedDb = null;
  }
}
