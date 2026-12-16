// Errors name the setting but never echo its value, which may be a secret.
export function origin(name: string, value: string | undefined): string {
  const url = parseUrl(name, value);
  const isHttp = url.protocol === "https:" || url.protocol === "http:";
  const isOriginOnly =
    url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
  if (!isHttp || !isOriginOnly) throw new Error(`Invalid ${name}`);
  return url.origin;
}

// pg reads a URL without a scheme as a socket path and sends the password as the
// database name, which the server then echoes back in its error.
export function postgresUrl(name: string, value: string | undefined): string {
  const url = parseUrl(name, value);
  const isPostgres = url.protocol === "postgresql:" || url.protocol === "postgres:";
  if (!isPostgres || !url.hostname || !url.username || url.pathname.length < 2) {
    throw new Error(`Invalid ${name}`);
  }
  return value as string;
}

function parseUrl(name: string, value: string | undefined): URL {
  if (!value?.trim()) throw new Error(`Missing ${name}`);
  // URL trims spaces but pg doesn't, so a padded value would pass here and break there.
  if (value !== value.trim()) throw new Error(`Invalid ${name}`);
  try {
    return new URL(value);
  } catch {
    throw new Error(`Invalid ${name}`);
  }
}
