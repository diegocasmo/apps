import "server-only";
import { origin, postgresUrl, read } from "@apps/env";

export const env = {
  appOrigin: read("APP_ORIGIN", process.env.APP_ORIGIN, origin),
  // Read on first query, so builds and CI run without a database.
  databaseUrl: () => read("DATABASE_URL", process.env.DATABASE_URL, postgresUrl),
};
