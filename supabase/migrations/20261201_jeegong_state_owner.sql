-- 출근 상태(jeegong_state)를 로그인한 소유자만 읽고 쓰게 잠근다 (2026-12-01)
-- 이전: anon(공개 키)에게 읽기·쓰기·삭제·TRUNCATE 모두 허용
drop policy if exists "Enable all for anon" on public.jeegong_state;
revoke all on public.jeegong_state from anon;
grant select, insert, update on public.jeegong_state to authenticated;
create policy jeegong_state_owner on public.jeegong_state
  for all to authenticated
  using (public.ops_is_owner())
  with check (public.ops_is_owner());
