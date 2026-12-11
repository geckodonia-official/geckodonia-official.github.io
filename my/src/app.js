/* ==========================================================================
   GECKODONIA 내 채집통 (/my/) — 손님용 사육·번식 포털
   --------------------------------------------------------------------------
   - Google 로그인(GIS) → 서버에서 id_token 검증
   - 내 개체(연동/개인) · 크루 공유 토글 · 3종 QR 라벨
   - 허스번드리: 급여·체중·탈피 + 메이팅·산란·해칭, 산란 예정창/해칭 D-day
   원본입니다. 배포는 build.py → dist/app.min.js 로 합니다.
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.GD_MY_CONFIG || {};
  var API = String(CFG.API || '');
  var CLIENT = String(CFG.GOOGLE_CLIENT_ID || '');
  var SITE = String(CFG.SITE || 'https://geckodonia-official.github.io');
  var LS = 'gd_my_auth_v1';

  var TYPES = [
    { id: 'feeding', name: '급여', ic: '🍽️' },
    { id: 'weight', name: '체중', ic: '⚖️' },
    { id: 'shed', name: '탈피', ic: '🌿' },
    { id: 'mating', name: '메이팅', ic: '💞' },
    { id: 'laying', name: '산란', ic: '🥚' },
    { id: 'hatching', name: '해칭', ic: '🐣' },
    { id: 'note', name: '메모', ic: '📝' }
  ];
  var FOODS = ['슈퍼푸드', '귀뚜라미', '밀웜', '두비아', '기타'];
  var REACTIONS = ['잘 먹음', '보통', '무반응', '거식'];
  var SHEDS = ['완전', '부분', '부전'];
  var SHED_BODY = ['전신', '부분'];
  var METHODS = ['자연', '인공'];
  var EGG_STATE = ['정상', '중지란', '곰팡이'];
  var SEX = [{ v: 'male', t: '수컷 ♂' }, { v: 'female', t: '암컷 ♀' }, { v: '', t: '미구분' }];

  var LAY_FROM = 21, LAY_TO = 45;         /* 메이팅 → 산란 예정창 */
  var HATCH_DUE = 60, HATCH_MIN = 55, HATCH_MAX = 75, HATCH_WARN = 70;  /* 25℃ 기본값 */

  /* 인큐베이팅 온도(℃) → 해칭 예정일·창 (25℃ 미입력 시 기본) */
  var HATCH_BANDS = [
    { min: 25.95, max: 99, due: 55, win: [50, 62], warn: 65, label: '26℃ 이상' },
    { min: 24.5, max: 25.95, due: 60, win: [55, 70], warn: 73, label: '25℃' },
    { min: 22.5, max: 24.5, due: 70, win: [65, 80], warn: 83, label: '23~24℃' },
    { min: 20.5, max: 22.5, due: 85, win: [75, 95], warn: 98, label: '21~22℃' },
    { min: -99, max: 20.5, due: 95, win: [85, 110], warn: 115, label: '20℃ 이하' }
  ];
  var HATCH_TEMPS = [22, 24, 25, 26];

  /* ---------------- 6등급 채집통 ---------------- */
  var TIERS = [
    { id: 'purple', name: '퍼플', en: 'PURPLE', c1: '#8B5CF6', c2: '#6D28D9' },
    { id: 'mono', name: '블랙/화이트', en: 'BLACK / WHITE', c1: '#18181B', c2: '#F8FAFC' },
    { id: 'gold', name: '골드', en: 'GOLD', c1: '#D4AF37', c2: '#F59E0B' },
    { id: 'silver', name: '실버', en: 'SILVER', c1: '#94A3B8', c2: '#CBD5E1' },
    { id: 'copper', name: '카퍼', en: 'COPPER', c1: '#B87333', c2: '#9A3412' },
    { id: 'earth', name: '흙색', en: 'EARTH', c1: '#78553A', c2: '#5C4033' }
  ];
  /* 모프 → 기본 등급 (위에서부터 먼저 맞는 것) */
  var TIER_MORPH = [
    { id: 'purple', kw: ['superdalmatian', '슈퍼달마시안', 'superdal', 'cappuccinolilly', '카푸치노릴리', 'axanthiclilly', '액산틱릴리', 'mystic', '미스틱'] },
    { id: 'mono', kw: ['lillywhite', 'lilywhite', '릴리화이트', 'axanthic', '액산틱', '아잔틱', 'dalmatian', '달마시안', 'monochrome', '모노크롬', 'black', '블랙', 'white', '화이트'] },
    { id: 'gold', kw: ['harlequin', '할리퀸', 'extremeharlequin', 'cream', '크림', 'flame', '플레임', 'gold', '골드'] },
    { id: 'silver', kw: ['ghost', '고스트', 'silver', '실버', 'hypo', '하이포', 'pastel', '파스텔', 'snow', '스노우'] },
    { id: 'copper', kw: ['cappuccino', '카푸치노', 'sable', '세이블', 'brindle', '브린들', 'tiger', '타이거', 'bronze', '브론즈'] },
    { id: 'earth', kw: ['normal', '노멀', 'wild', '와일드', 'tricolor', '트라이컬러'] }
  ];
  var TIER_LS = 'gd_my_tier_v1';

  var S = {
    token: '', ident: null, owner: null, geckos: [], records: [],
    demo: false, preview: '', status: '', tab: 'geckos', geckoId: '', recType: 'feeding',
    pick: {}, busy: false, labelFocus: '', tierFilter: 'all',
    ai: { msgs: [], busy: false, ready: false }
  };

  /* ---------------- 유틸 ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayISO() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function toDate(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  function addDays(iso, n) {
    var d = toDate(iso);
    if (!d) return '';
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function daysBetween(a, b) {
    var da = toDate(a), db = toDate(b);
    if (!da || !db) return null;
    return Math.round((db - da) / 86400000);
  }
  function fmtDot(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[1] + '.' + m[2] + '.' + m[3] : String(iso || '');
  }
  function fmtShort(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[2].replace(/^0/, '') + '/' + m[3] : String(iso || '');
  }
  function dday(iso) {
    var n = daysBetween(todayISO(), iso);
    if (n === null) return '';
    if (n === 0) return 'D-DAY';
    return n > 0 ? 'D-' + n : 'D+' + Math.abs(n);
  }
  function sexMark(v) {
    var t = String(v || '').toLowerCase();
    if (t === 'male' || t === 'm' || t === '수컷') return '♂';
    if (t === 'female' || t === 'f' || t === '암컷') return '♀';
    return '·';
  }
  function sexText(v) {
    var t = String(v || '').toLowerCase();
    if (t === 'male' || t === 'm' || t === '수컷') return '수컷';
    if (t === 'female' || t === 'f' || t === '암컷') return '암컷';
    return '미구분';
  }
  /* ---------------- 등급 헬퍼 ---------------- */
  function tierById(id) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].id === id) return TIERS[i];
    return TIERS[TIERS.length - 1];
  }
  function tierIndex(id) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].id === id) return i;
    return -1;
  }
  function morphTier(morph) {
    var s = String(morph || '').toLowerCase().replace(/[\s\-_·\/\.,]/g, '');
    if (!s) return 'earth';
    for (var i = 0; i < TIER_MORPH.length; i++) {
      var ks = TIER_MORPH[i].kw;
      for (var j = 0; j < ks.length; j++) if (s.indexOf(ks[j]) >= 0) return TIER_MORPH[i].id;
    }
    return 'earth';
  }
  function tierStore() {
    try { return JSON.parse(localStorage.getItem(TIER_LS) || '{}') || {}; } catch (e) { return {}; }
  }
  function tierSave(id, tier) {
    try {
      var m = tierStore();
      if (tier) m[id] = tier; else delete m[id];
      localStorage.setItem(TIER_LS, JSON.stringify(m));
    } catch (e) {}
  }
  /* 개인 지정(localStorage) → 서버값 → 모프 자동 매핑 순서 */
  function tierOf(g) {
    if (!g) return 'earth';
    var m = tierStore();
    var pick = m[g.gecko_id] || g.tier || '';
    if (pick && tierIndex(pick) >= 0) return pick;
    return morphTier(g.morph);
  }
  function tierCounts() {
    var c = { all: S.geckos.length };
    TIERS.forEach(function (t) { c[t.id] = 0; });
    S.geckos.forEach(function (g) { var id = tierOf(g); c[id] = (c[id] || 0) + 1; });
    return c;
  }

  /* ---------------- 해칭 예정 계산 (인큐베이팅 온도) ---------------- */
  function normTemp(v) {
    var s = String(v == null ? '' : v).replace(/[^\d.]/g, '');
    if (!s) return null;
    var n = parseFloat(s);
    if (!isFinite(n) || n < 10 || n > 40) return null;
    return Math.round(n * 10) / 10;
  }
  function hatchPlan(tempIn) {
    var t = normTemp(tempIn);
    if (t === null) t = 25;
    var band = HATCH_BANDS[HATCH_BANDS.length - 1];
    for (var i = 0; i < HATCH_BANDS.length; i++) {
      if (t >= HATCH_BANDS[i].min && t < HATCH_BANDS[i].max) { band = HATCH_BANDS[i]; break; }
    }
    return { temp: t, due: band.due, min: band.win[0], max: band.win[1], warn: band.warn, band: band.label };
  }

  function toast(msg) {
    var t = $('lbToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('on'); }, 2600);
  }
  function msg(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'msg' + (kind ? ' ' + kind : '');
  }
  function decodeJwt(t) {
    try {
      var p = String(t).split('.')[1];
      if (!p) return null;
      var b = p.replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      return JSON.parse(decodeURIComponent(escape(atob(b))));
    } catch (e) { return null; }
  }

  /* ---------------- 서버 ---------------- */
  function api(action, extra) {
    if (!API) return Promise.reject(new Error('서버 주소가 설정되지 않았습니다.'));
    var body = {};
    body.action = action;
    if (S.token) body.id_token = S.token;
    if (extra) Object.keys(extra).forEach(function (k) { body[k] = extra[k]; });
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    }).then(function (r) { return r.text(); })
      .then(function (txt) {
        var d;
        try { d = JSON.parse(txt); } catch (e) { throw new Error('서버 응답을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요.'); }
        if (!d || !d.ok) throw new Error((d && d.error) || '요청을 처리하지 못했습니다.');
        return d;
      });
  }

  /* ---------------- 인증 ---------------- */
  function loadAuth() {
    try {
      var a = JSON.parse(localStorage.getItem(LS) || 'null');
      if (a && a.token && a.exp && a.exp > Date.now() + 60000) return a;
    } catch (e) {}
    return null;
  }
  function saveAuth(token) {
    var p = decodeJwt(token) || {};
    var a = { token: token, exp: Number(p.exp || 0) * 1000, name: p.name || '', email: p.email || '',
      picture: p.picture || '', sub: p.sub || '' };
    try { localStorage.setItem(LS, JSON.stringify(a)); } catch (e) {}
    return a;
  }
  function clearAuth() { try { localStorage.removeItem(LS); } catch (e) {} }

  function initGoogle() {
    if (!CLIENT) {
      $('gbtn').innerHTML = '<p class="tiny" style="padding:10px 0">로그인 버튼은 <b>GOOGLE_CLIENT_ID</b> 설정 후 나타납니다.</p>';
      return;
    }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = function () {
      try {
        google.accounts.id.initialize({
          client_id: CLIENT,
          callback: onCredential,
          auto_select: false,
          cancel_on_tap_outside: true
        });
        google.accounts.id.renderButton($('gbtn'), {
          theme: 'filled_black', size: 'large', shape: 'pill',
          text: 'signin_with', logo_alignment: 'left', width: 300
        });
      } catch (e) {
        $('gbtn').innerHTML = '<p class="tiny" style="color:var(--red)">구글 로그인을 불러오지 못했습니다: ' + esc(e.message) + '</p>';
      }
    };
    s.onerror = function () {
      $('gbtn').innerHTML = '<p class="tiny" style="color:var(--red)">구글 로그인 스크립트를 불러오지 못했습니다. 네트워크를 확인해 주세요.</p>';
    };
    document.head.appendChild(s);
  }

  function onCredential(resp) {
    var token = resp && resp.credential;
    if (!token) return;
    S.token = token;
    var p = decodeJwt(token) || {};
    S.ident = p;
    enterApp();
  }

  /* ---------------- 데이터 ---------------- */
  /* my_me 응답을 화면 상태로 반영한다. status(pending·approved·blocked)에 따라 화면을 고른다. */
  function applyMe(d) {
    S.owner = d.owner || S.owner || {
      display_name: (S.ident && S.ident.name) || '', email: (S.ident && S.ident.email) || '', phone: '', memo: ''
    };
    S.status = String(d.status || (S.owner && S.owner.status) || 'approved');
    S.geckos = d.geckos || [];
    S.records = d.records || [];
    if (S.status === 'approved') { showApp(); renderAll(); }
    else if (S.status === 'blocked') showBlocked();
    else showPending();
    return S.status;
  }

  function loadAll() {
    return api('my_me').then(applyMe);
  }

  function enterApp() {
    if (S.demo) { renderAll(); return; }
    msg('recMsg', '');
    api('my_me').then(function (d) {
      var a = saveAuth(S.token);
      S.ident = S.ident || decodeJwt(S.token);
      if (!d.owner) d.owner = { display_name: a.name, email: a.email, phone: '' };
      applyMe(d);
    }).catch(function (e) {
      clearAuth();
      S.token = '';
      showGate();
      msg('gateNote', e.message, 'err');
      if (/CLIENT_ID/.test(e.message)) showCfgBanner(true);
    });
  }

  function showGate() {
    $('gate').hidden = false;
    $('app').hidden = true;
    $('userChip').hidden = true;
    if ($('pending')) $('pending').hidden = true;
    if ($('blocked')) $('blocked').hidden = true;
  }
  function showApp() {
    $('gate').hidden = true;
    $('app').hidden = false;
    $('userChip').hidden = false;
    if ($('pending')) $('pending').hidden = true;
    if ($('blocked')) $('blocked').hidden = true;
  }

  /* ---------------- 멤버십 승인 게이트 ---------------- */
  function showPending() {
    $('gate').hidden = true;
    $('app').hidden = true;
    if ($('blocked')) $('blocked').hidden = true;
    $('pending').hidden = false;
    $('userChip').hidden = true;
    var o = S.owner || {};
    var nm = o.display_name || (S.ident && S.ident.name) || '';
    $('userName').textContent = nm || '내 계정';
    $('userAv').textContent = String(nm || '·').slice(0, 1);
    $('pendName').value = nm;
    $('pendPhone').value = o.phone || '';
    $('pendMemo').value = o.memo || '';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function showBlocked() {
    $('gate').hidden = true;
    $('app').hidden = true;
    if ($('pending')) $('pending').hidden = true;
    $('blocked').hidden = false;
    $('userChip').hidden = true;
    var nm = (S.owner && S.owner.display_name) || (S.ident && S.ident.name) || '';
    $('userName').textContent = nm || '내 계정';
    $('userAv').textContent = String(nm || '·').slice(0, 1);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function savePending() {
    if (S.demo || S.preview) { toast('미리보기에서는 저장되지 않습니다'); return; }
    var name = $('pendName').value.trim();
    if (!name) { msg('pendMsg', '이름을 입력해 주세요.', 'err'); return; }
    var btn = $('pendSave');
    btn.disabled = true;
    msg('pendMsg', '저장 중…');
    api('my_update_owner', {
      display_name: name,
      phone: $('pendPhone').value.trim(),
      memo: $('pendMemo').value.trim()
    }).then(function (d) {
      S.owner = d.owner || S.owner;
      msg('pendMsg', '저장했습니다. 매장·크루가 확인하면 승인됩니다.', 'ok');
      toast('승인 신청 정보를 저장했습니다');
    }).catch(function (e) { msg('pendMsg', e.message, 'err'); })
      .then(function () { btn.disabled = false; });
  }

  function refreshApproval() {
    if (S.demo || S.preview) { toast('미리보기입니다 · 실제 계정과 무관합니다'); return; }
    var btn = $('pendRefresh');
    btn.disabled = true;
    msg('pendMsg', '승인 상태를 확인하는 중…');
    api('my_me').then(function (d) {
      var st = applyMe(d);
      if (st === 'pending') msg('pendMsg', '아직 승인 대기 중입니다. 매장·크루에 확인해 주세요.', '');
      else if (st === 'blocked') msg('pendMsg', '이용이 제한된 상태입니다. 매장에 문의해 주세요.', 'err');
    }).catch(function (e) { msg('pendMsg', e.message, 'err'); })
      .then(function () { btn.disabled = false; });
  }

  function showGatePreview(kind) {
    S.preview = kind;
    S.ident = { name: '미리보기 손님', email: 'preview@geckodonia', picture: '' };
    S.owner = {
      display_name: '미리보기 손님', email: 'preview@geckodonia', phone: '', memo: '',
      status: kind === 'blocked' ? 'blocked' : 'pending'
    };
    if (kind === 'blocked') showBlocked(); else showPending();
    toast('미리보기입니다 · 실제 계정과 무관합니다');
  }

  function showCfgBanner(on) {
    $('cfgBanner').hidden = !on;
  }

  /* ---------------- 렌더 ---------------- */
  function renderAll() {
    renderHead();
    renderStats();
    renderGeckos();
    renderHusbandry();
    renderSettings();
    if (S.geckoId) renderDetail();
    renderLabels();
    switchTab(S.tab);
  }

  function renderHead() {
    var name = (S.owner && S.owner.display_name) || (S.ident && S.ident.name) || '내 계정';
    var mail = (S.owner && S.owner.email) || (S.ident && S.ident.email) || '';
    $('whoName').textContent = name;
    $('whoMail').textContent = S.demo ? '미리보기 (저장되지 않습니다)' : mail;
    $('userChip').hidden = false;
    $('userName').textContent = name;
    var av = $('userAv');
    var pic = (S.owner && S.owner.picture) || (S.ident && S.ident.picture) || '';
    if (pic) av.innerHTML = '<img src="' + esc(pic) + '" alt="">';
    else av.textContent = String(name).slice(0, 1);
  }

  function renderStats() {
    var active = 0;
    S.geckos.forEach(function (g) { var b = breeding(g); if (b.state) active++; });
    var shared = S.geckos.filter(function (g) { return g.share_with_crew; }).length;
    var best = S.geckos.length ? TIERS[tierIndex(tierOf(S.geckos.slice().sort(function (a, b) { return tierIndex(tierOf(a)) - tierIndex(tierOf(b)); })[0]))] : null;
    $('statRow').innerHTML =
      '<div class="stat"><div class="k">Collection</div><div class="v">' + S.geckos.length + '<small>마리</small></div></div>' +
      '<div class="stat"><div class="k">Breeding</div><div class="v">' + active + '<small>진행</small></div></div>' +
      '<div class="stat stat--tier"><div class="k">Top Tier</div><div class="v" style="font-size:' + (best && best.name.length > 3 ? '15px' : '22px') + '">' + (best ? best.name : '—') + '</div></div>';
  }

  function geckoById(id) {
    for (var i = 0; i < S.geckos.length; i++) if (S.geckos[i].gecko_id === id) return S.geckos[i];
    return null;
  }
  function recordsOf(id) {
    return S.records.filter(function (r) { return r.gecko_id === id; });
  }
  function lastRecord(g) { return recordsOf(g.gecko_id)[0] || null; }

  function renderGeckos() {
    var box = $('geckoList');
    if (!box) return;
    var counts = tierCounts();
    $('geckoEmpty').hidden = S.geckos.length > 0;
    if ($('shelfHint')) {
      $('shelfHint').textContent = S.geckos.length
        ? (S.tierFilter === 'all' ? S.geckos.length + '개 진열' : counts[S.tierFilter] + ' / ' + S.geckos.length + '개')
        : '';
    }
    if ($('tierFilter')) {
      var f = '<button type="button" class="tf' + (S.tierFilter === 'all' ? ' on' : '') + '" data-tierfilter="all" role="tab" aria-selected="' + (S.tierFilter === 'all') + '">전체<em>' + counts.all + '</em></button>';
      TIERS.forEach(function (t) {
        f += '<button type="button" class="tf tf--' + t.id + (S.tierFilter === t.id ? ' on' : '') + '" data-tierfilter="' + t.id + '" role="tab" aria-selected="' + (S.tierFilter === t.id) + '">' +
          '<i class="d" aria-hidden="true"></i>' + t.name + '<em>' + (counts[t.id] || 0) + '</em></button>';
      });
      $('tierFilter').innerHTML = f;
    }
    var list = S.geckos.filter(function (g) { return S.tierFilter === 'all' || tierOf(g) === S.tierFilter; });
    list.sort(function (a, b) { return tierIndex(tierOf(a)) - tierIndex(tierOf(b)); });
    box.innerHTML = list.map(caseHTML).join('');
    if (!list.length) {
      box.innerHTML = '<p class="shelf-empty">이 등급의 채집통이 비어 있습니다.<br><b>전체</b>로 돌아가 다른 등급을 보세요.</p>';
    }
  }

  /* 아크릴 채집통 카드 */
  function caseHTML(g) {
    var tid = tierOf(g), t = tierById(tid);
    var lr = lastRecord(g);
    var meta = [g.morph ? esc(g.morph) : '', sexText(g.sex), g.weight_g ? esc(g.weight_g) + 'g' : ''].filter(Boolean).join(' · ');
    return '<article class="case case--' + tid + '" data-id="' + esc(g.gecko_id) + '" style="--tc:' + t.c1 + ';--tc2:' + t.c2 + '">' +
      '<div class="case-top"><span class="vents" aria-hidden="true"></span><span class="tier-badge">' + t.name + '</span></div>' +
      '<div class="case-glass">' +
        '<div class="ph">' + (g.photo_url ? '<img src="' + esc(g.photo_url) + '" alt="" loading="lazy">' : '<span class="ph-fb" aria-hidden="true">🦎</span>') + '</div>' +
        '<div class="nm">' + esc(g.name || '이름 없음') + '</div>' +
        '<div class="mp">' + (meta || '정보를 채워 주세요') + '</div>' +
        '<div class="cd">' + (g.linked ? '게코도니아 ' + esc(g.linked_geckodonia_id || '연동') : '개인 개체') + '</div>' +
        '<div class="case-recent">' + (lr ? fmtShort(lr.date) + ' ' + typeName(lr.type) : '기록 없음') + '</div>' +
        '<div class="case-acts">' +
          '<button type="button" class="mini" data-caseopen="' + esc(g.gecko_id) + '">✦ 오픈</button>' +
          '<button type="button" class="mini mini--tier" data-tierpick="' + esc(g.gecko_id) + '">등급</button>' +
          '<button type="button" class="mini mini--sw' + (g.share_with_crew ? ' on' : '') + '" data-share="' + esc(g.gecko_id) + '" aria-pressed="' + (!!g.share_with_crew) + '" title="크루 공유">공유</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function typeName(t) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === t) return TYPES[i].name;
    return t || '';
  }
  function typeIcon(t) {
    for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === t) return TYPES[i].ic;
    return '•';
  }

  function parentsOf(g) {
    var m = String(g.notes || '').match(/부\s*([^·]+?)\s*·\s*모\s*(.+)$/);
    if (m) return { sire: m[1].trim(), dam: m[2].trim() };
    return { sire: '', dam: '' };
  }

  function renderDetail() {
    var g = geckoById(S.geckoId);
    if (!g) { switchTab('geckos'); return; }
    var p = parentsOf(g);
    var recs = recordsOf(g.gecko_id);
    var tid = tierOf(g), tier = tierById(tid);
    var tStyle = '--tc:' + (tid === 'mono' ? '#F8FAFC' : tier.c1) + ';--tc2:' + tier.c2;
    $('detail').innerHTML =
      '<div class="d-hero d-hero--' + tid + '" style="--tc:' + tier.c1 + ';--tc2:' + tier.c2 + '">' +
        '<div class="ph">' + (g.photo_url ? '<img src="' + esc(g.photo_url) + '" alt="">' : '🦎') + '</div>' +
        '<div style="min-width:0">' +
          '<div class="code">' + esc(g.name || '이름 없음') + '</div>' +
          '<div class="sub">' + esc([g.morph, sexText(g.sex), g.hatch_date ? fmtDot(g.hatch_date) + ' 해칭' : ''].filter(Boolean).join(' · ') || '—') + '</div>' +
          '<div class="bs">' +
            '<span class="tier-badge tier-badge--lg" style="' + tStyle + '">' + tier.name + '</span>' +
            (g.linked ? '<span class="badge badge--link">게코도니아 ' + esc(g.linked_geckodonia_id) + '</span>' : '<span class="badge badge--private">개인 개체</span>') +
            (g.share_with_crew ? '<span class="badge badge--shared">크루 공유중</span>' : '<span class="badge badge--private">비공개</span>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="sec">' +
        '<div class="sec-h"><h2><span class="idx">INFO</span> 기본정보</h2><span class="hint">' + (recs.length ? '기록 ' + recs.length + '건' : '기록 없음') + '</span></div>' +
        '<dl class="kv">' +
          '<dt>등급</dt><dd><span class="tier-pill" style="' + tStyle + '">' + tier.name + '</span> <button type="button" class="mini-link" data-tierpick="' + esc(g.gecko_id) + '">바꾸기</button></dd>' +
          '<dt>모프</dt><dd>' + esc(g.morph || '—') + '</dd>' +
          '<dt>성별</dt><dd>' + sexText(g.sex) + '</dd>' +
          '<dt>체중</dt><dd>' + (g.weight_g ? esc(g.weight_g) + ' g' : '—') + '</dd>' +
          '<dt>해칭일</dt><dd>' + (g.hatch_date ? fmtDot(g.hatch_date) + ' (' + Math.max(0, daysBetween(g.hatch_date, todayISO()) || 0) + '일령)' : '—') + '</dd>' +
          (p.sire || p.dam ? '<dt>부모</dt><dd>부 ' + esc(p.sire || '—') + ' · 모 ' + esc(p.dam || '—') + '</dd>' : '') +
          (g.notes && !p.sire ? '<dt>메모</dt><dd>' + esc(g.notes) + '</dd>' : '') +
        '</dl>' +
        '<div class="btn-row" style="margin-top:12px">' +
          '<button type="button" class="btn btn--sm" data-caseopen="' + esc(g.gecko_id) + '">✦ 채집통 오픈</button>' +
          '<button type="button" class="btn btn--sm" data-act="label">🏷️ 이 개체 라벨</button>' +
          '<button type="button" class="btn btn--sm" data-act="edit">✏️ 정보 수정</button>' +
          '<a class="btn btn--sm btn--ghost" href="../consult/?care=1&amp;code=' + encodeURIComponent(g.linked_geckodonia_id || g.name) + '">건강상담·호텔링</a>' +
        '</div>' +
        '<button type="button" class="sw' + (g.share_with_crew ? ' on' : '') + '" data-share="' + esc(g.gecko_id) + '" aria-pressed="' + (!!g.share_with_crew) + '" style="margin-top:12px">' +
          '<span class="tr"></span>크루에게 공개 (상담·호텔링)</button>' +
        '<p class="tiny" style="margin-top:6px">' + (g.share_with_crew
          ? '센터 크루가 이 개체와 사육 기록을 상담·호텔링 목적으로 볼 수 있습니다.'
          : '꺼 두면 센터 크루도 이 개체를 볼 수 없습니다. 개인 개체는 기본이 비공개입니다.') + '</p>' +
      '</div>';

    renderRecForm();
    renderTimeline();
  }

  function renderTimeline() {
    var recs = recordsOf(S.geckoId);
    $('tlHint').textContent = recs.length ? '최근 ' + Math.min(recs.length, 30) + '건' : '';
    if (!recs.length) {
      $('timeline').innerHTML = '<p class="empty">아직 기록이 없습니다.<br>오늘 급여부터 남겨 보세요.</p>';
      return;
    }
    $('timeline').innerHTML = recs.slice(0, 30).map(function (r) {
      return '<div class="tl-item" data-t="' + esc(r.type) + '">' +
        '<div class="d">' + fmtDot(r.date) + ' · ' + typeName(r.type) + '</div>' +
        '<div class="t">' + typeIcon(r.type) + ' ' + esc(payloadTitle(r)) + '</div>' +
        (payloadSub(r) ? '<div class="x">' + esc(payloadSub(r)) + '</div>' : '') +
      '</div>';
    }).join('');
  }

  function payloadTitle(r) {
    var p = r.payload || {};
    if (r.type === 'feeding') return [p.food, p.amount].filter(Boolean).join(' · ') || '급여';
    if (r.type === 'weight') return (p.weight_g || '?') + ' g';
    if (r.type === 'shed') return '탈피 ' + (p.state || '');
    if (r.type === 'mating') return '메이팅 ' + (p.partner || '');
    if (r.type === 'laying') return '산란 ' + (p.eggs || '') + '개';
    if (r.type === 'hatching') return '해칭 ' + (p.hatched || '') + '마리';
    if (r.type === 'note') return (p.text || '메모').slice(0, 40);
    return typeName(r.type);
  }
  function payloadSub(r) {
    var p = r.payload || {};
    var bits = [];
    if (r.type === 'feeding' && p.reaction) bits.push(p.reaction);
    if (r.type === 'shed' && p.body) bits.push(p.body);
    if (r.type === 'mating' && p.method) bits.push(p.method);
    if ((r.type === 'laying' || r.type === 'hatching') && p.clutch_no) bits.push(p.clutch_no);
    if (r.type === 'laying' && p.egg_status) bits.push(p.egg_status);
    if (r.type === 'hatching' && p.morph) bits.push(p.morph);
    if (r.type === 'note' && String(p.text || '').length > 40) bits.push(String(p.text).slice(40));
    return bits.filter(Boolean).join(' · ');
  }

  /* ---------------- 기록 폼 ---------------- */
  function renderRecForm() {
    $('recCount').textContent = recordsOf(S.geckoId).length + '건';
    $('recTypes').innerHTML = TYPES.map(function (t) {
      return '<button type="button" class="chip' + (S.recType === t.id ? ' on' : '') + '" data-rectype="' + t.id + '">' + t.ic + ' ' + t.name + '</button>';
    }).join('');
    $('recDate').value = $('recDate').value || todayISO();
    S.pick = {};
    renderRecFields();
  }

  function chips(key, list, soft) {
    return '<div class="chips">' + list.map(function (v) {
      return '<button type="button" class="chip' + (soft ? ' chip--soft' : '') + '" data-choice="' + key + '" data-val="' + esc(v) + '">' + esc(v) + '</button>';
    }).join('') + '</div>';
  }
  function field(label, id, ph, type) {
    return '<div class="field"><label for="' + id + '">' + label + '</label>' +
      '<input class="inp" id="' + id + '" type="' + (type || 'text') + '" placeholder="' + esc(ph || '') + '"></div>';
  }

  function renderRecFields() {
    var t = S.recType, h = '';
    if (t === 'feeding') {
      h = '<div class="field"><label>먹이</label>' + chips('food', FOODS, true) + '</div>' +
        field('양', 'recAmount', '예: 2마리 / 5g') +
        '<div class="field"><label>반응</label>' + chips('reaction', REACTIONS, true) + '</div>';
    } else if (t === 'weight') {
      h = field('체중 (g)', 'recWeight', '예: 42.5', 'text');
    } else if (t === 'shed') {
      h = '<div class="field"><label>탈피 상태</label>' + chips('state', SHEDS, true) + '</div>' +
        '<div class="field"><label>범위 <span class="opt">선택</span></label>' + chips('body', SHED_BODY, true) + '</div>';
    } else if (t === 'mating') {
      h = field('상대 개체', 'recPartner', '예: ALW24-0003 / 백숙이') +
        '<div class="field"><label>방식 <span class="opt">선택</span></label>' + chips('method', METHODS, true) + '</div>';
    } else if (t === 'laying') {
      h = '<div class="two">' + field('알 개수', 'recEggs', '2') + field('차수', 'recClutch', '예: 1차') + '</div>' +
        '<div class="field"><label>알 상태</label>' + chips('egg', EGG_STATE, true) + '</div>' +
        '<div class="field"><label for="recTemp">인큐베이팅 온도 (℃) <span class="opt">해칭 예정 계산</span></label>' +
          '<div class="chips" id="recTempChips">' + HATCH_TEMPS.map(function (v) {
            return '<button type="button" class="chip chip--soft" data-temp="' + v + '">' + v + '℃</button>';
          }).join('') + '</div>' +
          '<input class="inp" id="recTemp" inputmode="decimal" placeholder="예: 25.5 (비우면 25℃ 기준)" style="margin-top:8px">' +
          '<p class="tiny" id="recTempHint" style="margin-top:6px"></p>' +
        '</div>' +
        field('인큐베이터 <span class="opt">선택</span>', 'recIncubator', '예: A-3');
    } else if (t === 'hatching') {
      h = '<div class="two">' + field('해칭 수', 'recHatched', '1') + field('차수', 'recClutch', '예: 1차') + '</div>' +
        field('모프 <span class="opt">선택</span>', 'recMorph', '예: 슈퍼달마시안');
    } else {
      h = '<div class="field"><label for="recText">메모</label><textarea class="inp" id="recText" maxlength="500" placeholder="예: 손 위에서 처음 먹음"></textarea></div>';
    }
    $('recFields').innerHTML = h;
    var tmp = $('recTemp');
    if (tmp) {
      tmp.addEventListener('input', syncTempHint);
      syncTempHint();
    }
  }

  /* 산란 폼 — 온도 프리셋·해칭 예정 미리보기 */
  function syncTempHint() {
    var inp = $('recTemp'), hint = $('recTempHint');
    if (!inp || !hint) return;
    var plan = hatchPlan(inp.value);
    var typed = normTemp(inp.value) !== null;
    hint.innerHTML = '<b>' + plan.band + '</b> 기준 · 해칭 예정 <b>' + plan.due + '일</b> (창 ' + plan.min + '~' + plan.max + '일, ' + plan.warn + '일 넘으면 확인)' +
      (typed ? '' : ' — 온도를 비우면 25℃ 기본값으로 계산합니다.');
    var chips2 = document.querySelectorAll('#recTempChips [data-temp]');
    Array.prototype.forEach.call(chips2, function (b) {
      b.classList.toggle('on', typed && Number(b.getAttribute('data-temp')) === plan.temp);
    });
  }

  function saveRecord() {
    if (S.demo) { toast('미리보기에서는 저장되지 않습니다'); return; }
    var g = geckoById(S.geckoId);
    if (!g) return;
    var t = S.recType;
    var val = function (id) { var el = $(id); return el ? String(el.value || '').trim() : ''; };
    var payload = {};
    if (t === 'feeding') payload = { food: S.pick.food || '', amount: val('recAmount'), reaction: S.pick.reaction || '' };
    if (t === 'weight') payload = { weight_g: val('recWeight') };
    if (t === 'shed') payload = { state: S.pick.state || '', body: S.pick.body || '' };
    if (t === 'mating') payload = { partner: val('recPartner'), method: S.pick.method || '' };
    if (t === 'laying') {
      var tRaw = normTemp(val('recTemp'));
      var incu = val('recIncubator');
      payload = {
        eggs: val('recEggs') || '2', clutch_no: val('recClutch'), egg_status: S.pick.egg || '',
        incubator: [incu, tRaw !== null ? tRaw + '℃' : ''].filter(Boolean).join(' · '),
        temp: tRaw !== null ? String(tRaw) : ''
      };
    }
    if (t === 'hatching') payload = { hatched: val('recHatched') || '1', clutch_no: val('recClutch'), morph: val('recMorph') };
    if (t === 'note') payload = { text: val('recText') };

    var btn = $('recSave');
    btn.disabled = true;
    msg('recMsg', '저장 중…');
    api('my_save_record', { gecko_id: g.gecko_id, type: t, date: $('recDate').value || todayISO(), payload: payload })
      .then(function (d) {
        S.records.unshift(d.record);
        S.records.sort(function (a, b) {
          if (a.date !== b.date) return a.date < b.date ? 1 : -1;
          return a.created_at < b.created_at ? 1 : -1;
        });
        if (t === 'weight' && payload.weight_g) g.weight_g = String(payload.weight_g);
        msg('recMsg', '저장했습니다.', 'ok');
        renderStats(); renderGeckos(); renderDetail(); renderHusbandry();
        toast('기록을 저장했습니다');
      })
      .catch(function (e) { msg('recMsg', e.message, 'err'); })
      .then(function () { btn.disabled = false; });
  }

  /* ---------------- 번식 계산 ---------------- */
  /* 산란 기록의 인큐베이팅 온도 — payload.temp(향후) 또는 incubator 문자열("A-3 · 25℃") */
  function layingTemp(p) {
    var direct = normTemp(p && p.temp);
    if (direct !== null) return direct;
    var m = String((p && p.incubator) || '').match(/([\d.]+)\s*(?:℃|도)/);
    return m ? normTemp(m[1]) : null;
  }
  function layingIncubator(p) {
    return String((p && p.incubator) || '').replace(/\s*(?:·|\|)?\s*([\d.]+)\s*(?:℃|도)\s*$/, '').trim();
  }

  function breeding(g) {
    var recs = recordsOf(g.gecko_id).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.created_at < b.created_at ? -1 : 1;
    });
    var mating = null, laying = null, hatched = null;
    recs.forEach(function (r) {
      if (r.type === 'mating') { mating = r; laying = null; hatched = null; }
      else if (r.type === 'laying') { if (mating) { laying = r; hatched = null; } }
      else if (r.type === 'hatching') { if (laying) hatched = r; }
    });
    var out = { state: '', gecko: g, mating: mating, laying: laying, hatched: hatched };
    if (laying && !hatched) {
      var plan = hatchPlan(layingTemp(laying.payload));
      var due = addDays(laying.date, plan.due);
      var since = daysBetween(laying.date, todayISO());
      out.state = 'hatch';
      out.plan = plan;
      out.due = due;
      out.window = [addDays(laying.date, plan.min), addDays(laying.date, plan.max)];
      out.since = since;
      out.dday = since <= plan.due ? 'D-' + (plan.due - since) : 'D+' + (since - plan.due);
      out.level = since > plan.max + 14 ? 'alert' : (since > plan.warn ? 'warn' : '');
      out.pct = Math.max(0, Math.min(100, Math.round(since / plan.due * 100)));
      out.label = since > plan.max ? '해칭 예정 지남' : '해칭 예정';
    } else if (mating && !laying) {
      var start = addDays(mating.date, LAY_FROM), end = addDays(mating.date, LAY_TO);
      var passed = daysBetween(mating.date, todayISO());
      out.state = 'laying';
      out.start = start; out.end = end; out.since = passed;
      out.dday = passed < LAY_FROM ? 'D-' + (LAY_FROM - passed) : '창 ' + (passed - LAY_FROM + 1) + '일째';
      out.level = passed > LAY_TO ? 'alert' : '';
      out.pct = Math.max(0, Math.min(100, Math.round((passed - LAY_FROM) / (LAY_TO - LAY_FROM) * 100)));
      out.label = passed > LAY_TO ? '산란창 지남' : (passed >= LAY_FROM ? '산란 예정창' : '산란 대기');
    }
    return out;
  }

  function renderHusbandry() {
    var list = S.geckos.map(breeding).filter(function (b) { return b.state; });
    $('hwHint').textContent = list.length ? list.length + '마리 진행' : '';
    if (!list.length) {
      $('husbandry').innerHTML = '<p class="empty"><b>진행 중인 번식 일정이 없습니다.</b>' +
        '개체를 열어 <b>메이팅</b>을 기록하면 산란 예정창이, <b>산란</b>을 기록하면 해칭 D-day가 자동으로 잡힙니다.</p>';
      return;
    }
    $('husbandry').innerHTML = list.map(function (b) {
      var g = b.gecko;
      var rows = '';
      if (b.state === 'laying') {
        rows = '<div class="hw-row"><span>메이팅</span><b>' + fmtDot(b.mating.date) + (b.mating.payload.partner ? ' · ' + esc(b.mating.payload.partner) : '') + '</b></div>' +
          '<div class="hw-row"><span>산란 예정창</span><b>' + fmtDot(b.start) + ' ~ ' + fmtDot(b.end) + ' (+' + LAY_FROM + '~' + LAY_TO + '일)</b></div>' +
          '<div class="bar"><i style="width:' + b.pct + '%"></i></div>' +
          '<p class="hw-note">' + (b.level === 'alert'
            ? '예정창이 <b>' + (b.since - LAY_TO) + '일</b> 지났습니다. 산란 여부를 확인하고, 기록이 있으면 남겨 주세요.'
            : (b.since >= LAY_FROM ? '지금이 산란 예정창 안입니다. 산란하면 기록해 주세요.' : '아직 예정창 전입니다. ' + (b.start ? fmtDot(b.start) : '') + '부터 확인하세요.')) + '</p>';
      } else {
        rows = '<div class="hw-row"><span>산란</span><b>' + fmtDot(b.laying.date) + (b.laying.payload.eggs ? ' · ' + b.laying.payload.eggs + '개' : '') + (b.laying.payload.clutch_no ? ' · ' + esc(b.laying.payload.clutch_no) : '') + '</b></div>' +
          '<div class="hw-row"><span>인큐 온도</span><b>' + (b.plan ? b.plan.temp + '℃ (' + b.plan.band + ' 기준 ' + b.plan.due + '일)' : '25℃ 기본') + '</b></div>' +
          (layingIncubator(b.laying.payload) ? '<div class="hw-row"><span>인큐베이터</span><b>' + esc(layingIncubator(b.laying.payload)) + '</b></div>' : '') +
          '<div class="hw-row"><span>해칭 예정</span><b>' + fmtDot(b.due) + ' (' + (b.since != null ? b.since + '일 경과' : '') + ')</b></div>' +
          '<div class="bar"><i style="width:' + b.pct + '%"></i></div>' +
          '<p class="hw-note">' + (b.level === 'alert'
            ? '<b>' + b.since + '일</b>이 지났습니다. 계류·폐란 여부를 확인해 주세요.'
            : (b.level === 'warn' ? '예정일이 지났습니다. 인큐베이터 온도·습도를 확인해 주세요.'
              : '예정창 ' + fmtDot(b.window[0]) + '~' + fmtDot(b.window[1]) + ' · ' + (b.plan ? b.plan.temp + '℃' : '25℃') + ' 기준 ' + (b.plan ? b.plan.due : 60) + '일')) + '</p>';
      }
      return '<div class="hw-card ' + (b.level || '') + '">' +
        '<div class="hw-top"><h3>' + sexText(g.sex) + ' ' + esc(g.name) + '</h3>' +
          '<span class="dd">' + esc(b.dday || '') + '</span></div>' +
        rows +
        '<div class="btn-row" style="margin-top:10px">' +
          '<button type="button" class="btn btn--sm" data-open="' + esc(g.gecko_id) + '">기록 열기</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ---------------- 라벨 ---------------- */
  function labelItems() {
    return S.geckos.map(function (g) {
      var p = parentsOf(g);
      return {
        key: g.gecko_id,
        name: g.name,
        cid: g.linked ? '' : g.gecko_id,
        morph: g.morph, color: '', sex: g.sex,
        borned: fmtDot(g.hatch_date), sire: p.sire, dam: p.dam,
        url: g.linked
          ? SITE + '/g/?id=' + encodeURIComponent(g.linked_geckodonia_id)
          : SITE + '/my/?g=' + encodeURIComponent(g.gecko_id)
      };
    });
  }
  function renderLabels() {
    if (!window.GD_LABEL) return;
    if (!$('lbSizes')) return;
    window.GD_LABEL.init(labelItems(), S.labelFocus || ((S.geckos[0] && S.geckos[0].gecko_id) || ''));
    S.labelFocus = '';
  }

  /* ---------------- 설정 ---------------- */
  function renderSettings() {
    if (!S.owner) return;
    $('setName').value = S.owner.display_name || '';
    $('setPhone').value = S.owner.phone || '';
    $('setAccount').innerHTML = '로그인 계정 <b>' + esc(S.owner.email || (S.ident && S.ident.email) || '') + '</b>' +
      '<br>개체 ' + S.geckos.length + '마리 · 기록 ' + S.records.length + '건' +
      '<br>이용 상태 <b>승인됨</b>' +
      (S.owner.approved_at ? ' · ' + esc(fmtDot(String(S.owner.approved_at).slice(0, 10))) : '');
  }

  function saveOwner() {
    if (S.demo) { toast('미리보기에서는 저장되지 않습니다'); return; }
    msg('setMsg', '저장 중…');
    api('my_update_owner', { display_name: $('setName').value.trim(), phone: $('setPhone').value.trim() })
      .then(function (d) { S.owner = d.owner; renderHead(); msg('setMsg', '저장했습니다.', 'ok'); toast('저장했습니다'); })
      .catch(function (e) { msg('setMsg', e.message, 'err'); });
  }

  /* ---------------- 탭 ---------------- */
  function switchTab(tab) {
    S.tab = tab;
    ['geckos', 'gecko', 'husbandry', 'ai', 'labels', 'settings'].forEach(function (t) {
      var el = $('tab-' + t);
      if (el) el.hidden = (t !== tab);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
    if (tab === 'labels') renderLabels();
    if (tab === 'ai') { renderAiChips(); aiRender(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openGecko(id) {
    S.geckoId = id;
    renderDetail();
    switchTab('gecko');
  }

  /* ---------------- 모달 ---------------- */
  function openSheet(title, html, after) {
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = html;
    $('sheet').hidden = false;
    document.body.style.overflow = 'hidden';
    if (after) after();
  }
  function closeSheet() {
    $('sheet').hidden = true;
    $('sheetBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  /* ---------------- 등급 바꾸기 ---------------- */
  function tierPickSheet(g) {
    if (!g) return;
    S.tierTarget = g.gecko_id;
    var cur = tierOf(g);
    var rows = TIERS.map(function (t) {
      return '<button type="button" class="tier-opt' + (t.id === cur ? ' on' : '') + '" data-setier="' + t.id + '" style="--tc:' + t.c1 + ';--tc2:' + t.c2 + '">' +
        '<span class="sw-case" aria-hidden="true"></span>' +
        '<span class="tx"><b>' + t.name + '</b><small>' + t.en + '</small></span>' +
        (t.id === cur ? '<span class="ck">현재</span>' : '') +
      '</button>';
    }).join('');
    openSheet('채집통 등급 바꾸기',
      '<p class="tiny">' + esc(g.name || '이 개체') + '의 채집통 등급을 고릅니다. 지금은 <b>' + tierById(cur).name + '</b>' +
        (morphTier(g.morph) === cur ? ' (모프 자동 배정)' : '') + '. 바꾼 등급은 <b>내 채집통</b>에 저장됩니다.</p>' +
      '<div class="tier-opt-list">' + rows + '</div>' +
      '<button type="button" class="btn btn--ghost" id="tierAuto" style="width:100%;margin-top:10px">모프 기준으로 되돌리기</button>' +
      '<p class="msg" id="tierMsg"></p>');
  }
  function setTier(g, id) {
    if (!g) return;
    tierSave(g.gecko_id, id === morphTier(g.morph) ? '' : id);
    closeSheet();
    renderStats(); renderGeckos();
    if (S.geckoId === g.gecko_id) renderDetail();
    toast(tierById(id).name + ' 등급으로 바꿨습니다');
  }

  /* ---------------- 가챠 채집통 오픈 ---------------- */
  var gachaTimers = [];
  function clearGachaTimers() {
    gachaTimers.forEach(function (t) { clearTimeout(t); });
    gachaTimers = [];
  }
  function openGacha(g, isNew) {
    var el = $('gacha');
    if (!el || !g) return;
    var tid = tierOf(g), t = tierById(tid);
    var glow = tid === 'mono' ? '#F8FAFC' : t.c1;
    el.dataset.tier = tid;
    el.style.setProperty('--tc', glow);
    el.style.setProperty('--tc2', t.c2);
    $('gachaTier').textContent = t.en + ' · ' + t.name;
    $('gachaTier').style.color = glow;
    $('gachaTier').style.borderColor = glow;
    $('gachaName').textContent = g.name || '이름 없음';
    $('gachaMorph').textContent = [g.morph, sexText(g.sex)].filter(Boolean).join(' · ') || '모프 미입력';
    $('gachaMsg').textContent = isNew ? '새 개체가 채집통에 들어왔습니다 · ' + t.name + ' 등급' : '채집통을 열었습니다 · ' + t.name + ' 등급';
    $('gachaPhoto').innerHTML = g.photo_url ? '<img src="' + esc(g.photo_url) + '" alt="">' : '<span aria-hidden="true">🦎</span>';
    el.className = 'gacha gacha--' + tid;
    el.hidden = false;
    el.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    el.querySelector('.g-close').textContent = isNew ? '채집통에 넣기' : '닫기';
    void el.offsetWidth;
    el.classList.add('is-run');
    clearGachaTimers();
    gachaTimers.push(setTimeout(function () { el.classList.add('is-open'); }, 820));
    gachaTimers.push(setTimeout(function () { el.classList.add('is-done'); }, 1420));
  }
  function gachaFinish() {
    var el = $('gacha');
    if (el) el.classList.add('is-open', 'is-done');
  }
  function closeGacha() {
    var el = $('gacha');
    if (!el) return;
    clearGachaTimers();
    el.hidden = true;
    el.className = 'gacha';
    el.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
  }

  function shareToggle(g) {
    if (S.demo) { toast('미리보기에서는 바뀌지 않습니다'); return; }
    var next = !g.share_with_crew;
    g.share_with_crew = next;
    renderGeckos(); renderStats();
    if (S.geckoId === g.gecko_id) renderDetail();
    api('my_update_gecko', { gecko_id: g.gecko_id, share_with_crew: next })
      .then(function () { toast(next ? '크루에게 공개했습니다' : '크루 공개를 껐습니다'); })
      .catch(function (e) {
        g.share_with_crew = !next;
        renderGeckos(); renderStats();
        if (S.geckoId === g.gecko_id) renderDetail();
        toast(e.message);
      });
  }

  function optLinkSheet() {
    openSheet('게코도니아 개체 담기',
      '<p class="tiny">분양받은 개체의 QR·라벨에 적힌 <b>개체 코드</b>를 넣어 주세요. 기본 정보(모프·성별·해칭일·부모)가 자동으로 채워집니다.</p>' +
      '<div class="field"><label for="lnkCode">개체 코드</label><input class="inp" id="lnkCode" placeholder="예: ALW24-0002 / DAL26-011" autocapitalize="characters"></div>' +
      '<button type="button" class="btn btn--primary" id="lnkGo" style="width:100%;margin-top:12px">내 채집통에 담기</button>' +
      '<p class="msg" id="lnkMsg"></p>',
      function () {
        $('lnkCode').focus();
        $('lnkGo').onclick = function () {
          var code = $('lnkCode').value.trim();
          if (!code) { msg('lnkMsg', '개체 코드를 입력해 주세요.', 'err'); return; }
          this.disabled = true;
          msg('lnkMsg', '확인 중…');
          api('my_link_gecko', { code: code }).then(function (d) {
            S.geckos.push(d.gecko);
            closeSheet();
            renderAll();
            openGacha(d.gecko, true);
          }).catch(function (e) { msg('lnkMsg', e.message, 'err'); })
            .then(function () { $('lnkGo').disabled = false; });
        };
      });
  }

  function sexChips(cur) {
    return '<div class="chips" id="gSex">' + SEX.map(function (s) {
      return '<button type="button" class="chip' + (String(cur || '') === s.v ? ' on' : '') + '" data-sex="' + s.v + '">' + s.t + '</button>';
    }).join('') + '</div>';
  }

  /* ---------------- 사진: 자동 크롭 + 자동 밝기·대비 보정 ---------------- */
  var PS = { img: null, ratio: '4:5', auto: true, data: '' };

  function photoField() {
    return '<div class="field ph-field">' +
      '<label>사진 <span class="opt">선택 · 자동 크롭·밝기 보정</span></label>' +
      '<input class="inp" type="file" id="gPhoto" accept="image/*" style="padding:8px">' +
      '<div class="ph-tools" id="gPhotoTools" hidden>' +
        '<div class="chips" id="gRatio">' +
          '<button type="button" class="chip chip--soft on" data-ratio="4:5">4:5 채집통</button>' +
          '<button type="button" class="chip chip--soft" data-ratio="1:1">1:1 정사각</button>' +
        '</div>' +
        '<label class="ph-auto"><input type="checkbox" id="gAuto" checked><span>자동 밝기·대비 보정</span></label>' +
        '<div class="ph-pair" id="gPhotoPrev"></div>' +
        '<p class="tiny" id="gPhotoHint"></p>' +
      '</div></div>';
  }

  function wirePhoto() {
    PS = { img: null, ratio: '4:5', auto: true, data: '' };
    var inp = $('gPhoto');
    if (!inp) return;
    inp.onchange = function () {
      var f = this.files && this.files[0];
      if (!f) return;
      PS.img = null; PS.data = '';
      var url = URL.createObjectURL(f);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        PS.img = img;
        PS.ratio = '4:5'; PS.auto = true;
        if ($('gPhotoTools')) $('gPhotoTools').hidden = false;
        if ($('gAuto')) $('gAuto').checked = true;
        var rb = $('gRatio');
        if (rb) Array.prototype.forEach.call(rb.querySelectorAll('[data-ratio]'), function (x) { x.classList.toggle('on', x.getAttribute('data-ratio') === '4:5'); });
        photoRender();
      };
      img.onerror = function () { URL.revokeObjectURL(url); toast('사진을 읽지 못했습니다'); };
      img.src = url;
    };
    var rb = $('gRatio');
    if (rb) rb.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('[data-ratio]') : null;
      if (!b) return;
      PS.ratio = b.getAttribute('data-ratio');
      Array.prototype.forEach.call(rb.querySelectorAll('[data-ratio]'), function (x) { x.classList.toggle('on', x === b); });
      photoRender();
    };
    var autoEl = $('gAuto');
    if (autoEl) autoEl.onchange = function () { PS.auto = !!this.checked; photoRender(); };
  }

  /* 크롭 후 캔버스에 그린다. level=true면 자동 레벨 보정을 적용. */
  function photoBuild(level, maxW) {
    var img = PS.img;
    if (!img) return '';
    var ratio = PS.ratio === '1:1' ? 1 : 0.8;     /* 4:5 = 가로/세로 0.8 */
    var sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    var cw = sw, ch = Math.round(sw / ratio);
    if (ch > sh) { ch = sh; cw = Math.round(sh * ratio); }
    var sx = Math.round((sw - cw) / 2);
    var sy = Math.round((sh - ch) * 0.42);        /* 피사체가 위쪽에 오는 사진이 많아 살짝 위로 크롭 */
    var outW = Math.min(maxW || 1080, cw), outH = Math.round(outW / ratio);
    var c = document.createElement('canvas');
    c.width = outW; c.height = outH;
    var ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, outW, outH);
    if (level) autoLevel(ctx, outW, outH);
    return c.toDataURL('image/jpeg', level ? 0.86 : 0.8);
  }

  /* 자동 레벨 + 감마: 어두운 사진을 밝히고 흐린 사진의 대비를 살린다 */
  function autoLevel(ctx, w, h) {
    var d;
    try { d = ctx.getImageData(0, 0, w, h); } catch (e) { return; }
    var p = d.data, n = w * h, hist = new Array(256), i, v;
    for (i = 0; i < 256; i++) hist[i] = 0;
    for (i = 0; i < p.length; i += 4) {
      v = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0;
      hist[v < 0 ? 0 : (v > 255 ? 255 : v)]++;
    }
    var lo = 0, hi = 255, acc = 0;
    for (v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.02) { lo = v; break; } }
    acc = 0;
    for (v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.02) { hi = v; break; } }
    if (hi <= lo) hi = Math.min(255, lo + 8);
    var sum = 0, cnt = 0;
    for (v = lo; v <= hi; v++) { sum += v * hist[v]; cnt += hist[v]; }
    var mean = cnt ? sum / cnt : 128;
    var gamma = 1;
    if (mean < 55) gamma = 0.60;
    else if (mean < 75) gamma = 0.68;
    else if (mean < 95) gamma = 0.76;
    else if (mean < 115) gamma = 0.84;
    else if (mean < 140) gamma = 0.92;
    else if (mean > 210) gamma = 1.10;
    var span = Math.max(24, hi - lo), lut = new Array(256);
    for (v = 0; v < 256; v++) {
      var x = (v - lo) / span;
      x = x < 0 ? 0 : (x > 1 ? 1 : x);
      var y = Math.pow(x, gamma);
      y = 0.5 + (y - 0.5) * 1.08;                 /* 살짝 콘트라스트 */
      y = y < 0 ? 0 : (y > 1 ? 1 : y);
      lut[v] = Math.round(y * 255);
    }
    for (i = 0; i < p.length; i += 4) {
      p[i] = lut[p[i]]; p[i + 1] = lut[p[i + 1]]; p[i + 2] = lut[p[i + 2]];
    }
    ctx.putImageData(d, 0, 0);
    PS.lastMean = Math.round(mean);
  }

  function photoRender() {
    var prev = $('gPhotoPrev'), hint = $('gPhotoHint');
    if (!prev) return;
    if (!PS.img) { prev.innerHTML = ''; return; }
    var raw = photoBuild(false, 440);
    PS.data = photoBuild(PS.auto, 1080);
    var fix = photoBuild(PS.auto, 440);
    prev.innerHTML =
      '<figure><span><b>원본</b> · ' + (PS.ratio === '1:1' ? '1:1' : '4:5') + ' 크롭</span><img src="' + raw + '" alt=""></figure>' +
      '<figure><span><b>' + (PS.auto ? '자동 보정' : '보정 끔') + '</b></span><img src="' + fix + '" alt=""></figure>';
    if (hint) {
      hint.innerHTML = PS.auto
        ? '가운데를 기준으로 ' + (PS.ratio === '1:1' ? '정사각' : '4:5') + '으로 잘라내고, 어두운 사진은 밝기·대비를 자동으로 올렸습니다.' + (PS.lastMean != null ? ' (원본 밝기 ' + PS.lastMean + ')' : '')
        : '자동 보정을 끄면 원본 색 그대로 저장됩니다.';
    }
  }

  function ownGeckoSkin(g) {
    var isEdit = !!g;
    return (isEdit ? '' : '<div class="field"><label>개체 이름</label><input class="inp" id="gName" maxlength="40" placeholder="예: 백숙이"></div>') +
      '<div class="field"><label>모프 <span class="opt">선택</span></label><input class="inp" id="gMorph" maxlength="80" placeholder="예: 슈퍼달마시안"></div>' +
      '<div class="field"><label>성별</label>' + sexChips() + '</div>' +
      '<div class="two"><div class="field"><label>체중 (g) <span class="opt">선택</span></label><input class="inp" id="gWeight" inputmode="decimal" placeholder="예: 38.4"></div>' +
      '<div class="field"><label>해칭일 <span class="opt">선택</span></label><input class="inp" type="date" id="gHatch"></div></div>' +
      photoField() +
      '<div class="field"><label>메모 <span class="opt">선택</span></label><textarea class="inp" id="gNotes" maxlength="500" placeholder="예: 부 Zeus · 모 Cuma"></textarea></div>';
  }

  function ownGeckoSheet() {
    openSheet('새 개체 등록',
      '<p class="tiny">게코도니아에서 분양받지 않은 <b>내 개체</b>를 등록합니다. 기본은 <b>비공개</b>이고, 필요할 때 크루 공개를 켜면 됩니다.</p>' +
      ownGeckoSkin(null) +
      '<button type="button" class="btn btn--primary" id="gSave" style="width:100%;margin-top:12px">등록하기</button>' +
      '<p class="msg" id="gMsg"></p>',
      function () {
        wirePhoto();
        document.querySelectorAll('#gSex [data-sex]').forEach(function (b) {
          b.onclick = function () {
            document.querySelectorAll('#gSex [data-sex]').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
          };
        });
        $('gSave').onclick = function () {
          var name = $('gName').value.trim();
          if (!name) { msg('gMsg', '개체 이름을 입력해 주세요.', 'err'); return; }
          var sexEl = document.querySelector('#gSex .chip.on');
          this.disabled = true;
          msg('gMsg', '등록 중…');
          api('my_save_gecko', {
            name: name, morph: $('gMorph').value.trim(),
            sex: sexEl ? sexEl.getAttribute('data-sex') : '',
            weight_g: $('gWeight').value.trim(), hatch_date: $('gHatch').value,
            notes: $('gNotes').value.trim(), photoData: PS.data || ''
          }).then(function (d) {
            S.geckos.push(d.gecko);
            closeSheet(); renderAll();
            openGacha(d.gecko, true);
          }).catch(function (e) { msg('gMsg', e.message, 'err'); })
            .then(function () { $('gSave').disabled = false; });
        };
      });
  }

  function editGeckoSheet(g) {
    openSheet('개체 정보 수정',
      '<div class="field"><label>개체 이름</label><input class="inp" id="gName" maxlength="40" value="' + esc(g.name) + '"></div>' +
      ownGeckoSkin(g) +
      '<button type="button" class="btn btn--primary" id="gSave" style="width:100%;margin-top:12px">저장</button>' +
      '<p class="msg" id="gMsg"></p>',
      function () {
        $('gMorph').value = g.morph || '';
        $('gWeight').value = g.weight_g || '';
        $('gHatch').value = g.hatch_date || '';
        $('gNotes').value = g.notes || '';
        wirePhoto();
        document.querySelectorAll('#gSex [data-sex]').forEach(function (b) {
          if (b.getAttribute('data-sex') === String(g.sex || '')) b.classList.add('on');
          b.onclick = function () {
            document.querySelectorAll('#gSex [data-sex]').forEach(function (x) { x.classList.remove('on'); });
            b.classList.add('on');
          };
        });
        $('gSave').onclick = function () {
          var sexEl = document.querySelector('#gSex .chip.on');
          this.disabled = true;
          msg('gMsg', '저장 중…');
          api('my_update_gecko', {
            gecko_id: g.gecko_id, name: $('gName').value.trim(),
            morph: $('gMorph').value.trim(), sex: sexEl ? sexEl.getAttribute('data-sex') : '',
            weight_g: $('gWeight').value.trim(), hatch_date: $('gHatch').value,
            notes: $('gNotes').value.trim(), photoData: PS.data || ''
          }).then(function (d) {
            for (var i = 0; i < S.geckos.length; i++) if (S.geckos[i].gecko_id === d.gecko.gecko_id) S.geckos[i] = d.gecko;
            closeSheet(); renderAll(); toast('저장했습니다');
          }).catch(function (e) { msg('gMsg', e.message, 'err'); })
            .then(function () { $('gSave').disabled = false; });
        };
      });
  }

  /* ---------------- 미리보기 ---------------- */
  function demoData() {
    var g1 = { gecko_id: 'demo-linked', linked_geckodonia_id: 'ALW24-0002', linked: true, share_with_crew: true,
      name: 'ALW24-0002', morph: '릴리화이트 달마시안', sex: 'female', weight_g: '52.1', hatch_date: '2024-05-01',
      photo_url: '../assets/gecko-athur.jpg', notes: '부 Zeus · 모 Cuma', created_at: '', updated_at: '' };
    var g2 = { gecko_id: 'demo-own-1', linked_geckodonia_id: '', linked: false, share_with_crew: false,
      name: '백숙이', morph: '슈퍼달마시안', sex: 'female', weight_g: '41.2', hatch_date: '2026-09-08',
      photo_url: '', notes: '집에서 태어남', created_at: '', updated_at: '' };
    var g3 = { gecko_id: 'demo-own-2', linked_geckodonia_id: '', linked: false, share_with_crew: true,
      name: '삼백이', morph: '익스트림 할리퀸', sex: 'male', weight_g: '47.8', hatch_date: '2025-06-20',
      photo_url: '', notes: '', created_at: '', updated_at: '' };
    var g4 = { gecko_id: 'demo-own-3', linked_geckodonia_id: '', linked: false, share_with_crew: false,
      name: '구름이', morph: '고스트', sex: 'female', weight_g: '38.6', hatch_date: '2026-03-11',
      photo_url: '', notes: '', created_at: '', updated_at: '' };
    var g5 = { gecko_id: 'demo-own-4', linked_geckodonia_id: '', linked: false, share_with_crew: false,
      name: '모카', morph: '카푸치노', sex: 'male', weight_g: '44.0', hatch_date: '2025-11-02',
      photo_url: '', notes: '', created_at: '', updated_at: '' };
    var g6 = { gecko_id: 'demo-own-5', linked_geckodonia_id: '', linked: false, share_with_crew: false,
      name: '흙돌이', morph: '노멀', sex: 'male', weight_g: '39.5', hatch_date: '2024-10-15',
      photo_url: '', notes: '', created_at: '', updated_at: '' };
    var d = function (n) { return addDays(todayISO(), n); };
    var recs = [
      { record_id: 'r1', gecko_id: 'demo-own-1', type: 'laying', date: d(-64), payload: { eggs: '2', clutch_no: '1차', egg_status: '정상', incubator: 'A-3 · 24℃', temp: '24' }, created_at: '' },
      { record_id: 'r2', gecko_id: 'demo-own-1', type: 'mating', date: d(-95), payload: { partner: '삼백이', method: '자연' }, created_at: '' },
      { record_id: 'r3', gecko_id: 'demo-own-1', type: 'weight', date: d(-3), payload: { weight_g: 41.2 }, created_at: '' },
      { record_id: 'r4', gecko_id: 'demo-own-1', type: 'feeding', date: d(-2), payload: { food: '슈퍼푸드', amount: '2마리', reaction: '잘 먹음' }, created_at: '' },
      { record_id: 'r5', gecko_id: 'demo-own-1', type: 'shed', date: d(-9), payload: { state: '완전', body: '전신' }, created_at: '' },
      { record_id: 'r6', gecko_id: 'demo-linked', type: 'mating', date: d(-30), payload: { partner: '삼백이', method: '자연' }, created_at: '' },
      { record_id: 'r7', gecko_id: 'demo-linked', type: 'note', date: d(-1), payload: { text: '산란 자리 파고 있음' }, created_at: '' }
    ];
    recs.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    return { owner: { display_name: '미리보기 모드', email: 'preview@geckodonia', phone: '' }, geckos: [g1, g2, g3, g4, g5, g6], records: recs };
  }

  function startDemo() {
    var d = demoData();
    S.demo = true;
    S.status = 'approved';
    S.owner = d.owner; S.geckos = d.geckos; S.records = d.records;
    showApp();
    renderAll();
    toast('미리보기입니다 · 실제 저장은 되지 않습니다');
  }

  /* ---------------- 이벤트 ---------------- */
  function bind() {
    $('demoBtn').onclick = startDemo;
    $('addLinkBtn').onclick = optLinkSheet;
    $('addOwnBtn').onclick = ownGeckoSheet;
    $('backBtn').onclick = function () { S.geckoId = ''; switchTab('geckos'); };
    $('recSave').onclick = saveRecord;
    $('setSave').onclick = saveOwner;
    $('sheetClose').onclick = closeSheet;
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) closeSheet(); });
    $('logoutBtn').onclick = doLogout;
    $('logoutBtn2').onclick = doLogout;
    if ($('pendSave')) $('pendSave').onclick = savePending;
    if ($('pendRefresh')) $('pendRefresh').onclick = refreshApproval;
    if ($('pendLogout')) $('pendLogout').onclick = doLogout;
    if ($('blockedLogout')) $('blockedLogout').onclick = doLogout;
    if ($('aiForm')) {
      $('aiForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var v = $('aiInput').value;
        $('aiInput').value = '';
        $('aiInput').style.height = 'auto';
        aiSend(v);
      });
      $('aiInput').addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if ($('aiForm').requestSubmit) $('aiForm').requestSubmit(); else aiSend(this.value);
        }
      });
      $('aiInput').addEventListener('input', function () {
        this.style.height = 'auto';
        this.style.height = Math.min(this.scrollHeight, 128) + 'px';
      });
      $('aiChips').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-ai]') : null;
        if (b) aiSend(b.getAttribute('data-ai'));
      });
    }
    if ($('gachaSkip')) $('gachaSkip').onclick = gachaFinish;
    if ($('gachaClose')) $('gachaClose').onclick = closeGacha;
    if ($('gacha')) $('gacha').addEventListener('click', function (e) {
      if (e.target === this && this.classList.contains('is-done')) closeGacha();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!$('gacha').hidden) { if ($('gacha').classList.contains('is-done')) closeGacha(); else gachaFinish(); }
    });

    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.onclick = function () {
        var t = b.getAttribute('data-tab');
        if (t === 'geckos') S.geckoId = '';
        switchTab(t);
      };
    });

    document.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-share]') : null;
      if (el) {
        e.stopPropagation();
        var g = geckoById(el.getAttribute('data-share'));
        if (g) shareToggle(g);
        return;
      }

      var tf = e.target.closest ? e.target.closest('[data-tierfilter]') : null;
      if (tf) {
        S.tierFilter = tf.getAttribute('data-tierfilter');
        renderGeckos();
        return;
      }

      var co = e.target.closest ? e.target.closest('[data-caseopen]') : null;
      if (co) {
        e.stopPropagation();
        var gco = geckoById(co.getAttribute('data-caseopen'));
        if (gco) openGacha(gco, false);
        return;
      }

      var tp = e.target.closest ? e.target.closest('[data-tierpick]') : null;
      if (tp) {
        e.stopPropagation();
        var gtp = geckoById(tp.getAttribute('data-tierpick'));
        if (gtp) tierPickSheet(gtp);
        return;
      }

      var st = e.target.closest ? e.target.closest('[data-setier]') : null;
      if (st) {
        var gst = geckoById(S.tierTarget);
        if (gst) setTier(gst, st.getAttribute('data-setier'));
        return;
      }

      var tp2 = e.target.closest ? e.target.closest('[data-temp]') : null;
      if (tp2) {
        var inp2 = $('recTemp');
        if (inp2) { inp2.value = tp2.getAttribute('data-temp'); syncTempHint(); }
        return;
      }

      if (e.target.id === 'tierAuto') {
        var gauto = geckoById(S.tierTarget);
        if (gauto) setTier(gauto, morphTier(gauto.morph));
        return;
      }

      var card = e.target.closest ? e.target.closest('.case, .gcard') : null;
      if (card) { openGecko(card.getAttribute('data-id')); return; }

      var open = e.target.closest ? e.target.closest('[data-open]') : null;
      if (open) { openGecko(open.getAttribute('data-open')); return; }

      var rt = e.target.closest ? e.target.closest('[data-rectype]') : null;
      if (rt) { S.recType = rt.getAttribute('data-rectype'); renderRecForm(); return; }

      var pk = e.target.closest ? e.target.closest('[data-choice]') : null;
      if (pk) {
        var key = pk.getAttribute('data-choice'), val = pk.getAttribute('data-val');
        var grp = pk.parentNode;
        Array.prototype.forEach.call(grp.querySelectorAll('[data-choice]'), function (x) { x.classList.remove('on'); });
        if (S.pick[key] === val) { S.pick[key] = ''; }
        else { S.pick[key] = val; pk.classList.add('on'); }
        return;
      }

      var act = e.target.closest ? e.target.closest('[data-act]') : null;
      if (act) {
        var g2 = geckoById(S.geckoId);
        if (!g2) return;
        var a = act.getAttribute('data-act');
        if (a === 'label') { S.labelFocus = g2.gecko_id; switchTab('labels'); }
        if (a === 'edit') editGeckoSheet(g2);
        return;
      }
    });
  }

  function doLogout() {
    clearAuth();
    S.token = ''; S.owner = null; S.geckos = []; S.records = []; S.demo = false; S.geckoId = '';
    S.status = ''; S.preview = ''; S.tierFilter = 'all';
    S.ai = { msgs: [], busy: false, ready: false };
    try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) {}
    showGate();
    toast('로그아웃했습니다');
  }

  /* ---------------- AI 사육도우미 ---------------- */
  var AI_SUGGEST = [
    '우리 아이 해칭 D-day 알려줘',
    '오늘 케어에서 챙길 것',
    '탈피·급여 주기는 어떻게 봐?',
    '게코도니아 5대 서비스 알려줘'
  ];

  function aiName() {
    return (S.owner && S.owner.display_name) || (S.ident && S.ident.name) || '보호자';
  }
  function aiGreeting() {
    return aiName() + '님, 안녕하세요. 내 채집통 사육 도우미예요.\n등록한 개체와 사육 기록을 보고 답해 드려요. 궁금한 걸 편하게 물어보세요.';
  }
  function aiMeta(d) {
    var ms = Number(d && d.ms) || 0;
    return (d && d.model ? d.model : '') + (ms ? ' · ' + (ms / 1000).toFixed(1) + '초' : '');
  }

  function renderAiChips() {
    var box = $('aiChips');
    if (!box || box.innerHTML) return;
    box.innerHTML = AI_SUGGEST.map(function (s) {
      return '<button type="button" data-ai="' + esc(s) + '">' + esc(s) + '</button>';
    }).join('');
  }

  function aiRender() {
    var log = $('aiLog');
    if (!log) return;
    var html = '';
    if (!S.ai.msgs.length) {
      html += '<div class="ai-msg a"><span class="who">GECKODONIA AI</span>' + esc(aiGreeting()) + '</div>';
    }
    S.ai.msgs.forEach(function (m) {
      if (m.role === 'user') html += '<div class="ai-msg q">' + esc(m.text) + '</div>';
      else if (m.kind === 'err') html += '<div class="ai-msg err">' + esc(m.text) + '</div>';
      else html += '<div class="ai-msg a"><span class="who">AI</span>' + esc(m.text) +
        (m.meta ? '<span class="meta">' + esc(m.meta) + '</span>' : '') + '</div>';
    });
    if (S.ai.busy) html += '<div class="ai-msg think">답변을 준비하는 중…</div>';
    log.innerHTML = html;
    var hint = $('aiHint');
    if (hint) hint.textContent = (S.demo || S.preview) ? '미리보기 응답' : '내 기록만 봐요';
  }

  /* 미리보기(?demo=1)에서도 화면을 확인할 수 있게, 같은 규칙으로 앱 안에서 답을 만든다 */
  function demoAnswer(q) {
    var t = String(q || '').toLowerCase();
    var lines = [];
    var br = S.geckos.map(breeding).filter(function (b) { return b.state; });

    if (/해칭|d-?day|인큐|알|산란/.test(t)) {
      if (!br.length) return '지금은 번식 일정이 잡힌 개체가 없어요. 메이팅·산란을 기록하면 산란 예정창과 해칭 D-day를 자동으로 계산해 드려요.';
      br.forEach(function (b) {
        if (b.state === 'hatch') {
          lines.push('· ' + b.gecko.name + ' — ' + fmtDot(b.due) + ' 해칭 예정 (' + b.dday + '), 인큐 ' + (b.plan ? b.plan.temp + '℃' : '25℃') +
            ' 기준 ' + (b.plan ? b.plan.due : 60) + '일, 예정창 ' + fmtDot(b.window[0]) + '~' + fmtDot(b.window[1]));
        } else {
          lines.push('· ' + b.gecko.name + ' — 산란 예정창 ' + fmtDot(b.start) + '~' + fmtDot(b.end) + ' (' + b.dday + ')');
        }
      });
      return '지금 잡혀 있는 일정이에요.\n' + lines.join('\n') +
        '\n\n예정일이 70일을 넘으면 알 상태를 한 번 확인해 주세요. 변화가 보이면 센터에 알려 주시면 같이 봐 드려요.';
    }

    if (/급여|먹이|사료|곤충/.test(t)) {
      var fed = [];
      S.geckos.forEach(function (g) {
        var f = recordsOf(g.gecko_id).filter(function (r) { return r.type === 'feeding'; })[0];
        if (f) fed.push('· ' + g.name + ' — 최근 ' + fmtDot(f.date) + ' ' + [f.payload.food, f.payload.amount, f.payload.reaction].filter(Boolean).join(' '));
      });
      return (fed.length ? '최근 급여 기록이에요.\n' + fed.join('\n') + '\n\n' : '아직 급여 기록이 없어요.\n\n') +
        '성체는 주 2~3회, 유체·준성체는 격일~매일 급여하고, CGD 사료를 기본으로 곤충은 주 1회 정도가 좋아요.';
    }

    if (/탈피/.test(t)) {
      var sh = [];
      S.geckos.forEach(function (g) {
        var s = recordsOf(g.gecko_id).filter(function (r) { return r.type === 'shed'; })[0];
        if (s) sh.push('· ' + g.name + ' — 최근 ' + fmtDot(s.date) + ' ' + [s.payload.state, s.payload.body].filter(Boolean).join(' '));
      });
      return (sh.length ? '최근 탈피 기록이에요.\n' + sh.join('\n') + '\n\n' : '아직 탈피 기록이 없어요.\n\n') +
        '보통 3~4주에 한 번 탈피해요. 탈피 전후에는 습도를 50% 안팎으로 올려 주고, 발가락·꼬리 끝이 남으면 미온수에 10~15분 담갔다가 면봉으로 살살 도와주세요.';
    }

    if (/체중|무게|그램|g\b/.test(t)) {
      var ws = [];
      S.geckos.forEach(function (g) {
        var w = recordsOf(g.gecko_id).filter(function (r) { return r.type === 'weight'; })[0];
        ws.push('· ' + g.name + ' — ' + ((w && w.payload.weight_g) || g.weight_g || '기록 없음') + (w || g.weight_g ? 'g' : '') + (w ? ' (' + fmtDot(w.date) + ')' : ''));
      });
      return '지금 체중이에요.\n' + ws.join('\n') + '\n\n성체는 35~55g이 일반적이에요. 한 달에 10% 넘게 줄면 한 번 더 재보고 센터에 상담해 주세요.';
    }

    if (/서비스|호텔|케어|아카데미|클래스|비바리움|분양|상담/.test(t)) {
      return '게코도니아 5대 서비스예요.\n' +
        '· 케어·호텔링 — 여행·일정 중 사육 위탁\n' +
        '· 렙타일 아카데미·클래스 — 처음 시작하는 분을 위한 교육\n' +
        '· 비바리움 — 제작과 관리\n' +
        '· 개체 건강 상담 — 식욕·탈피·체중 변화 상담\n' +
        '· 크레스티드 게코 분양 문의\n\n' +
        '6F · 10:00–21:00 · 010-8103-6240 로 연락 주세요.';
    }

    var names = S.geckos.map(function (g) { return g.name; });
    return (names.length ? '지금 ' + names.length + '마리를 담고 있어요 (' + names.slice(0, 6).join(', ') + (names.length > 6 ? ' 외' : '') + ').\n\n' : '') +
      '이렇게 물어보실 수 있어요.\n· 우리 아이 해칭 D-day 알려줘\n· 최근 급여·탈피 기록 요약해줘\n· 체중 변화 어때\n· 게코도니아 5대 서비스 알려줘';
  }

  function aiSend(text) {
    var q = String(text || '').trim();
    if (!q || S.ai.busy) return;
    if (!S.demo && !S.preview && !S.token) { toast('로그인 후 이용할 수 있어요'); return; }
    S.ai.msgs.push({ role: 'user', text: q });
    S.ai.busy = true;
    aiRender();
    var done = function (m) {
      S.ai.msgs.push(m);
      S.ai.busy = false;
      aiRender();
      var btn = $('aiSend'); if (btn) btn.disabled = false;
    };
    if (S.demo || S.preview) {
      setTimeout(function () { done({ role: 'assistant', text: demoAnswer(q), meta: '미리보기 응답' }); }, 320);
      return;
    }
    var hist = S.ai.msgs.slice(-9, -1).map(function (m) {
      return { role: m.role === 'user' ? 'user' : 'assistant', text: m.text };
    });
    api('my_ai_ask', { q: q, history: hist }).then(function (d) {
      done({ role: 'assistant', text: String(d.answer || '').trim() || '답을 받지 못했어요.', meta: aiMeta(d) });
    }).catch(function (e) {
      done({ role: 'assistant', kind: 'err', text: e.message });
    });
  }

  /* ---------------- 시작 ---------------- */
  function boot() {
    bind();
    if (!API) showCfgBanner(true);
    var auth = loadAuth();
    if (CLIENT) initGoogle();
    else { showCfgBanner(true); initGoogle(); }

    var q = new URLSearchParams(location.search);
    var pv = String(q.get('preview') || '');

    if (auth) {
      S.token = auth.token;
      S.ident = decodeJwt(auth.token);
      loadAll().catch(function (e) {
        clearAuth(); S.token = ''; showGate();
        msg('gateNote', e.message, 'err');
      });
    } else if (pv === 'pending' || pv === 'blocked') {
      showGatePreview(pv);
    } else {
      showGate();
    }

    if (q.get('demo') === '1' && !auth) startDemo();
    var gid = q.get('g');
    if (gid) {
      var tryOpen = setInterval(function () {
        if (geckoById(gid)) { clearInterval(tryOpen); openGecko(gid); }
      }, 300);
      setTimeout(function () { clearInterval(tryOpen); }, 8000);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
