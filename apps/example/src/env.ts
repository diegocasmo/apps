import "server-only";
import { origin, postgresUrl } from "@apps/env";

export const env = {
  appOrigin: origin("APP_ORIGIN", process.env.APP_ORIGIN),
  isDevelopment: process.env.NODE_ENV === "development",
  // Read on first query, so builds and CI run without a database.
  databaseUrl: () => postgresUrl("DATABASE_URL", process.env.DATABASE_URL),
};
