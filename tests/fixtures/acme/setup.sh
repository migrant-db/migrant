#!/usr/bin/env bash
# Creates acme_prod and acme_dev on a local Postgres and loads the fixtures.
# Drops and recreates ONLY those two databases.
#
#   ADMIN_URL=postgresql://postgres:test@localhost:5433/postgres ./setup.sh
set -euo pipefail
cd "$(dirname "$0")"

ADMIN_URL="${ADMIN_URL:-postgresql://postgres:test@localhost:5433/postgres}"
BASE_URL="${ADMIN_URL%/*}"

load() {
  local db="$1" patch="$2" rls="$3"
  echo "==> $db"
  psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS $db WITH (FORCE)"
  psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE $db"
  psql "$BASE_URL/$db" -v ON_ERROR_STOP=1 -q -f 01_schema.sql -f 02_seed.sql -f "$patch" -f 03_rls.sql -f "$rls"
}

load acme_prod 10_prod.sql 12_rls_prod.sql
load acme_dev 11_dev.sql 13_rls_dev.sql

echo
echo "Connect Migrant with:"
echo "  ${BASE_URL}/acme_prod"
echo "  ${BASE_URL}/acme_dev"
