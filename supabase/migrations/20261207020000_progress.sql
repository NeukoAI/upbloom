set lock_timeout = '1s';
set statement_timeout = '5s';

create table public.signals (
  id uuid primary key default public.uuid_v7(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null check (kind in (
    'sleep_minutes', 'bedtime_minutes', 'hrv_ms', 'active_minutes',
    'reading_pages', 'deep_work_minutes', 'clarity_checkin',
    'people_minutes', 'alignment_checkin', 'energy_checkin', 'reflection_minutes',
    'craft_minutes'
  )),
  day date not null,
  value double precision not null check (value >= 0),
  source text not null,
  external_id text not null,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);
create index signals_user_day on public.signals (user_id, day);

create table public.daily_scores (
  user_id uuid not null references public.users (id) on delete cascade,
  area text not null check (area in ('body', 'work', 'mind', 'spirit')),
  day date not null,
  score double precision check (score between 0 and 100),
  thin boolean not null,
  computed_at timestamptz not null default now(),
  primary key (user_id, area, day)
);

alter table public.signals enable row level security;
alter table public.daily_scores enable row level security;
revoke all on public.signals, public.daily_scores from anon, authenticated;
grant select, insert, update on public.signals to upbloom_user;
grant select on public.daily_scores to upbloom_user;

create policy own_rows on public.signals for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy own_rows on public.daily_scores for select to upbloom_user
  using (user_id = (select public.current_user_id()));
