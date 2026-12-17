# Vision

Keep independent products in one repository. Start each from a working example, share fixes and deploy each product independently.

## One app per product

Each product is a Next.js app written in strict TypeScript. It has its own users, organizations, sessions, database and secrets. Signing up for one product gives you no access to another.

Use pnpm and Turborepo to share packages and dependency versions. Keep common behavior in shared packages so a fix reaches every app that uses it.

Use Better Auth for sign-in, Drizzle with PostgreSQL on Neon for data and shadcn/ui for the web app. Make every app fast, accessible and easy to use on any screen.

Host each app as its own Vercel project, next to its Neon database, created through Vercel.

## One API for every client

Each app serves these paths on one host.

| Path             | Purpose                                                       |
| ---------------- | ------------------------------------------------------------- |
| `/`              | Public homepage with a product preview and sign-up.           |
| `/app`           | Use the product in a browser.                                 |
| `/api/{version}` | Use the product directly over HTTP.                           |
| `/api/auth`      | Sign in and out of the browser, following OAuth. Unversioned. |
| `/mcp`           | Use the product through the Model Context Protocol (MCP).     |

The web app, MCP and direct clients use the same HTTP API for every product operation.

Design every API for agents and people. Agents should be able to discover, understand and use it without human guidance.

## The working example

Deploy `apps/example` with real Google sign-in and a real database. Anyone can sign up. Google is the first sign-in option.

Check builds, tests, types, lint and formatting in CI. Use Oxlint for lint, Oxfmt for formatting and Vitest for tests. Create new apps from the tested example without copying its secrets or data.

Keep `AGENTS.md` short and link to shared docs. Prefer skills from package maintainers that work across coding tools.

## Open questions

- How should direct clients and MCP get permission to call the API on a user’s behalf?
- Which skills for Next.js, React, Turborepo, Drizzle, web design and the AI SDK add value beyond the package docs?

## Later

Invitations, other roles, permission scopes for API clients, more sign-in providers and billing can wait. Before choosing a payment provider, verify seller payouts in Panama and how well its tools work for agents.
