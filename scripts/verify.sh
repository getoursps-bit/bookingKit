#!/bin/bash
# Every check, on this machine, in the order CI used to run them. Free here;
# CI runs nothing by itself (see .github/workflows/checks.yml).
#   pnpm verify        this project's client.json
#   pnpm verify:all    client.json and every tests/fixtures/client.*.json,
#                      except those named in tests/fixtures/skip.txt
# Each client gets a fresh database ("verify") in the project's own local
# Postgres (docker/compose.dev.yml, started here if it is not running),
# migrated and seeded twice as the app role, then: lint, types, language
# check, unit tests, build, the bundled scripts, browser tests, audit.
set -euo pipefail
cd "$(dirname "$0")/.."

mode="${1:-}"
compose=(docker compose -f docker/compose.dev.yml)
psql_admin() { "${compose[@]}" exec -T postgres psql -q -v ON_ERROR_STOP=1 -U postgres "$@"; }

pnpm install --frozen-lockfile --silent
"${compose[@]}" up -d --wait postgres >/dev/null

app_url="$(./node_modules/.bin/tsx -e 'import("./tests/setup/dev-db.ts").then(m=>process.stdout.write(m.DEV_DATABASE_URL))')"
admin_url="$(./node_modules/.bin/tsx -e 'import("./tests/setup/dev-db.ts").then(m=>process.stdout.write(m.DEV_ADMIN_DATABASE_URL))')"
export DATABASE_URL="${app_url%/*}/verify"
export TEST_ADMIN_DATABASE_URL="${admin_url%/*}/verify"
export CI=1

fresh_database() {
  psql_admin -d postgres -c 'drop database if exists verify with (force)' -c 'create database verify' >/dev/null
  grep -v '^create role' docker/dev-init/01-schema.sql | psql_admin -d verify >/dev/null
}

check_one() {
  set -euo pipefail
  pnpm -s migrate && pnpm -s seed && pnpm -s migrate && pnpm -s seed && pnpm -s migrate --check
  pnpm -s lint
  pnpm -s typecheck
  pnpm -s lang:check
  pnpm -s test
  pnpm -s build
  # Each bundled script starts and prints its usage (and exits 1).
  for script in staff-create import-dibs; do
    { node "worker/dist/$script.js" 2>&1 || true; } | grep -q "Usage:" || { echo "worker/dist/$script.js did not start"; return 1; }
  done
  pnpm -s test:e2e --reporter=line
}
export -f check_one

clients=(client.json)
if [ "$mode" = "--all" ]; then
  skip=""
  [ -f tests/fixtures/skip.txt ] && skip="$(sed -e 's/#.*//' -e 's/[[:space:]]//g' tests/fixtures/skip.txt)"
  for file in tests/fixtures/client.*.json; do
    grep -qxF "$(basename "$file")" <<<"$skip" || clients+=("$file")
  done
fi

failed=()
for client in "${clients[@]}"; do
  echo "===== verify $client"
  fresh_database
  if [ "$client" = client.json ]; then
    bash -c check_one || failed+=("$client")
  else
    scripts/with-client.sh "$client" bash -c check_one || failed+=("$client")
  fi
done
psql_admin -d postgres -c 'drop database if exists verify with (force)' >/dev/null
pnpm audit --prod --audit-level high

if [ "${#failed[@]}" -gt 0 ]; then
  echo "===== FAILED: ${failed[*]}"
  exit 1
fi
echo "===== verify passed: ${clients[*]}"
