import { loadLocalEnv } from "./local"

// At import, not in a config function, so Next keeps these values when it reloads env files.
// Builds read only their host's settings.
if (process.env.NODE_ENV === "development") {
  const { file, missing } = loadLocalEnv()
  if (missing.length) throw new Error(`Missing ${missing.join(", ")}: add to ${file}`)
}

export default {}
