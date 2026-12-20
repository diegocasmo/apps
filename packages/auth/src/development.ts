// Must stay this literal: `next build` replaces it with "production", so no setting read at
// runtime can turn on what it guards. Only `next build --debug-prerender` or
// `experimental.allowDevelopmentBuild` compile it as "development".
export const isDevelopment = () => process.env.NODE_ENV === "development"
