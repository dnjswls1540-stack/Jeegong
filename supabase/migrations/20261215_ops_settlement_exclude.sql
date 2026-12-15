-- 2026-12-15 정산 제외: 캘린더 일정은 두고 정산 목록에서만 영구 제외 (적용 완료)
-- 캘린더 동기화(upsert)는 이 칸을 보내지 않으므로 값이 유지된다.
alter table public.ops_gonggu_events add column if not exists settlement_excluded boolean not null default false;

create or replace function public.ops_create_due_settlements()
 returns integer
 language sql
 security definer
 set search_path to ''
as $function$
  with ins as (
    insert into public.ops_settlements (event_id, title, influencer, brand, product, start_date, end_date)
    select e.id, e.title, e.influencer, e.brand, e.product, e.start_date, e.end_date
    from public.ops_gonggu_events e
    where not e.removed
      and not e.settlement_excluded
      and e.end_date < (now() at time zone 'Asia/Seoul')::date
      and not exists (select 1 from public.ops_settlements s where s.event_id = e.id)
    on conflict (event_id) do nothing
    returning 1
  )
  select count(*)::int from ins;
$function$;

-- 정산 카드 "정산 제외" 버튼: 원래 공구 일정에 제외 표시를 남기고 정산 행을 지운다.
-- 매출 원장(ops_revenue)에 연결된 정산은 지우지 않는다.
create or replace function public.ops_exclude_settlement(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_event uuid;
begin
  if not public.ops_is_owner() then raise exception '권한이 없습니다'; end if;
  select event_id into v_event from public.ops_settlements where id = p_id;
  if not found then raise exception '이미 없는 정산입니다'; end if;
  if exists (select 1 from public.ops_revenue where settlement_id = p_id) then
    raise exception '매출에 연결된 정산이라 제외할 수 없어요. 매출 입력을 먼저 삭제해 주세요.';
  end if;
  if v_event is not null then
    update public.ops_gonggu_events set settlement_excluded = true where id = v_event;
  end if;
  delete from public.ops_settlements where id = p_id;
end;
$function$;
revoke all on function public.ops_exclude_settlement(uuid) from public, anon;
grant execute on function public.ops_exclude_settlement(uuid) to authenticated;
