-- Run once in Supabase SQL Editor after setup.sql. It adds shared two-round KKPusoy state.
alter table public.couple_rooms add column if not exists game_state jsonb;

create or replace function public.couple_room_status(p_code text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms;
begin
  select * into r from public.couple_rooms where room_code=upper(p_code);
  if not found then return null; end if;
  return jsonb_build_object('room_code',r.room_code,'host_profile',r.host_profile,'guest_profile',r.guest_profile,
    'host_online',r.host_seen_at>now()-interval '25 seconds','guest_online',r.guest_seen_at>now()-interval '25 seconds',
    'game_state',r.game_state);
end; $$;

create or replace function public.start_couple_game(p_code text,p_role text,p_game jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms;
begin
  if p_role<>'admin' then raise exception 'Only the room admin can deal a new hand.'; end if;
  update public.couple_rooms set game_state=p_game where room_code=upper(p_code) returning * into r;
  if not found then raise exception 'Room not found.'; end if;
  return r.game_state;
end; $$;

create or replace function public.save_couple_layout(p_code text,p_role text,p_layout jsonb) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms; key text;
begin
  if p_role not in ('admin','join') then raise exception 'Invalid player role.'; end if;
  key := p_role;
  update public.couple_rooms set game_state=jsonb_set(
    jsonb_set(game_state,array['layouts',key],p_layout,true),array['submitted',key],'false'::jsonb,true)
  where room_code=upper(p_code) and game_state is not null returning * into r;
  if not found then raise exception 'Start a hand before arranging cards.'; end if;
  return r.game_state;
end; $$;

create or replace function public.submit_couple_hand(p_code text,p_role text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r public.couple_rooms; layout jsonb; hand_count integer;
begin
  if p_role not in ('admin','join') then raise exception 'Invalid player role.'; end if;
  select game_state into r.game_state from public.couple_rooms where room_code=upper(p_code);
  if not found or r.game_state is null then raise exception 'No hand is active.'; end if;
  layout := r.game_state->'layouts'->p_role;
  if jsonb_array_length(coalesce(layout->'front','[]'::jsonb))<>3 or jsonb_array_length(coalesce(layout->'middle','[]'::jsonb))<>5 or jsonb_array_length(coalesce(layout->'back','[]'::jsonb))<>5 then
    raise exception 'Arrange exactly 3 front, 5 middle, and 5 back cards.';
  end if;
  update public.couple_rooms set game_state=jsonb_set(game_state,array['submitted',p_role],'true'::jsonb,true)
  where room_code=upper(p_code) returning * into r;
  return r.game_state;
end; $$;

revoke all on function public.start_couple_game(text,text,jsonb) from public;
revoke all on function public.save_couple_layout(text,text,jsonb) from public;
revoke all on function public.submit_couple_hand(text,text) from public;
grant execute on function public.start_couple_game(text,text,jsonb) to anon,authenticated;
grant execute on function public.save_couple_layout(text,text,jsonb) to anon,authenticated;
grant execute on function public.submit_couple_hand(text,text) to anon,authenticated;
