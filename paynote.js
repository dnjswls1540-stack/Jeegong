// =========================================================
// 지공의 페이노트 > 광고 (2026-12-01) · 광고 운영 (2026-12-10) — 로그인해야 보이는 비공개 화면
//   판매 페이지 CCTV(Supabase 'jeegong-paynote-cctv')의 집계 숫자만 받아 그린다.
//   서버(Edge Function 'report')가 대시보드 로그인 토큰으로 소유자(ops_is_owner)를 확인한 뒤에만 숫자를 준다.
//   방문 기록 원본·개인정보는 받지 않는다. app.js 의 escapeHtml, ops.js 의 window.opsAuthToken 을 쓴다.
// =========================================================
(function () {
  const REPORT_URL = 'https://oidudfidjvrydfcopjbm.supabase.co/functions/v1/report';
  const SUB_KEY = 'jeegong_paynote_sub';
  const esc = (s) => escapeHtml(s == null ? '' : String(s));
  const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const n0 = (v) => Number(v || 0).toLocaleString('ko-KR');
  const won = (v) => n0(Math.round(v || 0)) + '원';
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '–');
  const SRC = { meta: '메타 광고', threads: '스레드', instagram: '인스타그램', facebook: '페이스북', search: '검색(네이버·구글 등)', littly: '리틀리', direct: '직접 입력·북마크', other: '기타 사이트', none: 'CLASS 거치지 않음' };
  const DEV = { mobile: '휴대폰', desktop: 'PC', tablet: '태블릿', unknown: '알 수 없음' };
  const PROD = { ebook: '전자책', vod: 'VOD', consulting: '1:1 컨설팅', unknown: '상품 미확인' };
  const WEEK = ['', '월', '화', '수', '목', '금', '토', '일'];

  const S = { from: addDays(kstToday(), -6), to: kstToday(), preset: '7', test: false, data: null, error: null, loading: false, sub: 'ads', hm: 'v' };
  try { S.sub = localStorage.getItem(SUB_KEY) || 'ads'; } catch (e) {}

  async function load() {
    if (S.loading) return;
    const token = window.opsAuthToken ? await window.opsAuthToken() : null;
    if (!token) { S.data = null; S.error = 'login'; return render(); }
    S.loading = true; S.error = null; render();
    try {
      const res = await fetch(REPORT_URL, {
        method: 'POST', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: S.from, to: S.to, include_test: S.test }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) S.error = 'login';
      else if (res.status === 403) S.error = 'not_owner';
      else if (!res.ok) S.error = '불러오기 실패(' + res.status + ')';
      else S.data = body;
    } catch (e) { S.error = '네트워크 오류'; }
    S.loading = false; render();
  }

  // TO DO LIST의 AI 추천(todo.js)이 쓰는 최신 광고 브리핑 결과
  window.paynoteOps = async () => {
    const token = window.opsAuthToken ? await window.opsAuthToken() : null;
    if (!token) return null;
    const t = kstToday();
    const res = await fetch(REPORT_URL, { method: 'POST', cache: 'no-store', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: t, to: t, include_test: false }) });
    if (!res.ok) throw new Error('광고 브리핑 ' + res.status);
    return (await res.json()).ops || null;
  };

  // ---------- 그리기 조각 ----------
  const note = (t) => `<p class="pn-note">${t}</p>`;
  const card = (title, sub, body, foot) => `<section class="pn-card"><div class="pn-card-head"><h3>${title}</h3>${sub ? `<span>${sub}</span>` : ''}</div>${body}${foot ? note(foot) : ''}</section>`;
  const empty = '<p class="ops-empty">이 기간에는 기록이 없어요.</p>';

  // 세로 막대(방문) + 구매 수 표시
  function columns(rows, labelOf) {
    const max = Math.max(1, ...rows.map((r) => r.visits));
    if (!rows.some((r) => r.visits || r.orders)) return empty;
    return `<div class="pn-cols" style="--n:${rows.length}">${rows.map((r) => `
      <div class="pn-col" title="${esc(labelOf(r))} · 방문 ${n0(r.visits)} · 구매 ${n0(r.orders)}">
        <span class="pn-col-buy">${r.orders ? r.orders : ''}</span>
        <span class="pn-col-bar" style="height:${(r.visits / max) * 100}%"></span>
        <span class="pn-col-label">${esc(labelOf(r))}</span>
      </div>`).join('')}</div>
      <div class="pn-legend"><span><i class="pn-dot pn-dot--visit"></i>방문</span><span><b class="pn-buy-sample">2</b>구매 건수</span></div>`;
  }
  // 가로 막대 표(경로·기기)
  function bars(rows, nameOf, withClicks) {
    if (!rows.length) return empty;
    const max = Math.max(1, ...rows.map((r) => r.visits));
    return `<div class="pn-bars">${rows.map((r) => `
      <div class="pn-bar-row">
        <span class="pn-bar-name">${esc(nameOf(r))}</span>
        <span class="pn-bar-track"><span class="pn-bar-fill" style="width:${(r.visits / max) * 100}%"></span></span>
        <span class="pn-bar-num">방문 ${n0(r.visits)}${withClicks ? ` · 버튼 ${n0(r.clicks)}` : ''} · 구매 ${n0(r.orders)}</span>
      </div>`).join('')}</div>`;
  }

  function adsView() {
    const d = S.data, s = d.summary;
    const prod = Object.entries(s.by_product || {});
    const stats = `<div class="ops-stats pn-stats">
      <div class="ops-stat"><span>방문 (방문자)</span><strong>${n0(s.visits)} <small>(${n0(s.visitors)}명)</small></strong></div>
      <div class="ops-stat"><span>10초 안에 나간 비율</span><strong>${pct(s.bounce10, s.visits)}</strong></div>
      <div class="ops-stat"><span>구매 버튼 클릭</span><strong>${n0(s.buy_clicks)}</strong></div>
      <div class="ops-stat"><span>구매 · 매출</span><strong>${n0(s.orders)}건 <small>${won(s.revenue)}</small></strong>
        ${prod.length ? `<em class="pn-prod">${prod.map(([k, v]) => `${esc(PROD[k] || k)} ${v.orders}건`).join(' · ')}</em>` : ''}</div>
    </div>` + note('방문 = CLASS 페이지가 열린 횟수 · 방문자 = 서로 다른 브라우저 수 · 10초 이탈 = 화면이 켜져 있던 시간이 10초 미만인 방문 비율 · 구매 = 아임웹 결제 완료(주문완료 페이지) 건수. 매출은 결제 페이지의 금액 기준이며, 금액을 못 읽은 주문은 0원으로 더해진다.');

    // 광고비는 매일 브리핑이 저장한 광고비 입력(brief/광고비.csv)을 이 기간으로 잘라 쓴다
    const od = d.ops && d.ops.data, campName = od && od.campaign && od.campaign.name;
    const sr = ((od && od.spendRows) || []).filter((r) => r.date >= S.from && r.date <= S.to);
    const spendOf = (c) => (campName && c.campaign === campName ? sr.filter((r) => r.ad === c.content).reduce((t, r) => t + r.spend, 0) : null);
    const mine = d.campaigns.filter((c) => campName && c.campaign === campName);
    const aSpend = sr.reduce((t, r) => t + r.spend, 0), aOrd = mine.reduce((t, c) => t + c.orders, 0), aRev = mine.reduce((t, c) => t + c.revenue, 0);
    const adStats = campName ? `<div class="ops-stats pn-stats">
      <div class="ops-stat"><span>광고비 (이 기간)</span><strong>${won(aSpend)}</strong></div>
      <div class="ops-stat"><span>광고로 온 구매</span><strong>${n0(aOrd)}명 <small>${won(aRev)}</small></strong></div>
      <div class="ops-stat"><span>구매 1명당 광고비</span><strong>${aOrd ? won(aSpend / aOrd) : '–'}</strong><em class="pn-prod">목표 8.9만 · 손익분기 11.5만</em></div>
      <div class="ops-stat"><span>ROAS</span><strong>${aSpend ? Math.round((aRev / aSpend) * 100) + '%' : '–'}</strong><em class="pn-prod">손익분기 112% · 목표 145%</em></div>
    </div>` + note(`${esc(campName)} 캠페인만 · 광고비는 매일 아침 입력한 값(어제까지)이에요.`) : '';
    const camp = d.campaigns.length ? `<div class="pn-table pn-table--camp" role="table">
        <div class="pn-tr pn-th" role="row"><span>광고 (캠페인 / 소재)</span><span>방문</span><span>10초 이탈</span><span>구매 버튼</span><span>구매</span><span>매출</span><span>구매율</span><span>광고비</span><span>구매 1명당</span><span>ROAS</span></div>
        ${d.campaigns.map((c) => `<div class="pn-tr" role="row">
          <span class="pn-camp">${c.campaign ? `<b>${esc(c.campaign)}</b>${c.content ? `<em>${esc(c.content)}</em>` : ''}` : '<em>광고 꼬리표 없음</em>'}</span>
          <span>${n0(c.visits)}</span><span>${pct(c.bounce10, c.visits)}</span><span>${n0(c.clicks)}</span>
          <span>${n0(c.orders)}</span><span>${won(c.revenue)}</span><span>${pct(c.orders, c.visits)}</span>${((sp) => sp == null ? '<span>–</span><span>–</span><span>–</span>' : `<span>${won(sp)}</span><span>${c.orders ? won(sp / c.orders) : '–'}</span><span>${sp ? Math.round((c.revenue / sp) * 100) + '%' : '–'}</span>`)(spendOf(c))}</div>`).join('')}
      </div>` : empty;

    const visits = s.visits;
    const secs = d.sections.filter((x) => x.reached > 0);
    const secTable = secs.length ? `<div class="pn-table pn-table--sec" role="table">
        <div class="pn-tr pn-th" role="row"><span>칸</span><span>도달 비율</span><span>평균 머문 시간</span></div>
        ${d.sections.map((x) => `<div class="pn-tr" role="row"><span>${esc(x.label)}</span>
          <span class="pn-reach"><span class="pn-bar-track"><span class="pn-bar-fill" style="width:${visits ? (x.reached / visits) * 100 : 0}%"></span></span><b>${pct(x.reached, visits)}</b></span>
          <span>${x.reached ? x.avg_sec + '초' : '–'}</span></div>`).join('')}
      </div>` : empty;

    const daily = d.daily || [];
    return stats + adStats
      + card('방문 · 구매 일별 추이', `${esc(S.from)} ~ ${esc(S.to)}`, columns(daily, (r) => r.d.slice(5).replace('-', '/')), '막대 = 그날 CLASS 방문 수, 숫자 = 그날 결제 완료 건수(한국 시간 기준).')
      + card('광고별 성과', '캠페인 · 소재(utm_campaign · utm_content)', camp, '구매는 그 구매자가 주문 전에 마지막으로 연 CLASS 방문(30일 이내)의 광고로 셉니다. 구매율 = 구매 ÷ 방문.')
      + `<div class="pn-grid">`
      + card('유입 경로', '어디서 들어왔나', bars(d.sources, (r) => SRC[r.src] || r.src, true), '광고 꼬리표(utm_source)가 있으면 그 값, 없으면 넘어온 사이트로 나눕니다. 구매는 마지막 CLASS 방문 기준.')
      + card('기기', '휴대폰 · PC · 태블릿', bars(d.device, (r) => DEV[r.device] || r.device, false), '브라우저 정보로 판단합니다. 구매는 마지막 CLASS 방문의 기기 기준.')
      + `</div>`
      + card('요일별', '한국 시간', columns(d.weekday, (r) => WEEK[r.k]), '막대 = 요일별 CLASS 방문 수 합계, 숫자 = 결제 완료 건수.')
      + card('시간대별', '한국 시간 · 0~23시', columns(d.hour, (r) => String(r.k)), '막대 = 시간대별 CLASS 방문 수, 숫자 = 결제 완료 건수. 광고 예약 시간을 정할 때 참고하세요.')
      + card('칸별 도달 · 머문 시간', 'CLASS 페이지 위 → 아래', secTable, '도달 비율 = 그 칸이 화면에 한 번이라도 보인 방문 ÷ 전체 방문. 평균 머문 시간 = 그 칸이 화면 가운데 있던 시간의 평균(도달한 방문만). 가장 깊이 내려간 위치는 "읽은 양"이 아닙니다.')
      + compareCard(d.compare);
  }

  // 구매 버튼 누른 방문 vs 안 누르고 나간 방문 — 칸별 비교 (전자책 부록 4 6단계)
  function compareCard(c) {
    if (!c) return '';
    const nc = c.n_click, nn = c.n_none;
    const rp = (r, n) => (n ? (r / n) * 100 : null);
    const fmtP = (v) => (v == null ? '–' : Math.round(v * 10) / 10 + '%');
    const rows = (c.rows || []).map((r) => {
      const a = rp(r.reach_click, nc), b = rp(r.reach_none, nn);
      return Object.assign({}, r, { pc: a, pn: b, gap: a == null || b == null ? null : a - b, dsec: r.sec_click - r.sec_none });
    }).filter((r) => r.reach_click || r.reach_none);
    if (!rows.length || !nc || !nn) {
      return card('구매 버튼 누른 방문 vs 안 누르고 나간 방문', '칸별 비교',
        `<p class="ops-empty">비교하려면 두 무리 모두 방문이 있어야 해요. (지금: 누른 방문 ${n0(nc)} · 안 누른 방문 ${n0(nn)})</p>`,
        '구매 버튼 누른 방문 = CLASS 페이지에서 구매 버튼(PC·모바일·하단 바·상품 링크)을 한 번이라도 누른 방문. 안 누르고 나간 방문 = 한 번도 안 누른 방문.');
    }
    const top = rows.filter((r) => r.gap != null).sort((x, y) => Math.abs(y.gap) - Math.abs(x.gap) || Math.abs(y.dsec) - Math.abs(x.dsec)).slice(0, 3);
    const sign = (v, unit) => (v > 0 ? '+' : '') + (Math.round(v * 10) / 10) + unit;
    const topHtml = `<ol class="pn-top">${top.map((r) => `<li><b>${esc(r.label)}</b>
        <span>도달 ${fmtP(r.pc)} vs ${fmtP(r.pn)} (차이 ${sign(r.gap, '%p')}) · 머문 시간 ${r.sec_click}초 vs ${r.sec_none}초 (차이 ${sign(r.dsec, '초')})</span></li>`).join('')}</ol>`;
    const small = nc < 10 || nn < 10 ? `<p class="pn-warn">⚠️ 한 무리의 방문이 10건 미만이라 차이가 우연일 수 있어요. 참고만 하세요.</p>` : '';
    const table = `<div class="pn-table pn-table--cmp" role="table">
      <div class="pn-tr pn-th" role="row"><span>칸</span><span>도달 · 누름</span><span>도달 · 안 누름</span><span>차이</span><span>머문 시간 · 누름</span><span>머문 시간 · 안 누름</span></div>
      ${rows.map((r) => `<div class="pn-tr${top.includes(r) ? ' pn-tr--hot' : ''}" role="row"><span>${esc(r.label)}</span>
        <span>${fmtP(r.pc)}</span><span>${fmtP(r.pn)}</span><span>${r.gap == null ? '–' : sign(r.gap, '%p')}</span>
        <span>${r.reach_click ? r.sec_click + '초' : '–'}</span><span>${r.reach_none ? r.sec_none + '초' : '–'}</span></div>`).join('')}
    </div>`;
    return card('구매 버튼 누른 방문 vs 안 누르고 나간 방문', `누름 ${n0(nc)}건 · 안 누름 ${n0(nn)}건`,
      `${small}<h4 class="pn-sub">도달 비율 차이가 가장 큰 칸 3개</h4>${topHtml}<h4 class="pn-sub">칸별 전체 비교</h4>${table}`,
      '누름 = CLASS 페이지에서 구매 버튼(PC·모바일·하단 바·상품 링크)을 한 번이라도 누른 방문 · 안 누름 = 한 번도 안 누르고 나간 방문<br>'
      + '도달 비율 = 그 무리 방문 중 그 칸이 화면에 한 번이라도 보인 방문의 비율<br>'
      + '차이(%p) = 누름 도달 비율 − 안 누름 도달 비율. 플러스면 버튼 누른 사람이 그 칸을 더 많이 봤다는 뜻<br>'
      + '머문 시간 = 그 칸이 화면 가운데 있던 시간의 평균(그 칸에 도달한 방문만)<br>'
      + '차이가 크다고 그 칸이 구매의 원인이라는 뜻은 아닙니다. 버튼을 누르러 내려가다 지나친 칸도 높게 나옵니다.');
  }


  // ---------- 광고 운영 (2026-12-10, 2026-12-11 개편) ----------
  // 매일 10:30 PC의 브리핑(지공의페이노트 마케팅/brief/run.mjs)이 판정까지 끝낸 결과(report 응답의 ops)를 그린다.
  // 규칙 원본: 지공의페이노트 마케팅/reports/2026-12-09-맘타겟-광고세팅-운영기록.md 1절 위임 지침, 5절.
  const TARGET_CPA = 89000, BREAK_CPA = 115000;
  const COLORS = ['var(--accent-blue)', 'var(--accent-purple)', 'var(--accent-yellow)', 'var(--accent-green)', 'var(--accent-red)', '#14b8a6', '#ec4899'];
  const md = (d) => d.slice(5).replace('-', '/');
  const dow = (d) => '일월화수목금토'[new Date(d + 'T00:00:00').getDay()];
  // 축 끝을 보기 좋은 숫자로 올림(1·2·5 단위)
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v || 1))); return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v); };
  const short = (v) => (v >= 10000 ? Math.round(v / 1000) / 10 + '만' : n0(Math.round(v)));
  const legend = (items) => `<div class="pn-legend">${items.map(([c, t, k]) => `<span><i class="pn-dot${k ? ' pn-dot--' + k : ''}" style="background:${c}"></i>${esc(t)}</span>`).join('')}</div>`;

  // 하루 광고비(막대) + 누적 구매 1명당 광고비(선) + 목표·손익분기선
  function dailyChart(days) {
    if (!days || !days.some((r) => r.spend)) return '<p class="ops-empty">광고비를 입력하면 하루 광고비 막대와 구매 1명당 광고비 선이 그려져요.</p>';
    let cs = 0, co = 0;
    const pts = days.map((r) => { cs += r.spend; co += r.orders; return Object.assign({}, r, { cpa: co ? cs / co : null }); });
    const W = 1100, H = 260, L = 48, R = 96, T = 18, B = 26, ih = H - T - B;
    const ys = nice(Math.max(...pts.map((p) => p.spend))), yc = Math.max(BREAK_CPA * 1.3, ...pts.map((p) => p.cpa || 0) ) * 1.05;
    const bw = (W - L - R) / pts.length, X = (i) => L + bw * (i + 0.5);
    const YS = (v) => T + ih - (v / ys) * ih, YC = (v) => T + ih - (v / yc) * ih;
    const every = Math.ceil(pts.length / 12);
    const line = pts.map((p, i) => (p.cpa == null ? '' : `${pts.slice(0, i).some((q) => q.cpa != null) ? 'L' : 'M'}${X(i)},${YC(p.cpa)}`)).join('');
    const ref = (v, t, cls) => `<line x1="${L}" x2="${W - R}" y1="${YC(v)}" y2="${YC(v)}" class="pn-ref ${cls}"/><text x="${W - R + 6}" y="${YC(v) + 4}" class="pn-reflab ${cls}">${t} ${short(v)}</text>`;
    return `<div class="pn-scroll"><svg viewBox="0 0 ${W} ${H}" class="pn-svg" role="img" aria-label="하루 광고비와 구매 1명당 광고비">
      ${[0, 0.5, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${YS(ys * f)}" y2="${YS(ys * f)}" class="pn-grid-l"/><text x="${L - 6}" y="${YS(ys * f) + 4}" text-anchor="end" class="pn-alab">${short(ys * f)}</text>`).join('')}
      ${ref(TARGET_CPA, '목표', 'pn-ref--ok')}${ref(BREAK_CPA, '손익분기', 'pn-ref--bad')}
      ${pts.map((p, i) => `<g><title>${md(p.d)} (${dow(p.d)}) · 광고비 ${won(p.spend)} · 구매 ${p.orders}명${p.cpa != null ? ' · 누적 구매 1명당 ' + won(p.cpa) : ''}</title>
        <rect x="${X(i) - bw * 0.32}" y="${YS(p.spend)}" width="${bw * 0.64}" height="${T + ih - YS(p.spend)}" rx="3" class="pn-sbar"/>
        ${p.orders ? `<text x="${X(i)}" y="${YS(p.spend) - 5}" text-anchor="middle" class="pn-buylab">${p.orders}</text>` : ''}
        ${i % every === 0 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="pn-alab">${md(p.d)}</text>` : ''}</g>`).join('')}
      <path d="${line}" class="pn-cpa"/>
      ${pts.map((p, i) => (p.cpa == null ? '' : `<circle cx="${X(i)}" cy="${YC(p.cpa)}" r="3.5" class="pn-cpa-pt"/>`)).join('')}
    </svg></div>` + legend([['var(--accent-blue)', '하루 광고비(왼쪽 숫자)'], ['var(--accent-yellow)', '누적 구매 1명당 광고비(오른쪽 선)', 'line'], ['var(--accent-green)', '목표 8.9만', 'dash'], ['var(--accent-red)', '손익분기 11.5만', 'dash']])
      + '<p class="pn-note">막대 위 초록 숫자 = 그날 광고로 온 구매자 수.</p>';
  }

  // 소재 지도: 가로 클릭률, 세로 도착 1명당 비용(위로 갈수록 쌈), 원 크기 지출
  function adMap(ads, colorOf) {
    const pts = ads.filter((a) => a.impressions && a.visits);
    if (!pts.length) return '<p class="ops-empty">광고비 입력과 도착 기록이 쌓이면 소재가 원으로 찍혀요. 오른쪽 위(클릭률 높고 도착당 비용 낮음)일수록 좋은 소재예요.</p>';
    const W = 560, H = 400, L = 52, T = 22, R = 16, B = 34;
    const xs = pts.map((a) => a.clicks / a.impressions), ys = pts.map((a) => a.spend / a.visits);
    const xm = nice(Math.max(...xs) * 1.1), ym = nice(Math.max(...ys) * 1.1), sm = Math.max(...pts.map((a) => a.spend));
    const X = (v) => L + (v / xm) * (W - L - R), Y = (v) => T + (v / ym) * (H - T - B), Rad = (a) => 16 + 26 * Math.sqrt(a.spend / sm);
    const tick = (f) => `<line x1="${X(xm * f)}" x2="${X(xm * f)}" y1="${T}" y2="${H - B}" class="pn-grid-l"/><text x="${X(xm * f)}" y="${H - B + 16}" text-anchor="middle" class="pn-alab">${Math.round(xm * f * 1000) / 10}%</text>
      <line x1="${L}" x2="${W - R}" y1="${Y(ym * f)}" y2="${Y(ym * f)}" class="pn-grid-l"/><text x="${L - 6}" y="${Y(ym * f) + 4}" text-anchor="end" class="pn-alab">${short(ym * f)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="pn-svg" role="img" aria-label="소재 지도">
      <defs><filter id="pn-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.6"/></filter>${pts.map((a, i) => `<clipPath id="pn-clip${i}"><circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="${Rad(a)}"/></clipPath>`).join('')}</defs>
      ${[0, 0.5, 1].map(tick).join('')}
      <text x="${L}" y="12" class="pn-alab">↑ 도착 1명당 비용이 쌈</text><text x="${W - R}" y="${H - 2}" text-anchor="end" class="pn-alab">클릭률 →</text>
      ${pts.map((a, i) => `<g><title>${esc(a.ad)} · 지출 ${won(a.spend)} · 클릭률 ${pct(a.clicks, a.impressions)} · 도착 ${n0(a.visits)}명 · 1명당 ${won(ys[i])} · 구매 ${n0(a.orders)}</title>
        ${a.thumb ? `<image href="${esc(a.thumb)}" x="${X(xs[i]) - Rad(a)}" y="${Y(ys[i]) - Rad(a)}" width="${Rad(a) * 2}" height="${Rad(a) * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#pn-clip${i})" filter="url(#pn-blur)" class="pn-thumb"/>` : ''}
        <circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="${Rad(a)}" class="pn-pt${a.thumb ? ' pn-pt--img' : ''}${a.signals.length ? ' pn-pt--warn' : ''}" style="--c:${colorOf(a.ad)}"/>
        <text x="${X(xs[i])}" y="${Y(ys[i]) + Rad(a) + 14}" text-anchor="middle" class="pn-plab" style="fill:${colorOf(a.ad)}">${esc(a.ad.split('_')[0])}</text></g>`).join('')}
    </svg>` + legend(pts.map((a) => [colorOf(a.ad), a.ad]));
  }

  // 시간대 히트맵: 날짜 × 0~23시, CLASS 방문 / 구매
  function heatmap(hourly) {
    if (!hourly || !hourly.length) return '<p class="ops-empty">다음 브리핑부터 날짜×시간 칸이 채워져요.</p>';
    const k = S.hm === 'o' ? 'o' : 'v', name = k === 'o' ? '구매' : '방문';
    const max = Math.max(1, ...hourly.flatMap((r) => r[k]));
    const tot = Array.from({ length: 24 }, (_, h) => hourly.reduce((s, r) => s + (r[k][h] || 0), 0)), tmax = Math.max(1, ...tot);
    const cell = (v, m, tip) => `<i style="--a:${v ? Math.round(18 + (82 * v) / m) : 0}%" title="${tip}"></i>`;
    const row = (label, vals, m, tipOf, sum, cls) => `<div class="pn-hm-row${cls ? ' ' + cls : ''}"><span>${label}</span>${vals.map((v, h) => cell(v, m, tipOf(h, v))).join('')}<b>${n0(sum)}</b></div>`;
    const seg = (key, t) => `<button type="button" class="pn-seg-btn${k === key ? ' active' : ''}" data-pn="hm" data-k="${key}">${t}</button>`;
    return `<div class="pn-seg">${seg('v', 'CLASS 방문')}${seg('o', '구매')}</div>
      <div class="pn-hm" role="table" aria-label="시간대별 ${name}">
        <div class="pn-hm-row pn-hm-head"><span></span>${Array.from({ length: 24 }, (_, h) => `<em>${h % 3 ? '' : h}</em>`).join('')}<b>합</b></div>
        ${hourly.map((r) => row(`${md(r.d)} ${dow(r.d)}`, r[k], max, (h, v) => `${md(r.d)} ${h}시 · ${name} ${v}`, r[k].reduce((a, b) => a + b, 0))).join('')}
        ${row('합계', tot, tmax, (h, v) => `${h}시 합계 · ${name} ${v}`, tot.reduce((a, b) => a + b, 0), 'pn-hm-total')}
      </div>`;
  }

  // 하루 광고비는 어느 소재로 갔나 (소재별 쌓은 막대)
  function stackChart(rows, colorOf) {
    const days = [...new Set((rows || []).filter((r) => r.spend).map((r) => r.date))].sort();
    if (!days.length) return '<p class="ops-empty">광고비를 입력하면 날마다 어느 소재에 돈이 갔는지 쌓은 막대로 보여요.</p>';
    const by = days.map((d) => { const segs = rows.filter((r) => r.date === d && r.spend); return { d, segs, total: segs.reduce((s, r) => s + r.spend, 0) }; });
    const max = Math.max(...by.map((b) => b.total)), ads = [...new Set(rows.map((r) => r.ad))];
    return `<div class="pn-cols" style="--n:${by.length}">${by.map((b) => `<div class="pn-col" title="${md(b.d)} · ${b.segs.map((s) => `${s.ad} ${won(s.spend)}`).join(' · ')}">
        <span class="pn-col-sum">${short(b.total)}</span>
        <span class="pn-stack" style="height:${(b.total / max) * 100}%">${b.segs.map((s) => `<span style="flex:${s.spend};background:${colorOf(s.ad)}"></span>`).join('')}</span>
        <span class="pn-col-label">${md(b.d)}</span></div>`).join('')}</div>` + legend(ads.map((a) => [colorOf(a), a]));
  }

  function opsView(o) {
    if (!o) return '<p class="ops-empty">아직 브리핑 결과가 없어요. PC에서 매일 10:30 브리핑이 돌면 채워져요.</p>';
    const d = o.data, c = d.campaign, ads = (c && c.ads) || [];
    const sumK = (k) => ads.reduce((t, a) => t + (a[k] || 0), 0);
    const names = [...new Set([...ads.map((a) => a.ad), ...(d.spendRows || []).map((r) => r.ad)])].sort();
    const colorOf = (ad) => COLORS[Math.max(0, names.indexOf(ad)) % COLORS.length];
    const head = `<p class="pn-note">${c ? esc(c.name) + ' · 게시 ' + esc(c.start) + ' · ' : ''}${esc(d.yday)}까지 숫자 · ${esc(new Date(o.updated_at).toLocaleString('ko-KR'))} 갱신</p>`
      + (d.warns && d.warns.length ? `<p class="pn-warn">⚠️ ${d.warns.map(esc).join('<br>⚠️ ')}</p>` : '');

    // 핵심 지표 8칸. 색(좋음·주의·나쁨)은 7일 차부터만 칠한다(그 전엔 학습 중이라 숫자가 흔들림)
    const cc = c || { spend: 0, orders: 0, revenue: 0, cap: 1, day: 0 };
    const imp = sumK('impressions'), clk = sumK('clicks'), arr = sumK('visits');
    const cpa = cc.orders ? cc.spend / cc.orders : null, roas = cc.spend ? cc.revenue / cc.spend : null;
    // 실결제 = 광고 매출 - 아임웹 취소·미입금(brief/취소주문.csv). 판정·순수익은 실결제 기준(2026-12-21). 옛 스냅숏엔 값이 없어 광고 매출로 대체
    const realRev = cc.realRevenue ?? cc.revenue, realRoas = cc.spend ? realRev / cc.spend : null;
    const judge = cc.day >= 7;
    const tone = (good, warn) => (!judge ? '' : good ? 'ok' : warn ? 'warn' : 'bad');
    const kpi = (l, v, s, t) => `<div class="ops-stat pn-kpi${t ? ' pn-kpi--' + t : ''}"><span>${l}</span><strong>${v}</strong>${s ? `<em class="pn-prod">${s}</em>` : ''}</div>`;
    const capPct = Math.round((cc.spend / cc.cap) * 100);
    const kpis = `<div class="ops-stats pn-stats pn-kpis">
      ${kpi(`누적 광고비${c ? ` · ${c.day}일 차` : ''}`, won(cc.spend), c ? `<span class="pn-bar-track pn-cap"><span class="pn-bar-fill" style="width:${Math.min(100, capPct)}%"></span></span>1차 상한 ${won(c.cap)}의 ${capPct}%` : '게시 후 채워져요')}
      ${kpi('광고 매출', won(cc.revenue), `아임웹 주문(UTM) 기준 · 실결제 ${won(realRev)}`)}
      ${kpi('실결제 ROAS', realRoas == null ? '–' : Math.round(realRoas * 100) + '%', `광고 ROAS ${roas == null ? '–' : Math.round(roas * 100) + '%'} · 취소·미입금 ${n0(cc.cancelled || 0)}건 제외<br>손익분기 112% · 목표 145%`, realRoas == null ? '' : tone(realRoas >= 1.45, realRoas >= 1.12))}
      ${kpi('순수익', cc.profit == null ? '–' : won(cc.profit), '실결제 매출 - 부가세·결제 수수료 - 광고비', cc.profit == null ? '' : tone(realRoas >= 1.45, cc.profit >= 0))}
      ${kpi('광고로 온 구매자', n0(cc.orders) + '명', `최근 7일 CLASS 전체 ${n0(d.w.orders)}건 ${won(d.w.revenue)}`)}
      ${kpi('구매 1명당 광고비', cpa == null ? '–' : won(cpa), '목표 8.9만 · 손익분기 11.5만', cpa == null ? (cc.spend > BREAK_CPA ? tone(false, false) : '') : tone(cpa <= TARGET_CPA, cpa <= BREAK_CPA))}
      ${kpi('클릭률', pct(clk, imp), `노출 ${n0(imp)} · 링크 클릭 ${n0(clk)} · 클릭당 ${clk ? won(cc.spend / clk) : '–'}`)}
      ${kpi('도착 1명당 광고비', arr ? won(cc.spend / arr) : '–', `CLASS 도착 ${n0(arr)}명(중복 제외) · 클릭→도착 ${pct(arr, clk)} (참고)`)}
    </div>`;
    // 오늘 할 일 3개(brief/run.mjs todo(), 2026-12-21): [할 일, 근거]
    const todos = d.todos && d.todos.length ? `<ol class="pn-todos" aria-label="오늘 할 일">${d.todos.map(([t, why]) => `<li><b>${esc(t)}</b><span>${esc(why)}</span></li>`).join('')}</ol><p class="pn-todo-note">예산·켜고 끄기는 원진님이 광고관리자에서</p>` : '';
    const over = (c ? `<p class="pn-verdict">${esc(c.verdict)}</p>${todos}` : `<p class="pn-verdict pn-muted">광고 게시 전이에요. 어제 CLASS 방문 ${n0(d.y.visits)} · 결제 ${n0(d.y.orders)}건 ${won(d.y.revenue)}</p>`) + kpis;

    const steps = c
      ? [['광고 링크 클릭', clk], ['CLASS 도착', arr], ['구매 버튼', c.buyers ?? sumK('buyClicks')], ...(c.checkouts != null ? [['결제 시작', c.checkouts]] : []), ['결제', c.orders]]
      : [['CLASS 방문', d.period.summary.visits], ['구매 버튼', d.period.summary.buy_clicks], ['결제', d.period.summary.orders]];
    const fmax = Math.max(1, ...steps.map((s) => s[1]));
    const funnel = `<div class="pn-bars">${steps.map(([n, v], i) => `<div class="pn-bar-row pn-funnel">
        <span class="pn-bar-name">${n}</span><span class="pn-bar-track"><span class="pn-bar-fill" style="width:${(v / fmax) * 100}%"></span></span>
        <span class="pn-bar-num">${n0(v)}${i ? ' · ' + pct(v, steps[i - 1][1]) : ''}</span></div>`).join('')}</div>`
      // 결제 시작(결제 화면 도착) → 결제 비율과 기준선 40%(보통)·50%(건강) (2026-12-21)
      + (c && c.checkouts ? ((r) => `<div class="pn-gauge pn-gauge--${r >= 0.5 ? 'ok' : r >= 0.4 ? 'warn' : 'bad'}">
        <p class="pn-gauge-head">결제 시작 → 결제 <b>${pct(c.orders, c.checkouts)}</b><em>기준 40% 보통 · 50% 이상 건강 · 결제 시작 ${n0(c.checkouts)}명</em></p>
        <span class="pn-gauge-track" role="img" aria-label="결제 시작 대비 결제 ${pct(c.orders, c.checkouts)}, 기준선 40%와 50%"><span class="pn-gauge-fill" style="width:${Math.min(100, r * 100)}%"></span><i style="left:40%">40</i><i style="left:50%">50</i></span>
      </div>`)(c.orders / c.checkouts) : '');

    const cards = ads.length ? `<div class="pn-adcards">${ads.map((a) => `<div class="pn-adcard${a.signals.length ? ' pn-adcard--warn' : ''}" style="--c:${colorOf(a.ad)}">
        <b>${esc(a.ad)}</b><span class="pn-admemo">${a.memo ? esc(a.memo) : '가설 미기록'}</span>
        <dl><dt>지출</dt><dd>${won(a.spend)}</dd><dt>클릭률</dt><dd>${pct(a.clicks, a.impressions)}</dd><dt>도착</dt><dd>${n0(a.visits)}</dd>
        <dt>도착 1명당</dt><dd>${a.visits ? won(a.spend / a.visits) : '–'}</dd><dt>구매 버튼</dt><dd>${n0(a.buyClicks)}</dd><dt>구매</dt><dd>${n0(a.orders)}</dd>
        <dt>구매 1명당</dt><dd>${a.orders ? won(a.spend / a.orders) : '–'}</dd><dt>ROAS</dt><dd>${a.spend ? Math.round(((a.revenue || 0) / a.spend) * 100) + '%' : '–'}</dd></dl>
        <span class="pn-adsig">${a.signals.length ? '교체 신호: ' + esc(a.signals.join(', ')) : a.first ? '켠 날 ' + esc(a.first) : ''}</span></div>`).join('')}</div>`
      : '<p class="ops-empty">게시 후 소재별 성적표가 생겨요. 만든 이유(가설)는 brief/config.json 의 ads 에 적어요.</p>';

    const tl = (d.timeline || []).slice().reverse();
    const timeline = tl.length ? `<div class="pn-table pn-table--tl" role="table">
        <div class="pn-tr pn-th" role="row"><span>날짜</span><span>태그</span><span>내용</span></div>
        ${tl.map((r) => `<div class="pn-tr" role="row"><span>${esc(r[0])}</span><span><em class="pn-tag">${esc(r[1])}</em></span><span>${esc(r[2])}${r[3] ? `<em class="pn-tl-src">${esc(r[3])}</em>` : ''}</span></div>`).join('')}
      </div>` : empty;

    const hrs = d.hourly || [];
    return head
      + card('개요', '오늘 판정 · 핵심 지표', over, '판정 규칙: 1~3일 차 수정 금지 → 7일 차까지 관찰 → 구매 3건 이상 + 건당 8.9만 원 이하 + 흑자면 +20% 증액, 광고비 11.5만 원 넘었는데 구매 0건이면 교체·중단 검토 → 그 외 실결제 순수익이 마이너스(ROAS 약 112% 미만)면 손익분기 미달(예산 올리지 않고 원인 점검) → 나머지는 유지. 구매·매출은 아임웹 주문(UTM) 기준이고 메타 ROAS는 쓰지 않아요. 칸 색(초록·노랑·빨강)은 7일 차부터 칠해요.')
      + card('하루 광고비와 구매 1명당 광고비', c ? `${esc(c.start)} ~ ${esc(d.yday)}` : '', dailyChart(d.daily), '구매 1명당 광고비는 하루 단위로 보면 구매 0건인 날이 많아 흔들려서, 게시일부터 쌓은 누적값으로 그려요.')
      + `<div class="pn-grid">`
      + card('소재 지도', '클릭률 × 도착 1명당 비용 · 원 크기 지출', adMap(ads, colorOf), '위로 갈수록 싸고, 오른쪽일수록 많이 눌려요. 점선 테두리 = 교체 신호가 뜬 소재. 원에 마우스를 올리면 숫자가 보여요.')
      + card('언제 사람이 들어왔나', hrs.length ? `${md(hrs[0].d)} ~ ${md(hrs[hrs.length - 1].d)} · 한국 시간` : '시간대별', heatmap(hrs), 'CLASS 전체 기준(광고 외 유입 포함). 진할수록 많아요. 광고비는 하루 단위로만 입력돼서 시간대별 광고비는 Meta MCP가 열리면 추가해요.')
      + `</div><div class="pn-grid">`
      + card('하루 광고비는 어느 소재로 갔나', '소재별 쌓은 막대', stackChart(d.spendRows, colorOf), '막대 위 숫자 = 그날 전체 광고비. 막대에 마우스를 올리면 소재별 금액이 보여요.')
      + card('사람이 흘러가는 길', c ? '이 캠페인 광고로 들어온 사람' : '최근 7일 CLASS 전체', funnel, '오른쪽 %는 바로 앞 단계에서 넘어온 비율. ' + (c && c.buyers != null ? '구매 버튼은 클릭 횟수가 아니라 사람 수예요(상품 페이지로 바로 간 사람 포함).' : '상세페이지에서 바로 산 주문은 구매 버튼을 거치지 않아 100%를 넘을 수 있어요.'))
      + `</div>`
      + card('소재 카드', '소재별 성적표', cards, '교체 신호: 켠 지 7일 지난 소재가 빈도 3 이상 / 클릭률 3일 연속 30%↓ / 광고비 11.5만 원 넘었는데 구매 0건.')
      + card('타임라인', '운영기록 6-1절', timeline, '태그: [출발] 게시 · [소재] 소재 변경 · [예산] 예산 변경 · [판정] 점검 결과 · [광고외] 광고 아닌 유입 · [지시] 원진님 지시 · [메모] 기타');
  }

  // ---------- 홈: 광고 성과 한 줄 요약 (2026-12-15) ----------
  // 광고 운영 탭과 같은 숫자(report 응답의 ops = 매일 10:30 브리핑 결과). 누르면 광고 운영 탭으로 간다.
  function renderHome() {
    const el = document.getElementById('paynote-home-ads');
    if (!el) return;
    if (S.error === 'login') { el.innerHTML = `<button class="ops-home-lock" data-pn="goto-login">📣 지공의 페이노트 광고 성과 <span>로그인하면 보여요 →</span></button>`; return; }
    if (S.error === 'not_owner') { el.innerHTML = ''; return; }
    const o = S.data && S.data.ops;
    if (!o) { el.innerHTML = `<div class="ops-home-card pn-home"><span class="ops-home-chart-title">📣 지공의 페이노트 광고</span><em class="pn-prod">${S.loading ? '불러오는 중…' : S.data ? '아직 브리핑 결과가 없어요.' : esc(S.error || '')}</em></div>`; return; }
    const d = o.data, c = d.campaign;
    const go = `class="ops-home-card pn-home" data-pn="goto-ops" role="link" tabindex="0" aria-label="광고 운영 탭 열기"`;
    const title = `<div class="ops-home-chart-head"><span class="ops-home-chart-title">📣 지공의 페이노트 광고${c ? ` <span>· ${esc(c.name)} · ${c.day}일 차</span>` : ''}</span><span class="pn-prod">${esc(d.yday)}까지 · 광고 운영 →</span></div>`;
    if (!c) { el.innerHTML = `<div ${go}>${title}<p class="pn-home-verdict pn-muted">광고 게시 전이에요. 어제 CLASS 방문 ${n0(d.y.visits)} · 결제 ${n0(d.y.orders)}건 ${won(d.y.revenue)}</p></div>`; return; }
    const cpa = c.orders ? c.spend / c.orders : null, roas = c.spend ? c.revenue / c.spend : null;
    const tone = (good, warn) => (c.day < 7 ? '' : good ? 'ok' : warn ? 'warn' : 'bad'); // 광고 운영 탭처럼 7일 차부터 색칠
    const st = (l, v, s, t) => `<div class="pn-kpi${t ? ' pn-kpi--' + t : ''}"><span>${l}</span><strong>${v}</strong><em class="pn-prod">${s}</em></div>`;
    el.innerHTML = `<div ${go}>${title}<p class="pn-home-verdict">${esc(c.verdict)}</p>
      <div class="pn-home-stats">
        ${st('누적 광고비', won(c.spend), `1차 상한 ${won(c.cap)}의 ${Math.round((c.spend / c.cap) * 100)}%`)}
        ${st('광고로 온 구매자', n0(c.orders) + '명', '매출 ' + won(c.revenue))}
        ${st('구매 1명당 광고비', cpa == null ? '–' : won(cpa), '목표 8.9만 · 손익분기 11.5만', cpa == null ? (c.spend > BREAK_CPA ? tone(false, false) : '') : tone(cpa <= TARGET_CPA, cpa <= BREAK_CPA))}
        ${st('ROAS', roas == null ? '–' : Math.round(roas * 100) + '%', '손익분기 112% · 목표 145%', roas == null ? '' : tone(roas >= 1.45, roas >= 1.12))}
        ${st('순수익', c.profit == null ? '–' : won(c.profit), '매출 - 부가세·수수료 - 광고비', c.profit == null ? '' : tone(roas >= 1.45, c.profit >= 0))}
      </div></div>`;
  }

  function toolbar() {
    const p = (k, t) => `<button type="button" class="btn-campaign-tab${S.preset === k ? ' active' : ''}" data-pn="preset" data-k="${k}">${t}</button>`;
    return `<div class="ops-toolbar pn-toolbar">
      <div class="pn-range">${p('0', '오늘')}${p('7', '7일')}${p('30', '30일')}
        <input type="date" data-pn="from" value="${esc(S.from)}" aria-label="시작일"> ~ <input type="date" data-pn="to" value="${esc(S.to)}" aria-label="종료일">
      </div>
      <div class="ops-toolbar-right">
        <label class="pn-check"><input type="checkbox" data-pn="test"${S.test ? ' checked' : ''}> 테스트 방문 포함</label>
        <button type="button" class="ops-btn" data-pn="reload"${S.loading ? ' disabled' : ''}>${S.loading ? '불러오는 중…' : '새로고침'}</button>
      </div>
    </div>`;
  }

  function render() {
    renderHome();
    const el = document.getElementById('paynote-ads');
    if (!el) return;
    document.querySelectorAll('#paynote-subnav [data-pn-sub]').forEach((b) => b.classList.toggle('active', b.dataset.pnSub === S.sub));
    if (S.error === 'login') {
      el.innerHTML = `<div class="ops-login"><strong>🔒 로그인하면 보이는 비공개 정보예요</strong>
        <p>방문·구매 기록은 로그인한 원진님만 볼 수 있어요. 로그인은 정산·매출 탭에서 한 번 하면 여기서도 그대로 쓰입니다.</p>
        <button type="button" class="ops-btn ops-btn--primary" data-pn="goto-login">로그인하러 가기</button></div>`;
      return;
    }
    if (S.error === 'not_owner') { el.innerHTML = '<div class="ops-login"><strong>이 계정은 소유자로 등록되지 않아 볼 수 없어요.</strong></div>'; return; }
    const err = S.error ? `<p class="ops-empty">${esc(S.error)} · 잠시 뒤 새로고침해 주세요.</p>` : '';
    const wait = S.loading ? '<p class="ops-empty">불러오는 중…</p>' : '';
    if (S.sub === 'ops') { el.innerHTML = err + (S.data ? opsView(S.data.ops) : wait); return; }
    el.innerHTML = toolbar() + err + (S.data ? adsView() : wait);
  }

  // ---------- 이벤트 ----------
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pn], [data-pn-sub]');
    if (!b) return;
    if (b.dataset.pnSub) { S.sub = b.dataset.pnSub; try { localStorage.setItem(SUB_KEY, S.sub); } catch (e) {} return render(); }
    const a = b.dataset.pn;
    if (a === 'preset') {
      S.preset = b.dataset.k; S.to = kstToday();
      S.from = S.preset === '0' ? S.to : addDays(S.to, -(Number(S.preset) - 1));
      return load();
    }
    if (a === 'reload') return load();
    if (a === 'hm') { S.hm = b.dataset.k; return render(); }
    if (a === 'goto-ops') { S.sub = 'ops'; try { localStorage.setItem(SUB_KEY, S.sub); } catch (e) {} render(); return window.switchNavView && window.switchNavView('paynote-view'); }
    if (a === 'goto-login') return window.switchNavView && window.switchNavView('sales-view');
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t.dataset || !t.dataset.pn) return;
    if (t.dataset.pn === 'test') { S.test = t.checked; return load(); }
    if (t.dataset.pn === 'from' || t.dataset.pn === 'to') {
      S[t.dataset.pn] = t.value; S.preset = '';
      if (S.from && S.to && S.from <= S.to) load(); else render();
    }
  });

  // 탭을 열 때마다 최신 숫자를 받는다(로그인 상태가 바뀌었을 수도 있어서)
  // (사이드바·모바일 탭·다른 화면의 바로가기 등 어떤 길로 열려도 잡히게 화면의 active 표시를 지켜본다)
  function start() {
    // 페이노트 화면과 홈 화면 둘 다 열릴 때마다 받는다
    render();
    for (const id of ['paynote-view', 'today-view']) {
      const view = document.getElementById(id);
      if (!view) continue;
      let wasOn = false;
      const check = () => { const on = view.classList.contains('active'); if (on && !wasOn) load(); wasOn = on; };
      new MutationObserver(check).observe(view, { attributes: true, attributeFilter: ['class'] });
      check();
    }
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start);
  else start();
})();
