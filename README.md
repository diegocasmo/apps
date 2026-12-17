# Apps

One [pnpm workspace](https://pnpm.io/workspaces) for independent apps and shared packages. See [VISION.md](VISION.md) for the design.

## Set up

Install [mise](https://mise.jdx.dev/getting-started.html), which installs every tool pinned in [mise.toml](mise.toml), and run these commands from the repository root:

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
mise exec -- pnpm run db:start
```

## Scripts

Run every script from the repository root through `mise exec --`. The root [package.json](package.json) runs checks across the workspace and the local database. Each app's `package.json` has its own scripts, run with:

```sh
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run <script>
```

[The Check workflow](.github/workflows/check.yml) runs the root checks on every pull request and push to `main`.

## Run an app

Replace `<app>` with a folder in `apps/`. Copy the app's settings, run its `dev` script and open the Local URL it prints.

```sh
test -e apps/<app>/.env.local || cp apps/<app>/.env.example apps/<app>/.env.local
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run dev
```

## Settings and secrets

Each app reads its settings only in `src/env.ts`, using the checks in [packages/env](packages/env). Commit safe values to the app's `.env.example`; the build uses them. Keep real values in its `.env.local` locally and in its Vercel project when deployed.

## Database

Each app has its own PostgreSQL database, using the client in [packages/db](packages/db). `db:start` runs the PostgreSQL pinned in `mise.toml`, shared by every worktree, with a database for each app that its `.env.example` points to. Keep the pin equal to production's version. In production, each app uses its own Neon database, created in Vercel under Storage and connected to the app's Vercel project.

The root `test` script runs `db:start` first. [A shared setup file](packages/db/src/test-database.ts) gives each test file its own empty, migrated database there and refuses any other database while tests run. An app with migrations adds `setupFiles: ["@apps/db/test-database"]` to its `vitest.config.ts`.

To change an app's tables, edit its `src/schema.ts`, run its `db:generate` script, commit the migration it writes and run `db:migrate`. Both use [the shared Drizzle config](packages/db/src/config.ts).

- Never edit a migration that has been applied anywhere; add a new one.
- Generate migrations on an up-to-date `main`. Drizzle skips a migration older than the last one applied to a database, without an error, so regenerate yours if another one merged first. Then drop the app's local database and run `db:start` and `db:migrate` to rebuild it from `main`'s history.
- Migrate a database before deploying code that needs the change. Keep each change additive: add a column as nullable or with a default, backfill it, and add constraints or remove old columns in later migrations once no code needs them.
- Run one migration at a time per database.
- A failed run applies none of its pending migrations, and Drizzle doesn't print why. To see the error without changing anything, replay every pending migration, in order, in one transaction you roll back: `psql <DATABASE_URL_UNPOOLED> -v ON_ERROR_STOP=1 -c BEGIN -f <first> -f <next> -c ROLLBACK`. Fix the cause and run `db:migrate` again.
- If a migration damages data, restore the database from Neon's history, within the limits of [its plan](https://neon.com/docs/introduction/plans).

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes dependency updates as pull requests. See [renovate.json](renovate.json).

## Add a package

Place shared packages under `packages/`, using [example-lib](packages/example-lib) as the pattern: a `tsconfig.json` that extends [tsconfig.base.json](tsconfig.base.json), and at least one test. Each app or package declares its own dependencies. Pin a shared dependency's version once in the [pnpm catalog](pnpm-workspace.yaml) and use `catalog:` where it's needed.
