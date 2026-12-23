import type { Send } from "./client"

export const sendFromPage: Send = async (path, init) => {
  const response = await fetch(path, init)
  if (response.status !== 401) return response
  // The session ended elsewhere, and a reload drops everything this page still shows.
  location.reload()
  return new Promise<never>(() => {})
}
