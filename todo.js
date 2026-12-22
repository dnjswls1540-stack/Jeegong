// =========================================================
// TO DO LIST (2026-12-15) — 투두메이트 대체
//   카테고리·할 일·루틴을 Supabase(todo_*, RLS)에 저장해 PC·휴대폰이 같은 목록을 본다.
//   로그인은 업무관리(ops.js)의 세션을 그대로 쓴다(window.opsAuthToken).
//   루틴은 미리 만들지 않고 규칙으로 계산해 보여주고, 체크·이동·수정할 때만 실제 항목으로 저장한다.
// =========================================================
(function () {
  const PALETTE = {
    green: '#1f9d55', red: '#e5484d', blue: '#3e63dd', sky: '#0b98c9', orange: '#ef6a1a',
    yellow: '#c99400', purple: '#8e4ec6', pink: '#d6409f', teal: '#12a594', gray: '#80838d',
  };
  const FREQ = { daily: '매일', interval: '간격', weekly: '매주', biweekly: '격주', monthly: '매월', yearly: '매년' };
  const DOW = ['월', '화', '수', '목', '금', '토', '일'];
  const DAY = 864e5;

  const esc = (s) => escapeHtml(s == null ? '' : String(s));
  const todayStr = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const toN = (d) => Date.parse(d + 'T00:00:00Z') / DAY;            // 날짜 → 일 번호
  const fromN = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (d, n) => fromN(toN(d) + n);
  const isoDow = (d) => new Date(d + 'T00:00:00Z').getUTCDay() || 7; // 1=월 … 7=일
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));
  const HEX = /^#[0-9a-f]{6}$/i;
  const color = (c) => PALETTE[c] || (HEX.test(c || '') ? c : PALETTE.gray); // 팔레트 키 또는 직접 입력한 색 코드
  // 꽉 찬 색 위 글자색: 연분홍처럼 밝은 색이면 검정, 아니면 흰색
  const onColor = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 170 ? '#1a1a1a' : '#fff'; };
  const kstTime = (ts) => (ts ? new Date(new Date(ts).getTime() + 9 * 3600e3).toISOString().slice(11, 16) : '');
  const label = (d) => { const [, m, dd] = d.split('-').map(Number); return `${m}월 ${dd}일 ${DOW[isoDow(d) - 1]}요일`; };

  // todo_occurs()(SQL)와 같은 규칙
  function occurs(r, d) {
    if (d < r.start_date || (r.end_date && d > r.end_date)) return false;
    switch (r.freq) {
      case 'daily': return true;
      case 'interval': return (toN(d) - toN(r.start_date)) % (r.interval_days || 2) === 0;
      case 'weekly': return (r.weekdays || []).includes(isoDow(d));
      case 'biweekly': {
        const wk = toN(r.start_date) - (isoDow(r.start_date) - 1);
        return (r.weekdays || []).includes(isoDow(d)) && Math.floor((toN(d) - wk) / 7) % 2 === 0;
      }
      case 'monthly': return d.slice(8) === r.start_date.slice(8);
      case 'yearly': return d.slice(5) === r.start_date.slice(5);
    }
    return false;
  }
  function describe(r) {
    let s = FREQ[r.freq];
    if (r.freq === 'interval') s = `${r.interval_days}일마다`;
    if (r.freq === 'weekly' || r.freq === 'biweekly') s += ' ' + (r.weekdays || []).slice().sort().map((w) => DOW[w - 1]).join('·');
    if (r.freq === 'monthly') s += ` ${Number(r.start_date.slice(8))}일`;
    return s + (r.end_date ? ` · ~${r.end_date.slice(5).replace('-', '/')}` : '');
  }

  const S = {
    cats: [], routines: [], skips: new Set(), items: [],
    sel: todayStr(), month: todayStr().slice(0, 7), loadedAt: 0, loading: false, authed: null,
    adding: null, overdueOpen: false,
    alerts: [], adOps: null, adAt: 0, decided: new Map(),
    mode: (() => { try { return localStorage.getItem('jeegong_todo_mode'); } catch (e) { return null; } })() || (matchMedia('(max-width: 768px)').matches ? 'week' : 'month'),
  };

  // ---------- 통신 ----------
  async function rest(path, { method = 'GET', body, prefer } = {}) {
    const token = window.opsAuthToken ? await window.opsAuthToken() : null;
    if (!token) throw new Error('로그인이 필요합니다.');
    const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
      method,
      headers: Object.assign({ apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, prefer ? { Prefer: prefer } : {}),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(text || '요청 실패 ' + res.status);
    return text ? JSON.parse(text) : null;
  }
  const ins = (t, row) => rest(t, { method: 'POST', body: row, prefer: 'return=minimal' });
  const upd = (t, id, row) => rest(`${t}?id=eq.${id}`, { method: 'PATCH', body: row, prefer: 'return=minimal' });
  const del = (t, id) => rest(`${t}?id=eq.${id}`, { method: 'DELETE', prefer: 'return=minimal' });

  function gridRange() {
    const first = S.month + '-01';
    const start = addDays(first, -(isoDow(first) - 1));
    return [start, addDays(start, 41)];
  }

  async function load(force) {
    if (S.loading || (!force && Date.now() - S.loadedAt < 30000)) return;
    const token = window.opsAuthToken ? await window.opsAuthToken() : null;
    S.authed = !!token;
    if (!token) return render();
    S.loading = true;
    try {
      const [a, b] = gridRange();
      const t = todayStr();
      const or = `or=(and(date.gte.${a},date.lte.${b}),and(routine_date.gte.${a},routine_date.lte.${b}),and(done.is.false,date.lt.${t}),date.eq.${t},routine_date.eq.${t})`;
      const [cats, routines, skips, items] = await Promise.all([
        rest('todo_category?select=*&order=sort.asc,created_at.asc'),
        rest('todo_routine?select=*'),
        rest('todo_routine_skip?select=*'),
        rest(`todo_item?select=*&${or}&limit=2000`),
      ]);
      Object.assign(S, { cats, routines, items, skips: new Set(skips.map((s) => s.routine_id + s.date)), loadedAt: Date.now() });
      loadSuggest();
    } catch (e) {
      showToast('TO DO LIST 불러오기 실패: ' + e.message.slice(0, 80));
    } finally {
      S.loading = false;
      render();
    }
  }
  // 추천 재료는 따로 받는다: 늦거나 실패해도 할 일 목록은 그대로 보인다
  async function loadSuggest() {
    try {
      const [alerts, decided] = await Promise.all([rest('ops_alerts?select=*&order=due_date.asc'), rest('todo_suggest_decision?select=*')]);
      S.decided = new Map(decided.map((x) => [x.key, x]));
      S.alerts = alerts;
      if (window.paynoteOps && Date.now() - S.adAt > 10 * 60e3) {
        S.adOps = await window.paynoteOps();
        S.adAt = Date.now();
      }
    } catch (e) { console.warn('AI 추천 불러오기 실패', e); }
    // 입력 중이면 글자가 지워지지 않게 다음 그리기 때 보여 준다
    const a = document.activeElement;
    if (!(a && a.matches('#todo-app input, #todo-home input'))) render();
  }
  // 화면을 먼저 바꾸고 저장. 실패하면 서버 상태로 다시 불러온다.
  async function save(fn) {
    render();
    try { await fn(); } catch (e) { showToast('저장 실패: ' + e.message.slice(0, 80)); await load(true); }
  }

  // ---------- 데이터 계산 ----------
  function entries(d) {
    const real = S.items.filter((i) => i.date === d).map((i) => ({ key: i.id, item: i, text: i.text, cat: i.category_id, done: i.done, important: i.important, sort: i.sort, routine: S.routines.find((r) => r.id === i.routine_id) || null, date: d }));
    const virt = S.routines
      .filter((r) => occurs(r, d) && !S.skips.has(r.id + d) && !S.items.some((i) => i.routine_id === r.id && i.routine_date === d))
      .map((r) => ({ key: `r:${r.id}:${d}`, item: null, text: r.text, cat: r.category_id, done: false, important: r.important, sort: r.sort, routine: r, date: d }));
    return real.concat(virt).sort((x, y) => (y.important - x.important) || (x.sort - y.sort));
  }
  const findEntry = (key) => entries(S.sel).concat(entries(todayStr()), overdue()).find((e) => e.key === key);
  function overdue() {
    const t = todayStr();
    return S.items.filter((i) => !i.done && i.date < t).sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((i) => ({ key: i.id, item: i, text: i.text, cat: i.category_id, done: false, important: i.important, sort: i.sort, routine: null, date: i.date }));
  }
  const newItem = (cat, d, text, important = false) => ({ id: uuid(), category_id: cat, date: d, text, done: false, done_at: null, important, sort: nextSort(cat, d), remind_at: null, reminded: false, routine_id: null, routine_date: null });
  const nextSort = (cat, d) => Math.max(0, ...entries(d).filter((e) => e.cat === cat).map((e) => e.sort)) + 1;

  // ---------- AI 추천 (승인해야 할 일이 된다) ----------
  // 마감 알림(ops_alerts)과 광고 브리핑의 오늘 할 일·소재 교체 신호를 추천으로 바꾼다.
  const ALERT_TODO = {
    settle_due: ['올쓰', (n) => `${n} 정산`, '정산 예정일'], settle_late: ['올쓰', (n) => `${n} 정산`, '정산 예정일'],
    event_end: ['올쓰', (n) => `${n} 공구 마감 확인`, '공구 종료일'], sourcing_follow: ['올쓰', (n) => `${n} 후속 연락`, '연락 예정일'],
    withholding: ['운영', (n) => n, '신고 마감일'],
  };
  const AD_PASSIVE = ['광고는 그대로 두기', '변경 없이 관찰']; // 할 일이 아니라 '손대지 말라'는 안내
  function suggestions() {
    if (!S.cats.length) return [];
    const t = todayStr();
    const catOf = (word) => (S.cats.find((c) => c.name.includes(word)) || S.cats[0]).id;
    const list = [];
    for (const a of S.alerts) {
      const k = ALERT_TODO[a.kind];
      if (!k) continue;
      const n = toN(a.due_date) - toN(t);
      list.push({ key: [a.kind, a.ref_id || '', a.due_date].join('|'), cat: catOf(k[0]), text: k[1](a.title), date: n > 0 ? a.due_date : t,
        why: `${k[2]} ${a.due_date.slice(5).replace('-', '/')} · ${n > 0 ? `${n}일 남음` : n === 0 ? '오늘' : `${-n}일 지남`}` });
    }
    const o = S.adOps, c = o && o.data && o.data.campaign;
    if (c && Date.now() - Date.parse(o.updated_at) < 2 * DAY) { // 브리핑이 멈춘 옛 숫자로는 추천하지 않는다
      const ads = new Map((o.data.todos || []).filter(([x]) => !AD_PASSIVE.includes(x)));
      (c.ads || []).filter((x) => (x.signals || []).length).forEach((x) => ads.set(`${x.ad} 소재 교체 검토`, x.signals.join(', ')));
      ads.forEach((why, text) => list.push({ key: `ad|${c.start}|${text}${text.startsWith('어제') ? '|' + o.data.yday : ''}`, cat: catOf('페이노트'), text, date: t, why: `광고 · ${why}`, ad: true }));
    }
    return list.filter((s) => {
      const d = S.decided.get(s.key);
      // 광고 신호는 7일 뒤에도 그대로면 다시 추천한다
      if (d) return !!s.ad && Date.now() - Date.parse(d.decided_at) > 7 * DAY;
      // 정산 예정일 때 이미 추가했으면 '지남'으로 바뀌어도 다시 띄우지 않는다(제외했던 건은 다시 띄운다)
      const due = S.decided.get(s.key.replace('settle_late|', 'settle_due|'));
      return !(due && due.decision === 'accepted');
    });
  }
  function suggestBox() {
    const list = suggestions();
    if (!list.length) return '';
    return `<section class="td-sug" aria-label="AI 추천 할 일"><div class="td-sug-head">AI 추천 <b>${list.length}</b><span>추가를 눌러야 할 일에 올라가요</span></div>
      <ul>${list.map((s) => `<li data-sug="${esc(s.key)}" style="--c:${color(S.cats.find((c) => c.id === s.cat).color)}"><i class="td-dot" aria-hidden="true"></i>
        <span class="td-sug-body"><b>${esc(s.text)}</b><small>${esc(s.why)}${s.date > todayStr() ? ` · ${s.date.slice(5).replace('-', '/')} 할 일로 추가` : ''}</small></span>
        <button type="button" class="td-btn" data-act="sug-no" aria-label="${esc(s.text)} 제외">제외</button><button type="button" class="td-btn is-main" data-act="sug-yes" aria-label="${esc(s.text)} 추가">추가</button></li>`).join('')}</ul></section>`;
  }
  function decide(key, yes) {
    const s = suggestions().find((x) => x.key === key);
    if (!s) return;
    const row = { key, decision: yes ? 'accepted' : 'dismissed', decided_at: new Date().toISOString() };
    S.decided.set(key, row);
    const item = yes ? newItem(s.cat, s.date, s.text.slice(0, 200)) : null;
    if (item) S.items.push(item);
    showToast(yes ? `${label(s.date)} 할 일에 추가했어요.` : '추천에서 뺐어요.');
    return save(async () => {
      if (item) await ins('todo_item', item);
      await rest('todo_suggest_decision', { method: 'POST', body: row, prefer: 'resolution=merge-duplicates,return=minimal' });
    });
  }

  // 루틴의 그날 칸을 실제 항목으로 만든다(이미 있으면 그대로)
  function materialize(e, extra) {
    if (e.item) { Object.assign(e.item, extra); return { item: e.item, created: false }; }
    const r = e.routine;
    const item = Object.assign({ id: uuid(), category_id: r.category_id, date: e.date, text: r.text, done: false, done_at: null, important: r.important, sort: r.sort, remind_at: null, reminded: false, routine_id: r.id, routine_date: e.date }, extra);
    S.items.push(item);
    return { item, created: true };
  }
  function apply(e, extra) {
    const { item, created } = materialize(e, extra);
    return save(() => (created ? ins('todo_item', item) : upd('todo_item', item.id, extra)));
  }

  // ---------- 그리기 ----------
  const ICON = {
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    repeat: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 7a4 4 0 0 1 7-2.6M13 9a4 4 0 0 1-7 2.6M10 2v2.6h-2.6M6 14v-2.6h2.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    bell: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3zM6.5 14h3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z" fill="currentColor"/></svg>',
    grip: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6" cy="4" r="1.1"/><circle cx="10" cy="4" r="1.1"/><circle cx="6" cy="8" r="1.1"/><circle cx="10" cy="8" r="1.1"/><circle cx="6" cy="12" r="1.1"/><circle cx="10" cy="12" r="1.1"/></svg>',
    left: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    right: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tag: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5" cy="5" r="2.6" fill="currentColor"/><circle cx="11" cy="5" r="2.6" fill="currentColor" opacity=".55"/><circle cx="5" cy="11" r="2.6" fill="currentColor" opacity=".55"/><circle cx="11" cy="11" r="2.6" fill="currentColor" opacity=".3"/></svg>',
    plus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  };

  function row(e) {
    const c = color((S.cats.find((x) => x.id === e.cat) || {}).color);
    const t = e.item && e.item.remind_at ? kstTime(e.item.remind_at) : (e.routine && e.routine.remind_time && !e.item ? e.routine.remind_time.slice(0, 5) : '');
    // 중요는 카테고리 색으로 꽉 채우고 별을 붙인다
    const kind = !e.done && e.important ? ' is-important' : '';
    const icon = (kind ? ICON.star : '') + (e.routine ? ICON.repeat : t ? ICON.bell : '');
    return `<li class="td-row${e.done ? ' is-done' : ''}" data-key="${esc(e.key)}" style="--c:${c};--on:${onColor(c)}">
      <span class="td-grip" data-grip aria-hidden="true">${ICON.grip}</span>
      <button type="button" class="td-text" data-act="open" title="${e.routine ? esc('루틴: ' + describe(e.routine)) : ''}">
        <span class="td-label${kind}">${icon && !e.done ? `<span class="td-ico">${icon}</span>` : ''}${t && !e.done ? `<span class="td-time">${t}</span>` : ''}<span>${esc(e.text)}</span></span>
      </button>
      <button type="button" class="td-check" data-act="toggle" aria-label="${e.done ? '완료 취소' : '완료'}" aria-pressed="${e.done}">${ICON.check}</button>
    </li>`;
  }

  // 그날 할 일의 카테고리 색을 섞은 원(투두메이트 달력 표시)
  function dayMark(d, t) {
    const list = entries(d);
    if (!list.length) return '<span class="td-mark is-empty"></span>';
    const left = list.filter((e) => !e.done).length;
    const cols = S.cats.filter((c) => list.some((e) => e.cat === c.id)).map((c) => color(c.color));
    const step = 100 / cols.length;
    const bg = cols.length === 1 ? cols[0] : `conic-gradient(${cols.map((c, i) => `${c} ${(i * step).toFixed(2)}% ${((i + 1) * step).toFixed(2)}%`).join(',')})`;
    return `<span class="td-mark${d > t ? ' is-future' : ''}" style="background:${bg}">${left ? left : ICON.check}</span>`;
  }

  function calendar() {
    const t = todayStr();
    const week = S.mode === 'week';
    const [a] = gridRange();
    const selWeek = Math.floor((toN(S.sel) - toN(a)) / 7);
    let cells = '';
    for (let i = 0; i < 42; i++) {
      if (week && Math.floor(i / 7) !== selWeek) continue;
      const d = addDays(a, i);
      const inMonth = d.slice(0, 7) === S.month;
      if (!week && !inMonth && i >= 35 && d.slice(0, 7) > S.month) break;
      const left = entries(d).filter((e) => !e.done).length;
      const cls = ['td-day', inMonth || week ? '' : 'is-out', d === t ? 'is-today' : '', d === S.sel ? 'is-sel' : '', isoDow(d) === 6 ? 'is-sat' : '', isoDow(d) === 7 ? 'is-sun' : ''].join(' ');
      cells += `<button type="button" class="${cls}" data-act="day" data-d="${d}" aria-label="${label(d)}${left ? `, 남은 할 일 ${left}개` : ''}"${d === S.sel ? ' aria-current="date"' : ''}><span class="td-num">${Number(d.slice(8))}</span>${dayMark(d, t)}</button>`;
    }
    return `<div class="td-cal is-${S.mode}">
      <div class="td-dow">${DOW.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="td-days">${cells}</div>
    </div>`;
  }

  function lists() {
    const t = todayStr();
    const all = entries(S.sel);
    const od = S.sel === t ? overdue() : [];
    const [, m, dd] = S.sel.split('-').map(Number);
    let html = `<div class="td-day-head${S.sel === t ? ' is-today' : ''}"><h2>${m}월 ${dd}일</h2><span>${DOW[isoDow(S.sel) - 1]}요일</span></div>`;
    if (S.sel === t) html += suggestBox();
    if (od.length) {
      html += `<div class="td-overdue">
        <button type="button" class="td-overdue-head" data-act="overdue" aria-expanded="${S.overdueOpen}"><span>밀린 할 일 <b>${od.length}</b></span><span>${S.overdueOpen ? '접기' : '펼치기'}</span></button>
        ${S.overdueOpen ? `<ul class="td-overdue-list">${od.map((e) => `<li data-key="${e.key}"><span class="td-od-date">${e.date.slice(5).replace('-', '/')}</span><span class="td-od-text">${esc(e.text)}</span><button type="button" class="td-link" data-act="od-today">오늘로</button></li>`).join('')}</ul>
        <button type="button" class="td-link td-od-all" data-act="od-all">모두 오늘로 옮기기</button>` : ''}
      </div>`;
    }
    html += S.cats.map((c) => {
      const list = all.filter((e) => e.cat === c.id);
      const adding = S.adding === c.id;
      const n = list.filter((e) => e.done).length;
      return `<section class="td-cat" style="--c:${color(c.color)}" data-cat="${c.id}">
        <div class="td-cat-head"><i class="td-dot" aria-hidden="true"></i><span class="td-cat-name">${esc(c.name)}</span>${list.length ? `<span class="td-cat-count">${n}/${list.length}</span>` : ''}
          <button type="button" class="td-add-btn" data-act="add" data-cat="${c.id}" aria-label="${esc(c.name)}에 할 일 추가">${ICON.plus}</button></div>
        <ul class="td-rows" data-cat="${c.id}">${list.map(row).join('')}</ul>
        ${adding ? `<form class="td-add-form" data-form="add" data-cat="${c.id}"><input name="text" maxlength="200" placeholder="할 일 입력 후 Enter" autocomplete="off" aria-label="새 할 일"></form>` : ''}
      </section>`;
    }).join('');
    if (!S.cats.length) html += `<p class="td-empty">카테고리가 없어요. 위쪽 카테고리 버튼에서 만들어 주세요.</p>`;
    return html;
  }

  // 진행률: 주·월 어느 보기에서도 달력 바로 아래 같은 자리
  function progress() {
    const t = todayStr();
    const all = entries(S.sel);
    const done = all.filter((e) => e.done).length;
    const [, m, dd] = S.sel.split('-').map(Number);
    return `<div class="td-progress" aria-label="완료 ${done}/${all.length}">
        <div class="td-progress-top"><span>${S.sel === t ? '오늘' : `${m}/${dd}`}</span><strong>${done}<em> / ${all.length}</em></strong></div>
        <div class="td-bar"><i style="width:${all.length ? Math.round((done / all.length) * 100) : 0}%"></i></div>
      </div>`;
  }

  // 홈 '오늘 할 일' 카드 + 숫자 카드: 같은 데이터, 오늘만
  function renderHome() {
    const box = document.getElementById('todo-home');
    if (!box) return;
    if (S.authed === false) { box.innerHTML = '<p class="td-empty">정산·매출 탭에서 로그인하면 오늘 할 일이 보여요.</p>'; return; }
    if (S.authed === null) { box.innerHTML = '<p class="td-empty">불러오는 중…</p>'; return; }
    const t = todayStr();
    const all = entries(t);
    const left = all.filter((e) => !e.done);
    const od = overdue().length;
    const stat = document.getElementById('stat-todo-count');
    if (stat) stat.textContent = left.length;
    const sub = document.getElementById('stat-todo-sub');
    if (sub) sub.textContent = `밀린 할 일 ${od} · 오늘 남은 ${left.length}`;
    const groups = S.cats.map((c) => {
      const list = all.filter((e) => e.cat === c.id).sort((a, b) => (a.done - b.done) || (b.important - a.important) || (a.sort - b.sort));
      return list.length ? `<section class="td-cat" style="--c:${color(c.color)}"><div class="td-cat-head"><i class="td-dot" aria-hidden="true"></i><span class="td-cat-name">${esc(c.name)}</span><span class="td-cat-count">${list.filter((e) => e.done).length}/${list.length}</span></div><ul class="td-rows">${list.map(row).join('')}</ul></section>` : '';
    }).join('');
    box.innerHTML = `<div class="td-home-progress"><span>${all.length - left.length} / ${all.length} 완료</span><div class="td-bar"><i style="width:${all.length ? Math.round(((all.length - left.length) / all.length) * 100) : 0}%"></i></div></div>
      ${suggestBox()}
      ${od ? `<p class="td-home-od">밀린 할 일 ${od}개는 TO DO LIST에서 옮길 수 있어요.</p>` : ''}
      ${groups || '<p class="td-empty">오늘 할 일이 없어요.</p>'}
      ${S.cats.length ? `<form class="td-add-form td-home-add" data-form="home-add"><input name="text" maxlength="200" placeholder="오늘 할 일 추가 (${esc(S.cats[0].name)}) 후 Enter" autocomplete="off" aria-label="오늘 할 일 추가"></form>` : ''}
      <button type="button" class="td-link td-home-more" data-act="go-todo">TO DO LIST에서 전체 보기 →</button>`;
  }

  function render() {
    renderHome();
    const root = document.getElementById('todo-app');
    if (!root) return;
    if (S.authed === false) {
      root.innerHTML = `<div class="td-login"><strong>로그인이 필요해요</strong><p>TO DO LIST는 로그인한 소유자만 볼 수 있어요. 정산·매출 탭에서 로그인하면 바로 열립니다.</p>
        <button type="button" class="td-btn" data-act="go-login">로그인하러 가기</button></div>`;
      return;
    }
    if (S.authed === null) { root.innerHTML = '<p class="td-empty">불러오는 중…</p>'; return; }
    const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-form="add"]');
    const [y, m] = S.month.split('-').map(Number);
    const unit = S.mode === 'week' ? '주' : '달';
    root.innerHTML = `<header class="td-top">
        <h1 class="td-title">${y}년 <b>${m}월</b></h1>
        <div class="td-controls">
          <div class="td-seg" role="group" aria-label="달력 보기">
            <button type="button" data-act="mode" data-mode="week" aria-pressed="${S.mode === 'week'}">주</button>
            <button type="button" data-act="mode" data-mode="month" aria-pressed="${S.mode === 'month'}">월</button>
          </div>
          <button type="button" class="td-btn" data-act="today"${S.sel === todayStr() ? ' disabled' : ''}>오늘</button>
          <button type="button" class="td-round" data-act="move" data-n="-1" aria-label="이전 ${unit}">${ICON.left}</button>
          <button type="button" class="td-round" data-act="move" data-n="1" aria-label="다음 ${unit}">${ICON.right}</button>
          <button type="button" class="td-round is-light" data-act="cats" aria-label="카테고리 관리" title="카테고리 관리">${ICON.tag}</button>
        </div>
      </header>
      <div class="td-grid is-${S.mode}"><div class="td-side">${calendar()}${progress()}</div><div class="td-lists">${lists()}</div></div>`;
    const badge = document.getElementById('side-todo-badge');
    if (badge) { const n = entries(todayStr()).filter((e) => !e.done).length; badge.textContent = n; badge.style.display = n ? 'inline-flex' : 'none'; }
    if (S.adding) { const inp = root.querySelector(`[data-form="add"][data-cat="${S.adding}"] input`); if (inp && (focus || S.focusAdd)) { inp.focus(); S.focusAdd = false; } }
  }

  // ---------- 아래에서 올라오는 메뉴 ----------
  function sheet(html) {
    let el = document.getElementById('td-sheet');
    if (!el) {
      el = document.createElement('div');
      el.id = 'td-sheet';
      el.className = 'td-sheet-wrap';
      el.innerHTML = '<div class="td-sheet-bg" data-act="close"></div><div class="td-sheet" role="dialog" aria-modal="true"></div>';
      document.body.appendChild(el);
      el.addEventListener('click', onClick);
      el.addEventListener('submit', onSubmit);
      el.addEventListener('change', onChange);
    }
    if (html == null) { el.classList.remove('is-open'); S.sheetKey = null; return; }
    el.querySelector('.td-sheet').innerHTML = '<div class="td-sheet-bar" aria-hidden="true"></div>' + html;
    el.classList.add('is-open');
    const f = el.querySelector('input[autofocus],button:not([data-act="close"])');
    if (f) f.focus();
  }
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && document.querySelector('.td-sheet-wrap.is-open')) sheet(null); });

  function itemSheet(e) {
    S.sheetKey = e.key;
    const tm = e.item && e.item.remind_at ? kstTime(e.item.remind_at) : '';
    sheet(`<h3 class="td-sheet-title">${esc(e.text)}</h3>
      ${e.routine ? `<p class="td-sheet-sub">${ICON.repeat} ${esc(describe(e.routine))}</p>` : ''}
      <div class="td-actions">
        ${e.done ? '<button type="button" data-act="again">내일 또 하기</button>' : '<button type="button" data-act="tomorrow">내일 하기</button>'}
        <label class="td-action-date" data-act="pick">다른 날 하기<input type="date" data-change="move" value="${e.date}" aria-label="옮길 날짜"></label>
        <button type="button" data-act="routine-form">${e.routine ? '루틴 수정' : '루틴 등록하기'}</button>
        <button type="button" data-act="important">${e.important ? '중요 해제' : '중요 표시'}</button>
        ${tm ? '<button type="button" data-act="remind-off">알림 끄기</button>' : ''}
      </div>
      <form class="td-edit" data-form="remind"><input type="time" name="t" value="${tm}" required aria-label="알림 시각"><button type="submit" class="td-btn">${tm ? '알림 바꾸기' : '시간 알림'}</button></form>
      <form class="td-edit" data-form="edit"><input name="text" maxlength="200" value="${esc(e.text)}" aria-label="할 일 내용"><button type="submit" class="td-btn">수정하기</button></form>
      <div class="td-sheet-foot">
        ${e.routine ? `<button type="button" class="td-danger" data-act="del-one">이 날만 삭제</button><button type="button" class="td-danger" data-act="del-routine">루틴 전체 삭제</button>` : `<button type="button" class="td-danger" data-act="del-one">삭제하기</button>`}
      </div>`);
  }

  function routineSheet(e) {
    const r = e.routine || { freq: 'weekly', weekdays: [isoDow(e.date)], start_date: e.date, end_date: null, interval_days: 2, remind_time: null };
    S.sheetKey = e.key;
    const radio = Object.entries(FREQ).map(([k, v]) => `<label class="td-radio"><input type="radio" name="freq" value="${k}"${r.freq === k ? ' checked' : ''}><span>${v}</span></label>`).join('');
    sheet(`<h3 class="td-sheet-title">${e.routine ? '루틴 수정' : '루틴 등록'}</h3>
      <form class="td-routine" data-form="routine">
        <input name="text" maxlength="200" value="${esc(r.text || e.text)}" aria-label="루틴 내용">
        <div class="td-freq">${radio}</div>
        <div class="td-only" data-only="interval"><input type="number" name="interval_days" min="2" max="365" value="${r.interval_days || 2}" aria-label="며칠마다"> 일마다</div>
        <div class="td-only td-dows" data-only="weekly biweekly">${DOW.map((w, i) => `<label><input type="checkbox" name="wd" value="${i + 1}"${(r.weekdays || []).includes(i + 1) ? ' checked' : ''}><span>${w}</span></label>`).join('')}</div>
        <div class="td-fields">
          <label>시작일<input type="date" name="start_date" value="${r.start_date}" required></label>
          <label>종료일<input type="date" name="end_date" value="${r.end_date || ''}"></label>
          <label>알림<input type="time" name="remind_time" value="${r.remind_time ? r.remind_time.slice(0, 5) : ''}"></label>
        </div>
        <button type="submit" class="td-btn td-btn-primary">${e.routine ? '저장' : '루틴 등록'}</button>
      </form>`);
    syncFreq();
  }
  function syncFreq() {
    const f = document.querySelector('[data-form="routine"]');
    if (!f) return;
    const v = f.querySelector('input[name="freq"]:checked').value;
    f.querySelectorAll('[data-only]').forEach((el) => { el.hidden = !el.dataset.only.split(' ').includes(v); });
  }

  function catSheet() {
    S.sheetKey = null;
    sheet(`<h3 class="td-sheet-title">카테고리</h3>
      <ul class="td-cat-edit">${S.cats.map((c, i) => `<li data-cat="${c.id}">
        <input value="${esc(c.name)}" maxlength="40" data-change="cat-name" aria-label="카테고리 이름">
        <div class="td-swatches" role="radiogroup" aria-label="색">${Object.entries(PALETTE).map(([k, v]) => `<button type="button" role="radio" aria-checked="${c.color === k}" aria-label="${k}" class="td-swatch${c.color === k ? ' is-on' : ''}" style="--c:${v}" data-act="cat-color" data-color="${k}"></button>`).join('')}
          <label class="td-hex${PALETTE[c.color] ? '' : ' is-on'}" style="--c:${color(c.color)}" title="색 코드 직접 입력"><input type="color" value="${color(c.color)}" data-change="cat-hex" aria-label="색 고르기"><input type="text" value="${color(c.color).toUpperCase()}" maxlength="7" spellcheck="false" data-change="cat-hex" aria-label="색 코드(#RRGGBB)"></label></div>
        <div class="td-cat-tools">
          <button type="button" class="td-icon-btn" data-act="cat-move" data-n="-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>↑</button>
          <button type="button" class="td-icon-btn" data-act="cat-move" data-n="1" aria-label="아래로"${i === S.cats.length - 1 ? ' disabled' : ''}>↓</button>
          <button type="button" class="td-danger" data-act="cat-del">삭제</button>
        </div></li>`).join('')}</ul>
      <form class="td-edit" data-form="cat-add"><input name="name" maxlength="40" placeholder="새 카테고리 이름" aria-label="새 카테고리 이름"><button type="submit" class="td-btn">추가</button></form>`);
  }

  // ---------- 동작 ----------
  function toggle(e) {
    const done = !e.done;
    return apply(e, { done, done_at: done ? new Date().toISOString() : null });
  }
  function moveTo(e, d) {
    if (!d || d === e.date) return;
    const extra = { date: d };
    const at = e.item && e.item.remind_at;
    if (at) { extra.remind_at = `${d}T${kstTime(at)}:00+09:00`; extra.reminded = false; }
    showToast(`${label(d)}로 옮겼어요.`);
    return apply(e, extra);
  }
  // 끝낸 기록은 그대로 두고, 다음 날에 체크 안 된 새 할 일로 하나 더 만든다(알림·루틴은 안 옮김)
  function again(e) {
    const item = newItem(e.cat, addDays(e.date, 1), e.text, e.important);
    S.items.push(item);
    showToast(`${label(item.date)}에 다시 넣었어요.`);
    return save(() => ins('todo_item', item));
  }
  async function removeOne(e) {
    if (e.routine) {
      S.skips.add(e.routine.id + e.date);
      if (e.item) S.items = S.items.filter((i) => i !== e.item);
      return save(async () => {
        await rest('todo_routine_skip', { method: 'POST', body: { routine_id: e.routine.id, date: e.date }, prefer: 'resolution=ignore-duplicates,return=minimal' });
        if (e.item) await del('todo_item', e.item.id);
      });
    }
    S.items = S.items.filter((i) => i !== e.item);
    return save(() => del('todo_item', e.item.id));
  }
  async function saveRoutine(e, f) {
    const fd = new FormData(f);
    const freq = fd.get('freq');
    let weekdays = fd.getAll('wd').map(Number);
    const start = fd.get('start_date');
    if ((freq === 'weekly' || freq === 'biweekly') && !weekdays.length) weekdays = [isoDow(start)];
    const row = {
      text: String(fd.get('text')).trim() || e.text, freq, weekdays, start_date: start,
      end_date: fd.get('end_date') || null, remind_time: fd.get('remind_time') || null,
      interval_days: freq === 'interval' ? Math.max(2, Number(fd.get('interval_days')) || 2) : null,
    };
    if (row.end_date && row.end_date < start) return showToast('종료일이 시작일보다 빨라요.');
    sheet(null);
    if (e.routine) {
      Object.assign(e.routine, row);
      return save(() => upd('todo_routine', e.routine.id, row));
    }
    const r = Object.assign({ id: uuid(), category_id: e.cat, important: e.important, sort: e.sort }, row);
    S.routines.push(r);
    const it = e.item;
    // 원래 할 일: 끝냈으면 루틴의 그날 기록으로 남기고, 아니면 루틴 칸이 대신하니 지운다
    const keep = it && it.done && occurs(r, it.date);
    if (it && keep) Object.assign(it, { routine_id: r.id, routine_date: it.date });
    if (it && !keep) S.items = S.items.filter((i) => i !== it);
    showToast('루틴을 등록했어요.');
    return save(async () => {
      await ins('todo_routine', r);
      if (it) await (keep ? upd('todo_item', it.id, { routine_id: r.id, routine_date: it.date }) : del('todo_item', it.id));
    });
  }
  async function deleteCategory(c) {
    const used = S.items.some((i) => i.category_id === c.id) || S.routines.some((r) => r.category_id === c.id);
    const others = S.cats.filter((x) => x.id !== c.id);
    let target = null;
    if (used) {
      if (others.length && confirm(`'${c.name}'의 할 일·루틴을 다른 카테고리로 옮길까요?\n확인: '${others[0].name}'(으)로 옮기고 삭제\n취소: 다음 단계에서 함께 삭제할지 묻기`)) target = others[0];
      else if (!confirm(`'${c.name}'와 안의 할 일·루틴을 모두 삭제할까요? 되돌릴 수 없어요.`)) return;
    } else if (!confirm(`'${c.name}' 카테고리를 삭제할까요?`)) return;
    S.cats = others;
    if (target) { S.items.forEach((i) => { if (i.category_id === c.id) i.category_id = target.id; }); S.routines.forEach((r) => { if (r.category_id === c.id) r.category_id = target.id; }); }
    catSheet();
    return save(async () => {
      if (target) {
        await rest(`todo_item?category_id=eq.${c.id}`, { method: 'PATCH', body: { category_id: target.id }, prefer: 'return=minimal' });
        await rest(`todo_routine?category_id=eq.${c.id}`, { method: 'PATCH', body: { category_id: target.id }, prefer: 'return=minimal' });
      }
      await del('todo_category', c.id);
    });
  }

  function onClick(ev) {
    const b = ev.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const keyEl = b.closest('[data-key]');
    const key = keyEl ? keyEl.dataset.key : null;
    const e = key ? findEntry(key) : (S.sheetKey ? findEntry(S.sheetKey) : null);
    const catEl = b.closest('li[data-cat]');
    const cat = catEl ? S.cats.find((c) => c.id === catEl.dataset.cat) : null;
    switch (act) {
      case 'toggle': return e && toggle(e);
      case 'go-todo': return window.switchNavView && window.switchNavView('todo-view');
      case 'open': return e && itemSheet(e);
      case 'close': return sheet(null);
      case 'sug-yes': case 'sug-no': return decide(b.closest('[data-sug]').dataset.sug, act === 'sug-yes');
      case 'day': S.sel = b.dataset.d; if (S.sel.slice(0, 7) !== S.month) { S.month = S.sel.slice(0, 7); return load(true); } return render();
      case 'move': {
        const n = Number(b.dataset.n);
        if (S.mode === 'week') S.sel = addDays(S.sel, 7 * n);
        else { const [y, m] = S.month.split('-').map(Number); const first = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10); S.sel = first.slice(0, 7) === todayStr().slice(0, 7) ? todayStr() : first; }
        if (S.sel.slice(0, 7) !== S.month) { S.month = S.sel.slice(0, 7); return load(true); }
        return render();
      }
      case 'mode': S.mode = b.dataset.mode; try { localStorage.setItem('jeegong_todo_mode', S.mode); } catch (x) {} return render();
      case 'today': S.sel = todayStr(); if (S.month !== S.sel.slice(0, 7)) { S.month = S.sel.slice(0, 7); return load(true); } return render();
      case 'add': S.adding = S.adding === b.dataset.cat ? null : b.dataset.cat; S.focusAdd = true; return render();
      case 'overdue': S.overdueOpen = !S.overdueOpen; return render();
      case 'od-today': return e && moveTo(e, todayStr());
      case 'od-all': { const list = overdue(); const t = todayStr(); list.forEach((x) => { x.item.date = t; }); showToast(`${list.length}개를 오늘로 옮겼어요.`); return save(() => rest(`todo_item?id=in.(${list.map((x) => x.item.id).join(',')})`, { method: 'PATCH', body: { date: t }, prefer: 'return=minimal' })); }
      case 'cats': return catSheet();
      case 'go-login': return window.switchNavView && window.switchNavView('sales-view');
      case 'tomorrow': sheet(null); return e && moveTo(e, addDays(e.date, 1));
      case 'again': sheet(null); return e && again(e);
      // PC 크롬은 투명 날짜칸을 눌러도 달력이 안 열려서 직접 연다
      case 'pick': { const i = b.querySelector('input'); try { i.showPicker(); } catch (x) { i.focus(); } return; }
      case 'routine-form': return e && routineSheet(e);
      case 'important': sheet(null); return e && apply(e, { important: !e.important });
      case 'remind-off': sheet(null); return e && apply(e, { remind_at: null, reminded: false });
      case 'del-one': sheet(null); return e && removeOne(e);
      case 'del-routine':
        if (!e || !confirm(`'${e.routine.text}' 루틴을 모두 삭제할까요? 이미 끝낸 기록은 남아요.`)) return;
        sheet(null);
        S.routines = S.routines.filter((r) => r !== e.routine);
        S.items.forEach((i) => { if (i.routine_id === e.routine.id) i.routine_id = null; });
        return save(() => del('todo_routine', e.routine.id));
      case 'cat-color': if (!cat) return; cat.color = b.dataset.color; catSheet(); return save(() => upd('todo_category', cat.id, { color: cat.color }));
      case 'cat-move': {
        if (!cat) return;
        const i = S.cats.indexOf(cat), j = i + Number(b.dataset.n);
        if (j < 0 || j >= S.cats.length) return;
        [S.cats[i], S.cats[j]] = [S.cats[j], S.cats[i]];
        S.cats.forEach((c, k) => { c.sort = k + 1; });
        catSheet();
        return save(() => Promise.all([S.cats[i], S.cats[j]].map((c) => upd('todo_category', c.id, { sort: c.sort }))));
      }
      case 'cat-del': return cat && deleteCategory(cat);
    }
  }
  function onChange(ev) {
    const el = ev.target;
    if (el.name === 'freq') return syncFreq();
    const kind = el.dataset.change;
    if (!kind) return;
    const e = S.sheetKey ? findEntry(S.sheetKey) : null;
    if (kind === 'move' && e) { sheet(null); return moveTo(e, el.value); }
    if (kind === 'cat-hex') {
      const cat = S.cats.find((c) => c.id === el.closest('li[data-cat]').dataset.cat);
      let v = el.value.trim();
      if (!v.startsWith('#')) v = '#' + v;
      if (!cat || !HEX.test(v)) { showToast('색 코드는 #1F9D55처럼 # 뒤에 6자리로 적어 주세요.'); return catSheet(); }
      cat.color = v.toLowerCase();
      catSheet();
      return save(() => upd('todo_category', cat.id, { color: cat.color }));
    }
    if (kind === 'cat-name') {
      const cat = S.cats.find((c) => c.id === el.closest('li[data-cat]').dataset.cat);
      const name = el.value.trim();
      if (!cat || !name || name === cat.name) return;
      cat.name = name;
      return save(() => upd('todo_category', cat.id, { name }));
    }
  }
  function onSubmit(ev) {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    const kind = f.dataset.form;
    if (kind === 'home-add') {
      const text = f.elements.text.value.trim();
      if (!text || !S.cats.length) return;
      const t = todayStr(), cat = S.cats[0].id;
      const item = newItem(cat, t, text);
      S.items.push(item);
      return save(() => ins('todo_item', item)).then(() => { const inp = document.querySelector('[data-form="home-add"] input'); if (inp) inp.focus(); });
    }
    if (kind === 'add') {
      const text = f.elements.text.value.trim();
      if (!text) { S.adding = null; return render(); }
      const item = newItem(f.dataset.cat, S.sel, text);
      S.items.push(item);
      S.focusAdd = true;
      return save(() => ins('todo_item', item));
    }
    const e = S.sheetKey ? findEntry(S.sheetKey) : null;
    if (kind === 'remind' && e) {
      const v = f.elements.t.value;
      if (!v) return;
      sheet(null);
      showToast(`${v}에 휴대폰으로 알려 드릴게요.`);
      return apply(e, { remind_at: `${e.date}T${v}:00+09:00`, reminded: false });
    }
    if (kind === 'edit' && e) {
      const text = f.elements.text.value.trim();
      sheet(null);
      if (text && text !== e.text) return apply(e, { text });
    }
    if (kind === 'routine' && e) return saveRoutine(e, f);
    if (kind === 'cat-add') {
      const name = f.elements.name.value.trim();
      if (!name) return;
      const used = new Set(S.cats.map((c) => c.color));
      const c = { id: uuid(), name, color: Object.keys(PALETTE).find((k) => !used.has(k)) || 'gray', sort: S.cats.length + 1 };
      S.cats.push(c);
      catSheet();
      return save(() => ins('todo_category', c));
    }
  }

  // ---------- 끌어서 순서 바꾸기(같은 카테고리 안) ----------
  function onPointerDown(ev) {
    const grip = ev.target.closest('[data-grip]');
    if (!grip) return;
    const li = grip.closest('.td-row');
    const ul = li.parentElement;
    ev.preventDefault();
    li.classList.add('is-drag');
    grip.setPointerCapture(ev.pointerId);
    const move = (mv) => {
      const sib = [...ul.children].filter((x) => x !== li);
      const after = sib.find((x) => { const r = x.getBoundingClientRect(); return mv.clientY < r.top + r.height / 2; });
      if (after) { if (li.nextElementSibling !== after) ul.insertBefore(li, after); } else if (ul.lastElementChild !== li) ul.appendChild(li);
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      li.classList.remove('is-drag');
      const e = findEntry(li.dataset.key);
      const sortOf = (el) => (el ? (findEntry(el.dataset.key) || {}).sort : null);
      const prev = sortOf(li.previousElementSibling), next = sortOf(li.nextElementSibling);
      const s = prev == null && next == null ? e.sort : prev == null ? next - 1 : next == null ? prev + 1 : (prev + next) / 2;
      if (e && s !== e.sort) apply(e, { sort: s }); else render();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  // ---------- 시작 ----------
  document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('todo-app');
    if (!root) return;
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('focusout', (ev) => {
      const f = ev.target.closest('[data-form="add"]');
      if (f && !f.elements.text.value.trim() && !f.contains(ev.relatedTarget)) setTimeout(() => { if (S.adding === f.dataset.cat && !document.activeElement.closest('[data-form="add"]')) { S.adding = null; render(); } }, 150);
    });
    const home = document.getElementById('todo-home');
    if (home) { home.addEventListener('click', onClick); home.addEventListener('submit', onSubmit); }
    if (shown()) load(true);
  });
  const shown = () => ['todo-view', 'today-view'].some((id) => { const v = document.getElementById(id); return v && v.classList.contains('active'); });
  // 알림·홈 화면 아이콘(#todo)으로 열면 TO DO LIST부터: app.js 가 시작할 때 복원하는 '보던 화면'을 미리 맞춘다
  if (location.hash === '#todo') { try { localStorage.setItem('jeegong_current_view', 'todo-view'); } catch (e) {} }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shown()) load(false);
  });
  window.todoOnView = (viewId) => { if (viewId === 'todo-view' || viewId === 'today-view') load(false); };
})();
