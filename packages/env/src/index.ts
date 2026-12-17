import { z } from "zod";

export const origin = z
  .url({ protocol: /^https?$/ })
  .transform((value) => new URL(value))
  .refine((url) => url.href === `${url.origin}/`)
  .transform((url) => url.origin);

// pg reads a URL without a scheme as a socket path and sends the password as the
// database name, which the server then echoes back in its error. URL.parse, unlike
// new URL, can't throw an error that carries the value.
export const postgresUrl = z.url({ protocol: /^postgres(ql)?$/ }).refine((value) => {
  const url = URL.parse(value);
  return Boolean(url?.hostname && url.username && url.pathname.length > 1);
});

// Better Auth only warns about a shorter secret; refuse it so a weak one can't ship.
export const secret = z.string().min(32);

export const text = z.string();

// Throws only the setting's name: Zod's own errors can carry the value, which may be a secret.
// Zod also strips spaces and control characters that pg would keep, so those are rejected here.
export function read<T>(name: string, value: string | undefined, schema: z.ZodType<T>): T {
  if (!value?.trim()) throw new Error(`Missing ${name}`);
  const result = schema.safeParse(value);
  if (value !== value.trim() || /[\r\n\t]/.test(value) || !result.success) {
    throw new Error(`Invalid ${name}`);
  }
  return result.data;
}
