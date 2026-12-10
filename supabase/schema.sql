-- CASE-001-REMAKE: initial database schema
-- Apply once in the NEW Supabase project's SQL Editor.
-- Do not run this against the legacy CAS-001 project.

begin;

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon;

create table if not exists public.case_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique check (room_code ~ '^[A-Z0-9]{5,12}$'),
  title text not null default 'قتل در عمارت آریا',
  story text not null default 'در عمارت آریا قتلی رخ داده است. پنج مظنون و سرنخ‌هایی که باید کنار هم قرار بگیرند.',
  status text not null default 'waiting' check (status in ('waiting','investigation','voting','finished')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.case_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.case_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(trim(nickname)) between 2 and 24),
  is_online boolean not null default true,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (room_id, user_id),
  unique (room_id, nickname)
);

create table if not exists public.case_suspects (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.case_rooms(id) on delete cascade,
  display_order smallint not null check (display_order between 1 and 5),
  name text not null check (char_length(trim(name)) between 1 and 80),
  description text not null default '',
  unique (room_id, display_order),
  unique (room_id, id)
);

create table if not exists public.case_clues (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.case_rooms(id) on delete cascade,
  display_order smallint not null check (display_order between 1 and 50),
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null,
  is_released boolean not null default false,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, display_order),
  unique (room_id, id)
);

