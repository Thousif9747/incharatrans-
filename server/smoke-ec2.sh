#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
db="aquatrack_smoke_$$"
port=18080
job=
cleanup(){
 if [ -n "$job" ]; then
  kill "$job" 2>/dev/null || true
  wait "$job" 2>/dev/null || true
 fi
 sudo -u postgres dropdb --if-exists --force "$db"
}
sudo -u postgres createdb "$db"
trap cleanup EXIT
sudo -u postgres pg_dump aquatrack | sudo -u postgres psql -X -v ON_ERROR_STOP=1 "$db" >/dev/null
sudo install -m 644 smoke.cjs /opt/aquatrack/smoke.cjs
cd /opt/aquatrack
sudo -u aquatrack env PGHOST=/var/run/postgresql PGDATABASE="$db" PORT="$port" node api.cjs &
job=$!
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS "http://127.0.0.1:$port/health" >/dev/null

sudo -u postgres env PGHOST=/var/run/postgresql PGDATABASE="$db" PORT="$port" node smoke.cjs
