import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { Disconnect } from "./disconnect"

const request = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock("../auth-client", () => ({ authClient: { $fetch: request } }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

test("disconnect sends one request at a time, then refreshes the page", async () => {
  const response = Promise.withResolvers()
  request.mockReturnValue(response.promise)
  render(<Disconnect clientId="direct" />)
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Disconnect" })

  fireEvent.click(button)
  expect(button.ariaDisabled).toBe("true")
  fireEvent.click(button)
  expect(request.mock.calls).toEqual([
    ["/connections/disconnect", { method: "POST", body: { clientId: "direct" } }],
  ])

  await act(async () => response.resolve({ data: {}, error: null }))
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(button.ariaDisabled).toBe("false")
})

test("a failed disconnect says so and can be retried", async () => {
  request.mockReset().mockResolvedValue({ data: null, error: { message: "failed" } })
  refresh.mockReset()
  render(<Disconnect clientId="direct" />)
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Disconnect" })))
  expect(screen.getByRole("alert").textContent).toContain("failed")
  expect(refresh).not.toHaveBeenCalled()
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Disconnect" }).ariaDisabled).toBe(
    "false",
  )
})
