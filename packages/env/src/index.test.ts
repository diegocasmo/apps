import { expect, test } from "vitest";
import { origin, postgresUrl, read, secret } from "./index";

test.each([
  ["https://example.com/", "https://example.com"],
  ["https://EXAMPLE.com:443", "https://example.com"],
  ["http://[::1]:3001", "http://[::1]:3001"],
])("normalizes origin %s", (value, expected) => {
  expect(read("APP_ORIGIN", value, origin)).toBe(expected);
});

test.each([undefined, "", "  "])("rejects a missing value: %j", (value) => {
  expect(() => read("APP_ORIGIN", value, origin)).toThrow(/^Missing APP_ORIGIN$/);
});

test.each([
  "example.com",
  "ftp://example.com",
  "https://example.com/path",
  "https://example.com?q=1",
  "https://user:secret-value@example.com",
  " https://example.com",
])("rejects origin %s without echoing it", (value) => {
  expect(() => read("APP_ORIGIN", value, origin)).toThrow(/^Invalid APP_ORIGIN$/);
});

test("returns a valid Postgres URL unchanged", () => {
  const value = "postgresql://role:secret-value@db.example.com/app?sslmode=require";
  expect(read("DATABASE_URL", value, postgresUrl)).toBe(value);
});

test.each([
  "role:secret-value@db.example.com/app",
  " postgresql://role:secret-value@db.example.com/app",
  "https://role:secret-value@db.example.com/app",
  "postgresql://db.example.com/app",
  "postgresql://role:secret-value@db.example.com",
  "postgresql://role:secret-value@d\nb.example.com/app",
])("rejects Postgres URL %j without echoing it", (value) => {
  expect(() => read("DATABASE_URL", value, postgresUrl)).toThrow(/^Invalid DATABASE_URL$/);
});

test("rejects a secret shorter than 32 characters without echoing it", () => {
  expect(() => read("BETTER_AUTH_SECRET", "x".repeat(31), secret)).toThrow(
    /^Invalid BETTER_AUTH_SECRET$/,
  );
  expect(read("BETTER_AUTH_SECRET", "x".repeat(32), secret)).toBe("x".repeat(32));
});
