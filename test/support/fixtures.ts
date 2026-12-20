import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { asServer } from "@/lib/db/client";

/** Superuser connection, for what Supabase Auth or a person at the console would do. */
export const admin = postgres(process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/archboard_test", { max: 4, onnotice: () => {} });

/** A new auth user, then what the app does on their first visit. */
export async function signUp(name = "Pengguna Uji", appMeta: Record<string, unknown> = {}) {
  const id = randomUUID();
  const email = `${id}@example.com`;
  await admin`insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (${id}, ${email}, ${admin.json({ full_name: name })}, ${admin.json(appMeta as postgres.JSONValue)})`;
  await asServer((tx) => tx.execute(sql`select archboard_private.ensure_profile(${id}, ${email}, ${name}, ${null})`));
  return { id, email, name };
}

/** The PostgreSQL error code a promise fails with, whether or not Drizzle wrapped the original error. */
export async function failsWith(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code ?? "unknown";
  }
  return undefined;
}
