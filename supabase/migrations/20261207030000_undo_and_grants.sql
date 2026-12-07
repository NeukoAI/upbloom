set lock_timeout = '1s';
set statement_timeout = '5s';

alter table public.todos add column removed_at timestamptz;
alter table public.goals add column removed_at timestamptz;
alter table public.activity_log add column prior text;

grant update (removed_at) on public.todos to upbloom_user;
grant update (undone_at) on public.completions to upbloom_user;

create table public.agent_grants (
  user_id uuid not null references public.users (id) on delete cascade,
  actor text not null check (actor like 'agent:%'),
  add_todos boolean not null default true,
  add_signals boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, actor)
);

alter table public.agent_grants enable row level security;
revoke all on public.agent_grants from anon, authenticated;
grant select, insert, update on public.agent_grants to upbloom_user;

create policy own_rows on public.agent_grants for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
