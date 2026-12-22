-- AI 추천 할 일: 추천 자체는 저장하지 않고(ops_alerts·광고 브리핑에서 화면이 계산) 추가/제외한 기록만 남긴다 · 2026-12-22
create table if not exists public.todo_suggest_decision (
  key text primary key check (length(key) between 1 and 400),
  decision text not null check (decision in ('accepted','dismissed')),
  decided_at timestamptz not null default now()
);
alter table public.todo_suggest_decision enable row level security;
drop policy if exists owner_all on public.todo_suggest_decision;
create policy owner_all on public.todo_suggest_decision for all to authenticated
  using ((select public.ops_is_owner())) with check ((select public.ops_is_owner()));
revoke all on public.todo_suggest_decision from anon;
grant select, insert, update, delete on public.todo_suggest_decision to authenticated;
