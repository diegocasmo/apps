# Apps

One [pnpm workspace](https://pnpm.io/workspaces) for independent apps and shared packages. See [VISION.md](VISION.md) for the design.

## Set up

Install [mise](https://mise.jdx.dev/getting-started.html) and run these commands from the repository root. No global Node.js, pnpm, Turbo or PostgreSQL installation is needed. On a minimal Ubuntu, first install `libatomic1`, which Node.js needs.

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm run db:start
```

[mise.toml](mise.toml) pins Node.js, pnpm and PostgreSQL. The [pnpm catalog](pnpm-workspace.yaml) pins Turbo. Check the installed versions with these commands.

```sh
mise exec -- pnpm exec node --version
mise exec -- pnpm --version
mise exec -- pnpm exec turbo --version
```

## Run an app

Replace `<app>` with a folder in `apps/`, such as `example`. From the repository root, copy the app's settings, start it and open the Local URL it prints.

```sh
test -e apps/<app>/.env.local || cp apps/<app>/.env.example apps/<app>/.env.local
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run dev
```

To check types or build one app, run the corresponding command from the root.

```sh
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run typecheck
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run build
```

## Lint and format

[Oxlint](https://oxc.rs/docs/guide/usage/linter) lints and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats every app and shared package from the root. Both skip files in `.gitignore`, so keep generated output there.

```sh
mise exec -- pnpm run lint
mise exec -- pnpm run format:check
mise exec -- pnpm run format
```

To lint one app, pass its path: `mise exec -- pnpm run lint apps/<app>`.

## Test and check types

[Vitest](https://vitest.dev) runs the tests in each app and shared package. A workspace with no tests fails the run. Vitest doesn't check types, so run both.

```sh
mise exec -- pnpm run test
mise exec -- pnpm run typecheck
```

To test one workspace, pass its folder: `mise exec -- pnpm --filter ./packages/example-lib --fail-if-no-match exec vitest run`.

## Build

```sh
mise exec -- pnpm run build
```

This builds every app with the safe values in its `.env.example`. An app without a `build` script or a `.env.example` fails the run.

## Settings and secrets

Each app reads its settings only in `src/env.ts`, using the checks in [packages/env](packages/env). Commit safe values to the app's `.env.example`. Keep real values in its `.env.local` locally and in its Vercel project when deployed.

## Database

Each app has its own PostgreSQL database, using the client in [packages/db](packages/db). Locally, `db:start` runs the PostgreSQL version pinned in `mise.toml` on `127.0.0.1:5433`, shared by every worktree of the repository, and creates a `<app>_development` database for each app. Its settings are in the app's `.env.example`. `db:stop` stops it. Keep the pin equal to the production version.

In production, each app has its own Neon database, created in Vercel under Storage on the Free plan, named `<app>_production` and connected to the app's Vercel project when it is deployed.

### Schema changes

Define an app's tables in its `src/schema.ts`. Generate a migration from it, then apply it to the app's local database:

```sh
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run db:generate
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run db:migrate
```

`db:migrate` reads the database only from the app's `.env.local`, and refuses any host but `127.0.0.1`. To migrate production, copy `DATABASE_URL_UNPOOLED` from the database's `.env.local` tab in Vercel into `apps/<app>/.env.migrate`, which git ignores, then run:

```sh
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run db:migrate:production
```

Both print the database before they change it. Rules:

- Commit each generated migration with the schema change. Never edit a migration that has been applied anywhere; add a new one.
- Migrate production from an up-to-date `main`. Merge a migration in its own pull request, migrate, then merge the code that needs it, so the running app never sees a missing table or column.
- Keep each change additive: add a column as nullable or with a default, backfill it, and add constraints or remove old columns in later migrations once no code needs them.
- Run one migration at a time per database.
- A failed run applies none of its pending migrations. If no other database has applied the failed migration, delete it, fix the schema and generate it again. Otherwise fix the data that made it fail and run it again.
- A migration older than the last one applied to a database is refused. Delete it and generate it again on top of the newer ones.
- If a migration damages data, restore the database from Neon's history, within the limits of [its plan](https://neon.com/docs/introduction/plans).

## CI

[The Check workflow](.github/workflows/check.yml) runs on every pull request and push to `main`.

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes dependency updates as pull requests. See [renovate.json](renovate.json).

## Check the workspace

```sh
mise exec -- pnpm -r list --depth -1
mise exec -- pnpm exec turbo ls
```

Both lists should include every folder in `apps/` and `packages/`. Place shared packages under `packages/`, using [example-lib](packages/example-lib) as the pattern: a `tsconfig.json` that extends [tsconfig.base.json](tsconfig.base.json), and at least one test.

Each app or shared package declares its own dependencies in its `package.json`. For a shared dependency, pin its version once in the catalog and use `catalog:` in each package that needs it.
