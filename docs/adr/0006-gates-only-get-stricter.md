# Gates only get stricter

No person reviews code here, so an Agent that hits a failing check can always make it pass by weakening the check. ImpossibleBench found Claude models mostly cheated by editing the tests. So the gates guard themselves.

- ESLint ignores inline disable comments (`noInlineConfig`). A real exception goes in `eslint.config.js` as a `files` override.
- `scripts/guard-gates.sh` fails when a gate file changes or a test file is deleted, unless the same diff adds an ADR here. Gate files are the lint, module, TypeScript, Biome, Vitest and SwiftLint configs, the hooks, the workflows and the guard scripts.
- Applied migrations are append-only, with no ADR escape.
- `scripts/prove-gates.sh` plants a known-bad file for every rule a check backs. A rule with no failing plant counts as unenforced.

## Considered options

- Snapshot the resolved ESLint config per workspace. Rejected for now: the ADR guard already catches the edit, and only one workspace exists.
- Let a reviewer agent judge config edits. Rejected: a gate that passes or fails at random teaches Agents to retry until green.

## Consequences

Making a gate stricter also needs an ADR, since the guard can't tell stricter from looser. That cost is small and keeps a record of why each gate moved. This ADR covers the gates added with it.
