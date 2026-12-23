-- SNS 운영: 벤치마킹 계정 국내·해외 구분 (뮤즈 레퍼런스 탭처럼 나눠 보기)
alter table public.sns_account
  add column if not exists region text not null default '국내'
  check (region in ('국내', '해외'));
