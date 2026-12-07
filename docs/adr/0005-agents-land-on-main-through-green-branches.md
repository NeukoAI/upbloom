# Agents land on main through green branches, not pull requests

No person reviews code, so CI is the only gate. An Agent pushes `agent/<topic>`, CI runs `pnpm check` and `scripts/prove-gates.sh`, and the `promote` job fast-forwards `main` to that exact commit. We dropped pull requests because nobody reads them. We dropped direct pushes to `main` because a red commit would be on `main` before CI could say so.

## Consequences

Promotion is fast-forward only, so parallel Agents serialize. The one who lands second rebases and pushes again. Until a GitHub ruleset requires the `check` status on `main`, a direct push is still possible, and the `revert` job is the backstop.
