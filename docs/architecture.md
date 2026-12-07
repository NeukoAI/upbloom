# Upbloom architecture

Status: Dec 7 2026. Built: To-dos and Completions, Goals and Habits with the cap, Signals, and Daily scores with 7, 30 and 90 day Windows (a Graphile Worker job keyed `score:<user>:<day>`), undo, Agent access, and Google Calendar sync into Events (against a fake Google until the OAuth client exists), over the JSON API and MCP, with the change feed. Everything else here is the plan.

Upbloom has two front doors: a native iOS app and a remote MCP server that Claude, ChatGPT, Cursor and the Claude Code plugin call. Both read and write the same account through one backend on Supabase. This doc picks the stack, the repo layout, and the rules that keep the codebase small and correct.

## Decisions

| Fork | Pick | Main reason |
|---|---|---|
| iOS app | SwiftUI, native | HealthKit background delivery, EventKit, on-device speech, widgets and App Intents are first-class. No bridge to debug. |
| Backend language | TypeScript on Node | The MCP SDK, MCP Apps SDK, Zod and Supabase clients are all TypeScript-first. One language for API, MCP, jobs and connectors. |
| Backend framework | Hono | Small, typed routes, runs on Node, Fly.io or Railway without changes. |
| Database access | SQL migrations plus Kysely | SQL owns tables and row-level security. Kysely gives typed queries generated from the real schema. |
| Jobs | Graphile Worker on the same Postgres | No extra vendor. Self-hosters need only Postgres. Jobs get transactions and retries for free. |
| Monorepo | pnpm workspaces, one repo | The iOS app lives in the same repo so a contract change and its Swift update land in one PR. |
| Shared types | Zod in TypeScript is the source. It emits `openapi.json`. Apple's swift-openapi-generator turns that into the Swift client. | One definition per shape. iOS never hand-writes a model. |
| Web app | Not in Phase 1 | MCP Apps widgets cover the in-chat UI. A web app waits until there is a reason. |

## Why SwiftUI over React Native or Expo

Expo would win if Android or a shared web UI were near. Neither is. The Phase 1 app's hard parts are all Apple APIs:

- HealthKit background delivery, so sleep and workouts check themselves off while the app is closed.
- EventKit for iPhone calendars and Reminders.
- On-device speech for the voice check-in. Audio never leaves the phone.
- Widgets and App Intents later, for "check off from the lock screen".

In React Native each of these goes through a third-party bridge, and background HealthKit is where those bridges break. The UI itself is a list, a few sheets and some charts, which SwiftUI handles well. The cost is that iOS cannot import TypeScript types. The contract pipeline below removes that cost.

Revisit this if Android moves into the next two phases.

## Why TypeScript for the backend

- The official MCP TypeScript SDK and the MCP Apps SDK (`@modelcontextprotocol/ext-apps`) are the reference implementations. Every other language trails them.
- Zod schemas validate input and produce MCP tool schemas and OpenAPI from one definition.
- The MCP Apps widgets that render inside Claude and ChatGPT are web code, so they share the same package.
- Self-hosters of the open-source core already expect `pnpm install`.

Not Supabase Edge Functions for the core. They have short time limits and a Deno runtime, and the sync and MCP streaming paths need a long-lived process. Supabase stays the database, auth and Vault.

## How it fits together

See `docs/system-diagram.md` for the full diagram.

```
iOS app (SwiftUI) ──HTTPS JSON──┐
                                ├──> apps/server (Hono)  ──> Postgres on Supabase
AI apps over MCP ───MCP────────┘        │                       ^
                                        │                       │
Google, Granola webhooks ──────────────>│                       │
                                        v                       │
                                  apps/server worker ───────────┘
                                  (Graphile Worker jobs)
```

- `apps/server` has two entry points from one codebase: `server.ts` (JSON API, MCP endpoint, webhooks) and `worker.ts` (sync, nightly snapshot, sweeps). They deploy as two processes.
- The iOS app calls only the JSON API. It holds no Supabase service key and never queries Postgres directly. Supabase Auth issues its session.
- The hosted coach runs an open-weight model through an inference provider with a zero-retention agreement. No Anthropic or OpenAI key is required. Users' own AI apps pay for their own models.
- The domain logic (scores, Goals, To-dos, reconciliation) runs only on the server. iOS renders what the server returns. The one thing iOS computes is which HealthKit and EventKit samples to upload.

