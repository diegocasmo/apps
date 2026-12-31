import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync } from "node:fs"
import { createInterface } from "node:readline"

// Next also loads the app's .env.local, but settings win.
export async function startApp(app: string, settings: Partial<Record<string, string>>) {
  if (!existsSync(`${app}/.next/BUILD_ID`))
    throw new Error(`No build in ${app}. Run "pnpm run build" from the repository root first.`)
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"],
    {
      cwd: app,
      env: { ...settings, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
      killSignal: "SIGKILL",
    },
  )
  const exited = once(server, "exit")
  const stop = async () => {
    server.kill()
    await exited
  }
  let log = ""
  server.stderr.on("data", (chunk) => (log += chunk))
  let url: string | undefined
  for await (const line of createInterface({ input: server.stdout })) {
    log += `${line}\n`
    url ??= /Local:\s+(http:\S+)/.exec(line)?.[1]
    if (line.includes("Ready")) break
  }
  if (!url) {
    await stop()
    throw new Error(`the server didn't start\n${log}`)
  }
  return { url, stop, log: () => log }
}
