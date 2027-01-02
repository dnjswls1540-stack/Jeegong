// =========================================================
// 지공의 페이노트 > SNS 운영 (2026-12-23, 뮤즈 공간 순서로 재구성)
//   오늘(아침 순서·기획 승인) · 01 레퍼런스(국내·해외·기간·주제) · 02 기획실(보드·첫 멘트) · 03 달력 · 04 성과(카드) · 05 스레드 · 06 프로필 · 07 팔로워 · 08 편집
//   데이터는 Supabase sns_* 표(RLS, 원진님 로그인만). 로그인은 업무관리(ops.js) 세션을 그대로 쓴다.
//   이 화면은 게시·예약·발송을 하지 않는다. 초안과 기록만 다룬다.
// =========================================================
(function () {
  const SUB_KEY = 'jeegong_sns_sub';
  const GROUP_KEY = 'jeegong_paynote_group';
  // 승인 흐름(세팅/기획-발행-흐름.md): 제안 → 기획 승인(여기 버튼) → 제작 중 → 완성본 확인 → 콘텐츠 승인(여기 버튼 또는 채팅) → 예약 → 발행
  const STAGES = ['기획 승인', '제작 중', '완성본 확인', '콘텐츠 승인', '예약', '발행', '보류'];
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

  const TABS = [['today', '오늘'], ['ref', '레퍼런스'], ['plan', '기획실'], ['cal', '달력'], ['perf', '성과'], ['thread', '스레드'], ['profile', '프로필'], ['fan', '팔로워'], ['edit', '편집']];
  const OLD_SUB = { bench: 'ref', trend: 'ref', hook: 'plan' }; // 예전 탭 이름으로 저장된 값
  const S = {
    group: 'meta', sub: 'ref', loading: false, error: null, loaded: false,
    accounts: [], posts: [], metrics: [], cards: [], style: null, jobs: [], profile: null,
    ref: { region: '국내', period: '60', topic: '전체', q: '', accounts: false }, perf: { q: '', n: 7 }, planMode: 'board',
    month: todayStr().slice(0, 7), hooks: null, edit: { mode: 'talking', title: '', script: '', clips: [], voice: null, voiceMode: 'replace', fontPick: null },
  };
  try {
    S.group = localStorage.getItem(GROUP_KEY) || 'meta';
    const sv = localStorage.getItem(SUB_KEY) || 'today';
    S.sub = OLD_SUB[sv] || (TABS.some((t) => t[0] === sv) ? sv : 'today');
  } catch (e) {}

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
      const pf = settings.find((x) => x.key === 'profile');
      S.profile = pf ? pf.value : null;
      const td = settings.find((x) => x.key === 'today');
      S.today = td ? td.value : null;
      const dr = settings.find((x) => x.key === 'direction');
      S.dir = dr ? dr.value : {};
      const st = settings.find((x) => x.key === 'edit_style');
      S.style = JSON.parse(JSON.stringify(st ? Object.assign({}, DEFAULT_STYLE, st.value) : DEFAULT_STYLE));
    } catch (e) {
      S.error = e.message === 'login' ? 'login' : (/permission|row-level|42501/.test(e.message) ? 'not_owner' : e.message);
    }
    S.loading = false; render();
    if (S.loaded) loadIg();
  }
  // 인스타 게시물별 판매(사이트 방문 기록 집계). 실패해도 다른 화면은 그대로 나온다.
  async function loadIg() {
    try {
      const t = todayStr(), token = await window.opsAuthToken();
      const res = await fetch('https://oidudfidjvrydfcopjbm.supabase.co/functions/v1/report', { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ view: 'ig', from: t, to: t }) });
      if (!res.ok) throw new Error('판매 집계 ' + res.status);
      S.ig = await res.json();
    } catch (e) { S.ig = null; console.error(e); }
    if (S.sub === 'today' || S.sub === 'perf') render();
  }
  // 이름표(card.body.ig_tag)를 붙인 게시물 + 실제로 이름표가 찍힌 게시물. 시험 카드는 뺀다
  function igRows() {
    const rows = {};
    for (const c of S.cards) if (c.kind === 'plan' && c.body && c.body.ig_tag && c.body.test !== true) for (const post of Object.values(c.body.ig_tag)) rows[post] = { post, title: c.title, people: 0, to_sales: 0, sales: 0, consulting: 0 };
    for (const x of (S.ig && S.ig.posts) || []) rows[x.post] = Object.assign({ title: '' }, rows[x.post], x);
    return Object.values(rows).sort((a, b) => b.sales - a.sales || b.people - a.people || b.to_sales - a.to_sales || b.post.localeCompare(a.post));
  }
  function igTable() {
    const rows = igRows(), name = (t) => t.replace(/^reel-/, '릴스 ').replace(/^carousel-/, '캐러셀 ');
    return `<div class="panel-card ops-card"><h4 class="sns-h">게시물별 판매</h4>
      ${!S.ig ? '<p class="ops-muted">판매 집계를 아직 못 불러왔어요.</p>' : !rows.length ? '<p class="ops-muted">이름표를 붙인 게시물이 아직 없어요. 새로 만드는 릴스·캐러셀부터 여기에 나와요.</p>'
        : `<div class="sns-table-wrap"><table class="sns-table"><thead><tr><th>게시물</th><th>전자책·VOD 판매</th><th>자료 본 사람</th><th>상세페이지 간 사람</th><th>컨설팅</th></tr></thead><tbody>
        ${rows.map((x) => `<tr><td class="sns-td-cap">${esc(name(x.post))}${x.title ? ' · ' + esc(x.title) : ''}</td><td>${fmt(x.sales)}</td><td>${fmt(x.people)}</td><td>${fmt(x.to_sales)}</td><td>${fmt(x.consulting)}</td></tr>`).join('')}</tbody></table></div>`}
      <p class="ops-muted">댓글 DM 링크의 이름표로 세요. 판매는 사기 전 30일 안에 마지막으로 누른 이름표가 이 게시물일 때만 더해요. 다른 브라우저나 PC로 옮겨서 산 건 못 세니 실제보다 적을 수 있고, 취소한 주문은 빠지지 않아요.</p></div>`;
  }

  // ---------- 01. 레퍼런스 (뮤즈 '트렌드 레퍼런스 보관함'처럼 국내·해외·기간·주제로 나눠 보기) ----------
  const MUSE_REFS = ['ai.sangkyun', 'nal._.aram', 'grit_park_', 'moodmode.ai', 'hagojabi_life', 'do_it_just___', 'onji.lab', 'reelbuilder_', 'daily_myeme', 'ai_anharu', 'ttok_sajang', 'bixx_ai', 'platformtree_', 'prompt_what', 'diripda', 'jaesung_moon8'];
  // shortcut: 주제는 제목·캡션 낱말로 고른다. 틀리게 묶이는 게 많아지면 수집할 때 topic 칸을 따로 저장
  const TOPICS = [['AI', /ai|gpt|클로드|claude|챗|제미나이|gemini|자동화|프롬프트/i], ['공동구매 중개', /공구|공동구매/], ['부업', /부업|월급|퇴근|수익/], ['N잡', /n잡/i], ['1인 사업', /1인|창업|사업|사장|도매|스토어|쇼핑몰|판매/]];
  const topicOf = (t) => (TOPICS.find(([, re]) => re.test(t || '')) || ['기타'])[0];
  const thumbOf = (u) => { const m = /instagram\.com\/(?:p|reels?)\/([\w-]+)/.exec(u || ''); return m ? `https://www.instagram.com/p/${m[1]}/media/?size=m` : null; };
  const need = '<span class="sns-need">자료 필요</span>';
  const thumbHtml = (src, url, label) => {
    const img = src ? `<img src="${esc(src)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sns-thumb-x',textContent:'${esc(label)}'}))">` : `<span class="sns-thumb-x">${esc(label)}</span>`;
    return url ? `<a class="sns-item-thumb" href="${esc(url)}" target="_blank" rel="noopener" aria-label="원본 열기">${img}</a>` : `<div class="sns-item-thumb">${img}</div>`;
  };

  // 영상 분석(analysis.video)은 아침 작업이 넣는다. 형식 원본: 릴스 폴더 세팅/기획-발행-흐름.md "터진 릴스 영상 분석"
  const ratioOf = (p) => Number((p.analysis || {}).ratio) || null;
  const videoHtml = (v, label) => (!v || v.error || !v.first3 ? '' : `<details class="sns-more"><summary>${label}${v.seconds ? ` · ${esc(v.seconds)}초` : ''}${v.cuts != null ? ` · 화면 전환 ${esc(v.cuts)}번` : ''}</summary>
    <dl class="sns-rows">${[['첫 3초', v.first3], ['장면 흐름', v.flow], ['말 요약', v.script], ['약한 점', v.weak], ['내 릴스에 쓰는 법', v.apply]].map(([k, x]) => `<dt>${k}</dt><dd>${x && x.length ? [].concat(x).map(esc).join('<br>') : need}</dd>`).join('')}</dl></details>`);
  // 기획 카드에 함께 담는 근거. 나중에 원본 분석이 바뀌어도 카드에는 그때 내용이 남는다
  const refOf = (p) => { const v = (p.analysis || {}).video; return { post: p.id, handle: p.owner, url: p.permalink, ratio: ratioOf(p), views: p.views ?? null, comments: p.comments ?? null, posted_at: p.posted_at, kind: p.kind, caption: first(p.caption), why: (p.analysis || {}).why, structure: (p.analysis || {}).structure, video: v && !v.error ? v : null }; };
  // 어떤 게시물을 참고했나. 옛 카드는 ref에 빠진 칸을 벤치마킹 기록(S.posts)에서 채우고, ref가 없으면 근거 링크의 게시물을 보여 준다
  const man = (n) => (n >= 10000 ? `${Math.floor(n / 1000) / 10}만` : fmt(n));
  const refHtml = (b, url, open) => {
    const ref = b && b.ref, p = S.posts.find((x) => (ref ? x.id === ref.post : url && x.permalink === url && x.owner !== 'me'));
    if (!ref && !p) return url ? '<p class="ops-muted">구조를 빌린 게시물 기록 없음</p>' : '';
    const x = Object.assign({}, p && refOf(p), ref && Object.fromEntries(Object.entries(ref).filter(([, v]) => v != null)));
    const nums = [x.views != null && `조회 ${man(x.views)}`, x.ratio && `평소의 ${x.ratio}배`, x.comments != null && `댓글 ${fmt(x.comments)}`].filter(Boolean).join(' · ');
    const rows = [['첫 줄', x.caption], ['왜 잘됐나', x.why], [ref ? '빌린 구조' : '이 글의 구조', x.structure], ['우리 편 흐름', b && b.direction]].filter(([, v]) => v);
    return `<details class="sns-more sns-ref"${open ? ' open' : ''}><summary><b>${ref ? '구조를 빌린 게시물' : '근거로 본 게시물'}</b> @${esc(x.handle)}${nums ? ` · ${esc(nums)}` : ''}</summary>
      <div class="sns-ref-head">${thumbHtml(thumbOf(x.url), x.url, x.kind || '원본')}<p class="ops-muted">${x.posted_at ? `${esc(kstDate(x.posted_at))} 올라옴<br>` : ''}<a href="${esc(x.url)}" target="_blank" rel="noopener">원본 게시물 열기 ↗</a></p></div>
      ${rows.length ? `<dl class="sns-rows">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}</details>${videoHtml(x.video, '이 릴스 영상 분석')}`;
  };
  const refSort = (a, b) => (b.ratio || 0) - (a.ratio || 0) || b.score - a.score || b.date.localeCompare(a.date);

  function refItems() {
    const accBy = Object.fromEntries(S.accounts.map((a) => [a.handle, a]));
    const out = [];
    for (const p of S.posts) {
      if (p.owner === 'me') continue;
      const an = p.analysis || {};
      out.push({ kind: '벤치마킹', region: (accBy[p.owner] || {}).region || '국내', handle: p.owner, date: p.posted_at ? kstDate(p.posted_at) : '', title: first(p.caption) || '(캡션 없음)',
        text: p.caption, likes: p.likes, comments: p.comments, url: p.permalink, thumb: p.thumb || thumbOf(p.permalink), bait: isBait(p), post: p.id, fmt: p.kind, views: p.views, ratio: ratioOf(p), video: an.video,
        rows: [['첫 3초 후킹', first(p.caption)], ['왜 잘됐나', an.why], ['빌려올 구조', an.structure], ['내 주제로 바꾼 제목', an.my_title], ['내 첫 문장 초안', an.my_hook]] });
    }
    for (const c of S.cards) {
      const b = c.body || {};
      if (c.kind === 'trend') out.push({ kind: '트렌드', region: b.region === '해외' ? '해외' : '국내', sub: b.region === '같은 분야' ? '같은 분야' : null, date: c.for_date || kstDate(c.created_at), title: c.title,
        url: c.source_url, thumb: thumbOf(c.source_url), card: c.id, fmt: b.format, rows: [['왜 뜨나', b.why], ['내 주제로 바꿔 쓰는 법', b.apply]] });
      if (c.kind === 'reference') out.push({ kind: '편집 레퍼런스', region: '국내', date: kstDate(c.created_at), title: c.title, url: c.source_url,
        rows: [['길이', b.seconds ? b.seconds + '초' : null], ['반영한 것', b.note], ['파일', b.file && '릴스 폴더/' + b.file]] });
    }
    out.forEach((x) => { x.topic = topicOf(x.title + ' ' + (x.text || '')); x.score = (x.likes || 0) + (x.comments || 0); });
    return out;
  }
  function refFiltered() {
    const f = S.ref, q = f.q.trim().toLowerCase();
    const since = f.period === 'all' ? '' : kstDate(Date.now() - Number(f.period) * 864e5);
    return refItems().filter((x) => x.region === f.region && (!since || x.date >= since) && (f.topic === '전체' || x.topic === f.topic)
      && (!q || [x.title, x.handle, x.text].concat(x.rows.map((r) => r[1])).join(' ').toLowerCase().includes(q)))
      .sort(refSort);
  }
  function refList() {
    const xs = refFiltered();
    if (!xs.length) return `<p class="ops-empty">이 조건에 맞는 레퍼런스가 없어요. ${S.ref.region === '해외' ? '해외는 매일 8시 반 트렌드 수집 때 2개씩 들어와요.' : '기간을 \'전체 기간\'으로 바꿔 보세요.'}</p>`;
    return `<p class="ops-muted">${xs.length}개 · <b>그 계정 평소 조회수의 몇 배</b>인지 큰 순서로 보여 줘요. 배수를 아직 못 잰 글은 그 아래에 좋아요+댓글 순으로 나와요. 비어 있는 칸은 '자료 필요'로 둬요.</p>` + xs.map((x, i) => `<article class="sns-item">
      ${thumbHtml(x.thumb, x.url, x.fmt || x.kind)}
      <div class="sns-item-body">
        <div class="sns-item-meta"><span>${String(i + 1).padStart(2, '0')} · ${x.handle ? `<a href="https://www.instagram.com/${esc(x.handle)}/" target="_blank" rel="noopener">@${esc(x.handle)}</a> · ` : ''}${esc(x.topic)} · ${esc(x.date)}</span>
          <span class="sns-chip">${esc(x.kind)}</span>${x.sub ? `<span class="sns-chip">${esc(x.sub)}</span>` : ''}<span class="sns-grow"></span>
          ${x.ratio ? `<span class="sns-badge">평소의 ${esc(x.ratio)}배${x.views ? ` · 조회 ${fmt(x.views)}` : ''}</span>` : ''}${x.likes != null ? `<span class="sns-badge">좋아요 ${fmt(x.likes)} · 댓글 ${fmt(x.comments)}</span>` : ''}</div>
        <h4 class="sns-item-title">${esc(x.title)}</h4>
        ${x.bait ? '<p class="sns-flag">댓글 키워드로 자료를 주는 글이라 댓글 수가 부풀려졌을 수 있어요.</p>' : ''}
        <dl class="sns-rows">${x.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v ? esc(v) : need}</dd>`).join('')}</dl>
        ${videoHtml(x.video, '영상 분석 보기')}
        <div class="sns-row">${x.url ? `<a class="ops-btn" href="${esc(x.url)}" target="_blank" rel="noopener">원본 열기 ↗</a>` : ''}
          ${x.post ? `<button type="button" class="ops-btn" data-sns="post-plan" data-id="${x.post}">기획실에 넣기</button>` : ''}
          ${x.card ? `<button type="button" class="ops-btn" data-sns="to-plan" data-id="${x.card}">기획실에 넣기</button>` : ''}</div>
      </div></article>`).join('');
  }
  function accountsView() {
    const handles = S.accounts.map((a) => a.handle);
    const n = (h) => S.posts.filter((p) => p.owner === h).length;
    return `<div class="panel-card ops-card">
        <form class="sns-inline" data-sns-form="acc">
          <input name="handle" placeholder="@아이디" required aria-label="인스타 아이디">
          <select name="region" aria-label="국내·해외"><option>국내</option><option>해외</option></select>
          <select name="status" aria-label="지정·후보"><option>지정</option><option>후보</option></select>
          <input name="note" placeholder="메모">
          <button class="ops-btn ops-btn--primary">계정 추가</button></form>
        <p class="ops-muted">매일 8시 반에 지정 계정을 4곳씩 돌아가며 최근 30일 게시물을 모아요. 인스타가 띄우는 '비슷한 계정'은 근거로 쓰지 않아요.</p>
        ${S.accounts.length ? `<ul class="sns-acclist">${S.accounts.map((a) => `<li>
          <a href="https://www.instagram.com/${esc(a.handle)}/" target="_blank" rel="noopener"><b>@${esc(a.handle)}</b></a>
          <span class="ops-muted">모은 글 ${n(a.handle)}</span><span class="sns-grow"></span>
          <button type="button" class="ops-btn" data-sns="acc-region" data-id="${a.id}" title="국내·해외 바꾸기">${esc(a.region || '국내')}</button>
          <button type="button" class="ops-btn" data-sns="acc-toggle" data-id="${a.id}" title="지정·후보 바꾸기">${esc(a.status)}</button>
          <button type="button" class="ops-btn" data-sns="acc-del" data-id="${a.id}" data-h="${esc(a.handle)}" aria-label="@${esc(a.handle)} 빼기">✕</button></li>`).join('')}</ul>`
        : `<button type="button" class="ops-btn" data-sns="muse-refs">뮤즈에서 쓰던 레퍼런스 ${MUSE_REFS.length}개 불러오기</button>`}
        ${handles.length ? `<details class="sns-more"><summary>게시물 직접 넣기</summary>
          <form class="sns-inline" data-sns-form="post">
            <select name="owner" aria-label="계정">${handles.map((h) => `<option>${esc(h)}</option>`).join('')}</select>
            <input name="permalink" placeholder="원본 링크 https://www.instagram.com/…" required>
            <input name="date" type="date" required aria-label="올린 날">
            <select name="kind"><option>릴스</option><option>캐러셀</option><option>사진</option></select>
            <input name="likes" type="number" min="0" placeholder="좋아요" required>
            <input name="comments" type="number" min="0" placeholder="댓글" required>
            <input name="caption" placeholder="캡션 첫 줄">
            <button class="ops-btn ops-btn--primary">넣기</button></form></details>` : ''}
      </div>`;
  }
  const head = (no, title, desc, right) => `<div class="sns-head"><div><p class="sns-kicker">${no} · @jeegongpaynote</p><h3>${title}</h3><p class="ops-muted">${desc}</p></div>${right || ''}</div>`;
  function refView() {
    const f = S.ref, all = refItems();
    const pill = (k, v, label) => `<button type="button" class="sns-pill${f[k] === v ? ' on' : ''}" data-sns="ref-f" data-k="${k}" data-v="${v}" aria-pressed="${f[k] === v}">${label}</button>`;
    const nr = (r) => all.filter((x) => x.region === r).length;
    const benchAt = S.posts.filter((p) => p.owner !== 'me' && p.checked_at).map((p) => p.checked_at).sort().pop();
    const trendAt = S.cards.filter((c) => c.kind === 'trend').map((c) => c.for_date).sort().pop();
    return head('01', '트렌드 레퍼런스 보관함', '공구 중개·AI·부업·1인 사업에서 잘된 콘텐츠의 구조만 모아요. 문구·장면은 그대로 베끼지 않아요.',
        `<button type="button" class="ops-btn${f.accounts ? ' ops-btn--primary' : ''}" data-sns="ref-acc" aria-expanded="${f.accounts}">벤치마킹 계정 ${S.accounts.length}</button>`)
      + (f.accounts ? accountsView() : '')
      + `<input class="sns-search" type="search" data-sns="ref-q" value="${esc(f.q)}" placeholder="계정·제목·구조로 찾기" aria-label="레퍼런스 찾기">
      <div class="sns-filters">${pill('region', '국내', `국내 ${nr('국내')}`)}${pill('region', '해외', `해외 ${nr('해외')}`)}<span class="sns-sep" aria-hidden="true"></span>${pill('period', '14', '최근 1~2주')}${pill('period', '60', '최근 1~2달')}${pill('period', 'all', '전체 기간')}</div>
      <div class="sns-filters">${['전체'].concat(TOPICS.map((t) => t[0]), ['기타']).map((t) => pill('topic', t, t)).join('')}</div>
      <p class="ops-muted">마지막 수집: 계정 ${benchAt ? esc(kst(benchAt).toISOString().slice(0, 16).replace('T', ' ')) : '없음'} · 트렌드 ${esc(trendAt || '없음')} · 매일 8시 반 자동</p>
      <div id="sns-list">${refList()}</div>`;
  }

  const RULE = '운영 기준: 월~금 릴스(인스타 18:00·20:00 번갈아 시험, 1/26까지) · 캐러셀 주 3개(화~토 중 12:00, 전날 릴스 주제) · 일요일 휴무';
  const DONE = ['발행', '보류'];
  // 캐러셀 만드는 날이면 제작 작업이 body.carousel_date를 넣는다(시험·보류 카드는 세지 않음)
  const carousels = () => S.cards.filter((c) => c.kind === 'plan' && c.status !== '보류' && c.body && c.body.carousel_date && c.body.test !== true);
  const weekOf = (ds) => { const d = new Date(ds + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
  const carouselWeek = () => carousels().filter((c) => c.body.upload_date && weekOf(c.body.upload_date) === weekOf(todayStr())).length;
  // 작업 방에서 만드는 편(body.room)은 예약 작업이 집으면 두 번 만들어지므로 여기서 '기획 승인'을 못 하게 한다(릴스 폴더 세팅/작업방-설계.md)
  const roomOf = (c) => (c.body && c.body.room) || '';
  const approveHtml = (c) => (roomOf(c) ? `<span class="ops-muted">${esc(roomOf(c))} 방에서 진행 중 · 승인은 그 채팅방에서 해요</span>` : `<button type="button" class="ops-btn ops-btn--primary" data-sns="approve" data-id="${c.id}">기획 승인</button>`);
  const doneRoom = (c) => (roomOf(c) ? '업로드 방' : '제작 채팅창');
  // body.approved가 있어야 예약 작업 reel-publish-approved가 배포한다. 단계 선택 칸으로 바꾼 것은 승인으로 치지 않는다.
  const canFinal = (c) => { const b = c.body || {}; return c.status === '완성본 확인' && !!b.upload_date && !!(b.files && b.files.reel && b.files.pack) && b.test !== true && !b.error; };
  const finalHtml = (c) => (canFinal(c) ? `<button type="button" class="ops-btn ops-btn--primary" data-sns="final" data-id="${c.id}">완성본 승인</button>` : `<span class="sns-warn">${doneRoom(c)}에서 확인해 주세요</span>`);
  const previewHtml = (c) => (c.body && c.body.preview && /\.json$/.test(c.body.preview.path || '') ? `<button type="button" class="ops-btn" data-sns="preview" data-id="${c.id}">완성본 보기</button>` : '');
  // 승인 뒤 진행 상황. 승인하면 바로 시작하고(예약 작업 reel-approval-instant), 놓치면 아래 정해진 시각에 이어서 한다.
  const RUNS = { make: [[9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], 15], publish: [[9, 10, 11, 12, 14, 15, 17, 19], 27] };
  const nextRun = ([hours, min], now) => {
    for (let i = 0; i < 9; i++) {
      const d = kst(now + i * 864e5), wd = d.getUTCDay(), cur = i ? -1 : d.getUTCHours() * 60 + d.getUTCMinutes();
      const h = wd ? hours.find((x) => x * 60 + min > cur) : undefined;
      if (h !== undefined) return `${['오늘', '내일'][i] || '월화수목금토'[wd - 1] + '요일'} ${h}:${min}`;
    }
  };
  const hm = (ts) => { const d = new Date(String(ts || '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')); return isNaN(d) ? '' : kst(d).toISOString().slice(11, 16); };
  const PLACES = [['material', '무료자료 공개'], ['instagram', '인스타'], ['instagram_carousel', '캐러셀'], ['facebook', '페이스북'], ['youtube', '유튜브'], ['tiktok', '틱톡'], ['clip', '클립'], ['thread', '스레드 임시저장'], ['blog', '블로그 초안(지메일)']];
  // 리틀리: 행 번호가 있으면 완료, 없으면 앞 게시물이 올라간 뒤 처음 오는 예약 작업(reel-littly-link) 시각이 예정
  const postsOf = (c) => { const b = c.body || {}, at = (d, t) => Date.parse(`${d}T${t}:00+09:00`); return [b.upload_date && ['reel', '릴스', at(b.upload_date, b.upload_time || '20:00')], b.carousel_date && ['carousel', '캐러셀', at(b.carousel_date, '12:00')]].filter(Boolean); };
  const littlyHtml = (c, cards, now) => {
    const b = c.body || {}, rows = b.littly_rows || {};
    const all = cards.filter((x) => x.kind === 'plan' && x.body && x.body.test !== true && !['보류', SUGGEST].includes(x.status || SUGGEST)).flatMap(postsOf).map((x) => x[2]);
    return postsOf(c).map(([k, name, ts]) => {
      if (rows[k]) return `리틀리 ${name}: <b>세팅 완료</b>`;
      const from = Math.max(now, ...all.filter((x) => x < ts));
      for (let i = 0; i < 9; i++) for (const h of [10, 12, 16, 18, 20]) {
        const day = kstDate(from + i * 864e5), t = Date.parse(`${day}T${h}:47:00+09:00`);
        if (t > from && kst(t).getUTCDay()) return `리틀리 ${name}: ${+day.slice(5, 7)}/${+day.slice(8)} ${h}:47쯤 세팅 예정`;
      }
    }).join('<br>') + (/확인 필요/.test(b.littly || '') ? '<br>리틀리 확인 필요' : '');
  };
  const progressHtml = (c, now = Date.now(), cards = S.cards) => {
    const b = c.body || {}, p = b.publish || {}, line = (t) => `<p class="sns-prog">${t}</p>`;
    if (b.error) return '';
    if (c.status === '기획 승인') return line(`⏳ <b>곧 만들기 시작해요</b><br>늦어도 ${nextRun(RUNS.make, now)}쯤`);
    if (c.status === '제작 중' && !b.room) return line(`🎬 <b>만드는 중</b>${hm(b.started_at) ? ` · ${hm(b.started_at)} 시작` : ''}`);
    const byHand = PLACES.filter(([k]) => /직접 필요/.test(p[k] || '')), ok = PLACES.filter(([k]) => p[k] && !/직접 필요|초안 없음/.test(p[k]));
    const names = (xs) => xs.map((x) => x[1]).join(', '), hand = byHand.length ? `<p class="sns-warn">직접 올려야 해요: ${names(byHand)}</p>` : '';
    if (c.status === '콘텐츠 승인' && b.approved) {
      if (!b.publish_started_at) return line(`⏳ <b>곧 업로드를 시작해요</b><br>늦어도 ${nextRun(RUNS.publish, now)}쯤`);
      const left = PLACES.filter(([k]) => !p[k] && (k !== 'instagram_carousel' || b.carousel_date) && (k !== 'blog' || b.gmail_draft));
      return line(`🚀 <b>업로드 중</b> · ${hm(b.publish_started_at)} 시작${ok.length ? `<br>끝남: ${names(ok)}` : ''}${left.length ? `<br>남음: ${names(left)}` : ''}`) + hand;
    }
    return c.status === '예약' && ok.length ? line(`📅 <b>예약 끝</b><br>${names(ok)}<br>${littlyHtml(c, cards, now)}`) + hand : '';
  };
  const isBusy = (c) => c.kind === 'plan' && c.body && c.body.test !== true && !c.body.error && (c.status === '기획 승인' || (c.status === '제작 중' && !c.body.room) || (c.status === '콘텐츠 승인' && !!c.body.approved));
  // 진행 중인 편이 있을 때만 20초마다 카드를 다시 읽는다. 입력 중이거나 창이 열려 있으면 건너뛴다.
  async function refreshCards() {
    const el = document.getElementById('sns-body');
    const editing = () => document.querySelector('dialog[open]') || (el && el.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName));
    if (!el || document.hidden || S.group !== 'sns' || !S.loaded || S.loading || !['today', 'plan'].includes(S.sub) || !S.cards.some(isBusy) || editing()) return;
    const cards = await rest('sns_card?select=*&order=sort.asc,created_at.desc').catch(() => null);
    if (!cards || S.loading || editing() || JSON.stringify(cards) === JSON.stringify(S.cards)) return;
    const x = (el.querySelector('.sns-board') || {}).scrollLeft || 0;
    S.cards = cards; render();
    const board = el.querySelector('.sns-board'); if (board) board.scrollLeft = x;
  }
  setInterval(refreshCards, 20000);
  // m = 올린 목록(자동화/preview_upload.py), url(파일) = 1시간짜리 주소
  const previewBody = (m, url) => {
    const tabs = [['reel', '영상'], m.carousel.length && ['carousel', `캐러셀 ${m.carousel.length}장`], ['text', '글'], m.material && ['material', '무료자료'], m.thread && ['thread', '스레드']].filter(Boolean);
    const texts = (xs) => xs.map((x) => `<h5>${esc(x.title)}</h5><p>${esc(x.text)}</p>`).join('');
    // 무료자료 원고의 제목·굵게 표시만 읽기 쉽게 바꾼다(글자는 그대로)
    const plain = (t) => esc(t).replace(/^```.*\n?/gm, '').replace(/^#{1,4} +(.+)$/gm, '<b>$1</b>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    const slide = (f, i) => `<figure>${f.ext === 'mp4' ? `<video src="${esc(url(f))}" controls loop muted playsinline preload="metadata" aria-label="캐러셀 ${i + 1}번 장"></video>` : `<img src="${esc(url(f))}" alt="캐러셀 ${i + 1}번 장">`}<figcaption>${i + 1}/${m.carousel.length}</figcaption></figure>`;
    return `<div class="sns-filters">${tabs.map(([k, l], i) => `<button type="button" class="sns-pill${i ? '' : ' on'}" data-tab="${k}" aria-pressed="${!i}">${l}</button>`).join('')}<span class="sns-grow"></span><form method="dialog"><button class="ops-btn">닫기</button></form></div>
      <div data-pane="reel"><video class="sns-pv-reel" src="${esc(url(m.reel))}" controls playsinline></video></div>
      ${m.carousel.length ? `<div data-pane="carousel" class="sns-pv-slides" tabindex="0" aria-label="캐러셀, 옆으로 넘겨 보기" hidden>${m.carousel.map(slide).join('')}</div>` : ''}
      <div data-pane="text" class="sns-pv-text" tabindex="0" hidden>${texts(m.captions)}</div>
      ${m.material ? `<div data-pane="material" class="sns-pv-text" tabindex="0" hidden><h5>${esc(m.material.title)}</h5>${m.material.images.map((f, i) => `<img src="${esc(url(f))}" alt="무료자료 그림 ${i + 1}">`).join('')}<p>${plain(m.material.text)}</p></div>` : ''}
      ${m.thread ? `<div data-pane="thread" class="sns-pv-text" tabindex="0" hidden>${texts(m.thread)}</div>` : ''}`;
  };
  // 비공개 보관함이라 볼 때마다 주소를 새로 받는다
  async function showPreview(c) {
    const token = await window.opsAuthToken(), fail = '완성본을 불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.';
    if (!token) throw new Error('login');
    const store = (path, opt) => fetch(`${SUPABASE_URL}/storage/v1/object/${path}`, Object.assign({ headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }, opt));
    const got = await store('authenticated/sns-edit/' + c.body.preview.path);
    if (!got.ok) throw new Error(fail);
    const m = await got.json(), pathOf = (f) => `preview/${c.id}/${f.sha.slice(0, 16)}.${f.ext}`;
    const res = await store('sign/sns-edit', { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: [m.reel].concat(m.carousel, m.material ? m.material.images : []).map(pathOf) }) });
    const signed = res.ok ? await res.json() : [];
    if (!signed.length || signed.some((x) => !x.signedURL)) throw new Error(fail);
    const urls = Object.fromEntries(signed.map((x) => [x.path, SUPABASE_URL + '/storage/v1' + x.signedURL]));
    const d = document.createElement('dialog');
    d.className = 'sns-pv'; d.setAttribute('aria-label', c.title + ' 완성본');
    d.innerHTML = previewBody(m, (f) => urls[pathOf(f)]);
    d.addEventListener('click', (ev) => {
      const t = ev.target.closest('[data-tab]'); if (!t) return;
      d.querySelectorAll('[data-tab]').forEach((x) => { x.classList.toggle('on', x === t); x.setAttribute('aria-pressed', x === t); });
      d.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== t.dataset.tab; });
      d.querySelectorAll('video').forEach((v) => v.pause());
    });
    d.addEventListener('error', (ev) => { if (d.open && /^(VIDEO|IMG)$/.test(ev.target.tagName)) toast('일부 파일이 안 보여요. 닫고 다시 눌러 주세요.'); }, true);
    d.addEventListener('close', () => { d.querySelectorAll('video').forEach((v) => v.pause()); d.remove(); });
    document.body.append(d); d.showModal();
  }
  const finalAsk = (c) => { const b = c.body, todo = [].concat(b.todo || []).filter(Boolean); return `'${c.title}' 완성본을 승인할까요?\n${b.preview ? "'완성본 보기'에서" : doneRoom(c) + '에서'} 완성본을 다 보셨을 때만 눌러 주세요.\n\n승인하면 자동으로:\n· 무료자료 공개\n· 릴스 ${b.upload_date} 인스타 ${b.upload_time || '20:00'} 예약, 페이스북·유튜브·틱톡·클립 20:00 예약${b.carousel_date ? `\n· 캐러셀 ${b.carousel_date} 12:00 예약` : ''}\n· 스레드 임시저장\n· 리틀리 DM 연결(앞에 올라갈 게시물이 있으면 그 직후)${todo.length ? '\n\n남은 확인:\n· ' + todo.join('\n· ') : ''}`; };
  // 하루 먼저 만들기: 다음 평일(금·토·일이면 월요일)
  const nextWeekday = (ds) => { const d = new Date(ds + 'T00:00:00Z'); do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() % 6 === 0); return d.toISOString().slice(0, 10); };
  const plansDated = () => S.cards.filter((c) => c.kind === 'plan' && c.body && c.body.upload_date);
  const planLine = (c) => `${esc(dayLabel(c.body.upload_date + 'T12:00:00+09:00'))} · ${esc(c.title)} · <span class="sns-st">${esc(c.status || SUGGEST)}</span>`;
  // ---------- 03. 업로드 달력 ----------
  const mine = () => S.posts.filter((p) => p.owner === 'me');
  function calView() {
    const [y, m] = S.month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;      // 월요일 시작
    const byDay = {};
    for (const p of mine()) if (p.posted_at && kstDate(p.posted_at).startsWith(S.month)) (byDay[kstDate(p.posted_at)] = byDay[kstDate(p.posted_at)] || []).push(p);
    const today = todayStr();
    const planned = {};
    for (const c of plansDated()) if (!DONE.includes(c.status)) (planned[c.body.upload_date] = planned[c.body.upload_date] || []).push(c);
    for (const c of carousels()) if (c.body.carousel_date >= today) (planned[c.body.carousel_date] = planned[c.body.carousel_date] || []).push({ title: '캐러셀: ' + c.title });
    let count = 0, empty = 0, cells = '';
    for (let i = 0; i < lead; i++) cells += '<div class="sns-day sns-day--pad"></div>';
    for (let d = 1; d <= days; d++) {
      const ds = `${S.month}-${String(d).padStart(2, '0')}`, ps = (byDay[ds] || []).sort((a, b) => a.posted_at.localeCompare(b.posted_at));
      count += ps.length; if (ds < today && (lead + d - 1) % 7 < 5 && !ps.some((p) => p.kind === '릴스')) empty++;
      cells += `<div class="sns-day${ps.length ? '' : ' sns-day--empty'}${ds === today ? ' sns-day--today' : ''}"><span class="sns-dnum">${d}${planned[ds] ? `<i class="sns-dot" title="${esc(planned[ds].map((c) => c.title).join(', '))}" aria-label="기획 예정 ${planned[ds].length}건"></i>` : ''}</span>
        ${ps.map((p) => `<a class="sns-post${p.is_ad ? ' sns-post--ad' : ''}" href="${esc(p.permalink || '#')}" target="_blank" rel="noopener" title="${esc(first(p.caption))}">
          ${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'sns-thumb-x',textContent:'${esc(p.kind || '')}'}))">` : `<span class="sns-thumb-x">${esc(p.kind || '')}</span>`}
          <span class="sns-pm">조회 ${fmt(p.views)} · 저장 ${fmt(p.saves)} · 공유 ${fmt(p.shares)} · 댓글 ${fmt(p.comments)}</span></a>`).join('')}</div>`;
    }
    const mv = (k) => `<button type="button" class="ops-btn" data-sns="month" data-k="${k}">${k < 0 ? '◀ 이전 달' : '다음 달 ▶'}</button>`;
    const open = plansDated().filter((c) => !DONE.includes(c.status));
    const todays = open.filter((c) => c.body.upload_date === today), late = open.filter((c) => c.body.upload_date < today);
    const todayLines = todays.map(planLine).concat(carousels().filter((c) => c.body.carousel_date === today).map((c) => `12:00 캐러셀 · ${esc(c.title)}`));
    return head('03', '메타 업로드 달력', '실제 업로드는 썸네일로, 기획 중인 건 예정일에 점으로 보여요. 자동으로 다시 올리거나 예약하지 않아요.')
      + `<div class="sns-duo"><div class="panel-card ops-card"><h4 class="sns-h">오늘 할 일 · ${esc(dayLabel(Date.now()))}</h4>${todayLines.length ? todayLines.map((l) => `<p class="sns-line">${l}</p>`).join('') : '<p class="ops-muted">오늘 예정된 기획이 없어요.</p>'}</div>
        <div class="panel-card ops-card"><h4 class="sns-h">밀린 일정 ${late.length}건</h4>${late.length ? late.map((c) => `<p class="sns-line">${planLine(c)}</p>`).join('') : '<p class="ops-muted">밀린 일정이 없어요.</p>'}</div></div>
      <p class="ops-muted">${RULE}. 예정일은 기획실 카드에서 직접 넣어요. 실제 업로드 ${mine().length}건.</p>
      <div class="ops-toolbar"><div class="sns-row">${mv(-1)}<b class="sns-month">${y}년 ${m}월</b>${mv(1)}</div>
        <div class="ops-muted">게시물 <b>${count}</b>개 · 릴스 없는 평일 <b>${empty}</b>일${S.month === today.slice(0, 7) ? '(어제까지)' : ''}</div></div>
      <div class="sns-cal">${DOW.map((w) => `<div class="sns-dow">${w}</div>`).join('')}${cells}</div>
      <p class="ops-muted">썸네일을 누르면 인스타 원본이 열려요. 숫자가 '–'이면 아직 안 읽은 값이에요. 흐린 칸은 광고 게시물이에요.</p>
      ${remakeView()}`;
  }
  function remakeView() {
    const since = Date.now() - 92 * 864e5;
    const pool = mine().filter((p) => !p.is_ad && p.posted_at && Date.parse(p.posted_at) >= since);
    const score = (p) => (p.saves || 0) + (p.shares || 0);
    const top = pool.filter((p) => score(p) > 0).sort((a, b) => score(b) - score(a) || (b.views || 0) - (a.views || 0)).slice(0, 3);
    const med = median(pool.map((p) => p.views));
    const cards = S.cards.filter((c) => c.kind === 'remake');
    if (!top.length) return '<div class="panel-card ops-card"><p class="ops-empty">최근 3개월에 저장·공유를 받은 게시물이 없어 다시 올릴 후보를 못 골라요.</p></div>';
    return `<div class="panel-card ops-card">
      <div class="panel-header"><div class="panel-title"><span>♻️</span><span>최근 3개월 상위 3개 — 리믹스 재업 제안</span></div></div>
      <p class="ops-muted">광고 게시물은 빼고 저장+공유가 많은 순으로 골랐어요. 조회수는 참고예요(3개월 중간값 ${fmt(med)}). 제안만 보여 주고 자동으로 다시 올리거나 예약하지 않아요.</p>
      ${top.map((p, i) => {
        const c = cards.find((x) => x.body && x.body.post_id === p.id), b = (c && c.body) || {};
        return `<div class="sns-remake"><div class="sns-top-head"><b>${i + 1}</b> <span>${esc(kstDate(p.posted_at))} · ${esc(p.kind)}</span>
            <span class="sns-num">저장 ${fmt(p.saves)} · 공유 ${fmt(p.shares)} · 댓글 ${fmt(p.comments)} · 조회 ${fmt(p.views)}</span>
            ${p.permalink ? `<a href="${esc(p.permalink)}" target="_blank" rel="noopener">원본</a>` : ''}</div>
          <p class="sns-cap">${esc(first(p.caption))}</p>
          ${c ? `<dl class="sns-an"><dt>왜 잘됐나</dt><dd>${esc(b.why)}</dd><dt>새 제목</dt><dd>${esc(c.title)}</dd><dt>첫 문장</dt><dd>${esc(b.hook)}</dd><dt>그대로 둘 것</dt><dd>${esc(b.keep)}</dd><dt>바꿀 것</dt><dd>${esc(b.change)}</dd></dl>
            <button type="button" class="ops-btn" data-sns="to-plan" data-id="${c.id}">기획 보드의 '${SUGGEST}'에 넣기</button>`
            : '<p class="ops-muted">재업 제안 초안이 아직 없어요. 클로드에게 "재업 제안 만들어 줘"라고 하면 채워요.</p>'}</div>`;
      }).join('')}</div>`;
  }

  // ---------- 04. 성과 (뮤즈 '콘텐츠 성과 돌아보기'처럼 게시물마다 썸네일 + 숫자 칸) ----------
  const DOWK = ['일', '월', '화', '수', '목', '금', '토'];
  const dayLabel = (ts) => { const d = kst(ts); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOWK[d.getUTCDay()]})`; };
  const tile = (label, v, text) => `<div class="sns-tile"><span>${label}</span><b>${v == null ? need : (text || fmt(v))}</b></div>`;
  function perfList() {
    const q = S.perf.q.trim().toLowerCase();
    const all = mine().filter((p) => !q || (p.caption || '').toLowerCase().includes(q));
    const xs = all.slice(0, S.perf.n);
    if (!xs.length) return '<p class="ops-empty">찾는 게시물이 없어요.</p>';
    return `<p class="ops-muted">전체 ${all.length}건 중 ${xs.length}건 표시 · 없는 숫자는 지어내지 않고 '자료 필요'로 둬요.</p>`
      + xs.map((p) => {
        const parts = [p.likes, p.comments, p.saves, p.shares];
        const rate = p.views && parts.every((v) => v != null) ? (parts.reduce((s, v) => s + v, 0) / p.views * 100).toFixed(1) + '%' : null;
        const ms = S.metrics.filter((m) => m.post_id === p.id), cp = (k) => ms.find((m) => m.checkpoint === k);
        const an = p.analysis || {};
        const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
        const notes = list(an.comments || an.why), fixes = list(an.improve || an.change);
        return `<article class="sns-item sns-item--perf">
          ${thumbHtml(p.thumb, p.permalink, p.kind || '')}
          <div class="sns-item-body">
            <div class="sns-item-meta"><span>${esc(dayLabel(p.posted_at))} · ${esc(p.kind || '게시물')}</span>${p.is_ad ? '<span class="sns-chip">광고</span>' : ''}${isBait(p) ? '<span class="sns-chip">댓글 키워드</span>' : ''}</div>
            <h4 class="sns-item-title">${esc(first(p.caption) || '(캡션 없음)')}</h4>
            ${p.permalink ? `<a class="ops-btn" href="${esc(p.permalink)}" target="_blank" rel="noopener">원본 보기 ↗</a>` : ''}
          </div>
          <div class="sns-tiles">${tile('저장', p.saves)}${tile('공유', p.shares)}${tile('댓글', p.comments)}${tile('좋아요', p.likes)}${tile('반응률', rate, rate)}${tile('조회수(참고)', p.views)}</div>
          ${ms.length ? `<p class="sns-cps">올린 뒤 조회 · 24시간 <b>${fmt((cp('24h') || {}).views)}</b> · 72시간 <b>${fmt((cp('72h') || {}).views)}</b> · 7일 <b>${fmt((cp('7d') || {}).views)}</b></p>` : ''}
          ${notes.length || fixes.length ? `<div class="sns-notes"><div><h5>분석 코멘트</h5><ul>${notes.map((t) => `<li>${esc(t)}</li>`).join('') || `<li>${need}</li>`}</ul></div>
            <div><h5>개선 사항</h5><ul>${fixes.map((t) => `<li>${esc(t)}</li>`).join('') || `<li>${need}</li>`}</ul></div></div>` : ''}
        </article>`;
      }).join('')
      + (all.length > xs.length ? `<button type="button" class="ops-btn sns-more-btn" data-sns="perf-more">7개 더 보기 (${all.length - xs.length}개 남음)</button>` : '');
  }
  function perfView() {
    const last = S.metrics.length ? S.metrics.map((m) => m.collected_at).sort().pop() : null;
    return head('04', '콘텐츠 성과 돌아보기', `최근 게시물을 7개씩 넘겨 봐요. 반응률 = (좋아요+댓글+저장+공유) ÷ 조회수. 숫자는 매일 21시에 자동으로 모아요(마지막 ${last ? esc(kst(last).toISOString().slice(0, 16).replace('T', ' ')) : '없음'}).`)
      + `<p class="ops-muted">잘됐는지는 <b>판매 → 무료자료 받은 수 → 상세페이지로 넘어간 수 → 저장·공유</b> 순으로 봐요. 조회수·팔로워는 참고만 해요.</p>${igTable()}
      <input class="sns-search" type="search" data-sns="perf-q" value="${esc(S.perf.q)}" placeholder="성과 볼 콘텐츠 제목 찾기" aria-label="성과 찾기">
      <div id="sns-list">${perfList()}</div>
      <details class="panel-card ops-card sns-compare"><summary><b>릴스 경과 시간별 비교표</b> <span class="ops-muted">24시간·72시간·7일끼리만 비교</span></summary>${compareView()}</details>`;
  }
  function compareView() {
    const byId = Object.fromEntries(S.posts.map((p) => [p.id, p]));
    const target = { '24h': 24, '72h': 72, '7d': 168 };
    // 기준선: 최근 릴스 조회자÷조회 중간값 (같은 형식끼리만 비교)
    const ratio = (m) => (m.views ? m.viewers / m.views : null);
    const base = median(S.metrics.filter((m) => byId[m.post_id] && byId[m.post_id].kind === '릴스').map(ratio));
    return `<p class="ops-muted">'조회자÷조회'는 새로 본 사람 비율로, 릴스끼리만 비교하고 조회자 수(절대값)는 옆에 두지 않아요. 기준선(최근 릴스 중간값) <b>${base == null ? '–' : base.toFixed(2)}</b> · ▲는 기준선 이상. 한 번 기록한 값은 고치지 않아요.</p>`
      + ['24h', '72h', '7d'].map((cp) => {
        const rows = S.metrics.filter((m) => m.checkpoint === cp && byId[m.post_id] && byId[m.post_id].kind === '릴스')
          .sort((a, b) => byId[b.post_id].posted_at.localeCompare(byId[a.post_id].posted_at));
        const late = (m) => Number(m.elapsed_h) > target[cp] * 1.25;
        return `<h4 class="sns-h">올린 뒤 ${cp === '7d' ? '7일' : cp.replace('h', '시간')} · ${rows.length}개</h4>
          ${rows.length ? `<div class="sns-table-wrap"><table class="sns-table"><thead><tr><th>올린 날</th><th>릴스</th><th>실제 경과</th><th>조회</th><th>좋아요</th><th>저장</th><th>공유</th><th>댓글</th><th>조회자÷조회</th></tr></thead><tbody>
            ${rows.map((m) => { const p = byId[m.post_id], r = ratio(m); return `<tr>
              <td>${esc(kstDate(p.posted_at))}</td><td class="sns-td-cap"><a href="${esc(p.permalink || '#')}" target="_blank" rel="noopener">${esc(first(p.caption).slice(0, 36))}</a></td>
              <td${late(m) ? ' class="sns-late" title="늦게 모은 값"' : ''}>${esc(m.elapsed_h)}시간${late(m) ? ' (늦음)' : ''}</td>
              <td>${fmt(m.views)}</td><td>${fmt(m.likes)}</td><td>${fmt(m.saves)}</td><td>${fmt(m.shares)}</td><td>${fmt(m.comments)}</td>
              <td>${r == null ? '–' : r.toFixed(2)}${r != null && base ? ` <span class="${r >= base ? 'sns-up' : 'sns-down'}">${r >= base ? '▲' : '▼'}</span>` : ''}</td></tr>`; }).join('')}
            </tbody></table></div>` : '<p class="ops-empty">이 묶음에 모인 값이 아직 없어요.</p>'}`;
      }).join('');
  }

  // ---------- 05. 스레드 ----------
  function threadView() {
    const cs = S.cards.filter((c) => c.kind === 'thread');
    return head('05', '릴스·게시물 → 스레드 글', '이미 만든 콘텐츠를 스레드 글로 바꿔요. 매일 8시 반에 초안 1개가 들어오고, 원글은 원진님이 직접 게시해요.')
      + (cs.length ? cs.map((c) => { const b = c.body || {}; return `<article class="sns-item sns-item--text"><div class="sns-item-body">
          <div class="sns-item-meta"><span>${esc(c.for_date || kstDate(c.created_at))}</span><span class="sns-grow"></span>${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">근거 게시물 ↗</a>` : ''}</div>
          <h4 class="sns-item-title">${esc(c.title)}</h4>
          <pre class="sns-pre">${esc(b.text)}</pre>
          <p class="ops-muted">근거: ${b.evidence ? esc(b.evidence) : need}</p>
          <div class="sns-row"><button type="button" class="ops-btn ops-btn--primary" data-sns="copy-card" data-id="${c.id}">본문 복사</button>
            <button type="button" class="ops-btn" data-sns="card-del" data-id="${c.id}">지우기</button></div></div></article>`; }).join('')
        : '<p class="ops-empty">스레드 초안이 아직 없어요. 매일 8시 반에 1개씩 들어와요.</p>');
  }

  // ---------- 06. 프로필 ----------
  function profileView() {
    const pf = S.profile;
    const top = head('06', '내 계정 프로필 체크하기', '프로필을 12개 항목·100점으로 점검해요. 고치는 건 원진님이 인스타에서 직접 해요.');
    if (!pf) return top + '<p class="ops-empty">아직 점검 기록이 없어요. 클로드에게 "프로필 점검해 줘"라고 하면 채워요.</p>';
    const now = pf.now || {};
    return top + `<div class="sns-score"><div><span>점수</span><b>${fmt(pf.score)}<small>/100</small></b></div><div><span>고친 뒤 예상</span><b>${fmt(pf.expect)}<small>/100</small></b></div>
        <div><span>게시물</span><b>${fmt(now.posts)}</b></div><div><span>팔로워</span><b>${fmt(now.followers)}</b></div></div>
      <p class="ops-muted">점검일 ${esc(pf.checked)} · ${esc(pf.source || '')}</p>
      ${pf.after ? `<div class="sns-duo"><div class="panel-card ops-card"><h4 class="sns-h">지금 프로필</h4><p class="sns-pname">${esc(now.name)}</p><pre class="sns-pre">${esc(pf.bio_now || '')}</pre><p class="ops-muted">${esc(now.link || '')}</p></div>
        <div class="panel-card ops-card sns-after"><h4 class="sns-h">바꾼 뒤 프로필 (수정안)</h4><p class="sns-pname">${esc(pf.after.name)}</p><pre class="sns-pre">${esc(pf.after.bio)}</pre>
          <button type="button" class="ops-btn ops-btn--primary" data-sns="copy-profile">수정안 복사</button></div></div>` : ''}
      <div class="panel-card ops-card"><h4 class="sns-h">고칠 순서 (점수를 많이 잃은 순)</h4>
        <ol class="sns-fixes">${(pf.fixes || []).map((x) => `<li><b>${esc(x.title)}</b>${x.gain ? ` <span class="sns-chip">${esc(x.gain)}</span>` : ''}<p>${esc(x.detail)}</p></li>`).join('')}</ol></div>
      <div class="panel-card ops-card"><h4 class="sns-h">항목별 점수</h4>
        <ul class="sns-bars">${(pf.items || []).map((x) => `<li><span>${esc(x.name)}</span><span class="sns-bar" role="img" aria-label="${x.score}/${x.max}점"><i style="width:${Math.round(x.score / x.max * 100)}%"></i></span><b>${x.score}/${x.max}</b><p>${esc(x.why)}</p></li>`).join('')}</ul></div>
      <div class="panel-card ops-card"><h4 class="sns-h">점검할 때 프로필</h4><dl class="sns-rows">
        <dt>이름 칸</dt><dd>${esc(now.name) || need}</dd><dt>링크</dt><dd>${esc(now.link) || need}</dd><dt>하이라이트</dt><dd>${esc(now.highlights) || need}</dd><dt>고정 게시물</dt><dd>${esc(now.pinned) || need}</dd></dl></div>`;
  }

  // ---------- 07. 팔로워 ----------
  function fanView() {
    const fol = S.profile && S.profile.now ? S.profile.now.followers : null;
    const posts = mine().filter((p) => !p.is_ad);
    const avg = (xs, k) => { const v = xs.map((p) => p[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null; };
    const rows = TOPICS.map((t) => t[0]).concat(['기타']).map((t) => { const xs = posts.filter((p) => topicOf(p.caption) === t); return { t, n: xs.length, views: avg(xs, 'views'), saves: avg(xs, 'saves'), shares: avg(xs, 'shares'), comments: avg(xs, 'comments') }; })
      .filter((r) => r.n).sort((a, b) => (b.saves || 0) - (a.saves || 0) || (b.views || 0) - (a.views || 0));
    return head('07', '팔로워 관심사 분석하기', '내 게시물에 어떤 주제가 저장·공유를 많이 받는지로 관심사를 봐요(광고 게시물 제외).')
      + `<p class="ops-muted">팔로워 ${fol == null ? '–' : fmt(fol) + '명'}${S.profile ? `(${esc(S.profile.checked)} 기준)` : ''}. 인스타 인사이트의 팔로워 나이·지역 자료는 팔로워 100명부터 보여서, 지금은 게시물 반응(팔로워와 처음 본 사람 합산)으로 판단해요.</p>
      <div class="sns-trio">${[['A', '직장인 월 +100만 원', '퇴근 후 부업·무자본 시작 순서'], ['B', '육아·경단맘', '집에서 할 수 있는 일·시간 쪼개기'], ['C', 'N잡러·1인 사업자', 'AI 활용·업무 자동화·수익 구조']]
        .map(([k, n, w]) => `<div class="panel-card ops-card"><h4 class="sns-h">타깃 ${k} · ${n}</h4><p class="ops-muted">${w}에 반응하는 층</p><p>${need} · 댓글 원문</p></div>`).join('')}</div>
      ${S.dir.buyers ? `<p class="ops-muted">${esc(S.dir.buyers)}</p>` : ''}
      <p class="ops-muted">댓글 원문이 있어야 타깃별 반응을 나눌 수 있어요. 근거 없는 비율 추정은 하지 않아요. 댓글 캡처나 텍스트를 클로드에게 주면 정리해요.</p>
      <h4 class="sns-h">주제별 반응</h4>
      ${rows.length ? `<div class="panel-card ops-card"><div class="sns-table-wrap"><table class="sns-table"><thead><tr><th>주제</th><th>게시물</th><th>평균 조회</th><th>평균 저장</th><th>평균 공유</th><th>평균 댓글</th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr${i === 0 ? ' class="sns-best"' : ''}><td>${esc(r.t)}${i === 0 ? ' <span class="sns-chip">저장 1위</span>' : ''}</td><td>${r.n}</td><td>${fmt(r.views)}</td><td>${fmt(r.saves)}</td><td>${fmt(r.shares)}</td><td>${fmt(r.comments)}</td></tr>`).join('')}
        </tbody></table></div><p class="ops-muted">주제는 캡션 낱말로 묶었어요. 저장이 많은 주제 = 다시 보려고 모아 두는 주제예요.</p></div>` : '<p class="ops-empty">내 게시물 기록이 아직 없어요.</p>'}`;
  }

  const ideaBody = (c, b) => `<dl class="sns-an"><dt>첫 문장</dt><dd>${esc(b.hook)}</dd><dt>근거</dt><dd>${esc(b.evidence)}</dd><dt>대본 방향</dt><dd>${esc(b.direction)}</dd></dl>
    ${S.cards.some((x) => x.kind === 'plan' && x.body && x.body.from === c.id) ? '<span class="ops-muted">기획 보드에 있음</span>' : `<button type="button" class="ops-btn" data-sns="to-plan" data-id="${c.id}">기획에 추가 (${SUGGEST})</button>`}`;

  // ---------- 02. 기획실 (기획 보드 · 첫 멘트 만들기) ----------
  const CAROUSEL = [['과정 공개형', '표지 영상 → 과정·전환 장 → 결과 장 → 프로필 CTA'], ['비교표 저장형', '표지 영상 → 비교표 정적 장 → 판단 기준 → CTA'],
    ['체크리스트 복붙형', '표지 영상 → 복붙 문장·체크리스트 정적 장 → CTA'], ['실수·손실 회피형', '표지 영상(실수 장면) → 왜 손해인지 → 올바른 순서 → CTA']];
  // ---------- 오늘: 아침에 볼 순서 (sns_setting 'today'는 매일 08:30 예약 작업이 채움) ----------
  function todayView() {
    const t = S.today || {}, today = todayStr();
    const plans = S.cards.filter((c) => c.kind === 'plan');
    const cands = plans.filter((c) => (c.status || SUGGEST) === SUGGEST && c.body && c.body.upload_date >= today && c.body.upload_date <= nextWeekday(today))
      .sort((a, b) => a.body.upload_date.localeCompare(b.body.upload_date));
    const busy = plans.filter(isBusy), wait = plans.filter((c) => c.status === '완성본 확인' || (['기획 승인', '제작 중'].includes(c.status) && !isBusy(c)));
    const li = (a) => (a && a.length ? `<ul class="sns-today-list">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="ops-muted">${need}</p>`);
    const cand = (c) => { const b = c.body || {}; return `<div class="sns-kcard"><p class="ops-muted">${esc(dayLabel(b.upload_date + 'T12:00:00+09:00'))} 편</p><div class="sns-row"><b>${esc(c.title)}</b>${b.recommend ? '<span class="sns-chip sns-chip--on">추천</span>' : ''}${b.save_worthy ? '<span class="sns-chip">캐러셀감</span>' : ''}</div>
      ${b.material ? `<p>자료: ${esc(b.material)}</p>` : ''}${b.keyword ? `<p>댓글 키워드 <b>${esc(b.keyword)}</b></p>` : ''}${b.carousel ? `<p>캐러셀: ${esc(b.carousel)}</p>` : ''}${b.why ? `<p>${esc(b.why)}</p>` : ''}${refHtml(b, c.source_url, true)}${b.evidence ? `<p class="ops-muted">근거: ${esc(b.evidence)}</p>` : ''}
      <div class="sns-row">${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">근거 링크</a>` : ''}<span class="sns-grow"></span>${approveHtml(c)}</div></div>`; };
    const sec = (n, title, inner) => `<div class="panel-card ops-card sns-today"><h4 class="sns-h"><span class="sns-today-no">${n}</span>${title}</h4>${inner}</div>`;
    const d = S.dir, topic = (d.topics || {})[kst(Date.now()).getUTCDay()];
    const dirBox = d.goal ? `<div class="sns-score"><div><span>목표</span><b>${esc(d.goal)}</b></div><div><span>이번 달 인스타 판매</span><b>${S.ig && igRows().length ? fmt(S.ig.month.sales) + '건' : need}</b></div>
        <div><span>오늘 릴스 주제</span><b>${esc(topic || '없음')}</b></div><div><span>이번 주 캐러셀(기획 카드)</span><b>${carouselWeek()}<small>/3</small></b></div></div>
      <p class="ops-muted">${esc(d.note || '')}</p>` : '';
    const stale = t.date && t.date !== today ? `<p class="sns-warn">아침 보고가 아직 안 돌았어요(마지막 ${esc(t.date)}). 컴퓨터와 Claude 앱이 켜져 있으면 08:30에 채워져요.</p>` : '';
    return head('오늘', '아침에 볼 순서', '위에서부터 차례로 보면 돼요. 후보와 완성본 모두 여기서 승인할 수 있어요. \'완성본 보기\'로 영상·캐러셀·글·무료자료·스레드를 확인하고 눌러 주세요.') + stale + dirBox
      + (busy.length ? sec('▶', '지금 진행 중', `<ul class="sns-today-list">${busy.map((c) => `<li>${esc(c.title)}${progressHtml(c)}</li>`).join('')}</ul>`) : '')
      + sec(1, '승인할 것', (cands.length ? `<div class="sns-trio">${cands.map(cand).join('')}</div>` : '')
        + (wait.length ? `<ul class="sns-today-list">${wait.map((c) => `<li>${esc(c.title)} · <b>${esc(c.status)}</b>${c.status === '완성본 확인' ? ' ' + previewHtml(c) + ' ' + finalHtml(c) : ''}</li>`).join('')}</ul>` : '')
        + (!cands.length && !wait.length ? li(busy.length ? ['승인할 것 없음'] : t.approve) : ''))
      + sec(2, '오늘 나갈 것', li(t.today)) + sec(3, '어제 결과', li(t.yesterday)) + sec(4, '문제', li(t.problems)) + sec(5, '블로그·스레드', li(t.blog_thread))
      + `<p class="ops-muted">${RULE}</p>`;
  }

  function planView() {
    const pill = (k, label) => `<button type="button" class="sns-pill${S.planMode === k ? ' on' : ''}" data-sns="plan-mode" data-k="${k}" aria-pressed="${S.planMode === k}">${label}</button>`;
    return head('02', '콘텐츠 기획실', '후보는 \'제안·미확정\' 칸에 들어와요. \'기획 승인\'을 누르면 바로 제작을 시작해요. 예약·게시는 \'완성본 승인\' 뒤에만 해요.')
      + `<div class="sns-filters">${pill('board', '기획 보드')}${pill('hook', '첫 멘트 만들기')}</div>`
      + (S.planMode === 'hook' ? hookView() : boardView());
  }
  function boardView() {
    const ideas = S.cards.filter((c) => c.kind === 'idea' && !S.cards.some((x) => x.kind === 'plan' && x.body && x.body.from === c.id));
    const plans = S.cards.filter((c) => c.kind === 'plan');
    const col = (st) => { const cs = plans.filter((c) => (c.status || SUGGEST) === st); return `<div class="sns-col${st === SUGGEST ? ' sns-col--suggest' : ''}"><h5>${st} <span>${cs.length}</span></h5>
      ${cs.map((c) => `<div class="sns-kcard"><b>${esc(c.title)}</b>${c.body && c.body.hook ? `<p>${esc(c.body.hook)}</p>` : ''}
        <div class="sns-row">${c.body && c.body.format ? `<span class="sns-chip">${esc(c.body.format)}</span>` : ''}${c.body && c.body.topic ? `<span class="sns-chip">${esc(c.body.topic)}</span>` : ''}</div>
        ${c.body && c.body.recommend ? '<span class="sns-chip sns-chip--on">추천</span>' : ''}${c.body && c.body.why ? `<p>${esc(c.body.why)}</p>` : ''}${refHtml(c.body, c.source_url)}${c.body && c.body.error ? `<p class="sns-warn">막힘: ${esc(c.body.error)}</p>` : ''}
        ${previewHtml(c)}${(c.status || SUGGEST) === SUGGEST ? approveHtml(c) : ''}${c.status === '완성본 확인' ? finalHtml(c) : ''}${progressHtml(c)}
        ${c.body && c.body.keyword ? `<p>댓글 키워드 <b>${esc(c.body.keyword)}</b></p>` : ''}${c.body && c.body.material ? `<p>자료: ${esc(c.body.material)}</p>` : ''}
        ${c.body && c.body.carousel_date ? `<p>캐러셀 ${esc(c.body.carousel_date)} 12:00</p>` : ''}
        <label class="sns-date">업로드일 <input type="date" data-sns="plan-date" data-id="${c.id}" value="${esc((c.body && c.body.upload_date) || '')}"></label>
        <div class="sns-row"><select data-sns="stage" data-id="${c.id}" aria-label="단계 바꾸기">${[SUGGEST].concat(STAGES).filter((s) => !(roomOf(c) && s === '기획 승인' && c.status !== s)).map((s) => `<option${s === (c.status || SUGGEST) ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <button type="button" class="ops-btn" data-sns="card-del" data-id="${c.id}" aria-label="삭제">✕</button></div></div>`).join('')}</div>`; };
    return `${ideas.length ? `<div class="panel-card ops-card"><div class="panel-header"><div class="panel-title"><span>⭐</span><span>추천 아이디어 ${ideas.length}</span></div></div>
        ${ideas.map((c) => { const b = c.body || {}; return `<div class="sns-remake"><div class="sns-top-head"><b>${esc(c.title)}</b>${b.format ? `<span class="sns-chip">${esc(b.format)}</span>` : ''}<span class="sns-grow"></span>${c.source_url ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">근거 링크</a>` : ''}</div>${ideaBody(c, b)}</div>`; }).join('')}
        <p class="ops-muted">추가하면 '${SUGGEST}' 칸에만 들어가요. 날짜·예약·게시는 자동으로 하지 않아요.</p></div>` : ''}
      <form class="sns-inline" data-sns-form="plan"><input name="title" placeholder="새 아이디어 제목" required><button class="ops-btn ops-btn--primary">아이디어 칸에 추가</button></form>
      <p class="ops-muted">${RULE}</p>
      <div class="sns-board">${[SUGGEST].concat(STAGES).map(col).join('')}</div>
      <div class="panel-card ops-card"><h4 class="sns-h">캐러셀 템플릿 (뮤즈에서 쓰던 골격)</h4>
        <ul class="sns-tpl">${CAROUSEL.map(([n, f]) => `<li><b>${n}</b><span>${f}</span></li>`).join('')}</ul>
        <p class="ops-muted">캐러셀은 주 3개, 저장해 둘 만한 릴스 주제로 다음 날 만들어요. 고를 때는 04 성과 탭을 봐요.</p></div>`;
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
    return head('08', '영상 편집', '직접 찍은 토킹헤드·브이로그용이에요. 매일 올리는 릴스는 기획 승인 뒤 자동으로 만들어져 여기서 편집하지 않아요. 영상을 올리면 자막·제목을 넣어 mp4와 SRT로 만들어요. 게시·예약은 하지 않아요.') + `<div class="sns-edit">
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
    const nav = document.getElementById('sns-subnav');
    if (nav) {
      const cnt = S.loaded ? { ref: refItems().length, plan: S.cards.filter((c) => c.kind === 'plan').length, cal: mine().length, perf: mine().length, thread: S.cards.filter((c) => c.kind === 'thread').length, profile: S.profile ? (S.profile.fixes || []).length : 0 } : {};
      nav.innerHTML = TABS.map(([k, label], i) => `<button type="button" class="sns-tab${S.sub === k ? ' active' : ''}" data-sns-sub="${k}" aria-pressed="${S.sub === k}"><small>${i ? String(i).padStart(2, '0') : '아침'}</small><span>${label}</span>${cnt[k] ? `<em>${cnt[k]}</em>` : ''}</button>`).join('');
    }
    if (S.error === 'login') { el.innerHTML = `<div class="ops-login"><strong>🔒 로그인하면 보이는 비공개 정보예요</strong><p>로그인은 정산·매출 탭에서 한 번 하면 여기서도 그대로 쓰입니다.</p><button type="button" class="ops-btn ops-btn--primary" data-pn="goto-login">로그인하러 가기</button></div>`; return; }
    if (S.error === 'not_owner') { el.innerHTML = '<div class="ops-login"><strong>이 계정은 소유자로 등록되지 않아 볼 수 없어요.</strong></div>'; return; }
    if (!S.loaded) { el.innerHTML = `<p class="ops-empty">${S.error ? esc(S.error) + ' · 잠시 뒤 다시 열어 주세요.' : '불러오는 중…'}</p>`; return; }
    const err = S.error ? `<p class="ops-empty">${esc(S.error)}</p>` : '';
    const views = { today: todayView, ref: refView, plan: planView, cal: calView, perf: perfView, thread: threadView, profile: profileView, fan: fanView, edit: editView };
    el.innerHTML = err + (views[S.sub] || refView)();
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
    if (a === 'ref-f') { S.ref[b.dataset.k] = b.dataset.v; return render(); }
    if (a === 'ref-acc') { S.ref.accounts = !S.ref.accounts; return render(); }
    if (a === 'plan-mode') { S.planMode = b.dataset.k; return render(); }
    if (a === 'perf-more') { S.perf.n += 7; const l = document.getElementById('sns-list'); if (l) l.innerHTML = perfList(); return; }
    if (a === 'acc-region') { const x = S.accounts.find((c) => c.id === id); return act(() => upd('sns_account', id, { region: x.region === '해외' ? '국내' : '해외', updated_at: new Date().toISOString() })); }
    if (a === 'post-plan') { const p = S.posts.find((x) => x.id === id), an = p.analysis || {}; return act(() => ins('sns_card', { kind: 'plan', status: SUGGEST, title: an.my_title || first(p.caption).slice(0, 60), source_url: p.permalink, body: { from: p.id, hook: an.my_hook, format: p.kind, direction: an.structure, evidence: `@${p.owner} ${ratioOf(p) ? `평소의 ${ratioOf(p)}배 · 조회 ${fmt(p.views)} · ` : ''}좋아요 ${p.likes ?? '–'} · 댓글 ${p.comments ?? '–'}`, ref: refOf(p) } })).then(() => toast("기획실 '제안·미확정' 칸에 넣었어요.")); }
    if (a === 'approve') { if (!confirm(`'${card.title}' 기획을 승인할까요?\n바로 제작을 시작해요(게시·예약은 하지 않아요).`)) return; return act(() => upd('sns_card', id, { status: '기획 승인', updated_at: new Date().toISOString() })).then(() => toast('기획 승인했어요. 곧 제작을 시작해요.')); }
    if (a === 'preview') { b.disabled = true; return showPreview(card).catch((e) => toast(e.message === 'login' ? '로그인이 필요해요.' : e.message)).finally(() => { b.disabled = false; }); }
    if (a === 'final') {
      if (!canFinal(card) || !confirm(finalAsk(card))) return;
      const at = new Date().toISOString(), b0 = card.body;
      // updated_at이 화면과 같을 때만 저장: 그사이 완성본이 바뀌었으면 승인되지 않는다
      return act(async () => {
        const rows = await rest(`sns_card?id=eq.${id}&status=eq.${encodeURIComponent('완성본 확인')}&updated_at=eq.${encodeURIComponent(card.updated_at)}`, { method: 'PATCH', prefer: 'return=representation', body: { status: '콘텐츠 승인', updated_at: at, body: Object.assign({}, b0, { approved: { by: 'button', at, upload_date: b0.upload_date, upload_time: b0.upload_time || '20:00', carousel_date: b0.carousel_date || null } }) } });
        toast(rows && rows.length ? '완성본 승인했어요. 곧 업로드를 시작해요.' : '그사이 카드가 바뀌었어요. 다시 보고 눌러 주세요.');
      });
    }
    if (a === 'acc-toggle') { const x = S.accounts.find((c) => c.id === id); return act(() => upd('sns_account', id, { status: x.status === '지정' ? '후보' : '지정', updated_at: new Date().toISOString() })); }
    if (a === 'acc-del') { if (!confirm(`@${b.dataset.h} 계정을 목록에서 뺄까요? (모아 둔 게시물 기록은 남아요)`)) return; return act(() => del('sns_account', id)); }
    if (a === 'muse-refs') return act(() => rest('sns_account', { method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates', body: MUSE_REFS.map((h) => ({ handle: h, status: '지정', region: '국내', source: '뮤즈 레퍼런스 계정(2026-12-21)' })) }));
    if (a === 'month') { const [y, m] = S.month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + Number(b.dataset.k), 1)); S.month = d.toISOString().slice(0, 7); return render(); }
    if (a === 'to-plan') { const bd = card.body || {}; return act(() => ins('sns_card', { kind: 'plan', status: SUGGEST, title: card.title, source_url: card.source_url, body: { from: card.id, hook: bd.hook, format: bd.format || bd.kind, direction: bd.direction || bd.change, evidence: bd.evidence || bd.why } })); }
    if (a === 'card-del') { if (!confirm('이 카드를 지울까요?')) return; return act(() => del('sns_card', id)); }
    if (a === 'copy-profile') { const af = S.profile.after; return copy(af.name + '\n' + af.bio); }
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
    if (a === 'ref-q' || a === 'perf-q') { const l = document.getElementById('sns-list'); if (a === 'ref-q') S.ref.q = t.value; else { S.perf.q = t.value; S.perf.n = 7; } if (l) l.innerHTML = a === 'ref-q' ? refList() : perfList(); return; }
    if (a === 'clip-start' || a === 'clip-end') { S.edit.clips[Number(t.dataset.i)][a === 'clip-start' ? 'start' : 'end'] = t.value; return; }
    if (a === 'hook-draft') { S.hooks = Object.assign({ type: 'info', tone: 'jondaet', list: null }, S.hooks, { draft: t.value }); return; }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target, a = t.dataset && t.dataset.sns;
    if (a === 'plan-date') { const c = S.cards.find((x) => x.id === t.dataset.id); return act(() => upd('sns_card', c.id, { body: Object.assign({}, c.body, { upload_date: t.value || null }), updated_at: new Date().toISOString() })); }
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
      return act(() => ins('sns_account', { handle, status: v.status, region: v.region || '국내', note: v.note || null, source: '직접 입력' }));
    }
    if (kind === 'post') {
      if (!/^https:\/\/(www\.)?instagram\.com\/(p|reel)\/[\w-]+/.test(v.permalink.trim())) return toast('인스타 게시물 링크(…/p/… 또는 …/reel/…)를 넣어 주세요.');
      const caption = v.caption || '';
      return act(() => ins('sns_post', { owner: v.owner, kind: v.kind, posted_at: v.date + 'T12:00:00+09:00', permalink: v.permalink.trim(), likes: Number(v.likes), comments: Number(v.comments), caption, comment_bait: baitRe.test(caption), source: '직접 입력', checked_at: new Date().toISOString() }));
    }
    if (kind === 'plan') return act(() => ins('sns_card', { kind: 'plan', status: SUGGEST, title: v.title.trim() }));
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
  window.__snsSelfTest = () => {
    console.assert(nextWeekday('2026-12-24') === '2026-12-25' && ['2026-12-25', '2026-12-26', '2026-12-27'].every((d) => nextWeekday(d) === '2026-12-28'), '다음 평일 계산 틀림');
    console.assert(!approveHtml({ id: 'x', body: { room: '기획' } }).includes('data-sns="approve"') && approveHtml({ id: 'x', body: {} }).includes('data-sns="approve"'), '방 카드 승인 버튼 틀림');
    console.assert(!previewHtml({ id: 'x', body: {} }) && previewHtml({ id: 'x', body: { preview: { path: 'p.json' } } }).includes('data-sns="preview"'), '완성본 보기 버튼 틀림');
    const pv = previewBody({ reel: { sha: 'r', ext: 'mp4' }, carousel: [{ sha: 'a', ext: 'mp4' }, { sha: 'b', ext: 'jpg' }], captions: [{ title: '틱톡', text: '<b>글' }], material: { title: '자료', text: '## 소제목\n<i>본문', images: [{ sha: 'm', ext: 'jpg' }] }, thread: [{ title: '1/2 본문', text: '스레드글' }] }, (f) => f.sha);
    console.assert(pv.includes('캐러셀 2장') && pv.includes('<img src="b"') && !pv.includes('<b>글') && pv.includes('<b>소제목</b>') && !pv.includes('<i>본문') && pv.includes('<img src="m"') && pv.includes('스레드글'), '완성본 보기 창 틀림');
    console.assert(!previewBody({ reel: { sha: 'r' }, carousel: [], captions: [] }, (f) => f.sha).includes('캐러셀'), '캐러셀 없는 편 틀림');
    const fin = (b, status) => canFinal({ id: 'x', status: status || '완성본 확인', body: Object.assign({ upload_date: '2026-12-30', files: { reel: 'r', pack: 'p' } }, b) });
    console.assert(fin({}) && !fin({}, '제작 중') && !fin({ test: true }) && !fin({ error: 'x' }) && !fin({ files: {} }) && !fin({ upload_date: null }), '완성본 승인 버튼 조건 틀림');
    console.assert(finalAsk({ title: 't', body: { upload_date: '2026-12-30', upload_time: '18:00' } }).includes('인스타 18:00') && finalAsk({ title: 't', body: { upload_date: '2026-12-30' } }).includes('인스타 20:00'), '승인 창 업로드 시각 틀림');
    const at = Date.parse('2026-12-30T11:08:00+09:00'), pg = (status, body) => progressHtml({ status, body }, at);
    console.assert(nextRun(RUNS.publish, at) === '오늘 11:27' && nextRun(RUNS.publish, Date.parse('2026-12-30T12:30:00+09:00')) === '오늘 14:27' && nextRun(RUNS.publish, Date.parse('2026-12-30T19:30:00+09:00')) === '내일 9:27' && nextRun(RUNS.make, Date.parse('2027-01-02T19:30:00+09:00')) === '월요일 9:15', '다음 시작 시각 틀림');
    console.assert(hm('2026-12-30 01:14:55.925939+00') === '10:14' && hm('') === '', '시작 시각 읽기 틀림');
    console.assert(pg('콘텐츠 승인', { approved: {} }).includes('11:27') && !pg('콘텐츠 승인', {}) && !pg('기획 승인', { error: 'x' }) && !pg('제작 중', { room: '제작' }), '진행 상황 조건 틀림');
    const up = pg('콘텐츠 승인', { approved: {}, publish_started_at: '2026-12-30 02:27:00+00', publish: { material: '공개 확인', tiktok: '직접 필요: 로그인' } });
    console.assert(up.includes('11:27 시작') && up.includes('끝남: 무료자료 공개') && up.includes('직접 올려야 해요: 틱톡') && up.includes('남음: 인스타, 페이스북') && !up.includes('캐러셀') && !up.includes('블로그'), '업로드 진행 표시 틀림');
    console.assert(pg('콘텐츠 승인', { approved: {}, publish_started_at: 'x', gmail_draft: 'x' }).includes('블로그 초안') && pg('예약', { publish: { blog: '지메일 임시저장 확인' } }).includes('블로그 초안') && !pg('예약', { publish: { thread: '임시저장', blog: '초안 없음' } }).includes('블로그'), '블로그 초안 표시 틀림');
    const lc = [['12-29', '20:00', '12-30', { reel: '37', carousel: '38' }], ['12-30', '18:00', '12-31'], ['12-31', '20:00']].map(([d, t, cd, rows]) => ({ kind: 'plan', status: '예약', body: { upload_date: '2026-' + d, upload_time: t, carousel_date: cd && '2026-' + cd, littly_rows: rows } }));
    const lt = lc.map((x) => littlyHtml(x, lc, at));
    console.assert(lt[0] === '리틀리 릴스: <b>세팅 완료</b><br>리틀리 캐러셀: <b>세팅 완료</b>' && lt[1] === '리틀리 릴스: 12/30 12:47쯤 세팅 예정<br>리틀리 캐러셀: 12/30 18:47쯤 세팅 예정' && lt[2] === '리틀리 릴스: 12/31 12:47쯤 세팅 예정', '리틀리 예정 시각 틀림');
    console.assert(littlyHtml(lc[2], [lc[2]], Date.parse('2027-01-02T21:00:00+09:00')).includes('1/4 10:47'), '리틀리 일요일 건너뛰기 틀림');
    const rp = { id: 'p', owner: 'h', permalink: 'u', views: 10, analysis: { ratio: 3.5, video: { seconds: 30, cuts: 2, first3: '<b>', flow: ['가', '나'] } } };
    console.assert([{ score: 9, date: '1' }, { score: 1, date: '1', ratio: 3 }, { score: 0, date: '1', ratio: 5 }].sort(refSort).map((x) => x.ratio || 0).join() === '5,3,0', '배수 순위 틀림');
    console.assert(refOf(rp).video && refHtml({ ref: refOf(rp) }).includes('가<br>나') && refHtml({ ref: refOf(rp) }).includes('<dd>&lt;b&gt;'), '기획 카드 분석 틀림');
    const keep = S.posts; S.posts = [{ id: 'q', owner: 'k', permalink: 'https://x/1', views: 202000, comments: 5, analysis: { ratio: 3, structure: '걱정 → 뒤집기' } }];
    const rh = refHtml({ ref: { post: 'q', handle: 'k', url: 'https://x/1', views: 100000, video: null }, direction: '우리<b>' }, 'https://x/1', true);
    console.assert(rh.includes('구조를 빌린 게시물') && rh.includes('조회 10만') && rh.includes('걱정 → 뒤집기') && rh.includes('우리&lt;b&gt;') && rh.includes(' open'), '빌린 게시물 표시 틀림');
    console.assert(refHtml({}, 'https://x/1').includes('근거로 본 게시물') && refHtml({}, 'https://x/2').includes('기록 없음') && man(38900) === '3.8만' && man(999) === '999', '빌린 게시물 없는 카드 틀림'); S.posts = keep;
    console.assert(!refHtml({}) && !refHtml(null) && !videoHtml({ error: 'x' }, '') && refOf({ id: 'p', analysis: { video: { error: 'x' } } }).video === null, '분석 없는 글 틀림');
    // 후킹 규칙 점검: 재료 없는 구조는 안 나오고, 있는 재료만 쓴다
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
