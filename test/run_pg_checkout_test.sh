#!/usr/bin/env bash
# Usage: test/run_pg_checkout_test.sh "psql connection args"   e.g. "-h localhost -U postgres"
# Builds a throwaway database cc_test (M1 migrations + seed) and runs the checkout end-to-end test.
# NOTE: drops and recreates the roles anon/authenticated/service_role. Local test server only, NEVER Supabase.
# Needs: npm i -D tsx pg @types/pg   (PGPASSWORD in the environment if your server asks for one)
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL="psql $1 -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists cc_test" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" -c "create database cc_test"
$PSQL -d cc_test -f test/supabase-stub.sql
for f in supabase/migrations/*.sql; do $PSQL -d cc_test -f "$f"; done
$PSQL -d cc_test -f supabase/seed.sql
npx tsx --test test/checkout.pg.test.ts
