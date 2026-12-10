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
  const won = (v) => n0(v) + '원';
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '–');
  const SRC = { meta: '메타 광고', threads: '스레드', instagram: '인스타그램', facebook: '페이스북', search: '검색(네이버·구글 등)', littly: '리틀리', direct: '직접 입력·북마크', other: '기타 사이트', none: 'CLASS 거치지 않음' };
  const DEV = { mobile: '휴대폰', desktop: 'PC', tablet: '태블릿', unknown: '알 수 없음' };
  const PROD = { ebook: '전자책', vod: 'VOD', consulting: '1:1 컨설팅', unknown: '상품 미확인' };
  const WEEK = ['', '월', '화', '수', '목', '금', '토', '일'];

  const S = { from: addDays(kstToday(), -6), to: kstToday(), preset: '7', test: false, data: null, error: null, loading: false, sub: 'ads' };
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

    const camp = d.campaigns.length ? `<div class="pn-table pn-table--camp" role="table">
        <div class="pn-tr pn-th" role="row"><span>광고 (캠페인 / 소재)</span><span>방문</span><span>10초 이탈</span><span>구매 버튼</span><span>구매</span><span>매출</span><span>구매율</span></div>
        ${d.campaigns.map((c) => `<div class="pn-tr" role="row">
          <span class="pn-camp">${c.campaign ? `<b>${esc(c.campaign)}</b>${c.content ? `<em>${esc(c.content)}</em>` : ''}` : '<em>광고 꼬리표 없음</em>'}</span>
          <span>${n0(c.visits)}</span><span>${pct(c.bounce10, c.visits)}</span><span>${n0(c.clicks)}</span>
          <span>${n0(c.orders)}</span><span>${won(c.revenue)}</span><span>${pct(c.orders, c.visits)}</span></div>`).join('')}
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
    return stats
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


  // ---------- 광고 운영 (2026-12-10) ----------
  // 매일 10:30 PC의 브리핑(지공의페이노트 마케팅/brief/run.mjs)이 판정까지 끝낸 결과(report 응답의 ops)를 그린다.
  // 규칙 원본: 지공의페이노트 마케팅/reports/2026-12-09-맘타겟-광고세팅-운영기록.md 1절 위임 지침, 5절.
  function opsView(o) {
    if (!o) return '<p class="ops-empty">아직 브리핑 결과가 없어요. PC에서 매일 10:30 브리핑이 돌면 채워져요.</p>';
    const d = o.data, c = d.campaign, ads = (c && c.ads) || [];
    const sumK = (k) => ads.reduce((t, a) => t + (a[k] || 0), 0);
    const stat = (l, v, s) => `<div class="ops-stat"><span>${l}</span><strong>${v}</strong>${s ? `<em class="pn-prod">${s}</em>` : ''}</div>`;
    const head = `<p class="pn-note">${c ? esc(c.name) + ' · 게시 ' + esc(c.start) + ' · ' : ''}${esc(d.yday)}까지 숫자 · ${esc(new Date(o.updated_at).toLocaleString('ko-KR'))} 갱신</p>`
      + (d.warns && d.warns.length ? `<p class="pn-warn">⚠️ ${d.warns.map(esc).join('<br>⚠️ ')}</p>` : '');

    const base = stat('최근 7일 CLASS 매출', won(d.w.revenue), `광고 전 기준선 주 300,000원 · ${n0(d.w.orders)}건`);
    const over = c
      ? `<p class="pn-verdict">${esc(c.verdict)}</p><div class="ops-stats pn-stats">
          ${stat(`누적 광고비 · ${c.day}일 차`, won(c.spend), `<span class="pn-bar-track pn-cap"><span class="pn-bar-fill" style="width:${Math.min(100, (c.spend / c.cap) * 100)}%"></span></span>1차 상한 ${won(c.cap)}의 ${Math.round((c.spend / c.cap) * 100)}%`)}
          ${stat('광고로 온 구매', `${n0(c.orders)}건 <small>${won(c.revenue)}</small>`, c.orders ? '건당 ' + won(c.spend / c.orders) : '')}
          ${stat('ROAS', c.spend ? Math.round((c.revenue / c.spend) * 100) + '%' : '–', '손익분기 112% · 목표 145%')}
          ${base}</div>`
      : `<p class="pn-verdict pn-muted">광고 게시 전이에요. 게시일을 brief/config.json 의 start 에 적으면 여기부터 채워져요.</p>
         <div class="ops-stats pn-stats">${stat('어제 CLASS 방문', n0(d.y.visits), '구매 버튼 ' + n0(d.y.buy_clicks))}${stat('어제 결제', n0(d.y.orders) + '건', won(d.y.revenue))}${base}</div>`;

    const steps = c
      ? [['광고 링크 클릭', sumK('clicks')], ['CLASS 도착', sumK('visits')], ['구매 버튼', sumK('buyClicks')], ['결제', c.orders]]
      : [['CLASS 방문', d.period.summary.visits], ['구매 버튼', d.period.summary.buy_clicks], ['결제', d.period.summary.orders]];
    const fmax = Math.max(1, ...steps.map((s) => s[1]));
    const funnel = `<div class="pn-bars">${steps.map(([n, v], i) => `<div class="pn-bar-row pn-funnel">
        <span class="pn-bar-name">${n}</span><span class="pn-bar-track"><span class="pn-bar-fill" style="width:${(v / fmax) * 100}%"></span></span>
        <span class="pn-bar-num">${n0(v)}${i ? ' · ' + pct(v, steps[i - 1][1]) : ''}</span></div>`).join('')}</div>`;

    const pts = ads.filter((a) => a.impressions && a.visits);
    let map = '<p class="ops-empty">광고비 입력과 도착 기록이 쌓이면 소재가 점으로 찍혀요. 오른쪽 아래(클릭률 높고 도착당 비용 낮음)일수록 좋은 소재예요.</p>';
    if (pts.length) {
      const W = 560, H = 280, P = 44, xs = pts.map((a) => a.clicks / a.impressions), ys = pts.map((a) => a.spend / a.visits);
      const xm = Math.max(...xs) * 1.2, ym = Math.max(...ys) * 1.2, sm = Math.max(...pts.map((a) => a.spend));
      const X = (v) => P + (v / xm) * (W - P * 1.5), Y = (v) => H - P - (v / ym) * (H - P * 1.5), R = (a) => 6 + 16 * Math.sqrt(a.spend / sm);
      map = `<svg viewBox="0 0 ${W} ${H}" class="pn-map" role="img" aria-label="소재 지도">
        <line x1="${P}" y1="${H - P}" x2="${W - P / 2}" y2="${H - P}" class="pn-axis"/><line x1="${P}" y1="${P / 2}" x2="${P}" y2="${H - P}" class="pn-axis"/>
        <text x="${W - P / 2}" y="${H - P + 26}" text-anchor="end" class="pn-alab">클릭률 →</text><text x="${P - 6}" y="${P / 2 - 6}" class="pn-alab">↑ 도착당 비용 (최대 ${won(ym)})</text>
        ${pts.map((a, i) => `<circle cx="${X(xs[i])}" cy="${Y(ys[i])}" r="${R(a)}" class="pn-pt${a.signals.length ? ' pn-pt--warn' : ''}"><title>${esc(a.ad)} · 클릭률 ${pct(a.clicks, a.impressions)} · 도착당 ${won(ys[i])} · 지출 ${won(a.spend)}</title></circle>
          <text x="${X(xs[i])}" y="${Y(ys[i]) - R(a) - 5}" text-anchor="middle" class="pn-plab">${esc(a.ad)}</text>`).join('')}</svg>`;
    }

    const cards = ads.length ? `<div class="pn-adcards">${ads.map((a) => `<div class="pn-adcard${a.signals.length ? ' pn-adcard--warn' : ''}">
        <b>${esc(a.ad)}</b><span class="pn-admemo">${a.memo ? esc(a.memo) : '가설 미기록'}</span>
        <dl><dt>지출</dt><dd>${won(a.spend)}</dd><dt>클릭률</dt><dd>${pct(a.clicks, a.impressions)}</dd><dt>도착</dt><dd>${n0(a.visits)}</dd>
        <dt>도착당</dt><dd>${a.visits ? won(a.spend / a.visits) : '–'}</dd><dt>구매 버튼</dt><dd>${n0(a.buyClicks)}</dd><dt>구매</dt><dd>${n0(a.orders)}</dd></dl>
        <span class="pn-adsig">${a.signals.length ? '교체 신호: ' + esc(a.signals.join(', ')) : a.first ? '켠 날 ' + esc(a.first) : ''}</span></div>`).join('')}</div>`
      : '<p class="ops-empty">게시 후 소재별 성적표가 생겨요. 만든 이유(가설)는 brief/config.json 의 ads 에 적어요.</p>';

    const tl = (d.timeline || []).slice().reverse();
    const timeline = tl.length ? `<div class="pn-table pn-table--tl" role="table">
        <div class="pn-tr pn-th" role="row"><span>날짜</span><span>태그</span><span>내용</span></div>
        ${tl.map((r) => `<div class="pn-tr" role="row"><span>${esc(r[0])}</span><span><em class="pn-tag">${esc(r[1])}</em></span><span>${esc(r[2])}${r[3] ? `<em class="pn-tl-src">${esc(r[3])}</em>` : ''}</span></div>`).join('')}
      </div>` : empty;

    return head
      + card('개요', '오늘 판정', over, '판정 규칙: 1~3일 차 수정 금지 → 7일 차까지 관찰 → 구매 3건 이상 + 건당 8.9만 원 이하면 +20% 증액, 손익분기 넘었는데 구매 0건이면 교체·중단 검토. 구매는 아임웹 주문(UTM) 기준이고 메타 ROAS는 쓰지 않아요.')
      + card('사람이 흘러가는 길', c ? '이 캠페인 광고로 들어온 사람' : '최근 7일 CLASS 전체', funnel, '오른쪽 %는 바로 앞 단계에서 넘어온 비율. 상세페이지에서 바로 산 주문은 구매 버튼을 거치지 않아 100%를 넘을 수 있어요.')
      + card('소재 지도', '가로 클릭률 · 세로 도착당 비용 · 원 크기 지출', map, '주황 = 교체 신호가 뜬 소재. 점에 마우스를 올리면 숫자가 보여요. 시간대·요일은 "광고" 화면 아래쪽에 있어요.')
      + card('소재 카드', '소재별 성적표', cards, '교체 신호: 켠 지 7일 지난 소재가 빈도 3 이상 / 클릭률 3일 연속 30%↓ / 광고비 11.5만 원 넘었는데 구매 0건.')
      + card('타임라인', '운영기록 6-1절', timeline, '태그: [출발] 게시 · [소재] 소재 변경 · [예산] 예산 변경 · [판정] 점검 결과 · [광고외] 광고 아닌 유입 · [지시] 원진님 지시 · [메모] 기타');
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
    const view = document.getElementById('paynote-view');
    if (!view) return;
    let wasOn = false;
    const check = () => { const on = view.classList.contains('active'); if (on && !wasOn) load(); wasOn = on; };
    new MutationObserver(check).observe(view, { attributes: true, attributeFilter: ['class'] });
    render(); check();
  }
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start);
  else start();
})();
