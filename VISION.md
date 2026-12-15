- TypeScript fully with https://nextjs.org/
- Uses pnpm and turborepo
- PlanetScale DB
- PostgreSQL
- https://orm.drizzle.team/ for ORM (it has skills of its own)
- Social sign on with Google (can be extended to more providers) with https://better-auth.com/docs/authentication/google
- Users, organizations, user organizations
- When a user signs up, an organization is automatically created for them, and
they become their user organization owner
- As a starting point, this is the only setup allowed, but long term, if needed,
  this allows users to invite to their organizations with different roles
(viewer, etc)
- Indexes, associations, cascade delete, etc?
- The app is API-first, everything is public, endpoints correctly versioned, and follows CRUD by default
- MCP by default: https://better-auth.com/docs/plugins/mcp
- The Web, MCP, and really any client, all consume the same API
- UI Design system is https://ui.shadcn.com/
- UI is fast, and responsive
- Consider using (but deeply research if others might be best)
    - https://www.skills.sh/vercel-labs/agent-skills/vercel-react-best-practices
    - https://www.skills.sh/vercel-labs/agent-skills/vercel-composition-patterns
    - https://www.skills.sh/vercel/turborepo/turborepo
    - https://www.skills.sh/vercel/ai/ai-sdk
    - https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines
- Designed from the ground up to be consumed by users and agents (A11Y, UX, AX,
etc)
- CI setup to run tests, types, lint etc
- linting with ???
- tests with ??
- renovate/dependabot
