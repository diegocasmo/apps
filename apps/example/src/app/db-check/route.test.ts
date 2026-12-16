import { expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

test("is hidden outside development", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_ORIGIN", "http://localhost:3001");
  const { POST } = await import("./route");
  expect((await POST()).status).toBe(404);
});
