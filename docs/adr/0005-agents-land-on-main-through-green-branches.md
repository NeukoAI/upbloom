# Agents land on main through green branches, not pull requests

No person reviews code, so CI is the only gate. An Agent pushes `agent/<topic>`, CI runs `pnpm check` and `scripts/prove-gates.sh`, and the `promote` job fast-forwards `main` to that exact commit. We dropped pull requests because nobody reads them. We dropped direct pushes to `main` because a red commit would be on `main` before CI could say so.

## Consequences

Promotion is fast-forward only, so parallel Agents serialize. The one who lands second rebases and pushes again. A GitHub ruleset on `main` requires the `check` status, blocks force pushes and blocks deletion, so GitHub refuses any commit that has not passed CI.
