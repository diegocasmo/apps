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

## Check the workspace

```sh
mise exec -- pnpm -r list --depth -1
mise exec -- pnpm exec turbo ls
```

Both lists should include `@apps/example` in `apps/example`. Place shared packages under `packages/`.

Each app or shared package declares its own dependencies in its `package.json`. For a shared dependency, pin its version once in the catalog and use `catalog:` in each package that needs it.
