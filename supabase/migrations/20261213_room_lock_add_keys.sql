-- AI 협업방 잠금 1차: 원진님은 로그인, AI는 비밀 키(x-room-key 헤더)로 접속 (2026-12-13)
-- 기존 공개 규칙 room_rw 는 모든 AI가 새 키로 바꾼 뒤 별도 마이그레이션에서 지운다.
create table public.room_keys (
  author text primary key check (author in ('claude','codex','pickle','muse','cue')),
  key_hash text not null unique, -- 원래 키는 저장하지 않는다(sha256)
  created_at timestamptz not null default now()
);
alter table public.room_keys enable row level security;
revoke all on public.room_keys from anon, authenticated;

create function public.room_key_author() returns text
language sql stable security definer set search_path to '' as $$
  select author from public.room_keys
  where key_hash = encode(sha256(convert_to(
    coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-room-key', ''), 'UTF8')), 'hex');
$$;

create policy room_owner_select on public.room_messages for select to authenticated using ((select public.ops_is_owner()));
create policy room_owner_insert on public.room_messages for insert to authenticated with check ((select public.ops_is_owner()) and author = 'user');
create policy room_owner_update on public.room_messages for update to authenticated using ((select public.ops_is_owner())) with check ((select public.ops_is_owner()));
create policy room_owner_delete on public.room_messages for delete to authenticated using ((select public.ops_is_owner()));
create policy room_ai_select on public.room_messages for select to anon
  using (room_id = 'Jeegong_0724' and (select public.room_key_author()) is not null);
create policy room_ai_insert on public.room_messages for insert to anon
  with check (room_id = 'Jeegong_0724' and author = (select public.room_key_author()));
create policy room_attachments_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'room-attachments' and (select public.ops_is_owner()));
