import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { Approve } from "./approve"

const consent = vi.hoisted(() => vi.fn())
vi.mock("../../auth-client", () => ({ authClient: { oauth2: { consent } } }))

test("the owner's first answer is the only one sent", async () => {
  const response = Promise.withResolvers()
  consent.mockReturnValue(response.promise)
  render(<Approve />)
  const buttons = screen.getAllByRole<HTMLButtonElement>("button")

  fireEvent.click(screen.getByRole("button", { name: "Allow" }))
  expect(buttons.map((button) => button.disabled)).toEqual([true, true])
  for (const button of buttons) fireEvent.click(button)
  expect(consent).toHaveBeenCalledTimes(1)

  await act(async () => response.resolve({ error: { message: "expired" } }))
  expect(screen.getByText(/expired or failed/)).toBeTruthy()
})
