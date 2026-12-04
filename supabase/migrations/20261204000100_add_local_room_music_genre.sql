-- Local queue genre metadata supports the conservative runtime classifier; unknown entries stay null.
alter table public.room_music_queue
  add column genre text,
  add constraint room_music_queue_genre_check check (
    genre is null or genre in (
      'sertanejo', 'sertanejo universitário', 'sertanejo raiz',
      'forró', 'pagode', 'samba', 'funk', 'pop', 'rock', 'eletrônico'
    )
  );

drop function public.dj_list_room_music_queue(uuid);
create function public.dj_list_room_music_queue(p_room_id uuid)
returns table (
  request_id uuid,
  title text,
  artist text,
  video_id text,
  submitted_url text,
  guest_name text,
  "position" bigint,
  added_at timestamptz,
  source text,
  genre text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.current_room_role(p_room_id) is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return query
    select coalesce(request.id, queue.id),
      coalesce(request.title, queue.dj_title),
      coalesce(request.artist, queue.dj_artist),
      coalesce(request.video_id, queue.dj_video_id),
      request.submitted_url,
      case when queue.source = 'dj' then 'DJ' else coalesce(request.guest_name, 'Convidado') end,
      queue."position", queue.added_at, queue.source, queue.genre
    from public.room_music_queue as queue
    left join public.guest_requests as request on request.id = queue.request_id
    where queue.room_id = p_room_id
    order by queue."position";
end;
$$;

create function public.dj_set_room_music_genre(p_room_id uuid, p_request_id uuid, p_genre text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if private.current_room_role(p_room_id) is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_genre is not null and p_genre not in (
    'sertanejo', 'sertanejo universitário', 'sertanejo raiz',
    'forró', 'pagode', 'samba', 'funk', 'pop', 'rock', 'eletrônico'
  ) then
    raise exception 'invalid_music_genre' using errcode = '22023';
  end if;

  update public.room_music_queue
    set genre = p_genre
    where room_id = p_room_id and coalesce(request_id, id) = p_request_id;
  return found;
end;
$$;

create function public.dj_retire_room_music_item(p_room_id uuid, p_request_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare queue_source text; guest_request_id uuid;
begin
  if private.current_room_role(p_room_id) is null then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select source, request_id into queue_source, guest_request_id
    from public.room_music_queue
    where room_id = p_room_id and coalesce(request_id, id) = p_request_id
    for update;
  if not found then return false; end if;

  if queue_source = 'request' then
    if not exists (
      select 1 from public.guest_requests
      where id = guest_request_id and room_id = p_room_id and status = 'approved'
    ) then return false; end if;
    insert into public.room_music_playback_history (request_id, room_id)
      values (guest_request_id, p_room_id)
      on conflict (request_id) do nothing;
  end if;

  delete from public.room_music_queue where room_id = p_room_id and coalesce(request_id, id) = p_request_id;
  return found;
end;
$$;

revoke all on function public.dj_set_room_music_genre(uuid, uuid, text),
  public.dj_retire_room_music_item(uuid, uuid) from public, anon, authenticated;
grant execute on function public.dj_set_room_music_genre(uuid, uuid, text),
  public.dj_retire_room_music_item(uuid, uuid) to authenticated;

revoke all on function public.dj_list_room_music_queue(uuid) from public, anon, authenticated;
grant execute on function public.dj_list_room_music_queue(uuid) to authenticated;
