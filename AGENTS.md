# Upbloom for agents

Agents write all the code here and no person reviews it. A rule counts only if a check fails when it breaks. `docs/rules.md` lists every rule with the check that enforces it, or marks it as a reviewer call. Read `docs/architecture.md` for the system and `GLOSSARY.md` for the words.

## How to land a change

1. Branch from `main` as `agent/<topic>`.
2. Name the data shape first, in `GLOSSARY.md` words.
3. Make the smallest change that meets the goal, with tests through the module's entry points. A bug fix lands with a test that failed first.
4. Run `pnpm check`, `./scripts/prove-gates.sh`, `./scripts/guard-gates.sh` and `./scripts/guard-stack.sh`.
5. Review your diff as a fresh reader (below), fix what it finds, and run the checks again.
6. Push the branch. CI runs the same checks and fast-forwards `main` when green. If CI says `main moved`, rebase on `origin/main` and push again.

Never push to `main`. Never skip the hook. If a check is wrong, change it in its own commit with an ADR in `docs/adr/`. `guard-gates.sh` fails without one.

## Before you push

- Use `/pstack:poteto-mode` for any build, fix or refactor.
- Run Matt Pocock's `code-review` on the diff: the Standards pass against the reviewer list in `docs/rules.md`, and the Spec pass for anything nobody asked for.
- Clean the code: remove narrating comments, guards for states that can't happen, dead or compatibility paths, and edits unrelated to the goal. Run `/pstack:no-comments` on the code.
- Run `/pstack:unslop` on prose only: docs, UI copy and commit messages.
- Shape modules with `codebase-design` words (module, interface, seam, adapter, depth). Keep `GLOSSARY.md` current with `domain-modeling`.
- When the same reviewer finding shows up twice, turn it into a check with `/pstack:correct` and a plant in `prove-gates.sh`.
