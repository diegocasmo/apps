import { expect, test } from "vitest";
import { origin, postgresUrl } from "./index";

test.each([
  ["https://example.com/", "https://example.com"],
  ["https://EXAMPLE.com:443", "https://example.com"],
  ["http://[::1]:3001", "http://[::1]:3001"],
])("normalizes %s", (value, expected) => {
  expect(origin("APP_ORIGIN", value)).toBe(expected);
});

test.each([undefined, "", "  "])("rejects a missing value: %j", (value) => {
  expect(() => origin("APP_ORIGIN", value)).toThrow(/^Missing APP_ORIGIN$/);
});

test.each([
  "example.com",
  "ftp://example.com",
  "https://example.com/path",
  "https://example.com?q=1",
  "https://user:secret-value@example.com",
])("rejects %s without echoing it", (value) => {
  expect(() => origin("APP_ORIGIN", value)).toThrow(/^Invalid APP_ORIGIN$/);
});

test("returns a valid Postgres URL unchanged", () => {
  const value = "postgresql://role:secret-value@db.example.com/app?sslmode=require";
  expect(postgresUrl("DATABASE_URL", value)).toBe(value);
});

test.each([undefined, "", "  "])("rejects a missing Postgres URL: %j", (value) => {
  expect(() => postgresUrl("DATABASE_URL", value)).toThrow(/^Missing DATABASE_URL$/);
});

test.each([
  "role:secret-value@db.example.com/app",
  " postgresql://role:secret-value@db.example.com/app",
  "https://role:secret-value@db.example.com/app",
  "postgresql://db.example.com/app",
  "postgresql://role:secret-value@db.example.com",
])("rejects Postgres URL %s without echoing it", (value) => {
  expect(() => postgresUrl("DATABASE_URL", value)).toThrow(/^Invalid DATABASE_URL$/);
});
