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

Replace `<app>` with a folder in `apps/`. Copy the app's settings and fill in the empty ones (the example needs a Google client, see [Sign-in](#sign-in)), apply its migrations, run its `dev` script and open the Local URL it prints.

```sh
test -e apps/<app>/.env.local || cp apps/<app>/.env.example apps/<app>/.env.local
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run db:migrate
mise exec -- pnpm --filter ./apps/<app> --fail-if-no-match run dev
```

## Settings and secrets

Each app reads its settings only in `src/env.ts`, using the checks in [packages/env](packages/env). List every setting the app reads in its `.env.example`, with safe values and secrets left empty; the build uses it. Keep real values in its `.env.local` locally and in its Vercel project when deployed.

## Database

Each app has its own PostgreSQL database, using the client in [packages/db](packages/db). `db:start` runs the PostgreSQL pinned in `mise.toml`, shared by every worktree, with a database for each app that its `.env.example` points to. Keep the pin equal to production's version. In production, each app uses its own Neon database, created in Vercel under Storage and connected to the app's Vercel project.

The root `test` script runs `db:start` first. Each app's `vitest.config.ts` re-exports [the shared test config](vitest.apps.ts). There, every `*.db.test.ts` file gets its own empty, migrated database from [a shared setup file](packages/db/src/test-database.ts), which refuses any other database while tests run. `*.server.test.ts` files run in Node, and other tests in a browser-like DOM.

Give every table we create a `uuid` primary key that defaults to `pg_catalog.uuidv7()`, so new rows stay together in the index. Leave IDs from other services, secrets and the IDs Better Auth supplies itself unchanged. Before migrating any database, check that `psql <DATABASE_URL_UNPOOLED> -c "select current_setting('server_version'), uuid_extract_version(pg_catalog.uuidv7())"` reports the version pinned in `mise.toml` and `7`.

To change an app's tables, edit its `src/schema.ts`, run its `db:generate` script, commit the migration it writes and run `db:migrate`. Both use [the shared Drizzle config](packages/db/src/config.ts).

- Never edit a migration that has been applied anywhere; add a new one.
- Generate migrations on an up-to-date `main`. Drizzle skips a migration older than the last one applied to a database, without an error, so regenerate yours if another one merged first. Then drop the app's local database and run `db:start` and `db:migrate` to rebuild it from `main`'s history.
- Migrate a database before deploying code that needs the change. Keep each change additive: add a column as nullable or with a default, backfill it, and add constraints or remove old columns in later migrations once no code needs them.
- Run one migration at a time per database.
- A failed run applies none of its pending migrations, and Drizzle doesn't print why. To see the error without changing anything, replay every pending migration, in order, in one transaction you roll back: `psql <DATABASE_URL_UNPOOLED> -v ON_ERROR_STOP=1 -c BEGIN -f <first> -f <next> -c ROLLBACK`. Fix the cause and run `db:migrate` again.
- If a migration damages data, restore the database from Neon's history, within the limits of [its plan](https://neon.com/docs/introduction/plans).

## Sign-in

Each app signs people in with Google through [Better Auth](https://better-auth.com/docs/authentication/google), set up in [packages/auth](packages/auth). It asks Google only for `openid` and `email`: who the person is and how to reach them. Its tables, written by that package's `auth:generate` script, reach each app through the app's `src/schema.ts`; run each app's `db:generate` after regenerating them.

[Google requires](https://developers.google.com/identity/protocols/oauth2/policies) a separate Google Cloud project for each deployment tier, and each product gets its own. Create its web client as [Better Auth describes](https://better-auth.com/docs/authentication/google), with `<origin>/api/auth/callback/google` as the redirect URI, and never add a local URL to a production project.

## HTTP API

Each app will serve its product operations at `/api/v1`. [packages/api](packages/api) defines their contract as code: one [Hono route](https://hono.dev/examples/zod-openapi) per operation sets its method, path, request, responses and examples. The OpenAPI document is generated from those routes, and its committed copy, `src/openapi.json`, shows every contract change in review. Handlers attach to the same routes.

- Check in this order: 401 for missing or invalid credentials, with a `WWW-Authenticate: Bearer` challenge; then 400, 415 or 422 for the body, which Hono validates before the handler runs; then 404 for any ID that isn't one of the caller's organizations, malformed or missing IDs included.
- Hono's defaults don't meet this contract: it answers validation errors with 400 and plain JSON, and its media check accepts any JSON type. The app that attaches the handlers maps them to the statuses and problem bodies in the contract, and accepts only `application/merge-patch+json` for a PATCH body.
- Answer an unsupported method with 405 and an `Allow` header, which Next.js's default 405 leaves out.
- Send `Cache-Control: no-store` on every response.
- Return each error as `application/problem+json` whose `detail` tells the caller, often an agent, how to recover.
- Keep compatible changes in v1: new response fields, new optional request fields, new operations and new error statuses. Clients ignore fields they don't know and handle a status they don't know by its class. Any other change, such as removing, renaming or retyping a field, adding a required one or changing a rule, goes to `/api/v2` while v1 keeps running.

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes dependency updates as pull requests. See [renovate.json](renovate.json).

## Add a package

Place shared packages under `packages/`, using [example-lib](packages/example-lib) as the pattern: a `tsconfig.json` that extends [tsconfig.base.json](tsconfig.base.json), and tests. A package tested only through the apps that use it adds a `vitest.config.ts` with `passWithNoTests`, as [packages/auth](packages/auth) does. Each app or package declares its own dependencies. Pin a shared dependency's version once in the [pnpm catalog](pnpm-workspace.yaml) and use `catalog:` where it's needed.