## Connectors

Decided Dec 7. Three ways data comes in, one way it is stored.

1. **On the phone.** The iPhone app reads Apple Health and iPhone calendars and Reminders, then uploads batches to the JSON API.
2. **Direct API, only where no official MCP server exists.** Google Calendar and Gmail use Google OAuth, push notices and fetches.
3. **One generic MCP client connector.** Upbloom signs in with OAuth to a vendor's remote MCP server (Granola, Notion, Linear and others) the same way Claude does, then reads on a schedule. We write no per-vendor integration where an official MCP server exists. The OAuth sign-in, token refresh and MCP calls are shared code. Each vendor adds its server URL and one mapper function that turns its tool results into signals. Build it for Granola alone first. Generalize the shared part when the second vendor arrives.

Alongside these, a user's own AI (Claude, ChatGPT, Cursor) can push signals into our MCP server. That path fills gaps. It is never the main source.

Every path writes the same signal records through one ingest function, `ingest(userId, signals, actor)`, in `apps/server/src/ingest`. The server sets each record's provenance from the caller's token. A caller never sends it in the payload.

| Provenance | Who is calling | Shown as | Counts toward scores |
|---|---|---|---|
| `you` | A signed-in user session from the app | "You" | Yes |
| `verified` | A Connector read: the phone's HealthKit upload, a direct API, or a vendor MCP server | "Verified" | Yes |
| `agent_says` | An Agent token: the user's own AI app or the Coach | "Agent says" | Only after a `you` or `verified` fact backs it |

The `provenance` column on `signals`, `completions` and `activity_log` holds this value. Scoring takes only `you | verified` as input, so "agent says counts" cannot be expressed in code.

**Open risk.** Background reads through a vendor's MCP OAuth depend on that vendor's terms and on how long its tokens last without the user present. Verify this with Granola first, before building the generic connector. Granola also offers webhooks (`note.generated`, `note.edited`) on Business and Enterprise plans, but they need a Granola API key. Use them only as an optional speed-up for users who paste a key.

## Change feed and undo

Decided Dec 7, from the journeys review. There is no separate outbox or notifications table. The activity log is the change feed.

- **One write, one entry.** Every module writes its rows and one `activity_log` entry in the same transaction. The entry's `id` (a bigint) is the feed cursor.
- **Nudges carry no data.** After a write, the server sends `{ cursor }` by APNs silent push when the app is closed, or over an open stream when the app is open. The app calls `GET /v1/changes?after=<cursor>`, gets back `{ cursor, stale: View[] }`, and refetches only those views. A lost or doubled nudge costs one extra request.
- **Completions are facts, one per actor.** Your tap, an Agent's claim and an Apple Health workout are three separate `completions` rows on one To-do. The To-do is done when any live Completion exists. Undoing one leaves the others.
- **Undo is a new entry.** `activity_log` gets `group_id` (one MCP call or one tap is one group) and `undoes` (the entry being undone). Undo never deletes. Undoing the same group twice changes nothing.
- **Who may undo.** You can undo anything. An Agent can undo only its own writes.
- **Scores update on write.** Every write queues a job keyed `score:<user>:<day>`, so five quick taps run one recompute. The nightly snapshot still runs.
- **Visible pushes.** Only a Needs your OK item may show a visible push. Everything else arrives silently.

New tables: `devices` (APNs tokens) and `completions`. Both get a row in the two-user RLS test.

## Agents and the MCP server

