# packages/db

- Migrations live in `supabase/migrations/` and are append-only.
- `schema.generated.ts` comes from `pnpm gen` against the local database. Never edit it.
- `asUser(db, claims, work)` is the only way a request touches the database. It sets the claims, switches to `upbloom_user` and passes `work` the caller's `UserId`.
- A new table needs RLS, a grant to `upbloom_user`, a revoke from `anon` and `authenticated`, and a seed in `tests/rls.test.ts`. The test fails until all four are there.
