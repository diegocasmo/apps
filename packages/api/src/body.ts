import { malformedBodyProblem, maxBodyKiB, type Problem, tooLargeProblem } from "./http"

const maxBodySize = maxBodyKiB * 1024

// Returns a copy of the request once its whole body has arrived, or the problem to answer with.
// Call it before checking the caller: one checked first could hold its body back until its access
// ended, then still finish.
export async function bufferBody(request: Request): Promise<Request | Problem> {
  if (Number(request.headers.get("content-length")) > maxBodySize) return tooLargeProblem
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    for await (const chunk of request.body ?? []) {
      size += chunk.length
      if (size > maxBodySize) return tooLargeProblem
      chunks.push(chunk)
    }
  } catch {
    return malformedBodyProblem
  }
  // Next's request throws when passed whole to new Request.
  const { url, method, headers, signal } = request
  return new Request(url, { method, headers, signal, body: size ? new Blob(chunks) : null })
}
