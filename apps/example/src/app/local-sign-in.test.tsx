import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { SignIn } from "./sign-in"

const request = vi.hoisted(() => vi.fn())
vi.mock("../auth-client", () => ({ authClient: { $fetch: request } }))
vi.mock("@apps/auth/development", () => ({ isDevelopment: () => true }))

test("local sign-in sends one request at a time, and allows a retry after it fails", async () => {
  const response = Promise.withResolvers()
  request.mockReturnValue(response.promise)
  render(<SignIn email={undefined} />)
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Sign in locally" })

  fireEvent.click(button)
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(request).toHaveBeenCalledTimes(1)

  await act(async () => response.resolve({ data: null, error: { message: "failed" } }))
  expect(screen.getByRole("alert").textContent).toContain("failed")
  expect(button.disabled).toBe(false)
})
