-- Run in Supabase Dashboard → SQL Editor → New query.
create table if not exists public.couple_rooms (
  room_code text primary key check (room_code ~ '^[A-Z0-9]{6}$'),
  host_profile jsonb not null,
  guest_profile jsonb,
  host_seen_at timestamptz not null default now(),
  guest_seen_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.couple_rooms enable row level security;
revoke all on public.couple_rooms from anon, authenticated;

create or replace function public.create_couple_room(p_code text, p_profile jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms;
begin
  insert into public.couple_rooms(room_code,host_profile) values(upper(p_code),p_profile) returning * into r;
  return to_jsonb(r);
end; $$;

create or replace function public.join_couple_room(p_code text,p_profile jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms;
begin
  update public.couple_rooms set guest_profile=p_profile,guest_seen_at=now()
  where room_code=upper(p_code) and guest_profile is null returning * into r;
  if not found then raise exception 'Room code is invalid or partner seat is taken.'; end if;
  return to_jsonb(r);
end; $$;

create or replace function public.couple_room_status(p_code text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms;
begin
  select * into r from public.couple_rooms where room_code=upper(p_code);
  if not found then return null; end if;
  return jsonb_build_object('room_code',r.room_code,'host_profile',r.host_profile,'guest_profile',r.guest_profile,
    'host_online',r.host_seen_at>now()-interval '25 seconds','guest_online',r.guest_seen_at>now()-interval '25 seconds');
end; $$;

create or replace function public.couple_room_heartbeat(p_code text,p_role text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if p_role='admin' then update public.couple_rooms set host_seen_at=now() where room_code=upper(p_code);
  elsif p_role='join' then update public.couple_rooms set guest_seen_at=now() where room_code=upper(p_code) and guest_profile is not null;
  else raise exception 'Invalid role'; end if;
end; $$;

revoke all on function public.create_couple_room(text,jsonb) from public;
revoke all on function public.join_couple_room(text,jsonb) from public;
revoke all on function public.couple_room_status(text) from public;
revoke all on function public.couple_room_heartbeat(text,text) from public;
grant execute on function public.create_couple_room(text,jsonb) to anon,authenticated;
grant execute on function public.join_couple_room(text,jsonb) to anon,authenticated;
grant execute on function public.couple_room_status(text) to anon,authenticated;
grant execute on function public.couple_room_heartbeat(text,text) to anon,authenticated;
