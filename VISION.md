# Vision

Keep independent products in one repository. Start each from a working example, share fixes and deploy each product independently.

## One app per product

Each product is a Next.js app written in strict TypeScript. It has its own users, organizations, sessions, database and secrets. Signing up for one product gives you no access to another.

Use pnpm and Turborepo to share packages and dependency versions. Keep common behavior in shared packages so a fix reaches every app that uses it.

Use Better Auth for sign-in, Drizzle with PostgreSQL on Neon for data and shadcn/ui for the web app. Make every app fast, accessible and easy to use on any screen.

Host each app as its own Vercel project, next to its Neon database, created through Vercel.

## One API for every client

Each app serves these paths on one host.

| Path                          | Purpose                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `/`                           | Public homepage with a product preview and sign-up.                               |
| `/app`                        | Use the product in a browser.                                                     |
| `/api/{version}`              | Use the product directly over HTTP.                                               |
| `/docs`                       | Read how to call the API, without signing in.                                     |
| `/llms.txt`                   | Find the API and how to connect over MCP, written for agents, without signing in. |
| `/robots.txt`, `/sitemap.xml` | Find the public pages for people, `/` and `/docs`.                                |
| `/.well-known/api-catalog`    | Find the API, its OpenAPI document and its docs, without signing in.              |
| `/.well-known/oauth-*`        | Find how an MCP client gets permission, without signing in.                       |
| `/api/auth`                   | Sign in and out of the browser and approve clients, following OAuth. Unversioned. |
| `/mcp`                        | Use the product through the Model Context Protocol (MCP).                         |

The web app, MCP and direct clients use the same HTTP API for every product operation.

The web app calls the API with its session cookie. A session lasts 7 days, and the first API call a day or more after sign-in or its last renewal renews it for 7 more, with no absolute limit. Signing out ends it at once. A write that carries cookies must come from the app's own origin.

A local client, such as a script in a terminal, gets permission the way an OAuth native app does, with the authorization code flow, PKCE and a loopback redirect: the owner approves it in the browser, and it receives a short-lived token for this product's API alone. It never receives the browser session or Google's tokens. Each app issues these tokens itself, with Better Auth's OAuth provider.

An MCP client gets permission with the same code flow and PKCE, and receives a token for `/mcp` alone. It identifies itself with a Client ID Metadata Document, which MCP recommends when client and server have no prior relationship. We offer MCP clients no dynamic client registration and no pre-registered IDs. `/mcp` never passes its token on: it calls the HTTP API in the same process, as the owner it verified.

A local or MCP client can renew its token without asking the owner again. Renewal stays open while the client renews at least every 30 days, with no absolute limit, so only a client left idle longer needs approval again. A client stays connected after the owner signs out of the browser, until the owner disconnects it. The web app lists each connected client, and disconnecting one ends its access right away, wherever it runs.

Design every API for agents and people. Agents should be able to discover, understand and use it without human guidance.

## The working example

Deploy `apps/example` with real Google sign-in and a real database. Anyone can sign up. Google is the first sign-in option.

Check builds, tests, types, lint and formatting in CI. Use Oxlint for lint, Oxfmt for formatting and Vitest for tests. Create new apps from the tested example without copying its secrets or data.

Keep `AGENTS.md` short and link to shared docs. Point agents to the docs that ship inside installed packages, like the Next.js block that `next dev` writes into each app's `AGENTS.md`. Consider a skill for a workflow we repeat, or one from the maintainers of a package we use. Add it only if it covers what the package's docs don't or stops a mistake agents keep making. Keep skills in `.agents/skills`, link `.claude/skills` to it so Claude Code and Codex share one copy, and lock skills from other repositories in `skills-lock.json`.

## Later

Add maintainer guidance once its package is in use: Drizzle's skill with drizzle-kit 1.0, shadcn/ui's skill with shadcn/ui, the AI SDK's skill with the AI SDK and Turborepo's `agentGuidance` once scripts run `turbo`. Revisit the React, web design, Better Auth and Neon skills when agents keep making the same mistakes there.

Invitations, other roles, permission scopes for API clients, more sign-in providers and billing can wait. Before choosing a payment provider, verify seller payouts in Panama and how well its tools work for agents.