- **Sign-in.** Agents connect with OAuth 2.1, PKCE and dynamic client registration. Use the OAuth 2.1 server built into Supabase Auth instead of writing one. We build the consent screen.
- **Grants.** An `agent_grants` table holds what each Agent may do: read (always on), add To-dos and Signals (on by default, shown as Agent says), and change Goals and Habits (Needs your OK each time). The MCP adapter checks grants before any write reaches Plan.
- **Idempotency.** Every MCP write tool requires an `idempotency_key`. The app sends an `op_id` the same way. `(user_id, op_key)` is unique in `activity_log`, so a retry returns the first answer.
- **The Coach is an Agent.** When someone subscribes, they approve the Coach on the same consent screen as any other Agent, with the same grants. upbloom-cloud stores that Agent token. The app's chat talks to upbloom-cloud, and the Coach calls our MCP server with its token.
- **Tool names follow `GLOSSARY.md`.** V3.2's tools become: `get_progress`, `list_goals`, `list_todos`, `list_unconfirmed_events`, `ingest_signals`, `record_checkin`, `reconcile_event`, `manage_goal`, `manage_todo`, `update_settings`. Fields named `quadrant` become `area`, and `focus_quadrant` becomes `focus_area`.

## Connector states

Each Connector is in one state: Connecting, Syncing, Connected, Needs sign-in or Off. When a token refresh fails, the Connector moves to Needs sign-in, the worker stops retrying it, and Profile shows one card. The state lives in one transition table in `packages/core`, like Goals and To-dos.

## Repo layout

```
upbloom/
  apps/
    server/        API, MCP, webhooks, worker. AGPL-3.0.
    ios/           SwiftUI app and Xcode project. AGPL-3.0.
  packages/
    core/          Pure domain logic. No I/O, no framework imports. AGPL-3.0.
    contract/      Zod schemas for every API route and MCP tool. Emits openapi.json. MIT.
    db/            SQL migrations, generated Kysely types, RLS tests. AGPL-3.0.
    tokens/        Upbloom Soft design tokens. tokens.json is the source. Generates tokens.css and UpbloomTokens.swift. AGPL-3.0.
    widgets/       MCP Apps UI rendered inside Claude and ChatGPT. Uses Vercel UI SDK, pinned to 0.1.0-beta.23. AGPL-3.0.
  plugins/
    claude-code/   The Claude Code plugin. MIT.
  docs/
```

## Modules

Decided Dec 7. The spec's 8 modules become 4 deep modules. Each has a small interface and hides a lot behind it. Words follow `GLOSSARY.md`.

| Module | Owns | Replaces from the spec |
|---|---|---|
| Ingest | Connectors, sync, webhooks, the one ingest path, provenance, the 90-day backfill, which Source to suggest next | IngestionEngine, ConnectorHub, part of OnboardingAdvisor |
| Reconcile | Matching Events to Signals, guessing each Event's Area, learning from corrections | ReconciliationService |
| Progress | Daily scores, Levels, Phases, Pattern, adaptive targets, correlations, when to ask for a Check-in | ProgressionEngine, CheckinPolicy |
| Plan | Goals, Habits, To-dos, the cap of 3, swaps, expiry, completion, first Goals at onboarding | QuestEngine, part of OnboardingAdvisor |

McpGateway is not a module. MCP and the JSON API are two adapters over the same 4 modules, in `apps/server`.

Each module is a folder, not a package. Its rule math lives in `packages/core/<module>`, and its database and network code lives in `apps/server/src/<module>`. Tests call the module's interface, never its internals. A new package needs a second consumer first.

## The open-source and paid split

Paid features (hosted coach, analysis, billing) live in a private `upbloom-cloud` repo. They talk to the core only over the public API and MCP, the same way a user's own agent does. They never import AGPL packages.

That gives three properties:

- The AGPL line is a network boundary, so there is no licensing question about linking.
- The hosted coach can do nothing a user's own agent cannot. It is a client, so it shows up in `activity_log` like any other agent.
- A self-hosted install is the full product minus the paid coach, with no stubs or feature flags in the core.

`packages/contract` and `plugins/claude-code` are MIT, so third parties can build clients without AGPL obligations.

## How types flow

There is one source for each shape:

| Shape | Source of truth | Derived from it |
|---|---|---|
| Database rows | SQL migrations in `supabase/migrations` | Kysely types, generated by `kysely-codegen` against a local Supabase |
| API and MCP payloads | Zod schemas in `packages/contract` | MCP tool input and output schemas, `openapi.json`, the Swift client |
| Domain types (Area, Goal, To-do, Signal) | Zod schemas in `packages/contract` | TypeScript types through `z.infer`, Swift types through OpenAPI |
| Design tokens (color, type, radius, spacing) | `packages/tokens/tokens.json` | `tokens.css` for `widgets`, `UpbloomTokens.swift` for `apps/ios` |

