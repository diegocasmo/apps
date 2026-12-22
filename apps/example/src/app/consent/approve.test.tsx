import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { Approve } from "./approve"

const consent = vi.hoisted(() => vi.fn())
vi.mock("../../auth-client", () => ({ authClient: { oauth2: { consent } } }))

test.each([
  ["Allow", true],
  ["Deny", false],
])("%s sends only the owner's first answer", async (name, accept) => {
  const response = Promise.withResolvers()
  consent.mockReset().mockReturnValue(response.promise)
  render(<Approve />)
  const buttons = screen.getAllByRole<HTMLButtonElement>("button")

  fireEvent.click(screen.getByRole("button", { name }))
  expect(buttons.map((button) => button.ariaDisabled)).toEqual(["true", "true"])
  for (const button of buttons) fireEvent.click(button)
  expect(consent.mock.calls).toEqual([[{ accept }]])

  await act(async () => response.resolve({ error: { message: "expired" } }))
  expect(screen.getByRole("alert").textContent).toContain("expired or failed")
})
