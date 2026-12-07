set lock_timeout = '1s';
set statement_timeout = '5s';

create table public.connectors (
  user_id uuid not null references public.users (id) on delete cascade,
  source text not null check (source in ('google_calendar')),
  state text not null check (state in ('connecting', 'syncing', 'connected', 'needs_sign_in', 'off')),
  sealed_refresh_token text,
  sync_token text,
  channel_id uuid,
  channel_resource_id text,
  channel_expires_at timestamptz,
  last_synced_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, source)
);

create table public.events (
  id uuid primary key default public.uuid_v7(),
  user_id uuid not null references public.users (id) on delete cascade,
  source text not null,
  external_id text not null,
  title text not null,
  day date not null,
  starts_at timestamptz,
  ends_at timestamptz,
  cancelled boolean not null default false,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  updated_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);
create index events_user_day on public.events (user_id, day);

alter table public.connectors enable row level security;
alter table public.events enable row level security;
revoke all on public.connectors, public.events from anon, authenticated;

grant select (user_id, source, state, last_synced_at, updated_at) on public.connectors
  to upbloom_user;
grant insert (user_id, source, state, sealed_refresh_token, updated_at) on public.connectors
  to upbloom_user;
grant update (state, sealed_refresh_token, updated_at) on public.connectors to upbloom_user;
grant select on public.events to upbloom_user;

create policy own_rows on public.connectors for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy own_rows on public.events for select to upbloom_user
  using (user_id = (select public.current_user_id()));
