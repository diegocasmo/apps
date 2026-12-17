import { expect, test, vi } from "vitest";
import { createDb } from "./index";

test("requires a verified TLS connection with channel binding", async () => {
  // Outside Vitest, as when deployed.
  vi.stubEnv("VITEST", "");
  const db = createDb("postgresql://user:secret@db.example.com/app?sslmode=require");
  const { connectionString, enableChannelBinding } = db.$client.options;
  expect(new URL(connectionString!).searchParams.get("sslmode")).toBe("verify-full");
  expect(enableChannelBinding).toBe(true);
  await db.$client.end();
});

test("rejects a malformed URL without echoing it", () => {
  expect(() => createDb("secret-value")).toThrow(/^Invalid database URL$/);
});