The pipeline:

1. A developer edits a Zod schema in `packages/contract`.
2. `pnpm gen` writes `packages/contract/openapi.json`, the Kysely types, and the token outputs. All are committed.
3. Xcode runs swift-openapi-generator as a build plugin on `openapi.json`, so the Swift client always matches the file in the repo.
4. CI runs `pnpm gen` and fails if any generated file changed. A stale contract cannot merge.

Rows and payloads are different shapes on purpose. The server maps a row to a payload in one function per resource. iOS and MCP clients never see row types.

## Rules that keep out AI slop

This is the design intent. `docs/rules.md` says which of these are enforced today and by what. A rule without a check gets a check or gets cut.

| Rule | Enforced by |
|---|---|
| Strict TypeScript: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | `tsconfig.base.json` |
| No `any`, no unchecked `as`, every `switch` on a union is exhaustive | `typescript-eslint` strict-type-checked plus `switch-exhaustiveness-check` |
| External data is parsed once at the edge into domain types. IDs are branded (`UserId`, `GoalId`). | Zod at every route, MCP tool, webhook and job payload. Lint bans `JSON.parse` outside `contract`. |
| `packages/core` does no I/O | `dependency-cruiser`: core may import only `contract` and itself |
| Nothing imports across apps, and nothing imports the cloud repo | `dependency-cruiser` |
| Goal and To-do status changes go through one transition table | A typed map of allowed `(status, action) -> status` in core. Tests cover every row. |
| Every write is idempotent | Ingest rows keyed by `(user_id, provider, external_id)`. Jobs keyed by job name plus user plus day. |
| Every user table has RLS limited to `auth.uid() = user_id` | A CI test that creates two users and proves neither can read the other's rows in every table |
| Request handlers query as the user, so RLS applies to them | Each request runs in a transaction that sets the caller's JWT claims and the `upbloom_user` role ([ADR 0008](adr/0008-the-server-is-the-only-way-in.md)). Only worker jobs use the service role, and each job takes exactly one `UserId`. |
| No `console.log` in shipped code. One structured logger with request IDs and no payload bodies. | Lint rule |
| UI code uses tokens, never raw hex values or font sizes | Lint rule in `widgets`, SwiftLint custom rule in `apps/ios` |
| Vercel UI SDK stays at 0.1.0-beta.23 and only in `widgets` | Exact version in `package.json`, `dependency-cruiser` blocks it elsewhere |
| Generated files never drift | `pnpm gen` diff check in CI |
| No comments that restate code | The pstack `no-comments` review before each PR |
| Swift: Swift 6 language mode, strict concurrency, no force unwraps | Xcode build settings plus SwiftLint `force_unwrapping` |

Testing follows "test behavior, not implementation":

- `packages/core` gets plain unit tests with real inputs and expected values written from the spec. These are most of the tests.
- `apps/server` tests run against a real local Supabase (`supabase start`), not mocks. Only Google and Granola are faked, at the HTTP edge.
- iOS gets a few UI tests for onboarding and the Today list. Logic tests stay on the server where the logic lives.

## Build order

Each step ends in something that runs and is checked before the next starts.

1. Repo skeleton: pnpm workspace, tsconfig, lint, dependency rules, CI, `pnpm gen` drift check, and `packages/tokens` moved in from the design files. No features.
2. `packages/db`: the V3.2 tables, RLS, and the two-user RLS test.
3. `packages/contract` plus one end-to-end slice: `get_state_snapshot` over both the JSON API and MCP, returning a fixed snapshot.
4. iOS shell: sign in with Google, call the generated client, render that snapshot.
5. Then Ingest, Reconcile, Progress and Plan, in that order, each as core logic plus server code plus tests.

## What needs austin's Mac

iOS builds need macOS. Cloud sessions run Linux, so they cannot build or run the iOS app. iOS work runs on austin's Mac through Remote Control, or on GitHub's macOS runners for CI. Everything else builds in the cloud.

## Agent setup

The repo enables poteto's pstack skills for Claude Code in `.claude/settings.json`. Use `/pstack:poteto-mode` for build work. `CLAUDE.md` lists the rules above in short form for agents.
