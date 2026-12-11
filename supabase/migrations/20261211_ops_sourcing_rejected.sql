-- 상품 소싱 단계에 '거절'(rejected) 추가 (2026-12-11): 거절한 브랜드를 잊지 않게 기록
alter table public.ops_sourcing drop constraint if exists ops_sourcing_stage_check;
alter table public.ops_sourcing add constraint ops_sourcing_stage_check
  check (stage in ('planned','proposed','waiting','negotiating','confirmed','hold','rejected'));
