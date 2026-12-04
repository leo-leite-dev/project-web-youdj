alter table public.rooms
  add column playback_mode text not null default 'fifo',
  add constraint rooms_playback_mode_check
    check (playback_mode in ('fifo', 'mixer'));

drop function public.dj_get_room_management_context(uuid);
create function public.dj_get_room_management_context(p_room_id uuid)
returns table (
  room_id uuid,
  room_name text,
  code text,
  status text,
  dj_name text,
  access_role text,
  surprise_mode boolean,
  show_playlist boolean,
  show_now_playing boolean,
  show_guest_requests boolean,
  playback_mode text
)
language plpgsql stable security definer set search_path = '' as $$
declare room_role text := private.current_room_role(p_room_id);
begin
  if room_role is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
    select room.id, room.name, room.code, room.status,
      coalesce(nullif(btrim(profile.display_name), ''), 'DJ'), room_role,
      room.surprise_mode, room.show_playlist, room.show_now_playing,
      room.show_guest_requests, room.playback_mode
    from public.rooms as room
    join public.dj_profiles as profile on profile.id = room.dj_id
    where room.id = p_room_id;
end;
$$;

create function public.dj_set_room_playback_mode(p_room_id uuid, p_mode text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_mode is null or p_mode not in ('fifo', 'mixer') then
    raise exception 'invalid_playback_mode' using errcode = '22023';
  end if;
  if private.current_room_role(p_room_id) is distinct from 'owner' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  perform 1 from public.rooms where id = p_room_id for update;
  if not found or private.current_room_role(p_room_id) is distinct from 'owner' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  update public.rooms set playback_mode = p_mode where id = p_room_id;
  return found;
end;
$$;

revoke all on function public.dj_get_room_management_context(uuid)
  from public, anon, authenticated;
revoke all on function public.dj_set_room_playback_mode(uuid, text)
  from public, anon, authenticated;
grant execute on function public.dj_get_room_management_context(uuid)
  to authenticated;
grant execute on function public.dj_set_room_playback_mode(uuid, text)
  to authenticated;
