import { fireEvent, render, screen, waitFor } from "@testing-library/react"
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
  for (const button of buttons) fireEvent.click(button)
  await waitFor(() =>
    expect(buttons.map((button) => button.ariaDisabled)).toEqual(["true", "true"]),
  )
  expect(consent.mock.calls).toEqual([[{ accept }]])

  response.resolve({ error: { message: "expired" } })
  expect((await screen.findByRole("alert")).textContent).toContain("expired or failed")
  expect(screen.queryByRole("button")).toBeNull()
})
