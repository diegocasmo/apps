# Apps

One [pnpm workspace](https://pnpm.io/workspaces) for independent apps and shared packages. See [VISION.md](VISION.md) for the design.

## Set up

Install [mise](https://mise.jdx.dev/getting-started.html) and run these commands from the repository root. No global Node.js, pnpm or Turbo installation is needed.

```sh
mise install
mise exec -- pnpm install --frozen-lockfile
```

[mise.toml](mise.toml) pins Node.js and pnpm. The [pnpm catalog](pnpm-workspace.yaml) pins Turbo. Check the installed versions with these commands.

```sh
mise exec -- pnpm exec node --version
mise exec -- pnpm --version
mise exec -- pnpm exec turbo --version
```

## Run the example

From the repository root, start the [example](apps/example) and open [localhost:3001](http://localhost:3001).

```sh
mise exec -- pnpm --filter @apps/example --fail-if-no-match run dev
```

To check types or build just the example, run the corresponding command from the root.

```sh
mise exec -- pnpm --filter @apps/example --fail-if-no-match run typecheck
mise exec -- pnpm --filter @apps/example --fail-if-no-match run build
```

## Lint and format

[Oxlint](https://oxc.rs/docs/guide/usage/linter) lints and [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) formats every app and shared package from the root. Both skip files in `.gitignore`, so keep generated output there.

```sh
mise exec -- pnpm run lint
mise exec -- pnpm run format:check
mise exec -- pnpm run format
```

To lint one app, pass its path: `mise exec -- pnpm run lint apps/example`.

## Test and check types

[Vitest](https://vitest.dev) runs the tests in each app and shared package. A workspace with no tests fails the run. Vitest doesn't check types, so run both.

```sh
mise exec -- pnpm run test
mise exec -- pnpm run typecheck
```

To test one workspace, name it: `mise exec -- pnpm --filter @apps/example-lib --fail-if-no-match exec vitest run`.

## Build

```sh
mise exec -- pnpm run build
```

This builds every app. An app without a `build` script fails the run.

## CI

[The Check workflow](.github/workflows/check.yml) runs on every pull request and push to `main`. It installs the tools from `mise.toml`, then runs format, lint, typecheck, test and build. It fails if any check changes a file.

## Dependency updates

[Renovate](https://docs.renovatebot.com) proposes updates as pull requests, configured in [renovate.json](renovate.json). It covers the catalog, the tools in `mise.toml`, `packageManager` and the pinned actions. It waits until a release is at least 2 days old. Pull requests for Dependabot alerts skip this wait, but GitHub raises no alerts for actions pinned by SHA. Its dashboard issue lists pending updates. Merge each one by hand after `check` passes.

## Check the workspace

```sh
mise exec -- pnpm -r list --depth -1
mise exec -- pnpm exec turbo ls
```

Both lists should include `@apps/example` in `apps/example` and `@apps/example-lib` in `packages/example-lib`. Place shared packages under `packages/`, using [example-lib](packages/example-lib) as the pattern: a `tsconfig.json` that extends [tsconfig.base.json](tsconfig.base.json), and at least one test.

Each app or shared package declares its own dependencies in its `package.json`. For a shared dependency, pin its version once in the catalog and use `catalog:` in each package that needs it.
