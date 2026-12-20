import type { BetterAuthPlugin } from "better-auth"
import { createAuthEndpoint } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { z } from "zod"
import { localSignInBody } from "./local-sign-in-body"

export const localSignIn = {
  id: "local-sign-in",
  endpoints: {
    signInLocal: createAuthEndpoint(
      "/sign-in/local",
      {
        method: "POST",
        body: localSignInBody.extend({ oauth_query: z.string().optional() }),
      },
      async (ctx) => {
        const { internalAdapter } = ctx.context
        const found = await internalAdapter.findUserByEmail(ctx.body.email)
        const user =
          found?.user ??
          (await internalAdapter.createUser(
            { email: ctx.body.email, name: "" },
            { method: "local" },
          ))
        const session = await internalAdapter.createSession(user.id)
        await setSessionCookie(ctx, { session, user })
        return ctx.json({ user })
      },
    ),
  },
} satisfies BetterAuthPlugin
