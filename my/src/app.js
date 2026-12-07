/* ==========================================================================
   GECKODONIA 내 개체함 (/my/) — 손님용 사육·번식 포털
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
  var HATCH_DUE = 60, HATCH_MIN = 55, HATCH_MAX = 75, HATCH_WARN = 70;

  var S = {
    token: '', ident: null, owner: null, geckos: [], records: [],
    demo: false, preview: '', status: '', tab: 'geckos', geckoId: '', recType: 'feeding',
    pick: {}, busy: false, labelFocus: ''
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
    $('statRow').innerHTML =
      '<div class="stat"><div class="k">Geckos</div><div class="v">' + S.geckos.length + '<small>마리</small></div></div>' +
      '<div class="stat"><div class="k">Breeding</div><div class="v">' + active + '<small>진행</small></div></div>' +
      '<div class="stat"><div class="k">Shared</div><div class="v">' + shared + '<small>공유</small></div></div>';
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
    $('geckoEmpty').hidden = S.geckos.length > 0;
    box.innerHTML = S.geckos.map(function (g) {
      var lr = lastRecord(g);
      var bits = [];
      if (g.morph) bits.push(esc(g.morph));
      bits.push(sexText(g.sex));
      if (g.weight_g) bits.push('<b>' + esc(g.weight_g) + 'g</b>');
      if (g.hatch_date) bits.push(fmtDot(g.hatch_date) + ' 해칭');
      return '<article class="gcard" data-id="' + esc(g.gecko_id) + '">' +
        '<div class="ph">' + (g.photo_url ? '<img src="' + esc(g.photo_url) + '" alt="" loading="lazy">' : '🦎') + '</div>' +
        '<div class="bd">' +
          '<h3>' + esc(g.name || '이름 없음') +
            (g.linked ? '<span class="badge badge--link">게코도니아 연동</span>' : '<span class="badge badge--private">개인</span>') +
            (g.share_with_crew ? '<span class="badge badge--shared">크루 공유중</span>' : '') +
          '</h3>' +
          '<div class="meta">' + (bits.join(' · ') || '정보를 채워 주세요') + '</div>' +
          '<div class="foot">' +
            '<button type="button" class="sw' + (g.share_with_crew ? ' on' : '') + '" data-share="' + esc(g.gecko_id) + '" aria-pressed="' + (!!g.share_with_crew) + '">' +
              '<span class="tr"></span>크루 공유</button>' +
            '<span class="recent">' + (lr ? fmtShort(lr.date) + ' ' + typeName(lr.type) : '기록 없음') + '</span>' +
            '<span class="go">기록 →</span>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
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
    $('detail').innerHTML =
      '<div class="d-hero">' +
        '<div class="ph">' + (g.photo_url ? '<img src="' + esc(g.photo_url) + '" alt="">' : '🦎') + '</div>' +
        '<div style="min-width:0">' +
          '<div class="code">' + esc(g.name || '이름 없음') + '</div>' +
          '<div class="sub">' + esc([g.morph, sexText(g.sex), g.hatch_date ? fmtDot(g.hatch_date) + ' 해칭' : ''].filter(Boolean).join(' · ') || '—') + '</div>' +
          '<div class="bs">' +
            (g.linked ? '<span class="badge badge--link">게코도니아 ' + esc(g.linked_geckodonia_id) + '</span>' : '<span class="badge badge--private">개인 개체</span>') +
            (g.share_with_crew ? '<span class="badge badge--shared">크루 공유중</span>' : '<span class="badge badge--private">비공개</span>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="sec">' +
        '<div class="sec-h"><h2><span class="idx">INFO</span> 기본정보</h2><span class="hint">' + (recs.length ? '기록 ' + recs.length + '건' : '기록 없음') + '</span></div>' +
        '<dl class="kv">' +
          '<dt>모프</dt><dd>' + esc(g.morph || '—') + '</dd>' +
          '<dt>성별</dt><dd>' + sexText(g.sex) + '</dd>' +
          '<dt>체중</dt><dd>' + (g.weight_g ? esc(g.weight_g) + ' g' : '—') + '</dd>' +
          '<dt>해칭일</dt><dd>' + (g.hatch_date ? fmtDot(g.hatch_date) + ' (' + Math.max(0, daysBetween(g.hatch_date, todayISO()) || 0) + '일령)' : '—') + '</dd>' +
          (p.sire || p.dam ? '<dt>부모</dt><dd>부 ' + esc(p.sire || '—') + ' · 모 ' + esc(p.dam || '—') + '</dd>' : '') +
          (g.notes && !p.sire ? '<dt>메모</dt><dd>' + esc(g.notes) + '</dd>' : '') +
        '</dl>' +
        '<div class="btn-row" style="margin-top:12px">' +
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
        field('인큐베이터 <span class="opt">선택</span>', 'recIncubator', '예: A-3');
    } else if (t === 'hatching') {
      h = '<div class="two">' + field('해칭 수', 'recHatched', '1') + field('차수', 'recClutch', '예: 1차') + '</div>' +
        field('모프 <span class="opt">선택</span>', 'recMorph', '예: 슈퍼달마시안');
    } else {
      h = '<div class="field"><label for="recText">메모</label><textarea class="inp" id="recText" maxlength="500" placeholder="예: 손 위에서 처음 먹음"></textarea></div>';
    }
    $('recFields').innerHTML = h;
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
    if (t === 'laying') payload = { eggs: val('recEggs') || '2', clutch_no: val('recClutch'), egg_status: S.pick.egg || '', incubator: val('recIncubator') };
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
      var due = addDays(laying.date, HATCH_DUE);
      var since = daysBetween(laying.date, todayISO());
      out.state = 'hatch';
      out.due = due;
      out.window = [addDays(laying.date, HATCH_MIN), addDays(laying.date, HATCH_MAX)];
      out.since = since;
      out.dday = since <= HATCH_DUE ? 'D-' + (HATCH_DUE - since) : 'D+' + (since - HATCH_DUE);
      out.level = since > 90 ? 'alert' : (since > HATCH_WARN ? 'warn' : '');
      out.pct = Math.max(0, Math.min(100, Math.round(since / HATCH_DUE * 100)));
      out.label = since > HATCH_MAX ? '해칭 예정 지남' : '해칭 예정';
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
          '<div class="hw-row"><span>해칭 예정</span><b>' + fmtDot(b.due) + ' (' + (b.since != null ? b.since + '일 경과' : '') + ')</b></div>' +
          '<div class="bar"><i style="width:' + b.pct + '%"></i></div>' +
          '<p class="hw-note">' + (b.level === 'alert'
            ? '<b>' + b.since + '일</b>이 지났습니다. 계류·폐란 여부를 확인해 주세요.'
            : (b.level === 'warn' ? '예정일이 지났습니다. 인큐베이터 온도·습도를 확인해 주세요.'
              : '예정창 ' + fmtDot(b.window[0]) + '~' + fmtDot(b.window[1]) + ' · 25℃ 기준 60±5일')) + '</p>';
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
    ['geckos', 'gecko', 'husbandry', 'labels', 'settings'].forEach(function (t) {
      var el = $('tab-' + t);
      if (el) el.hidden = (t !== tab);
    });
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === tab);
    });
    if (tab === 'labels') renderLabels();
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
      '<button type="button" class="btn btn--primary" id="lnkGo" style="width:100%;margin-top:12px">내 개체함에 담기</button>' +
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
            toast(d.gecko.name + ' 를 담았습니다');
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

  function photoField() {
    return '<div class="field"><label>사진 <span class="opt">선택</span></label>' +
      '<input class="inp" type="file" id="gPhoto" accept="image/*" style="padding:8px">' +
      '<div id="gPhotoPrev" style="margin-top:8px"></div></div>';
  }

  function readPhoto(input, cb) {
    var f = input.files && input.files[0];
    if (!f) return;
    var img = new Image();
    var url = URL.createObjectURL(f);
    img.onload = function () {
      var max = 1200;
      var w = img.width, h = img.height;
      if (w > max || h > max) { var k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      var data = c.toDataURL('image/jpeg', 0.82);
      URL.revokeObjectURL(url);
      cb(data);
    };
    img.onerror = function () { URL.revokeObjectURL(url); cb(''); };
    img.src = url;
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
        var photo = '';
        $('gPhoto').onchange = function () { readPhoto(this, function (d) { photo = d; $('gPhotoPrev').innerHTML = d ? '<img src="' + d + '" style="max-width:120px;border-radius:10px">' : ''; }); };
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
            notes: $('gNotes').value.trim(), photoData: photo || ''
          }).then(function (d) {
            S.geckos.push(d.gecko);
            closeSheet(); renderAll(); toast('개체를 등록했습니다');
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
        var photo = '';
        $('gPhoto').onchange = function () { readPhoto(this, function (d) { photo = d; $('gPhotoPrev').innerHTML = d ? '<img src="' + d + '" style="max-width:120px;border-radius:10px">' : ''; }); };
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
            notes: $('gNotes').value.trim(), photoData: photo || ''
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
      name: 'ALW24-0002', morph: '릴리 화이트 액산틱', sex: 'female', weight_g: '52.1', hatch_date: '2024-05-01',
      photo_url: '../assets/gecko-athur.jpg', notes: '부 Zeus · 모 Cuma', created_at: '', updated_at: '' };
    var g2 = { gecko_id: 'demo-own-1', linked_geckodonia_id: '', linked: false, share_with_crew: false,
      name: '백숙이', morph: '슈퍼달마시안', sex: 'female', weight_g: '41.2', hatch_date: '2026-09-08',
      photo_url: '', notes: '집에서 태어남', created_at: '', updated_at: '' };
    var g3 = { gecko_id: 'demo-own-2', linked_geckodonia_id: '', linked: false, share_with_crew: true,
      name: '삼백이', morph: '아잔틱', sex: 'male', weight_g: '47.8', hatch_date: '2025-06-20',
      photo_url: '', notes: '', created_at: '', updated_at: '' };
    var d = function (n) { return addDays(todayISO(), n); };
    var recs = [
      { record_id: 'r1', gecko_id: 'demo-own-1', type: 'laying', date: d(-64), payload: { eggs: '2', clutch_no: '1차', egg_status: '정상' }, created_at: '' },
      { record_id: 'r2', gecko_id: 'demo-own-1', type: 'mating', date: d(-95), payload: { partner: '삼백이', method: '자연' }, created_at: '' },
      { record_id: 'r3', gecko_id: 'demo-own-1', type: 'weight', date: d(-3), payload: { weight_g: 41.2 }, created_at: '' },
      { record_id: 'r4', gecko_id: 'demo-own-1', type: 'feeding', date: d(-2), payload: { food: '슈퍼푸드', amount: '2마리', reaction: '잘 먹음' }, created_at: '' },
      { record_id: 'r5', gecko_id: 'demo-own-1', type: 'shed', date: d(-9), payload: { state: '완전', body: '전신' }, created_at: '' },
      { record_id: 'r6', gecko_id: 'demo-linked', type: 'mating', date: d(-30), payload: { partner: '삼백이', method: '자연' }, created_at: '' },
      { record_id: 'r7', gecko_id: 'demo-linked', type: 'note', date: d(-1), payload: { text: '산란 자리 파고 있음' }, created_at: '' }
    ];
    recs.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    return { owner: { display_name: '미리보기 모드', email: 'preview@geckodonia', phone: '' }, geckos: [g1, g2, g3], records: recs };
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
      var card = e.target.closest ? e.target.closest('.gcard') : null;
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
    S.status = ''; S.preview = '';
    try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) {}
    showGate();
    toast('로그아웃했습니다');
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
