# The score job and its admin client

The Progress module added the first job: `score`, keyed `score:<user>:<day>` through `jobKey()`, run by Graphile Worker on the same Postgres. It reads one person's Signals, finished To-dos and finished Goals and writes their Daily scores. Requests can't write `daily_scores`; `upbloom_user` has only `select` on it.

The job uses `packages/db/admin.ts`, the client that skips `asUser`. The dependency rule `service-role-only-in-jobs` already allows only `apps/server/src/worker/` to import it.

Gate change in this commit, no looser:

- `scripts/prove-gates.sh` planted `packages/db/admin.ts` to prove the dependency rule, then deleted it. Now that the file is real code, that plant deleted it. The script now plants the file only when it is missing and removes only what it planted. The rule is still proven: the plant imports `admin.ts` from `packages/contract`, real or planted.

## Considered options

- Queue the job inside the request transaction with `graphile_worker.add_job`. Rejected for now: `upbloom_user` would need grants on Graphile Worker's own schema, which it creates at runtime. The server queues the job right after the commit instead. If the process dies between the two, that day's score waits for the next write or the planned nightly snapshot.
- Compute scores on every read. Rejected: the architecture asks for stored scores so Levels and Phases can read history.
