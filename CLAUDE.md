# Upbloom

Read `docs/architecture.md` before changing structure. It is the source for stack, layout and rules.

## Working style

- Use `/pstack:poteto-mode` for any build, fix or refactor. The pstack plugin and Matt Pocock's skills are enabled in `.claude/settings.json`.
- Use Matt Pocock's `codebase-design` vocabulary (module, interface, seam, adapter, depth) when shaping modules, and `domain-modeling` to keep `GLOSSARY.md` current.
- Name the data shape before writing logic.
- Run `/pstack:no-comments` and `/pstack:unslop` on your diff and PR text before opening a PR.

## Rules

- `packages/core` does no I/O and imports only `packages/contract`.
- Parse external data with Zod at the edge. Inside, trust the types. No `any`, no unchecked `as`.
- IDs are branded types. Every `switch` on a union is exhaustive.
- Every user table has RLS on `user_id`. New tables get a row in the two-user RLS test.
- Every write is idempotent and keyed.
- Never hand-edit generated files. Run `pnpm gen`.
- Paid code lives in `upbloom-cloud` and talks to the core only over the public API and MCP.
- iOS renders server results. Domain logic stays on the server.
- No em dashes in docs or UI copy.
- Use the words in `GLOSSARY.md` in code, MCP tool names and UI copy. Never use the words it lists under Avoid.
