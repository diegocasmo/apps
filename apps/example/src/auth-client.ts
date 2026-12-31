import { oauthProviderClient } from "@better-auth/oauth-provider/client"
import { createAuthClient } from "better-auth/client"
import { fetchWithDeadline } from "@apps/api/browser"

// oauthProviderClient carries a client's pending approval through sign-in and consent.
export const authClient = createAuthClient({
  plugins: [oauthProviderClient()],
  fetchOptions: { customFetchImpl: fetchWithDeadline },
})
