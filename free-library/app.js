/* 지공의 페이노트 무료자료실 화면 (jeegongpaynote.co.kr/free)
   아임웹 코드 위젯은 <div id="jpnLibRoot" class="jpn-door-layout"></div> 와 이 파일을 부르는 <script> 만 갖는다.
   첫 화면·목록·추천 자료(.doc-res)의 꾸밈 일부는 아임웹 공통 코드에 있다. 자료 내용은 data.json, 글은 고치지 않고 배치만 바꾼다.
   #g-주제 주소, h1, .hero 는 DM 링크·클래스 배너가 쓰므로 바꾸지 않는다. */
(function () {
  var BASE = "https://dnjswls1540-stack.github.io/Jeegong/free-library/";
  var mount = document.getElementById("jpnLibRoot");
  if (!mount) return;

  var css = `
/* 첫 화면·목록 (2026-12-30 이전 모습 그대로) */
#jpnLibRoot{--bg:#0D0D0D;--fg:#F4F3EE;--muted:#A09F9A;--coral:#ED6F63;--light:#EBEAE4;--card:#141414;--line:rgba(244,243,238,0.14);--line2:rgba(244,243,238,0.24);
  font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
  background:var(--bg);color:var(--fg);padding:72px 24px 96px;box-sizing:border-box;min-height:72vh;word-break:keep-all;-webkit-font-smoothing:antialiased;}
#jpnLibRoot *{box-sizing:border-box;}
#jpnLibRoot .wrap{max-width:960px;margin:0 auto;}
#jpnLibRoot .hero-title{font-size:48px;font-weight:600;line-height:1.18;letter-spacing:-0.04em;color:var(--fg);margin:0 0 18px;}
#jpnLibRoot .hero-lead{font-size:18px;font-weight:400;line-height:1.68;letter-spacing:-0.025em;color:var(--muted);margin:0;}
#jpnLibRoot .cat-cards{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:44px;}
#jpnLibRoot .cat-card{display:flex;flex-direction:column;justify-content:space-between;min-height:220px;padding:28px 28px 26px;border-radius:4px;text-decoration:none;transition:transform .16s ease,opacity .16s ease;}
#jpnLibRoot .cat-card:hover{transform:translateY(-2px);}
#jpnLibRoot .cat-card.coral{background:var(--coral);color:#0D0D0D;}
#jpnLibRoot .cat-card.light{background:var(--light);color:#0D0D0D;}
#jpnLibRoot .cat-card-top{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px;font-weight:600;letter-spacing:-0.01em;opacity:.78;}
#jpnLibRoot .cat-card-mid{margin:24px 0 26px;}
#jpnLibRoot .cat-card h2{font-size:26px;font-weight:700;line-height:1.28;letter-spacing:-0.03em;margin:0 0 8px;color:inherit;}
#jpnLibRoot .cat-card p{font-size:15px;line-height:1.58;letter-spacing:-0.02em;margin:0;opacity:.8;}
#jpnLibRoot .cat-card-cta{font-size:14.5px;font-weight:700;letter-spacing:-0.02em;display:inline-flex;align-items:center;gap:6px;}
#jpnLibRoot .hero{padding-bottom:40px;border-bottom:1px solid var(--line2);}
#jpnLibRoot .hero-eyebrow{font-size:14px;font-weight:700;color:var(--coral);letter-spacing:-0.01em;margin:0 0 14px;}
#jpnLibRoot .cat-sec{margin-top:64px;}
#jpnLibRoot .cat-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:22px;padding:22px 24px;border-radius:4px;background:var(--coral);color:#0D0D0D;}
#jpnLibRoot .cat-sec.light .cat-head{background:var(--light);}
#jpnLibRoot .cat-head h2{font-size:26px;font-weight:700;line-height:1.25;letter-spacing:-0.035em;margin:0;color:inherit;}
#jpnLibRoot .cat-head h2 span{font-size:14px;font-weight:600;margin-left:10px;letter-spacing:-0.01em;opacity:.7;}
#jpnLibRoot .cat-head a{font-size:14px;font-weight:700;color:inherit;text-decoration:none;white-space:nowrap;}
#jpnLibRoot .cat-head a:hover{text-decoration:underline;}
#jpnLibRoot .cat-desc{font-size:15px;line-height:1.6;color:var(--muted);margin:0 0 22px;letter-spacing:-0.02em;}
#jpnLibRoot .topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:28px;}
#jpnLibRoot .back{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border:1px solid var(--line2);border-radius:4px;background:transparent;color:var(--fg);font-size:13.5px;font-weight:600;letter-spacing:-0.02em;text-decoration:none;cursor:pointer;}
#jpnLibRoot .back:hover{border-color:var(--coral);color:var(--coral);}
#jpnLibRoot .switch-tabs{display:flex;gap:8px;flex-wrap:wrap;}
#jpnLibRoot .stab{padding:8px 14px;border:1px solid var(--line);border-radius:4px;background:transparent;color:var(--muted);font-size:13.5px;font-weight:600;letter-spacing:-0.02em;text-decoration:none;}
#jpnLibRoot .stab:hover{color:var(--fg);border-color:var(--line2);}
#jpnLibRoot .stab.on{background:var(--fg);border-color:var(--fg);color:#0D0D0D;}
#jpnLibRoot .search-box{display:block;position:relative;margin:28px 0 22px;}
#jpnLibRoot .search-input{display:block;width:100%;background:var(--card);border:1px solid var(--line);border-radius:4px;padding:14px 16px;color:var(--fg);font-size:15px;letter-spacing:-0.02em;font-family:inherit;outline:none;}
#jpnLibRoot .search-input:focus{border-color:var(--coral);}
#jpnLibRoot .search-input::placeholder{color:#6E6D68;}
#jpnLibRoot .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;}
#jpnLibRoot .card{display:flex;flex-direction:column;justify-content:space-between;background:var(--card);border:1px solid var(--line);border-radius:4px;padding:24px;text-decoration:none;color:inherit;transition:border-color .15s ease;}
#jpnLibRoot .card:hover{border-color:var(--coral);}
#jpnLibRoot .card-meta{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12.5px;font-weight:600;color:var(--muted);letter-spacing:-0.01em;margin-bottom:14px;}
#jpnLibRoot .card-idx{color:var(--coral);}
#jpnLibRoot .card h3{font-size:19px;font-weight:600;line-height:1.38;letter-spacing:-0.025em;color:var(--fg);margin:0 0 8px;}
#jpnLibRoot .card p{font-size:14.5px;line-height:1.58;letter-spacing:-0.02em;color:var(--muted);margin:0 0 20px;}
#jpnLibRoot .card-go{font-size:13.5px;font-weight:600;color:var(--coral);letter-spacing:-0.01em;}
#jpnLibRoot .empty{padding:48px 20px;text-align:center;color:var(--muted);border:1px solid var(--line);border-radius:4px;font-size:15px;}
@media (max-width:720px){
  #jpnLibRoot{padding:44px 18px 68px;}
  #jpnLibRoot .pc-only{display:none;}
  #jpnLibRoot .hero-title{font-size:30px;line-height:1.28;letter-spacing:-0.035em;margin-bottom:14px;}
  #jpnLibRoot .hero-lead{font-size:15px;line-height:1.65;letter-spacing:-0.02em;}
  #jpnLibRoot .cat-cards{grid-template-columns:1fr;gap:12px;margin-top:30px;}
  #jpnLibRoot .cat-card{min-height:168px;padding:22px 20px;}
  #jpnLibRoot .cat-card-mid{margin:16px 0 18px;}
  #jpnLibRoot .cat-card h2{font-size:21px;}
  #jpnLibRoot .cat-card p{font-size:14px;}
  #jpnLibRoot .grid{grid-template-columns:1fr;gap:12px;}
  #jpnLibRoot .hero{padding-bottom:28px;}
  #jpnLibRoot .cat-sec{margin-top:44px;}
  #jpnLibRoot .cat-head{padding:18px 18px;}
  #jpnLibRoot .cat-head h2{font-size:21px;}
  #jpnLibRoot .card{padding:20px 18px;}
  #jpnLibRoot .card h3{font-size:17.5px;}
}

#jpnLibRoot:has(.fl-doc){padding-top:56px}
#jpnLibRoot .fl-doc{--body:#D6D5D0;--muted:#A9A8A3;--paper:#F1EFE8;--ink:#1A1917;--line2:rgba(244,243,238,.28);max-width:760px;margin:0 auto;letter-spacing:-.015em;overflow-wrap:break-word}
#jpnLibRoot .fl-doc h1:focus{outline:none}
#jpnLibRoot .fl-doc :is(p,dd,li,h1,h2,h3){text-wrap:pretty}
#jpnLibRoot .fl-doc :is(a,button,summary,input):focus-visible{outline:2px solid var(--coral);outline-offset:3px}
#jpnLibRoot .fl-body>h2.sec:first-child{margin-top:28px}
#jpnLibRoot .fl-hide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
#jpnLibRoot .fl-back{display:inline-flex;align-items:center;min-height:44px;color:var(--muted);font-size:14px;font-weight:600;text-decoration:none}
#jpnLibRoot .fl-back:hover{color:var(--fg)}

/* 자료 맨 위: 무엇인지 → 누구에게 → 무엇이 들어 있는지 → 어떻게 쓰는지 */
#jpnLibRoot .doc-title{font-size:38px;font-weight:700;line-height:1.26;letter-spacing:-.035em;color:var(--fg);margin:10px 0 0}
#jpnLibRoot .doc-title span{display:block;margin-top:8px;font-size:21px;font-weight:600;line-height:1.42;letter-spacing:-.025em;color:var(--coral)}
#jpnLibRoot .doc-title .fl-hide{margin:0}
#jpnLibRoot .doc-lead{font-size:17px;line-height:1.7;color:var(--body);margin:18px 0 0}
#jpnLibRoot .fl-facts{margin:26px 0 0;border-top:1px solid var(--line2)}
#jpnLibRoot .fl-facts div{display:grid;grid-template-columns:104px minmax(0,1fr);gap:12px;padding:14px 0;border-bottom:1px solid var(--line)}
#jpnLibRoot .fl-facts dt{font-size:14.5px;font-weight:600;line-height:1.6;color:var(--muted);margin:0}
#jpnLibRoot .fl-facts dd{font-size:16px;font-weight:500;line-height:1.55;color:var(--fg);margin:0}
#jpnLibRoot .fl-facts dd span{display:block}
#jpnLibRoot .fl-go{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;margin:22px 0 0;padding:0 16px;border:0;border-radius:8px;background:var(--coral);color:#1D0F0D;font:inherit;font-size:17px;font-weight:700;cursor:pointer}
#jpnLibRoot .fl-toc{margin:22px 0 0}
#jpnLibRoot .fl-toc summary{display:flex;align-items:center;justify-content:space-between;min-height:48px;cursor:pointer;list-style:none;font-size:15px;font-weight:700;color:var(--fg)}
#jpnLibRoot .fl-toc summary::-webkit-details-marker{display:none}
#jpnLibRoot .fl-toc summary:after{content:'펼치기';font-size:13.5px;font-weight:600;color:var(--muted)}
#jpnLibRoot .fl-toc[open] summary:after{content:'접기'}
#jpnLibRoot .fl-toc button{display:block;width:100%;min-height:44px;padding:10px 0;border:0;border-top:1px solid var(--line);background:none;color:var(--body);font:inherit;font-size:15.5px;line-height:1.5;text-align:left;cursor:pointer}
#jpnLibRoot .fl-toc button:hover{color:var(--coral)}
#jpnLibRoot .byline{font-size:13px;color:var(--muted);margin:32px 0 0}

/* 본문 */
#jpnLibRoot .fl-body{font-size:16.5px;line-height:1.75;color:var(--body);margin-top:12px}
#jpnLibRoot .fl-body p:not(:where(.doc-res *)){font-size:inherit;line-height:inherit;margin:0 0 16px}
#jpnLibRoot .fl-body b,#jpnLibRoot .fl-body strong:not(:where(.doc-res *)){font-weight:700;color:var(--fg)}
#jpnLibRoot .fl-body [style*="background:#fff"] b{color:inherit}
#jpnLibRoot .fl-body a:not(.btn,.doc-res-card){color:var(--fg);text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
#jpnLibRoot h2.sec{scroll-margin-top:72px;margin:56px 0 14px;padding-top:28px;border-top:1px solid var(--line2);font-size:25px;font-weight:700;line-height:1.36;letter-spacing:-.03em;color:var(--fg)}
#jpnLibRoot .fl-body .sec-desc{color:var(--body);margin:0 0 18px}
#jpnLibRoot .fl-src~*,#jpnLibRoot .fl-body .fl-src~p{font-size:14px;line-height:1.7;color:var(--muted)}
#jpnLibRoot h2.sec.fl-src{font-size:17px}
#jpnLibRoot .fl-body h3{font-size:19px;font-weight:700;line-height:1.42;letter-spacing:-.025em;color:var(--fg);margin:0 0 12px}
#jpnLibRoot .fl-body :is(ul,ol){margin:0 0 16px;padding-left:20px}
#jpnLibRoot .fl-body ul{list-style:disc}
#jpnLibRoot .fl-body ol{list-style:decimal}
#jpnLibRoot .fl-body li{margin:0 0 8px}
#jpnLibRoot .step{padding:24px 0 8px;border-top:1px solid var(--line)}
#jpnLibRoot h2.sec+.step,#jpnLibRoot .sec-desc+.step{border-top:0;padding-top:8px}
#jpnLibRoot .step .num{display:block;position:static;width:auto;height:auto;padding:0;border:0;background:none;line-height:1.5;text-align:left;margin:0 0 6px;font-size:14px;font-weight:700;color:var(--coral)}
#jpnLibRoot .fl-body .point,#jpnLibRoot .tip,#jpnLibRoot .rule{margin:18px 0;padding:16px 18px;border-radius:8px;background:#191918;font-size:15.5px;line-height:1.7;color:var(--body)}
#jpnLibRoot .rule p:last-child,#jpnLibRoot .tip p:last-child{margin-bottom:0}
#jpnLibRoot .btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 20px;border-radius:8px;background:var(--coral);color:#1D0F0D;font-size:15px;font-weight:700;text-decoration:none}
#jpnLibRoot .btn.ghost{background:none;border:1px solid var(--line2);color:var(--fg)}
#jpnLibRoot .cta-top{display:flex;gap:10px;flex-wrap:wrap}
#jpnLibRoot .fl-body figure{margin:22px 0!important}
#jpnLibRoot .fl-body img:not(:where(.doc-res *)){max-width:100%;height:auto}
#jpnLibRoot .fl-body figcaption{font-size:14px!important;line-height:1.6!important;color:var(--muted)!important}

/* 복사해서 쓰는 글: 어두운 화면에서 이것만 밝은 종이색 */
#jpnLibRoot .fl-copy{margin:22px 0;border-radius:10px;overflow:hidden;background:var(--paper);color:var(--ink)}
#jpnLibRoot .fl-copy .prompt-label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0!important;padding:12px 12px 12px 18px;border-bottom:1px solid rgba(26,25,23,.14)}
#jpnLibRoot .fl-copy .prompt-label span{font-size:15.5px;font-weight:700;line-height:1.45;color:var(--ink)}
#jpnLibRoot button.copy{flex-shrink:0;min-width:76px;min-height:44px;padding:0 16px;border:0;border-radius:8px;background:var(--coral);color:#1D0F0D;font:inherit;font-size:15px;font-weight:700;cursor:pointer}
#jpnLibRoot .fl-copy pre{margin:0!important;padding:16px 18px 20px!important;border:0!important;border-radius:0!important;background:none!important;color:var(--ink)!important;font-family:inherit!important;font-size:16px!important;line-height:1.75!important;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}

/* 표: 휴대폰에서 칸을 숨기지 않고 한 줄씩 세로로 */
#jpnLibRoot table.toc{width:100%;border-collapse:collapse;margin:16px 0 24px;font-size:15.5px;border-top:1px solid var(--line2)}
#jpnLibRoot table.toc :is(th,td){padding:13px 12px 13px 0;border:0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;line-height:1.6;background:none}
#jpnLibRoot table.toc th{font-size:14px;font-weight:600;color:var(--muted)}
#jpnLibRoot table.toc td:first-child{font-weight:700;color:var(--fg)}
#jpnLibRoot table.toc .fl-none{display:none}

#jpnLibRoot .links{display:grid;margin-top:12px}
#jpnLibRoot .links a{display:flex;gap:12px;padding:14px 0;border-bottom:1px solid var(--line);color:var(--fg);font-size:15.5px;font-weight:600;line-height:1.5;text-decoration:none}
#jpnLibRoot .links a span{color:var(--coral)}
#jpnLibRoot .foot{margin:40px 0 0;font-size:13px;color:var(--muted)}

@media (max-width:720px){
#jpnLibRoot:has(.fl-doc){padding:16px 20px 72px}
#jpnLibRoot .doc-title{font-size:28px;line-height:1.3;margin-top:2px}
#jpnLibRoot .doc-title span{font-size:17.5px;margin-top:6px}
#jpnLibRoot .doc-lead{font-size:16px;margin-top:14px}
#jpnLibRoot .fl-facts{margin-top:20px}
#jpnLibRoot .fl-facts div{grid-template-columns:86px minmax(0,1fr);padding:12px 0}
#jpnLibRoot .fl-facts dt{font-size:14px}
#jpnLibRoot .fl-facts dd{font-size:15.5px}
#jpnLibRoot h2.sec{font-size:22px;margin-top:44px;padding-top:24px}
#jpnLibRoot table.fl-stack tr:has(th){display:none}
#jpnLibRoot table.fl-stack tr{display:block;padding:14px 0;border-bottom:1px solid var(--line)}
#jpnLibRoot table.fl-stack td{display:grid;grid-template-columns:86px minmax(0,1fr);gap:12px;padding:3px 0;border:0;white-space:normal}
#jpnLibRoot table.fl-stack td:before{content:attr(data-th);font-size:14px;font-weight:600;color:var(--muted)}
#jpnLibRoot table.fl-stack td:first-child{display:block;font-size:16.5px;padding-bottom:4px}
#jpnLibRoot table.fl-stack td:first-child:before{content:none}
}
#jpnLibRoot .fl-doc .doc-res{font-size:14px;line-height:20px;letter-spacing:normal}
`;

  var styleEl = document.createElement("style");
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  var state = { data: null, q: "" };

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function parseHash() {
    var h = (location.hash || "").replace(/^#/, "");
    if (h.indexOf("g-") === 0) return { mode: "detail", id: h.slice(2) };
    if (h === "gonggu" || h === "ai") return { mode: "cat", cat: h };
    return { mode: "home" };
  }

  function bindCopy(container) {
    var btns = container.querySelectorAll("button.copy");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        var el = document.getElementById(this.getAttribute("data-copy"));
        if (!el) return;
        var txt = el.innerText;
        var b = this;
        function done() { b.textContent = "복사됨"; setTimeout(function () { b.textContent = "복사"; }, 1600); }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(done, legacy);
        } else { legacy(); }
        function legacy() {
          var ta = document.createElement("textarea");
          ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
          document.body.appendChild(ta); ta.select();
          try { document.execCommand("copy"); done(); } catch (e) {}
          document.body.removeChild(ta);
        }
      });
    }
  }

  function renderHome() {
    var d = state.data;
    var html = '<div class="wrap"><div class="hero"><p class="hero-eyebrow">페이노트 무료 자료실</p><h1 class="hero-title">부업이 처음이어도<br>바로 쓸 수 있는 무료 자료실</h1><p class="hero-lead">공동구매 중개를 시작하거나, 혼자 하는 일을 AI로 줄이고 싶다면.<br class="pc-only"> 지금 필요한 주제부터 골라보세요.</p></div><div class="cat-cards">';
    d.categories.forEach(function(cat){
      var list=d.items.filter(function(it){return it.category===cat.id;});
      html+='<a class="cat-card '+esc(cat.theme||'coral')+'" href="#'+esc(cat.id)+'"><span class="cat-card-top"><span class="lib-count">무료 자료 '+list.length+'개</span></span><div class="cat-card-mid"><h2>'+esc(cat.name)+'</h2><p>'+esc(cat.desc)+'</p></div><span class="lib-samples">'+list.slice(0,2).map(function(it){return '<span>'+esc(it.title)+'</span>';}).join('')+'</span><span class="cat-card-cta">자료 목록 보기 <span aria-hidden="true">→</span></span></a>';
    });
    if(d.community) html+='</div><aside class="lib-community" aria-label="카카오톡 오픈채팅"><p class="lib-kakao-note"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path fill="#fee500" d="M21 11.5a9 9 0 0 1-9 9c-1.5 0-2.9-.35-4.15-1L3 21l1.4-4.3A9 9 0 1 1 21 11.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="8" cy="11.5" r=".9" fill="currentColor"/><circle cx="12" cy="11.5" r=".9" fill="currentColor"/><circle cx="16" cy="11.5" r=".9" fill="currentColor"/></svg><span>공동구매 진행 소식과 실무 질문은 카카오톡 오픈채팅에서 나눠요.</span></p><div class="lib-kakao-room"><h2>지공의 공동구매 중개 소통방</h2><a href="'+esc(d.community.url)+'" target="_blank" rel="noopener" aria-label="지공의 공동구매 중개 소통방 입장하기">입장하기 <span aria-hidden="true">↗</span></a></div></aside>';
    else html+='</div>';
    mount.innerHTML=html+'</div>';
  }

  function cardHtml(it, number, pinned) {
    var href = it.type === 'article' ? '#g-' + encodeURIComponent(it.id) : esc(it.url);
    var target = it.type === 'article' ? '' : ' target="_blank" rel="noopener"';
    var labels = {'settlement-flow':'돈의 흐름과 정산','roadmap-4w':'4주 실행 로드맵','lecture-check':'결제 전 체크리스트','pickle-routine':'AI 비서 루틴'};
    var label = Object.prototype.hasOwnProperty.call(labels,it.id) ? labels[it.id] : (it.kind || '실전 자료');
    var key = it.category === 'gonggu' ? 'gonggu' : 'ai';
    if (pinned) return '<li class="lib-post lib-post-pinned"><a class="lib-post-link" href="' + href + '"' + target + '><span class="lib-pin-icon" role="img" aria-label="고정 게시글"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M16 3l5 5-3 1-3 4v3l-1 1-7-7 1-1h3l4-3 1-3ZM10.5 13.5 4 20" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div class="lib-post-copy"><h2>' + esc(it.title) + '</h2></div></a></li>';
    return '<li class="lib-post"><a class="lib-post-link" href="' + href + '"' + target + '><div class="lib-post-cover cover-' + key + '" aria-hidden="true"><span>PAYNOTE / ' + (key === 'gonggu' ? '공동구매' : '1인 사업 · AI') + '</span><b>' + esc(label) + '</b></div>' +
      '<div class="lib-post-copy"><span class="lib-row-no">No. ' + pad2(number) + '</span><h2>' + esc(it.title) + '</h2></div></a></li>';
  }

  function renderCategory(catId) {
    var d = state.data;
    var cat = d.categories.find(function(c){return c.id === catId;}) || d.categories[0];
    var entries = d.items.filter(function(it){return it.category === cat.id;}).map(function(it,j){return {item:it,number:j+1,pinned:it.category === "gonggu" && it.id === "roadmap-4w"};}).sort(function(a,b){return Number(b.pinned)-Number(a.pinned) || a.number-b.number;});
    var html = '<div class="wrap lib-category"><div class="topbar"><a class="back lib-category-back" href="#free"><span class="lib-back-pc">← 전체 카테고리</span><span class="lib-back-mo">← 자료실 처음으로</span></a></div>';
    html += '<h1 class="hero-title">' + esc(cat.name) + '</h1><p class="hero-lead">' + esc(cat.desc) + '</p>';
    html += '<nav class="switch-tabs" aria-label="무료 자료 카테고리">';
    d.categories.forEach(function(c){
      var active = c.id === cat.id;
      var cnt = d.items.filter(function(it){return it.category === c.id;}).length;
      html += '<a class="stab' + (active?' on':'') + '" href="#' + esc(c.id) + '"' + (active?' aria-current="page"':'') + '>' + esc(c.name) + ' · ' + cnt + '</a>';
    });
    html += '</nav><div class="lib-search"><label for="jpnSearch">자료 검색</label><input class="search-input" id="jpnSearch" type="search" placeholder="제목, 키워드, 번호 (예: 02)" value="' + esc(state.q) + '"></div><div class="lib-results" role="status"></div><div class="lib-posts"></div></div>';
    mount.innerHTML = html;

    var input = mount.querySelector('#jpnSearch');
    var results = mount.querySelector('.lib-results');
    var posts = mount.querySelector('.lib-posts');
    function paint(){
      var q = state.q.trim().normalize('NFKC').toLowerCase();
      var numeric = q.match(/^(?:no\.?\s*|#\s*)?(\d+)\s*(?:번)?$/i);
      var matching = entries.filter(function(e){
        if(numeric) return e.number === Number(numeric[1]);
        var it = e.item;
        var searchable = [it.title,it.summary,it.kind,it.keywords,it.tags].join(' ').normalize('NFKC').toLowerCase();
        return !q || q.split(/\s+/).every(function(word){return searchable.indexOf(word) !== -1;});
      });
      results.textContent = (q ? '검색 결과 ' : '무료 자료 ') + matching.length + '개';
      posts.innerHTML = matching.length ? '<ul class="lib-post-list">' + matching.map(function(e){return cardHtml(e.item,e.number,e.pinned);}).join('') + '</ul>' : '<p class="empty">일치하는 자료가 없어요. 다른 제목, 키워드 또는 번호로 검색해 보세요.</p>';
    }
    input.addEventListener('input',function(e){if(!e.isComposing){state.q=input.value;paint();}});
    input.addEventListener('compositionend',function(){state.q=input.value;paint();});
    paint();
  }

  function detailResources(where) {
    var top = where === 'top';
    var roadmap = state.data.items.find(function(it){return it.id === 'roadmap-4w';});
    var chat = state.data.community;
    var cards = [
      ['roadmap', roadmap ? roadmap.url : 'https://litt.ly/jeeallth', 'https://cdn.litt.ly/images/z4bABjtw3bbil3WiEac7vneaI0XMThNZ?s=600x600&f=webp', '무료 PDF', '공동구매 중개 부업 4주 로드맵', '무료로 받기', '→'],
      ['class', 'https://jeegongpaynote.co.kr/CLASS', BASE + 'assets/_site/class.jpg', '클래스', '공동구매 중개 수익화 클래스', '자세히 보기', '→'],
      ['chat', chat ? chat.url : 'https://open.kakao.com/o/gx9Qq5wg', BASE + 'assets/_site/chat.png', '오픈카카오톡', '공구 중개 수익화 단톡방', '입장하기', '↗']
    ];
    return '<section class="doc-res doc-res-' + where + '" aria-label="' + (top ? '본문 위 추천 자료' : '본문 아래 추천 자료') + '">' +
      '<p class="doc-res-title">' + (top ? '이 글과 함께 보면 좋은 자료' : '다음 단계로 이어가기') + '</p><div class="doc-res-list">' + cards.map(function(card){
        return '<a class="doc-res-card doc-res-' + card[0] + '" target="_blank" rel="noopener" href="' + esc(card[1]) + '">' +
          '<span class="doc-res-thumb"><img src="' + esc(card[2]) + '" alt=""' + (top ? '' : ' loading="lazy"') + '></span>' +
          '<span class="doc-res-copy"><small>' + card[3] + '</small><strong>' + card[4] + '</strong></span>' +
          '<span class="doc-res-btn">' + card[5] + ' <span aria-hidden="true">' + card[6] + '</span></span></a>';
      }).join('') + '</div></section>';
  }

  // "큰 제목 | 설명" 을 나눈다. | 가 없으면 전체가 큰 제목.
  function splitTitle(title) {
    var i = title.indexOf(" | ");
    return i < 0 ? [title, ""] : [title.slice(0, i), title.slice(i + 3)];
  }

  function jump(el) {
    el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  // 본문 글은 그대로 두고 감싸기·표시만 더한다.
  function arrange(body) {
    body.querySelectorAll("pre").forEach(function (pre, i) {
      if (!pre.id) pre.id = "fl-pre-" + i;
      var btn = body.querySelector('button.copy[data-copy="' + pre.id + '"]');
      var label = btn && btn.closest(".prompt-label");
      if (!label) {
        label = document.createElement("div");
        label.className = "prompt-label";
        label.innerHTML = '<span></span><button class="copy" type="button" data-copy="' + pre.id + '">복사</button>';
      }
      var box = document.createElement("div");
      box.className = "fl-copy";
      pre.before(box);
      box.append(label, pre);
    });
    body.querySelectorAll("table.toc").forEach(function (table) {
      var rows = Array.from(table.rows);
      var heads = Array.from(rows[0].cells);
      if (!rows[0].querySelector("th") || rows.some(function (r) { return r.cells.length !== heads.length; })) return;
      var shown = heads.filter(function (h, c) {
        var empty = rows.every(function (r) { return !r.cells[c].textContent.trim(); });
        rows.forEach(function (r) { r.cells[c].setAttribute("data-th", h.textContent); if (empty) r.cells[c].classList.add("fl-none"); });
        return !empty;
      }).length;
      if (shown > 2) table.classList.add("fl-stack");
    });
    body.querySelectorAll("h2.sec").forEach(function (h) { if (/^출처/.test(h.textContent)) h.classList.add("fl-src"); });
  }

  function renderDetail(item) {
    var t = splitTitle(item.title);
    var body = (item.articleHtml || "").replace(/^\s*<div class="cta-top">(?:<a\b[^>]*>[\s\S]*?<\/a>\s*)+<\/div>/, '');
    var social = '';
    body = body.replace(/<h2 class="sec">더 알아보기<\/h2>\s*<div class="links">((?:<a\b[^>]*>[\s\S]*?<\/a>\s*)+)<\/div>\s*$/, function (all, links) {
      var kept = (links.match(/<a\b[^>]*>[\s\S]*?<\/a>/g) || []).filter(function (link) { return !/open\.kakao\.com\/o\/gx9Qq5wg|jeegongpaynote\.co\.kr\/SHOP\/\?idx=3|litt\.ly\/jeeallth/i.test(link); });
      social = kept.length ? '<div class="links">' + kept.join('') + '</div>' : '';
      return '';
    });

    mount.innerHTML = '<div class="fl-doc"><a class="fl-back" href="#' + esc(item.category || "free") + '">← 목록으로</a>' +
      '<h1 class="doc-title">' + esc(t[0]) + (t[1] ? '<span class="fl-hide"> | </span><span>' + esc(t[1]) + '</span>' : '') + '</h1>' +
      (item.lead ? '<p class="doc-lead">' + item.lead + '</p>' : '') +
      '<dl class="fl-facts"></dl><div class="fl-start"></div>' +
      '<div class="fl-body">' + body + '</div>' + detailResources("bottom") + social +
      (item.byline ? '<p class="byline">' + esc(item.byline) + '</p>' : '') +
      '<p class="foot">© 지공의 페이노트 · jeegongpaynote.co.kr</p></div>';

    var box = mount.querySelector(".fl-body");
    arrange(box);
    var copies = box.querySelectorAll(".fl-copy");
    var secs = Array.from(box.querySelectorAll("h2.sec"));

    var kinds = (item.kind || "").split(" · ").filter(function (k) { return k && k !== "가이드"; });
    var facts = [
      ["이런 분께", item.who && esc(item.who)],
      ["들어 있는 것", kinds.map(function (k) { return "<span>" + esc(k) + "</span>"; }).join("")],
      ["쓰는 방법", copies.length ? "밝은 칸의 「복사」를 누르고, 쓸 곳에 붙여 넣으세요." : "위에서부터 차례로 읽고 따라 하세요."]
    ];
    mount.querySelector(".fl-facts").innerHTML = facts.filter(function (f) { return f[1]; }).map(function (f) { return "<div><dt>" + f[0] + "</dt><dd>" + f[1] + "</dd></div>"; }).join("");

    var start = mount.querySelector(".fl-start");
    if (copies.length) {
      start.innerHTML = '<button class="fl-go" type="button">복사할 글 ' + copies.length + '개 바로 보기 ↓</button>';
      start.firstChild.addEventListener("click", function () {
        // 첫 복사 칸이 든 구역 제목부터 보여 준다.
        var before = secs.filter(function (h) { return h.compareDocumentPosition(copies[0]) & Node.DOCUMENT_POSITION_FOLLOWING; });
        jump(before.pop() || copies[0]);
      });
    }
    if (secs.length > 1) {
      var toc = document.createElement("details");
      toc.className = "fl-toc";
      toc.innerHTML = "<summary>목차 " + secs.length + "개</summary>";
      secs.forEach(function (h) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = h.textContent;
        b.addEventListener("click", function () { jump(h); });
        toc.append(b);
      });
      start.append(toc);
    }
    // 추천 자료는 첫 구역을 다 본 자리에 둔다. 구역이 하나뿐이면 아래쪽 추천만 남긴다.
    if (secs[1]) secs[1].insertAdjacentHTML("beforebegin", detailResources("top"));

    bindCopy(mount);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function render() {
    if (!state.data) return;
    var r = parseHash();
    if (r.mode === "detail") {
      var found = state.data.items.filter(function (it) { return it.id === r.id && it.type === "article"; })[0];
      if (found) { renderDetail(found); return; }
    }
    if (r.mode === "cat") { renderCategory(r.cat); return; }
    state.q = "";
    renderHome();
  }

  window.addEventListener("hashchange", function(){state.q = "";render();var h=mount.querySelector('h1');if(h){h.setAttribute('tabindex','-1');h.focus({preventScroll:true});}window.scrollTo(0,0);});

  mount.innerHTML = '<div class="wrap"><p class="hero-lead">자료를 불러오는 중입니다...</p></div>';
  fetch(BASE + "data.json?v=" + Math.floor(Date.now() / 60000), { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (json) { json.community = json.items.find(function(it){return it.id === 'openchat';});
      json.items = json.items.filter(function(it){return it.id !== 'openchat' && it.id !== 'ebook-az';});
      json.categories = json.categories.map(function(c){if(c.id === 'gonggu'){c.name = '공동구매 수익화 무료 자료'; c.desc = '공동구매 중개 수익화 실전 가이드';}return c;});
      state.data = json; render(); })
    .catch(function () {
      mount.innerHTML = '<div class="wrap"><p class="hero-lead">자료를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.</p></div>';
    });
})();