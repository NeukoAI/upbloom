# Tests run against a real database

The first migration woke the database tripwires, so CI now starts a local Supabase (`supabase start`, CLI pinned to 3.5.0, database only) before `pnpm check`. Server and database tests run against it, with no mocks. Vitest sets `DATABASE_URL` to the local Supabase address, so a test can't point at a hosted project by accident.

Gate changes in this commit, all stricter:

- `.github/workflows/ci.yml` starts the database before `pnpm check`, so the RLS test, the server tests and `pnpm gen` (which reads the schema for the Kysely types) all run in CI.
- `vitest.config.ts` sets `DATABASE_URL`.
- `scripts/prove-gates.sh` plants a table missing from the RLS test and expects the test to fail. Its older plants used to create and then `rm -rf packages/db`. They now create and remove only the files they plant, because `packages/db` is real code.

## Considered options

- Mock Kysely or pg in server tests. Rejected: RLS, the unique key behind idempotency and the append-only grants are the behavior under test, and only Postgres has them.
- Skip database tests when no database is up. Rejected: a gate that skips itself passes on a broken setup.

## Consequences

`pnpm check`, and so the pre-push hook, needs a database at `127.0.0.1:54322`. Run `supabase start`, or `./scripts/local-db.sh` on a plain Postgres where Docker isn't available, such as a cloud session.
