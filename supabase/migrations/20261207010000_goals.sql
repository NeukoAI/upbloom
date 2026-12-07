set lock_timeout = '1s';
set statement_timeout = '5s';

create table public.goals (
  id uuid primary key default public.uuid_v7(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  area text not null check (area in ('body', 'work', 'mind', 'spirit')),
  habit boolean not null,
  status text not null check (status in ('suggested', 'active', 'done', 'deferred', 'dropped')),
  created_by text not null,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  created_at timestamptz not null default now(),
  status_at timestamptz not null default now(),
  unique (user_id, id)
);
create index goals_user_status on public.goals (user_id, status);

alter table public.goals enable row level security;
revoke all on public.goals from anon, authenticated;
grant select, insert, update on public.goals to upbloom_user;

create policy own_rows on public.goals for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
