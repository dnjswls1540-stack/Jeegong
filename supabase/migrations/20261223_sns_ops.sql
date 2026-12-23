-- 지공의 페이노트 > SNS 운영 (2026-12-23)
-- TO DO LIST와 같은 방식: RLS로 잠그고 ops_is_owner()인 로그인 사용자만 읽고 쓴다.
-- 이 파일에는 이메일·비밀값을 넣지 않는다(공개 저장소).

-- 1) 벤치마킹 계정: 원진님이 직접 추가하거나 같은 분야 검색으로 후보에 올린 계정
create table if not exists public.sns_account (
  id uuid primary key default gen_random_uuid(),
  handle text not null unique check (handle ~ '^[a-z0-9._]{1,30}$'),
  status text not null default '후보' check (status in ('후보', '지정')),
  field text,                      -- 분야 (공구 중개·AI·부업·1인 사업 등)
  note text,
  source text,                     -- 어디서 찾았나 (직접 입력·검색 등). 인스타 자동 유사 계정은 쓰지 않는다
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 게시물: 내 게시물(owner='me')과 벤치마킹 계정 게시물을 같이 담는다
create table if not exists public.sns_post (
  id uuid primary key default gen_random_uuid(),
  owner text not null,             -- 'me' 또는 벤치마킹 계정 handle
  platform text not null default 'instagram',
  kind text,                       -- 릴스·캐러셀·사진·스토리
  posted_at timestamptz,
  permalink text unique,
  thumb text,
  caption text,
  is_ad boolean not null default false,
  views int, reach int, likes int, comments int, saves int, shares int,  -- 최신 값(다른 계정은 views 없음 = 조회수 확인 불가)
  comment_bait boolean,            -- 캡션의 '댓글에 ○○ 남기면' 때문에 댓글이 많은지
  analysis jsonb not null default '{}'::jsonb,  -- 왜 잘됐나·빌려올 구조·내 버전 제목·첫 문장
  source text,                     -- 어디서 읽었나 (비즈니스 스위트 등)
  checked_at timestamptz,          -- 위 숫자를 읽은 때
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, platform, posted_at, caption)
);
create index if not exists sns_post_owner_idx on public.sns_post (owner, posted_at desc);

-- 3) 릴스 경과 시간별 지표: 24h·72h·7d. 한 번 기록한 값은 고치지 않는다(아래 정책: 넣기·읽기만)
create table if not exists public.sns_metric (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.sns_post(id) on delete cascade,
  checkpoint text not null check (checkpoint in ('24h', '72h', '7d')),
  collected_at timestamptz not null,
  elapsed_h numeric(6,1) not null,  -- 실제 경과 시간(늦게 모으면 그대로 보인다)
  views int, viewers int, likes int, comments int, saves int, shares int,
  source text,
  created_at timestamptz not null default now(),
  unique (post_id, checkpoint)
);

-- 4) 카드: 레퍼런스·트렌드·아이디어·기획·스레드 초안·후킹·재업 제안을 한 표에
create table if not exists public.sns_card (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reference', 'trend', 'idea', 'plan', 'thread', 'hook', 'remake')),
  status text,                     -- 기획: 아이디어·대본·촬영·편집·예약·발행·보류 / 추천은 '제안·미확정'
  title text,
  body jsonb not null default '{}'::jsonb,
  source_url text,
  for_date date,
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sns_card_kind_idx on public.sns_card (kind, created_at desc);

-- 5) 설정: 편집 기본값·말투 등
create table if not exists public.sns_setting (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- 6) 영상 편집 작업: 화면에서 넣고, 원진님 PC의 편집기가 가져가 처리한다
create table if not exists public.sns_edit_job (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('talking', 'vlog')),
  title text not null check (length(title) between 1 and 80),
  script text,
  style jsonb not null default '{}'::jsonb,
  inputs jsonb not null default '[]'::jsonb,   -- 올린 영상 경로(저장소 sns-edit)와 자르기 구간
  status text not null default '대기' check (status in ('대기', '처리 중', '완료', '실패')),
  result_mp4 text, result_srt text, error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['sns_account', 'sns_post', 'sns_card', 'sns_setting', 'sns_edit_job'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using ((select public.ops_is_owner())) with check ((select public.ops_is_owner()))', t);
  end loop;
end $$;

-- 지표는 넣기·읽기만 (덮어쓰기·지우기 정책 없음)
alter table public.sns_metric enable row level security;
drop policy if exists owner_read on public.sns_metric;
drop policy if exists owner_insert on public.sns_metric;
create policy owner_read on public.sns_metric for select to authenticated using ((select public.ops_is_owner()));
create policy owner_insert on public.sns_metric for insert to authenticated with check ((select public.ops_is_owner()));

-- 편집 영상 저장소(비공개)
insert into storage.buckets (id, name, public) values ('sns-edit', 'sns-edit', false) on conflict (id) do nothing;
drop policy if exists sns_edit_owner on storage.objects;
create policy sns_edit_owner on storage.objects for all to authenticated
  using (bucket_id = 'sns-edit' and (select public.ops_is_owner()))
  with check (bucket_id = 'sns-edit' and (select public.ops_is_owner()));
