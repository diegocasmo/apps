import "server-only";
import { origin } from "@apps/env";

export const env = {
  appOrigin: origin("APP_ORIGIN", process.env.APP_ORIGIN),
};
