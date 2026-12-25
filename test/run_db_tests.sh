#!/usr/bin/env bash
# Usage: test/run_db_tests.sh "psql connection args"   (uses a throwaway database cc_test)
# NOTE: drops and recreates the roles anon/authenticated/service_role. Use a local test server only, never Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL="psql $1 -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists cc_test" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" -c "create database cc_test"
$PSQL -d cc_test -f test/supabase-stub.sql
for f in supabase/migrations/*.sql; do $PSQL -d cc_test -f "$f"; done
$PSQL -d cc_test -f supabase/seed.sql
$PSQL -d cc_test -f test/db_test.sql
