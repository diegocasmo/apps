# Apps

One [pnpm workspace](https://pnpm.io/workspaces) for independent apps and shared packages. See [VISION.md](VISION.md) for the design.

## Set up

Install [mise](https://mise.jdx.dev/getting-started.html) and run these commands from the repository root. No global Node.js, pnpm or Turbo installation is needed.

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
```

[mise.toml](mise.toml) pins Node.js and pnpm. The [pnpm catalog](pnpm-workspace.yaml) pins Turbo. Check the installed versions with these commands.

```sh
mise exec -- pnpm exec node --version
mise exec -- pnpm --version
mise exec -- pnpm exec turbo --version
```

## Run the example

From the repository root, copy the example's settings, start the [example](apps/example) and open the Local URL it prints.

```sh
test -e apps/example/.env.local || cp apps/example/.env.example apps/example/.env.local
mise exec -- pnpm --filter @apps/example --fail-if-no-match run dev
```

To check types or build just the example, run the corresponding command from the root.

```sh
mise exec -- pnpm --filter @apps/example --fail-if-no-match run typecheck
mise exec -- pnpm --filter @apps/example --fail-if-no-match run build
```

## Lint and format

[Oxlint](https://oxc.rs/docs/guide/usage/linter) lints and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats every app and shared package from the root. Both skip files in `.gitignore`, so keep generated output there.

```sh
mise exec -- pnpm run lint
mise exec -- pnpm run format:check
mise exec -- pnpm run format
```

To lint one app, pass its path: `mise exec -- pnpm run lint apps/example`.

## Test and check types

[Vitest](https://vitest.dev) runs the tests in each app and shared package. A workspace with no tests fails the run. Vitest doesn't check types, so run both.

```sh
mise exec -- pnpm run test
mise exec -- pnpm run typecheck
```

To test one workspace, name it: `mise exec -- pnpm --filter @apps/example-lib --fail-if-no-match exec vitest run`.

## Build

```sh
mise exec -- pnpm run build
```

This builds every app with the safe values in its `.env.example`. An app without a `build` script or a `.env.example` fails the run.

## Settings and secrets

Each app reads its settings only in `src/env.ts`, using the checks in [packages/env](packages/env). Commit safe values to the app's `.env.example`. Keep real values in its `.env.local` locally and in its Vercel project when deployed.

## Database

Each app has its own Neon Postgres database. The example's is `example_production`. To create one for a new app, in Vercel open Storage, create a Neon database on the Free plan named `<app>_production`, and skip connecting a project until the app is deployed. To connect locally, open the app's database in Vercel, copy `DATABASE_URL` from its `.env.local` tab and set it in the app's `.env.local`.

To check which database the example reaches, start it and send a request to `/db-check` at the Local URL it prints. It works only in development.

```sh
curl -X POST <Local URL>/db-check
```

The `neon_project` it returns should match the Neon ID on the database's page in Vercel, and `database` should match the database name in `DATABASE_URL`.

## CI

[The Check workflow](.github/workflows/check.yml) runs on every pull request and push to `main`.

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes dependency updates as pull requests. See [renovate.json](renovate.json).

## Check the workspace

```sh
mise exec -- pnpm -r list --depth -1
mise exec -- pnpm exec turbo ls
```

Both lists should include `@apps/example` in `apps/example` and `@apps/example-lib` in `packages/example-lib`. Place shared packages under `packages/`, using [example-lib](packages/example-lib) as the pattern: a `tsconfig.json` that extends [tsconfig.base.json](tsconfig.base.json), and at least one test.

Each app or shared package declares its own dependencies in its `package.json`. For a shared dependency, pin its version once in the catalog and use `catalog:` in each package that needs it.
