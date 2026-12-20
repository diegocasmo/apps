import { z } from "zod"

export const localSignInBody = z.object({ email: z.email() })
