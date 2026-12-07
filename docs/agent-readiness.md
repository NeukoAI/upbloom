# Agent readiness

Dec 7 2026. Agents write every line of Upbloom, and no person reviews it. This doc answers four questions: what is still open before Phase 1, which decisions are expensive to undo, how the code stays modular with nothing hard-coded, and how work lands safely with no reviewer. Each answer points at the config that enforces it.

## 1. What is still open before Phase 1

The architecture has no open design gaps. These are the things left, and most need austin, an account or money.

| Open item | Who | Blocks |
|---|---|---|
| Point the `main` ruleset at `main`. It targets the default branch, which is `claude/project-thread-6fazri`, so `main` is unprotected (a direct push of an unchecked commit landed on Dec 7). Fix: make `main` the default branch, or set the ruleset target to include `main` by name. | austin | Hard enforcement of the CI gate. Until then the pre-push hook and the `revert` job are the gate. |
| Apple Developer account, HealthKit entitlement, APNs key | austin | Any iOS build on a device, background Health reads, pushes |
| A Mac for iOS builds, or paid macOS runner minutes for CI | austin | iOS work by agents |
| Supabase projects for dev and prod, with the OAuth 2.1 server and dynamic client registration on | austin creates, agents configure | The server, Agent sign-in |
| Google Cloud OAuth app in testing mode, with Calendar and Gmail read scopes | austin | Google Connector |
| Confirm Granola's terms allow background reads through its MCP server, and how long its tokens last | agent, then austin | The vendor MCP Connector |
| Pick the Coach's open model by testing 2 or 3 at a zero-retention host | agent | Phase 3 only. Not a Phase 1 blocker. |
| The V3.2 spec still says quest, quadrant and Vocation | agent | Nothing. `GLOSSARY.md` and `docs/architecture.md` win where they differ. |

## 2. Decisions that bite later, most expensive first

1. **IDs, time and tenancy in the schema.** Every row gets a UUIDv7 id and `user_id`. Times are stored in UTC, and "a day" is computed in the user's time zone at read time. Getting any of these wrong means rewriting every table and every score. Decide in the first migration and test it with a user who crosses time zones.
2. **The Completion and provenance model.** Every write path depends on it ([ADR 0003](adr/0003-activity-log-is-the-change-feed.md), [ADR 0004](adr/0004-provenance-from-the-token.md)). Changing it later means migrating history and the change feed together.
3. **The public MCP and API contract.** Once people's Claude and ChatGPT apps call `manage_goal`, renaming it breaks them. Rule: the API is under `/v1`, MCP tool names are stable, and changes are additive only. A breaking change ships as a new tool name.
4. **Identity on Supabase Auth.** Moving users off an auth provider is painful. Keep our own `users.id` and store the Supabase auth id as a separate column, so a move maps one column.
5. **AGPL and contributor rights.** Relicensing later needs every contributor's consent. Put a CLA in place before the first outside contribution ([ADR 0002](adr/0002-agpl-split-over-the-network.md)).
6. **SwiftUI only** ([ADR 0001](adr/0001-swiftui-native-ios.md)). Android later means a second app. This is cheap until Android is real.
7. **Supabase as the host.** Plain Postgres, SQL migrations and no Supabase-only features in the core (no Edge Functions, no Realtime) keep the exit to any Postgres open.
8. **The vendor MCP sync model.** If a vendor forbids background reads, that one vendor falls back to a pasted key. The cost is one adapter.
9. **Graphile Worker and Railway.** Both are cheap to replace.

## 3. Modular and scalable, with nothing hard-coded

**Settings.** Each app reads its environment once, in its own `config.ts`, through a Zod schema. A lint rule bans `process.env` everywhere else. Startup fails fast on a missing value.

**Product numbers.** The cap of 3 Goals, 5 Habits, the 7, 30 and 90 day Windows, the 70% and 30% overlap marks, the 30-day raw-data limit and the score weights all live in one typed, versioned `RuleSet` in `packages/core/rules.ts`. Every snapshot stores the rule version it used. Per-person values, such as adaptive targets, live in the database.

**Feature flags.** In Phase 1, flags are a typed object in `config.ts`. No flag service until there are real cohorts of users.

