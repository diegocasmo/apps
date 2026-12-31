import { expect, onTestFinished, test, vi } from "vitest"
import { authClient } from "./auth-client"

test("an auth answer that stops partway fails instead of hanging", async () => {
  const deadline = new AbortController()
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
  const send = vi.fn<typeof fetch>(async (_, init) => {
    const body = new ReadableStream({
      start: (stream) =>
        init?.signal?.addEventListener("abort", () => stream.error(new Error("timeout"))),
    })
    return new Response(body, { headers: { "content-type": "application/json" } })
  })
  vi.stubGlobal("fetch", send)
  onTestFinished(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  const result = authClient.signOut()
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  deadline.abort()
  await expect(result).rejects.toThrow("timeout")
})
