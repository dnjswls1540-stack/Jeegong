// =========================================================
// 지공의 페이노트 > SNS 운영 (2026-12-23)
//   벤치마킹 · 업로드 달력 · 릴스 성과 · 트렌드·아이디어 · 콘텐츠 기획 · 영상 편집 · 첫 멘트 후킹
//   데이터는 Supabase sns_* 표(RLS, 원진님 로그인만). 로그인은 업무관리(ops.js) 세션을 그대로 쓴다.
//   이 화면은 게시·예약·발송을 하지 않는다. 초안과 기록만 다룬다.
// =========================================================
(function () {
  const SUB_KEY = 'jeegong_sns_sub';
  const GROUP_KEY = 'jeegong_paynote_group';
  const STAGES = ['아이디어', '대본', '촬영', '편집', '예약', '발행', '보류'];
  const SUGGEST = '제안·미확정';
  const DOW = ['월', '화', '수', '목', '금', '토', '일'];
  const FONTS = [ // 이름, CSS font-family, 굵기
    ['Paperlogy 9Black', 'Paperlogy', 900], ['Paperlogy 7Bold', 'Paperlogy', 700],
    ['Pretendard ExtraBold', 'Pretendard', 800], ['Black Han Sans', 'Black Han Sans', 400],
    ['Do Hyeon', 'Do Hyeon', 400], ['Noto Sans KR Black', 'Noto Sans KR', 900], ['Gothic A1 Black', 'Gothic A1', 900],
  ];
  // 편집 기본값 (원진님 지시 2026-12-23): 쉼·숨소리 빼기, 세로 4K, 굵은 한글, 제목 크게+기울임, 자막 흰 글자+검은 테두리 한 줄 턱 아래
  const DEFAULT_STYLE = {
    cutPauses: true, cutBreaths: true,
    title: { font: 0, size: 110, color: '#ffffff', outline: '#000000', outlineW: 8, box: false, boxColor: '#000000', spacing: 0, y: 12, italic: true },
    sub: { font: 0, size: 64, color: '#ffffff', outline: '#000000', outlineW: 6, box: false, boxColor: '#000000', spacing: 0, y: 66, italic: false },
  };

  const esc = (s) => escapeHtml(s == null ? '' : String(s));
  const kst = (ts) => new Date(new Date(ts).getTime() + 9 * 3600e3);          // UTC 메서드로 읽으면 한국 시각
  const kstDate = (ts) => kst(ts).toISOString().slice(0, 10);
  const todayStr = () => kstDate(Date.now());
  const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('ko-KR'));
  const first = (s) => String(s || '').split('\n')[0];
  const median = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const baitRe = /댓글에\s*["'“”‘’]?\S+["'“”‘’]?\s*(남기|달아|써)/;
  const isBait = (p) => p.comment_bait === true || baitRe.test(p.caption || '');
  const toast = (m) => (window.showToast ? window.showToast(m) : alert(m));
  const copy = (t) => (navigator.clipboard ? navigator.clipboard.writeText(t).then(() => toast('복사했어요.'), () => prompt('복사해 주세요', t)) : prompt('복사해 주세요', t));

  async function rest(path, { method = 'GET', body, prefer } = {}) {
    const token = window.opsAuthToken ? await window.opsAuthToken() : null;
    if (!token) throw new Error('login');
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

  const S = {
    group: 'meta', sub: 'bench', loading: false, error: null, loaded: false,
    accounts: [], posts: [], metrics: [], cards: [], style: null, jobs: [],
    month: todayStr().slice(0, 7), hooks: null, edit: { mode: 'talking', title: '', script: '', clips: [], voice: null, voiceMode: 'replace', fontPick: null },
  };
  try { S.group = localStorage.getItem(GROUP_KEY) || 'meta'; S.sub = localStorage.getItem(SUB_KEY) || 'bench'; } catch (e) {}

  async function load() {
    S.loading = true; S.error = null; render();
    try {
      const [accounts, posts, metrics, cards, settings, jobs] = await Promise.all([
        rest('sns_account?select=*&order=status.desc,created_at.desc'),
        rest('sns_post?select=*&order=posted_at.desc&limit=2000'),
        rest('sns_metric?select=*&order=collected_at.desc'),
        rest('sns_card?select=*&order=sort.asc,created_at.desc'),
        rest('sns_setting?select=*'),
        rest('sns_edit_job?select=id,title,mode,status,created_at,error&order=created_at.desc&limit=10'),
      ]);
      Object.assign(S, { accounts, posts, metrics, cards, jobs, loaded: true });
      const st = settings.find((x) => x.key === 'edit_style');
      S.style = JSON.parse(JSON.stringify(st ? Object.assign({}, DEFAULT_STYLE, st.value) : DEFAULT_STYLE));
    } catch (e) {
      S.error = e.message === 'login' ? 'login' : (/permission|row-level|42501/.test(e.message) ? 'not_owner' : e.message);
    }
    S.loading = false; render();
  }

  // ---------- 1. 벤치마킹 ----------
  const MUSE_REFS = ['ai.sangkyun', 'nal._.aram', 'grit_park_', 'moodmode.ai', 'hagojabi_life', 'do_it_just___', 'onji.lab', 'reelbuilder_', 'daily_myeme', 'ai_anharu', 'ttok_sajang', 'bixx_ai', 'platformtree_', 'prompt_what', 'diripda', 'jaesung_moon8'];
  function topOf(handle) {
    const since = Date.now() - 30 * 864e5;
    return S.posts.filter((p) => p.owner === handle && p.posted_at && Date.parse(p.posted_at) >= since)
      .sort((a, b) => ((b.likes || 0) + (b.comments || 0)) - ((a.likes || 0) + (a.comments || 0))).slice(0, 3);
  }
  function benchView() {
    const sel = S.accounts.filter((a) => a.status === '지정'), cand = S.accounts.filter((a) => a.status === '후보');
    const refs = S.cards.filter((c) => c.kind === 'reference');
    const acc = (a) => {
      const tops = topOf(a.handle);
      const items = tops.length ? tops.map((p, i) => {
        const an = p.analysis || {};
        return `<li class="sns-top">
          <div class="sns-top-head"><b>${i + 1}위</b> <span>${esc(kstDate(p.posted_at))} · ${esc(p.kind || '게시물')}</span>
            <span class="sns-num">좋아요 ${fmt(p.likes)} · 댓글 ${fmt(p.comments)} · 조회수 확인 불가</span>
            ${isBait(p) ? '<span class="sns-flag">댓글 유도형 — 댓글 수가 부풀려졌을 수 있음</span>' : ''}
            ${p.permalink ? `<a href="${esc(p.permalink)}" target="_blank" rel="noopener">원본</a>` : ''}</div>
          <p class="sns-cap">${esc(first(p.caption))}</p>
          ${an.why ? `<dl class="sns-an"><dt>왜 잘됐나</dt><dd>${esc(an.why)}</dd><dt>빌려올 구조</dt><dd>${esc(an.structure)}</dd><dt>내 버전 제목</dt><dd>${esc(an.my_title)}</dd><dt>첫 문장 초안</dt><dd>${esc(an.my_hook)}</dd></dl>` : '<p class="ops-muted">분석 전 — 클로드에게 "벤치마킹 분석해 줘"라고 하면 채워요.</p>'}
        </li>`;
      }).join('') : '<li class="ops-muted">최근 30일 게시물 기록이 없어요. 아래에서 원본 링크와 좋아요·댓글을 넣거나, 클로드에게 수집을 맡겨 주세요.</li>';
      return `<div class="sns-acc">
        <div class="sns-acc-head"><a href="https://www.instagram.com/${esc(a.handle)}/" target="_blank" rel="noopener"><b>@${esc(a.handle)}</b></a>
          <span class="sns-chip">${esc(a.status)}</span>${a.field ? `<span class="ops-muted">${esc(a.field)}</span>` : ''}${a.source ? `<span class="ops-muted">· ${esc(a.source)}</span>` : ''}
          <span class="sns-grow"></span>
          <button type="button" class="ops-btn" data-sns="acc-toggle" data-id="${a.id}">${a.status === '지정' ? '후보로' : '지정'}</button>
          <button type="button" class="ops-btn" data-sns="acc-del" data-id="${a.id}" data-h="${esc(a.handle)}">삭제</button></div>
        ${a.note ? `<p class="ops-muted">${esc(a.note)}</p>` : ''}
        <ol class="sns-tops">${items}</ol>
        <details class="sns-more"><summary>게시물 직접 넣기</summary>
          <form class="sns-inline" data-sns-form="post" data-h="${esc(a.handle)}">
            <input name="permalink" placeholder="원본 링크 https://www.instagram.com/…" required>
            <input name="date" type="date" required aria-label="올린 날">
            <select name="kind"><option>릴스</option><option>캐러셀</option><option>사진</option></select>
            <input name="likes" type="number" min="0" placeholder="좋아요" required>
            <input name="comments" type="number" min="0" placeholder="댓글" required>
            <input name="caption" placeholder="캡션 첫 줄">
            <button class="ops-btn ops-btn--primary">넣기</button></form></details>
      </div>`;
    };
    return `<div class="panel-card ops-card">
        <div class="panel-header"><div class="panel-title"><span>🔭</span><span>벤치마킹 계정 추가</span></div></div>
        <form class="sns-inline" data-sns-form="acc">
          <input name="handle" placeholder="@아이디" required aria-label="인스타 아이디">
          <input name="field" placeholder="분야 (예: 공구 중개·AI 부업)">
          <select name="status"><option>지정</option><option>후보</option></select>
          <input name="note" placeholder="메모">
          <button class="ops-btn ops-btn--primary">추가</button>
        </form>
        <p class="ops-muted">같은 분야 계정 찾기는 클로드가 검색해서 <b>후보</b>로 넣어요(인스타가 띄우는 '비슷한 계정' 목록은 근거로 쓰지 않음). 다른 계정은 조회수를 볼 수 없어 <b>좋아요+댓글</b>로 순위를 매겨요.</p>
        ${S.accounts.length ? '' : `<button type="button" class="ops-btn" data-sns="muse-refs">뮤즈에서 쓰던 레퍼런스 ${MUSE_REFS.length}개 후보로 불러오기</button>`}
      </div>
      ${refs.length ? `<div class="panel-card ops-card">
        <div class="panel-header"><div class="panel-title"><span>🎬</span><span>레퍼런스 영상 ${refs.length}</span></div></div>
        <p class="ops-muted">원진님 컴퓨터 <b>릴스 폴더/레퍼런스</b>에 있는 영상이에요. 구조만 참고하고 문구·장면은 베끼지 않아요.</p>
        <ul class="sns-tops">${refs.map((c) => { const b = c.body || {}; return `<li class="sns-top"><div class="sns-top-head"><b>${esc(c.title)}</b><span class="sns-num">${b.seconds ? esc(b.seconds) + '초' : ''}</span>${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">원본</a>` : ''}</div><p class="ops-muted">${esc(b.note || '분석 전')}</p></li>`; }).join('')}</ul>
      </div>` : ''}
      ${sel.length ? `<h4 class="sns-h">지정 ${sel.length}</h4>${sel.map(acc).join('')}` : ''}
      ${cand.length ? `<h4 class="sns-h">후보 ${cand.length}</h4>${cand.map(acc).join('')}` : ''}
      ${S.accounts.length ? '' : '<p class="ops-empty">아직 추적하는 계정이 없어요. 위에서 아이디를 넣어 시작하세요.</p>'}`;
  }

  // ---------- 2. 업로드 달력 ----------
  const mine = () => S.posts.filter((p) => p.owner === 'me');
  function calView() {
    const [y, m] = S.month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;      // 월요일 시작
    const byDay = {};
    for (const p of mine()) if (p.posted_at && kstDate(p.posted_at).startsWith(S.month)) (byDay[kstDate(p.posted_at)] = byDay[kstDate(p.posted_at)] || []).push(p);
    const today = todayStr();
    let count = 0, empty = 0, cells = '';
    for (let i = 0; i < lead; i++) cells += '<div class="sns-day sns-day--pad"></div>';
    for (let d = 1; d <= days; d++) {
      const ds = `${S.month}-${String(d).padStart(2, '0')}`, ps = (byDay[ds] || []).sort((a, b) => a.posted_at.localeCompare(b.posted_at));
      count += ps.length; if (!ps.length && ds <= today) empty++;
      cells += `<div class="sns-day${ps.length ? '' : ' sns-day--empty'}${ds === today ? ' sns-day--today' : ''}"><span class="sns-dnum">${d}</span>
        ${ps.map((p) => `<a class="sns-post${p.is_ad ? ' sns-post--ad' : ''}" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener" title="${esc(first(p.caption))}">
          ${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sns-thumb-x',textContent:'${esc(p.kind || '')}'}))">` : `<span class="sns-thumb-x">${esc(p.kind || '')}</span>`}
          <span class="sns-pm">조회 ${fmt(p.views)} · 저장 ${fmt(p.saves)} · 공유 ${fmt(p.shares)} · 댓글 ${fmt(p.comments)}</span></a>`).join('')}</div>`;
    }
    const mv = (k) => `<button type="button" class="ops-btn" data-sns="month" data-k="${k}">${k < 0 ? '◀ 이전 달' : '다음 달 ▶'}</button>`;
    return `<div class="ops-toolbar"><div class="sns-row">${mv(-1)}<b class="sns-month">${y}년 ${m}월</b>${mv(1)}</div>
        <div class="ops-muted">게시물 <b>${count}</b>개 · 비어 있는 날 <b>${empty}</b>일${S.month === today.slice(0, 7) ? '(오늘까지)' : ''}</div></div>
      <div class="sns-cal">${DOW.map((w) => `<div class="sns-dow">${w}</div>`).join('')}${cells}</div>
      <p class="ops-muted">썸네일을 누르면 인스타 원본이 열려요. 숫자가 '–'이면 아직 안 읽은 값이에요. 릴스는 메타가 썸네일 대신 영상 주소를 줘서 글자로 표시해요.</p>
      ${remakeView()}`;
  }
  function remakeView() {
    const since = Date.now() - 92 * 864e5;
    const pool = mine().filter((p) => !p.is_ad && p.posted_at && Date.parse(p.posted_at) >= since);
    const score = (p) => (p.views != null ? p.views : -1);
    const top = pool.filter((p) => p.views != null).sort((a, b) => score(b) - score(a)).slice(0, 3);
    const med = median(pool.map((p) => p.views));
    const cards = S.cards.filter((c) => c.kind === 'remake');
    if (!top.length) return '<div class="panel-card ops-card"><p class="ops-empty">최근 3개월 조회수 기록이 없어 다시 올릴 후보를 못 골라요.</p></div>';
    return `<div class="panel-card ops-card">
      <div class="panel-header"><div class="panel-title"><span>♻️</span><span>최근 3개월 상위 3개 — 리믹스 재업 제안</span></div></div>
      <p class="ops-muted">광고 게시물은 빼고 조회수로 골랐어요(3개월 중간값 ${fmt(med)}). 제안만 보여 주고 자동으로 다시 올리거나 예약하지 않아요.</p>
      ${top.map((p, i) => {
        const c = cards.find((x) => x.body && x.body.post_id === p.id), b = (c && c.body) || {};
        return `<div class="sns-remake"><div class="sns-top-head"><b>${i + 1}</b> <span>${esc(kstDate(p.posted_at))} · ${esc(p.kind)}</span>
            <span class="sns-num">조회 ${fmt(p.views)}(중간값의 ${med ? Math.round(p.views / med) : '–'}배) · 저장 ${fmt(p.saves)} · 공유 ${fmt(p.shares)} · 댓글 ${fmt(p.comments)}</span>
            ${p.permalink ? `<a href="${esc(p.permalink)}" target="_blank" rel="noopener">원본</a>` : ''}</div>
          <p class="sns-cap">${esc(first(p.caption))}</p>
          ${c ? `<dl class="sns-an"><dt>왜 잘됐나</dt><dd>${esc(b.why)}</dd><dt>새 제목</dt><dd>${esc(c.title)}</dd><dt>첫 문장</dt><dd>${esc(b.hook)}</dd><dt>그대로 둘 것</dt><dd>${esc(b.keep)}</dd><dt>바꿀 것</dt><dd>${esc(b.change)}</dd></dl>
            <button type="button" class="ops-btn" data-sns="to-plan" data-id="${c.id}">기획 보드의 '${SUGGEST}'에 넣기</button>`
            : '<p class="ops-muted">재업 제안 초안이 아직 없어요. 클로드에게 "재업 제안 만들어 줘"라고 하면 채워요.</p>'}</div>`;
      }).join('')}</div>`;
  }

  // ---------- 3. 릴스 성과 ----------
  function perfView() {
    const reels = mine().filter((p) => p.kind === '릴스');
    const byId = Object.fromEntries(S.posts.map((p) => [p.id, p]));
    const target = { '24h': 24, '72h': 72, '7d': 168 };
    // 기준선: 최근 릴스 7d 값의 조회자÷조회 중간값 (같은 형식끼리만 비교)
    const ratio = (m) => (m.views ? m.viewers / m.views : null);
    const base = median(S.metrics.filter((m) => byId[m.post_id] && byId[m.post_id].kind === '릴스').map(ratio));
    const groups = ['24h', '72h', '7d'].map((cp) => {
      const rows = S.metrics.filter((m) => m.checkpoint === cp && byId[m.post_id] && byId[m.post_id].kind === '릴스')
        .sort((a, b) => byId[b.post_id].posted_at.localeCompare(byId[a.post_id].posted_at));
      const late = (m) => Number(m.elapsed_h) > target[cp] * 1.25;
      return `<div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>⏱</span><span>올린 뒤 ${cp === '7d' ? '7일' : cp.replace('h', '시간')} 묶음 · ${rows.length}개</span></div></div>
        ${rows.length ? `<div class="sns-table-wrap"><table class="sns-table"><thead><tr><th>올린 날</th><th>릴스</th><th>실제 경과</th><th>조회</th><th>좋아요</th><th>저장</th><th>공유</th><th>댓글</th><th>조회자÷조회</th></tr></thead><tbody>
          ${rows.map((m) => { const p = byId[m.post_id], r = ratio(m); return `<tr>
            <td>${esc(kstDate(p.posted_at))}</td><td class="sns-td-cap"><a href="${esc(p.permalink || '#')}" target="_blank" rel="noopener">${esc(first(p.caption).slice(0, 36))}</a></td>
            <td${late(m) ? ' class="sns-late" title="늦게 모은 값"' : ''}>${esc(m.elapsed_h)}시간${late(m) ? ' (늦음)' : ''}</td>
            <td>${fmt(m.views)}</td><td>${fmt(m.likes)}</td><td>${fmt(m.saves)}</td><td>${fmt(m.shares)}</td><td>${fmt(m.comments)}</td>
            <td>${r == null ? '–' : r.toFixed(2)}${r != null && base ? ` <span class="${r >= base ? 'sns-up' : 'sns-down'}">${r >= base ? '▲' : '▼'}</span>` : ''}</td></tr>`; }).join('')}
          </tbody></table></div>` : '<p class="ops-empty">이 묶음에 모인 값이 아직 없어요.</p>'}</div>`;
    }).join('');
    const last = S.metrics.length ? S.metrics.map((m) => m.collected_at).sort().pop() : null;
    const without = reels.filter((p) => !S.metrics.some((m) => m.post_id === p.id)).length;
    return `<div class="panel-card ops-card">
        <p class="ops-muted">같은 경과 시간끼리만 비교해요. '조회자÷조회'는 새로 본 사람 비율로, 릴스끼리만 비교하고 조회자 수(절대값)는 옆에 두지 않아요.
        기준선(최근 릴스 중간값) <b>${base == null ? '–' : base.toFixed(2)}</b> · ▲는 기준선 이상. 한 번 기록한 값은 고치지 않아요.</p>
        <p class="ops-muted">마지막 수집 ${last ? esc(kst(last).toISOString().slice(0, 16).replace('T', ' ')) : '없음'} · 값이 하나도 없는 릴스 ${without}개 · 자동 수집(24시간·72시간·7일)은 예약 작업 연결 후 돌아가요.</p></div>${groups}`;
  }

  // ---------- 4. 트렌드·아이디어 ----------
  function cardList(kind, empty, extra) {
    let cs = S.cards.filter((c) => c.kind === kind);
    if (kind === 'trend') { const last = cs.reduce((m, c) => (c.for_date > m ? c.for_date : m), ''); cs = cs.filter((c) => c.for_date === last); } // 트렌드는 가장 최근 수집일 것만
    if (!cs.length) return `<p class="ops-empty">${empty}</p>`;
    return cs.map((c) => { const b = c.body || {}; return `<div class="sns-remake">
      <div class="sns-top-head"><b>${esc(c.title)}</b>${b.region ? `<span class="sns-chip">${esc(b.region)}</span>` : ''}${b.format ? `<span class="sns-chip">${esc(b.format)}</span>` : ''}
        <span class="ops-muted">${esc(c.for_date || kstDate(c.created_at))}</span><span class="sns-grow"></span>
        ${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">근거 링크</a>` : ''}</div>
      ${extra(c, b)}</div>`; }).join('');
  }
  function trendView() {
    return `<p class="ops-muted">주제는 원진님 게시물로 판단한 분야(공구 중개·1인 사업·AI로 업무 줄이기)로 고정. 초안만 보여 주고 게시·예약하지 않아요.</p>
      <div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>📈</span><span>오늘의 트렌드 릴스</span></div></div>
        ${cardList('trend', '아직 모은 트렌드가 없어요. 매일 수집하는 예약 작업이 연결되면 해외·국내·같은 분야로 채워져요.', (c, b) => `<dl class="sns-an"><dt>왜 뜨나</dt><dd>${esc(b.why)}</dd><dt>나한테 쓰는 법</dt><dd>${esc(b.apply)}</dd></dl>`)}</div>
      <div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>💡</span><span>콘텐츠 아이디어</span></div></div>
        ${cardList('idea', '아이디어가 아직 없어요.', ideaBody)}</div>
      <div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>🧵</span><span>스레드 초안 (최근 내 게시물 기반)</span></div></div>
        ${cardList('thread', '스레드 초안이 아직 없어요.', (c, b) => `<pre class="sns-pre">${esc(b.text)}</pre><p class="ops-muted">근거: ${esc(b.evidence)}</p>
          <button type="button" class="ops-btn" data-sns="copy-card" data-id="${c.id}">본문 복사</button>`)}</div>`;
  }
  const ideaBody = (c, b) => `<dl class="sns-an"><dt>첫 문장</dt><dd>${esc(b.hook)}</dd><dt>근거</dt><dd>${esc(b.evidence)}</dd><dt>대본 방향</dt><dd>${esc(b.direction)}</dd></dl>
    ${S.cards.some((x) => x.kind === 'plan' && x.body && x.body.from === c.id) ? '<span class="ops-muted">기획 보드에 있음</span>' : `<button type="button" class="ops-btn" data-sns="to-plan" data-id="${c.id}">기획에 추가 (${SUGGEST})</button>`}`;

  // ---------- 5. 콘텐츠 기획 ----------
  function planView() {
    const ideas = S.cards.filter((c) => c.kind === 'idea' && !S.cards.some((x) => x.kind === 'plan' && x.body && x.body.from === c.id));
    const plans = S.cards.filter((c) => c.kind === 'plan');
    const col = (st) => { const cs = plans.filter((c) => (c.status || '아이디어') === st); return `<div class="sns-col${st === SUGGEST ? ' sns-col--suggest' : ''}"><h5>${st} <span>${cs.length}</span></h5>
      ${cs.map((c) => `<div class="sns-kcard"><b>${esc(c.title)}</b>${c.body && c.body.hook ? `<p>${esc(c.body.hook)}</p>` : ''}
        ${c.body && c.body.format ? `<span class="sns-chip">${esc(c.body.format)}</span>` : ''}
        <div class="sns-row"><select data-sns="stage" data-id="${c.id}" aria-label="단계 바꾸기">${[SUGGEST].concat(STAGES).map((s) => `<option${s === (c.status || '아이디어') ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <button type="button" class="ops-btn" data-sns="card-del" data-id="${c.id}" aria-label="삭제">✕</button></div></div>`).join('')}</div>`; };
    return `${ideas.length ? `<div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>⭐</span><span>추천 아이디어 ${ideas.length}</span></div></div>
        ${ideas.map((c) => { const b = c.body || {}; return `<div class="sns-remake"><div class="sns-top-head"><b>${esc(c.title)}</b>${b.format ? `<span class="sns-chip">${esc(b.format)}</span>` : ''}<span class="sns-grow"></span>${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">근거 링크</a>` : ''}</div>${ideaBody(c, b)}</div>`; }).join('')}
        <p class="ops-muted">추가하면 '${SUGGEST}' 칸에만 들어가요. 날짜·예약·게시는 자동으로 하지 않아요.</p></div>` : ''}
      <form class="sns-inline" data-sns-form="plan"><input name="title" placeholder="새 아이디어 제목" required><button class="ops-btn ops-btn--primary">아이디어 칸에 추가</button></form>
      <div class="sns-board">${[SUGGEST].concat(STAGES).map(col).join('')}</div>`;
  }

  // ---------- 6. 영상 편집 ----------
  function fontCss(i) { const f = FONTS[i] || FONTS[0]; return `font-family:'${f[1]}';font-weight:${f[2]}`; }
  let fontsLoaded = false;
  function loadFonts() {
    if (fontsLoaded) return; fontsLoaded = true;
    const add = (href) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); };
    add('https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Do+Hyeon&family=Gothic+A1:wght@900&family=Noto+Sans+KR:wght@900&display=swap');
    add('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css');
    const st = document.createElement('style');
    st.textContent = [[7, 'Bold', 700], [9, 'Black', 900]].map(([n, w, wt]) => `@font-face{font-family:'Paperlogy';font-weight:${wt};font-display:swap;src:url(https://cdn.jsdelivr.net/gh/projectnoonnu/2408-3@1.0/Paperlogy-${n}${w}.woff2) format('woff2')}`).join('');
    document.head.appendChild(st);
  }
  function styleBox(which, label) {
    const s = S.style[which], k = (f) => `data-sns-style="${which}.${f}"`;
    return `<fieldset class="sns-style"><legend>${label}</legend>
      <label>글꼴</label><button type="button" class="sns-fontbtn" data-sns="font-open" data-w="${which}" style="${fontCss(s.font)}">${esc(FONTS[s.font][0])} ▾</button>
      ${S.edit.fontPick === which ? `<div class="sns-fontlist" role="listbox">${FONTS.map((f, i) => `<button type="button" role="option" aria-selected="${i === s.font}" data-sns="font-pick" data-w="${which}" data-i="${i}" style="${fontCss(i)}">${esc(f[0])} · 가나다 공구 정산 123</button>`).join('')}</div>` : ''}
      <label>크기</label><input type="range" min="32" max="200" ${k('size')} value="${s.size}"><span>${s.size}</span>
      <label>자간</label><input type="range" min="-10" max="20" ${k('spacing')} value="${s.spacing}"><span>${s.spacing}</span>
      <label>위치(위에서 %)</label><input type="range" min="2" max="92" ${k('y')} value="${s.y}"><span>${s.y}%</span>
      <label>글자색</label><input type="color" ${k('color')} value="${s.color}"><span></span>
      <label>테두리</label><input type="color" ${k('outline')} value="${s.outline}"><input type="number" min="0" max="20" ${k('outlineW')} value="${s.outlineW}" aria-label="테두리 두께">
      <label>배경 상자</label><input type="checkbox" ${k('box')} ${s.box ? 'checked' : ''}><input type="color" ${k('boxColor')} value="${s.boxColor}" aria-label="상자 색">
      <label>기울임</label><input type="checkbox" ${k('italic')} ${s.italic ? 'checked' : ''}><span></span>
    </fieldset>`;
  }
  function editReady() {
    const why = [];
    if (!S.edit.clips.length) why.push(S.edit.mode === 'vlog' ? '영상 클립을 1개 이상 올려 주세요' : '영상을 올려 주세요');
    if (!S.edit.title.trim()) why.push('제목을 넣어 주세요');
    return why;
  }
  function editView() {
    loadFonts();
    const e = S.edit, why = editReady(), vlog = e.mode === 'vlog';
    return `<div class="sns-edit">
      <div class="sns-edit-form">
        <div class="sns-row" role="radiogroup" aria-label="편집 방식">
          <button type="button" class="btn-campaign-tab${!vlog ? ' active' : ''}" data-sns="mode" data-k="talking">토킹헤드</button>
          <button type="button" class="btn-campaign-tab${vlog ? ' active' : ''}" data-sns="mode" data-k="vlog">브이로그·나레이션</button></div>
        <label class="sns-lab">${vlog ? '영상 클립 (여러 개, 순서대로 이어 붙임)' : '영상'}<input type="file" accept="video/*" ${vlog ? 'multiple' : ''} data-sns="clips"></label>
        ${e.clips.length ? `<ol class="sns-clips">${e.clips.map((c, i) => `<li><span>${esc(c.file.name)}</span>
          ${vlog ? `<input type="number" min="0" step="0.1" value="${c.start}" data-sns="clip-start" data-i="${i}" aria-label="시작 초" title="시작(초)"><input type="number" min="0" step="0.1" value="${c.end || ''}" placeholder="끝" data-sns="clip-end" data-i="${i}" aria-label="끝 초" title="끝(초, 비우면 끝까지)">
          <button type="button" class="ops-btn" data-sns="clip-up" data-i="${i}" aria-label="위로">↑</button>` : ''}
          <button type="button" class="ops-btn" data-sns="clip-del" data-i="${i}" aria-label="빼기">✕</button></li>`).join('')}</ol>` : ''}
        ${vlog ? `<label class="sns-lab">내레이션 음성 (선택)<input type="file" accept="audio/*" data-sns="voice"></label>
          ${e.voice ? `<div class="sns-row"><span class="ops-muted">${esc(e.voice.name)}</span><select data-sns="voice-mode" aria-label="원래 소리와"><option value="replace"${e.voiceMode === 'replace' ? ' selected' : ''}>원래 소리 빼고 내레이션만</option><option value="mix"${e.voiceMode === 'mix' ? ' selected' : ''}>원래 소리 작게 + 내레이션</option></select></div>` : ''}` : ''}
        <label class="sns-lab">제목 <b class="sns-req">필수</b> · 엔터로 두 줄까지<textarea rows="2" maxlength="80" data-sns="title" placeholder="예: 공구 정산,&#10;여기서 다 틀려요">${esc(e.title)}</textarea></label>
        <label class="sns-lab">대본 (선택) · 없으면 자동 받아쓰기, 있으면 받아쓰기를 대본대로 고쳐요<textarea rows="4" data-sns="script">${esc(e.script)}</textarea></label>
        <div class="sns-row"><label><input type="checkbox" data-sns-style="cutPauses" ${S.style.cutPauses ? 'checked' : ''}> 문장 사이 쉼 모두 빼기</label>
          <label><input type="checkbox" data-sns-style="cutBreaths" ${S.style.cutBreaths ? 'checked' : ''}> 숨소리 빼기</label></div>
        ${styleBox('title', '제목 스타일')}${styleBox('sub', '자막 스타일 (한 줄씩)')}
        <div class="sns-row"><button type="button" class="ops-btn" data-sns="style-save">이 설정을 기본값으로 저장</button><button type="button" class="ops-btn" data-sns="style-reset">처음 기본값으로</button></div>
        <p class="ops-muted">결과: 세로 4K(2160×3840) mp4 + 자막 SRT. 여기서는 게시·예약하지 않아요.</p>
        <button type="button" class="ops-btn ops-btn--primary sns-go" data-sns="edit-start"${why.length ? ' aria-disabled="true"' : ''}>편집 시작</button>
        <p class="sns-ready${why.length ? '' : ' sns-ready--ok'}" aria-live="polite">${why.length ? '아직 못 시작해요: ' + why.join(' · ') : '준비됐어요. 누르면 영상을 올리고 편집 대기열에 넣어요.'}</p>
        ${S.jobs.length ? `<h4 class="sns-h">최근 편집 요청</h4><ul class="sns-jobs">${S.jobs.map((j) => `<li>${esc(kst(j.created_at).toISOString().slice(5, 16).replace('T', ' '))} · ${esc(j.title.replace(/\n/g, ' '))} · <b>${esc(j.status)}</b>${j.error ? ` · ${esc(j.error)}` : ''}</li>`).join('')}</ul>` : ''}
      </div>
      <div class="sns-preview"><canvas id="sns-canvas" width="540" height="960" aria-label="미리보기"></canvas>
        <p class="ops-muted">${e.clips.length ? '올린 영상의 1초 화면' : '영상이 없어서 견본 배경'}으로 보여 줘요.</p></div>
    </div>`;
  }
  // 캔버스 미리보기: 1080×1920 기준으로 그리고 절반 크기로 보여 준다(4K는 같은 비율)
  let previewVideo = null;
  function drawPreview() {
    const cv = document.getElementById('sns-canvas'); if (!cv) return;
    const ctx = cv.getContext('2d'), W = 1080, H = 1920;
    ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    if (previewVideo && previewVideo.readyState >= 2) {
      const v = previewVideo, r = Math.max(W / v.videoWidth, H / v.videoHeight);
      ctx.drawImage(v, (W - v.videoWidth * r) / 2, (H - v.videoHeight * r) / 2, v.videoWidth * r, v.videoHeight * r);
    } else { // 견본 배경: 회색 벽 + 사람 실루엣(턱 위치 확인용)
      ctx.fillStyle = '#8a8d91'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#5d6065'; ctx.beginPath(); ctx.ellipse(540, 820, 190, 240, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(540, 1700, 470, 560, 0, Math.PI, 0); ctx.fill(); ctx.fillRect(70, 1700, 940, 220);
    }
    const lines = (S.edit.title.trim() || '제목이 여기에\n두 줄로 들어가요').split('\n').slice(0, 2);
    drawText(ctx, S.style.title, lines, W);
    drawText(ctx, S.style.sub, ['자막은 이렇게 한 줄씩 들어가요'], W);
  }
  function drawText(ctx, s, lines, W) {
    const f = FONTS[s.font] || FONTS[0], maxW = W - 120, pad = 24;
    const font = (px) => `${s.italic ? 'italic ' : ''}${f[2]} ${px}px '${f[1]}', sans-serif`;
    let size = s.size;
    ctx.font = font(size);
    // shortcut: ctx.letterSpacing 없는 옛 브라우저(사파리 16 이하)는 자간 미리보기를 건너뜀
    if ('letterSpacing' in ctx) ctx.letterSpacing = (s.spacing * size / 100) + 'px';
    const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width));
    const w0 = widest() + (s.box ? pad * 2 : 0);
    if (w0 > maxW) { size = Math.floor(size * maxW / w0); ctx.font = font(size); if ('letterSpacing' in ctx) ctx.letterSpacing = (s.spacing * size / 100) + 'px'; } // 두 줄 같은 비율로 줄임
    const lh = size * 1.2, top = 1920 * s.y / 100, wMax = widest();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    if (s.box) { ctx.fillStyle = s.boxColor; ctx.fillRect(540 - wMax / 2 - pad, top - pad, wMax + pad * 2, lh * lines.length + pad * 2 - (lh - size)); }
    lines.forEach((l, i) => {
      const y = top + i * lh;
      if (s.outlineW > 0) { ctx.lineJoin = 'round'; ctx.lineWidth = s.outlineW * 2; ctx.strokeStyle = s.outline; ctx.strokeText(l, 540, y); }
      ctx.fillStyle = s.color; ctx.fillText(l, 540, y);
    });
  }
  function refreshPreview() {
    const v = S.edit.clips[0];
    if (!v) { previewVideo = null; drawPreview(); return; }
    if (!previewVideo || previewVideo.dataset.name !== v.file.name) {
      previewVideo = document.createElement('video'); previewVideo.muted = true; previewVideo.preload = 'auto'; previewVideo.dataset.name = v.file.name;
      previewVideo.src = URL.createObjectURL(v.file);
      previewVideo.addEventListener('loadeddata', () => { previewVideo.currentTime = Math.min(1, previewVideo.duration / 2 || 0); });
      previewVideo.addEventListener('seeked', drawPreview);
    }
    drawPreview();
  }
  async function uploadFile(path, file) {
    const token = await window.opsAuthToken();
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/sns-edit/${path}`, { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file });
    if (!res.ok) throw new Error('영상 올리기 실패: ' + (await res.text()));
    return path;
  }
  async function startEdit(btn) {
    if (editReady().length) return render();
    btn.disabled = true; btn.textContent = '올리는 중…';
    try {
      const id = crypto.randomUUID(), ext = (f) => (f.name.match(/\.[a-z0-9]{2,5}$/i) || [''])[0].toLowerCase();
      const inputs = [];
      for (const [i, c] of S.edit.clips.entries()) inputs.push({ path: await uploadFile(`${id}/clip${i + 1}${ext(c.file)}`, c.file), start: Number(c.start) || 0, end: c.end ? Number(c.end) : null });
      if (S.edit.mode === 'vlog' && S.edit.voice) inputs.push({ path: await uploadFile(`${id}/voice${ext(S.edit.voice)}`, S.edit.voice), role: 'voice', voiceMode: S.edit.voiceMode });
      await ins('sns_edit_job', { id, mode: S.edit.mode, title: S.edit.title.trim(), script: S.edit.script.trim() || null, style: S.style, inputs });
      toast('편집 대기열에 넣었어요.');
      S.edit = Object.assign({}, S.edit, { title: '', script: '', clips: [], voice: null });
      await load();
    } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = '편집 시작'; }
  }

  // ---------- 7. 첫 멘트 후킹 제조기 ----------
  // 초안에 들어 있는 재료로만 구조를 바꾼다. 재료가 없는 구조는 건너뛴다(없는 숫자·경험을 만들지 않음).
  // x.cut.이름 = 초안에서 그 재료(와 뒤 조사)를 뺀 나머지 → 같은 말이 두 번 나오지 않게
  const HOOK_INFO = [
    ['부정·반전', (x) => x.contrast && `${x.contrast[2]}. ${x.contrast[1]} 아니에요.`, '초안의 "A가 아니라 B"를 뒤집어 B를 먼저 말해서 예상을 깨요'],
    ['숫자·기간 약속', (x) => x.period && `${x.period}이면 됩니다. ${x.cut.period}`, '초안에 있는 기간 숫자를 맨 앞에 둬서 얻는 시간이 바로 보여요'],
    ['명령·문제 제기', (x) => x.problem && `${x.rest}, 이것부터 확인하세요.`, '초안의 문제 상황을 지시문으로 바꿔 지금 행동하게 해요'],
    ['미래·정보 격차', (x) => x.future && `${x.rest}. 아직 모르는 분이 많아요.`, '초안의 새 소식을 먼저 꺼내 아는 사람과 모르는 사람을 갈라요'],
    ['비교·대조', (x) => x.vs && `${x.vs[1]} vs ${x.vs[2]}, 차이는 하나예요.`, '초안의 두 대상을 맞세워 고르게 만들어요'],
    ['권위·출처', (x) => x.source && `${x.source} 얘기예요. ${x.rest}`, '초안에 나온 출처 이름을 앞세워 믿을 이유를 줘요'],
    ['최상급 단정', (x) => x.superl && `${x.cut.superl}, 이게 ${x.superl} 중요해요.`, '초안의 최상급 표현을 끝에 단정으로 박아요'],
    ['부담 낮추는 시간 숫자', (x) => x.short && `딱 ${x.short}만 쓰세요. ${x.cut.short}`, '초안의 짧은 시간을 "딱 ○분"으로 줄여 시작 부담을 낮춰요'],
    ['가격·조건 반전', (x) => x.price && `${x.price}인데, ${x.cut.price}`, '초안의 가격·조건을 앞에 두고 뒤에서 뒤집어요'],
    ['타깃 특정', (x) => x.target && `${x.target}이라면, ${x.cut.target}`, '초안에 나온 대상을 첫마디로 불러 내 얘기처럼 들리게 해요'],
  ];
  const HOOK_STORY = [
    ['고백·서사', (x) => x.me && x.fail && `솔직히 말할게요. ${x.rest}`, '초안의 내 실패담을 고백으로 열어 끝까지 듣게 해요'],
    ['사건 먼저', (x) => x.when && x.cut.when && `${x.when}, ${x.cut.when}`, '초안의 그때를 맨 앞에 둬서 장면부터 보여 줘요'],
    ['사회적 증거', (x) => x.proof && x.cut.proof && `${x.proof}. ${x.cut.proof}`, '초안에 있는 반응(문의·댓글 수 등)을 먼저 보여 줘요'],
    ['부정 전제 테스트', (x) => x.neg && `${x.rest}? 저도 그런 줄 알았어요.`, '초안의 잘못된 믿음을 질문으로 던지고 내가 겪었다고 받아요'],
    ['모순 훈수 나열', (x) => x.advice.length >= 2 && `${x.advice.join(', ')}… 다 해봤어요.`, '초안에 나온 흔한 조언들을 나열해 공감을 사요'],
    ['완성컷·결과 먼저', (x) => x.result && `${x.rest}. 어떻게 했는지 보여 줄게요.`, '초안의 결과를 먼저 보여 주고 과정을 궁금하게 해요'],
    ['신분·상황 선언', (x) => x.who && x.cut.who && `${x.who}. ${x.cut.who}`, '초안의 내 처지를 선언해 같은 처지인 사람을 붙잡아요'],
  ];
  function hookParts(d) {
    const t = d.replace(/\s+/g, ' ').trim().replace(/[.!?。]+$/, '');
    const found = {}, cut = {};
    const grab = (name, re, val = (m) => m[1]) => {
      const m = t.match(re); if (!m) return;
      found[name] = val(m).trim();
      cut[name] = t.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^[\s,·]+|[\s,·]+$/g, '');
    };
    const J = '(?:이면|면|만에|만|안에|동안|이|가|은|는|도|을|를)?';     // 재료 뒤에 붙은 조사도 같이 뺀다
    grab('period', new RegExp(`(\\d+\\s*(?:분|시간|일|주|개월|달))${J}\\s*`));
    grab('short', new RegExp(`(\\d+\\s*(?:초|분))(?!\\s*만\\s*원)${J}\\s*`));
    grab('price', new RegExp(`(\\d[\\d,]*\\s*(?:만\\s*)?원|무료|0원|공짜)${J}\\s*`));
    grab('target', new RegExp(`(육아맘|엄마|직장인|초보|사장님|주부|대학생|1인 사업자|프리랜서|N잡러)${J}\\s*`));
    grab('superl', /(가장|제일|유일하게)\s*/);
    grab('when', new RegExp(`((?:어제|오늘|그날|지난주|지난달|작년|처음|\\d+년 전|\\d+월)\\S*?)${J}\\s+`));
    grab('proof', /((?:문의|댓글|DM|디엠|신청|후기)\s*\d+\s*(?:개|건|명|통)?)\S*\s*/);
    grab('who', /^((?:저는|나는|전)\s*[^.,]+?(?:이고|인데|이에요|예요|입니다))[,\s]*/);
    const contrast = t.match(/(.+?)\s*아니라\s*(.+)/) || t.match(/(.+?)\s*말고\s*(.+)/);
    const vs = t.match(/(.+?)\s*(?:vs|VS|보다)\s*(.+)/);
    return Object.assign(found, {
      rest: t, cut, contrast, vs: contrast ? null : vs,
      problem: /(안\s?돼|막히|헷갈|실수|손해|놓치|모르|틀리|망하)/.test(t),
      future: /(이제|곧|새로|출시|바뀌|바뀐|시작됐)/.test(t),
      source: (t.match(/(메타|인스타그램|인스타|구글|네이버|카카오|정부|국세청)/) || [])[1],
      me: /(^|\s)(저|나|제가|내가)(\s|는|도)/.test(t), fail: /(망했|실패|접었|날렸|못 벌|손해)/.test(t),
      neg: /(해야|있어야|필요하다|많아야)/.test(t),
      advice: (t.match(/[^,]+(하라|해라|하래|하세요)/g) || []).map((s) => s.trim()),
      result: /\d[\d,]*\s*(만\s*)?(원|명|개|건|배|%)/.test(t) && /(벌었|늘었|줄였|모았|받았|끝냈|완성)/.test(t),
    });
  }
  function toBanmal(s) {
    return s.replace(/입니다\./g, '야.').replace(/입니다/g, '야').replace(/됩니다/g, '돼').replace(/있어요/g, '있어').replace(/이에요/g, '이야').replace(/예요/g, '야')
      .replace(/하세요/g, '해').replace(/쓰세요/g, '써').replace(/주세요/g, '줘').replace(/할게요/g, '할게').replace(/줄게요/g, '줄게').replace(/했어요/g, '했어').replace(/알았어요/g, '알았어').replace(/많아요/g, '많아').replace(/해요/g, '해').replace(/요\./g, '.');
  }
  function makeHooks(type, draft, tone) {
    const x = hookParts(draft), out = [], seen = new Set();
    for (const [name, fn, why] of (type === 'story' ? HOOK_STORY : HOOK_INFO)) {
      let h = fn(x);
      if (!h) continue;
      h = h.replace(/\s+/g, ' ').replace(/\.\s*\./g, '.').trim();
      if (tone === 'banmal') h = toBanmal(h);
      if (seen.has(h) || h.replace(/[\s.,]/g, '') === draft.replace(/[\s.,]/g, '')) continue;
      seen.add(h); out.push({ name, hook: h, why });
    }
    return out;
  }
  function hookView() {
    const h = S.hooks || { type: 'info', draft: '', tone: 'jondaet', list: null };
    return `<div class="panel-card ops-card sns-hookform">
        <div class="sns-row" role="radiogroup" aria-label="종류">
          <button type="button" class="btn-campaign-tab${h.type === 'info' ? ' active' : ''}" data-sns="hook-type" data-k="info">정보</button>
          <button type="button" class="btn-campaign-tab${h.type === 'story' ? ' active' : ''}" data-sns="hook-type" data-k="story">스토리텔링</button></div>
        <label class="sns-lab">첫 멘트 초안<textarea rows="2" data-sns="hook-draft" placeholder="예: 공구 정산은 매출이 아니라 수수료부터 봐야 해요">${esc(h.draft)}</textarea></label>
        <label class="sns-lab">말투<select data-sns="hook-tone"><option value="jondaet"${h.tone === 'jondaet' ? ' selected' : ''}>존댓말</option><option value="banmal"${h.tone === 'banmal' ? ' selected' : ''}>짧은 반말</option></select></label>
        <button type="button" class="ops-btn ops-btn--primary" data-sns="hook-go">만들기</button>
      </div>
      ${h.list ? (h.list.length ? h.list.map((c, i) => `<div class="sns-remake"><div class="sns-top-head"><span class="sns-chip">${esc(c.name)}</span><span class="sns-grow"></span>
          <button type="button" class="ops-btn" data-sns="hook-copy" data-i="${i}">복사</button><button type="button" class="ops-btn" data-sns="hook-save" data-i="${i}">저장</button></div>
          <p class="sns-hook">${esc(c.hook)}</p><p class="ops-muted">${esc(c.why)}</p></div>`).join('')
        : '<p class="ops-empty">초안에 바꿔 쓸 재료(숫자·대상·비교·출처 등)가 없어 만들 후보가 없어요. 초안에 사실 하나를 더 넣어 보세요.</p>') : ''}
      ${S.cards.some((c) => c.kind === 'hook') ? `<details class="sns-more"><summary>저장한 첫 멘트 ${S.cards.filter((c) => c.kind === 'hook').length}개</summary>${S.cards.filter((c) => c.kind === 'hook').map((c) => `<p class="sns-hook-saved"><span class="sns-chip">${esc((c.body || {}).structure)}</span> ${esc(c.title)} <button type="button" class="ops-btn" data-sns="card-del" data-id="${c.id}" aria-label="삭제">✕</button></p>`).join('')}</details>` : ''}`;
  }

  // ---------- 화면 ----------
  function setGroup(g) {
    S.group = g; try { localStorage.setItem(GROUP_KEY, g); } catch (e) {}
    document.querySelectorAll('#paynote-group [data-pn-group]').forEach((b) => { b.classList.toggle('active', b.dataset.pnGroup === g); b.setAttribute('aria-pressed', b.dataset.pnGroup === g); });
    const meta = document.getElementById('paynote-meta'), sns = document.getElementById('paynote-sns');
    if (meta) meta.hidden = g !== 'meta';
    if (sns) sns.hidden = g !== 'sns';
    if (g === 'sns' && !S.loaded && !S.loading) load(); else render();
  }
  function render() {
    const el = document.getElementById('sns-body');
    if (!el || S.group !== 'sns') return;
    document.querySelectorAll('#sns-subnav [data-sns-sub]').forEach((b) => b.classList.toggle('active', b.dataset.snsSub === S.sub));
    if (S.error === 'login') { el.innerHTML = `<div class="ops-login"><strong>🔒 로그인하면 보이는 비공개 정보예요</strong><p>로그인은 정산·매출 탭에서 한 번 하면 여기서도 그대로 쓰입니다.</p><button type="button" class="ops-btn ops-btn--primary" data-pn="goto-login">로그인하러 가기</button></div>`; return; }
    if (S.error === 'not_owner') { el.innerHTML = '<div class="ops-login"><strong>이 계정은 소유자로 등록되지 않아 볼 수 없어요.</strong></div>'; return; }
    if (!S.loaded) { el.innerHTML = `<p class="ops-empty">${S.error ? esc(S.error) + ' · 잠시 뒤 다시 열어 주세요.' : '불러오는 중…'}</p>`; return; }
    const err = S.error ? `<p class="ops-empty">${esc(S.error)}</p>` : '';
    const views = { bench: benchView, cal: calView, perf: perfView, trend: trendView, plan: planView, edit: editView, hook: hookView };
    el.innerHTML = err + (views[S.sub] || benchView)();
    if (S.sub === 'edit') { refreshPreview(); if (document.fonts) document.fonts.ready.then(drawPreview); }
  }
  async function act(fn) { try { await fn(); await load(); } catch (e) { toast(e.message === 'login' ? '로그인이 필요해요.' : e.message); } }

  document.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-pn-group]');
    if (g) return setGroup(g.dataset.pnGroup);
    if (ev.target.closest('[data-pn="goto-ops"]')) return setGroup('meta');  // 홈 화면 '광고 운영' 바로가기
    const sub = ev.target.closest('[data-sns-sub]');
    if (sub) { S.sub = sub.dataset.snsSub; try { localStorage.setItem(SUB_KEY, S.sub); } catch (e) {} return render(); }
    const b = ev.target.closest('[data-sns]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT' || b.tagName === 'TEXTAREA') return;
    const a = b.dataset.sns, id = b.dataset.id, card = S.cards.find((c) => c.id === id);
    if (a === 'acc-toggle') { const x = S.accounts.find((c) => c.id === id); return act(() => upd('sns_account', id, { status: x.status === '지정' ? '후보' : '지정', updated_at: new Date().toISOString() })); }
    if (a === 'acc-del') { if (!confirm(`@${b.dataset.h} 계정을 목록에서 뺄까요? (모아 둔 게시물 기록은 남아요)`)) return; return act(() => del('sns_account', id)); }
    if (a === 'muse-refs') return act(() => rest('sns_account', { method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates', body: MUSE_REFS.map((h) => ({ handle: h, status: '후보', source: '뮤즈 이전 자료(2026-12-21)' })) }));
    if (a === 'month') { const [y, m] = S.month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.k), 1)); S.month = d.toISOString().slice(0, 7); return render(); }
    if (a === 'to-plan') { const bd = card.body || {}; return act(() => ins('sns_card', { kind: 'plan', status: SUGGEST, title: card.title, source_url: card.source_url, body: { from: card.id, hook: bd.hook, format: bd.format || bd.kind, direction: bd.direction || bd.change, evidence: bd.evidence || bd.why } })); }
    if (a === 'card-del') { if (!confirm('이 카드를 지울까요?')) return; return act(() => del('sns_card', id)); }
    if (a === 'copy-card') return copy((card.body || {}).text || '');
    if (a === 'mode') { S.edit.mode = b.dataset.k; if (b.dataset.k === 'talking') S.edit.clips = S.edit.clips.slice(0, 1); return render(); }
    if (a === 'clip-del') { S.edit.clips.splice(Number(b.dataset.i), 1); return render(); }
    if (a === 'clip-up') { const i = Number(b.dataset.i); if (i > 0) [S.edit.clips[i - 1], S.edit.clips[i]] = [S.edit.clips[i], S.edit.clips[i - 1]]; return render(); }
    if (a === 'font-open') { S.edit.fontPick = S.edit.fontPick === b.dataset.w ? null : b.dataset.w; return render(); }
    if (a === 'font-pick') { S.style[b.dataset.w].font = Number(b.dataset.i); S.edit.fontPick = null; return render(); }
    if (a === 'style-save') return act(() => rest('sns_setting', { method: 'POST', prefer: 'return=minimal,resolution=merge-duplicates', body: { key: 'edit_style', value: S.style, updated_at: new Date().toISOString() } })).then(() => toast('기본값으로 저장했어요.'));
    if (a === 'style-reset') { S.style = JSON.parse(JSON.stringify(DEFAULT_STYLE)); return render(); }
    if (a === 'edit-start') return startEdit(b);
    if (a === 'hook-type') { S.hooks = Object.assign({ draft: '', tone: 'jondaet' }, S.hooks, { type: b.dataset.k, list: null }); return render(); }
    if (a === 'hook-go') { const h = Object.assign({ type: 'info', draft: '', tone: 'jondaet' }, S.hooks); if (!h.draft.trim()) return toast('첫 멘트 초안을 넣어 주세요.'); h.list = makeHooks(h.type, h.draft.trim(), h.tone); S.hooks = h; return render(); }
    if (a === 'hook-copy') return copy(S.hooks.list[Number(b.dataset.i)].hook);
    if (a === 'hook-save') { const c = S.hooks.list[Number(b.dataset.i)]; return act(() => ins('sns_card', { kind: 'hook', title: c.hook, body: { structure: c.name, why: c.why, draft: S.hooks.draft, type: S.hooks.type } })).then(() => toast('저장했어요.')); }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.snsStyle) {
      const [w, f] = t.dataset.snsStyle.split('.'), v = t.type === 'checkbox' ? t.checked : (t.type === 'range' || t.type === 'number') ? Number(t.value) : t.value;
      if (f) S.style[w][f] = v; else S.style[w] = v;
      if (t.type === 'range' && t.nextElementSibling) t.nextElementSibling.textContent = v + (f === 'y' ? '%' : '');
      return drawPreview();
    }
    const a = t.dataset.sns;
    if (a === 'title') { S.edit.title = t.value.split('\n').slice(0, 2).join('\n'); drawPreview(); const r = document.querySelector('.sns-ready'), why = editReady(); if (r) { r.textContent = why.length ? '아직 못 시작해요: ' + why.join(' · ') : '준비됐어요. 누르면 영상을 올리고 편집 대기열에 넣어요.'; r.classList.toggle('sns-ready--ok', !why.length); } return; }
    if (a === 'script') { S.edit.script = t.value; return; }
    if (a === 'clip-start' || a === 'clip-end') { S.edit.clips[Number(t.dataset.i)][a === 'clip-start' ? 'start' : 'end'] = t.value; return; }
    if (a === 'hook-draft') { S.hooks = Object.assign({ type: 'info', tone: 'jondaet', list: null }, S.hooks, { draft: t.value }); return; }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target, a = t.dataset && t.dataset.sns;
    if (a === 'stage') return act(() => upd('sns_card', t.dataset.id, { status: t.value, updated_at: new Date().toISOString() }));
    if (a === 'clips') { const fs = Array.from(t.files || []); S.edit.clips = (S.edit.mode === 'vlog' ? S.edit.clips : []).concat(fs.map((file) => ({ file, start: 0, end: '' }))).slice(0, S.edit.mode === 'vlog' ? 20 : 1); return render(); }
    if (a === 'voice') { S.edit.voice = (t.files || [])[0] || null; return render(); }
    if (a === 'voice-mode') { S.edit.voiceMode = t.value; return; }
    if (a === 'hook-tone') { S.hooks = Object.assign({ type: 'info', draft: '', list: null }, S.hooks, { tone: t.value }); return; }
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('[data-sns-form]'); if (!f) return;
    ev.preventDefault();
    const v = Object.fromEntries(new FormData(f).entries()), kind = f.dataset.snsForm;
    if (kind === 'acc') {
      const handle = v.handle.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '').toLowerCase();
      if (!/^[a-z0-9._]{1,30}$/.test(handle)) return toast('인스타 아이디는 영문 소문자·숫자·마침표·밑줄만 돼요.');
      return act(() => ins('sns_account', { handle, status: v.status, field: v.field || null, note: v.note || null, source: '직접 입력' }));
    }
    if (kind === 'post') {
      if (!/^https:\/\/(www\.)?instagram\.com\/(p|reel)\/[\w-]+/.test(v.permalink.trim())) return toast('인스타 게시물 링크(…/p/… 또는 …/reel/…)를 넣어 주세요.');
      const caption = v.caption || '';
      return act(() => ins('sns_post', { owner: f.dataset.h, kind: v.kind, posted_at: v.date + 'T12:00:00+09:00', permalink: v.permalink.trim(), likes: Number(v.likes), comments: Number(v.comments), caption, comment_bait: baitRe.test(caption), source: '직접 입력', checked_at: new Date().toISOString() }));
    }
    if (kind === 'plan') return act(() => ins('sns_card', { kind: 'plan', status: '아이디어', title: v.title.trim() }));
  });

  function start() {
    setGroup(S.group);
    const view = document.getElementById('paynote-view');
    if (!view) return;
    let wasOn = false;
    const check = () => { const on = view.classList.contains('active'); if (on && !wasOn && S.group === 'sns') load(); wasOn = on; };
    new MutationObserver(check).observe(view, { attributes: true, attributeFilter: ['class'] });
    check();
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();
  window.__snsSelfTest = () => { // 후킹 규칙 점검: 재료 없는 구조는 안 나오고, 있는 재료만 쓴다
    const a = makeHooks('info', '공구 정산은 매출이 아니라 수수료부터 봐야 해요', 'jondaet');
    console.assert(a.some((c) => c.name === '부정·반전'), '부정·반전 누락');
    console.assert(!a.some((c) => c.name === '숫자·기간 약속' || c.name === '가격·조건 반전'), '숫자 없는데 숫자 구조가 나옴');
    const b = makeHooks('info', '육아맘이 10분이면 인플루언서 리스트를 만들 수 있어요', 'banmal');
    console.assert(b.some((c) => c.name === '타깃 특정') && b.some((c) => c.name === '숫자·기간 약속'), '타깃·숫자 누락');
    console.assert(!b.some((c) => /요[.?]?$/.test(c.hook)), '반말 변환 실패');
    console.assert(![...a, ...b].some((c) => /(육아맘|10분).*\1/.test(c.hook)), '같은 재료가 두 번 나옴');
    const c = makeHooks('story', '공구 열고 문의 12건이 어제 들어왔어요', 'jondaet');
    console.assert(c.some((h) => h.name === '사건 먼저') && c.some((h) => h.name === '사회적 증거'), '스토리 구조 누락');
    console.assert(makeHooks('info', '좋은 하루 보내세요', 'jondaet').length === 0, '재료 없는데 후보가 나옴');
    return { a, b, c };
  };
})();
