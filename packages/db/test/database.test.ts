import { count } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { createDb } from "../src/index";
import { notes } from "./schema";

// eslint-disable-next-line node/no-process-env -- the URL test-database.ts set for this file
const db = createDb(process.env.DATABASE_URL!);
afterAll(() => db.$client.end());

test.each([1, 2])("starts empty and writes once, run %i", async () => {
  await db.insert(notes).values({ body: "hello" });
  expect((await db.select({ n: count() }).from(notes))[0]!.n).toBe(1);
});

test.each([
  "postgresql://u:secret@ep-x.us-east-1.aws.neon.tech/neondb?sslmode=require",
  "postgresql://postgres@127.0.0.1:5433/example_development",
  "postgresql://postgres@127.0.0.1:5433/test_1797000000000_0123abcd?host=db.example.com",
])("rejects a live target %#", (url) => {
  expect(() => createDb(url)).toThrow(/^Tests may only use a local test database$/);
});
