import { format } from "node:util"
import { afterEach, beforeEach, expect, vi } from "vitest"

// React reports problems such as invalid HTML nesting, which breaks hydration, only as console errors.
let errors: string[] = []
beforeEach(() => {
  errors = []
  vi.spyOn(console, "error").mockImplementation((...args) => errors.push(format(...args)))
})
afterEach(() => {
  vi.mocked(console.error).mockRestore()
  expect(errors).toEqual([])
})
