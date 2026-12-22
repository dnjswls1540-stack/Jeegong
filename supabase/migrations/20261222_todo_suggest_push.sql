-- AI 추천 할 일: 새로 뜬 추천만 한 번씩 휴대폰(ntfy)으로 알린다 · 2026-12-22
-- 제목·키 규칙은 todo.js 의 ALERT_TODO·suggestions() 와 같아야 한다.
create table if not exists public.todo_suggest_notified (
  key text primary key,
  notified_at timestamptz not null default now()
);
alter table public.todo_suggest_notified enable row level security;
revoke all on public.todo_suggest_notified from anon, authenticated;

-- items: [{key, text}]. 처음 보는 추천만 골라 한 통으로 보낸다. 보낸 건수를 돌려준다.
create or replace function public.todo_suggest_push(items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare topic text; msg text; n int;
begin
  select coalesce((select value->>'topic' from public.ops_meta where key = 'todo_topic'),
                  (select value->>'topic' from public.ops_meta where key = 'alert_topic')) into topic;
  if topic is null then return 0; end if;
  with src as (
    select distinct on (x->>'key') x->>'key' as key, left(x->>'text', 200) as text
    from jsonb_array_elements(items) x where coalesce(x->>'key', '') <> '' and coalesce(x->>'text', '') <> ''
  ), fresh as (
    select s.* from src s
    left join public.todo_suggest_notified nt on nt.key = s.key
    left join public.todo_suggest_decision d on d.key = s.key
    where (nt.key is null and d.key is null)
       -- 광고 신호: 추가·제외한 지 7일이 지나 다시 추천될 때 한 번 더
       or (s.key like 'ad|%' and d.decided_at < now() - interval '7 days'
           and (nt.key is null or nt.notified_at < d.decided_at + interval '7 days'))
  ), kept as (
    select f.* from fresh f where not exists (
      select 1 from public.todo_suggest_decision d
      where f.key like 'settle_late|%' and d.decision = 'accepted' and d.key = replace(f.key, 'settle_late|', 'settle_due|'))
  ), mark as (
    insert into public.todo_suggest_notified (key) select key from kept
    on conflict (key) do update set notified_at = now() returning key
  )
  select count(*), string_agg('· ' || k.text, E'\n' order by k.key) into n, msg from kept k join mark using (key);
  if n = 0 then return 0; end if;
  perform net.http_post(url := 'https://ntfy.sh/', headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('topic', topic, 'title', 'AI 추천 할 일 ' || n || '건', 'message', msg,
      'tags', jsonb_build_array('bulb'), 'click', 'https://dnjswls1540-stack.github.io/Jeegong/#todo'));
  return n;
end $$;
revoke all on function public.todo_suggest_push(jsonb) from public, anon, authenticated;

-- 마감 쪽: ops_alerts 를 추천 문구로 바꿔 보낸다
create or replace function public.todo_suggest_push_alerts() returns int
language sql security definer set search_path = '' as $$
  select public.todo_suggest_push(coalesce(jsonb_agg(jsonb_build_object(
    'key', concat_ws('|', a.kind, coalesce(a.ref_id::text, ''), a.due_date::text),
    'text', a.title || case a.kind when 'settle_due' then ' 정산' when 'settle_late' then ' 정산'
      when 'event_end' then ' 공구 마감 확인' when 'sourcing_follow' then ' 후속 연락' else '' end)), '[]'::jsonb))
  from public.ops_alerts a;
$$;
revoke all on function public.todo_suggest_push_alerts() from public, anon, authenticated;

-- 광고 쪽: PC 광고 브리핑(brief/run.mjs)이 부른다. 비밀키 원문은 PC에만 있고 ops_meta 'suggest_key' 에는 sha256 만 둔다.
create or replace function public.todo_suggest_push_ads(p_key text, p_items jsonb) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.ops_meta where key = 'suggest_key'
                 and value->>'sha256' = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 20
     or exists (select 1 from jsonb_array_elements(p_items) x where coalesce(x->>'key', '') not like 'ad|%') then
    raise exception 'bad items' using errcode = '22023';
  end if;
  return public.todo_suggest_push(p_items);
end $$;
revoke all on function public.todo_suggest_push_ads(text, jsonb) from public, authenticated;
grant execute on function public.todo_suggest_push_ads(text, jsonb) to anon;

-- 한국 시간 09:10~20:40, 30분마다 확인(새 추천이 없으면 아무것도 안 보낸다)
select cron.schedule('todo-suggest', '10,40 0-11 * * *', 'select public.todo_suggest_push_alerts()');
