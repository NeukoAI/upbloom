#!/bin/sh
# Stack tripwires that need no running service. Each one wakes up when its first file lands.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
fail=0
mig=supabase/migrations

if [ -d "$mig" ] && ls "$mig"/*.sql >/dev/null 2>&1; then
  if [ ! -f packages/db/tests/rls.test.ts ]; then
    echo "Migrations exist but packages/db/tests/rls.test.ts does not. Every user table needs the two-user RLS test." >&2
    fail=1
  fi
  for f in "$mig"/*.sql; do
    if grep -qi 'security definer' "$f" && ! grep -qi "set search_path = ''" "$f"; then
      echo "$f: a security definer function must set search_path = ''." >&2
      fail=1
    fi
  done
  if ! pnpm exec squawk "$mig"/*.sql; then
    fail=1
  fi
fi

if [ -f packages/contract/openapi.json ] && ! grep -q '"ErrorBody"' packages/contract/openapi.json; then
  echo "openapi.json has no shared ErrorBody schema. Every non-2xx response uses it." >&2
  fail=1
fi

exit $fail
