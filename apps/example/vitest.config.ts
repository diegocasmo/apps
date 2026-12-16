import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    // React Testing Library only cleans up between tests when afterEach is global.
    globals: true,
  },
});