**Connectors as plugins.** The ingest seam already has real adapters (the phone, Google, Granola, Agent pushes), so it gets a registry keyed by `SourceKey`. A new Source is one folder plus one registry entry. Exhaustive `switch` checks make the compiler list every place that must handle it.

**UI values.** Colors, type sizes and spacing come only from `@upbloom/tokens`. A lint rule rejects raw hex colors.

**Scale.** The server holds no state in memory, so it scales by adding processes. Every table and index starts with `user_id`. Jobs are keyed per user and per day. Raw payloads are deleted after 30 days, so storage grows with normalized rows only. Partition `signals` and `activity_log` by month when they pass about 100 million rows, and not before.

**Enforced now** (`eslint.config.js`, `.dependency-cruiser.cjs`):

| Rule | Check |
|---|---|
| No `any`, no `as`, no `@ts-ignore` | ESLint |
| Exhaustive `switch` on unions | ESLint |
| `process.env` only in `config.ts` | ESLint |
| No `JSON.parse` outside Zod schemas | ESLint |
| No raw hex colors | ESLint |
| No `console` | ESLint |
| Files under 300 lines | ESLint |
| `packages/core` does no I/O | dependency-cruiser |
| Import other packages only through their root files | dependency-cruiser |
| Apps never import apps, packages never import apps | dependency-cruiser |
| Vercel UI SDK only in `packages/widgets` | dependency-cruiser |
| No dependency cycles | dependency-cruiser |
| Strict TypeScript, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` | `tsconfig.base.json` |

`scripts/prove-gates.sh` drops a known-bad file for each rule and fails if any rule lets it through. CI runs it on every push, so a weakened rule cannot land.

## 4. Built for agents as the only committers

**How work lands** ([ADR 0005](adr/0005-agents-land-on-main-through-green-branches.md), `.github/workflows/ci.yml`):

1. An agent pushes `agent/<topic>`. The pre-push hook in `.githooks/pre-push` runs `pnpm check` first. `pnpm install` turns the hook on.
2. CI runs `pnpm check` and `scripts/prove-gates.sh`.
3. When green, the `promote` job fast-forwards `main` to that exact commit. If `main` moved, the job fails and the agent rebases.
4. If a red commit ever reaches `main` directly, the `revert` job reverts it.

With the ruleset on, GitHub also rejects any push to `main` whose commit has not passed `check`. That makes step 4 a backstop instead of the gate.

**What makes the repo easy for agents to get right**

- `AGENTS.md` at the root holds the landing steps and rules. `CLAUDE.md` imports it. Each package adds its own `AGENTS.md` with its interface and invariants when it is created.
- `GLOSSARY.md` gives one word per idea. Agents copy whatever word they saw last, so there is only one to see.
- ADRs in `docs/adr/` record decisions that are hard to reverse, so agents do not reopen them.
- Small files and deep modules: few entry points per package, private `lib/`, tests through the entry points ([packages/README.md](../packages/README.md)). An agent reads one interface, not the whole package.
- Generated code is never hand-edited. `pnpm gen` writes the OpenAPI file, database types and design tokens, and CI fails if they drift.
- Contract tests check every MCP tool and API route against its Zod schema.
- Golden tests feed a fixed day of Signals into Progress and compare the report to a committed file. A golden file may change only in the same commit as a `RuleSet` version bump. CI will enforce that pairing once `packages/core` exists.
- CI stays fast and deterministic: pinned versions, a frozen lockfile, shuffled test order with the seed printed, no network in unit tests, and a 10-minute job limit.
- pnpm 10 blocks dependency install scripts by default, so a new package cannot run code at install.

**Skills.** `.claude/settings.json` turns on pstack and Matt Pocock's skills for every Claude Code session. The principles that shaped this setup:

- pstack, encode lessons in structure. Every rule above is a check, not a sentence.
- pstack, prove it works. `prove-gates.sh` proves each check fails on bad code.
- pstack, sequence verifiable units. Each push lands alone and green.
- Matt Pocock, codebase-design. Deep modules behind root entry points, tests at the interface.
- Matt Pocock, domain-modeling. The glossary and ADRs.
