import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider"
import { getAuth } from "../../../../../auth"

export const GET = (request: Request) => oauthProviderAuthServerMetadata(getAuth())(request)
