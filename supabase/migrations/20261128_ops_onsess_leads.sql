-- 온세스 영업 리드 (2026-11-28 원진님 승인). 소유자만 읽고 쓰기, anon 차단.
-- 적재는 PC 스크립트(scripts/onsess_leads_import.py, 서비스 키는 PC 환경변수)만 한다. 이 파일에 비밀값을 넣지 않는다.
create table if not exists public.ops_onsess_leads (
  id uuid primary key default gen_random_uuid(),
  lead_key text not null unique,                                      -- 중복 방지: 도메인 > 이메일 > 인스타 아이디 (소문자)
  company text not null default '',
  industry text not null default '',
  region text not null default '',
  website text not null default '',
  email text not null default '',
  instagram text not null default '',
  source text not null default '',                                    -- 찾은 경로(검색어·링크)
  reason text not null default '',                                    -- 제안 근거(확인된 사실만)
  dm_text text not null default '',                                   -- 발송용 초안
  note text not null default '',                                      -- 검수 메모·탈락 사유
  status text not null default 'review' check (status in ('review','pass','fail','sent','replied')),
  reviewed_at timestamptz,
  sent_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ops_onsess_leads_status_created on public.ops_onsess_leads (status, created_at);

drop trigger if exists ops_onsess_leads_touch on public.ops_onsess_leads;
create trigger ops_onsess_leads_touch before update on public.ops_onsess_leads
  for each row execute function public.ops_touch();

alter table public.ops_onsess_leads enable row level security;
drop policy if exists owner_all on public.ops_onsess_leads;
create policy owner_all on public.ops_onsess_leads for all to authenticated
  using ((select public.ops_is_owner())) with check ((select public.ops_is_owner()));
revoke all on public.ops_onsess_leads from anon;
-- 기본 권한 설정에 기대지 않고 명시: 대시보드(로그인 사용자, RLS로 소유자만) / PC 적재 스크립트(service_role)
grant select, insert, update, delete on public.ops_onsess_leads to authenticated;
grant select, insert, update, delete on public.ops_onsess_leads to service_role;
