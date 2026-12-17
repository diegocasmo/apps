import "server-only";
import { createAuth } from "@apps/auth";
import { getDb } from "./db";
import { env } from "./env";

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  auth ??= createAuth({
    db: getDb(),
    baseURL: env.appOrigin,
    secret: env.authSecret(),
    google: env.google(),
  });
  return auth;
}
