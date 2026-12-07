set lock_timeout = '1s';
set statement_timeout = '5s';

create function public.uuid_v7() returns uuid
language sql volatile set search_path = ''
as $$
  select encode(
    set_bit(
      set_bit(
        overlay(
          uuid_send(gen_random_uuid())
          placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
          from 1 for 6
        ),
        52, 1
      ),
      53, 1
    ),
    'hex'
  )::uuid
$$;

create role upbloom_user nologin;
grant upbloom_user to postgres;
grant usage on schema public to upbloom_user;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

create table public.users (
  id uuid primary key default public.uuid_v7(),
  auth_id uuid not null unique,
  timezone text not null default 'UTC',
  created_at timestamptz not null default now()
);

create function public.current_user_id() returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.users where auth_id = auth.uid()
$$;

create function public.ensure_user() returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'no signed-in user' using errcode = '28000';
  end if;
  insert into public.users (auth_id) values (caller) on conflict (auth_id) do nothing;
  return (select id from public.users where auth_id = caller);
end;
$$;

create table public.todos (
  id uuid primary key default public.uuid_v7(),
  user_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  area text not null check (area in ('body', 'work', 'mind', 'spirit')),
  day date not null,
  created_by text not null,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create index todos_user_day on public.todos (user_id, day);

create table public.completions (
  id uuid primary key default public.uuid_v7(),
  user_id uuid not null,
  todo_id uuid not null,
  actor text not null,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  foreign key (user_id, todo_id) references public.todos (user_id, id) on delete cascade
);
create unique index completions_one_live_per_actor
  on public.completions (user_id, todo_id, actor) where undone_at is null;

create table public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  group_id uuid not null,
  op_key text not null,
  actor text not null,
  provenance text not null check (provenance in ('you', 'verified', 'agent_says')),
  action text not null,
  target_id uuid not null,
  undoes bigint references public.activity_log (id),
  created_at timestamptz not null default now(),
  unique (user_id, op_key)
);
create index activity_log_user_cursor on public.activity_log (user_id, id);

alter table public.users enable row level security;
alter table public.todos enable row level security;
alter table public.completions enable row level security;
alter table public.activity_log enable row level security;

revoke all on public.users, public.todos, public.completions, public.activity_log
  from anon, authenticated;
revoke all on function public.uuid_v7(), public.current_user_id(), public.ensure_user()
  from public, anon, authenticated;

grant execute on function public.uuid_v7(), public.current_user_id(), public.ensure_user()
  to upbloom_user;
grant select on public.users to upbloom_user;
grant select, insert on public.todos, public.completions, public.activity_log to upbloom_user;

create policy own_row on public.users for select to upbloom_user
  using (id = (select public.current_user_id()));
create policy own_rows on public.todos for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy own_rows on public.completions for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
create policy own_rows on public.activity_log for all to upbloom_user
  using (user_id = (select public.current_user_id()))
  with check (user_id = (select public.current_user_id()));
