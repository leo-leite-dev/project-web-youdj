begin;
select plan(16);

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, is_anonymous) values
('00000000-0000-0000-0000-000000000000', '81111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'mode-owner@example.test', now(), '{"provider":"email","providers":["email"]}', '{}', false),
('00000000-0000-0000-0000-000000000000', '82222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated', 'mode-mod@example.test', now(), '{"provider":"email","providers":["email"]}', '{}', false);
insert into public.dj_profiles (id, display_name) values
('81111111-1111-4111-8111-111111111111', 'Mode owner'),
('82222222-2222-4222-8222-222222222222', 'Mode moderator');
insert into public.rooms (id, dj_id, name, code, status) values
('83333333-3333-4333-8333-333333333333', '81111111-1111-4111-8111-111111111111', 'Mode room', 'MODE000001', 'active');
insert into public.room_moderators (room_id, moderator_id, granted_by)
values ('83333333-3333-4333-8333-333333333333', '82222222-2222-4222-8222-222222222222', '81111111-1111-4111-8111-111111111111');
insert into public.guest_requests (id, room_id, dj_id, request_kind, title, artist, video_id, status) values
('84444444-4444-4444-8444-444444444441', '83333333-3333-4333-8333-333333333333', '81111111-1111-4111-8111-111111111111', 'youtube', 'First', 'Artist', 'abcdefghijk', 'approved'),
('84444444-4444-4444-8444-444444444442', '83333333-3333-4333-8333-333333333333', '81111111-1111-4111-8111-111111111111', 'youtube', 'Second', 'Artist', 'abcdefghijl', 'approved'),
('84444444-4444-4444-8444-444444444443', '83333333-3333-4333-8333-333333333333', '81111111-1111-4111-8111-111111111111', 'youtube', 'Third', 'Artist', 'abcdefghijm', 'approved');
insert into public.room_music_queue (room_id, request_id, "position") values
('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444441', 1),
('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444442', 2),
('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444443', 3);

select is((select playback_mode from public.rooms where id = '83333333-3333-4333-8333-333333333333'), 'fifo', 'new rooms default to FIFO');
select ok(has_function_privilege('authenticated', 'public.dj_set_room_playback_mode(uuid,text)', 'EXECUTE'), 'authenticated clients can call the owner-checked setter');
select ok(not has_function_privilege('anon', 'public.dj_set_room_playback_mode(uuid,text)', 'EXECUTE'), 'anon cannot call the setter');
select set_config('request.jwt.claims', '{"sub":"81111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":false}', true);
set local role authenticated;
select is(public.dj_set_room_playback_mode('83333333-3333-4333-8333-333333333333', 'mixer'), true, 'owner can select Mixer');
reset role;
select is((select playback_mode from public.rooms where id = '83333333-3333-4333-8333-333333333333'), 'mixer', 'owner selection persists for the room');
select set_config('request.jwt.claims', '{"sub":"82222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":false}', true);
set local role authenticated;
select throws_ok($$select public.dj_set_room_playback_mode('83333333-3333-4333-8333-333333333333', 'fifo')$$, '42501', 'not_authorized', 'moderator cannot change playback mode');
reset role;
select set_config('request.jwt.claims', '{"sub":"81111111-1111-4111-8111-111111111111","role":"authenticated","is_anonymous":false}', true);
set local role authenticated;
select throws_ok($$select public.dj_set_room_playback_mode('83333333-3333-4333-8333-333333333333', 'random')$$, '22023', 'invalid_playback_mode', 'unknown modes are rejected');
select ok(has_function_privilege('authenticated', 'public.dj_set_room_music_genre(uuid,uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.dj_set_room_music_genre(uuid,uuid,text)', 'EXECUTE'), 'genre setter is available only to authenticated room users');
select is(public.dj_set_room_music_genre('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444441', 'sertanejo'), true, 'DJ can explicitly curate local genre metadata');
select is((select genre from public.dj_list_room_music_queue('83333333-3333-4333-8333-333333333333') where request_id = '84444444-4444-4444-8444-444444444441'), 'sertanejo', 'queue RPC returns the curated genre');
select throws_ok($$select public.dj_set_room_music_genre('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444441', 'indefinido')$$, '22023', 'invalid_music_genre', 'unlisted genre labels are rejected');
select ok(has_function_privilege('authenticated', 'public.dj_retire_room_music_item(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.dj_retire_room_music_item(uuid,uuid)', 'EXECUTE'), 'retire RPC is available only to authenticated room users');
select is(public.dj_retire_room_music_item('83333333-3333-4333-8333-333333333333', '84444444-4444-4444-8444-444444444441'), true, 'only the selected played item is retired');
reset role;
select is((select count(*)::integer from public.room_music_queue where room_id = '83333333-3333-4333-8333-333333333333'), 2, 'unplayed queue items remain');
select is((select array_agg("position" order by "position") from public.room_music_queue where room_id = '83333333-3333-4333-8333-333333333333'), array[2::bigint, 3::bigint], 'remaining queue arrival positions are unchanged');
select is((select count(*)::integer from public.room_music_playback_history where room_id = '83333333-3333-4333-8333-333333333333'), 1, 'retiring a played guest request records playback history atomically');
reset role;

select * from finish();
rollback;
