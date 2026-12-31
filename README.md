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

To work in a separate git worktree, create it with the root `worktree` script. It links each app's existing `.env.local` from the main checkout:

```sh
mise exec -- pnpm run worktree <path> <branch>
```

## Settings and secrets

Each app reads its settings only in `src/env.ts`, using the checks in [packages/env](packages/env). List every setting the app reads in its `.env.example`, with safe values and secrets left empty; the build uses it. Keep real values in its `.env.local` locally and in its Vercel project when deployed.

## Database

Each app has its own PostgreSQL database, using the client in [packages/db](packages/db). `db:start` runs the PostgreSQL pinned in `mise.toml`, shared by every worktree, with a database for each app that its `.env.example` points to. In production, each app uses its own Neon database, created in Vercel under Storage and connected to the app's Vercel project.

The root `test` script runs `db:start` first. Each app's `vitest.config.ts` re-exports [the shared test config](vitest.apps.ts). There, every `*.db.test.ts` and `*.browser.test.ts` file gets its own empty, migrated database from [a shared setup file](packages/db/src/test-database.ts), which refuses any other database while tests run. `*.server.test.ts` files run in Node. `*.browser.test.ts` files drive the last `build` in your installed Chrome and run only with the root `test:browser` script. Other tests run in a browser-like DOM.

Give every table we create a `uuid` primary key that defaults to `pg_catalog.uuidv7()`, so new rows stay together in the index. Leave IDs from other services, secrets and the IDs Better Auth supplies itself unchanged.

Each app defines its tables in `src/schema.ts`. Apply its migrations with `db:migrate`, which uses [the shared Drizzle config](packages/db/src/config.ts).

- Migrate a database before deploying code that needs the change. Keep each change additive: add a column as nullable or with a default, backfill it, and add constraints or remove old columns in later migrations once no code needs them.
- If a migration damages data, restore the database from Neon's history, within the limits of [its plan](https://neon.com/docs/introduction/plans).

## Sign-in

Each app signs people in with Google through [Better Auth](https://better-auth.com/docs/authentication/google), set up in [packages/auth](packages/auth). It asks Google only for `openid` and `email`: who the person is and how to reach them. Its tables, written by that package's `auth:generate` script, reach each app through the app's `src/schema.ts`. The [organization and membership tables](packages/auth/src/organization.ts) are written by hand and reach each app the same way.

Under `next dev`, `/` and `/app` also offer **Sign in locally**: type any email to become that user, no Google needed. It isn't part of a production build.

[Google requires](https://developers.google.com/identity/protocols/oauth2/policies) a separate Google Cloud project for each deployment tier, and each product gets its own. Create its web client as [Better Auth describes](https://better-auth.com/docs/authentication/google), with `<origin>/api/auth/callback/google` as the redirect URI, and never add a local URL to a production project.

## HTTP API

Each app serves its operations under `/api/{version}`. Each operation is a [Hono route](https://hono.dev/examples/zod-openapi) that sets its method, path, request, responses and examples. Each app serves an OpenAPI document of the operations it serves at `/api/{version}/openapi.json`, which anyone can read without signing in. `/docs` renders it for people, starting with [the steps](packages/api/src/steps.ts) to connect from a terminal. The app's committed `openapi.json` shows every contract change in review. Operations every app shares, such as organizations, live with their handlers in [packages/api](packages/api). Operations specific to one product live in that app. TypeScript clients call the API through [`@apps/api/client`](packages/api/src/client.ts), with a function that sends each request as their caller. It returns every failure as an `error` instead of throwing, and [a test](packages/api/src/entries.test.ts) keeps it free of server and database code. An app calls its own operations with the same `request` helper.

A script or terminal calls the API with an access token, which it gets the way an OAuth native app does ([RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html)): the authorization code flow with PKCE (`S256`) at `<origin>/api/auth/oauth2/authorize` and `/api/auth/oauth2/token`, as the public client `direct`, with the redirect `http://127.0.0.1:<any port>/callback` and the scopes `api offline_access`. The owner approves it in the browser the first time. On a 401 with `error="invalid_token"`, renew once with the refresh token, keep the new one it returns and retry. If renewal fails, authorize again. Once the owner disconnects the client at `/app`, its next call gets that 401 and renewal fails. [The tests](apps/example/src/api-tokens.db.test.ts) run the whole flow.

Within a version, add only response fields, optional request fields, operations and error statuses. Any other change goes to a new version while the old one keeps running. On a pull request, CI fails a change that breaks this, using the rules in [.oasdiff.yaml](.oasdiff.yaml).

## MCP

Each app serves the [Model Context Protocol](https://modelcontextprotocol.io) at `/mcp`, set up in [packages/mcp](packages/mcp). Its tools call the app's own API. Connect a client to `<origin>/mcp`, then approve it in the browser:

```sh
claude mcp add --transport http <app> <origin>/mcp && claude mcp login <app>
codex mcp add <app> --url <origin>/mcp && codex mcp login <app>
```

Tested with Claude Code 2.1.358 and Codex 0.180.0: connect, approve, renew after the owner signs out, and disconnect.

- A client identifies itself with a [Client ID Metadata Document](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#client-id-metadata-documents), an HTTPS address the app must be able to fetch. It must send `resource=<origin>/mcp`, as the spec requires, or its token is refused.
- Its token works only at `/mcp`. Server code calls the API for the owner `/mcp` verified by passing `{ userId }` as the second argument of the API's `fetch`, never the client's token.
- Every device running the same client shares one client ID. If one reuses a refresh token more than 30 seconds after renewing it, all of that owner's devices on that client must log in again.

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes dependency updates as pull requests. See [renovate.json](renovate.json).

## Add a package

Place shared packages under `packages/`, with tests. A package tested only through the apps that use it adds a `vitest.config.ts` with `passWithNoTests`, as [packages/auth](packages/auth) does. Each app or package declares its own dependencies.
