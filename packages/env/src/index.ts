// Errors name the setting but never echo its value, which may be a secret.
export function origin(name: string, value: string | undefined): string {
  if (!value?.trim()) throw new Error(`Missing ${name}`);

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Invalid ${name}`);
  }

  const isHttp = url.protocol === "https:" || url.protocol === "http:";
  const isOriginOnly =
    url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
  if (!isHttp || !isOriginOnly) throw new Error(`Invalid ${name}`);
  return url.origin;
}
