#!/bin/sh
# For sessions without Docker. Resets the `postgres` database on a plain Postgres at
# 127.0.0.1:54322, adds the few Supabase pieces the migrations use, then applies the migrations.
# CI runs `supabase start` instead, which is the real thing.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
url=postgresql://postgres:postgres@127.0.0.1:54322

psql -q -v ON_ERROR_STOP=1 "$url/template1" <<'SQL'
drop database if exists postgres with (force);
create database postgres;
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if exists (select from pg_roles where rolname = 'upbloom_user') then drop role upbloom_user; end if;
end $$;
SQL

psql -q -v ON_ERROR_STOP=1 "$url/postgres" <<'SQL'
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
SQL

for f in "$root"/supabase/migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 "$url/postgres" -f "$f"
done
echo "local database ready at $url/postgres"
