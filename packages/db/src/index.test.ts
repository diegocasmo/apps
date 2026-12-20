import { assert, expect, test, vi } from "vitest"
import { createDb } from "./index"

test("requires a verified TLS connection with channel binding", async () => {
  // Outside Vitest, as when deployed.
  vi.stubEnv("VITEST", "")
  const db = createDb("postgresql://user:secret@db.example.com/app?sslmode=require")
  const { connectionString, enableChannelBinding } = db.$client.options
  assert(connectionString)
  expect(new URL(connectionString).searchParams.get("sslmode")).toBe("verify-full")
  expect(enableChannelBinding).toBe(true)
  await db.$client.end()
})

test("rejects a malformed URL without echoing it", () => {
  expect(() => createDb("secret-value")).toThrow(/^Invalid database URL$/)
})

test.each([
  "postgresql://u:secret@ep-x.us-east-1.aws.neon.tech/neondb?sslmode=require",
  "postgresql://postgres@127.0.0.1:5433/example_development",
  "postgresql://postgres@127.0.0.1:5433/test_1797000000000_0123abcd?host=db.example.com",
])("rejects a live target %#", (url) => {
  expect(() => createDb(url)).toThrow(/^Tests may only use a local test database$/)
})
