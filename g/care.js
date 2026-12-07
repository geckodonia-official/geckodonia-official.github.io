/* =====================================================================
   게코도니아 · 베스티지 고객 사육 수첩 (g/care.js)
   - 급여 · 체중 · 탈피 · 메모를 구글 시트(고객사육수첩)에 바로 저장/조회
   - 누적 이력 · 체중 추이 · 이상 신호 감지 → 건강상담·호텔링 연결
   ===================================================================== */
(function () {
  "use strict";

  var API = 'https://script.google.com/macros/s/AKfycbzb0_fnjz4Fcpl5BJ1Y1wG7Ye_rc3t-gDMgvoDoG4-oMtSLp6z_xmljcHOgcdAto6ZHNQ/exec';
  var LS_WHO = 'gd_care_who';

  var FOODS = ['슈퍼푸드', '귀뚜라미', '밀웜', '두비아', '기타'];
  var REACTIONS = ['잘 먹음', '보통', '무반응', '거식'];
  var SHEDS = ['했음', '진행중', '안 함'];
  var SHED_STATES = ['완전', '부분', '부전'];

  var S = {
    type: 'g', code: '', name: '', records: [],
    loaded: false, busy: false,
    pick: { food: '', reaction: '', shed: '', shedState: '' }
  };

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayISO() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function dateKey(v) { return String(v || '').replace(/[^0-9]/g, '').slice(0, 8); }
  function fmtDate(v) {
    var k = dateKey(v);
    if (k.length !== 8) return v || '';
    return k.slice(0, 4) + '.' + k.slice(4, 6) + '.' + k.slice(6, 8);
  }
  function daysAgo(v) {
    var k = dateKey(v);
    if (k.length !== 8) return null;
    var d = new Date(Number(k.slice(0, 4)), Number(k.slice(4, 6)) - 1, Number(k.slice(6, 8)));
    var t = new Date();
    var today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    return Math.round((today - d) / 86400000);
  }
  function relDay(v) {
    var n = daysAgo(v);
    if (n === null) return '';
    if (n === 0) return '오늘';
    if (n === 1) return '어제';
    if (n < 0) return Math.abs(n) + '일 뒤';
    return n + '일 전';
  }

  function call(params, timeoutMs) {
    var body = {};
    Object.keys(params).forEach(function (k) {
      if (params[k] !== undefined && params[k] !== null) body[k] = params[k];
    });
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = setTimeout(function () { try { ctrl && ctrl.abort(); } catch (e) {} }, timeoutMs || 20000);
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r.text();
    }).then(function (txt) {
      try { return JSON.parse(txt); } catch (e) { throw new Error('서버 응답을 읽을 수 없습니다.'); }
    }).catch(function () {
      var q = Object.keys(body).map(function (k) {
        var v = body[k];
        if (v && typeof v === 'object') v = JSON.stringify(v);
        return encodeURIComponent(k) + '=' + encodeURIComponent(v);
      }).join('&');
      return fetch(API + '?' + q, { method: 'GET', redirect: 'follow' }).then(function (res) {
        return res.text();
      }).then(function (t2) {
        try { return JSON.parse(t2); } catch (e2) { throw new Error('서버에 연결하지 못했습니다.'); }
      });
    }).finally(function () { clearTimeout(timer); });
  }

  function readWho() {
    try { return JSON.parse(localStorage.getItem(LS_WHO) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveWho(name, phone) {
    try { localStorage.setItem(LS_WHO, JSON.stringify({ name: name || '', phone: phone || '' })); } catch (e) {}
  }

  /* ---------------- 칩 ---------------- */
  function chipRow(id, values, key, sub) {
    var box = $(id);
    if (!box) return;
    box.innerHTML = values.map(function (v) {
      return '<button type="button" class="c-chip-btn' + (S.pick[key] === v ? ' on' : '') + '" data-chip="' + esc(key) + '" data-val="' + esc(v) + '">' + esc(v) + '</button>';
    }).join('');
  }
  function renderChips() {
    chipRow('cfFood', FOODS, 'food');
    chipRow('cfReaction', REACTIONS, 'reaction');
    chipRow('cfShed', SHEDS, 'shed');
    chipRow('cfShedState', SHED_STATES, 'shedState');
    var st = $('cfShedState');
    if (st) st.hidden = !(S.pick.shed === '했음' || S.pick.shed === '진행중');
  }

  /* ---------------- 통계·신호 ---------------- */
  function weightSeries() {
    /* records 는 최신순이므로, 같은 날짜는 뒤에 있을수록(오래된 기록) 앞으로 온다 */
    return S.records
      .map(function (r, i) { return { date: r.date, w: Number(r.weight), i: i }; })
      .filter(function (r) { return r.w > 0; })
      .sort(function (a, b) {
        var ka = dateKey(a.date), kb = dateKey(b.date);
        if (ka !== kb) return ka < kb ? -1 : 1;
        return b.i - a.i;
      });
  }

  function signalsOf() {
    var out = [];
    var feeds = S.records.filter(function (r) { return r.reaction; });
    var badStreak = 0;
    for (var i = 0; i < feeds.length; i++) {
      if (/거식|무반응/.test(feeds[i].reaction)) badStreak++;
      else break;
    }
    if (badStreak >= 2) out.push('급여 거식·무반응 ' + badStreak + '회 연속');

    var ws = weightSeries();
    if (ws.length >= 2) {
      var last = ws[ws.length - 1], prev = ws[ws.length - 2];
      if (last.w < prev.w * 0.9) {
        var gap = daysAgo(prev.date);
        if (gap === null || gap <= 14) out.push('체중 급감 ' + prev.w + 'g → ' + last.w + 'g');
      }
    }
    var lastShed = S.records.filter(function (r) { return r.shedState; })[0];
    if (lastShed && /부전|미완|불완/.test(lastShed.shedState)) out.push('탈피 부전 신호');
    return out;
  }

  function consultHref() {
    var sig = signalsOf();
    var q = 'care=1&code=' + encodeURIComponent(S.code);
    if (S.name && S.name !== S.code) q += '&name=' + encodeURIComponent(S.name);
    if (sig.length) q += '&signals=' + encodeURIComponent(sig.join(' / '));
    var ws = weightSeries();
    if (ws.length) q += '&weight=' + encodeURIComponent(ws[ws.length - 1].w + 'g');
    return '../consult/?' + q;
  }

  function renderStats() {
    var box = $('careStats');
    if (!box) return;
    var ws = weightSeries();
    var last = ws[ws.length - 1];
    var change = '';
    if (ws.length >= 2) {
      var d = last.w - ws[ws.length - 2].w;
      change = (d > 0 ? '+' : '') + (Math.round(d * 10) / 10) + 'g';
    }
    var week = S.records.filter(function (r) {
      var n = daysAgo(r.date);
      return (r.food || r.reaction) && n !== null && n >= 0 && n < 7;
    }).length;
    var shed = S.records.filter(function (r) { return r.shed === '했음' || r.shed === '진행중'; })[0];

    var cells = [
      { k: '최근 체중', v: last ? last.w + 'g' : '—', s: last ? relDay(last.date) : '기록 없음' },
      { k: '직전 대비', v: change || '—', s: ws.length >= 2 ? '체중 변화' : '기록 2회부터' },
      { k: '최근 7일 급여', v: week + '회', s: '급여 기록' },
      { k: '마지막 탈피', v: shed ? relDay(shed.date) : '—', s: shed ? fmtDate(shed.date) : '기록 없음' }
    ];
    box.innerHTML = cells.map(function (c) {
      return '<div class="care-stat"><span>' + esc(c.k) + '</span><b>' + esc(c.v) + '</b><i>' + esc(c.s) + '</i></div>';
    }).join('');
  }

  function renderAlert() {
    var box = $('careAlert');
    if (!box) return;
    var sig = signalsOf();
    if (!sig.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<div class="ca-ic">⚠️</div><div class="ca-tx">' +
      '<b>컨디션 신호가 보입니다</b>' +
      '<ul>' + sig.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
      '<p>기록이 쌓일수록 판단이 정확해집니다. 걱정되시면 개체 정보와 함께 바로 상담해 보세요.</p>' +
      '<a class="ca-btn" href="' + esc(consultHref()) + '">게코도니아 건강상담·호텔링 →</a></div>';
  }

  function renderChart() {
    var box = $('careChart');
    if (!box) return;
    var ws = weightSeries();
    if (ws.length < 2) {
      box.innerHTML = '<div class="empty">체중을 2회 이상 기록하면 추이가 그려집니다.</div>';
      return;
    }
    var W = 320, H = 120, padL = 34, padR = 10, padT = 14, padB = 24;
    var min = Math.min.apply(null, ws.map(function (x) { return x.w; }));
    var max = Math.max.apply(null, ws.map(function (x) { return x.w; }));
    if (max - min < 1) { max = min + 1; }
    var span = max - min;
    var x = function (i) { return padL + (i / (ws.length - 1)) * (W - padL - padR); };
    var y = function (v) { return padT + (1 - (v - min) / span) * (H - padT - padB); };
    var pts = ws.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.w).toFixed(1); }).join(' ');
    var area = padL + ',' + (H - padB) + ' ' + pts + ' ' + x(ws.length - 1).toFixed(1) + ',' + (H - padB);
    var dots = ws.slice(-8).map(function (p) {
      var i = ws.indexOf(p);
      return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.w).toFixed(1) + '" r="2.4" fill="#0B0B0B"/>';
    }).join('');
    box.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="care-svg" role="img" aria-label="체중 추이">' +
      '<line x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke="#D9D9D4" stroke-width="1"/>' +
      '<polygon points="' + area + '" fill="rgba(119,240,82,.22)"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="#0B0B0B" stroke-width="1.8" stroke-linejoin="round"/>' +
      dots +
      '<text x="4" y="' + (y(max) + 3).toFixed(1) + '" font-size="9" font-weight="700" fill="#6B6B6B">' + max + 'g</text>' +
      '<text x="4" y="' + (y(min) + 3).toFixed(1) + '" font-size="9" font-weight="700" fill="#6B6B6B">' + min + 'g</text>' +
      '<text x="' + padL + '" y="' + (H - 8) + '" font-size="9" font-weight="700" fill="#6B6B6B">' + esc(fmtDate(ws[0].date)) + '</text>' +
      '<text x="' + (W - padR) + '" y="' + (H - 8) + '" font-size="9" font-weight="700" fill="#6B6B6B" text-anchor="end">' + esc(fmtDate(ws[ws.length - 1].date)) + '</text>' +
      '</svg>' +
      '<p class="care-chart-cap">최근 체중 ' + ws[ws.length - 1].w + 'g · 총 ' + ws.length + '회 기록</p>';
  }

  function renderList() {
    var box = $('careList');
    if (!box) return;
    $('careCount').textContent = S.records.length ? S.records.length + '건' : '';
    if (!S.records.length) {
      box.innerHTML = '<div class="empty"><b>아직 기록이 없습니다</b>오늘 급여·체중·탈피를 한 줄씩 남겨 보세요. 기록은 게코도니아 구글 시트에 저장됩니다.</div>';
      return;
    }
    box.innerHTML = S.records.slice(0, 60).map(function (r) {
      var chips = [];
      if (r.food || r.amount || r.reaction) {
        chips.push('<span class="c-chip">🍽 ' + esc([r.food, r.amount, r.reaction].filter(Boolean).join(' · ')) + '</span>');
      }
      if (r.weight) chips.push('<span class="c-chip">⚖️ ' + esc(r.weight) + 'g</span>');
      if (r.shed || r.shedState) chips.push('<span class="c-chip">🌀 탈피 ' + esc([r.shed, r.shedState].filter(Boolean).join(' · ')) + '</span>');
      return '<div class="care-item">' +
        '<div class="care-item-h"><b>' + esc(fmtDate(r.date)) + '</b><span>' + esc(relDay(r.date)) + '</span></div>' +
        (chips.length ? '<div class="care-chips">' + chips.join('') + '</div>' : '') +
        (r.memo ? '<p class="care-memo">' + esc(r.memo) + '</p>' : '') +
        '</div>';
    }).join('');
  }

  function renderAll() {
    renderStats(); renderAlert(); renderChart(); renderList();
    var c = $('careConsult');
    if (c) c.href = consultHref();
  }

  /* ---------------- 저장 ---------------- */
  function setMsg(text, kind) {
    var el = $('cfMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'crew-msg' + (kind ? ' ' + kind : '');
  }

  async function load() {
    if (!S.code) return;
    setMsg('기록을 불러오는 중…');
    try {
      var res = await call({ action: 'get_care_logs', type: S.type, code: S.code, limit: 200 });
      if (!res || !res.ok) throw new Error((res && res.error) || '기록을 불러오지 못했습니다.');
      S.records = (res.items || []).map(function (r) { r.date = fmtDate(r.date); return r; });
      S.loaded = true;
      setMsg('');
      renderAll();
    } catch (ex) {
      setMsg(ex.message, 'err');
      renderAll();
    }
  }

  async function save(e) {
    if (e) e.preventDefault();
    if (S.busy) return;
    var name = ($('cfName').value || '').trim();
    var phone = ($('cfPhone').value || '').trim();
    saveWho(name, phone);
    var payload = {
      action: 'save_care_log', type: S.type, code: S.code,
      date: $('cfDate').value || todayISO(),
      food: S.pick.food,
      amount: ($('cfAmount').value || '').trim(),
      reaction: S.pick.reaction,
      weight: ($('cfWeight').value || '').trim(),
      shed: S.pick.shed,
      shedState: S.pick.shedState,
      memo: ($('cfMemo').value || '').trim(),
      customer: name, phone: phone
    };
    if (!payload.food && !payload.amount && !payload.reaction && !payload.weight &&
        !payload.shed && !payload.shedState && !payload.memo) {
      setMsg('급여·체중·탈피·메모 중 하나는 적어 주세요.', 'err');
      return;
    }
    var btn = $('cfSave');
    S.busy = true;
    btn.disabled = true;
    btn.textContent = '저장 중…';
    try {
      var res = await call(payload);
      if (!res || !res.ok) throw new Error((res && res.error) || '저장하지 못했습니다.');
      var item = res.item;
      item.date = fmtDate(item.date);
      S.records.unshift(item);
      renderAll();
      $('cfAmount').value = '';
      $('cfWeight').value = '';
      $('cfMemo').value = '';
      S.pick = { food: '', reaction: '', shed: '', shedState: '' };
      renderChips();
      setMsg('저장했습니다 · 게코도니아 시트에 반영됨', 'ok');
    } catch (ex) {
      setMsg(ex.message, 'err');
    } finally {
      S.busy = false;
      btn.disabled = false;
      btn.textContent = '기록 저장';
    }
  }

  /* ---------------- 초기화 ---------------- */
  function init(opt) {
    if (!$('careForm')) return;
    S.type = opt.type === 'c' ? 'c' : 'g';
    S.code = opt.code;
    S.name = opt.name || opt.code;
    var who = readWho();
    $('cfName').value = who.name || '';
    $('cfPhone').value = who.phone || '';
    $('cfDate').value = todayISO();
    $('careWho').textContent = S.type === 'c'
      ? S.name + ' · 내가 등록한 개체'
      : S.name + ' · 게코도니아 분양 개체';
    renderChips();
    if (!$('careForm')._bound) {
      $('careForm').addEventListener('submit', save);
      $('careForm')._bound = true;
      document.addEventListener('click', function (ev) {
        var b = ev.target.closest && ev.target.closest('[data-chip]');
        if (!b) return;
        var k = b.getAttribute('data-chip');
        var v = b.getAttribute('data-val');
        S.pick[k] = (S.pick[k] === v) ? '' : v;
        if (k === 'shed' && S.pick.shed === '안 함') S.pick.shedState = '';
        renderChips();
      });
    }
    if (!S.loaded) load();
    else renderAll();
  }

  window.GD_CARE = { init: init, refresh: load, signals: signalsOf };
})();
