# Upbloom for agents

Agents write all the code here. No person reviews it. CI is the only gate, so every rule below is enforced by a check. Read `docs/architecture.md` for the system and `docs/agent-readiness.md` for how work lands.

## How to land a change

1. Branch from `main` as `agent/<topic>`.
2. Name the data shape first, using `GLOSSARY.md` words.
3. Make the change in small files, with tests through the module's entry points.
4. Run `pnpm check` and `./scripts/prove-gates.sh`. The pre-push hook runs `pnpm check` too.
5. Push the branch. CI runs the same checks and fast-forwards `main` when green.
6. If CI says `main moved`, rebase on `origin/main` and push again.

Never push to `main` directly. Never skip the hook. Never weaken a test or a lint rule to get green.

## Skills

- Use `/pstack:poteto-mode` for any build, fix or refactor.
- Use Matt Pocock's `codebase-design` words (module, interface, seam, adapter, depth) when shaping modules.
- Use `domain-modeling` to keep `GLOSSARY.md` current. Add an ADR in `docs/adr/` only for a decision that is hard to reverse, surprising, and a real trade-off.
- Run `/pstack:no-comments` and `/pstack:unslop` on your diff before pushing.

## Rules

- `packages/core` does no I/O and imports only `packages/contract`.
- Parse external data with Zod at the edge. Inside, trust the types. No `any`, no `as`.
- IDs are branded types. Every `switch` on a union is exhaustive.
- Read settings only in a package's `config.ts`, parsed with Zod. No `process.env` anywhere else.
- No raw colors or font sizes in UI code. Use `@upbloom/tokens`.
- Files stay under 300 lines.
- Every user table has RLS on `user_id`. New tables get a row in the two-user RLS test.
- Every write is idempotent and keyed.
- Never hand-edit generated files. Run `pnpm gen`.
- Paid code lives in `upbloom-cloud` and talks to the core only over the public API and MCP.
- iOS renders server results. Domain logic stays on the server.
- Use the words in `GLOSSARY.md`. Never use the words it lists under Avoid.
- No em dashes in docs or UI copy.
