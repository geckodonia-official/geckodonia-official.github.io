/* =====================================================================
   GECKODONIA CREW · 회의록 (/crew/meetings/)
   · 목록(#/) · 새 회의록(#/new) · 상세(#/m/<id>) · 편집(#/m/<id>/edit)
   · 저장: Apps Script + 구글 시트 '회의록' 탭 (meeting_list · meeting_get ·
     meeting_save · meeting_action_toggle · meeting_delete · meeting_ai_summarize)
   · 로그인: 크루 포털(/crew/)과 같은 출처의 gd_staff_token
   · 공개 범위(전체 크루 / 센터장·관리자 / 참석자만)는 서버가 필터링한다.
   ===================================================================== */
(function () {
  'use strict';

  var API_URL = 'https://script.google.com/macros/s/AKfycbzb0_fnjz4Fcpl5BJ1Y1wG7Ye_rc3t-gDMgvoDoG4-oMtSLp6z_xmljcHOgcdAto6ZHNQ/exec';
  var LS_TOKEN = 'gd_staff_token';
  var LOGO_BLACK = '../../assets/gk_black_t.png';

  var TYPES = ['게코도니아 운영', '브리딩·사육', '분양·마케팅', '경영·전략', '호텔링·위탁', '기타'];
  var TYPE_CLS = {
    '게코도니아 운영': 'ops', '브리딩·사육': 'breed', '분양·마케팅': 'sale',
    '경영·전략': 'exec', '호텔링·위탁': 'hotel', '기타': 'etc'
  };
  var VIS = ['전체 크루', '센터장·관리자', '참석자만'];
  var VIS_LABEL = { '전체 크루': '전체 크루', '센터장·관리자': '센터장·관리자', '참석자만': '참석자만' };
  var VIS_ICON = { '전체 크루': '🔓', '센터장·관리자': '🔒', '참석자만': '👥' };
  var VIS_CLS = { '전체 크루': 'ok', '센터장·관리자': 'bad', '참석자만': 'att' };
  var VIS_HINT = {
    '전체 크루': '승인된 크루 누구나 볼 수 있습니다.',
    '센터장·관리자': '센터장·관리자만 볼 수 있습니다. (센터장·관리자만 선택)',
    '참석자만': '작성자·참석자와 센터장·관리자만 볼 수 있습니다.'
  };
  var STATUS = ['초안', '공유됨', '보관'];
  var STATUS_CLS = { '초안': 'warn', '공유됨': 'ok', '보관': 'mute' };
  var RAW_MAX = 45000;

  var state = {
    user: null, list: null, staff: [], perm: { admin: false },
    q: '', fType: '', fStatus: '',
    rec: null, actFilter: 'all',
    aiBusy: false, saving: false, justId: '', loading: false,
    speech: null, speechOn: false, speechBase: '', speechFinal: ''
  };

  /* ------------------------------------------------------------------ */
  /* 기본 도우미                                                         */
  /* ------------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function parseYMD(s) {
    if (!s) return null;
    var p = String(s).substring(0, 10).split('-');
    if (p.length < 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(s, n) { var d = parseYMD(s); if (!d) return ''; d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function dateKo(d) {
    var x = parseYMD(d);
    if (!x) return '';
    return x.getFullYear() + '년 ' + (x.getMonth() + 1) + '월 ' + x.getDate() + '일 (' + DOW[x.getDay()] + ')';
  }
  function datePart(s) { return String(s || '').substring(0, 10); }
  function timePart(s) {
    var m = String(s || '').match(/(\d{1,2}):(\d{2})/);
    if (!m) return '';
    return pad2(+m[1]) + ':' + m[2];
  }
  function whenLabel(s) {
    var d = datePart(s), t = timePart(s);
    if (!d) return '일시 미정';
    return dateKo(d) + (t ? ' ' + t : '');
  }
  function shortDue(s) {
    s = String(s || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return (+s.substring(5, 7)) + '/' + (+s.substring(8, 10));
    return s;
  }
  function stampKo(s) {
    s = String(s || '');
    if (!s) return '';
    return s.substring(5, 16).replace('-', '.');
  }
  function optHtml(list, cur, blank) {
    var h = blank != null ? '<option value=""' + (!cur ? ' selected' : '') + '>' + esc(blank) + '</option>' : '';
    for (var i = 0; i < list.length; i++) {
      h += '<option value="' + esc(list[i]) + '"' + (cur === list[i] ? ' selected' : '') + '>' + esc(list[i]) + '</option>';
    }
    return h;
  }
  function typeCls(t) { return TYPE_CLS[t] || 'etc'; }

  var toastTimer = null;
  function toast(msg, kind) {
    var t = $('toast'); if (!t) return;
    t.textContent = msg; t.className = 'toast on ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast ' + (kind || ''); }, 2800);
  }
  function setSync(kind, text) {
    var el = $('syncSt'); if (!el) return;
    el.className = 'save-st ' + (kind || '');
    el.lastChild.textContent = text;
  }
  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).catch(function () { return legacyCopy(txt); });
    }
    return Promise.resolve(legacyCopy(txt));
  }
  function legacyCopy(txt) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, txt.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error('copy failed'));
      } catch (e) { reject(e); }
    });
  }

  /* ------------------------------------------------------------------ */
  /* API                                                                 */
  /* ------------------------------------------------------------------ */
  function getToken() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }
  function apiPost(payload) {
    return new Promise(function (resolve) {
      var done = false;
      function fin(r) { if (!done) { done = true; resolve(r); } }
      var to = setTimeout(function () { fin({ ok: false, net: true, error: '서버 응답이 없습니다. 잠시 후 다시 시도해 주세요.' }); }, 25000);
      fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' })
        .then(function (r) { return r.text(); })
        .then(function (t) { clearTimeout(to); try { fin(JSON.parse(t)); } catch (e) { fin({ ok: false, net: true, error: '서버 응답을 읽지 못했습니다.' }); } })
        .catch(function () { clearTimeout(to); fin({ ok: false, net: true, error: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' }); });
    });
  }
  function api(action, params) {
    var payload = { action: action, token: getToken() };
    if (params) Object.keys(params).forEach(function (k) { payload[k] = params[k]; });
    return apiPost(payload).then(function (res) {
      if (res && res.ok) return res;
      var e = new Error((res && res.error) || '요청을 처리하지 못했습니다.');
      e.code = (res && res.code) || '';
      if (!(res && res.net) && /로그인|만료|올바르지 않습니다/.test(e.message)) {
        try { localStorage.removeItem(LS_TOKEN); } catch (er) {}
        showGate(e.message + (/만료|올바르지/.test(e.message) ? ' 크루 포털에서 다시 로그인해 주세요.' : ''));
      }
      throw e;
    });
  }
  function showGate(msg) {
    $('gate').hidden = false; $('app').hidden = true;
    var m = $('gateMsg');
    if (msg) { m.hidden = false; m.textContent = msg; } else m.hidden = true;
  }
  function startApp() {
    $('gate').hidden = true; $('app').hidden = false;
    if (state.user) {
      $('whoBox').hidden = false;
      $('whoName').textContent = state.user.name || '';
      $('whoRole').textContent = state.user.role || '크루';
    }
    $('banner').hidden = true;
  }

  /* ------------------------------------------------------------------ */
  /* 라우팅                                                              */
  /* ------------------------------------------------------------------ */
  function parseHash() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    if (!h) return { name: 'list' };
    if (h === 'new') return { name: 'new' };
    var m = h.match(/^m\/([A-Za-z0-9_-]+)(\/edit)?$/);
    if (m) return { name: m[2] ? 'edit' : 'view', id: m[1] };
    return { name: 'list' };
  }
  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  function render() {
    stopSpeech();
    closePrint();
    closeModal();
    document.body.classList.remove('editing');
    var r = parseHash();
    if (r.name === 'list') {
      if (!state.list) { loadList(); return; }
      paintList();
      return;
    }
    if (r.name === 'new') {
      state.rec = blankRec();
      paintEditor();
      return;
    }
    if (state.rec && state.rec.id === r.id) {
      if (r.name === 'edit') { state.justId = ''; paintEditor(); }
      else { paintView(); }
      return;
    }
    loadMeeting(r.id, r.name);
  }

  /* ------------------------------------------------------------------ */
  /* 목록                                                                */
  /* ------------------------------------------------------------------ */
  function loadList() {
    setSync('syncing', '불러오는 중…');
    return api('meeting_list', {}).then(function (d) {
      state.list = d;
      state.staff = d.staff || [];
      state.perm = d.perm || { admin: false };
      if (!state.user && d.me) state.user = { name: d.me.name, role: d.me.role, admin: !!(d.perm && d.perm.admin) };
      setSync('ok', '시트 동기화됨 · ' + nowHM());
      paintList();
    }).catch(function (e) {
      setSync('err', '불러오기 실패');
      var v = $('view');
      if (v) v.innerHTML = '<div class="empty"><b>회의록을 불러오지 못했습니다</b>' + esc(e.message || '') +
        '<div style="margin-top:10px"><button type="button" class="btn btn-ghost btn-sm" onclick="location.reload()">다시 시도</button></div></div>';
    });
  }

  function paintList() {
    var v = $('view');
    var d = state.list || { items: [], kpi: {} };
    var k = d.kpi || {};
    v.innerHTML =
      '<div class="page-h">' +
        '<div><div class="eyebrow">MEETING NOTES</div><h1>회의록</h1>' +
          '<div class="sub">회의 원문 → 요약 · 결정사항 · 할 일 · 다음 안건</div></div>' +
        '<div class="right"><a class="btn-new" href="#/new">＋ 새 회의록</a></div>' +
      '</div>' +
      '<div class="kpis" id="mtgKpi">' +
        kpiHtml('전체 회의록', k.total || 0, false) +
        kpiHtml('내 할 일(미완료)', k.myTodo || 0, (k.myTodo || 0) > 0) +
        kpiHtml('이번 달 회의', k.thisMonth || 0, false) +
      '</div>' +
      '<div class="card tools">' +
        '<div class="searchw"><span aria-hidden="true">🔍</span>' +
          '<input id="mtgQ" type="search" placeholder="제목 · 요약 · 참석자 · 결정 검색" value="' + esc(state.q) + '" autocomplete="off" enterkeyhint="search"></div>' +
        '<div class="filters">' +
          '<select id="mtgFType" class="in" aria-label="유형">' + optHtml(TYPES, state.fType, '전체 유형') + '</select>' +
          '<select id="mtgFStatus" class="in" aria-label="상태">' + optHtml(STATUS, state.fStatus, '전체 상태') + '</select>' +
        '</div>' +
      '</div>' +
      '<div id="mtgList"></div>';

    var qEl = $('mtgQ'), tmr = null;
    qEl.oninput = function () {
      state.q = qEl.value;
      clearTimeout(tmr);
      tmr = setTimeout(paintCards, 120);
    };
    $('mtgFType').onchange = function () { state.fType = this.value; paintCards(); };
    $('mtgFStatus').onchange = function () { state.fStatus = this.value; paintCards(); };
    paintCards();
  }
  function kpiHtml(label, n, hot) {
    return '<div class="kpi' + (hot ? ' hot' : '') + '"><b>' + n + '</b><span>' + esc(label) + '</span></div>';
  }

  function filteredItems() {
    var items = (state.list && state.list.items) || [];
    var q = String(state.q || '').trim().toLowerCase();
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (state.fType && it.type !== state.fType) continue;
      if (state.fStatus && it.status !== state.fStatus) continue;
      if (q) {
        var hay = [it.title, it.summary, it.type, it.location, it.authorName, it.status,
          (it.attendees || []).map(function (a) { return a.name; }).join(' '),
          (it.decisions || []).join(' ')].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) continue;
      }
      out.push(it);
    }
    return out;
  }

  function cardHtml(it) {
    var vis = it.visibility || '전체 크루';
    var atts = it.attendees || [];
    var attHtml = atts.slice(0, 5).map(function (a) {
      return '<span class="chip mini att">' + esc(a.name) + '님</span>';
    }).join('') + (atts.length > 5 ? '<span class="chip mini">+' + (atts.length - 5) + '</span>' : '');
    var total = it.actionsTotal || 0, done = it.actionsDone || 0;
    var pct = total ? Math.round(done * 100 / total) : 0;
    return '<a class="mcard" href="#/m/' + esc(it.id) + '">' +
      '<div class="mcard-top">' +
        '<span class="badge ' + typeCls(it.type) + '">' + esc(it.type || '기타') + '</span>' +
        '<span class="mcard-date">' + esc(whenLabel(it.meetingDate)) + '</span>' +
        '<span class="pill ' + (STATUS_CLS[it.status] || 'mute') + '">' + esc(it.status || '초안') + '</span>' +
      '</div>' +
      '<div class="mcard-title">' + esc(it.title || '(제목 없음)') + '</div>' +
      (it.summary ? '<div class="mcard-sum">' + esc(String(it.summary).replace(/\s+/g, ' ').substring(0, 140)) + '</div>' : '') +
      (atts.length ? '<div class="mcard-atts">' + attHtml + '</div>' : '') +
      '<div class="mcard-foot">' +
        '<span>결정 <b>' + (it.decisionsCount || 0) + '</b>건</span>' +
        '<span>할 일 <b>' + done + '/' + total + '</b></span>' +
        (total ? '<span class="prog"><i style="width:' + pct + '%"></i></span>' : '') +
        (it.myTodo ? '<span class="chip mini pink">내 할 일 ' + it.myTodo + '</span>' : '') +
        '<span class="ml">' + esc(it.authorName || '') + ' · <span class="pill ' + (VIS_CLS[vis] || 'mute') + '">' + (VIS_ICON[vis] || '') + ' ' + esc(VIS_LABEL[vis] || vis) + '</span></span>' +
      '</div></a>';
  }

  function paintCards() {
    var box = $('mtgList');
    if (!box) return;
    var all = (state.list && state.list.items) || [];
    var list = filteredItems();
    if (!all.length) {
      box.innerHTML = '<div class="empty"><b>아직 회의록이 없습니다</b>첫 회의록을 만들고 AI 자동 정리로 요약·결정·할 일을 채워 보세요.' +
        '<div style="margin-top:12px"><a class="btn-new" href="#/new">＋ 첫 회의록 만들기</a></div></div>';
      return;
    }
    if (!list.length) {
      box.innerHTML = '<div class="empty">조건에 맞는 회의록이 없습니다.<br><span class="muted">검색어나 필터를 바꿔 보세요.</span></div>';
      return;
    }
    box.innerHTML = '<div class="cards">' + list.map(cardHtml).join('') + '</div>';
    var k = (state.list && state.list.kpi) || {};
    var kpi = $('mtgKpi');
    if (kpi) kpi.innerHTML = kpiHtml('전체 회의록', k.total || 0, false) + kpiHtml('내 할 일(미완료)', k.myTodo || 0, (k.myTodo || 0) > 0) + kpiHtml('이번 달 회의', k.thisMonth || 0, false);
  }

  /* ------------------------------------------------------------------ */
  /* 데이터 변환                                                         */
  /* ------------------------------------------------------------------ */
  function blankRec() {
    return {
      id: '', title: '', date: todayStr(), time: nowHM(),
      type: '게코도니아 운영', visibility: '전체 크루', location: '',
      attendees: [], rawText: '', summary: '', decisions: [], actions: [], nextAgenda: [],
      status: '초안', authorName: (state.user && state.user.name) || '', authorRole: (state.user && state.user.role) || '',
      updatedAt: '', updatedBy: '', canEdit: true, canDelete: true
    };
  }
  function fromServer(m) {
    m = m || {};
    return {
      id: m.id || '', title: m.title || '',
      date: datePart(m.meetingDate) || todayStr(), time: timePart(m.meetingDate) || nowHM(),
      type: m.type || '기타', visibility: m.visibility || '전체 크루', location: m.location || '',
      attendees: (m.attendees || []).map(function (a) {
        return { name: (a && typeof a === 'object') ? (a.name || '') : String(a || '') };
      }).filter(function (a) { return a.name; }),
      rawText: m.rawText || '', summary: m.summary || '',
      decisions: (m.decisions || []).slice(),
      actions: (m.actions || []).map(function (a) {
        return { id: a.id || '', text: a.text || '', assignee: a.assignee || '', due: a.due || '', done: !!a.done, doneAt: a.doneAt || '' };
      }),
      nextAgenda: (m.nextAgenda || []).slice(),
      status: m.status || '초안', authorName: m.authorName || '', authorRole: m.authorRole || '',
      updatedAt: m.updatedAt || '', updatedBy: m.updatedBy || '',
      canEdit: !!m.canEdit, canDelete: !!m.canDelete
    };
  }
  function isMineAction(a) {
    var nm = (state.user && state.user.name) || '';
    if (!a || a.done || !nm) return false;
    return a.assignee === nm;
  }
  function canEditRec(r) {
    if (!r) return false;
    if (r.canEdit === true) return true;
    if (r.canEdit === false && r.id) return false;
    if (state.perm && state.perm.admin) return true;
    var nm = (state.user && state.user.name) || '';
    return !!r.authorName && r.authorName === nm;
  }

  function loadMeeting(id, mode) {
    var v = $('view');
    v.innerHTML = '<div class="empty">불러오는 중…</div>';
    setSync('syncing', '불러오는 중…');
    api('meeting_get', { id: id }).then(function (d) {
      setSync('ok', '시트 동기화됨 · ' + nowHM());
      if (!d.meeting) return;
      state.rec = fromServer(d.meeting);
      state.actFilter = 'all';
      if (mode === 'edit') paintEditor(); else paintView();
    }).catch(function (e) {
      setSync('err', '불러오기 실패');
      v.innerHTML = '<div class="page-h"><div><h1>회의록</h1></div><div class="right"><a class="btn btn-ghost btn-sm" href="#/">← 목록</a></div></div>' +
        '<div class="empty"><b>회의록을 열 수 없습니다</b>' + esc(e.message || '') + '</div>';
    });
  }

  /* ------------------------------------------------------------------ */
  /* 상세 화면                                                           */
  /* ------------------------------------------------------------------ */
  function metaRow(k, v) {
    return '<div class="meta-k">' + esc(k) + '</div><div class="meta-v">' + v + '</div>';
  }

  function sheetBodyHtml(r, opt) {
    opt = opt || {};
    var h = '';
    h += '<div class="meta-grid">' +
      metaRow('일시', esc(whenLabel(r.date + ' ' + r.time))) +
      (r.location ? metaRow('장소', esc(r.location)) : '') +
      metaRow('유형', '<span class="badge ' + typeCls(r.type) + '">' + esc(r.type || '기타') + '</span>') +
      metaRow('공개', '<span>' + (VIS_ICON[r.visibility] || '') + ' ' + esc(VIS_LABEL[r.visibility] || r.visibility) + '</span>') +
      metaRow('참석자', ((r.attendees || []).length
        ? r.attendees.map(function (a) { return '<span class="chip mini att">' + esc(a.name) + '님</span>'; }).join(' ')
        : '<span class="muted small">미입력</span>')) +
      metaRow('작성', esc(r.authorName || '-') + (r.updatedAt ? ' <span class="muted small">· ' + esc(stampKo(r.updatedAt)) + '</span>' : ''));
    h += '</div>';

    h += '<div class="sec"><div class="sec-h">핵심 요약</div>' +
      (r.summary ? '<div class="summary">' + esc(r.summary).replace(/\n/g, '<br>') + '</div>'
                 : '<div class="muted small">요약이 아직 없습니다.' + (opt.interactive ? ' 편집에서 ✨ AI 자동 정리를 눌러 채울 수 있어요.' : '') + '</div>') + '</div>';

    h += '<div class="sec"><div class="sec-h">결정사항 <span class="n">' + (r.decisions || []).length + '</span></div>' +
      ((r.decisions || []).length
        ? '<ol class="list">' + r.decisions.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'
        : '<div class="muted small">결정사항이 없습니다.</div>') + '</div>';

    var acts = r.actions || [];
    var doneN = 0, todoN = 0, myN = 0;
    acts.forEach(function (a) { if (a.done) doneN++; else { todoN++; if (isMineAction(a)) myN++; } });
    var total = acts.length;
    h += '<div class="sec"><div class="sec-h">액션 아이템 · 할 일 <span class="n">' + doneN + '/' + total + '</span>' +
      (total ? '<span class="prog h"><i style="width:' + Math.round(doneN * 100 / total) + '%"></i></span>' : '') + '</div>';
    if (total && opt.interactive) {
      h += '<div class="seg">' +
        [['all', '전체 ' + total], ['todo', '미완료 ' + todoN], ['mine', '내 할 일 ' + myN]].map(function (x) {
          return '<button type="button" class="' + (state.actFilter === x[0] ? 'on' : '') + '" data-af="' + x[0] + '">' + esc(x[1]) + '</button>';
        }).join('') + '</div>';
    }
    if (!total) {
      h += '<div class="muted small">등록된 할 일이 없습니다.</div>';
    } else {
      var shown = acts.filter(function (a) {
        if (state.actFilter === 'todo' && a.done) return false;
        if (state.actFilter === 'mine' && !isMineAction(a)) return false;
        return true;
      });
      if (!shown.length) h += '<div class="muted small">조건에 맞는 할 일이 없습니다.</div>';
      h += '<div class="actlist">' + shown.map(function (a) {
        var mine = isMineAction(a);
        return '<label class="actv' + (a.done ? ' done' : '') + '">' +
          (opt.interactive
            ? '<input type="checkbox" data-act="' + esc(a.id) + '"' + (a.done ? ' checked' : '') + '>'
            : '<span>' + (a.done ? '☑' : '☐') + '</span>') +
          '<span class="actv-b"><span class="actv-t">' + esc(a.text) + '</span>' +
            '<span class="actv-m">' +
              (a.assignee ? '<span class="who' + (mine ? ' mine' : '') + '">' + esc(a.assignee) + '님</span>' : '<span class="who none">담당 미정</span>') +
              (a.due ? '<span class="due">~' + esc(shortDue(a.due)) + '</span>' : '') +
              (a.done && a.doneAt ? '<span class="muted">완료 ' + esc(stampKo(a.doneAt)) + '</span>' : '') +
            '</span></span></label>';
      }).join('') + '</div>';
    }
    h += '</div>';

    h += '<div class="sec"><div class="sec-h">다음 회의 안건 · 미결 사항 <span class="n">' + (r.nextAgenda || []).length + '</span></div>' +
      ((r.nextAgenda || []).length
        ? '<ul class="list dot">' + r.nextAgenda.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
        : '<div class="muted small">다음 안건이 없습니다.</div>') + '</div>';

    if (r.rawText) {
      h += '<details class="sec raw"' + (opt.openRaw ? ' open' : '') + '><summary class="sec-h">원문 보기 <span class="muted small" style="font-weight:400">' + String(r.rawText).length + '자</span></summary>' +
        '<pre class="pre">' + esc(r.rawText) + '</pre></details>';
    }
    h += '<div class="footmark"><span>게코도니아 크루 회의록' + (r.id ? ' · ' + esc(r.id) : '') + '</span><span>' + esc(r.updatedBy ? '최종 수정 ' + r.updatedBy : '') + '</span></div>';
    return h;
  }

  function paintView() {
    var r = state.rec;
    if (!r) return;
    var canEdit = canEditRec(r);
    var vis = r.visibility || '전체 크루';
    var v = $('view');
    v.innerHTML =
      '<div class="page-h">' +
        '<div><div class="eyebrow">MEETING NOTES</div><h1>' + esc(r.title || '(제목 없음)') + '</h1>' +
          '<div class="sub">' + esc(whenLabel(r.date + ' ' + r.time)) + ' · ' + esc(r.type || '기타') + '</div></div>' +
        '<div class="right"><a class="btn btn-ghost btn-sm" href="#/">← 목록</a>' +
          (canEdit ? '<a class="btn btn-lime btn-sm" href="#/m/' + esc(r.id) + '/edit">✏️ 편집</a>' : '') + '</div>' +
      '</div>' +
      '<div class="actbar">' +
        '<span class="pill ' + (VIS_CLS[vis] || 'mute') + '">' + (VIS_ICON[vis] || '') + ' ' + esc(VIS_LABEL[vis] || vis) + '</span>' +
        '<span class="pill ' + (STATUS_CLS[r.status] || 'mute') + '">' + esc(r.status || '초안') + '</span>' +
        '<span class="sp"></span>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="mtgCopy">📋 공유 복사</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" id="mtgPrintBtn">🖨 A4 인쇄</button>' +
        (canEdit ? '<button type="button" class="btn btn-ghost btn-sm btn-danger" id="mtgDelBtn">삭제</button>' : '') +
      '</div>' +
      '<div class="card sheet" id="mtgSheet">' + sheetBodyHtml(r, { interactive: true }) + '</div>';

    $('mtgCopy').onclick = copyShare;
    $('mtgPrintBtn').onclick = printPreview;
    if ($('mtgDelBtn')) $('mtgDelBtn').onclick = delMeeting;
    bindSheet();
  }

  function paintSheet() {
    var box = $('mtgSheet');
    if (!box || !state.rec) return;
    box.innerHTML = sheetBodyHtml(state.rec, { interactive: true });
  }

  function bindSheet() {
    var sheet = $('mtgSheet');
    if (!sheet) return;
    sheet.onclick = function (ev) {
      var f = ev.target.closest ? ev.target.closest('[data-af]') : null;
      if (f) { state.actFilter = f.getAttribute('data-af'); paintSheet(); }
    };
    sheet.onchange = function (ev) {
      var chk = ev.target.closest ? ev.target.closest('input[data-act]') : null;
      if (!chk) return;
      toggleAction(chk.getAttribute('data-act'), chk.checked);
    };
  }

  function toggleAction(aid, on) {
    var r = state.rec;
    if (!r) return;
    var a = null;
    (r.actions || []).forEach(function (x) { if (x.id === aid) a = x; });
    if (!a) return;
    var prevDone = a.done, prevAt = a.doneAt;
    a.done = !!on;
    a.doneAt = on ? (todayStr() + ' ' + nowHM() + ':00') : '';
    paintSheet();
    api('meeting_action_toggle', { id: r.id, actionId: aid, done: on }).then(function (d) {
      if (d && d.meeting) {
        var keepEdit = r.canEdit, keepDel = r.canDelete;
        state.rec = fromServer(d.meeting);
        state.rec.canEdit = keepEdit; state.rec.canDelete = keepDel;
        refreshListKpiAfterToggle(keepEdit, keepDel);
      }
      paintSheet();
      toast(on ? '✓ 완료 체크' : '미완료로 되돌림', 'ok');
    }).catch(function (e) {
      a.done = prevDone; a.doneAt = prevAt;
      paintSheet();
      toast((e && e.message) || '체크를 저장하지 못했습니다', 'err');
    });
  }
  function refreshListKpiAfterToggle() {
    // 목록은 돌아갈 때 서버에서 다시 불러온다 (loadList)
    state.list = null;
  }

  /* ------------------------------------------------------------------ */
  /* 편집 화면                                                           */
  /* ------------------------------------------------------------------ */
  function canUseVis(v) {
    if (VIS.indexOf(v) < 0) return false;
    if (v === '센터장·관리자') return !!(state.perm && state.perm.admin);
    return true;
  }

  function editHtml(r) {
    var isNew = !r.id;
    var visOpts = VIS.filter(canUseVis);
    if (visOpts.indexOf(r.visibility) < 0) r.visibility = '전체 크루';
    var h = '';
    h += '<div class="page-h"><div><div class="eyebrow">' + (isNew ? 'NEW MEETING NOTE' : 'EDIT MEETING NOTE') + '</div><h1>' + (isNew ? '새 회의록' : '회의록 편집') + '</h1>' +
      '<div class="sub">' + esc(isNew ? '원문을 붙여넣고 ✨ AI 자동 정리로 요약·결정·할 일을 채울 수 있어요' : (r.title || '')) + '</div></div>' +
      '<div class="right"><button type="button" class="btn btn-ghost btn-sm" id="mtgCancel">' + (isNew ? '← 목록' : '취소') + '</button></div></div>';

    h += '<div class="card"><div class="card-t"><span class="dot"></span>기본 정보</div>' +
      '<div class="fld"><label for="mtgTitle">제목 *</label><input class="in" id="mtgTitle" type="text" maxlength="120" placeholder="예: 12월 게코도니아 운영회의" value="' + esc(r.title) + '"></div>' +
      '<div class="two">' +
        '<div class="fld"><label for="mtgDate">회의 날짜</label><input class="in" id="mtgDate" type="date" value="' + esc(r.date) + '"></div>' +
        '<div class="fld"><label for="mtgTime">시작 시각</label><input class="in" id="mtgTime" type="time" value="' + esc(r.time) + '"></div>' +
      '</div>' +
      '<div class="two">' +
        '<div class="fld"><label for="mtgType">유형</label><select class="in" id="mtgType">' + optHtml(TYPES, r.type) + '</select></div>' +
        '<div class="fld"><label for="mtgVis">공개 범위</label><select class="in" id="mtgVis">' +
          visOpts.map(function (x) { return '<option value="' + esc(x) + '"' + (r.visibility === x ? ' selected' : '') + '>' + VIS_ICON[x] + ' ' + esc(VIS_LABEL[x]) + '</option>'; }).join('') +
        '</select></div>' +
      '</div>' +
      '<div class="vis-hint" id="mtgVisHint">' + esc(VIS_HINT[r.visibility] || '') + '</div>' +
      '<div class="fld"><label for="mtgLoc">장소 / 채널 <span class="hint">선택</span></label><input class="in" id="mtgLoc" type="text" maxlength="80" placeholder="예: 6층 회의실 · 줌 · 카톡" value="' + esc(r.location) + '"></div>' +
      '<div class="fld"><label>참석자</label>' +
        '<div class="atts" id="mtgAtts"></div>' +
        '<div class="row wrap" style="margin-top:7px">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="mtgAttPick">👥 명단에서 선택</button>' +
          '<input class="in" id="mtgAttFree" type="text" placeholder="직접 입력 후 추가 (쉼표로 여러 명)" style="flex:1;min-width:140px;min-height:40px;padding:8px 10px;font-size:13.5px">' +
          '<button type="button" class="btn btn-ghost btn-sm" id="mtgAttAdd">추가</button>' +
        '</div></div>' +
    '</div>';

    h += '<div class="card"><div class="card-t"><span class="dot"></span>원문 <span class="sub">자유 텍스트 · 카톡 대화 · 녹취록 붙여넣기</span></div>' +
      '<textarea id="mtgRaw" class="in rawta" rows="9" placeholder="회의 내용을 붙여넣거나 아래 🎤 버튼으로 음성 받아쓰기를 시작하세요.">' + esc(r.rawText) + '</textarea>' +
      '<div class="row wrap" style="margin-top:8px">' +
        '<button type="button" class="btn btn-ghost btn-sm" id="micBtn">🎤 음성 받아쓰기</button>' +
        '<span id="micNote" class="muted small"></span>' +
        '<span class="spacer"></span>' +
        '<button type="button" class="btn btn-lime btn-sm" id="aiBtn">✨ AI 자동 정리</button>' +
      '</div>' +
      '<div id="aiNote" class="muted small" style="margin-top:6px"></div>' +
    '</div>';

    h += '<div id="mtgDyn">' + editDynHtml(r) + '</div>';

    h += '<div class="savebar">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="mtgSaveDraft">초안 저장</button>' +
      '<button type="button" class="btn btn-lime btn-sm" id="mtgSaveShare">공유하며 저장</button>' +
      (r.id && r.status === '보관' ? '<button type="button" class="btn btn-ghost btn-sm" id="mtgSaveKeep">보관으로 저장</button>' : '') +
      '<span class="spacer"></span>' +
      (isNew ? '' : '<button type="button" class="btn btn-ghost btn-sm btn-danger" id="mtgDelBtn">삭제</button>') +
    '</div>';
    return h;
  }

  function editDynHtml(r) {
    var h = '';
    h += '<div class="card"><div class="card-t"><span class="dot"></span>핵심 요약 <span class="sub">3~5줄</span></div>' +
      '<textarea class="in" id="mtgSummary" rows="4" placeholder="✨ AI 자동 정리를 누르면 여기에 요약이 채워집니다.">' + esc(r.summary) + '</textarea></div>';

    h += '<div class="card"><div class="card-t"><span class="dot"></span>결정사항 <span class="sub" id="decN">' + (r.decisions || []).length + '건</span></div>' +
      '<div id="mtgDecList">' + (r.decisions || []).map(function (x, i) { return decRow(x, i); }).join('') + '</div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="decAdd">＋ 결정사항 추가</button></div>';

    h += '<div class="card"><div class="card-t"><span class="dot"></span>액션 아이템 · 할 일 <span class="sub" id="actN">' + (r.actions || []).length + '건</span></div>' +
      '<div id="mtgActList">' + (r.actions || []).map(function (a, i) { return actRow(a, i); }).join('') + '</div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="actAdd">＋ 할 일 추가</button></div>';

    h += '<div class="card"><div class="card-t"><span class="dot"></span>다음 회의 안건 · 미결 사항 <span class="sub" id="nextN">' + (r.nextAgenda || []).length + '건</span></div>' +
      '<div id="mtgNextList">' + (r.nextAgenda || []).map(function (x, i) { return nextRow(x, i); }).join('') + '</div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="nextAdd">＋ 안건 추가</button></div>';
    return h;
  }

  function decRow(x, i) {
    return '<div class="listrow dec">' +
      '<span class="idx">' + (i + 1) + '</span>' +
      '<input class="in" type="text" data-d="text" value="' + esc(x) + '" placeholder="결정사항" style="min-height:40px;padding:8px 10px;font-size:13.5px">' +
      '<button type="button" class="xbtn" data-d-rm="1" aria-label="삭제">✕</button></div>';
  }
  function nextRow(x, i) {
    return '<div class="listrow next">' +
      '<span class="idx">•</span>' +
      '<input class="in" type="text" data-n="text" value="' + esc(x) + '" placeholder="다음 회의 안건 · 미결 사항" style="min-height:40px;padding:8px 10px;font-size:13.5px">' +
      '<button type="button" class="xbtn" data-n-rm="1" aria-label="삭제">✕</button></div>';
  }
  function actRow(a, i) {
    var staff = state.staff || [];
    var names = staff.map(function (s) { return s.name; });
    var opts = '<option value=""' + (!a.assignee ? ' selected' : '') + '>담당자 미정</option>';
    for (var k = 0; k < staff.length; k++) {
      var s = staff[k];
      opts += '<option value="' + esc(s.name) + '"' + (a.assignee === s.name ? ' selected' : '') + '>' + esc(s.name + (s.role ? ' · ' + s.role : '')) + '</option>';
    }
    if (a.assignee && names.indexOf(a.assignee) < 0) {
      opts += '<option value="' + esc(a.assignee) + '" selected>' + esc(a.assignee + ' (명단 외)') + '</option>';
    }
    var dueIsDate = !a.due || /^\d{4}-\d{2}-\d{2}$/.test(a.due);
    return '<div class="aitem' + (a.done ? ' done' : '') + '" data-aid="' + esc(a.id || '') + '">' +
      '<label class="chk"><input type="checkbox" data-a="done"' + (a.done ? ' checked' : '') + ' aria-label="완료"></label>' +
      '<input class="in a-text" type="text" data-a="text" value="' + esc(a.text) + '" placeholder="할 일 내용">' +
      '<select class="in a-ass" data-a="assignee" aria-label="담당자">' + opts + '</select>' +
      (dueIsDate
        ? '<input class="in a-due" type="date" data-a="due" value="' + esc(a.due) + '" aria-label="기한">'
        : '<input class="in a-due" type="text" data-a="due" value="' + esc(a.due) + '" placeholder="기한" aria-label="기한">') +
      '<button type="button" class="xbtn" data-a-rm="1" aria-label="삭제">✕</button></div>';
  }

  function paintEditor() {
    var r = state.rec;
    if (!r) return;
    stopSpeech();
    document.body.classList.add('editing');
    $('view').innerHTML = editHtml(r);
    paintAtts();
    bindEditor();
    paintMic();
  }

  function paintDyn() {
    var box = $('mtgDyn');
    if (!box || !state.rec) return;
    box.innerHTML = editDynHtml(state.rec);
  }

  function paintAtts() {
    var box = $('mtgAtts');
    if (!box || !state.rec) return;
    var atts = state.rec.attendees || [];
    box.innerHTML = atts.length
      ? atts.map(function (a, i) {
          return '<span class="chip pink">' + esc(a.name) + '님 <button type="button" class="att-x" data-att-rm="' + i + '" aria-label="빼기">×</button></span>';
        }).join('')
      : '<span class="muted small">아직 참석자를 고르지 않았습니다.</span>';
    box.querySelectorAll('[data-att-rm]').forEach(function (b) {
      b.onclick = function () {
        state.rec.attendees.splice(+b.getAttribute('data-att-rm'), 1);
        paintAtts();
      };
    });
  }

  function addFreeAtts() {
    var inp = $('mtgAttFree');
    if (!inp) return;
    var parts = String(inp.value || '').split(/[,\n]/);
    var added = 0;
    parts.forEach(function (p) {
      var nm = p.replace(/\s+/g, ' ').trim().replace(/님$/, '');
      if (!nm) return;
      var exists = (state.rec.attendees || []).some(function (a) { return a.name === nm; });
      if (exists) return;
      state.rec.attendees.push({ name: nm });
      added++;
    });
    inp.value = '';
    if (added) paintAtts();
  }

  function openAttPick() {
    syncStatic(); readDyn();
    var staff = state.staff || [];
    var chosen = {};
    (state.rec.attendees || []).forEach(function (a) { chosen[a.name] = 1; });
    var html = '<h3>👥 참석자 선택</h3>' +
      '<div class="muted small" style="margin-bottom:8px">직원권한 명단(승인)입니다. 명단에 없는 참석자는 편집 화면의 "직접 입력 후 추가"에 적어 주세요.</div>' +
      '<input class="in" id="attSearch" type="search" placeholder="이름 · 역할 검색" style="min-height:40px;padding:8px 10px;font-size:13.5px">' +
      '<div class="picklist" id="pickList">' + (staff.length ? staff.map(function (s) {
        var key = (s.name + ' ' + (s.role || '')).toLowerCase();
        return '<label class="pick" data-s="' + esc(key) + '">' +
          '<input type="checkbox" value="' + esc(s.name) + '"' + (chosen[s.name] ? ' checked' : '') + '>' +
          '<span class="nm">' + esc(s.name) + '님</span>' +
          '<span class="mt">' + esc(s.role || '크루') + '</span></label>';
      }).join('') : '<div class="muted small" style="padding:12px">승인된 직원 명단이 없습니다. 직접 입력으로 추가해 주세요.</div>') + '</div>' +
      '<div class="mfoot"><button type="button" class="btn btn-lime btn-sm" id="pickOk">선택 완료</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-close="1">닫기</button></div>';
    openModal(html);
    var sEl = $('attSearch');
    if (sEl) sEl.oninput = function () {
      var q = this.value.trim().toLowerCase();
      document.querySelectorAll('#pickList .pick').forEach(function (lb) {
        lb.hidden = !!q && lb.getAttribute('data-s').indexOf(q) < 0;
      });
    };
    $('pickOk').onclick = function () {
      var keep = (state.rec.attendees || []).filter(function (a) { return staff.every(function (s) { return s.name !== a.name; }); });
      var picked = [];
      document.querySelectorAll('#pickList input[type=checkbox]').forEach(function (c) {
        if (c.checked) picked.push({ name: c.value });
      });
      state.rec.attendees = picked.concat(keep);
      closeModal();
      paintAtts();
    };
  }

  function syncStatic() {
    var r = state.rec;
    if (!r) return;
    var t = $('mtgTitle'); if (t) r.title = t.value;
    var d = $('mtgDate'); if (d) r.date = d.value;
    var tm = $('mtgTime'); if (tm) r.time = tm.value;
    var ty = $('mtgType'); if (ty) r.type = ty.value;
    var vs = $('mtgVis'); if (vs) r.visibility = vs.value;
    var lc = $('mtgLoc'); if (lc) r.location = lc.value;
    var rw = $('mtgRaw'); if (rw) r.rawText = rw.value;
  }

  function nextAid(existing) {
    var max = 0, used = {};
    function scan(arr) {
      (arr || []).forEach(function (a) {
        if (!a || !a.id) return;
        used[a.id] = 1;
        var m = String(a.id).match(/^A(\d+)$/);
        if (m) max = Math.max(max, +m[1]);
      });
    }
    scan(existing);
    scan(state.rec && state.rec.actions);
    var n = max + 1;
    while (used['A' + n]) n++;
    return 'A' + n;
  }

  function readDyn() {
    var r = state.rec;
    if (!r) return;
    var sm = $('mtgSummary'); if (sm) r.summary = sm.value;
    var decs = [];
    document.querySelectorAll('#mtgDecList input[data-d="text"]').forEach(function (inp) { decs.push(inp.value.trim()); });
    r.decisions = decs;
    var prevById = {};
    (r.actions || []).forEach(function (x) { if (x && x.id) prevById[x.id] = x; });
    var acts = [];
    document.querySelectorAll('#mtgActList .aitem').forEach(function (el) {
      var txEl = el.querySelector('[data-a="text"]');
      var tx = txEl ? txEl.value.trim() : '';
      var chk = el.querySelector('[data-a="done"]');
      var done = !!(chk && chk.checked);
      var sel = el.querySelector('[data-a="assignee"]');
      var ass = sel ? sel.value : '';
      var dueEl = el.querySelector('[data-a="due"]');
      var due = dueEl ? dueEl.value.trim() : '';
      var oldId = el.getAttribute('data-aid') || '';
      var aid = oldId || nextAid(acts);
      var pv = prevById[aid];
      acts.push({ id: aid, text: tx, assignee: ass, due: due, done: done, doneAt: done ? ((pv && pv.done && pv.doneAt) || '') : '' });
    });
    r.actions = acts;
    var nexts = [];
    document.querySelectorAll('#mtgNextList input[data-n="text"]').forEach(function (inp) { nexts.push(inp.value.trim()); });
    r.nextAgenda = nexts;
  }

  function bindEditor() {
    var r = state.rec;
    var vs = $('mtgVis');
    if (vs) vs.onchange = function () { var h = $('mtgVisHint'); if (h) h.textContent = VIS_HINT[this.value] || ''; };
    $('mtgAttPick').onclick = openAttPick;
    $('mtgAttAdd').onclick = addFreeAtts;
    $('mtgAttFree').onkeydown = function (e) { if (e && e.key === 'Enter') { e.preventDefault(); addFreeAtts(); } };
    $('micBtn').onclick = speechToggle;
    $('aiBtn').onclick = runAi;
    $('mtgSaveDraft').onclick = function () { saveMeeting('초안'); };
    $('mtgSaveShare').onclick = function () { saveMeeting('공유됨'); };
    if ($('mtgSaveKeep')) $('mtgSaveKeep').onclick = function () { saveMeeting('보관'); };
    $('mtgCancel').onclick = function () {
      stopSpeech();
      var id = (r && r.id) || '';
      state.rec = null;
      go(id ? ('#/m/' + id) : '#/');
    };
    if ($('mtgDelBtn')) $('mtgDelBtn').onclick = delMeeting;

    // 편집 항목의 기존 id 를 DOM 에 붙여 둔다 (토글 후 저장에도 id 유지)
    var items = document.querySelectorAll('#mtgActList .aitem');
    (r.actions || []).forEach(function (a, i) { if (items[i] && a.id) items[i].setAttribute('data-aid', a.id); });

    var dyn = $('mtgDyn');
    if (!dyn) return;
    // 삭제 시 readDyn 을 먼저 하지 않고 DOM 순서로 splice → id 보존
    dyn.onclick = function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      if (t.closest('#decAdd')) {
        readDyn(); syncStatic();
        state.rec.decisions.push(''); paintDyn();
        var ds = document.querySelectorAll('#mtgDecList input[data-d="text"]');
        if (ds.length) ds[ds.length - 1].focus();
        return;
      }
      if (t.closest('#actAdd')) {
        readDyn(); syncStatic();
        state.rec.actions.push({ id: nextAid(state.rec.actions), text: '', assignee: '', due: '', done: false, doneAt: '' });
        paintDyn();
        var as = document.querySelectorAll('#mtgActList .aitem input[data-a="text"]');
        if (as.length) as[as.length - 1].focus();
        return;
      }
      if (t.closest('#nextAdd')) {
        readDyn(); syncStatic();
        state.rec.nextAgenda.push(''); paintDyn();
        var ns = document.querySelectorAll('#mtgNextList input[data-n="text"]');
        if (ns.length) ns[ns.length - 1].focus();
        return;
      }
      var rm = t.closest('[data-d-rm]');
      if (rm) {
        var dEls = Array.prototype.slice.call(document.querySelectorAll('#mtgDecList .dec'));
        var di = dEls.indexOf(rm.closest('.dec'));
        readDyn(); syncStatic();
        if (di >= 0) state.rec.decisions.splice(di, 1);
        paintDyn(); return;
      }
      var arm = t.closest('[data-a-rm]');
      if (arm) {
        var aEls = Array.prototype.slice.call(document.querySelectorAll('#mtgActList .aitem'));
        var ai = aEls.indexOf(arm.closest('.aitem'));
        readDyn(); syncStatic();
        if (ai >= 0) state.rec.actions.splice(ai, 1);
        paintDyn(); return;
      }
      var nrm = t.closest('[data-n-rm]');
      if (nrm) {
        var nEls = Array.prototype.slice.call(document.querySelectorAll('#mtgNextList .next'));
        var ni = nEls.indexOf(nrm.closest('.next'));
        readDyn(); syncStatic();
        if (ni >= 0) state.rec.nextAgenda.splice(ni, 1);
        paintDyn(); return;
      }
    };
    dyn.onchange = function (ev) {
      var chk = ev.target.closest ? ev.target.closest('[data-a="done"]') : null;
      if (!chk) return;
      var row = chk.closest('.aitem');
      if (row) row.classList.toggle('done', chk.checked);
    };
  }

  /* ------------------------------------------------------------------ */
  /* 음성 받아쓰기 (Web Speech API ko-KR)                                 */
  /* ------------------------------------------------------------------ */
  function speechCtor() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
  function paintMic() {
    var btn = $('micBtn'), note = $('micNote');
    if (!btn) return;
    if (!speechCtor()) {
      btn.hidden = true;
      if (note) note.textContent = '이 브라우저는 음성 받아쓰기를 지원하지 않아요 — 카톡 대화·녹취록을 붙여넣어 주세요.';
      return;
    }
    btn.hidden = false;
    btn.classList.toggle('on', !!state.speechOn);
    btn.textContent = state.speechOn ? '⏹ 받아쓰기 중지' : '🎤 음성 받아쓰기';
    if (note) note.textContent = state.speechOn ? '듣는 중… 말하면 원문에 실시간으로 적힙니다.' : '한국어(ko-KR) · 마이크 권한이 필요합니다.';
  }
  function stopSpeech() {
    var was = state.speechOn;
    state.speechOn = false;
    if (state.speech) { try { state.speech.onend = null; state.speech.stop(); } catch (e) {} state.speech = null; }
    if (was) {
      var btn = $('micBtn');
      if (btn && speechCtor()) {
        btn.textContent = '🎤 음성 받아쓰기'; btn.classList.remove('on');
        var note = $('micNote');
        if (note) note.textContent = '한국어(ko-KR) · 마이크 권한이 필요합니다.';
      }
    }
  }
  function speechToggle() {
    if (state.speechOn) { stopSpeech(); if ($('mtgRaw')) state.rec.rawText = $('mtgRaw').value; return; }
    var SR = speechCtor();
    if (!SR) { toast('이 브라우저는 음성 받아쓰기를 지원하지 않아요. 카톡 대화·녹취록을 붙여넣어 주세요.', 'err'); return; }
    var rec;
    try { rec = new SR(); } catch (e) { toast('음성 받아쓰기를 시작하지 못했습니다.', 'err'); return; }
    rec.lang = 'ko-KR'; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    state.speechBase = (($('mtgRaw') || {}).value || '');
    state.speechFinal = '';
    rec.onresult = function (ev) {
      var interim = '';
      try {
        for (var i = ev.resultIndex || 0; i < ev.results.length; i++) {
          var res = ev.results[i];
          var txt = res[0] ? res[0].transcript : '';
          if (res.isFinal) state.speechFinal += txt + ' ';
          else interim += txt;
        }
      } catch (e) {}
      var ta = $('mtgRaw');
      if (ta) {
        var base = state.speechBase ? state.speechBase.replace(/\s+$/, '') + '\n' : '';
        ta.value = base + state.speechFinal + interim;
        ta.scrollTop = ta.scrollHeight;
      }
    };
    rec.onerror = function (ev) {
      var code = ev && ev.error ? ev.error : '';
      if (code === 'no-speech' || code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') toast('마이크 권한을 허용해 주세요.', 'err');
      else if (code === 'network') toast('음성 인식 서버에 연결하지 못했습니다 — 텍스트 붙여넣기로 진행해 주세요.', 'err');
      else if (code === 'audio-capture') toast('마이크를 찾지 못했습니다 — 텍스트 붙여넣기로 진행해 주세요.', 'err');
      else toast('음성 받아쓰기 오류(' + code + ') — 텍스트 붙여넣기로 진행해 주세요.', 'err');
      if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'network' || code === 'audio-capture') {
        state.speechOn = false; state.speech = null;
        if (state.rec && $('mtgRaw')) state.rec.rawText = $('mtgRaw').value;
        paintMic();
      }
    };
    rec.onend = function () {
      if (state.speechOn && state.speech === rec) { try { rec.start(); } catch (e) {} return; }
      paintMic();
    };
    state.speech = rec; state.speechOn = true;
    try { rec.start(); } catch (e) { state.speechOn = false; state.speech = null; toast('음성 받아쓰기를 시작하지 못했습니다.', 'err'); }
    paintMic();
  }

  /* ------------------------------------------------------------------ */
  /* ✨ AI 자동 정리                                                      */
  /* ------------------------------------------------------------------ */
  function normAction(a) {
    return { id: a.id || '', text: a.text || '', assignee: a.assignee || '', due: a.due || '', done: !!a.done, doneAt: a.doneAt || '' };
  }
  function aiPreviewHtml(d) {
    var h = '<div class="aiprev">';
    h += '<div class="aiprev-h">핵심 요약</div><div class="summary">' + (d.summary ? esc(d.summary).replace(/\n/g, '<br>') : '<span class="muted">(없음)</span>') + '</div>';
    h += '<div class="aiprev-h">결정사항 ' + (d.decisions || []).length + '</div>' +
      ((d.decisions || []).length ? '<ol class="list">' + d.decisions.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>' : '<div class="muted small">없음</div>');
    h += '<div class="aiprev-h">할 일 ' + (d.actions || []).length + '</div>' +
      ((d.actions || []).length ? '<div class="actlist">' + d.actions.map(function (a) {
        return '<div class="actv" style="cursor:default"><span>☐</span><span class="actv-b"><span class="actv-t">' + esc(a.text) + '</span>' +
          '<span class="actv-m">' + (a.assignee ? '<span class="who">' + esc(a.assignee) + '님</span>' : '<span class="who none">담당 미정</span>') +
          (a.due ? '<span class="due">~' + esc(shortDue(a.due)) + '</span>' : '') + '</span></span></div>';
      }).join('') + '</div>' : '<div class="muted small">없음</div>');
    h += '<div class="aiprev-h">다음 회의 안건 · 미결 ' + (d.nextAgenda || []).length + '</div>' +
      ((d.nextAgenda || []).length ? '<ul class="list dot">' + d.nextAgenda.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<div class="muted small">없음</div>');
    h += '</div>';
    return h;
  }

  function runAi() {
    if (state.aiBusy) return;
    syncStatic(); readDyn();
    var r = state.rec;
    var raw = String(r.rawText || '').trim();
    if (raw.length < 10) {
      toast('원문을 먼저 붙여넣거나 음성 받아쓰기로 입력해 주세요.');
      var ta = $('mtgRaw'); if (ta) ta.focus();
      return;
    }
    state.aiBusy = true;
    var btn = $('aiBtn'), note = $('aiNote');
    if (btn) { btn.disabled = true; btn.textContent = '✨ 정리 중…'; }
    if (note) note.textContent = 'Gemini가 원문을 정리하고 있습니다… (십여 초 걸릴 수 있어요)';
    api('meeting_ai_summarize', {
      rawText: r.rawText, title: r.title, meetingDate: r.date, meetingTime: r.time, type: r.type,
      attendees: JSON.stringify(r.attendees || [])
    }).then(function (d) {
      state.aiBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = '✨ AI 자동 정리'; }
      if (!d) return;
      if (note) note.textContent = 'AI 정리 완료 · ' + (d.model || 'gemini') + (d.truncated ? ' · 원문이 길어 앞부분만 분석' : '') + ' — 내용을 확인하고 저장하세요.';
      applyAiPrompt(d);
    }).catch(function (e) {
      state.aiBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = '✨ AI 자동 정리'; }
      var msg = (e && e.message) || 'AI 정리에 실패했습니다.';
      if (note) note.textContent = '⚠ ' + msg + ' — 적어 둔 내용은 그대로예요. 직접 입력해도 됩니다.';
      toast(msg, 'err');
    });
  }

  function applyAiPrompt(d) {
    var r = state.rec;
    readDyn();
    var hasManual = !!(String(r.summary || '').trim() || (r.decisions || []).join('').trim() ||
      (r.actions || []).some(function (a) { return String(a.text || '').trim(); }) || (r.nextAgenda || []).join('').trim());
    if (!hasManual) {
      applyAi(d, true);
      toast('AI가 요약·결정·할 일을 채웠습니다 — 내용을 확인하고 저장하세요.', 'ok');
      return;
    }
    var html = '<h3>✨ AI 자동 정리 결과</h3>' + aiPreviewHtml(d) +
      '<div class="muted small" style="margin-top:8px">이미 적어 둔 내용이 있어요. 어떻게 반영할까요?</div>' +
      '<div class="mfoot" style="flex-wrap:wrap"><button type="button" class="btn btn-lime btn-sm" id="aiMerge">빈 칸만 채우기</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="aiReplace">전부 바꾸기</button></div>' +
      '<div class="mfoot"><button type="button" class="btn btn-ghost btn-sm" data-close="1">취소</button></div>';
    openModal(html);
    $('aiMerge').onclick = function () { closeModal(); applyAi(d, false); toast('빈 칸을 AI 결과로 채웠습니다', 'ok'); };
    $('aiReplace').onclick = function () { closeModal(); applyAi(d, true); toast('AI 결과로 바꿨습니다', 'ok'); };
  }

  function applyAi(d, replace) {
    var r = state.rec;
    if (!r) return;
    if (replace) {
      r.summary = d.summary || '';
      r.decisions = (d.decisions || []).slice();
      var pool = [];
      r.actions = (d.actions || []).map(function (a) { var n = normAction(a); n.id = nextAid(pool); pool.push(n); return n; });
      r.nextAgenda = (d.nextAgenda || []).slice();
    } else {
      if (!String(r.summary || '').trim() && d.summary) r.summary = d.summary;
      (d.decisions || []).forEach(function (x) { if (x && r.decisions.indexOf(x) < 0) r.decisions.push(x); });
      (d.actions || []).forEach(function (a) {
        var na = normAction(a);
        var dup = (r.actions || []).some(function (x) { return x.text === na.text; });
        if (!dup) { na.id = nextAid(r.actions); r.actions.push(na); }
      });
      (d.nextAgenda || []).forEach(function (x) { if (x && r.nextAgenda.indexOf(x) < 0) r.nextAgenda.push(x); });
    }
    paintDyn();
  }

  /* ------------------------------------------------------------------ */
  /* 저장 · 삭제                                                         */
  /* ------------------------------------------------------------------ */
  function saveMeeting(status) {
    if (state.saving) return;
    syncStatic(); readDyn();
    var r = state.rec;
    if (!r) return;
    var title = String(r.title || '').replace(/\s+/g, ' ').trim();
    if (!title) { toast('회의 제목을 입력해 주세요.', 'err'); var ti = $('mtgTitle'); if (ti) ti.focus(); return; }
    if (!r.date) { toast('회의 날짜를 입력해 주세요.', 'err'); return; }
    if (String(r.rawText || '').length > RAW_MAX) { toast('원문이 45,000자를 넘습니다 — 나눠서 저장해 주세요.', 'err'); return; }
    state.saving = true;
    var btns = ['mtgSaveDraft', 'mtgSaveShare', 'mtgSaveKeep'].map($).filter(Boolean);
    btns.forEach(function (b) { b.disabled = true; });
    var payload = {
      id: r.id || '', title: title, meetingDate: r.date, meetingTime: r.time || '',
      type: r.type, visibility: r.visibility, location: r.location || '',
      attendees: JSON.stringify(r.attendees || []),
      rawText: r.rawText || '', summary: r.summary || '',
      decisions: JSON.stringify((r.decisions || []).filter(function (x) { return String(x || '').trim(); })),
      actions: JSON.stringify((r.actions || []).filter(function (a) { return String(a.text || '').trim(); })),
      nextAgenda: JSON.stringify((r.nextAgenda || []).filter(function (x) { return String(x || '').trim(); })),
      status: status || r.status || '초안'
    };
    setSync('syncing', '저장 중…');
    api('meeting_save', payload).then(function (d) {
      state.saving = false;
      if (!d || !d.meeting) { btns.forEach(function (b) { b.disabled = false; }); return; }
      setSync('ok', '시트 동기화됨 · ' + nowHM());
      var m = fromServer(d.meeting);
      m.canEdit = true; m.canDelete = true;
      state.rec = m;
      state.list = null;   // 목록은 돌아갈 때 새로 불러온다
      state.actFilter = 'all';
      state.justId = m.id;
      stopSpeech();
      toast(d.created ? '회의록을 만들었습니다' : '저장했습니다', 'ok');
      if (location.hash === '#/m/' + m.id) { paintView(); }
      else location.hash = '#/m/' + m.id;
    }).catch(function (e) {
      state.saving = false;
      btns.forEach(function (b) { b.disabled = false; });
      setSync('err', '저장 실패');
      toast((e && e.message) || '저장하지 못했습니다', 'err');
    });
  }

  function delMeeting() {
    var r = state.rec;
    if (!r || !r.id) return;
    if (!window.confirm('이 회의록을 삭제할까요?\n삭제한 회의록은 목록에서 사라집니다.')) return;
    api('meeting_delete', { id: r.id }).then(function (d) {
      if (!d) return;
      toast('삭제했습니다', 'ok');
      state.rec = null; state.list = null; state.justId = '';
      if (location.hash === '#/') render(); else location.hash = '#/';
    }).catch(function (e) { toast((e && e.message) || '삭제하지 못했습니다', 'err'); });
  }

  /* ------------------------------------------------------------------ */
  /* 공유 복사 · A4 인쇄 미리보기                                         */
  /* ------------------------------------------------------------------ */
  function shareText(r) {
    var L = [];
    L.push('[게코도니아 회의록] ' + (r.title || ''));
    L.push('일시: ' + whenLabel(r.date + ' ' + r.time) + (r.location ? ' · 장소: ' + r.location : '') + ' · 유형: ' + (r.type || '기타'));
    if ((r.attendees || []).length) L.push('참석: ' + r.attendees.map(function (a) { return a.name + '님'; }).join(', '));
    if (String(r.summary || '').trim()) { L.push(''); L.push('■ 핵심 요약'); L.push(String(r.summary).trim()); }
    if ((r.decisions || []).length) {
      L.push(''); L.push('■ 결정사항');
      r.decisions.forEach(function (x, i) { L.push((i + 1) + '. ' + x); });
    }
    if ((r.actions || []).length) {
      L.push(''); L.push('■ 할 일');
      r.actions.forEach(function (a) {
        L.push((a.done ? '☑ ' : '☐ ') + (a.assignee ? '[' + a.assignee + '님] ' : '') + a.text + (a.due ? ' (~' + shortDue(a.due) + ')' : ''));
      });
    }
    if ((r.nextAgenda || []).length) {
      L.push(''); L.push('■ 다음 회의 안건 · 미결');
      r.nextAgenda.forEach(function (x) { L.push('- ' + x); });
    }
    L.push(''); L.push('— 게코도니아 IN 펫코도니아 파충류센터 · 회의록');
    return L.join('\n');
  }
  function copyShare() {
    var r = state.rec;
    if (!r) return;
    var txt = shareText(r);
    copyText(txt).then(function () { toast('복사됨 — 카톡·슬랙에 붙여넣기 (' + txt.length + '자)', 'ok'); })
      .catch(function () { toast('복사하지 못했습니다', 'err'); });
  }

  function printHtml(r) {
    var vis = r.visibility || '전체 크루';
    var h = '<div class="mtg-paper" id="mtgPaper">';
    h += '<div class="mp-head"><div class="mp-brandwrap">' +
      '<div class="mp-brand"><img src="' + LOGO_BLACK + '" alt="GECKODONIA"><span>GECKODONIA · MEETING NOTES</span></div>' +
      '<h1>' + esc(r.title || '(제목 없음)') + '</h1>' +
      '<div class="mp-sub">' + esc(whenLabel(r.date + ' ' + r.time)) + ' · ' + esc(r.type || '기타') + (r.location ? ' · ' + esc(r.location) : '') + '</div>' +
      '</div><div class="mp-stamp"><b>GECKODONIA</b>' + (r.id ? esc(r.id) + '<br>' : '') + esc(r.status || '초안') + '</div></div>';
    h += '<table class="mp-meta"><tbody>' +
      '<tr><th>참석자</th><td>' + esc((r.attendees || []).map(function (a) { return a.name; }).join(', ') || '-') + '</td>' +
      '<th>공개 범위</th><td>' + esc(VIS_LABEL[vis] || vis) + '</td></tr>' +
      '<tr><th>작성자</th><td>' + esc(r.authorName || '-') + '</td><th>수정</th><td>' + esc(r.updatedAt ? stampKo(r.updatedAt) : '-') + '</td></tr>' +
      '</tbody></table>';
    if (String(r.summary || '').trim()) {
      h += '<div class="mp-sec"><h2>핵심 요약</h2><div class="mp-sum">' + esc(r.summary).replace(/\n/g, '<br>') + '</div></div>';
    }
    if ((r.decisions || []).length) {
      h += '<div class="mp-sec"><h2>결정사항</h2><ol>' + r.decisions.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol></div>';
    }
    if ((r.actions || []).length) {
      h += '<div class="mp-sec"><h2>액션 아이템 · 할 일</h2><table class="mp-act"><thead><tr>' +
        '<th style="width:22px">✓</th><th>내용</th><th style="width:72px">담당</th><th style="width:82px">기한</th></tr></thead><tbody>' +
        r.actions.map(function (a) {
          return '<tr><td>' + (a.done ? '☑' : '☐') + '</td><td>' + esc(a.text) + '</td><td>' + esc(a.assignee || '-') + '</td><td>' + esc(a.due || '-') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    if ((r.nextAgenda || []).length) {
      h += '<div class="mp-sec"><h2>다음 회의 안건 · 미결 사항</h2><ul>' + r.nextAgenda.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
    }
    if (String(r.rawText || '').trim()) {
      h += '<div class="mp-sec"><h2>원문</h2><pre class="mp-raw">' + esc(r.rawText) + '</pre></div>';
    }
    h += '<div class="mp-foot"><span>게코도니아 IN 펫코도니아 파충류센터 · 서울 강남구 언주로 627, 6층</span><span>' + (r.id ? esc(r.id) : '') + '</span></div>';
    h += '</div>';
    return h;
  }

  function setPageRule() {
    var st = document.getElementById('pageRule');
    if (!st) {
      st = document.createElement('style');
      st.id = 'pageRule';
      document.head.appendChild(st);
    }
    st.textContent = '@page{size:A4 portrait;margin:12mm}';
  }

  function printPreview() {
    var r = state.rec;
    if (!r) return;
    setPageRule();
    var root = $('printRoot');
    root.innerHTML = '<div class="pv-bar">' +
      '<b>🖨 A4 미리보기</b><span>A4 세로 · 여백 12mm · 배율 100% · 머리글/바닥글 끄기</span>' +
      '<button type="button" class="btn btn-lime btn-sm" id="pvPrint">인쇄하기</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="pvClose">닫기</button></div>' +
      '<div class="pv-paper-wrap">' + printHtml(r) + '</div>';
    document.body.classList.add('print-open');
    root.setAttribute('aria-hidden', 'false');
    $('pvPrint').onclick = function () { setPageRule(); try { window.print(); } catch (e) { toast('인쇄 창을 열지 못했습니다', 'err'); } };
    $('pvClose').onclick = closePrint;
  }
  function closePrint() {
    document.body.classList.remove('print-open');
    var root = $('printRoot');
    if (root) { root.innerHTML = ''; root.setAttribute('aria-hidden', 'true'); }
  }

  /* ------------------------------------------------------------------ */
  /* 모달                                                                */
  /* ------------------------------------------------------------------ */
  function openModal(html) {
    var root = $('modalRoot');
    root.innerHTML = '<div class="mbg" data-close="1"></div><div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    root.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = closeModal; });
  }
  function closeModal() {
    var root = $('modalRoot');
    if (root) root.innerHTML = '';
  }

  /* ------------------------------------------------------------------ */
  /* 부팅                                                                */
  /* ------------------------------------------------------------------ */
  function boot() {
    var tk = getToken();
    if (!tk) { showGate(''); return; }
    $('gate').hidden = false; $('app').hidden = true;
    var gm = $('gateMsg'); gm.hidden = false; gm.textContent = '크루 세션을 확인하는 중…';
    api('me', {}).then(function (d) {
      if (!d || !d.user) { showGate('로그인 정보를 확인하지 못했습니다.'); return; }
      state.user = d.user;
      startApp();
      return loadList().then(function () { render(); });
    }).catch(function (e) {
      var msg = String((e && e.message) || '');
      if (/로그인|만료|올바르지|정지|찾을 수/.test(msg)) {
        try { localStorage.removeItem(LS_TOKEN); } catch (er) {}
        showGate(msg + (/(만료|올바르지|찾을 수)/.test(msg) ? ' 크루 포털에서 다시 로그인해 주세요.' : ''));
        return;
      }
      showGate(msg || '크루 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    });
  }

  window.addEventListener('hashchange', function () {
    if (state.user) render();
  });
  document.addEventListener('keydown', function (e) {
    if (e && e.key === 'Escape') { closeModal(); if (document.body.classList.contains('print-open')) closePrint(); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 테스트용 노출 (QA 스크립트 전용) */
  window.__GD_MEETINGS = {
    state: state, render: render, shareText: shareText, printHtml: printHtml
  };
})();
