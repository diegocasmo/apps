#!/bin/sh
# Usage: scripts/db.sh start|stop
set -eu
cd "$(dirname "$0")/.."
PORT=5433
# One cluster per repository, so every git worktree shares it even while the server is down.
DATA="$(cd "$(git rev-parse --git-common-dir)" && pwd -P)/postgres"

# A Postgres from elsewhere on PATH (e.g. Homebrew) would create data files production can't match.
want=$(sed -n 's/^postgres = "\(.*\)"$/\1/p' mise.toml)
have=$(postgres -V 2>/dev/null | awk '{print $3}') || true
[ "$have" = "$want" ] || { echo "db: need postgres $want from mise.toml on PATH, found '${have:-none}'. Run through mise exec." >&2; exit 1; }

# Postgres refuses to run as root (common in cloud containers), so run it as nobody.
# Root's home is often mode 700, which would hide the mise binaries and the data folder from nobody.
as=
if [ "$(id -u)" = 0 ]; then
  as="setpriv --reuid=65534 --regid=65534 --clear-groups"
  chmod o+x "${HOME:-/root}"
fi

case "${1:-}" in
start)
  if ! pg_isready -q -U postgres -h 127.0.0.1 -p "$PORT"; then
    if [ ! -f "$DATA/PG_VERSION" ]; then
      mkdir -p -m 700 "$DATA"
      [ -z "$as" ] || chown 65534:65534 "$DATA"
      $as initdb -D "$DATA" -U postgres --auth=trust -E UTF8 --no-locale --no-instructions \
        -c port="$PORT" -c listen_addresses=127.0.0.1 -c unix_socket_directories=''
    fi
    $as pg_ctl -D "$DATA" -l "$DATA/server.log" -w start || { tail -n 5 "$DATA/server.log" >&2; exit 1; }
  fi
  # Another clone's server on this port would hold this repo's databases until it stops.
  server=$(psql -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -tAc "select current_setting('server_version') || ' ' || current_setting('data_directory')")
  [ "$server" = "$want $DATA" ] || { echo "db: port $PORT runs Postgres $server, expected $want $DATA. Stop it first." >&2; exit 1; }
  for dir in apps/*/; do
    db="$(basename "$dir")_development"
    exists=$(psql -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -tAc "select 1 from pg_database where datname = '$db'")
    [ -n "$exists" ] || createdb -h 127.0.0.1 -p "$PORT" -U postgres "$db"
  done
  echo "db: Postgres $want on 127.0.0.1:$PORT"
  ;;
stop)
  if [ -f "$DATA/postmaster.pid" ]; then $as pg_ctl -D "$DATA" -w stop; else echo "db: no server from this repository"; fi
  ;;
*)
  echo "usage: $0 start|stop" >&2
  exit 1
  ;;
esac
