#!/bin/sh
# Proves each guard rule still fails on a known-bad file. Run in CI after pnpm check.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
fail=0

expect_fail() {
  name=$1; cmd=$2; file=$3; body=$4
  mkdir -p "$(dirname "$file")"
  printf '%s\n' "$body" > "$file"
  if sh -c "$cmd" >/dev/null 2>&1; then
    echo "NOT ENFORCED: $name"; fail=1
  else
    echo "enforced: $name"
  fi
  rm -f "$file"
  rmdir -p "$(dirname "$file")" 2>/dev/null || true
}

lint="pnpm exec eslint --max-warnings 0"
expect_fail "no any" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const x: any = 1;'
expect_fail "no as casts" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const x = (1 as unknown) as string;'
expect_fail "settings only in config.ts" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const k = process.env["KEY"];'
expect_fail "parse with Zod, not JSON.parse" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const v: unknown = JSON.parse("{}");'
expect_fail "no raw colors" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const c = "#2FA86B";'
expect_fail "no console" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'console.log("hi");'
expect_fail "exhaustive switch" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'import type { Area } from "./index.ts";
export const f = (a: Area): number => { switch (a) { case "body": return 1; } return 0; };'
expect_fail "core does no I/O" "pnpm run -s lint:modules" packages/core/bad.ts 'import { readFileSync } from "node:fs";
export const r = readFileSync;'
expect_fail "entry points only" "pnpm run -s lint:modules" packages/core/bad.ts 'export { Area } from "../contract/tests/contract.test.ts";'

expect_fail "no inline lint disables" "$lint packages/contract/bad.ts" packages/contract/bad.ts '// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const x: any = 1;'
expect_fail "no rgb colors" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const c = "rgb(1, 2, 3)";'
expect_fail "no raw font sizes" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const s = { fontSize: 14 };'
expect_fail "no swallowed errors" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const f = (g: () => void): void => { try { g(); } catch { return; } };'
expect_fail "no string-built SQL" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'declare const sql: { raw: (s: string) => string };
export const q = sql.raw("select 1");'
expect_fail "no unsafe_dedupe" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'export const spec = { jobKey: "k", jobKeyMode: "unsafe_dedupe" };'
expect_fail "request input only via validator" "$lint packages/contract/bad.ts" packages/contract/bad.ts 'declare const c: { req: { json: () => Promise<unknown> } };
export const b = c.req.json();'
expect_fail "mock only at boundaries" "$lint packages/contract/tests/bad.test.ts" packages/contract/tests/bad.test.ts 'import { vi } from "vitest";
vi.mock("../index.ts");'

mkdir -p packages/contract/inner
printf 'export const inner = 1;\n' > packages/contract/inner/x.ts
planted_admin=""
if [ ! -f packages/db/admin.ts ]; then
  printf 'export const admin = 1;\n' > packages/db/admin.ts
  planted_admin=packages/db/admin.ts
fi
expect_fail "tests through entry points" "pnpm run -s lint:modules" packages/contract/tests/bad.test.ts 'export { inner } from "../inner/x.ts";'
expect_fail "service-role client stays out of request paths" "pnpm run -s lint:modules" packages/contract/bad.ts 'export { admin } from "../db/admin.ts";'
rm -rf packages/contract/inner $planted_admin

words="python3 scripts/check-words.py packages/contract/bad.ts"
expect_fail "no em dashes" "$words" packages/contract/bad.ts "export const s = \"a $(printf '\342\200\224') b\";"
expect_fail "no glossary Avoid words" "$words" packages/contract/bad.ts 'export const dailyQuest = 1;'
expect_fail "em dashes in our own skills" "python3 scripts/check-words.py .claude/skills/upbloom-bad/SKILL.md" .claude/skills/upbloom-bad/SKILL.md "a $(printf '\342\200\224') b"

diff_file=$(mktemp)
guard="GUARD_DIFF=$diff_file ./scripts/guard-gates.sh"
expect_fail "gate edits need an ADR" "$guard" "$diff_file" "$(printf 'M\teslint.config.js')"
expect_fail "test deletions need an ADR" "$guard" "$diff_file" "$(printf 'D\tpackages/contract/tests/contract.test.ts')"
expect_fail "vendored skills change only through npx skills" "$guard" "$diff_file" "$(printf 'M\t.claude/skills/animate/SKILL.md')"
expect_fail "migrations are append-only" "$guard" "$diff_file" "$(printf 'M\tsupabase/migrations/0001_init.sql\nA\tdocs/adr/9999-x.md')"

rls_test=packages/db/tests/rls.test.ts
held=$(mktemp)
mv "$rls_test" "$held"
expect_fail "migrations need the RLS test" "./scripts/guard-stack.sh" supabase/migrations/0001_bad.sql 'select 1;'
mv "$held" "$rls_test"
expect_fail "squawk on migrations" "./scripts/guard-stack.sh" supabase/migrations/0001_bad.sql 'create index idx on t(c);'
expect_fail "security definer sets search_path" "./scripts/guard-stack.sh" supabase/migrations/0001_bad.sql 'set lock_timeout = '"'"'1s'"'"';
set statement_timeout = '"'"'5s'"'"';
create function public.f() returns int language sql security definer as $$ select 1 $$;'

db=postgresql://postgres:postgres@127.0.0.1:54322/postgres
psql -q "$db" -c 'create table public.planted (id bigint primary key, user_id uuid not null)'
if pnpm exec vitest run packages/db >/dev/null 2>&1; then
  echo "NOT ENFORCED: every public table is in the RLS test"; fail=1
else
  echo "enforced: every public table is in the RLS test"
fi
psql -q "$db" -c 'drop table public.planted'

exit $fail
