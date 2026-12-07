# Rules and their gates

**Check** means CI fails and `scripts/prove-gates.sh` plants a violation to prove it. **Tripwire** means the check wakes up when the first file of its kind lands. **Reviewer** means a judgment call for the fresh-reader review before push. Nothing here is enforced by prose alone.

## Checked

| Rule | Check |
|---|---|
| No `any`, no `as`, no `!`, no `@ts-*` comments | typescript-eslint strict, `consistent-type-assertions: never`, `ban-ts-comment` |
| No inline lint disables. Exceptions go in `eslint.config.js` | `linterOptions.noInlineConfig` |
| Parse external data with Zod at the edge | `JSON.parse` ban; `c.req.json/query/param/...` ban (use `c.req.valid()`) |
| Every `switch` on a union is exhaustive | `switch-exhaustiveness-check` |
| Errors surface. No catch that swallows | `no-restricted-syntax`: every `catch` rethrows |
| Settings only in a package's `config.ts` | `process.env` ban outside `config.ts` |
| No string-built SQL | `sql.raw/lit/ref/id` ban |
| Jobs are idempotent | `jobKeyMode: "unsafe_dedupe"` ban |
| Mock only at system boundaries | `vi.mock` of a relative path is banned |
| `packages/core` does no I/O and imports only `contract` | dependency-cruiser `core-is-pure` |
| Import packages only through their entry points, tests included | dependency-cruiser `entry-points-only`, `tests-through-entry-points` |
| The service-role client (`packages/db/admin.ts`) never touches a request path | dependency-cruiser `service-role-only-in-jobs` |
| No cycles; apps don't import apps; UI SDK only in widgets | dependency-cruiser |
| No raw colors or font sizes in UI code | hex, `rgb()`, `hsl()` and numeric `fontSize` bans; SwiftLint `no_raw_color`, `no_raw_font_size` |
| Files stay under 300 lines | `max-lines`; SwiftLint `file_length` |
| Glossary words only | `scripts/check-words.py` reads `_Avoid_` from `GLOSSARY.md` and greps source |
| No em dashes | `scripts/check-words.py` over every tracked text file except skills vendored in `skills-lock.json` ([ADR 0007](adr/0007-vendored-skills-skip-our-prose-rules.md)) |
| Vendored skills change only through `npx skills` | `scripts/guard-gates.sh` fails when a vendored skill changes without `skills-lock.json` |
| Code is formatted | `biome format` in `pnpm check` |
| Gates only get stricter; tests aren't deleted | `scripts/guard-gates.sh` needs an ADR for either |
| Applied migrations are append-only | `scripts/guard-gates.sh`, no escape |
| Generated files are never hand-edited | CI runs `pnpm gen` then `git diff --exit-code` |
| Every table in `public` has RLS on, is in the two-user test, and is closed to `anon` and `authenticated` ([ADR 0008](adr/0008-the-server-is-the-only-way-in.md)) | `packages/db/tests/rls.test.ts` against a real database, queried through Kysely as `upbloom_user`; `prove-gates.sh` plants an uncovered table |
| The activity log is append-only | `upbloom_user` has only `select` and `insert` on it; the RLS test tries `update` and `delete` |
| Writes are idempotent | Routes and MCP tools take an `op_id` or `idempotency_key`; `runTwice` in `apps/server/tests` sends each write twice and expects the same answer |
| MCP offers exactly the tools in the contract | `apps/server/tests/mcp.test.ts` compares `tools/list` with `tools` in `@upbloom/contract/api` |
| Tokens with the wrong audience, issuer or subject are refused | `apps/server/tests/api.test.ts` |

## Tripwires

| Rule | Wakes up when | Check |
|---|---|---|
| Migrations are safe to run | awake since the first migration | squawk (`.squawk.toml`) |
| Every user table has RLS on `user_id`, tested with two users | awake since the first migration | `guard-stack.sh` fails without `packages/db/tests/rls.test.ts` |
| `security definer` sets `search_path = ''` | awake since the first migration | `guard-stack.sh` |
| The public contract only grows | `packages/contract/openapi.json` is on `main` | `oasdiff breaking`, fail on ERR |
| One error shape | `openapi.json` exists | `guard-stack.sh` requires the `ErrorBody` schema |
| iOS renders server results | the first Swift file | `.swiftlint.yml`: no `ObservableObject` family, no `NavigationView`, no `@unchecked Sendable`, no `URLSession` outside the generated client, no force unwraps |

## Still to build

These land with the first code of their kind. Until then they are reviewer calls.

- Supabase advisors failing on WARN.
- Run-twice for every job and webhook. The first job, `score`, has one (`apps/server/tests/progress.test.ts`) and keys through `jobKey()` in `apps/server/lib/queue.ts`; a check that every task has such a test is still to build.
- A count budget for MCP tools and a bounded `limit` on list tools, once a tool pages.
- Swift 6 language mode, warnings as errors, and Swift client drift on a macOS runner.
- SwiftLint motion bans with the first Swift file: animation curves and springs only from the generated `motion` tokens, no `.scaleEffect(0)`, `.repeatForever` only inside one `Ambient` view that reads Reduce Motion, no `Task.detached`, `DispatchQueue.global` or `DispatchSemaphore`, no `print(`, no `XCTestCase` outside UI tests, and press feedback only through the design system's `ButtonStyle`. Plus Approachable Concurrency and MainActor default isolation in the app target.
- ESLint motion bans with the first widget: no `ease-in`, no `transition: all`, no `scale(0)`, no raw `ms` or `cubic-bezier(` values. Use `var(--ub-motion-*)`.
- One worst-case fixture set from `break-ui`'s catalog in `packages/contract` tests, rendered by widgets and iOS previews.
- knip, a jscpd threshold, Stryker on `packages/core` and a dependency allowlist, each on a ratchet.

## Reviewer calls

- Smallest diff that meets the goal. Nothing nobody asked for.
- Reuse before you write. Does a helper already exist?
- Deep modules: would deleting this module remove complexity, or just move it? One adapter is a hypothetical seam; inline it.
- Delete the old path in the same change. No compatibility shims.
- Fix the root cause. A guard is a fix only when the state it handles is legitimate.
- Validate at the edge, trust types inside. No re-validation in core.
- Domain ideas get their own types (branded IDs from Zod `.brand()`).
- Tests fail when behavior breaks and pass when only internals change. No tautological tests.
- Every write is idempotent and keyed, with the right key.
- iOS holds no domain logic.
- The design rules in `DESIGN.md`, and whether a change should animate at all (`.claude/skills/review-animations/STANDARDS.md`).
- Paid code lives in `upbloom-cloud` and talks to the core only over the public API and MCP.
