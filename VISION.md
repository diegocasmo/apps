# Vision

Keep independent products in one repository. Start each from a working
example, share code and deploy each product independently.

## One app per product

Each product is a Next.js app written in strict TypeScript. It has its own
accounts, sessions, database and secrets. Signing up for one product gives
you no access to another.

Use pnpm and Turborepo to share packages and dependency versions. Keep common
behavior in shared packages so a fix reaches every app that uses it.

## One API for every client

Each app serves these paths on one host.

| Path | Purpose |
| --- | --- |
| `/` | Public homepage with a product preview and sign-up. |
| `/app` | Use the product in a browser. |
| `/api/{version}` | Use the product directly over HTTP. |
| `/mcp` | Use the product through the Model Context Protocol (MCP). |

The web app, MCP and direct clients use the same HTTP API for every product
operation.

Design every API for agents and people. Agents should be able to discover,
understand and use it without human guidance.

Anyone can sign up. Google is the first sign-in option.
At sign-up, the app creates one private organization called “My organization”
and makes the new user its owner.
Before a rename, the API checks that the user owns the organization and
that the client has permission to rename it.

## The working example

Make the web app fast, accessible and easy to use on any screen.

Deploy `apps/example` with real Google sign-in through Better Auth. Use
Drizzle with PostgreSQL on PlanetScale and build the UI with shadcn/ui.
Check builds, tests, types, lint and formatting in CI. Create new apps
from the tested example without copying its secrets or data.

Keep `AGENTS.md` short and link to shared docs. Prefer skills from package
maintainers that work across coding tools. Evaluate guidance for Next.js,
React performance and composition, Turborepo, Drizzle, web design and the AI SDK.

## Later

Invitations, other roles, more sign-in providers and billing can wait.
Before choosing a payment provider, verify seller payouts in Panama and
how well its tools work for agents.
