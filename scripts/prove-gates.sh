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

exit $fail
