import type { Send } from "./client"

// The signal also covers reading the body, which Better Auth's own timeout doesn't.
export const fetchWithDeadline: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(15_000) })

export const sendFromPage: Send = async (path, init) => {
  const response = await fetchWithDeadline(path, init)
  if (response.status !== 401) return response
  // The session ended elsewhere, and a new page load drops everything this page still shows.
  if (init.method === "GET") location.reload()
  else location.replace("/app?error=session_ended")
  return new Promise<never>(() => {})
}
