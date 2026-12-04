-- Validate the room-scoped VIP capability before enabling multi-request UI.
-- The browser never supplies a role; the credential is compared with both
-- recent presence and the owner's current VIP grant.
create or replace function public.guest_can_select_multiple(
  p_code text,
  p_guest_id uuid,
  p_guest_credential text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_guest_credential ~ '^[a-f0-9]{64}$'
    and exists (
      select 1
      from public.rooms as room
      join public.guest_presence as presence
        on presence.room_id = room.id
       and presence.guest_id = p_guest_id
       and presence.last_seen_at > now() - interval '90 seconds'
      join public.room_guest_vips as vip
        on vip.room_id = room.id
       and vip.guest_id = p_guest_id
       and vip.credential_hash = encode(extensions.digest(p_guest_credential, 'sha256'), 'hex')
      where room.code = upper(btrim(p_code))
        and room.status = 'active'
        and presence.credential_hash = encode(extensions.digest(p_guest_credential, 'sha256'), 'hex')
    ),
    false
  );
$$;

revoke all on function public.guest_can_select_multiple(text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.guest_can_select_multiple(text, uuid, text)
  to service_role;

comment on function public.guest_can_select_multiple(text, uuid, text) is
  'Server-only check for multi-request UI eligibility using the current room-scoped VIP credential.';
