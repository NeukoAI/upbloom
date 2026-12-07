#!/bin/sh
# Gates only get stricter. Fails when a gate file changes, a test file is deleted, or an
# applied migration is edited, unless the same diff adds an ADR in docs/adr/. Also fails when a
# skill vendored by `npx skills` changes without skills-lock.json changing with it.
# Reads "STATUS<TAB>PATH" lines from $GUARD_DIFF if set, else diffs against origin/main.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

if [ -n "${GUARD_DIFF:-}" ]; then
  diff=$(cat "$GUARD_DIFF")
else
  base=$(git merge-base origin/main HEAD)
  diff=$(git diff --name-status --no-renames "$base" HEAD)
fi

gates='^(eslint\.config\.js|\.dependency-cruiser\.cjs|tsconfig.*\.json|biome\.json|vitest\.config\.ts|\.swiftlint\.yml|\.githooks/.*|\.github/workflows/.*|scripts/(prove-gates|guard-gates|guard-stack)\.sh|scripts/check-words\.py)$'

adr_added=$(printf '%s\n' "$diff" | awk -F'\t' '$1=="A" && $2 ~ /^docs\/adr\/[0-9]+-.*\.md$/' | head -n1)
fail=0

gate_changes=$(printf '%s\n' "$diff" | awk -F'\t' -v re="$gates" '$1!="A" && $2 ~ re {print $2}')
if [ -n "$gate_changes" ] && [ -z "$adr_added" ]; then
  echo "A gate changed without an ADR. Gates only get stricter; add docs/adr/NNNN-*.md saying why:" >&2
  printf '  %s\n' $gate_changes >&2
  fail=1
fi

deleted_tests=$(printf '%s\n' "$diff" | awk -F'\t' '$1=="D" && $2 ~ /(\/tests\/|\.test\.ts$)/ {print $2}')
if [ -n "$deleted_tests" ] && [ -z "$adr_added" ]; then
  echo "Test files were deleted without an ADR:" >&2
  printf '  %s\n' $deleted_tests >&2
  fail=1
fi

edited_migrations=$(printf '%s\n' "$diff" | awk -F'\t' '$1!="A" && $2 ~ /^supabase\/migrations\// {print $2}')
if [ -n "$edited_migrations" ]; then
  echo "Applied migrations are append-only. Write a new migration instead of editing:" >&2
  printf '  %s\n' $edited_migrations >&2
  fail=1
fi

lock_changed=$(printf '%s\n' "$diff" | awk -F'\t' '$2=="skills-lock.json"' | head -n1)
if [ -z "$lock_changed" ] && [ -f skills-lock.json ]; then
  vendored=$(node -e 'console.log(Object.keys(require("./skills-lock.json").skills).join("|"))')
  edited_skills=$(printf '%s\n' "$diff" | awk -F'\t' -v re="^\\.claude/skills/($vendored)/" '$2 ~ re {print $2}')
  if [ -n "$edited_skills" ]; then
    echo "Vendored skills change only through npx skills, which updates skills-lock.json:" >&2
    printf '  %s\n' $edited_skills >&2
    fail=1
  fi
fi

exit $fail
