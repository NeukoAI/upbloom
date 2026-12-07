# The server is the only way into the database

Request handlers run each request in a transaction that sets the caller's JWT claims and switches to the `upbloom_user` role. Row-level security on `upbloom_user` limits every table to the caller's rows. The Supabase client roles, `anon` and `authenticated`, get no privileges on any table or function in `public`.

We chose a role of our own over Supabase's `authenticated` because `authenticated` is also what Supabase's REST API uses. With the default grants, the app or an Agent could skip the server, write a row straight through that API and set its own `provenance`, which [ADR 0004](0004-provenance-from-the-token.md) forbids. Closing those roles leaves the server as the one door, so provenance, idempotency and the activity log can't be bypassed.

`upbloom_user` gets `select` and `insert` on `activity_log` and nothing else, so the log is append-only at the database. Undo will add a row, never change one.

Our `users.id` is separate from the Supabase auth id ([agent readiness](../agent-readiness.md), section 2). `public.current_user_id()` and `public.ensure_user()` map one to the other. Both are `security definer` with an empty `search_path`.

## Consequences

- `packages/db/tests/rls.test.ts` checks every table in `public` has RLS, is in the test, and is closed to `anon` and `authenticated`. A new table fails CI until it is added there.
- A future web or iOS client can't use Supabase's REST API or its client library for data. It calls the JSON API, which the architecture already requires.
