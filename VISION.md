# Vision

Keep independent products in one repository. Start each from a working example, share fixes and deploy each product independently.

## One app per product

Each product is a Next.js app written in strict TypeScript. It has its own users, organizations, sessions, database and secrets. Signing up for one product gives you no access to another.

Use pnpm and Turborepo to share packages and dependency versions. Keep common behavior in shared packages so a fix reaches every app that uses it.

Use Better Auth for sign-in, Drizzle with PostgreSQL on Neon for data and shadcn/ui for the web app. Make every app fast, accessible and easy to use on any screen.

Host each app as its own Vercel project, next to its Neon database, created through Vercel.

## One API for every client

Each app serves these paths on one host.

| Path             | Purpose                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `/`              | Public homepage with a product preview and sign-up.                                      |
| `/app`           | Use the product in a browser.                                                            |
| `/api/{version}` | Use the product directly over HTTP.                                                      |
| `/api/auth`      | Sign in and out of the browser and approve direct clients, following OAuth. Unversioned. |
| `/mcp`           | Use the product through the Model Context Protocol (MCP).                                |

The web app, MCP and direct clients use the same HTTP API for every product operation.

A local client, such as a script in a terminal, gets permission the way an OAuth native app does, with the authorization code flow, PKCE and a loopback redirect: the owner approves it in the browser, and it receives a short-lived token for this product's API alone. It never receives the browser session or Google's tokens. Each app issues these tokens itself, with Better Auth's OAuth provider, and the owner can revoke each client.

Design every API for agents and people. Agents should be able to discover, understand and use it without human guidance.

## The working example

Deploy `apps/example` with real Google sign-in and a real database. Anyone can sign up. Google is the first sign-in option.

Check builds, tests, types, lint and formatting in CI. Use Oxlint for lint, Oxfmt for formatting and Vitest for tests. Create new apps from the tested example without copying its secrets or data.

Keep `AGENTS.md` short and link to shared docs. Point agents to the docs that ship inside installed packages, like the Next.js block that `next dev` writes into each app's `AGENTS.md`. Consider a skill for a workflow we repeat, or one from the maintainers of a package we use. Add it only if it covers what the package's docs don't or stops a mistake agents keep making. Keep skills in `.agents/skills`, link `.claude/skills` to it so Claude Code and Codex share one copy, and lock skills from other repositories in `skills-lock.json`.

## Open questions

- How should MCP get permission to call the API on a user’s behalf?

## Later

Add maintainer guidance once its package is in use: Drizzle's skill with drizzle-kit 1.0, shadcn/ui's skill with shadcn/ui, the AI SDK's skill with the AI SDK and Turborepo's `agentGuidance` once scripts run `turbo`. Revisit the React, web design, Better Auth and Neon skills when agents keep making the same mistakes there.

Invitations, other roles, permission scopes for API clients, more sign-in providers and billing can wait. Before choosing a payment provider, verify seller payouts in Panama and how well its tools work for agents.
