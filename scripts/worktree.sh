#!/bin/sh
set -eu
[ $# -eq 2 ] || { echo "Usage: pnpm run worktree <path> <branch>" >&2; exit 1; }
cd "$(dirname "$0")/.."
# Git creates the branch before it refuses a taken path.
[ ! -e "$1" ] || { echo "worktree: $1 already exists" >&2; exit 1; }
main=$(cd "$(git rev-parse --git-common-dir)/.." && pwd -P)

git fetch -q origin
git worktree add --no-track -b "$2" "$1" origin/main
cd "$1"
# Link, not copy, each app's settings, so secrets stay in one file.
for app in apps/*/; do
  if [ -e "$main/${app}.env.local" ]; then ln -s "$main/${app}.env.local" "$app"; fi
done
pnpm install --frozen-lockfile