create table if not exists public.case_announcements (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.case_rooms(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.case_votes (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.case_rooms(id) on delete cascade,
  voter_user_id uuid not null references auth.users(id) on delete cascade,
  suspect_id uuid not null,
  created_at timestamptz not null default now(),
  unique (room_id, voter_user_id),
  foreign key (room_id, suspect_id)
    references public.case_suspects(room_id, id) on delete cascade
);

create index if not exists case_players_room_online_idx
  on public.case_players(room_id, is_online);
create index if not exists case_clues_room_release_idx
  on public.case_clues(room_id, is_released, display_order);
create index if not exists case_announcements_room_created_idx
  on public.case_announcements(room_id, created_at desc);
create index if not exists case_votes_room_suspect_idx
  on public.case_votes(room_id, suspect_id);

-- Admin authority comes only from server-controlled app_metadata.
-- A player cannot grant themselves this claim through user_metadata.
create or replace function private.is_case_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'case_admin';
$$;

create or replace function private.is_case_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.case_players p
    where p.room_id = p_room_id
      and p.user_id = auth.uid()
  );
$$;

revoke all on function private.is_case_admin() from public, anon;
revoke all on function private.is_case_member(uuid) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_case_admin() to authenticated;
grant execute on function private.is_case_member(uuid) to authenticated;

alter table public.case_rooms enable row level security;
alter table public.case_players enable row level security;
alter table public.case_suspects enable row level security;
alter table public.case_clues enable row level security;
alter table public.case_announcements enable row level security;
alter table public.case_votes enable row level security;

-- Explicit Data API privileges. Row access remains controlled by RLS.
revoke all on public.case_rooms, public.case_players, public.case_suspects,
  public.case_clues, public.case_announcements, public.case_votes
  from anon, authenticated;

grant select, insert, update, delete on public.case_rooms,
  public.case_players, public.case_suspects, public.case_clues,
  public.case_announcements to authenticated;
grant select on public.case_votes to authenticated;

-- Room visibility: members of a room and administrators only.
drop policy if exists "room members and admins can read rooms" on public.case_rooms;
create policy "room members and admins can read rooms"
on public.case_rooms for select to authenticated
using (private.is_case_admin() or private.is_case_member(id));

drop policy if exists "admins manage rooms" on public.case_rooms;
create policy "admins manage rooms"
on public.case_rooms for all to authenticated
using (private.is_case_admin())
with check (private.is_case_admin());

-- Player roster is visible only to room members and admins.
drop policy if exists "room members read player roster" on public.case_players;
create policy "room members read player roster"
on public.case_players for select to authenticated
using (private.is_case_admin() or private.is_case_member(room_id));

drop policy if exists "admins manage players" on public.case_players;
create policy "admins manage players"
on public.case_players for all to authenticated
using (private.is_case_admin())
with check (private.is_case_admin());

-- Players can see suspects in rooms they joined; only admins edit them.
drop policy if exists "members read suspects" on public.case_suspects;
create policy "members read suspects"
on public.case_suspects for select to authenticated
using (private.is_case_admin() or private.is_case_member(room_id));

drop policy if exists "admins manage suspects" on public.case_suspects;
create policy "admins manage suspects"
on public.case_suspects for all to authenticated
using (private.is_case_admin())
with check (private.is_case_admin());

-- Unreleased clues are hidden from players.
drop policy if exists "members read released clues" on public.case_clues;
create policy "members read released clues"
on public.case_clues for select to authenticated
using (
  private.is_case_admin()
  or (private.is_case_member(room_id) and is_released = true)
);

drop policy if exists "admins manage clues" on public.case_clues;
create policy "admins manage clues"
on public.case_clues for all to authenticated
using (private.is_case_admin())
with check (private.is_case_admin());

drop policy if exists "members read announcements" on public.case_announcements;
create policy "members read announcements"
on public.case_announcements for select to authenticated
using (private.is_case_admin() or private.is_case_member(room_id));

drop policy if exists "admins manage announcements" on public.case_announcements;
create policy "admins manage announcements"
on public.case_announcements for all to authenticated
using (private.is_case_admin())
with check (private.is_case_admin());

-- Individual votes remain private until the room is finished.
drop policy if exists "admins or finished-room members read votes" on public.case_votes;
create policy "admins or finished-room members read votes"
on public.case_votes for select to authenticated
using (
  private.is_case_admin()
  or (
    private.is_case_member(room_id)
    and exists (
      select 1 from public.case_rooms r
      where r.id = room_id and r.status = 'finished'
    )
  )
);

-- Joining is performed through this narrowly-scoped function, not direct INSERT.
create or replace function public.join_case_room(p_room_code text, p_nickname text)
returns table (room_id uuid, player_id uuid, room_title text, room_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.case_rooms%rowtype;
  v_player public.case_players%rowtype;
  v_nickname text := trim(p_nickname);
begin
  if auth.uid() is null then
    raise exception 'برای ورود ابتدا باید احراز هویت انجام شود.' using errcode = '28000';
  end if;
  if v_nickname is null or char_length(v_nickname) not between 2 and 24 then
    raise exception 'نام بازیکن باید بین ۲ تا ۲۴ نویسه باشد.' using errcode = '22023';
  end if;

  select * into v_room
  from public.case_rooms r
  where r.room_code = upper(trim(p_room_code))
  for update;

  if not found then
    raise exception 'اتاقی با این کد پیدا نشد.' using errcode = 'P0002';
  end if;
  if v_room.status = 'finished' then
    raise exception 'این پرونده به پایان رسیده است.' using errcode = '22023';
  end if;

  insert into public.case_players(room_id, user_id, nickname, is_online, last_seen_at)
  values (v_room.id, auth.uid(), v_nickname, true, now())
  on conflict (room_id, user_id)
  do update set nickname = excluded.nickname, is_online = true, last_seen_at = now()
  returning * into v_player;

  return query select v_room.id, v_player.id, v_room.title, v_room.status;
end;
$$;

-- Voting can only be submitted while the room is actually in the voting phase.
-- Direct INSERT/UPDATE/DELETE on case_votes is not granted to client roles.
create or replace function public.cast_case_vote(p_room_id uuid, p_suspect_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ورود لازم است.' using errcode = '28000';
  end if;
  if not private.is_case_member(p_room_id) then
    raise exception 'شما عضو این اتاق نیستید.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.case_rooms r
    where r.id = p_room_id and r.status = 'voting'
  ) then
    raise exception 'رأی‌گیری در حال حاضر فعال نیست.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.case_suspects s
    where s.room_id = p_room_id and s.id = p_suspect_id
  ) then
    raise exception 'مظنون انتخاب‌شده معتبر نیست.' using errcode = '22023';
  end if;

  insert into public.case_votes(room_id, voter_user_id, suspect_id)
  values (p_room_id, auth.uid(), p_suspect_id)
  on conflict (room_id, voter_user_id)
  do update set suspect_id = excluded.suspect_id, created_at = now();
end;
$$;

create or replace function public.get_case_results(p_room_id uuid)
returns table (suspect_id uuid, suspect_name text, vote_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_case_admin() and not private.is_case_member(p_room_id) then
    raise exception 'شما اجازه مشاهده نتیجه این پرونده را ندارید.' using errcode = '42501';
  end if;
  if not private.is_case_admin() and not exists (
    select 1 from public.case_rooms r
    where r.id = p_room_id and r.status = 'finished'
  ) then
    raise exception 'نتیجه پس از پایان پرونده نمایش داده می‌شود.' using errcode = '22023';
  end if;

  return query
  select s.id, s.name, count(v.id)
  from public.case_suspects s
  left join public.case_votes v
    on v.room_id = s.room_id and v.suspect_id = s.id
  where s.room_id = p_room_id
  group by s.id, s.name, s.display_order
  order by s.display_order;
end;
$$;

revoke all on function public.join_case_room(text, text) from public, anon;
revoke all on function public.cast_case_vote(uuid, uuid) from public, anon;
revoke all on function public.get_case_results(uuid) from public, anon;
grant execute on function public.join_case_room(text, text) to authenticated;
grant execute on function public.cast_case_vote(uuid, uuid) to authenticated;
grant execute on function public.get_case_results(uuid) to authenticated;

-- Keep timestamps current without exposing any privileged function.
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists case_rooms_touch_updated_at on public.case_rooms;
create trigger case_rooms_touch_updated_at
before update on public.case_rooms
for each row execute function private.touch_updated_at();

-- Explicitly add the realtime tables to the existing publication if available.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.case_rooms; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.case_players; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.case_clues; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.case_announcements; exception when duplicate_object then null; end;
  end if;
end;
$$;

commit;
