import { expect, test } from "vitest";
import { greeting } from "./index";

test("greets by name", () => {
  expect(greeting("Example")).toBe("Hello from Example");
});
