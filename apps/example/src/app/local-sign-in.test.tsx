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
  expect(button.ariaDisabled).toBe("true")
  fireEvent.click(button)
  expect(request).toHaveBeenCalledTimes(1)

  await act(async () => response.resolve({ data: null, error: { message: "failed" } }))
  expect(screen.getByRole("alert").textContent).toContain("failed")
  expect(button.ariaDisabled).toBe("false")

  const retry = Promise.withResolvers()
  request.mockReturnValue(retry.promise)
  fireEvent.click(button)
  expect(screen.queryByRole("alert")).toBeNull()
  await act(async () => retry.resolve({ data: null, error: { message: "failed" } }))
})

test("the email field is locked while signing in, and keeps the typed email after a failure", async () => {
  const response = Promise.withResolvers()
  request.mockReset().mockReturnValue(response.promise)
  render(<SignIn email={undefined} />)
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Email" })
  fireEvent.change(input, { target: { value: "typed@example.test" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in locally" }))
  expect(request).toHaveBeenCalledWith(
    "/sign-in/local",
    expect.objectContaining({ body: { email: "typed@example.test" } }),
  )
  expect(input.readOnly).toBe(true)
  await act(async () => response.resolve({ data: null, error: { message: "failed" } }))
  expect(input.ariaInvalid).toBeNull()
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Email" }).value).toBe(
    "typed@example.test",
  )
})

test("an invalid email is refused before any request, and stays in the field", async () => {
  request.mockReset()
  render(<SignIn email={undefined} />)
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Email" })
  fireEvent.change(input, { target: { value: "typed@localhost" } })
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in locally" })))
  expect(request).not.toHaveBeenCalled()
  expect(screen.getByRole("alert").textContent).toContain("Invalid email")
  expect(input.ariaInvalid).toBe("true")
  expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Email" }).value).toBe(
    "typed@localhost",
  )
})
