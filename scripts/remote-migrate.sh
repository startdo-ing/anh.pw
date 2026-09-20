#!/usr/bin/env bash
# Runs on the VPS via `ssh bizchain` (see scripts/migrate-vps.mjs).
# Args: <workdir> <env-file>
# Sources the env file here so DATABASE_URL=127.0.0.1 reaches local Postgres.
# Do not echo the env file or DATABASE_URL.
set -euo pipefail
set +x

workdir="$1"
env_file="$2"

if [ ! -d "$workdir" ]; then
  echo "Missing migrate workdir on VPS: $workdir"
  exit 1
fi
if [ ! -f "$env_file" ]; then
  echo "Missing env file on VPS: $env_file"
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
set +x

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required in ${env_file}"
  exit 1
fi

bun_bin=""
if command -v bun >/dev/null 2>&1; then
  bun_bin="$(command -v bun)"
elif [ -x /home/anhpw/.bun/bin/bun ]; then
  bun_bin=/home/anhpw/.bun/bin/bun
elif [ -x /root/.bun/bin/bun ]; then
  bun_bin=/root/.bun/bin/bun
elif [ -x /usr/local/bin/bun ]; then
  bun_bin=/usr/local/bin/bun
fi
if [ -z "$bun_bin" ]; then
  echo "bun is required on the VPS to apply migrations"
  exit 1
fi

cd "$workdir"
"$bun_bin" ./packages/db/scripts/migrate.mjs
"$bun_bin" ./packages/db/scripts/check-schema.mjs
