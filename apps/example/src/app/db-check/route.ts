import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { env } from "../../env";

// Hidden outside development so a deployment never exposes an unauthenticated database probe.
export async function POST() {
  if (!env.isDevelopment) return new Response(null, { status: 404 });
  const result = await getDb().execute(
    sql`select current_setting('neon.project_id', true) as neon_project, current_database() as database, current_user as role`,
  );
  return Response.json(result.rows[0]);
}
