-- 아침 브리핑(일정·메일·문의·우선순위) 비공개 저장소 · 2026-12-29
-- 공개 저장소의 data.json 에서 옮겨 온다. 이 파일에는 이메일·비밀값을 넣지 않는다.
create table if not exists public.ops_briefings (
  date date primary key,
  data jsonb not null check (jsonb_typeof(data) = 'object' and data->>'date' = to_char(date, 'YYYY-MM-DD')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists ops_briefings_touch on public.ops_briefings;
create trigger ops_briefings_touch before update on public.ops_briefings
  for each row execute function public.ops_touch();

-- 화면은 읽기만 한다(완료·제외 표시는 기존처럼 jeegong_state 에 저장)
alter table public.ops_briefings enable row level security;
drop policy if exists owner_read on public.ops_briefings;
create policy owner_read on public.ops_briefings for select to authenticated using ((select public.ops_is_owner()));
revoke all on public.ops_briefings from anon, authenticated;
grant select on public.ops_briefings to authenticated;

-- 아침 클라우드 작업 전용 저장. 외부 메일을 읽는 작업이라 '오늘 브리핑 저장'만 할 수 있게 한다(읽기·삭제·지난 날짜 수정 불가).
-- 열쇠 원문은 클라우드 작업 환경에만 있고 ops_meta 'briefing_key' 에는 sha256 만 둔다.
-- 오늘 줄이 이미 있으면 calendar·calendarEvents 만 바꾸고 emails 는 없던 id 만 추가한다.
create or replace function public.briefing_save(p_key text, p_briefing jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; saved jsonb;
begin
  if not exists (select 1 from public.ops_meta where key = 'briefing_key'
                 and value->>'sha256' = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_briefing) is distinct from 'object'
     or p_briefing->>'date' is distinct from to_char(today, 'YYYY-MM-DD')
     or p_briefing->>'id' is distinct from to_char(today, '"b-"YYYYMMDD')
     or jsonb_typeof(p_briefing->'calendar') is distinct from 'array'
     or jsonb_typeof(p_briefing->'calendarEvents') is distinct from 'array'
     or jsonb_typeof(p_briefing->'emails') is distinct from 'array'
     or length(p_briefing::text) > 200000 then
    raise exception 'bad briefing' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_briefing->'emails') e where coalesce(e->>'id', '') = '') then
    raise exception 'email id missing' using errcode = '22023';
  end if;

  insert into public.ops_briefings as b (date, data) values (today, p_briefing)
  on conflict (date) do update set data = b.data || jsonb_build_object(
    'calendar', excluded.data->'calendar',
    'calendarEvents', excluded.data->'calendarEvents',
    'emails', coalesce(b.data->'emails', '[]'::jsonb) || coalesce((
      select jsonb_agg(e) from jsonb_array_elements(excluded.data->'emails') e
      where not exists (select 1 from jsonb_array_elements(coalesce(b.data->'emails', '[]'::jsonb)) o where o->>'id' = e->>'id')
    ), '[]'::jsonb))
  returning data into saved;
  return jsonb_build_object('date', today, 'calendarEvents', jsonb_array_length(saved->'calendarEvents'), 'emails', jsonb_array_length(saved->'emails'));
end $$;
revoke all on function public.briefing_save(text, jsonb) from public, authenticated;
grant execute on function public.briefing_save(text, jsonb) to anon;
