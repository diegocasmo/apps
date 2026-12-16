/// <reference types="node" />
import { globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseEnv } from "node:util";
import { expect, test } from "vitest";
import { origin } from "./index";

// Google sign-in matches the local callback port exactly, so each app keeps a fixed dev port.
const root = join(import.meta.dirname, "../../..");
const apps = globSync("apps/*/package.json", { cwd: root }).map((file) => {
  const dir = join(root, dirname(file));
  const devScript: string = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts.dev;
  const env = parseEnv(readFileSync(join(dir, ".env.example"), "utf8"));
  return {
    name: dirname(file),
    devPort: devScript.match(/--port (\d+)/)?.[1],
    originPort: new URL(origin("APP_ORIGIN", env.APP_ORIGIN)).port,
  };
});

test.each(apps)("$name runs dev on its APP_ORIGIN port", ({ devPort, originPort }) => {
  expect(devPort).toBe(originPort);
});

test("each app has its own dev port", () => {
  const ports = apps.map(({ devPort }) => devPort);
  const shared = apps.filter(({ devPort }, i) => ports.indexOf(devPort) !== i);
  expect(shared.map(({ name }) => name)).toEqual([]);
});
