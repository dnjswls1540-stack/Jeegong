-- TO DO LIST (투두메이트 대체) 저장소 · 2026-12-15
-- 업무관리(ops_*)와 같은 방식: RLS로 잠그고 ops_owner 에 등록된 로그인 사용자만 읽고 쓴다.
-- 이 파일에는 이메일·비밀값을 넣지 않는다(공개 저장소). 알림 주제는 DB(ops_meta)에서 읽는다.

-- 1) 카테고리: 이름·색(팔레트 키)·순서
create table if not exists public.todo_category (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  color text not null default 'green',
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2) 루틴(반복 규칙). 실제 항목은 미리 만들지 않고 화면·알림에서 규칙으로 계산한다.
create table if not exists public.todo_routine (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.todo_category(id) on delete cascade,
  text text not null check (length(text) between 1 and 200),
  freq text not null check (freq in ('daily','interval','weekly','biweekly','monthly','yearly')),
  interval_days int check (interval_days is null or interval_days between 2 and 365),
  weekdays int[] not null default '{}',            -- 1=월 … 7=일 (weekly·biweekly)
  start_date date not null,
  end_date date check (end_date is null or end_date >= start_date),
  remind_time time,                                 -- 한국 시간
  last_reminded date,                               -- 같은 날 알림 중복 방지
  important boolean not null default false,
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3) 할 일. 루틴의 특정 날을 체크·이동·수정하면 routine_id + routine_date 로 실제 항목이 생긴다.
create table if not exists public.todo_item (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.todo_category(id) on delete cascade,
  date date not null,
  text text not null check (length(text) between 1 and 200),
  done boolean not null default false,
  done_at timestamptz,
  important boolean not null default false,
  sort double precision not null default 0,
  remind_at timestamptz,
  reminded boolean not null default false,
  routine_id uuid references public.todo_routine(id) on delete set null,
  routine_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (routine_id, routine_date)
);
create index if not exists todo_item_date_idx on public.todo_item (date);
create index if not exists todo_item_remind_idx on public.todo_item (remind_at) where not reminded and not done;

-- 4) 루틴의 특정 날 하나만 지운 기록
create table if not exists public.todo_routine_skip (
  routine_id uuid not null references public.todo_routine(id) on delete cascade,
  date date not null,
  primary key (routine_id, date)
);

-- 5) 보안: 소유자만
do $$ declare t text; begin
  foreach t in array array['todo_category','todo_routine','todo_item','todo_routine_skip'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using ((select public.ops_is_owner())) with check ((select public.ops_is_owner()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
  foreach t in array array['todo_category','todo_routine','todo_item'] loop
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before update on public.%I for each row execute function public.ops_touch()', t);
  end loop;
end $$;

-- 6) 루틴이 그 날짜에 해당하는지 (todo.js 의 occurs() 와 같은 규칙)
create or replace function public.todo_occurs(r public.todo_routine, d date) returns boolean
language sql immutable set search_path = '' as $$
  select d >= r.start_date and (r.end_date is null or d <= r.end_date) and case r.freq
    when 'daily' then true
    when 'interval' then (d - r.start_date) % coalesce(r.interval_days, 2) = 0
    when 'weekly' then extract(isodow from d)::int = any(r.weekdays)
    when 'biweekly' then extract(isodow from d)::int = any(r.weekdays)
      and ((d - (r.start_date - (extract(isodow from r.start_date)::int - 1))) / 7) % 2 = 0
    when 'monthly' then extract(day from d) = extract(day from r.start_date)
    when 'yearly' then extract(month from d) = extract(month from r.start_date) and extract(day from d) = extract(day from r.start_date)
    else false end;
$$;

-- 7) 시간 알림: 1분마다 ntfy 로 보낸다. 본문은 할 일 제목만.
--    주제는 ops_meta 'todo_topic'(없으면 기존 'alert_topic')을 쓴다.
create or replace function public.todo_push_reminders() returns int
language plpgsql security definer set search_path = '' as $$
declare topic text; rec record; n int := 0;
  today date := (now() at time zone 'Asia/Seoul')::date;
  now_kst time := (now() at time zone 'Asia/Seoul')::time;
begin
  select coalesce((select value->>'topic' from public.ops_meta where key = 'todo_topic'),
                  (select value->>'topic' from public.ops_meta where key = 'alert_topic')) into topic;
  if topic is null then return 0; end if;

  for rec in
    update public.todo_item set reminded = true
    where not reminded and not done and remind_at is not null and remind_at <= now()
    returning text
  loop
    perform net.http_post(url := 'https://ntfy.sh/', headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('topic', topic, 'title', 'TO DO', 'message', rec.text, 'tags', jsonb_build_array('bell'),
        'click', 'https://dnjswls1540-stack.github.io/Jeegong/#todo'));
    n := n + 1;
  end loop;

  -- 루틴: 오늘 해당하고, 알림 시각이 지났고, 오늘 아직 안 보냈고, 오늘 칸을 끝내거나 지우지 않은 것
  for rec in
    update public.todo_routine r set last_reminded = today
    where r.remind_time is not null and r.remind_time <= now_kst
      and (r.last_reminded is null or r.last_reminded < today)
      and public.todo_occurs(r, today)
      and not exists (select 1 from public.todo_routine_skip s where s.routine_id = r.id and s.date = today)
      and not exists (select 1 from public.todo_item i where i.routine_id = r.id and i.routine_date = today)
    returning r.text
  loop
    perform net.http_post(url := 'https://ntfy.sh/', headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('topic', topic, 'title', 'TO DO · 루틴', 'message', rec.text, 'tags', jsonb_build_array('repeat'),
        'click', 'https://dnjswls1540-stack.github.io/Jeegong/#todo'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.todo_push_reminders() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname = 'todo-reminders';
select cron.schedule('todo-reminders', '* * * * *', 'select public.todo_push_reminders()');

-- 8) 기본 카테고리(비어 있을 때만). 이름·색은 화면에서 바꿀 수 있다.
insert into public.todo_category (name, color, sort)
select * from (values ('사업·수익', 'green', 1), ('자기계발', 'red', 2), ('해야 할 일', 'blue', 3), ('개인 일정', 'sky', 4)) v(name, color, sort)
where not exists (select 1 from public.todo_category);
