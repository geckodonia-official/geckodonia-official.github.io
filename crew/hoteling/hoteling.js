/* =====================================================================
   GECKODONIA HOTELING — 파충류 호텔링 3종 통합 모듈
   비어디드래곤 · 레오파드게코 · 크레스티드게코
   저장: 브라우저 localStorage (gd_hotel_v1) = 즉시 로딩 캐시 + 오프라인 백업
         크루 로그인 상태에서는 Apps Script·구글 시트(호텔링기록/호텔링서명/
         호텔링데이터)와 실시간 동기화(hoteling_list·hoteling_save·hoteling_delete).
   로그인: 크루 포털(/crew/)과 같은 출처의 gd_staff_token
   ===================================================================== */
(function () {
  'use strict';

  var SP = window.GD_HOTEL_SPECIES;
  var CM = window.GD_HOTEL_COMMON;
  var ORDER = window.GD_HOTEL_ORDER;

  var API_URL = 'https://script.google.com/macros/s/AKfycbzb0_fnjz4Fcpl5BJ1Y1wG7Ye_rc3t-gDMgvoDoG4-oMtSLp6z_xmljcHOgcdAto6ZHNQ/exec';
  var LS_TOKEN = 'gd_staff_token';
  var LS_STORE = 'gd_hotel_v1';
  var LS_UI = 'gd_hotel_ui';
  var LS_META = 'gd_hotel_meta_v1';      // 건별 동기화 상태 { id: { serverAt, pending } }
  var LS_DEL = 'gd_hotel_del_v1';        // 서버에 아직 못 보낸 삭제 대기 id 목록
  var STORE_VER = 1;
  var SYNC_DEBOUNCE = 950;               // 저장·입력 디바운스(ms) → hoteling_save

  var CENTER_DEFAULT = {
    brand: 'GECKODONIA IN 펫코도니아 파충류센터',
    corp: '(주)게코도니아',
    address: '서울특별시 강남구 언주로 627, 6층 (논현동)',
    phone: '',
    permitNo: '',
    permitExempt: false
  };

  var INQUIRY_URL = 'https://geckodonia-official.github.io/hoteling/';
  var VIEW_BASE = 'https://geckodonia-official.github.io/hoteling/view/?t=';
  var EXT_QUICK = [1, 2, 3, 7];

  var STATUS_META = {
    inquiry:  { label: '문의접수', cls: 'inquiry' },
    reserved: { label: '예약', cls: 'reserved' },
    free:     { label: '무료입실', cls: 'free' },
    in:       { label: '입실 중', cls: 'stay' },
    due:      { label: '퇴실예정', cls: 'due' },
    done:     { label: '완료', cls: 'done' }
  };
  var STATUS_ORDER = ['inquiry', 'free', 'in', 'due', 'reserved', 'done'];

  var state = {
    user: null, localMode: false, store: null,
    tab: 'list', selectedId: '', careDate: '', envSpecies: 'bearded',
    spFilter: 'all', stFilter: 'all',
    saveTimer: null, busySaving: false, lastSavedAt: 0,
    syncMeta: {}, pendingDel: [], syncing: false, saving: false, saveAgain: false,
    syncQueued: false, lastSyncAt: 0, syncErr: '', syncPromise: null, syncKind: '', syncText: '', gen: 0, deleting: false,
    photos: [], photoData: {}, photoLoading: {}, photoCat: 'status', photoCaption: '', photoUploading: false,
    printStool: false
  };
  var srvTimer = null, retryTimer = null;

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
  function parseYMD(s) {
    if (!s) return null;
    var p = String(s).split('-'); if (p.length < 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]); return isNaN(d.getTime()) ? null : d;
  }
  function ymdOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function addDays(s, n) { var d = parseYMD(s); if (!d) return ''; d.setDate(d.getDate() + n); return ymdOf(d); }
  function diffDays(a, b) {
    var da = parseYMD(a), db = parseYMD(b); if (!da || !db) return 0;
    var ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    var ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ub - ua) / 86400000);
  }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function fmtKo(s) { var d = parseYMD(s); if (!d) return ''; return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DOW[d.getDay()] + ')'; }
  function fmtMD(s) { var d = parseYMD(s); if (!d) return ''; return (d.getMonth() + 1) + '. ' + d.getDate() + '. (' + DOW[d.getDay()] + ')'; }
  function fmtSl(s) { var d = parseYMD(s); if (!d) return ''; return pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()); }
  function fmtSlDow(s) { var d = parseYMD(s); if (!d) return ''; return pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + '(' + DOW[d.getDay()] + ')'; }
  function fmtN(n) { if (n === '' || n == null || isNaN(Number(n))) return ''; return Number(n).toLocaleString('ko-KR'); }
  function fmtWon(n) { var t = fmtN(n); return t === '' ? '' : t + '원'; }
  function digits(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function dtText(d, t) { var a = d ? fmtKo(d) : ''; if (t) a += ' ' + t; else if (d) a += ' 시 분'; return a; }

  function getP(obj, path) {
    var a = String(path).split('.'), o = obj;
    for (var i = 0; i < a.length; i++) { if (o == null) return undefined; o = o[a[i]]; }
    return o;
  }
  function setP(obj, path, val) {
    var a = String(path).split('.'), o = obj;
    for (var i = 0; i < a.length - 1; i++) {
      var k = a[i];
      if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(a[i + 1]) ? [] : {};
      o = o[k];
    }
    o[a[a.length - 1]] = val;
  }
  function uid() { return 'ht' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function copyObj(o) { return JSON.parse(JSON.stringify(o)); }

  /* 다시 그리기 세대 번호 — DOM 에서 떨어져 나간 옛 입력칸의 뒤늦은 input/change 이벤트를 무시한다 */
  function bumpGen() { state.gen = (state.gen || 0) + 1; return state.gen; }
  function tagGen(el) { if (el && el.setAttribute) el.setAttribute('data-gen', String(state.gen)); }
  function isStaleTarget(t) {
    var host = (t && t.closest) ? t.closest('[data-gen]') : null;
    return !host || host.getAttribute('data-gen') !== String(state.gen);
  }

  var toastTimer = null;
  function toast(msg, kind) {
    var t = $('toast'); if (!t) return;
    t.textContent = msg; t.className = 'toast on ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast ' + (kind || ''); }, kind === 'err' ? 3600 : 2400);
  }

  /* ------------------------------------------------------------------ */
  /* 모델                                                                */
  /* ------------------------------------------------------------------ */
  function spOf(b) { return (b && SP[b.species]) || SP.bearded; }
  function svcOf(b) { return (b && b.stay && b.stay.service) === 'special' ? 'special' : 'general'; }
  function svcName(s) {
    var k = s === 'special' ? 'special' : 'general';
    return (CM.rateLabel && CM.rateLabel[k] && CM.rateLabel[k].name) || (k === 'special' ? '케어호텔링' : '일반호텔링');
  }
  function sizeLabelOfSp(sp) {
    var sz = (sp && sp.size) || 'large';
    return (CM.sizeLabel && CM.sizeLabel[sz]) || (sz === 'small' ? '소형' : '대형');
  }
  function defaultHost() { return copyObj(CENTER_DEFAULT); }
  function newId() { return uid(); }

  function createBooking(o) {
    o = o || {};
    var species = SP[o.species] ? o.species : 'bearded';
    var sp = SP[species];
    var b = {
      id: newId(), species: species, closed: false, closedAt: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      guardian: { name: '', phone: '' },
      pet: { name: '', breed: '', age: '', ageUnit: sp.ageDefaultUnit || '세', morph: '', sex: '', weight: '', notes: '', tail: '', grip: '' },
      stay: { checkinDate: '', checkinTime: '', checkoutDate: '', checkoutTime: '', billingStartDate: '', billingStartTime: '', checkMode: 'free', service: 'general', room: '', staff: '' },
      contract: {
        host: defaultHost(),
        payment: { status: 'before', paidDate: '', staff: '' },
        overPolicy: '', extraAgree: '',
        intake: {
          lastMealDate: '', lastMealTime: '', lastPoopDate: '', lastPoopTime: '',
          health: '', symptom: '',
          food: '', lightHours: '', tempBask: '', tempCool: '',
          foodKind: '', per: '', perWeek: '', suppName: '', suppNote: '', warmTemp: '', coolTemp: '', humidHide: '',
          formulaName: '', formulaRatio: '', feedAmount: '', feedWeek: '', liveFood: '', dayTemp: '', nightTemp: '', humidity: '', mistNote: '',
          bring: ''
        },
        emergency: { hospital: '', limit: '' },
        sign: { date: todayStr(), guardianSign: '', handlerName: '', handlerSign: '', actualOutDate: '', actualOutTime: '', receiverName: '', receiverSign: '', totalOverride: '' }
      },
      plan: {
        stage: '', dailyRules: '',
        checkin: { lastMealDate: '', lastMealTime: '', lastPoopDate: '', lastPoopTime: '', diet: '', supplement: '', look: '', bring: '' },
        days: {}, summary: {},
        envSet: { on: '', off: '', dayCond: '', nightCond: '', adjust: '' },
        out: { hospital: '', hospitalPhone: '', lastMealDate: '', lastMealTime: '', nextMealDate: '', nextMealTime: '', checks: [], note: '', date: '', time: '', receiver: '', staff: '' }
      },
      care: {}
    };
    if (o.guardian) Object.keys(o.guardian).forEach(function (k) { b.guardian[k] = o.guardian[k]; });
    if (o.pet) Object.keys(o.pet).forEach(function (k) { b.pet[k] = o.pet[k]; });
    if (o.stay) Object.keys(o.stay).forEach(function (k) { b.stay[k] = o.stay[k]; });
    ensureBooking(b);
    return b;
  }

  function billingStart(b) {
    var s = b.stay || {};
    if (s.billingStartDate) return s.billingStartDate;
    if (!s.checkinDate) return '';
    return addDays(s.checkinDate, s.checkMode === 'same' ? 0 : 1);
  }
  function billingDays(b) {
    var bs = billingStart(b), co = b.stay && b.stay.checkoutDate;
    if (!bs || !co) return 0;
    var d = diffDays(bs, co) + 1;   /* 과금 시작일 ~ 퇴실일 양끝 포함(퇴실일 포함 과금) */
    return d > 0 ? d : 0;
  }
  /* 선결제 종료일 = 퇴실일 전날(checkOut - 1일). 과금 시작일 = 퇴실일인 당일 건은 퇴실일 그대로 */
  function prepaidEndOf(b) {
    var bs = billingStart(b), co = (b.stay && b.stay.checkoutDate) || '';
    if (!co) return '';
    return (bs && co > bs) ? addDays(co, -1) : co;
  }
  function rateOf(b) { var sp = spOf(b); return sp.rates[(b.stay && b.stay.service) === 'special' ? 'special' : 'general']; }
  function prepaidFixedOf(b) {
    var v = b && b.contract && b.contract.payment && b.contract.payment.prepaidAmount;
    if (v === '' || v == null) return null;
    var d = digits(v);
    return d === '' ? null : Number(d);
  }
  function prepaidOf(b) { var fx = prepaidFixedOf(b); if (fx !== null) return fx; return billingDays(b) * rateOf(b); }
  function extList(b) { return (b && Array.isArray(b.extensions)) ? b.extensions : []; }
  function extAddedDays(b) { return extList(b).reduce(function (n, x) { return n + (Number(x && x.addedDays) || 0); }, 0); }
  function extAddedFee(b) { return extList(b).reduce(function (n, x) { return n + (Number(x && x.addedFee) || 0); }, 0); }
  function canExtend(b) { return !!(b && !b.closed && !b.inquiry && b.stay && b.stay.checkinDate && b.stay.checkoutDate); }
  function totalDaysOf(b) {
    var bs = billingStart(b), out = (b.contract && b.contract.sign && b.contract.sign.actualOutDate) || b.stay.checkoutDate;
    if (!bs || !out) return billingDays(b);
    var n = diffDays(bs, out) + 1;   /* 퇴실일 포함 */
    return n > 0 ? n : 0;
  }
  function totalFeeOf(b) {
    var ov = b.contract && b.contract.sign && b.contract.sign.totalOverride;
    var d = digits(ov);
    if (d !== '') return Number(d);
    return totalDaysOf(b) * rateOf(b);
  }
  function settleOf(b) {
    var diff = totalFeeOf(b) - prepaidOf(b);
    return { diff: diff, kind: diff > 0 ? 'add' : diff < 0 ? 'refund' : 'none' };
  }

  function careDays(b) {
    var out = [], s = b.stay || {};
    if (!s.checkinDate || !s.checkoutDate) return out;
    var cs = s.checkinDate, co = s.checkoutDate, bs = billingStart(b), n = 0;
    var d = cs, guard = 0;
    while (d && d <= co && guard < 130) {
      var role, label, dayNo = 0;
      if (d === co && co !== cs) { role = 'checkout'; label = '퇴실'; }
      else if (bs && d < bs) { role = 'free'; label = '무료 입실'; }
      else { n = diffDays(bs, d) + 1; role = 'day'; label = n + '일차'; dayNo = n; }
      out.push({ date: d, role: role, label: label, dayNo: dayNo, idx: guard + 1 });
      d = addDays(d, 1); guard++;
    }
    return out;
  }
  function billingDayDates(b) {
    var n = billingDays(b), bs = billingStart(b), out = [];
    for (var i = 1; i <= n; i++) out.push({ i: i, date: addDays(bs, i - 1) });
    return out;
  }
  function statusOf(b) {
    if (b.closed) return 'done';
    if (b.inquiry) return 'inquiry';
    var s = b.stay || {}; if (!s.checkinDate || !s.checkoutDate) return 'reserved';
    var t = todayStr();
    if (t < s.checkinDate) return 'reserved';
    if (t >= s.checkoutDate) return 'due';
    var bs = billingStart(b);
    if (bs && t < bs) return 'free';
    return 'in';
  }
  function statusLabel(b) { return STATUS_META[statusOf(b)].label; }

  function dayTemplate(b, i) {
    var sp = spOf(b), arr = sp.plan.days, src = arr[i - 1];
    if (src) return { tag: src.tag, feed: src.feed, check: src.check };
    return {
      tag: i + '일차 · 평소 일정 유지',
      feed: '보호자와 합의한 평소 식단과 급여 주기를 유지합니다.',
      check: '첫날과 식욕, 활동, 배변을 비교하고 특이사항을 보호자에게 알립니다.'
    };
  }
  function dayPlanDefault(b, role, dayNo) {
    var dp = spOf(b).care.dayPlans;
    if (role === 'free') return dp.checkin;
    if (role === 'checkout') return dp.checkout;
    if (dayNo === 1) return dp.day1;
    if (dayNo === 2) return dp.day2;
    return dp.day3;
  }

  function ensureCareDay(b, date, role, label, dayNo) {
    if (b.care[date]) return;
    var sp = spOf(b);
    var obsDefaults = {};
    sp.care.observe.forEach(function (o) { obsDefaults[o.key] = o.type === 'multi' ? [] : ''; });
    var staffName = (state.user && state.user.name) || '';
    b.care[date] = {
      plan: dayPlanDefault(b, role, dayNo),
      room: b.stay.room || '', staff: b.stay.staff || '',
      env: { rows: [{ time: '', by: '' }, { time: '', by: '' }, { time: '', by: '' }], uvb: '', uvi: '', hide: '', light: '', mistTime: '', mistCount: '', mist: [] },
      feed: {
        time: '', status: '', reason: '',
        vegKind: '', vegOffered: '', vegEaten: '', vegUnknown: false,
        insectKind: '', insectMethod: '', insectGiven: '', insectEaten: '', insectReturned: '', insectReturnTime: '', insectNone: false,
        formulaName: '', formulaRatio: '', formulaOffered: '', formulaEaten: '', traceOnly: false, unknown: false, leftoverTime: '',
        supp: '', suppNone: false, waterTime: '', waterObs: false, waterUnknown: false, dishWash: false, leftoverRemove: false
      },
      health: Object.assign({
        poopSeen: false, poopTime: '', poopMissed: false, poopLastDate: '', poopNote: '',
        vitality: '', molt: '', close: []
      }, obsDefaults),
      handover: { finding: '', issueTime: '', issueNote: '', notifyTime: '', notifyVia: [], notifyNote: '', nextFeed: '', recheckTime: '', passNote: '', recorder: staffName, receiver: '', passTime: '' }
    };
  }

  function ensureBooking(b) {
    if (!b.contract) b.contract = {};
    if (!b.contract.host) b.contract.host = defaultHost();
    if (!b.contract.payment) b.contract.payment = { status: 'before', paidDate: '', staff: '' };
    if (!b.contract.intake) b.contract.intake = {};
    if (!b.contract.emergency) b.contract.emergency = { hospital: '', limit: '' };
    if (!b.contract.sign) b.contract.sign = { date: todayStr() };
    if (!b.plan) b.plan = {};
    var p = b.plan;
    if (!p.checkin) p.checkin = {};
    if (!p.envSet) p.envSet = {};
    if (!p.out) p.out = { checks: [] };
    if (!Array.isArray(p.out.checks)) p.out.checks = [];
    if (!p.days) p.days = {};
    if (!p.summary) p.summary = {};
    if (!p.dailyRules) p.dailyRules = CM.dailyRules;
    if (!b.care) b.care = {};

    var s = b.stay;
    if (!s.checkMode) s.checkMode = (s.freeEarly === false ? 'same' : 'free');
    if (!s.billingStartDate && s.checkinDate) s.billingStartDate = addDays(s.checkinDate, s.checkMode === 'same' ? 0 : 1);
    if (!s.service) s.service = 'general';

    var n = billingDays(b);
    for (var i = 1; i <= n; i++) {
      if (!p.days[i]) p.days[i] = dayTemplate(b, i);
      if (!p.summary[i]) p.summary[i] = { meal: '', poop: '', act: '', env: '', contact: '' };
    }
    careDays(b).forEach(function (d) { ensureCareDay(b, d.date, d.role, d.label, d.dayNo); });
  }

  function careProgress(b, date) {
    var d = b.care && b.care[date]; if (!d) return 0;
    var n = 0, e = d.env || {}, f = d.feed || {}, h = d.health || {}, ho = d.handover || {};
    var rowFilled = (e.rows || []).some(function (r) { return r && (r.time || r.by || r.cool || r.solar || r.base || r.humid || r.warm || r.floor || r.act); });
    if (rowFilled || e.uvb || e.uvi || e.hide || e.light || e.mistTime) n++;
    if (f.time || f.status || f.vegKind || f.insectKind || f.insectMethod || f.formulaName || f.supp || f.waterTime) n++;
    if (h.poopSeen || h.poopMissed || h.poopNote || h.vitality || h.molt || (h.obsA && h.obsA.length) || h.obsB || (h.close && h.close.length)) n++;
    if (ho.finding || ho.issueNote || ho.notifyNote || ho.recorder || ho.passNote || (ho.notifyVia && ho.notifyVia.length)) n++;
    return n;
  }
  function bookingProgress(b) {
    var days = careDays(b), total = days.length * 4, done = 0;
    days.forEach(function (d) { done += careProgress(b, d.date); });
    return { done: done, total: total, days: days };
  }

  /* ------------------------------------------------------------------ */
  /* 저장 / 불러오기 / 시드                                              */
  /* ------------------------------------------------------------------ */
  function loadStore() {
    try {
      var raw = localStorage.getItem(LS_STORE);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.bookings)) { state.store = s; state.store.bookings.forEach(ensureBooking); return; }
      }
    } catch (e) {}
    state.store = null;
  }
  function seedStore() {
    var b = createBooking({
      species: 'bearded',
      stay: { checkinDate: '2026-12-26', checkoutDate: '2026-12-30', checkMode: 'free', billingStartDate: '2026-12-27', service: 'general' }
    });
    b.contract.sign.date = '2026-12-26';
    b.seed = 'hoteling-20261226-bearded';
    state.store = { v: STORE_VER, createdAt: new Date().toISOString(), bookings: [b] };
    writeStoreNow();
  }
  function writeStoreNow() {
    try {
      localStorage.setItem(LS_STORE, JSON.stringify(state.store));
      state.lastSavedAt = Date.now();
      setSaveSt('ok', '저장됨');
      return true;
    } catch (e) {
      setSaveSt('err', '저장 실패');
      toast('브라우저 저장 공간에 기록하지 못했습니다. JSON 백업을 받아 두세요.', 'err');
      return false;
    }
  }
  function saveSoon() {
    if (state.saveTimer) clearTimeout(state.saveTimer);
    setSaveSt('', '저장 중…');
    state.saveTimer = setTimeout(function () {
      state.saveTimer = null;
      var b = cur();
      if (b) { b.updatedAt = new Date().toISOString(); markPending(b.id); }
      writeStoreNow();
      if (b) scheduleServerSave();
    }, 260);
  }
  function setSaveSt(kind, text) {
    var el = $('saveSt'); if (!el) return;
    el.className = 'save-st ' + (kind || '');
    el.lastChild.textContent = text;
  }
  function saveUI() {
    try { localStorage.setItem(LS_UI, JSON.stringify({ tab: state.tab, selectedId: state.selectedId, envSpecies: state.envSpecies, spFilter: state.spFilter, stFilter: state.stFilter })); } catch (e) {}
  }
  function loadUI() {
    try {
      var u = JSON.parse(localStorage.getItem(LS_UI) || '{}') || {};
      if (u.selectedId) state.selectedId = u.selectedId;
      if (u.envSpecies && SP[u.envSpecies]) state.envSpecies = u.envSpecies;
      if (u.spFilter) state.spFilter = u.spFilter;
      if (u.stFilter) state.stFilter = u.stFilter;
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* 구글 시트 실시간 동기화                                            */
  /*   - localStorage(gd_hotel_v1) = 즉시 로딩 캐시 + 오프라인 백업      */
  /*   - 로그인 상태: 진입 시 hoteling_list · 변경 시 디바운스 저장      */
  /*   - ↻ 새로고침 → 다른 기기·직원의 최신 수정 내용 즉시 반영         */
  /* ------------------------------------------------------------------ */
  function loadMeta() {
    try { state.syncMeta = JSON.parse(localStorage.getItem(LS_META) || '{}') || {}; } catch (e) { state.syncMeta = {}; }
    try { var d = JSON.parse(localStorage.getItem(LS_DEL) || '[]'); state.pendingDel = Array.isArray(d) ? d : []; } catch (e) { state.pendingDel = []; }
  }
  function saveMeta() {
    try { localStorage.setItem(LS_META, JSON.stringify(state.syncMeta)); } catch (e) {}
  }
  function savePendingDel() {
    try { localStorage.setItem(LS_DEL, JSON.stringify(state.pendingDel)); } catch (e) {}
  }
  function markPending(id) {
    var m = state.syncMeta[id] || {};
    m.pending = true;
    state.syncMeta[id] = m;
    saveMeta();
  }
  function findLocal(id) {
    var arr = state.store ? state.store.bookings : [];
    for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i];
    return null;
  }
  function replaceLocal(b) {
    var arr = state.store.bookings;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === b.id) { arr[i] = b; return; }
    arr.push(b);
  }
  function removeLocal(id) {
    state.store.bookings = state.store.bookings.filter(function (x) { return x.id !== id; });
  }
  function writeStoreQuiet() {
    try { localStorage.setItem(LS_STORE, JSON.stringify(state.store)); } catch (e) {}
  }

  function syncOn() { return !!(state.user && !state.localMode); }

  function relTime(ts) {
    var d = Date.now() - ts;
    if (!ts || d < 45000) return '방금';
    var m = Math.floor(d / 60000);
    if (m < 1) return '방금';
    if (m < 60) return m + '분 전';
    var h = Math.floor(m / 60);
    if (h < 24) return h + '시간 전';
    return Math.floor(h / 24) + '일 전';
  }
  function setSyncSt(kind, text) {
    state.syncKind = kind; state.syncText = text;
    var el = $('syncSt'); if (!el) return;
    el.className = 'sync-st ' + (kind || '');
    el.lastChild.textContent = text;
    var bar = $('syncBar'); if (bar) bar.setAttribute('data-kind', kind || '');
  }
  function refreshSyncBadge() {
    if (!syncOn()) { setSyncSt('offline', '오프라인(기기 저장)'); return; }
    if (state.syncing || state.saving || state.deleting || state.saveTimer || srvTimer) { setSyncSt('syncing', '동기화 중…'); return; }
    if (state.syncErr === 'auth') { setSyncSt('err', '로그인 만료 · 다시 로그인'); return; }
    if (state.syncErr || state.pendingDel.length) { setSyncSt('err', '동기화 실패 · 다시 시도'); return; }
    if (state.lastSyncAt) setSyncSt('synced', '시트 동기화됨 · ' + relTime(state.lastSyncAt));
    else setSyncSt('syncing', '동기화 중…');
  }

  function apiPost(payload, timeoutMs) {
    return new Promise(function (resolve) {
      var done = false;
      function fin(r) { if (!done) { done = true; resolve(r); } }
      var to = setTimeout(function () { fin({ ok: false, net: true, error: 'timeout' }); }, timeoutMs || 20000);
      fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' })
        .then(function (r) { return r.text(); })
        .then(function (t) { clearTimeout(to); try { fin(JSON.parse(t)); } catch (e) { fin({ ok: false, net: true, error: 'parse' }); } })
        .catch(function () { clearTimeout(to); fin({ ok: false, net: true, error: 'net' }); });
    });
  }
  function handleAuthLost(msg) {
    state.syncErr = 'auth';
    setSyncSt('err', '로그인 만료 · 다시 로그인');
    toast('크루 로그인이 만료되었습니다. 이 기기 저장분은 그대로 유지돼요.', 'err');
  }

  /* 전자서명 캔버스 dataURL → 시트 셀(50,000자) 한도 안으로 축소 */
  function shrinkSig(dataUrl) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.indexOf('data:image/') !== 0 || dataUrl.length <= 14000) { resolve(dataUrl || ''); return; }
      try {
        var img = new Image();
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            if (!w || !h) { resolve(dataUrl); return; }
            var scale = Math.min(1, 560 / w);
            var c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
            var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
            var out = '';
            try { out = c.toDataURL('image/webp', 0.82); } catch (e) { out = ''; }
            if (!out || out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/png');
            if (out.length > 44000) {
              c.width = Math.max(1, Math.round(c.width * 0.62)); c.height = Math.max(1, Math.round(c.height * 0.62));
              ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, c.width, c.height);
              out = c.toDataURL('image/webp', 0.78);
              if (!out || out.indexOf('data:image/webp') !== 0) out = c.toDataURL('image/png');
            }
            resolve(out || dataUrl);
          } catch (e) { resolve(dataUrl); }
        };
        img.onerror = function () { resolve(dataUrl); };
        img.src = dataUrl;
      } catch (e) { resolve(dataUrl); }
    });
  }
  function buildUploadBooking(b) {
    var clone = JSON.parse(JSON.stringify(b));
    if (!clone.contract) clone.contract = {};
    if (!clone.contract.sign) clone.contract.sign = {};
    var sig = clone.contract.sign;
    var keys = ['guardianSign', 'handlerSign', 'receiverSign'];
    return Promise.all(keys.map(function (k) { return shrinkSig(sig[k] || ''); })).then(function (arr) {
      for (var i = 0; i < keys.length; i++) sig[keys[i]] = arr[i];
      return clone;
    });
  }

  function scheduleServerSave() {
    if (!syncOn()) { refreshSyncBadge(); return; }
    if (srvTimer) clearTimeout(srvTimer);
    setSyncSt('syncing', '동기화 중…');
    srvTimer = setTimeout(function () { srvTimer = null; flushPending(); }, SYNC_DEBOUNCE);
  }

  function flushPending(force) {
    if (!syncOn()) { refreshSyncBadge(); return Promise.resolve({ ok: false, offline: true }); }
    if (state.saving) { state.saveAgain = true; return state.savingPromise || Promise.resolve(); }
    var ids = Object.keys(state.syncMeta).filter(function (id) { return state.syncMeta[id] && state.syncMeta[id].pending && findLocal(id); });
    if (!ids.length) { refreshSyncBadge(); return Promise.resolve({ ok: true }); }
    state.saving = true; state.syncErr = '';
    setSyncSt('syncing', '동기화 중…');
    var chain = Promise.resolve();
    ids.forEach(function (id) {
      chain = chain.then(function () { return saveOne(id, !!force); });
    });
    var p = chain.then(function () {
      state.saving = false;
      if (state.saveAgain) { state.saveAgain = false; state.savingPromise = flushPending(); return state.savingPromise; }
      var left = Object.keys(state.syncMeta).some(function (id) { return state.syncMeta[id] && state.syncMeta[id].pending && findLocal(id); });
      if (left) {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(function () { retryTimer = null; flushPending(); }, 5000);
        if (!state.syncErr) state.syncErr = 'retry';
      }
      refreshSyncBadge();
      return { ok: !left };
    });
    state.savingPromise = p;
    return p;
  }

  function saveOne(id, force) {
    if (!syncOn()) return Promise.resolve({ ok: false });
    var b = findLocal(id); if (!b) return Promise.resolve({ ok: false });
    var m = state.syncMeta[id] || {};
    var sentAt = b.updatedAt;
    return buildUploadBooking(b).then(function (booking) {
      return apiPost({ action: 'hoteling_save', token: getToken(), booking: booking, baseUpdatedAt: m.serverAt || '', force: !!force });
    }).then(function (res) {
      if (res && res.ok === true && res.item) {
        var it = res.item;
        var b2 = findLocal(id);
        var stillSame = b2 && b2.updatedAt === sentAt;
        state.syncMeta[id] = { serverAt: it.updatedAt, pending: !stillSame };
        saveMeta();
        if (b2 && stillSame) {
          b2.updatedAt = it.updatedAt;
          b2.updatedBy = it.updatedBy || (state.user && state.user.name) || '';
          writeStoreQuiet();
        } else { state.saveAgain = true; }
        state.lastSyncAt = Date.now();
        state.syncErr = '';
        return { ok: true, id: id };
      }
      if (res && res.code === 'conflict' && res.server) return resolveConflict(id, res.server, force);
      if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) {
        handleAuthLost(res.error);
        return { ok: false, id: id, error: res.error };
      }
      state.syncErr = (res && res.error) || 'network';
      return { ok: false, id: id, error: state.syncErr };
    });
  }

  function resolveConflict(id, serverItem, force) {
    if (force) return Promise.resolve({ ok: false, id: id });
    var sv = serverItem.booking || {};
    sv.id = id; ensureBooking(sv);
    var overwrite = false;
    try {
      overwrite = confirm('다른 기기·직원이 먼저 수정한 기록이 있습니다.\n\n[확인] 내 수정 내용으로 덮어쓰기\n[취소] 최신 내용 불러오기 (내 수정 내용 버림)');
    } catch (e) { overwrite = false; }
    if (overwrite) return saveOne(id, true);
    replaceLocal(sv);
    state.syncMeta[id] = { serverAt: serverItem.updatedAt, pending: false };
    saveMeta(); writeStoreQuiet();
    state.lastSyncAt = Date.now(); state.syncErr = '';
    renderAll();
    toast('최신 내용을 불러왔습니다.', 'ok');
    return Promise.resolve({ ok: true, id: id, adopted: true });
  }

  function flushDeletes() {
    if (!syncOn() || !state.pendingDel.length) return Promise.resolve(true);
    state.deleting = true;
    setSyncSt('syncing', '동기화 중…');
    var id = state.pendingDel[0];
    return apiPost({ action: 'hoteling_delete', token: getToken(), id: id }).then(function (res) {
      state.deleting = false;
      if (res && res.ok === true) {
        state.pendingDel = state.pendingDel.filter(function (x) { return x !== id; });
        savePendingDel();
        if (state.syncMeta[id] && !state.syncMeta[id].pending) { delete state.syncMeta[id]; saveMeta(); }
        state.lastSyncAt = Date.now(); state.syncErr = '';
        if (state.pendingDel.length) return flushDeletes();
        refreshSyncBadge();
        return true;
      }
      if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) { handleAuthLost(res.error); return false; }
      state.syncErr = (res && res.error) || 'network';
      refreshSyncBadge();
      return false;
    });
  }

  function mergeServer_(res) {
    return new Promise(function (resolve) {
      var items = res.items || [];
      var deletedIds = res.deletedIds || [];
      var localArr = state.store.bookings;
      var serverById = {}; items.forEach(function (it) { serverById[it.id] = it; });
      var deletedSet = {}; deletedIds.forEach(function (id) { deletedSet[id] = true; });
      var changed = false, uploads = [];

      /* 1) 다른 기기·직원이 삭제한 기록 정리 */
      deletedIds.forEach(function (id) {
        if (state.pendingDel.indexOf(id) >= 0) return;
        if (findLocal(id)) {
          removeLocal(id);
          if (state.selectedId === id) { state.selectedId = ''; pickDefaultBooking(); }
          changed = true;
        }
        if (state.syncMeta[id] && !state.syncMeta[id].pending) { delete state.syncMeta[id]; saveMeta(); }
      });

      /* 2) 서버 기록 병합 */
      items.forEach(function (it) {
        var sv = it.booking || {};
        sv.id = it.id; if (!sv.species && it.species) sv.species = it.species;
        ensureBooking(sv);
        var m = state.syncMeta[it.id] || null;
        var loc = findLocal(it.id);
        if (!loc) {
          localArr.push(sv);
          state.syncMeta[it.id] = { serverAt: it.updatedAt, pending: false };
          changed = true;
        } else if (m && m.pending) {
          uploads.push(it.id);
        } else if (!m) {
          if (String(loc.updatedAt || '') >= String(it.updatedAt || '')) {
            state.syncMeta[it.id] = { serverAt: it.updatedAt, pending: true };
            uploads.push(it.id);
          } else {
            replaceLocal(sv);
            state.syncMeta[it.id] = { serverAt: it.updatedAt, pending: false };
            changed = true;
          }
        } else if (m.serverAt !== it.updatedAt) {
          replaceLocal(sv);
          state.syncMeta[it.id] = { serverAt: it.updatedAt, pending: false };
          changed = true;
        } else if (String(loc.updatedAt || '') !== String(it.updatedAt || '')) {
          loc.updatedAt = it.updatedAt;
        }
      });

      /* 3) 이 기기에만 있는 기록(서버에 없음) → 시트로 자동 업로드 */
      localArr.slice().forEach(function (b) {
        if (serverById[b.id] || deletedSet[b.id]) return;
        var m = state.syncMeta[b.id];
        if (m && m.serverAt && !m.pending) {
          removeLocal(b.id);
          delete state.syncMeta[b.id];
          if (state.selectedId === b.id) { state.selectedId = ''; pickDefaultBooking(); }
          changed = true;
          return;
        }
        state.syncMeta[b.id] = { serverAt: (m && m.serverAt) || '', pending: true };
        uploads.push(b.id);
      });

      saveMeta();
      if (changed) writeStoreQuiet();
      var uploaded = 0;
      var chain = Promise.resolve();
      uploads.forEach(function (id) {
        chain = chain.then(function () { return saveOne(id, false).then(function (r) { if (r && r.ok) uploaded++; }); });
      });
      chain.then(function () {
        if (changed || uploaded) { saveUI(); pickDefaultBooking(); renderAll(); }
        resolve({ changed: changed, uploaded: uploaded });
      });
    });
  }

  function syncNow(opts) {
    opts = opts || {};
    if (!syncOn()) {
      refreshSyncBadge();
      if (opts.manual) toast('로그인 전에는 이 기기에만 저장됩니다.', 'err');
      return Promise.resolve({ ok: false, offline: true });
    }
    if (state.syncing) { state.syncQueued = true; return state.syncPromise || Promise.resolve({ ok: true }); }
    state.syncing = true; state.syncQueued = false;
    setSyncSt('syncing', '동기화 중…');
    var btn = $('syncBtn'); if (btn) btn.classList.add('spin');
    var p = flushDeletes().then(function () {
      return apiPost({ action: 'hoteling_list', token: getToken() });
    }).then(function (res) {
      if (!res || res.ok !== true) {
        state.syncing = false; if (btn) btn.classList.remove('spin');
        if (opts.initial) ensureLocalSeed_();
        if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) { handleAuthLost(res.error); return res; }
        state.syncErr = (res && res.error) || 'network';
        refreshSyncBadge();
        if (opts.manual) toast('시트 동기화에 실패했습니다. 이 기기 저장분은 그대로예요.', 'err');
        return res || { ok: false };
      }
      state.syncErr = '';
      return mergeServer_(res).then(function (info) {
        state.syncing = false; if (btn) btn.classList.remove('spin');
        state.lastSyncAt = Date.now();
        // 시트도 이 기기도 비어 있으면 오늘 날짜(12/26~12/30) 비어디드래곤 기본 건 1건을 시드해 시트에 올린다
        if (opts.initial && state.store && !state.store.bookings.length) {
          seedStore();
          var sb = state.store.bookings[0];
          if (sb) {
            state.selectedId = sb.id; state.envSpecies = sb.species;
            markPending(sb.id); saveUI(); renderAll();
            flushPending();
          }
        }
        refreshSyncBadge();
        loadPhotoMeta().then(function () { renderAll(); });
        if (info && info.uploaded && opts.initial) toast('이 기기의 호텔링 ' + info.uploaded + '건을 시트에 올렸습니다.', 'ok');
        else if (info && info.changed && !opts.initial) toast('시트에서 최신 내용을 불러왔습니다.', 'ok');
        else if (opts.manual) toast('시트 최신 상태입니다.', 'ok');
        if (state.syncQueued) { state.syncQueued = false; return syncNow(); }
        return { ok: true };
      });
    }).catch(function () {
      state.syncing = false; if (btn) btn.classList.remove('spin');
      if (opts.initial) ensureLocalSeed_();
      state.syncErr = 'network'; refreshSyncBadge();
      return { ok: false };
    });
    state.syncPromise = p;
    return p;
  }

  /** 시트에 연결하지 못했을 때(오프라인·로그인 만료) 빈 화면 대신 기기 로컬 기본 건을 띄운다 */
  function ensureLocalSeed_() {
    if (state.store && state.store.bookings.length) return;
    seedStore();
    var sb = state.store.bookings[0];
    if (sb) { state.selectedId = sb.id; state.envSpecies = sb.species; saveUI(); renderAll(); }
  }

  function cur() {
    if (!state.store) return null;
    var arr = state.store.bookings;
    for (var i = 0; i < arr.length; i++) if (arr[i].id === state.selectedId) return arr[i];
    return null;
  }
  function pickDefaultBooking() {
    if (cur()) return;
    var arr = state.store.bookings;
    if (!arr.length) { state.selectedId = ''; return; }
    var t = todayStr(), best = null, bestScore = -1;
    arr.forEach(function (b) {
      var st = statusOf(b), sc = st === 'inquiry' ? 6 : st === 'in' ? 5 : st === 'free' ? 4 : st === 'due' ? 3 : st === 'reserved' ? 2 : 1;
      if (sc > bestScore) { bestScore = sc; best = b; }
    });
    state.selectedId = best ? best.id : arr[0].id;
  }

  /* ------------------------------------------------------------------ */
  /* 인증(크루 포털 세션)                                                */
  /* ------------------------------------------------------------------ */
  function getToken() { try { return localStorage.getItem(LS_TOKEN) || ''; } catch (e) { return ''; } }
  function jsonpMe(token) {
    return new Promise(function (resolve) {
      var cb = 'gdhcb' + Math.random().toString(36).slice(2, 9);
      var s = document.createElement('script'), done = false;
      var to = setTimeout(function () { cleanup(); resolve({ ok: false, net: true, error: 'timeout' }); }, 8000);
      function cleanup() { done = true; clearTimeout(to); try { delete window[cb]; } catch (e) { window[cb] = undefined; } if (s.parentNode) s.parentNode.removeChild(s); }
      window[cb] = function (r) { cleanup(); resolve(r || { ok: false, net: true }); };
      s.onerror = function () { if (!done) { cleanup(); resolve({ ok: false, net: true, error: 'net' }); } };
      s.src = API_URL + '?callback=' + cb + '&action=me&token=' + encodeURIComponent(token) + '&_t=' + Date.now();
      document.body.appendChild(s);
    });
  }
  function apiMe(token) {
    return new Promise(function (resolve) {
      var done = false;
      function fin(r) { if (!done) { done = true; resolve(r); } }
      var to = setTimeout(function () { fin({ ok: false, net: true, error: 'timeout' }); }, 7000);
      fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'me', token: token }), redirect: 'follow' })
        .then(function (r) { return r.text(); })
        .then(function (t) { clearTimeout(to); try { fin(JSON.parse(t)); } catch (e) { fin({ ok: false, net: true, error: 'parse' }); } })
        .catch(function () { clearTimeout(to); jsonpMe(token).then(fin); });
    });
  }
  function showGate(msg) {
    $('gate').hidden = false; $('app').hidden = true;
    var m = $('gateMsg');
    if (msg) { m.hidden = false; m.textContent = msg; } else { m.hidden = true; }
  }
  function startApp() {
    $('gate').hidden = true; $('app').hidden = false;
    if (state.user) {
      $('whoBox').hidden = false;
      $('whoName').textContent = state.user.name || '';
      $('whoRole').textContent = state.user.role || '직원';
    } else {
      $('whoBox').hidden = true;
    }
    var bn = $('banner');
    if (!state.user) {
      bn.hidden = false;
      bn.innerHTML = state.localMode
        ? '<b>로그인 전</b> · 기록은 이 기기에만 저장됩니다. <a href="../" class="link-btn" style="font-size:12px">크루 포털에서 로그인</a>'
        : '';
    } else bn.hidden = true;

    if (!state.store) {
      // 로그인 상태에서는 시트(hoteling_list)를 먼저 받아 보고, 그래도 비었을 때만 시드를 만든다
      if (syncOn()) state.store = { v: STORE_VER, createdAt: new Date().toISOString(), bookings: [] };
      else seedStore();
    }
    pickDefaultBooking();
    if (!cur()) pickDefaultBooking();
    var b = cur();
    if (b && state.tab !== 'list' && state.tab !== 'env') {
      // 선택된 예약의 케어 날짜 보장
      ensureCareDate(b);
      if (!state.user && SP[b.species]) state.envSpecies = b.species;
    }
    renderAll();
    refreshSyncBadge();
  }

  function boot() {
    loadStore(); loadMeta(); loadUI();
    var tk = getToken();
    if (!tk) { showGate(''); return; }
    $('gate').hidden = false; $('app').hidden = true;
    var gm = $('gateMsg'); gm.hidden = false; gm.textContent = '크루 세션을 확인하는 중…';
    apiMe(tk).then(function (res) {
      if (res && res.ok === true && res.user) {
        state.user = res.user; state.localMode = false; startApp();
        syncNow({ initial: true });
        return;
      }
      var err = String((res && res.error) || '');
      if (res && !res.net && /로그인|만료|올바르지|정지|찾을 수/.test(err)) {
        try { localStorage.removeItem(LS_TOKEN); } catch (e) {}
        showGate(err + (/(만료|올바르지|찾을 수)/.test(err) ? ' 크루 포털에서 다시 로그인해 주세요.' : ''));
        return;
      }
      state.user = null; state.localMode = true; state.offline = true;
      startApp();
      toast('크루 서버에 연결하지 못해 이 기기에서만 저장합니다.', 'err');
    });
  }

  /* ------------------------------------------------------------------ */
  /* 입력 도우미 (렌더)                                                  */
  /* ------------------------------------------------------------------ */
  function cv(path) { var b = cur(); return b ? getP(b, path) : ''; }
  function sval(path) { var v = cv(path); return v == null ? '' : String(v); }
  function ti(path, ph, o) {
    o = o || {};
    return '<input class="in" data-b="' + path + '" type="' + (o.type || 'text') + '" value="' + esc(sval(path)) + '"' +
      (ph ? ' placeholder="' + esc(ph) + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') +
      (o.max ? ' maxlength="' + o.max + '"' : '') + (o.auto ? ' autocomplete="off"' : '') + '>';
  }
  function ta(path, ph, o) {
    o = o || {};
    return '<textarea class="in" data-b="' + path + '" rows="' + (o.rows || 2) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>' + esc(sval(path)) + '</textarea>';
  }
  function unitin(path, unit, ph, o) {
    o = o || {};
    return '<div class="inrow"><input class="in" data-b="' + path + '" value="' + esc(sval(path)) + '"' + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '><span class="unit">' + esc(unit) + '</span></div>';
  }
  function fld(label, inner, cls, hint) {
    return '<div class="fld' + (cls ? ' ' + cls : '') + '"><label>' + label + (hint ? ' <span class="hint">' + hint + '</span>' : '') + '</label>' + inner + '</div>';
  }
  function optList(options) { return (options || []).map(function (o) { return typeof o === 'string' ? { v: o, l: o } : o; }); }
  function choiceGroup(path, options, o) {
    o = o || {}; var v = cv(path);
    var items = optList(options);
    if (o.big) {
      return '<div class="opts" style="display:grid;gap:8px">' + items.map(function (x) {
        var on = v === x.v;
        return '<button type="button" class="opt-lg' + (on ? ' on' : '') + '" data-choice="' + path + '" data-val="' + esc(x.v) + '">' +
          '<span class="ot"><b>' + esc(x.l) + '</b><span>' + esc(x.desc || '') + '</span></span><span class="pr">' + esc(x.price || '') + '</span></button>';
      }).join('') + '</div>';
    }
    return '<div class="opts' + (o.tight ? ' tight' : '') + '">' + items.map(function (x) {
      return '<button type="button" class="opt' + (v === x.v ? ' on' : '') + '" data-choice="' + path + '" data-val="' + esc(x.v) + '">' + esc(x.l) + '</button>';
    }).join('') + '</div>';
  }
  function multiGroup(path, options, o) {
    o = o || {}; var arr = cv(path); if (!Array.isArray(arr)) arr = [];
    return '<div class="opts' + (o.tight ? ' tight' : '') + '">' + optList(options).map(function (x) {
      return '<button type="button" class="opt' + (arr.indexOf(x.v) >= 0 ? ' on' : '') + '" data-multi="' + path + '" data-val="' + esc(x.v) + '">' + esc(x.l) + '</button>';
    }).join('') + '</div>';
  }
  function boolBtn(path, label) {
    return '<button type="button" class="opt' + (cv(path) ? ' on' : '') + '" data-bool="' + path + '">' + esc(label) + '</button>';
  }

  /* ------------------------------------------------------------------ */
  /* 사진 (개체 프로필 · 상태·사육장 · 배변)                               */
  /*   · 메타 목록(hoteling_photo_list)은 가볍게, dataUrl 은 필요할 때만   */
  /*     hoteling_photo_get 으로 받아 state.photoData 에 캐시             */
  /* ------------------------------------------------------------------ */
  function photoSorted(arr) {
    return arr.slice().sort(function (a, b) { return String(a.uploadedAt || '').localeCompare(String(b.uploadedAt || '')); });
  }
  function photosOfRecord(recordId) {
    return photoSorted((state.photos || []).filter(function (p) { return p && p.recordId === recordId; }));
  }
  function profilePhotoOf(recordId) {
    var arr = photosOfRecord(recordId).filter(function (p) { return p.category === 'profile'; });
    return arr.length ? arr[arr.length - 1] : null;
  }
  function carePhotosOf(recordId, date, category) {
    return photosOfRecord(recordId).filter(function (p) { return p.date === date && p.category === category; });
  }
  function photoSrc(photoId) { return (state.photoData && state.photoData[photoId]) || ''; }
  function photoCatLabel(cat) { return cat === 'profile' ? '프로필' : cat === 'stool' ? '배변' : '상태·사육장'; }

  function applyPhotoMeta(list) {
    state.photos = Array.isArray(list) ? list : [];
    var alive = {};
    state.photos.forEach(function (p) { alive[p.photoId] = 1; });
    Object.keys(state.photoData).forEach(function (id) { if (!alive[id]) delete state.photoData[id]; });
    Object.keys(state.photoLoading).forEach(function (id) { if (!alive[id]) delete state.photoLoading[id]; });
  }
  function loadPhotoMeta() {
    if (!syncOn()) return Promise.resolve();
    return apiPost({ action: 'hoteling_photo_list', token: getToken() }).then(function (res) {
      if (res && res.ok === true) applyPhotoMeta(res.photos);
    }).catch(function () {});
  }
  /** 화면에 필요한 사진만 dataUrl 로 받는다 (목록=각 개체 프로필, 상세=선택 개체 전체) */
  function neededPhotoIds() {
    var ids = [], b = cur();
    if (state.tab === 'list') {
      (state.store ? state.store.bookings : []).forEach(function (x) {
        var p = profilePhotoOf(x.id); if (p) ids.push(p.photoId);
      });
    } else if (state.tab !== 'env' && b) {
      photosOfRecord(b.id).forEach(function (p) { ids.push(p.photoId); });
    }
    return ids;
  }
  function hydratePhotos() {
    if (!syncOn()) return Promise.resolve();
    var ids = neededPhotoIds().filter(function (id) { return id && !state.photoData[id] && !state.photoLoading[id]; });
    if (!ids.length) return Promise.resolve();
    var added = 0, chain = Promise.resolve();
    ids.forEach(function (id) {
      state.photoLoading[id] = true;
      chain = chain.then(function () {
        return apiPost({ action: 'hoteling_photo_get', token: getToken(), photoId: id }, 30000).then(function (res) {
          if (res && res.ok === true && res.photo && res.photo.dataUrl) { state.photoData[id] = res.photo.dataUrl; added++; }
          else delete state.photoLoading[id];
        }).catch(function () { delete state.photoLoading[id]; });
      });
    });
    return chain.then(function () { if (added) renderAll(); });
  }

  /* 긴 변 maxDim 으로 줄이고 JPEG 품질 0.78 → 약 250KB(base64) 넘으면 단계적으로 압축 */
  function resizePhotoFile(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다')); };
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || 0, hgt = img.naturalHeight || img.height || 0;
            if (!w || !hgt) { reject(new Error('이미지 크기를 확인할 수 없습니다')); return; }
            var scale = Math.min(1, maxDim / Math.max(w, hgt));
            var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(hgt * scale));
            var c = document.createElement('canvas'); c.width = cw; c.height = ch;
            var ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cw, ch);
            ctx.drawImage(img, 0, 0, cw, ch);
            var q = quality || 0.78;
            var out = c.toDataURL('image/jpeg', q);
            var guard = 0;
            while (out.length > 250000 && q > 0.5 && guard < 8) { q -= 0.06; out = c.toDataURL('image/jpeg', q); guard++; }
            while (out.length > 250000 && guard < 16) {
              cw = Math.max(1, Math.round(cw * 0.82)); ch = Math.max(1, Math.round(ch * 0.82));
              var c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch;
              var x2 = c2.getContext('2d'); x2.fillStyle = '#ffffff'; x2.fillRect(0, 0, cw, ch); x2.drawImage(c, 0, 0, cw, ch);
              c = c2; out = c.toDataURL('image/jpeg', q); guard++;
            }
            resolve(out);
          } catch (err) { reject(err); }
        };
        img.onerror = function () { reject(new Error('이미지를 열지 못했습니다 (HEIC 등은 JPG로 변환 후 올려 주세요)')); };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  var photoPick = null;
  function openPhotoPicker(cat, date) {
    if (!syncOn()) { toast('크루 로그인 후 사진을 올릴 수 있습니다', 'err'); return; }
    var b = cur(); if (!b) return;
    if (state.photoUploading) { toast('사진을 올리는 중입니다…'); return; }
    photoPick = { cat: (cat === 'profile' || cat === 'stool') ? cat : 'status', date: date || '' };
    var fi = $('photoFile'); if (!fi) return;
    fi.value = '';
    fi.click();
  }
  function onPhotoFileChange() {
    var fi = $('photoFile'); if (!fi || !fi.files || !fi.files[0] || !photoPick) return;
    var file = fi.files[0];
    var b = cur(); if (!b) { photoPick = null; return; }
    var pick = photoPick; photoPick = null;
    var cat = pick.cat, date = cat === 'profile' ? '' : pick.date;
    var caption = cat === 'profile' ? '' : String(state.photoCaption || '').trim();
    if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '')) { toast('이미지 파일만 올릴 수 있습니다', 'err'); return; }
    state.photoUploading = true;
    toast(photoCatLabel(cat) + ' 사진을 압축해서 올리는 중…');
    resizePhotoFile(file, cat === 'profile' ? 900 : 1000, 0.78).then(function (dataUrl) {
      if (dataUrl.length > 300000) throw new Error('사진 용량이 너무 큽니다');
      return apiPost({ action: 'hoteling_photo_upload', token: getToken(), recordId: b.id, date: date, category: cat,
        caption: caption, dataUrl: dataUrl, requestId: uid() }, 60000).then(function (res) { return { res: res, dataUrl: dataUrl }; });
    }).then(function (o) {
      state.photoUploading = false;
      var res = o.res;
      if (res && res.ok === true && res.photo) {
        state.photoData[res.photo.photoId] = o.dataUrl;
        if (cat !== 'profile') state.photoCaption = '';
        toast(photoCatLabel(cat) + ' 사진을 올렸습니다', 'ok');
        return loadPhotoMeta().then(function () { renderAll(); });
      }
      toast((res && res.error) || '사진을 올리지 못했습니다', 'err');
    }).catch(function (err) {
      state.photoUploading = false;
      toast('사진을 올리지 못했습니다' + (err && err.message ? ' · ' + err.message : ''), 'err');
    });
  }
  function deletePhoto(photoId) {
    if (!photoId) return;
    if (!confirm('이 사진을 삭제할까요?\n삭제한 사진은 고객 전용 링크에서도 보이지 않게 됩니다.')) return;
    apiPost({ action: 'hoteling_photo_delete', token: getToken(), photoId: photoId, requestId: uid() }).then(function (res) {
      if (res && res.ok === true) {
        state.photos = state.photos.filter(function (p) { return p.photoId !== photoId; });
        delete state.photoData[photoId]; delete state.photoLoading[photoId];
        toast('사진을 삭제했습니다', 'ok');
        renderAll();
      } else toast((res && res.error) || '사진을 삭제하지 못했습니다', 'err');
    }).catch(function () { toast('사진을 삭제하지 못했습니다', 'err'); });
  }

  function openLightbox(photoId, cap) {
    var src = photoSrc(photoId); if (!src) return;
    openImageLb(src, cap);
  }
  function openImageLb(src, cap) {
    if (!src) return;
    var lb = $('lightbox'), img = $('lbImg'), c = $('lbCap');
    if (!lb || !img) return;
    img.src = src; img.alt = cap || '카드 이미지';
    if (c) { c.textContent = cap || ''; c.hidden = !cap; }
    lb.hidden = false;
    document.body.classList.add('lb-on');
  }
  function closeLightbox() {
    var lb = $('lightbox'); if (lb) lb.hidden = true;
    document.body.classList.remove('lb-on');
  }

  /* ------------------------------------------------------------------ */
  /* 목록(대시보드)                                                      */
  /* ------------------------------------------------------------------ */
  function renderAll() {
    bumpGen();
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.dataset.tab === state.tab); });
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (v) { v.classList.toggle('on', v.id === 'v-' + state.tab); });
    if (state.tab === 'list') renderList();
    else if (state.tab === 'env') renderEnv();
    else renderDoc(state.tab, cur());
    updatePrintBar();
    hydratePhotos();
  }

  function switchTab(tab, opts) {
    state.tab = tab; saveUI(); renderAll();
    if (!(opts && opts.keepScroll)) window.scrollTo(0, 0);
  }

  function sortBookings(arr) {
    var prio = { inquiry: 0, in: 1, free: 2, due: 3, reserved: 4, done: 5 };
    return arr.slice().sort(function (a, b) {
      var pa = prio[statusOf(a)], pb = prio[statusOf(b)];
      if (pa !== pb) return pa - pb;
      var ka = a.stay.checkinDate || '', kb = b.stay.checkinDate || '';
      return kb < ka ? -1 : kb > ka ? 1 : 0;
    });
  }

  function inqAtText(b) {
    var t = (b && (b.inquiryAt || b.createdAt)) || '';
    var d = t ? new Date(t) : null;
    if (!d || isNaN(d.getTime())) return '';
    return pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  var MAIL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/></svg>';
  function emailChipHTML(b) {
    var em = (b && b.guardian && b.guardian.email) || '';
    return em
      ? '<span class="mailtag ok" title="' + esc(em) + '">' + MAIL_ICON + esc(em) + '</span>'
      : '<span class="mailtag">' + MAIL_ICON + '이메일 미등록</span>';
  }

  /* 보호자 서명 메타 — 원격 제출(payloadJson.signatures.guardian) 또는 현장 서명 */
  function guardianMeta(b) {
    var s = (b && b.contract && b.contract.sign) || {};
    var m = (b && b.signatures && b.signatures.guardian) || {};
    var at = m.signedAt || s.guardianSignedAt || '';
    var by = m.signedBy || s.guardianSignedBy || '';
    return {
      signed: !!s.guardianSign, signedAt: at, signedBy: by,
      agreedAt: m.agreedAt || s.guardianAgreedAt || '',
      remote: m.method === 'remote' || /원격/.test(String(by))
    };
  }
  function fmtStampText(s) {
    var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (!m) return String(s || '');
    return m[1] + '-' + m[2] + '-' + m[3] + ' ' + m[4] + ':' + m[5];
  }
  function sigChipHTML(b) {
    var g = guardianMeta(b);
    if (g.signed) return '<span class="sigtag ok" title="' + esc((g.signedAt ? fmtStampText(g.signedAt) + (g.remote ? ' · 원격 제출' : '') : '보호자 서명')) + '">✓ 보호자 서명 완료</span>';
    return '<span class="sigtag wait">보호자 서명 대기</span>';
  }

  function cardHTML(b) {
    var sp = spOf(b), st = statusOf(b), meta = STATUS_META[st];
    var isInq = st === 'inquiry';
    var days = careDays(b), prog = bookingProgress(b);
    var pct = prog.total ? Math.round(prog.done / prog.total * 100) : 0;
    var todayNote;
    if (isInq) todayNote = '고객 문의 · 확인 필요';
    else if (st === 'free') todayNote = '오늘 무료 입실';
    else if (st === 'in') todayNote = '오늘 기록 ' + careProgress(b, todayStr()) + '/4칸';
    else if (st === 'due') todayNote = '오늘 퇴실';
    else if (st === 'done') todayNote = '완료 처리됨';
    else todayNote = '입실 ' + fmtSl(b.stay.checkinDate);

    var h = '<div class="bcard' + (isInq ? ' inq' : '') + '" data-act="open" data-id="' + b.id + '" role="button" tabindex="0" aria-label="' + esc((b.pet.name || '호텔링') + ' 열기') + '">';
    h += '<div class="top"><span class="sp-tag" style="--c:' + sp.accent + '"><i></i>' + esc(sp.name) + '</span><span class="sp"></span><span class="pill ' + meta.cls + '">' + esc(meta.label) + '</span></div>';
    var prof = profilePhotoOf(b.id);
    var profSrc = prof ? photoSrc(prof.photoId) : '';
    h += '<div class="nmrow">';
    if (prof) h += '<span class="pthumb' + (profSrc ? '' : ' wait') + '">' + (profSrc ? '<img src="' + esc(profSrc) + '" alt="' + esc(b.pet.name || '개체') + ' 프로필 사진">' : '') + '</span>';
    h += '<div class="nm">' + esc(b.pet.name || '이름 미입력') + ' <small>' + esc(b.guardian.name || '보호자 미입력') + '</small></div></div>';
    h += '<div class="mailrow">' + emailChipHTML(b) + sigChipHTML(b) + '</div>';
    h += '<dl class="meta">';
    h += '<div><dt>입실 → 퇴실</dt><dd>' + esc(fmtSlDow(b.stay.checkinDate)) + ' → ' + esc(fmtSlDow(b.stay.checkoutDate)) + '</dd></div>';
    h += '<div><dt>호텔링</dt><dd>' + svcName(b.stay.service) + ' · ' + billingDays(b) + '일분' + (extList(b).length ? ' <span class="exttag">연장 +' + extAddedDays(b) + '일</span>' : '') + '</dd></div>';
    h += '<div><dt>' + (isInq ? '예상 금액' : '선결제') + '</dt><dd class="money">' + fmtWon(prepaidOf(b)) + '</dd></div>';
    h += '<div><dt>' + (isInq ? '접수' : '오늘') + '</dt><dd>' + (isInq ? esc(inqAtText(b) || '—') : esc(todayNote)) + '</dd></div>';
    h += '</dl>';
    if (isInq) {
      h += '<div class="inqnote">고객이 온라인으로 제출한 문의입니다 · 계약서에서 확인 후 <b>예약 확정</b></div>';
    } else {
      h += '<div class="prog"><div class="bar"><i style="width:' + pct + '%"></i></div><span>케어 기록 ' + prog.done + ' / ' + prog.total + '칸</span></div>';
      h += '<div class="days">';
      var t = todayStr();
      days.forEach(function (d) {
        var pr = careProgress(b, d.date);
        h += '<span class="dchip' + (pr >= 4 ? ' ok' : '') + (d.date === t ? ' today' : '') + '">' + esc(fmtSl(d.date)) + '</span>';
      });
      h += '</div>';
    }
    h += '<div class="cacts">';
    if (canExtend(b)) h += '<button type="button" class="cact ext" data-act="openExt" data-id="' + b.id + '">＋ 연장</button>';
    h += '<button type="button" class="cact send" data-act="sendPortal" data-id="' + b.id + '">고객에게 발송</button>';
    h += '</div>';
    h += '</div>';
    return h;
  }

  function renderList() {
    var all = sortBookings(state.store.bookings);
    var cntSt = {}, cntSp = { bearded: 0, leopard: 0, crested: 0 };
    all.forEach(function (b) { var st = statusOf(b); cntSt[st] = (cntSt[st] || 0) + 1; if (cntSp[b.species] != null) cntSp[b.species]++; });

    var list = all.filter(function (b) {
      if (state.spFilter !== 'all' && b.species !== state.spFilter) return false;
      if (state.stFilter !== 'all' && statusOf(b) !== state.stFilter) return false;
      return true;
    });

    var h = '<div class="page-h"><div><h2>파충류 호텔링</h2><p>3종 호텔링 위탁 돌봄 기록 · 자동 저장</p></div><span class="sp"></span><div class="ph-acts">' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="copyInqLink" title="고객에게 보낼 호텔링 문의 링크를 복사합니다">🔗 고객 문의 링크 복사</button>' +
      '<button type="button" class="btn btn-lime btn-sm" data-act="new">＋ 새 호텔링</button></div></div>';

    var inCount = (cntSt.free || 0) + (cntSt.in || 0) + (cntSt.due || 0);
    h += '<div class="stat-row">' +
      '<div class="stat inq"><b>' + (cntSt.inquiry || 0) + '</b><span>문의접수</span></div>' +
      '<div class="stat hot"><b>' + inCount + '</b><span>진행 중</span></div>' +
      '<div class="stat"><b style="color:var(--sky)">' + (cntSt.free || 0) + '</b><span>무료입실</span></div>' +
      '<div class="stat warn"><b>' + (cntSt.due || 0) + '</b><span>퇴실예정</span></div>' +
      '<div class="stat"><b>' + (cntSt.done || 0) + '</b><span>완료</span></div></div>';

    h += '<div class="filters"><div class="fchips">';
    h += '<button type="button" class="chip' + (state.spFilter === 'all' ? ' on' : '') + '" data-act="spfilter" data-id="all">전체 <span class="n">' + all.length + '</span></button>';
    ORDER.forEach(function (id) {
      var s = SP[id];
      h += '<button type="button" class="chip' + (state.spFilter === id ? ' on' : '') + '" data-act="spfilter" data-id="' + id + '"><i class="dot" style="--c:' + s.accent + '"></i>' + esc(s.name) + ' <span class="n">' + (cntSp[id] || 0) + '</span></button>';
    });
    h += '</div><div class="fchips">';
    h += '<button type="button" class="chip' + (state.stFilter === 'all' ? ' on' : '') + '" data-act="stfilter" data-id="all">상태 전체</button>';
    STATUS_ORDER.forEach(function (st) {
      if (st !== 'inquiry' && !cntSt[st] && state.stFilter !== st) return;
      h += '<button type="button" class="chip' + (state.stFilter === st ? ' on' : '') + (st === 'inquiry' ? ' chip-inq' : '') + '" data-act="stfilter" data-id="' + st + '">' + esc(STATUS_META[st].label) + ' <span class="n">' + (cntSt[st] || 0) + '</span></button>';
    });
    h += '</div></div>';

    if (!all.length) {
      h += '<div class="empty"><b>등록된 호텔링이 없습니다</b>새 호텔링을 등록하면 계약서·계획서·일일 케어시트가 자동으로 준비됩니다.<div style="margin-top:12px"><button type="button" class="btn btn-lime" data-act="new">＋ 새 호텔링 등록</button></div></div>';
    } else if (!list.length) {
      h += '<div class="empty"><b>조건에 맞는 호텔링이 없습니다</b>필터를 바꿔 보세요.</div>';
    } else {
      h += '<div class="bcards">' + list.map(cardHTML).join('') + '</div>';
    }

    h += '<div class="foot-actions" style="margin-top:16px">' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="sync">↻ 시트 새로고침</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="export">⬇ JSON 백업 내보내기</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="import">⬆ JSON 백업 불러오기</button>' +
      '<input type="file" id="importFile" accept="application/json,.json" class="hidden">' +
      '</div>' +
      '<p class="note">' + (state.user
        ? '기록은 이 기기에 즉시 저장되고, 게코도니아 구글 시트(호텔링기록)와 자동 동기화됩니다. 다른 기기·직원의 수정 내용은 ↻ 새로고침으로 바로 받을 수 있습니다.'
        : '지금은 이 브라우저(localStorage)에만 저장됩니다. 크루 포털에서 로그인하면 게코도니아 구글 시트와 자동 동기화됩니다.') + '</p>';

    $('listWrap').innerHTML = h;
    tagGen($('listWrap'));
    var fi = $('importFile');
    if (fi) fi.addEventListener('change', function () { if (fi.files && fi.files[0]) importJSONFile(fi.files[0]); });
    hydratePhotos();
  }

  /* ------------------------------------------------------------------ */
  /* 예약 선택 필                                                        */
  /* ------------------------------------------------------------------ */
  function pillsHTML() {
    var h = '<div class="bpills">';
    sortBookings(state.store.bookings).forEach(function (x) {
      var sp = spOf(x);
      h += '<button type="button" class="bpill' + (x.id === state.selectedId ? ' on' : '') + '" data-act="pick" data-id="' + x.id + '" style="--c:' + sp.accent + '"><i></i><b>' + esc(sp.short) + '</b><small>' + esc(fmtSl(x.stay.checkinDate)) + '–' + esc(fmtSl(x.stay.checkoutDate)) + ' · ' + esc(statusLabel(x)) + '</small></button>';
    });
    h += '<button type="button" class="bpill add" data-act="new">＋ 새 호텔링</button></div>';
    return h;
  }

  function speciesSelect(b) {
    return '<select class="in" data-b="species" style="flex:0 0 136px" aria-label="종">' + ORDER.map(function (id) {
      return '<option value="' + id + '"' + (b.species === id ? ' selected' : '') + '>' + esc(SP[id].name) + '</option>';
    }).join('') + '</select>';
  }

  /* ------------------------------------------------------------------ */
  /* 위탁계약서                                                          */
  /* ------------------------------------------------------------------ */
  function contract01SpeciesHTML(b, sp) {
    if (sp.id === 'leopard') {
      return fld('입실 시 외관 — 꼬리', choiceGroup('pet.tail', sp.contract01.tailOptions, { tight: true }), 'span2') +
        fld('눈 주변과 발가락', ta('pet.notes', sp.contract01.lookPh, { rows: 2 }), 'span2');
    }
    if (sp.id === 'crested') {
      return fld('입실 시 외관 — 꼬리', choiceGroup('pet.tail', sp.contract01.tailOptions, { tight: true }), 'span2') +
        fld('발가락 부착력', choiceGroup('pet.grip', sp.contract01.gripOptions, { tight: true }), 'span2') +
        fld('피부와 발가락의 탈피 잔여물, 상처 등', ta('pet.notes', sp.contract01.lookPh, { rows: 2 }), 'span2');
    }
    return fld('특이사항', ta('pet.notes', sp.contract01.lookPh, { rows: 2 }), 'span2');
  }

  function contract04HTML(b, sp) {
    var i = 'contract.intake.', h = '';
    h += '<div class="grid2">' +
      fld('마지막 식사', '<div class="inrow">' + ti(i + 'lastMealDate', '', { type: 'date' }) + ti(i + 'lastMealTime', '', { type: 'time' }) + '</div>') +
      fld('마지막 배변', '<div class="inrow">' + ti(i + 'lastPoopDate', '', { type: 'date' }) + ti(i + 'lastPoopTime', '', { type: 'time' }) + '</div>') +
      '</div>';
    h += fld('건강 상태', choiceGroup(i + 'health', [{ v: 'none', l: '특이사항 없음' }, { v: 'treat', l: '질환 또는 치료 이력 있음' }, { v: 'etc', l: '기타' }], { tight: true }));
    h += fld('증상 / 복약 이력', ta(i + 'symptom', '예: 탈피 불량, 구충 이력 등', { rows: 2 }));
    if (sp.id === 'bearded') {
      h += fld('먹이 / 급여량', ta(i + 'food', sp.contract04.foodPh, { rows: 2 }));
      h += '<div class="grid2">' + fld('온도 / UVB — 일광욕 지점', unitin(i + 'tempBask', '℃', '예: 40', { mode: 'decimal' })) + fld('서늘한 쪽', unitin(i + 'tempCool', '℃', '예: 25', { mode: 'decimal' })) + fld('평소 점등 시간', ti(i + 'lightHours', sp.contract04.lightPh), 'span2') + '</div>';
    } else if (sp.id === 'leopard') {
      h += fld('생먹이 — 종류와 크기', ti(i + 'foodKind', sp.contract04.foodKindPh));
      h += '<div class="grid2">' + fld('1회 급여량', unitin(i + 'per', sp.contract04.perUnit, '예: 3', { mode: 'numeric' })) + fld('주간 급여 횟수', unitin(i + 'perWeek', sp.contract04.weekUnit, '예: 2', { mode: 'numeric' })) + '</div>';
      h += '<div class="grid2">' + fld(sp.contract04.supplementNameLabel, ti(i + 'suppName', '예: 칼슘 + 비타민')) + fld(sp.contract04.supplementNoteLabel, ti(i + 'suppNote', '예: 급여 시 소량')) + '</div>';
      h += '<div class="grid2">' + fld('따뜻한 쪽', unitin(i + 'warmTemp', '℃', '예: 30', { mode: 'decimal' })) + fld('서늘한 쪽', unitin(i + 'coolTemp', '℃', '예: 25', { mode: 'decimal' })) + '</div>';
      h += fld(sp.contract04.hideLabel, choiceGroup(i + 'humidHide', sp.contract04.hideOptions, { tight: true }));
    } else {
      h += '<div class="grid2">' + fld('전용 사료 — 제품명', ti(i + 'formulaName', '예: 완전배합 사료')) + fld('배합비 (분말 대 물)', unitin(i + 'formulaRatio', sp.contract04.ratioUnit, '예: 1:2')) + '</div>';
      h += '<div class="grid2">' + fld('1회량', unitin(i + 'feedAmount', 'g', '예: 2', { mode: 'decimal' })) + fld('주간 급여 횟수', unitin(i + 'feedWeek', '회', '예: 3', { mode: 'numeric' })) + '</div>';
      h += fld('생먹이', choiceGroup(i + 'liveFood', sp.contract04.liveOptions, { tight: true }));
      h += '<div class="grid2">' + fld('낮 온도', unitin(i + 'dayTemp', '℃', '예: 25', { mode: 'decimal' })) + fld('밤 온도', unitin(i + 'nightTemp', '℃', '예: 20', { mode: 'decimal' })) + fld('습도', unitin(i + 'humidity', '%', '예: 60', { mode: 'numeric' })) + fld('분무 시각과 횟수', ti(i + 'mistNote', '예: 20:00 · 1회')) + '</div>';
    }
    h += fld('지참품 / 요청', ta(i + 'bring', sp.contract04.bringPh, { rows: 2 }));
    return h;
  }

  function sigBox(b, label, sigPath, namePath, namePh) {
    var has = !!sval(sigPath);
    return '<div class="sigbox"><div class="sl"><b>' + esc(label) + '</b><div class="acts"><button type="button" class="btn btn-ghost btn-sm no-print" data-act="sigclear" data-sig="' + sigPath + '">지우기</button></div></div>' +
      '<div class="sigpad' + (has ? ' has' : '') + '" data-sig="' + sigPath + '"><canvas></canvas><span class="ph">여기에 서명</span></div>' +
      '<div class="nm-in"><input class="in" data-b="' + namePath + '" value="' + esc(sval(namePath)) + '" placeholder="' + esc(namePh || '') + '" autocomplete="off"></div></div>';
  }

  /* 보호자 서명 — 원격 제출돼 있으면 서명 이미지·제출 시각·재요청(초기화) 버튼만 보여 준다 */
  function guardianSigBox(b) {
    var g = guardianMeta(b);
    if (!g.signed) {
      return sigBox(b, '보호자 서명', 'contract.sign.guardianSign', 'guardian.name', '보호자 성명') +
        '<div class="signote no-print">보호자가 고객 전용 링크에서 직접 서명해 제출할 수 있습니다 · 현재 <b>서명 대기</b></div>';
    }
    var who = (b.guardian && b.guardian.name) || '보호자 성명 미입력';
    var meta = esc(who) + (g.signedAt ? ' · ' + esc(fmtStampText(g.signedAt)) + (g.remote ? ' · 원격 제출' : '') : '');
    return '<div class="sigbox locked" id="gGuardianBox">' +
      '<div class="sl"><b>보호자 서명</b><div class="acts"><span class="sigflag ok">✓ ' + (g.remote ? '원격 서명 완료' : '보호자 서명 완료') + '</span>' +
      '<button type="button" class="btn btn-ghost btn-sm no-print" data-act="sigReset" title="보호자 서명을 비우고 고객이 다시 서명할 수 있게 합니다">서명 초기화(재요청)</button></div></div>' +
      '<div class="simg"><img src="' + esc(b.contract.sign.guardianSign) + '" alt="보호자 서명"></div>' +
      '<div class="smeta">' + meta + '</div>' +
      '<div class="signote">제출된 서명은 잠겨 있습니다 · 오서명·재서명이 필요할 때만 초기화하세요</div></div>';
  }

  /* 상세 화면 상단 툴바 — 고객에게 발송 · 기간 연장 */
  function custToolbarHTML(b) {
    if (!b) return '';
    var h = '';
    if (canExtend(b)) h += '<button type="button" class="btn btn-ghost btn-sm" data-act="openExt" data-id="' + b.id + '" title="퇴실일을 뒤로 늘려 호텔링 기간을 연장합니다">＋ 연장</button>';
    h += '<button type="button" class="btn btn-lime btn-sm" data-act="sendPortal" data-id="' + b.id + '" title="이 개체 1마리의 계약서·계획서·케어시트 전용 링크를 보호자에게 보냅니다">고객에게 발송</button>';
    return h;
  }

  /* 개체 프로필 사진 카드 — 개체당 최신 1장(교체 시 기존 사진은 서버에서 소프트 삭제) */
  function profilePhotoCardHTML(b) {
    var prof = profilePhotoOf(b.id);
    var src = prof ? photoSrc(prof.photoId) : '';
    var h = '<section class="card profile-card no-print" id="profileCard">';
    h += '<div class="sec-h"><span class="no">📷</span><h3>개체 프로필 사진</h3><span class="sp"></span>';
    if (prof) {
      h += '<button type="button" class="btn btn-ghost btn-sm" data-act="photoPick" data-cat="profile">사진 교체</button>';
      h += '<button type="button" class="btn btn-ghost btn-sm" data-act="photoDel" data-id="' + esc(prof.photoId) + '">삭제</button>';
    } else {
      h += '<button type="button" class="btn btn-lime btn-sm" data-act="photoPick" data-cat="profile">📷 사진 찍기 / 올리기</button>';
    }
    h += '</div>';
    if (prof && src) {
      h += '<button type="button" class="profile-shot" data-act="lightbox" data-photo="' + esc(prof.photoId) + '" data-cap="' + esc(prof.caption || '') + '" aria-label="프로필 사진 확대"><img src="' + esc(src) + '" alt="' + esc(b.pet.name || '개체') + ' 프로필 사진"></button>';
      if (prof.caption) h += '<div class="profile-cap">' + esc(prof.caption) + '</div>';
    } else if (prof) {
      h += '<div class="profile-empty">프로필 사진을 불러오는 중…</div>';
    } else {
      h += '<div class="profile-empty">아직 등록된 프로필 사진이 없습니다.<br>개체 얼굴이 잘 보이는 사진 1장을 올려 주세요. 프로필은 개체당 최신 1장만 유지됩니다.</div>';
    }
    h += '</section>';
    return h;
  }

  function renderContract(b) {
    var sp = spOf(b);
    var h = '';
    h += '<div class="doc-head"><div class="eyebrow">GECKODONIA HOTELING · CONTRACT</div>' +
      '<div class="page-h" style="margin:0;flex-wrap:wrap"><h2>파충류 호텔링 위탁계약서 <em>· ' + esc(sp.name) + '</em></h2><span class="sp"></span>' +
      '<button type="button" class="btn btn-ghost btn-sm only-pc" data-act="preview" data-kind="contract">미리보기</button><button type="button" class="btn btn-ghost btn-sm" data-act="print" data-kind="contract">🖨 계약서 인쇄 (A4)</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="sendMail" data-type="contract" title="보호자 이메일로 계약서 요약을 보냅니다">✉ 계약서 메일</button>' + custToolbarHTML(b) + '</div>' +
      '<p>보호자는 아래 개체를 맡기고, 수탁자는 합의한 기간과 방법에 따라 개체를 안전하게 돌봅니다.</p></div>';

    if (b.inquiry) {
      h += '<div class="inq-bar no-print"><span class="inq-ic">!</span><div class="inq-tx"><b>고객 문의 접수' + (inqAtText(b) ? ' · ' + esc(inqAtText(b)) : '') + '</b>' +
        '<span>보호자가 온라인으로 제출한 내용이 01~04에 채워져 있습니다. 내용을 확인한 뒤 <b>예약 확정</b>을 누르면 상태가 자동으로 바뀌고 계약서·계획서·케어시트를 인쇄할 수 있습니다.</span></div>' +
        '<button type="button" class="btn btn-lime btn-sm" data-act="confirmInquiry">✓ 예약 확정</button></div>';
    }

    /* 01 */
    h += profilePhotoCardHTML(b);
    h += '<section class="card" id="c01"><div class="sec-h"><span class="no">01</span><h3>계약 당사자와 위탁 개체</h3><span class="sp"></span><button type="button" class="btn btn-ghost btn-sm no-print" data-act="resetHost">센터 기본값</button></div>';
    h += '<div class="grid2">';
    h += fld('수탁자 상호', ti('contract.host.brand', ''));
    h += fld('전화번호', ti('contract.host.phone', '센터 대표번호 · 비워 둘 수 있음', { mode: 'tel' }));
    h += fld('영업장 주소', ti('contract.host.address', ''), 'span2');
    h += '<div class="fld span2"><label>위탁업 허가</label><div class="inrow">' + ti('contract.host.permitNo', '발급 전 / 입력 가능') + boolBtn('contract.host.permitExempt', '허가 대상 외') + '</div></div>';
    h += fld('보호자 성명', ti('guardian.name', '보호자 성명', { auto: true }));
    h += fld('휴대전화', ti('guardian.phone', '010-0000-0000', { mode: 'tel', auto: true }));
    h += fld('보호자 이메일', ti('guardian.email', 'example@email.com', { mode: 'email', auto: true }), 'span2', '계약서 사본 · 돌봄 피드백 수신');
    h += '<div class="fld"><label>종 / 품종</label><div class="inrow">' + speciesSelect(b) + ti('pet.breed', '품종 (예: Hypo Zero)') + '</div></div>';
    h += '<div class="fld"><label>이름 / 나이</label><div class="inrow">' + ti('pet.name', '개체 이름', { auto: true }) + ti('pet.age', '나이', { mode: 'numeric' }) +
      '<select class="in" data-b="pet.ageUnit" style="flex:0 0 86px" aria-label="나이 단위">' + sp.ageUnits.map(function (u) { return '<option' + (sval('pet.ageUnit') === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></div></div>';
    h += fld('색상 / 모프', ti('pet.morph', '예: Hypo · Zero · Dalmatian'));
    h += '<div class="fld"><label>성별 / 체중</label>' + choiceGroup('pet.sex', ['수', '암', '미상'], { tight: true }) + '<div style="margin-top:6px">' + unitin('pet.weight', 'g', '체중', { mode: 'numeric' }) + '</div></div>';
    h += contract01SpeciesHTML(b, sp);
    h += '</div></section>';

    /* 02 */
    h += '<section class="card" id="c02"><div class="sec-h"><span class="no">02</span><h3>입실과 과금 시작</h3></div>';
    h += '<p class="lead">예약일 하루 전 입실은 무료입니다. 입실 시각은 미리 협의하며, 이용료는 예약 시작일부터 퇴실일까지(퇴실일 포함) 계산합니다.</p>';
    h += '<div class="grid2">';
    h += fld('입실 예정', '<div class="inrow">' + ti('stay.checkinDate', '', { type: 'date' }) + ti('stay.checkinTime', '', { type: 'time' }) + '</div>');
    h += fld('퇴실 예정', '<div class="inrow">' + ti('stay.checkoutDate', '', { type: 'date' }) + ti('stay.checkoutTime', '', { type: 'time' }) + '</div>');
    h += fld('예약 시작 (과금 첫날)', '<div class="inrow">' + ti('stay.billingStartDate', '', { type: 'date' }) + ti('stay.billingStartTime', '', { type: 'time' }) + '</div>');
    h += fld('과금 방식', choiceGroup('stay.checkMode', [{ v: 'free', l: '전날 무료 입실' }, { v: 'same', l: '예약일 입실' }], { tight: true }));
    h += '</div>';
    h += '<div class="calc"><div class="lines" data-out="billingLines"></div>' +
      '<div class="row"><span>선결제 기간</span><b data-out="billingDays"></b></div>' +
      '<div class="row"><span>선결제 종료</span><b data-out="prepaidEndTxt"></b></div>' +
      '<div class="lines">퇴실일을 포함해 계산합니다 · 선결제 종료일은 퇴실일 전날입니다.</div></div>';
    h += '</section>';

    if (extList(b).length) {
      h += '<section class="card" id="cext"><div class="sec-h"><span class="no">＋</span><h3>기간 연장 이력</h3><span class="sp"></span><span class="hint" style="font-size:11.5px">누적 +' + extAddedDays(b) + '일 · ' + fmtWon(extAddedFee(b)) + '</span></div><div class="extlist">';
      extList(b).forEach(function (x) {
        var at = String(x.extendedAt || '').slice(0, 16).replace('T', ' ');
        h += '<div class="extrow"><b>' + esc(fmtSlDow(x.prevCheckOut)) + ' → ' + esc(fmtSlDow(x.newCheckOut)) + '</b>' +
          '<span>+' + esc(x.addedDays) + '일 · ' + fmtWon(x.addedFee) + (x.note ? ' · ' + esc(x.note) : '') + '</span>' +
          '<small>' + esc(at) + (x.extendedBy ? ' · ' + esc(x.extendedBy) : '') + '</small></div>';
      });
      h += '</div></section>';
    }

    /* 03 */
    h += '<section class="card" id="c03"><div class="sec-h"><span class="no">03</span><h3>서비스 선택과 결제</h3></div>';
    var sp03 = spOf(b), sz03 = sizeLabelOfSp(sp03);
    h += choiceGroup('stay.service', [
      { v: 'special', l: svcName('special') + ' · 주력', desc: CM.rateDesc.special, price: sz03 + ' 1일 ' + fmtN(sp03.rates.special) + '원' },
      { v: 'general', l: svcName('general') + ' · 건강한 아이 할인', desc: CM.rateDesc.general, price: sz03 + ' 1일 ' + fmtN(sp03.rates.general) + '원' }
    ], { big: true });
    h += '<div class="calc" style="margin-top:10px"><div class="row"><span>선결제 금액</span><b data-out="prepaidFormula"></b></div>' +
      '<div class="row total"><span>선결제 합계 · <span data-out="serviceName"></span></span><b data-out="prepaid"></b></div>' +
      '<div class="lines" data-out="overRateNote"></div></div>';
    h += '<div class="grid2" style="margin-top:6px">' + fld('결제 확인', choiceGroup('contract.payment.status', [{ v: 'before', l: '결제 전' }, { v: 'paid', l: '수납 완료' }], { tight: true })) + fld('결제일', ti('contract.payment.paidDate', '', { type: 'date' })) + fld('담당자', ti('contract.payment.staff', '수납 담당자')) + '</div>';
    h += fld('초과분 후정산 — 1일 미만 초과 시 계산 방법', ta('contract.overPolicy', '예: 12시간 초과 시 1일 요금의 50% · 초과 1일당 위에서 선택한 요금을 적용합니다.', { rows: 2 }));
    h += '<div class="terms"><div class="t"><b>추가 결제</b>선결제 기간을 넘긴 경우 퇴실 시 초과분만 결제합니다. 1일 미만의 초과 요금은 입실 전에 합의하여 위 칸에 적습니다. 조기 퇴실 시 사용하지 않은 선결제액은 환불합니다.</div>' +
      '<div class="t"><b>요금 변경</b>케어호텔링·일반호텔링을 변경할 때는 보호자에게 사유와 적용 시점, 금액을 알리고 사전 동의를 받습니다. 같은 이용일에 두 요금을 중복해서 부과하지 않습니다.</div></div>';
    h += fld('별도 합의 사항', ta('contract.extraAgree', '예: 지참품, 추가 요청, 합의한 종료 시각', { rows: 2 }));
    h += '</section>';

    /* 04 */
    h += '<section class="card" id="c04"><div class="sec-h"><span class="no">04</span><h3>입실 시 건강 상태와 관리 요청</h3></div>' + contract04HTML(b, sp) + '</section>';

    /* 05 */
    h += '<section class="card" id="c05"><div class="sec-h"><span class="no">05</span><h3>위탁 중 관리와 이상 발생 시 조치</h3></div>';
    h += '<div class="terms"><div class="t"><b>일상 관리</b>' + esc(sp.dailyCare) + '</div><div class="t"><b>건강 이상</b>' + esc(CM.care.health) + '</div><div class="t"><b>응급 상황</b>' + esc(CM.care.emergency) + '</div></div>';
    h += '<div class="grid2" style="margin-top:10px">' + fld('희망 동물병원', ti('contract.emergency.hospital', '파충류 진료 가능 병원')) + fld('응급진료 한도', unitin('contract.emergency.limit', '원까지', '예: 300,000', { mode: 'numeric' })) + '</div>';
    h += '<div class="terms"><div class="t"><b>비용과 책임</b>' + esc(CM.care.cost) + '</div><div class="t"><b>기간 연장과 미인수</b>' + esc(CM.care.extend) + '</div><div class="t"><b>개인정보</b>' + esc(CM.care.privacy) + '</div></div>';
    h += '</section>';

    /* 06 */
    h += '<section class="card" id="c06"><div class="sec-h"><span class="no">06</span><h3>계약 서명과 퇴실 정산</h3></div>';
    h += '<p class="lead">양측은 계약 내용과 요금 산정 기준을 확인하고 이에 동의합니다.</p>';
    h += '<div class="grid2">' + fld('계약일', ti('contract.sign.date', '', { type: 'date' })) + '</div>';
    h += '<div class="sigrow two">' + guardianSigBox(b) + sigBox(b, '수탁자 담당자 서명', 'contract.sign.handlerSign', 'contract.sign.handlerName', '담당자 성명') + '</div>';
    h += '<div class="divider"></div>';
    h += '<div class="grid2">' + fld('실제 퇴실', '<div class="inrow">' + ti('contract.sign.actualOutDate', '', { type: 'date' }) + ti('contract.sign.actualOutTime', '', { type: 'time' }) + '</div>') + fld('이용료 총액 직접 입력', unitin('contract.sign.totalOverride', '원', '비우면 자동 계산', { mode: 'numeric' })) + '</div>';
    h += sigBox(b, '인수자 서명', 'contract.sign.receiverSign', 'contract.sign.receiverName', '인수자 성명');
    h += '<div class="calc"><div class="row"><span>이용 일수</span><b data-out="totalDays"></b></div>' +
      '<div class="row"><span>이용료 총액</span><b data-out="totalFee"></b></div>' +
      '<div class="row"><span>선결제 금액</span><b data-out="prepaid2"></b></div>' +
      '<div class="row total"><span data-out="settleLabel"></span><b data-out="diff"></b></div>' +
      '<div class="lines" data-out="settleLine"></div></div>';
    h += '<div class="foot-actions no-print" style="margin-top:12px">' +
      '<button type="button" class="btn ' + (b.closed ? 'btn-ghost' : 'btn-lime') + ' btn-sm" data-act="toggleDone">' + (b.closed ? '완료 해제' : '✓ 퇴실·완료 처리') + '</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="print" data-kind="contract">🖨 계약서 인쇄 (A4 2장)</button>' +
      '<span style="flex:1"></span><button type="button" class="btn btn-ghost btn-sm" style="color:#FF9A8E" data-act="delete">이 호텔링 삭제</button></div>';
    h += '</section>';
    return h;
  }

  function derivedMap(b) {
    var s = b.stay, n = billingDays(b), rate = rateOf(b), pre = prepaidOf(b), bs = billingStart(b);
    var totalDays = totalDaysOf(b), total = totalFeeOf(b), diff = total - pre;
    var fixed = prepaidFixedOf(b), extN = extList(b).length;
    var mode = s.checkMode === 'same' ? 'same' : 'free';
    var checkTxt = fmtKo(s.checkinDate), bsTxt = fmtKo(bs);
    var lines;
    if (s.checkinDate && bs && bs > s.checkinDate) lines = checkTxt + '은 무료 입실입니다. 예약 시작일인 ' + bsTxt + (s.billingStartTime ? ' ' + s.billingStartTime : '') + '부터 퇴실일까지(퇴실일 포함) 과금합니다.';
    else lines = bs ? '예약일 ' + bsTxt + '부터 퇴실일까지(퇴실일 포함) 과금합니다.' : '입실일·예약 시작일을 정해 주세요.';
    if (extN) lines += ' 기간 연장 ' + extN + '회 (+' + extAddedDays(b) + '일 · ' + fmtN(extAddedFee(b)) + '원) 반영됨.';
    var peEnd = prepaidEndOf(b);
    var endTxt = peEnd ? (fmtKo(peEnd) + ' 까지') : '퇴실일 미정';
    return {
      billingLines: lines,
      billingStartTxt: bsTxt,
      billingDays: n + '일분 (퇴실일 포함)',
      prepaidEndTxt: endTxt,
      prepaidFormula: fixed !== null ? ('기존 선결제 ' + fmtN(pre) + '원 유지' + (extN ? ' · 연장 +' + extAddedDays(b) + '일' : '')) : (n + '일분 (퇴실일 포함) × ' + fmtN(rate) + '원'),
      prepaid: fmtN(pre) + '원',
      serviceName: svcName(s.service),
      overRateNote: svcName(s.service) + ' 초과 1일당 ' + fmtN(rate) + '원을 적용합니다 · 퇴실일 포함 과금' + (extN ? ' · 연장 ' + extAddedDays(b) + '일 추가 요금 ' + fmtN(extAddedFee(b)) + '원' : ''),
      rateText: fmtN(rate) + '원',
      totalDays: totalDays + '일분 (퇴실일 포함)',
      totalFee: fmtN(total) + '원',
      prepaid2: fmtN(pre) + '원',
      diff: fmtN(Math.abs(diff)) + '원',
      settleLabel: diff > 0 ? '차액 정산 · 추가' : diff < 0 ? '차액 정산 · 환불' : '차액 정산 · 없음',
      settleLine: '선결제 ' + fmtN(pre) + '원 · 이용료 총액 ' + fmtN(total) + '원 (' + totalDays + '일분(퇴실일 포함) × ' + fmtN(rate) + '원)' + (b.contract.sign.totalOverride ? ' · 총액 직접 입력 적용' : '')
    };
  }

  function updateDerived() {
    var b = cur(); if (!b) return;
    var d = derivedMap(b);
    Array.prototype.forEach.call(document.querySelectorAll('[data-out]'), function (el) {
      var k = el.getAttribute('data-out'); if (k in d) el.textContent = d[k];
    });
  }

  /* ------------------------------------------------------------------ */
  /* 호텔링 계획서                                                       */
  /* ------------------------------------------------------------------ */
  function planSubtitle(b) {
    var s = b.stay, n = billingDays(b), bs = billingStart(b);
    if (!s.checkinDate || !s.checkoutDate) return '입실·퇴실 날짜를 먼저 정해 주세요.';
    var parts = [];
    if (bs && bs > s.checkinDate) parts.push(fmtKo(s.checkinDate) + ' 무료 입실');
    if (n > 0) {
      var svc = svcName(s.service);
      parts.push(fmtMD(bs) + (n > 1 ? '~' + fmtMD(s.checkoutDate) : '') + ' ' + svc + ' ' + n + '일분(퇴실일 포함)');
    }
    parts.push(fmtMD(s.checkoutDate) + ' 퇴실');
    return parts.join('  →  ');
  }

  function renderPlan(b) {
    var sp = spOf(b), p = b.plan, s = b.stay, n = billingDays(b);
    var days = billingDayDates(b);
    var h = '';
    h += '<div class="doc-head"><div class="eyebrow">GECKODONIA HOTELING · PLAN</div>' +
      '<div class="page-h" style="margin:0;flex-wrap:wrap"><h2>' + esc(sp.name) + ' 호텔링 계획서</h2><span class="sp"></span>' +
      '<button type="button" class="btn btn-ghost btn-sm only-pc" data-act="preview" data-kind="plan">미리보기</button><button type="button" class="btn btn-ghost btn-sm" data-act="print" data-kind="plan">🖨 계획서 인쇄 (A4 1장)</button>' + custToolbarHTML(b) + '</div>' +
      '<p>' + esc(planSubtitle(b)) + '</p></div>';

    h += '<section class="card tight"><div class="grid2">';
    h += fld('개체명 / 체중', '<div class="inrow">' + ti('pet.name', '개체 이름') + unitin('pet.weight', 'g', '체중', { mode: 'numeric' }) + '</div>');
    h += fld('성장 단계', choiceGroup('plan.stage', ['성장기', '성체', '확인 필요'], { tight: true }));
    h += fld('보호자 / 연락처', '<div class="inrow">' + ti('guardian.name', '보호자') + ti('guardian.phone', '연락처', { mode: 'tel' }) + '</div>');
    h += fld('객실 / 담당자', '<div class="inrow">' + ti('stay.room', '예: 2층 A-3') + ti('stay.staff', '담당자') + '</div>');
    h += '</div><div class="calc" style="margin-top:2px">' +
      '<div class="row"><span>입실 → 퇴실</span><b>' + esc(fmtSlDow(s.checkinDate)) + ' → ' + esc(fmtSlDow(s.checkoutDate)) + '</b></div>' +
      '<div class="row"><span>요금 확인</span><b>' + svcName(s.service) + ' · ' + n + '일분(퇴실일 포함)</b></div>' +
      '<div class="row"><span>선결제액</span><b>' + fmtWon(prepaidOf(b)) + '</b></div></div></section>';

    /* 01 */
    h += '<section class="card"><div class="sec-h"><span class="no">01</span><h3>입실 확인과 평소 돌봄 방식</h3></div>';
    h += '<div class="grid2">' +
      fld('마지막 식사', '<div class="inrow">' + ti('plan.checkin.lastMealDate', '', { type: 'date' }) + ti('plan.checkin.lastMealTime', '', { type: 'time' }) + '</div>') +
      fld('마지막 배변', '<div class="inrow">' + ti('plan.checkin.lastPoopDate', '', { type: 'date' }) + ti('plan.checkin.lastPoopTime', '', { type: 'time' }) + '</div>') +
      '</div>';
    h += fld(esc(sp.plan.dietLabel), ta('plan.checkin.diet', sp.plan.dietPh, { rows: 2 }));
    h += fld(esc(sp.plan.supplementLabel), ta('plan.checkin.supplement', sp.plan.supplementPh, { rows: 2 }));
    h += fld('외관과 특이점', ta('plan.checkin.look', sp.contract01.lookPh, { rows: 2 }));
    h += fld('지참품 / 요청', ta('plan.checkin.bring', '지참품 · 요청 사항', { rows: 2 }));
    h += '<div class="note"><b>적응 준비</b> ' + esc(sp.plan.adapt) + '</div>';
    h += '</section>';

    /* 02 */
    h += '<section class="card"><div class="sec-h"><span class="no">02</span><h3>기간별 급여와 관찰 일정</h3></div>';
    if (billingStart(b) > s.checkinDate) h += '<div class="note" style="margin:0 0 8px"><b>입실일 ' + esc(fmtMD(s.checkinDate)) + ' 무료 입실</b> — 입실 확인 항목은 01에 기록합니다.</div>';
    if (!days.length) h += '<div class="empty" style="padding:16px">입실·퇴실 날짜를 정하면 일차별 계획이 자동으로 배치됩니다.</div>';
    days.forEach(function (d) {
      var pd = p.days[d.i] || dayTemplate(b, d.i);
      var tag = String(pd.tag || '').replace(/^\d+일차\s*·?\s*/, '');
      h += '<div class="planrow"><div class="ph"><b>' + d.i + '일차</b><span class="dt">' + esc(fmtMD(d.date)) + '</span><span class="hint" style="font-size:11px">' + esc(tag) + '</span></div>' +
        '<div class="two">' + fld('급여 계획', ta('plan.days.' + d.i + '.feed', '', { rows: 2 })) + fld('확인하고 전달할 내용', ta('plan.days.' + d.i + '.check', '', { rows: 2 })) + '</div></div>';
    });
    h += '<div class="note">' + esc(sp.plan.daysNote) + '</div></section>';

    /* A5 급여계획 카드 (레오파드·크레스티드) */
    h += planFeedCardHTML(b, sp);

    /* 03 */
    h += '<section class="card"><div class="sec-h"><span class="no">03</span><h3>매일 지킬 사항</h3></div>' + ta('plan.dailyRules', '', { rows: 3 }) + '</section>';

    /* 04 */
    h += '<section class="card"><div class="sec-h"><span class="no">04</span><h3>환경 점검과 개체별 설정</h3></div>';
    h += '<div class="terms"><div class="t"><b>' + esc(sp.plan.envTempLabel || '온도와 습도') + '</b>' + esc(sp.plan.envTemp) + '</div><div class="t"><b>' + esc(sp.plan.envLightLabel || '조명과 보온') + '</b>' + esc(sp.plan.envLight) + '</div></div>';
    h += '<div class="grid2" style="margin-top:10px">' + fld('점등', ti('plan.envSet.on', '예: 08:00', { type: 'time' })) + fld('소등', ti('plan.envSet.off', '예: 20:00', { type: 'time' })) + fld('주간 조건', ti('plan.envSet.dayCond', sp.plan.envDayPh || '예: 바스킹 41℃ · 쿨존 25℃')) + fld('야간 조건', ti('plan.envSet.nightCond', sp.plan.envNightPh || '예: 22℃ 유지')) + '</div>';
    h += fld('조정 사항', ta('plan.envSet.adjust', '수의사 지시 · 개체별 조정', { rows: 2 }));
    h += '<div class="note">' + esc(CM.envNote) + '</div></section>';

    /* 05 */
    h += '<section class="card"><div class="sec-h"><span class="no">05</span><h3>기간별 변화 요약</h3></div>';
    h += '<p class="lead">날짜별 실측값은 일일 케어시트에 기록하고, 이 표에는 보호자에게 알릴 변화와 다음 관리 사항을 적습니다.</p>';
    if (!days.length) h += '<div class="empty" style="padding:16px">요약할 일차가 없습니다.</div>';
    days.forEach(function (d) {
      h += '<div class="planrow"><div class="ph"><b>' + d.i + '일차</b><span class="dt">' + esc(fmtMD(d.date)) + '</span></div><div class="grid2">';
      sp.plan.summaryRows.forEach(function (rowLabel, r) {
        var key = ['meal', 'poop', 'act', 'env', 'contact'][r];
        h += fld(esc(rowLabel), ti('plan.summary.' + d.i + '.' + key, ''));
      });
      h += '</div></div>';
    });
    h += '</section>';

    /* 06 */
    h += '<section class="card"><div class="sec-h"><span class="no">06</span><h3>건강 이상과 퇴실 인계</h3></div>';
    h += '<div class="terms"><div class="t"><b>이상 시 대응</b>' + esc(sp.plan.abnormal) + '</div></div>';
    h += '<div class="grid2" style="margin-top:10px">' + fld('진료 병원', ti('plan.out.hospital', '파충류 진료 병원')) + fld('병원 연락처', ti('plan.out.hospitalPhone', '', { mode: 'tel' })) +
      fld('마지막 식사', '<div class="inrow">' + ti('plan.out.lastMealDate', '', { type: 'date' }) + ti('plan.out.lastMealTime', '', { type: 'time' }) + '</div>') +
      fld('다음 식사', '<div class="inrow">' + ti('plan.out.nextMealDate', '', { type: 'date' }) + ti('plan.out.nextMealTime', '', { type: 'time' }) + '</div>') + '</div>';
    h += fld('퇴실 인계', multiGroup('plan.out.checks', CM.checkoutCheck, { tight: true }));
    h += fld('전달 사항', ta('plan.out.note', '보호자에게 전달할 사항', { rows: 2 }));
    h += '<div class="grid2">' + fld('퇴실 일시', '<div class="inrow">' + ti('plan.out.date', '', { type: 'date' }) + ti('plan.out.time', '', { type: 'time' }) + '</div>') + fld('인수자 / 담당', '<div class="inrow">' + ti('plan.out.receiver', '인수자') + ti('plan.out.staff', '담당') + '</div>') + '</div>';
    h += '<div class="note">관리 참고 · ' + esc(sp.plan.references.join(' · ')) + '</div></section>';
    return h;
  }

  /* ------------------------------------------------------------------ */
  /* 일일 케어시트                                                       */
  /* ------------------------------------------------------------------ */
  function ensureCareDate(b) {
    var days = careDays(b);
    if (!days.length) { state.careDate = ''; return; }
    var ok = days.some(function (d) { return d.date === state.careDate; });
    if (!ok) {
      var t = todayStr();
      state.careDate = days.some(function (d) { return d.date === t; }) ? t : days[0].date;
    }
  }

  /* 일일 케어시트 사진 영역 — 유형 칩(상태·사육장 / 배변) + 한 줄 메모 + 📷 사진 추가 + 날짜별 썸네일 */
  function photoGroupHTML(label, arr, cat) {
    if (!arr.length) return '';
    var h = '<div class="photo-group"><div class="pg-h"><b>' + esc(label) + '</b><span>' + arr.length + '장</span></div><div class="photo-grid">';
    arr.forEach(function (p) {
      var src = photoSrc(p.photoId);
      h += '<div class="photo-item' + (cat === 'stool' ? ' stool' : '') + '">';
      h += src
        ? '<button type="button" class="photo-thumb" data-act="lightbox" data-photo="' + esc(p.photoId) + '" data-cap="' + esc(p.caption || '') + '" aria-label="사진 확대"><img src="' + esc(src) + '" alt="' + esc(p.caption || label) + '"></button>'
        : '<div class="photo-thumb wait"><span>불러오는 중…</span></div>';
      h += '<div class="photo-meta"><span>' + esc(fmtSl(p.date)) + '</span>' + (p.caption ? '<b>' + esc(p.caption) + '</b>' : '') + '</div>';
      h += '<button type="button" class="photo-del" data-act="photoDel" data-id="' + esc(p.photoId) + '" title="사진 삭제">삭제</button>';
      h += '</div>';
    });
    h += '</div></div>';
    return h;
  }

  function carePhotoBlockHTML(b) {
    var date = state.careDate;
    if (!date) return '';
    var st = carePhotosOf(b.id, date, 'status');
    var stool = carePhotosOf(b.id, date, 'stool');
    var h = '<section class="card photo-card no-print" id="carePhotoCard">';
    h += '<div class="sec-h"><span class="no">📷</span><h3>사진 기록 <em>· ' + esc(fmtSl(date)) + '</em></h3><span class="sp"></span></div>';
    h += '<div class="photo-add">';
    h += '<div class="fchips" style="margin-bottom:8px">' + ['status', 'stool'].map(function (c) {
      return '<button type="button" class="chip' + (state.photoCat === c ? ' on' : '') + '" data-act="photoCat" data-cat="' + c + '">' + (c === 'status' ? '상태·사육장' : '💩 배변') + '</button>';
    }).join('') + '</div>';
    h += '<div class="photo-add-row"><input class="in" id="photoCaption" maxlength="200" value="' + esc(state.photoCaption) + '" placeholder="한 줄 메모 (선택) — 예: 입실 당일 사육장 세팅" autocomplete="off" aria-label="사진 한 줄 메모">' +
      '<button type="button" class="btn btn-lime btn-sm" data-act="photoPick" data-cat="' + esc(state.photoCat) + '" data-date="' + esc(date) + '">📷 사진 추가</button></div>';
    h += '</div>';
    h += '<div class="photo-lists">';
    h += photoGroupHTML('상태·사육장', st, 'status');
    h += photoGroupHTML('💩 배변', stool, 'stool');
    if (!st.length && !stool.length) h += '<div class="photo-none">이 날짜에 올린 사진이 없습니다. 사육장 세팅 · 상태 · 배변 사진을 남겨 보세요.</div>';
    h += '</div>';
    h += '</section>';
    return h;
  }

  function renderCare(b) {
    var sp = spOf(b); ensureCareDate(b);
    var days = careDays(b), curDay = null;
    days.forEach(function (d) { if (d.date === state.careDate) curDay = d; });
    var h = '';
    h += '<div class="doc-head"><div class="eyebrow">GECKODONIA HOTELING · DAILY CARE</div>' +
      '<div class="page-h" style="margin:0;flex-wrap:wrap"><h2>일일 케어시트 <em>· ' + esc(sp.name) + '</em></h2><span class="sp"></span>' +
      '<button type="button" class="btn btn-ghost btn-sm only-pc" data-act="preview" data-kind="care">미리보기</button><button type="button" class="btn btn-ghost btn-sm" data-act="print" data-kind="care">🖨 선택일 인쇄</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="print" data-kind="careall">🖨 전체 ' + days.length + '장 묶음</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="sendMail" data-type="feedback" title="선택한 날짜의 돌봄 기록을 보호자 이메일로 보냅니다">✉ 돌봄 피드백 메일</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="togglePrintStool" title="인쇄 시 배변 사진을 포함할지 선택합니다">💩 배변 사진 인쇄: ' + (state.printStool ? '포함' : '제외') + '</button>' +
      custToolbarHTML(b) + '</div>' +
      '<p>입실일부터 퇴실일까지 날짜별로 기록합니다 · 입력하면 자동 저장됩니다.</p></div>';

    h += '<div class="daytabs">';
    days.forEach(function (d) {
      var prog = careProgress(b, d.date);
      var pcnt = carePhotosOf(b.id, d.date, 'status').length + carePhotosOf(b.id, d.date, 'stool').length;
      h += '<button type="button" class="daytab' + (d.date === state.careDate ? ' on' : '') + (d.date === todayStr() ? ' today' : '') + '" data-act="day" data-date="' + d.date + '">' +
        '<b>' + esc(fmtSl(d.date)) + '</b><span>' + esc(d.label) + (prog >= 4 ? ' ●' : '') + (pcnt ? ' 📷' + pcnt : '') + '</span></button>';
    });
    h += '</div>';
    if (!curDay) return h + '<div class="empty"><b>날짜가 없습니다</b>계약서 02에서 입실일·퇴실일을 먼저 정해 주세요.</div>';

    var D = curDay.date, base = 'care.' + D + '.';
    var pillCls = curDay.role === 'free' ? 'free' : curDay.role === 'checkout' ? 'due' : 'stay';

    h += '<section class="card tight">';
    h += '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="sp-tag" style="--c:' + sp.accent + '"><i></i>' + esc(sp.name) + '</span><span style="flex:1"></span><span class="pill ' + pillCls + '">' + esc(curDay.label) + '</span></div>';
    h += '<div style="margin-top:10px;font-weight:900;font-size:17px;letter-spacing:-.03em">' + esc(fmtKo(D)) + '</div>';
    h += '<div class="grid2" style="margin-top:8px">' + fld('개체명', ti('pet.name', '개체 이름')) + fld('객실 / 담당', '<div class="inrow">' + ti(base + 'room', '객실') + ti(base + 'staff', '담당') + '</div>') + '</div>';
    h += fld('오늘의 계획', ta(base + 'plan', sp.care.feedPlanPh, { rows: 2 }));
    h += '</section>';

    /* 사진 기록 (선택) */
    h += carePhotoBlockHTML(b);

    /* 01 사육환경 */
    h += '<section class="card"><div class="sec-h"><span class="no">01</span><h3>사육환경 실측</h3></div>';
    if (sp.care.envNote) h += '<p class="lead">' + esc(sp.care.envNote) + '</p>';
    h += '<div class="envgrid">';
    sp.care.envRows.forEach(function (rowLabel, ri) {
      var rb = base + 'env.rows.' + ri + '.';
      h += '<div class="envrow"><div class="hdline"><b>' + esc(rowLabel) + '</b><span class="time"><input class="in" data-b="' + rb + 'time" type="time" value="' + esc(sval(rb + 'time')) + '" aria-label="' + esc(rowLabel) + ' 점검 시각"></span></div><div class="envcells">';
      sp.care.envCols.forEach(function (c) {
        h += '<div class="cell"><label>' + esc(c.label) + ' (' + esc(c.unit) + ')</label><div class="inrow"><input class="in" data-b="' + rb + c.key + '" inputmode="decimal" value="' + esc(sval(rb + c.key)) + '" placeholder="' + esc(c.ph || '') + '" aria-label="' + esc(c.label) + '"><span class="unit">' + esc(c.unit) + '</span></div></div>';
      });
      h += '<div class="cell wide"><label>확인자</label><input class="in" data-b="' + rb + 'by" value="' + esc(sval(rb + 'by')) + '" placeholder="확인자"></div>';
      h += '</div></div>';
    });
    h += '</div>';
    if (sp.id === 'bearded') {
      h += '<div class="grid2" style="margin-top:10px">' + fld('UVB', choiceGroup(base + 'env.uvb', ['점등', '소등'], { tight: true })) + fld('UVI 실측', ti(base + 'env.uvi', '예: 3.5', { mode: 'decimal' })) + '</div>';
    } else if (sp.id === 'leopard') {
      h += '<div class="grid2" style="margin-top:10px">' + fld('습식 은신처', choiceGroup(base + 'env.hide', sp.care.hideOptions, { tight: true })) + fld('조명', choiceGroup(base + 'env.light', sp.care.lightOptions, { tight: true })) + '</div>';
    } else {
      h += '<div class="grid2" style="margin-top:10px">' + fld('분무 시각', ti(base + 'env.mistTime', '', { type: 'time' })) + fld('분무 횟수', unitin(base + 'env.mistCount', '회', '예: 1', { mode: 'numeric' })) + '</div>';
      h += fld('분무 점검', multiGroup(base + 'env.mist', sp.care.mistChecks, { tight: true }));
    }
    h += '</section>';

    /* 02 급여와 음수 */
    var fb = base + 'feed.';
    h += '<section class="card"><div class="sec-h"><span class="no">02</span><h3>급여와 음수 관리</h3></div>';
    h += '<div class="grid2">' + fld('급여 시각', ti(fb + 'time', '', { type: 'time' })) + fld('급여 상태', choiceGroup(fb + 'status', [{ v: 'done', l: '급여함' }, { v: 'none', l: '급여 예정 없음' }, { v: 'hold', l: '보류' }], { tight: true })) + '</div>';
    h += fld('사유', ti(fb + 'reason', '보류·미급여 사유'));
    if (sp.id === 'bearded') {
      h += '<div class="grid2">' + fld('채소 종류', ti(fb + 'vegKind', '예: 치커리 · 로메인 · 청경채'), 'span2') + fld('제공량', unitin(fb + 'vegOffered', 'g', '제공', { mode: 'decimal' })) + fld('섭취량', unitin(fb + 'vegEaten', 'g', '섭취', { mode: 'decimal' })) + '</div>';
      h += boolBtn(fb + 'vegUnknown', '섭취량 미확인');
    } else if (sp.id === 'leopard') {
      h += '<div class="grid2">' + fld('먹이 곤충 — 종류와 크기', ti(fb + 'insectKind', '예: 귀뚜라미 4령')) + fld('급여 방법', ti(fb + 'insectMethod', '예: 핀셋 급여')) + '</div>';
    } else {
      h += '<div class="grid2">' + fld('전용 사료 — 제품명', ti(fb + 'formulaName', '예: 완전배합 사료')) + fld('분말 대 물', unitin(fb + 'formulaRatio', '대', '예: 1:2')) + fld('제공량', unitin(fb + 'formulaOffered', 'g', '제공', { mode: 'decimal' })) + '</div>';
    }
    h += '<div class="divider"></div>';
    h += '<div class="grid2">' + fld('곤충 — 제공', unitin(fb + 'insectGiven', '마리', '제공', { mode: 'numeric' })) + fld('곤충 — 섭취', unitin(fb + 'insectEaten', '마리', '섭취', { mode: 'numeric' })) + fld('곤충 — 회수', unitin(fb + 'insectReturned', '마리', '회수', { mode: 'numeric' })) + fld('회수 시각', ti(fb + 'insectReturnTime', '', { type: 'time' })) + '</div>';
    h += '<div class="opts tight" style="margin-top:6px">' + boolBtn(fb + 'insectNone', '곤충 해당 없음') + '</div>';
    if (sp.id === 'crested') {
      h += '<div class="divider"></div><div class="grid2">' + fld('사료 섭취량', unitin(fb + 'formulaEaten', 'g', '섭취', { mode: 'decimal' })) + fld('잔식 회수', ti(fb + 'leftoverTime', '', { type: 'time' })) + '</div>';
      h += '<div class="opts tight">' + boolBtn(fb + 'traceOnly', '흔적만 확인') + boolBtn(fb + 'unknown', '먹은 양 미확인') + '</div>';
    }
    h += '<div class="divider"></div>';
    h += fld('보충제 — 제품명과 사용량', ti(fb + 'supp', '예: 칼슘 D3 소량'));
    h += '<div class="opts tight">' + boolBtn(fb + 'suppNone', '보충제 사용 안 함') + '</div>';
    h += '<div class="divider"></div>';
    h += '<div class="grid2">' + fld('물 교체', ti(fb + 'waterTime', '', { type: 'time' })) + '</div>';
    h += '<div class="opts tight">' + boolBtn(fb + 'waterObs', '음수 관찰') + boolBtn(fb + 'waterUnknown', '음수 미확인') + boolBtn(fb + 'dishWash', '식기 세척') + boolBtn(fb + 'leftoverRemove', '잔식 제거') + '</div>';
    h += '</section>';

    /* 03 건강 상태와 행동 */
    var hb = base + 'health.';
    h += '<section class="card"><div class="sec-h"><span class="no">03</span><h3>건강 상태와 행동</h3></div>';
    h += '<div class="opts tight">' + boolBtn(hb + 'poopSeen', '배변 확인') + boolBtn(hb + 'poopMissed', '미관찰') + '</div>';
    h += '<div class="grid2" style="margin-top:8px">' + fld('배변 확인 시각', ti(hb + 'poopTime', '', { type: 'time' })) + fld('마지막 확인', ti(hb + 'poopLastDate', '', { type: 'date' })) + fld('변과 요산 상태', ti(hb + 'poopNote', '예: 정상 · 요산 흰색'), 'span2') + '</div>';
    h += '<div class="grid2">' + fld('활력 / 외관', choiceGroup(hb + 'vitality', ['평소와 같음', '감소', '기타'], { tight: true })) + fld('탈피', choiceGroup(hb + 'molt', ['없음', '진행 중', '잔여물'], { tight: true })) + '</div>';
    sp.care.observe.forEach(function (o) {
      if (o.type === 'multi') h += fld(esc(o.label), multiGroup(hb + o.key, o.options, { tight: true }));
      else if (o.type === 'single') h += fld(esc(o.label), choiceGroup(hb + o.key, o.options, { tight: true }));
      else h += fld(esc(o.label), ti(hb + o.key, o.ph || ''));
    });
    h += fld('마감 점검', multiGroup(hb + 'close', CM.closeChecks, { tight: true }));
    h += '</section>';

    /* 04 특이사항과 인계 */
    var ho = base + 'handover.';
    h += '<section class="card"><div class="sec-h"><span class="no">04</span><h3>특이사항과 인계</h3></div>';
    h += '<div class="grid2">' + fld('발견 / 조치', choiceGroup(ho + 'finding', [{ v: 'none', l: '특이사항 없음' }, { v: 'issue', l: '이상 발견' }], { tight: true })) + fld('발견 시각', ti(ho + 'issueTime', '', { type: 'time' })) + '</div>';
    h += fld('관찰 내용과 조치 결과', ta(ho + 'issueNote', '예: 식욕 감소 → 온도 확인 후 보호자 안내', { rows: 2 }));
    h += '<div class="grid2">' + fld('보호자 안내 시각', ti(ho + 'notifyTime', '', { type: 'time' })) + fld('연락 방법', multiGroup(ho + 'notifyVia', CM.notifyVia, { tight: true })) + '</div>';
    h += fld('전달 내용과 답변', ta(ho + 'notifyNote', '보호자에게 전달한 내용과 답변', { rows: 2 }));
    h += '<div class="grid2">' + fld('다음 급여', ti(ho + 'nextFeed', '예: 12/27 저녁')) + fld('재확인 시각', ti(ho + 'recheckTime', '', { type: 'time' })) + fld('인계할 사항', ti(ho + 'passNote', '예: 물 교체 완료'), 'span2') + '</div>';
    h += '<div class="grid2">' + fld('기록자', ti(ho + 'recorder', '기록자')) + fld('인수자', ti(ho + 'receiver', '인수자')) + fld('인계 시각', ti(ho + 'passTime', '', { type: 'time' })) + '</div>';
    h += '<div class="note">' + esc(CM.sheetFoot) + '</div>';
    h += '</section>';
    return h;
  }

  /* ------------------------------------------------------------------ */
  /* A5 가로 카드 (환경관리 · 급여계획 이미지 — 크루앱·고객뷰 공용)     */
  /* ------------------------------------------------------------------ */
  var CARD_DIR = 'cards/';
  var CARD_VER = '20261226h';
  function cardSrcOf(file) { return CARD_DIR + file + '?v=' + CARD_VER; }
  function cardTitleOf(sp, kind) {
    return sp.name + (kind === 'feed' ? ' 호텔링 급여 계획' : ' 호텔링 환경 관리') + ' (A5 가로)';
  }
  function a5FigHTML(sp, kind) {
    var file = sp.card && sp.card[kind]; if (!file) return '';
    var src = cardSrcOf(file), cap = cardTitleOf(sp, kind);
    return '<figure class="a5fig">' +
      '<button type="button" class="a5shot" data-act="imgzoom" data-src="' + esc(src) + '" data-cap="' + esc(cap) + '" aria-label="' + esc(cap) + ' 크게 보기">' +
      '<img src="' + esc(src) + '" alt="' + esc(cap) + ' 카드" width="1600" height="1128">' +
      '<span class="a5zoom">🔍 크게 보기</span></button>' +
      '<figcaption><b>A5 가로 카드</b> · 카드를 누르면 크게 볼 수 있고, 🖨 A5 가로 인쇄로 A5 1장에 맞춰 출력합니다.</figcaption></figure>';
  }

  function planFeedCardHTML(b, sp) {
    if (!sp.card || !sp.card.feed) return '';
    var f = sp.feed || {};
    var h = '<section class="card a5sec" id="planFeedCard" data-species="' + esc(sp.id) + '">' +
      '<div class="sec-h"><span class="no">A5</span><h3>급여계획 카드 <em>· ' + esc(sp.name) + '</em></h3><span class="sp"></span>' +
      '<button type="button" class="btn btn-lime btn-sm" data-act="print" data-kind="feed" title="급여계획 A5 카드를 A5 가로 1장으로 인쇄합니다">🖨 A5 가로 인쇄</button></div>';
    h += a5FigHTML(sp, 'feed');
    if (f.freq) {
      h += '<div class="feedkeys">';
      h += '<div class="fk-hd"><b>' + esc(f.freq) + '</b><span>' + esc(f.example || '') + (f.water ? ' · ' + esc(f.water) : '') + '</span></div>';
      h += '<div class="fk-days">' + (f.days || []).map(function (d) {
        return '<div class="fk-day"><i>' + esc(d.k) + '</i><b>' + esc(d.t) + '</b><span>' + esc(d.s) + '</span></div>';
      }).join('') + '</div>';
      h += (f.rows || []).map(function (r) {
        return '<div class="fk-row"><span class="l">' + esc(r.label) + '</span><b>' + esc(r.v) + '</b><span class="n">' + esc(r.note) + '</span></div>';
      }).join('');
      if (f.rules && f.rules.length) {
        h += '<div class="fk-rules"><b>' + esc(f.rulesTitle || '급여 수칙') + '</b><ul>' + f.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>';
      }
      if (f.footer && f.footer.length) h += '<div class="fk-foot">' + f.footer.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>';
      h += '</div>';
    }
    h += '</section>';
    return h;
  }

  /* ------------------------------------------------------------------ */
  /* 환경관리 가이드                                                     */
  /* ------------------------------------------------------------------ */
  function envCardHTML(sp) {
    var e = sp.env;
    var h = '<div class="envcard"><div class="env-hd">' +
      '<div class="mk"><img src="../../assets/gk_lime_t.png" alt="GECKODONIA"><span>GECKODONIA</span></div>' +
      '<div class="t"><h3>' + esc(e.title) + '</h3><p><i>' + esc(sp.latin) + '</i> · ' + esc(e.basedOn) + '</p></div>';
    if (e.headline) h += '<div class="light"><span>' + envIcon('sun') + esc(e.headline.label) + '</span><b>' + esc(e.headline.value) + '</b><small>' + esc(e.headline.sub) + '</small></div>';
    h += '</div><div class="envcard-in"><div class="env-tiles">';
    e.tiles.forEach(function (t) {
      var wide = String(t.v).length > 4;
      h += '<div class="env-tile ' + t.tone + '"><div class="k">' + esc(t.k) + '</div><div class="v' + (wide ? ' wide' : '') + '">' + esc(t.v) + (t.unit ? '<small>' + esc(t.unit) + '</small>' : '') + '</div><div class="s">' + esc(t.sub) + '</div></div>';
    });
    h += '</div><div class="env-rows">';
    e.rows.forEach(function (r) {
      h += '<div class="env-row"><span class="ic">' + envIcon(r.icon) + '</span><span class="lb">' + esc(r.label) + '</span><span class="vv">' + esc(r.v) + '</span><span class="nt">' + esc(r.note) + '</span></div>';
    });
    h += '</div>';
    if (e.callout) h += '<div class="env-callout"><span class="ic">' + envIcon('focus') + '</span><div><b>' + esc(e.callout.title) + '</b><p>' + esc(e.callout.body) + '</p></div></div>';
    h += '<div class="env-foot">';
    e.footer.forEach(function (f) { h += '<div>' + envIcon('check') + '<span>' + esc(f) + '</span></div>'; });
    h += '</div><div class="envsrc">관리 기준 · ' + esc(e.sources.join(' · ')) + '</div></div></div>';
    return h;
  }

  function envIcon(name) {
    var p = {
      drop: '<path d="M12 2.8s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
      moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
      focus: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3.2"/>',
      check: '<path d="M9 11l3 3 7-7"/><rect x="3.5" y="4" width="17" height="17" rx="3"/>',
      therm: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 9v7"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (p[name] || p.check) + '</svg>';
  }

  function renderEnv() {
    var sp = SP[state.envSpecies] || SP.bearded;
    var h = '<div class="doc-head"><div class="eyebrow">GECKODONIA HOTELING · ENVIRONMENT</div>' +
      '<div class="page-h" style="margin:0;flex-wrap:wrap"><h2>종별 환경관리 가이드</h2><span class="sp"></span>' +
      '<button type="button" class="btn btn-ghost btn-sm only-pc" data-act="preview" data-kind="env">미리보기</button><button type="button" class="btn btn-lime btn-sm" data-act="print" data-kind="env">🖨 A5 가로 인쇄</button></div>' +
      '<p>사육장에 붙여 두는 종별 기준표입니다. A5 가로 1장에 맞춰 출력됩니다.</p></div>';
    h += '<div class="fchips" style="margin-bottom:12px">' + ORDER.map(function (id) {
      var s = SP[id];
      return '<button type="button" class="chip' + (state.envSpecies === id ? ' on' : '') + '" data-act="envsp" data-id="' + id + '"><i class="dot" style="--c:' + s.accent + '"></i>' + esc(s.name) + '</button>';
    }).join('') + '</div>';
    h += '<div class="envgridcards">';
    if (sp.card && sp.card.env) h += '<div class="a5wrap">' + a5FigHTML(sp, 'env') + '</div>';
    h += '<div class="envcardwrap">' + (sp.card && sp.card.env ? '<div class="a5sub">앱 표시용 수치 카드</div>' : '') + envCardHTML(sp) + '</div></div>';
    h += '<p class="note">수치는 게코도니아 호텔링 원본 서식과 RSPCA 사육환경 안내 기준의 참고값입니다. 개체 건강 상태에 따라 수의사가 정한 조건이 우선합니다.</p>';
    $('envWrap').innerHTML = h;
    tagGen($('envWrap'));
  }

  /* ------------------------------------------------------------------ */
  /* 전자서명 패드                                                       */
  /* ------------------------------------------------------------------ */
  function initSigs(root) {
    var pads = root.querySelectorAll('.sigpad'); if (!pads.length) return;
    var b = cur(); if (!b) return;
    Array.prototype.forEach.call(pads, function (pad) {
      var canvas = pad.querySelector('canvas'); if (!canvas) return;
      var path = pad.getAttribute('data-sig');
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = canvas.getBoundingClientRect();
      var w = Math.max(1, Math.round(rect.width)), hgt = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
      var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#111'; ctx.fillStyle = '#111';
      var data = getP(b, path) || '';
      if (data) {
        var img = new Image();
        img.onload = function () { ctx.drawImage(img, 0, 0, w, hgt); };
        img.src = data;
        pad.classList.add('has');
      }
      var drawing = false, last = null;
      function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
      canvas.addEventListener('pointerdown', function (e) {
        e.preventDefault(); drawing = true; last = pos(e);
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        ctx.beginPath(); ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2); ctx.fill();
        pad.classList.add('has');
      });
      canvas.addEventListener('pointermove', function (e) {
        if (!drawing) return; e.preventDefault();
        var p = pos(e);
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        last = p;
      });
      function end() {
        if (!drawing) return; drawing = false;
        try { setP(b, path, canvas.toDataURL('image/png')); saveSoon(); } catch (err) {}
      }
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 문서 렌더                                                           */
  /* ------------------------------------------------------------------ */
  function renderDoc(tab, b) {
    var wrapEl = $(tab === 'contract' ? 'contractWrap' : tab === 'plan' ? 'planWrap' : 'careWrap');
    if (!wrapEl) return;
    bumpGen();
    if (!b) {
      wrapEl.innerHTML = '<div class="empty" style="margin-top:14px"><b>호텔링 기록이 없습니다</b>새 호텔링을 등록해 주세요.<div style="margin-top:12px"><button type="button" class="btn btn-lime" data-act="new">＋ 새 호텔링 등록</button></div></div>';
      tagGen(wrapEl);
      return;
    }
    ensureBooking(b);
    var html = pillsHTML();
    if (tab === 'contract') html += renderContract(b);
    else if (tab === 'plan') html += renderPlan(b);
    else html += renderCare(b);
    wrapEl.innerHTML = html;
    tagGen(wrapEl);
    if (tab === 'contract') { initSigs(wrapEl); updateDerived(); }
    updatePrintBar();
    hydratePhotos();
  }

  /* ------------------------------------------------------------------ */
  /* 이벤트                                                              */
  /* ------------------------------------------------------------------ */
  function onInput(e) {
    var t = e.target; if (!t || !t.dataset || !t.dataset.b) return;
    if (t.isConnected === false || isStaleTarget(t)) return; // 다시 그려져서 떨어져 나간 옛 입력칸의 뒤늦은 이벤트 무시
    var b = cur(); if (!b) return;
    var v0 = getP(b, t.dataset.b); if (String(v0 == null ? '' : v0) === String(t.value)) return; // 값이 그대로인 blur·change 는 저장하지 않는다
    setP(b, t.dataset.b, t.value);
    saveSoon();
    if (state.tab === 'contract') updateDerived();
  }

  function normalizeStay(b, path) {
    var s = b.stay;
    if (!s.checkinDate) return;
    if (path === 'stay.checkinDate') {
      s.billingStartDate = addDays(s.checkinDate, s.checkMode === 'same' ? 0 : 1);
      if (!s.checkoutDate || s.checkoutDate < s.billingStartDate) s.checkoutDate = addDays(s.billingStartDate, 3);
    } else if (path === 'stay.billingStartDate') {
      if (s.checkoutDate && s.checkoutDate < s.billingStartDate) s.checkoutDate = addDays(s.billingStartDate, 1);
    } else if (path === 'stay.checkoutDate') {
      var bs = billingStart(b);
      if (bs && s.checkoutDate && s.checkoutDate < bs) { s.checkoutDate = bs; toast('퇴실일을 과금 시작일로 맞췄어요', 'ok'); }
    }
  }

  function onSpeciesChange(b, id) {
    var sp = SP[id]; if (!sp) return;
    Object.keys(b.care).forEach(function (d) {
      var c = b.care[d]; if (!c || !c.health) return;
      sp.care.observe.forEach(function (o) { c.health[o.key] = o.type === 'multi' ? [] : ''; });
    });
  }

  function onChange(e) {
    var t = e.target; if (!t || !t.dataset || !t.dataset.b) return;
    if (t.isConnected === false || isStaleTarget(t)) return; // DOM 이 다시 그려지며 떨어진 입력칸의 change(blur) 로 최신 내용을 되돌아 덮어쓰지 않게
    var b = cur(); if (!b) return;
    var path = t.dataset.b, v = t.value;
    var v0 = getP(b, path); if (String(v0 == null ? '' : v0) === String(v)) return; // 값이 그대로인 change(blur) 는 저장하지 않는다
    setP(b, path, v);
    if (path === 'species') {
      onSpeciesChange(b, v);
      ensureBooking(b); saveSoon(); renderDoc(state.tab, b);
      toast(SP[v].name + ' 서식으로 바꿨어요', 'ok');
      return;
    }
    if (path === 'stay.checkinDate' || path === 'stay.checkoutDate' || path === 'stay.billingStartDate') {
      normalizeStay(b, path); ensureBooking(b); saveSoon(); renderDoc(state.tab, b);
      return;
    }
    if (path === 'contract.sign.actualOutDate') { ensureBooking(b); saveSoon(); renderDoc(state.tab, b); return; }
    saveSoon();
    if (state.tab === 'contract') updateDerived();
  }

  function onChoice(el) {
    var b = cur(); if (!b) return;
    var path = el.dataset.choice, val = el.dataset.val;
    var group = el.parentElement;
    if (group) Array.prototype.forEach.call(group.children, function (c) { if (c.dataset && c.dataset.choice === path) c.classList.toggle('on', c === el); });
    setP(b, path, val);
    if (path === 'stay.checkMode') {
      var s = b.stay; if (s.checkinDate) s.billingStartDate = addDays(s.checkinDate, val === 'same' ? 0 : 1);
      ensureBooking(b); saveSoon(); renderDoc(state.tab, b);
      return;
    }
    saveSoon();
    if (state.tab === 'contract') updateDerived();
  }

  function onMulti(el) {
    var b = cur(); if (!b) return;
    var path = el.dataset.multi, val = el.dataset.val;
    var arr = getP(b, path); if (!Array.isArray(arr)) arr = [];
    var i = arr.indexOf(val);
    if (i >= 0) arr.splice(i, 1); else arr.push(val);
    setP(b, path, arr);
    el.classList.toggle('on', i < 0);
    saveSoon();
  }

  function onBool(el) {
    var b = cur(); if (!b) return;
    var path = el.dataset.bool;
    var nv = !getP(b, path);
    setP(b, path, nv);
    el.classList.toggle('on', nv);
    saveSoon();
  }

  /* 보호자 서명 초기화(재요청) — 서버(hoteling_sign_reset)에서 guardianSign 만 지운 뒤 이 기기 사본도 비운다 */
  function clearGuardianSignature(b) {
    if (!b) return;
    function after(updatedAt) {
      var lb = findLocal(b.id) || b;
      setP(lb, 'contract.sign.guardianSign', '');
      if (lb.signatures) delete lb.signatures.guardian;
      if (updatedAt) {
        lb.updatedAt = updatedAt;
        state.syncMeta[lb.id] = { serverAt: updatedAt, pending: false };
        saveMeta();
      } else {
        markPending(lb.id);
      }
      writeStoreNow(); saveUI();
      renderAll();
      toast('보호자 서명을 초기화했습니다 · 고객이 링크에서 다시 서명할 수 있습니다', 'ok');
    }
    if (!syncOn()) { after(''); return; }
    var pre = (state.syncMeta[b.id] && state.syncMeta[b.id].pending) ? flushPending(true) : Promise.resolve();
    pre.then(function () {
      return apiPost({ action: 'hoteling_sign_reset', token: getToken(), id: b.id });
    }).then(function (res) {
      if (res && res.ok === true) { after(res.updatedAt || ''); return; }
      if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) { handleAuthLost(res.error); return; }
      toast((res && res.error) ? res.error : '서명을 초기화하지 못했습니다', 'err');
    }).catch(function () { toast('서명을 초기화하지 못했습니다', 'err'); });
  }

  function deleteBooking(b) {
    state.store.bookings = state.store.bookings.filter(function (x) { return x.id !== b.id; });
    state.selectedId = ''; pickDefaultBooking();
    writeStoreNow(); saveUI(); switchTab('list');
    delete state.syncMeta[b.id]; saveMeta();
    if (state.pendingDel.indexOf(b.id) < 0) state.pendingDel.push(b.id);
    savePendingDel();
    if (syncOn()) flushDeletes();
    toast('삭제했습니다');
  }

  function confirmInquiry(b) {
    if (!b || !b.inquiry) return;
    b.inquiry = false;
    b.confirmedAt = new Date().toISOString();
    b.confirmedBy = (state.user && state.user.name) || '';
    /* 계획서 '입실 확인' 칸에 계약서 04의 고객 입력값을 미리 옮겨 둔다 (비어 있을 때만) */
    try {
      var in4 = (b.contract && b.contract.intake) || {};
      if (!b.plan) b.plan = {};
      if (!b.plan.checkin) b.plan.checkin = {};
      var pc = b.plan.checkin;
      if (!pc.lastMealDate && in4.lastMealDate) pc.lastMealDate = in4.lastMealDate;
      if (!pc.lastPoopDate && in4.lastPoopDate) pc.lastPoopDate = in4.lastPoopDate;
      if (!pc.look && b.pet && b.pet.notes) pc.look = b.pet.notes;
      if (!pc.bring && in4.bring) pc.bring = in4.bring;
      if (!pc.diet) pc.diet = (b.species === 'bearded' && in4.food) || (b.species === 'leopard' && in4.foodKind) || (b.species === 'crested' && in4.formulaName) || '';
    } catch (e) {}
    b.updatedAt = new Date().toISOString(); markPending(b.id);
    writeStoreNow(); scheduleServerSave();
    toast('예약을 확정했습니다 · 상태가 자동으로 바뀝니다', 'ok');
    renderAll();
  }

  function copyInqLink() {
    var url = INQUIRY_URL;
    function done() { toast('고객 문의 링크를 복사했습니다', 'ok'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, url.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else toast('링크: ' + url, 'err');
      } catch (e) { toast('링크: ' + url, 'err'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(fallback);
    else fallback();
  }

  function sendHotelMail(b, type) {
    if (!b) return;
    if (!syncOn()) { toast('크루 로그인 후 메일을 보낼 수 있습니다', 'err'); return; }
    if (state.mailBusy) return;
    var email = String((b.guardian && b.guardian.email) || '').trim();
    var label = type === 'feedback' ? '돌봄 피드백 메일' : '계약서 요약 메일';
    if (!email) { toast('계약서 01에 보호자 이메일을 먼저 입력해 주세요', 'err'); return; }
    var date = type === 'feedback' ? (state.careDate || '') : '';
    var msg = '보호자 ' + email + ' 님께 ' + label + '을(를) 보낼까요?' + (type === 'feedback' && date ? '\n\n기록일: ' + date : '') + '\n\n보내기 전에 현재 입력 내용을 시트에 저장합니다.';
    if (!confirm(msg)) return;
    state.mailBusy = true;
    if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
    b.updatedAt = new Date().toISOString(); markPending(b.id); writeStoreNow();
    flushPending(true).then(function () {
      return apiPost({ action: 'hoteling_send_mail', token: getToken(), id: b.id, type: type === 'feedback' ? 'feedback' : 'contract', date: date });
    }).then(function (res) {
      state.mailBusy = false;
      if (res && res.ok === true) { toast(label + '을(를) ' + (res.to || email) + '(으)로 보냈습니다', 'ok'); return; }
      if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) { handleAuthLost(res.error); }
      toast((res && res.error) ? res.error : '메일을 보내지 못했습니다', 'err');
    }).catch(function () { state.mailBusy = false; toast('메일을 보내지 못했습니다', 'err'); });
  }

  /* ------------------------------------------------------------------ */
  /* 고객에게 발송 (전용 링크 · 메일 · 미리보기 · 재발급)                 */
  /* ------------------------------------------------------------------ */
  var sendState = { id: '', url: '', token: '', busy: false, result: '' };

  function closeSendSheet() {
    $('sendBg').classList.remove('on'); $('sendSheet').classList.remove('on');
  }
  function copyText(text, okMsg) {
    function done() { toast(okMsg || '복사했습니다', 'ok'); }
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else toast('링크: ' + text, 'err');
      } catch (e) { toast('링크: ' + text, 'err'); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(fallback);
    else fallback();
  }
  function copySendLink() { if (sendState.url) copyText(sendState.url, '고객 전용 링크를 복사했습니다'); }

  function renderSendBody(b, em) {
    var url = sendState.url;
    var g = (b && b.guardian) || {};
    var nm = String(g.name || '').trim(), ph = digits(g.phone || '');
    var authReady = !!nm && ph.length >= 4;
    var h = '';
    h += '<div class="send-link"><label>보호자 전용 링크</label><div class="urlrow"><input id="sendUrl" class="in" readonly value="' + esc(url) + '"><button type="button" class="btn btn-ghost btn-sm" id="sendCopy2">복사</button></div>' +
      '<p class="send-note">이 링크를 아는 분만 이 개체 1마리의 위탁계약서 · 호텔링 계획서 · 일일 케어시트를 읽기 전용으로 볼 수 있습니다.</p></div>';
    h += '<div class="send-auth' + (authReady ? '' : ' warn') + '"><b>🔐 접속 안내</b><span>보호자 성함 + 휴대폰 뒷자리 4자리</span>' +
      (authReady ? '' : '<em>보호자 성함·휴대폰이 비어 있으면 본인 확인을 통과할 수 없습니다. 계약서 01에서 입력해 주세요.</em>') + '</div>';
    h += '<div class="send-mailbox">' + (em ? '<b>보호자 이메일</b><span>' + esc(em) + '</span>' : '<b>보호자 이메일 미등록</b><span class="err">계약서 01에서 보호자 이메일을 입력해 주세요</span>') + '</div>';
    h += '<ol class="send-steps">' +
      '<li><b>✉ 이메일로 발송</b><span>계약서 · 계획서 · 케어시트 링크를 보호자 메일로 보냅니다.</span></li>' +
      '<li><b>🔗 링크 복사</b><span>카톡 · 문자 · 인스타그램 DM에 붙여넣어 보낼 수 있습니다.</span></li>' +
      '<li><b>👁 고객 화면 미리보기</b><span>보호자가 보게 될 화면을 새 탭에서 엽니다.</span></li>' +
      '<li><b>♻ 링크 재발급</b><span>오발송 시 기존 링크를 무효화하고 새 링크를 만듭니다.</span></li></ol>';
    if (sendState.result) h += '<div class="send-done">' + esc(sendState.result) + '</div>';
    $('sendBody').innerHTML = h;
    var c2 = $('sendCopy2'); if (c2) c2.addEventListener('click', copySendLink);
  }

  function openSendSheet(id) {
    var b = findLocal(id); if (!b) return;
    if (!syncOn()) { toast('크루 로그인 후 고객에게 발송할 수 있습니다', 'err'); return; }
    sendState = { id: id, url: '', token: '', busy: false, result: '' };
    var em = String((b.guardian && b.guardian.email) || '').trim();
    var sp = spOf(b);
    $('sendTitle').textContent = '고객에게 발송';
    $('sendSub').textContent = sp.name + ' · ' + (b.pet.name || '이름 미입력') + ' · ' + (b.guardian.name || '보호자 미입력');
    $('sendBody').innerHTML = '<div class="send-loading">전용 링크를 준비하고 있어요…</div>';
    $('sendEmailBtn').disabled = true; $('sendCopyBtn').disabled = true; $('sendPreviewBtn').disabled = true; $('sendRotateBtn').disabled = true;
    $('sendBg').classList.add('on'); $('sendSheet').classList.add('on');
    apiPost({ action: 'hoteling_share_link', token: getToken(), id: id }).then(function (res) {
      if (sendState.id !== id) return;
      if (!res || res.ok !== true) {
        if (res && !res.net && /로그인|만료|계정을 찾을 수/.test(String(res.error || ''))) handleAuthLost(res.error);
        $('sendBody').innerHTML = '<div class="send-err">' + esc((res && res.error) || '전용 링크를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.') + '</div>';
        return;
      }
      sendState.url = res.url || (VIEW_BASE + res.shareToken); sendState.token = res.shareToken || '';
      var bb = findLocal(id) || b;
      renderSendBody(bb, String((bb.guardian && bb.guardian.email) || '').trim());
      $('sendEmailBtn').disabled = false; $('sendCopyBtn').disabled = false; $('sendPreviewBtn').disabled = false; $('sendRotateBtn').disabled = false;
    }).catch(function () {
      if (sendState.id !== id) return;
      $('sendBody').innerHTML = '<div class="send-err">전용 링크를 만들지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.</div>';
    });
  }

  function doSendPortal() {
    var b = findLocal(sendState.id); if (!b || sendState.busy) return;
    var email = String((b.guardian && b.guardian.email) || '').trim();
    if (!email) { toast('계약서 01에서 보호자 이메일을 입력해 주세요', 'err'); return; }
    if (!String((b.guardian && b.guardian.name) || '').trim() || digits((b.guardian && b.guardian.phone) || '').length < 4) {
      toast('계약서 01의 보호자 성함·휴대폰을 먼저 입력해 주세요 (접속 본인 확인에 필요)', 'err'); return;
    }
    if (!confirm('보호자 ' + email + ' 님께 호텔링 현황 링크(계약서 · 계획서 · 케어시트)를 메일로 보낼까요?\n\n보내기 전에 현재 입력 내용을 시트에 저장합니다.')) return;
    sendState.busy = true; var btn = $('sendEmailBtn'); btn.disabled = true;
    b.updatedAt = new Date().toISOString(); markPending(b.id); writeStoreNow();
    flushPending(true).then(function () {
      return apiPost({ action: 'hoteling_send_mail', token: getToken(), id: sendState.id, type: 'portal' });
    }).then(function (res) {
      sendState.busy = false; btn.disabled = false;
      if (res && res.ok === true) {
        sendState.result = '✉ ' + (res.to || email) + '(으)로 호텔링 현황을 보냈습니다 · 접속 안내: 보호자 성함 + 휴대폰 뒷자리 4자리';
        toast('메일을 보냈습니다 · ' + (res.to || email), 'ok');
        var bb = findLocal(sendState.id) || b; renderSendBody(bb, email);
        return;
      }
      if (res && !res.net && /로그인|만료|올바르지|계정을 찾을 수/.test(String(res.error || ''))) handleAuthLost(res.error);
      toast((res && res.error) ? res.error : '메일을 보내지 못했습니다', 'err');
    }).catch(function () { sendState.busy = false; btn.disabled = false; toast('메일을 보내지 못했습니다', 'err'); });
  }

  function doRotateLink() {
    if (!sendState.id || sendState.busy) return;
    if (!confirm('링크를 재발급하면 지금까지 보내드린 기존 링크는 즉시 사용할 수 없게 됩니다.\n\n새 링크로 재발급할까요?')) return;
    sendState.busy = true; var btn = $('sendRotateBtn'); btn.disabled = true;
    apiPost({ action: 'hoteling_share_link', token: getToken(), id: sendState.id, rotate: true }).then(function (res) {
      sendState.busy = false; btn.disabled = false;
      if (res && res.ok === true) {
        sendState.url = res.url || (VIEW_BASE + res.shareToken); sendState.token = res.shareToken || '';
        sendState.result = '♻ 새 링크를 재발급했습니다. 기존 링크는 이제 열리지 않습니다.';
        var b = findLocal(sendState.id);
        renderSendBody(b, String((b && b.guardian && b.guardian.email) || '').trim());
        toast('링크를 재발급했습니다', 'ok');
        return;
      }
      if (res && !res.net && /로그인|만료|계정을 찾을 수/.test(String(res.error || ''))) handleAuthLost(res.error);
      toast((res && res.error) ? res.error : '링크를 재발급하지 못했습니다', 'err');
    }).catch(function () { sendState.busy = false; btn.disabled = false; toast('링크를 재발급하지 못했습니다', 'err'); });
  }

  /* ------------------------------------------------------------------ */
  /* 호텔링 기간 연장                                                     */
  /* ------------------------------------------------------------------ */
  var extState = { id: '', newDate: '', note: '' };

  function closeExtSheet() {
    $('extBg').classList.remove('on'); $('extSheet').classList.remove('on');
  }
  function openExtSheet(id) {
    var b = findLocal(id); if (!b) return;
    if (b.inquiry) { toast('문의접수 건은 예약 확정 후 연장할 수 있습니다', 'err'); return; }
    if (b.closed) { toast('완료된 호텔링은 연장할 수 없습니다', 'err'); return; }
    if (!b.stay.checkinDate || !b.stay.checkoutDate) { toast('입실일·퇴실일을 먼저 정해 주세요', 'err'); return; }
    extState = { id: id, newDate: addDays(b.stay.checkoutDate, 1), note: '' };
    $('extTitle').textContent = '호텔링 연장';
    var sp = spOf(b);
    $('extSub').textContent = sp.name + ' · ' + (b.pet.name || '이름 미입력') + ' · ' + (b.guardian.name || '보호자 미입력');
    $('extBg').classList.add('on'); $('extSheet').classList.add('on');
    renderExtBody();
  }
  function onExtQuick(el) {
    var b = findLocal(extState.id); if (!b) return;
    var n = Number(el.getAttribute('data-val')) || 0;
    if (n < 1) return;
    extState.newDate = addDays(b.stay.checkoutDate, n);
    renderExtBody();
  }
  function renderExtBody() {
    var b = findLocal(extState.id); if (!b) return;
    var sp = spOf(b), rate = rateOf(b), curOut = b.stay.checkoutDate;
    var minDate = addDays(curOut, 1);
    var newOut = extState.newDate || minDate;
    var addedDays = Math.max(0, diffDays(curOut, newOut));
    var addedFee = addedDays * rate;
    var newTotalDays = Math.max(0, diffDays(billingStart(b), newOut) + 1);   /* 퇴실일 포함 과금 */
    var newTotalFee = newTotalDays * rate;
    var preBefore = prepaidOf(b);
    var diff = newTotalFee - preBefore;
    var h = '';
    h += '<div class="ext-cur"><div><span>현재 퇴실일</span><b>' + esc(fmtKo(curOut)) + '</b></div><div><span>돌봄 유형</span><b>' + svcName(b.stay.service) + ' · 1일 ' + fmtWon(rate) + '</b></div></div>';
    h += '<div class="fld"><label>연장 기간 <span class="hint">빠른 선택</span></label><div class="opts" id="extQuick">';
    EXT_QUICK.forEach(function (n) {
      var target = addDays(curOut, n);
      h += '<button type="button" class="opt' + (newOut === target ? ' on' : '') + '" data-ext="quick" data-val="' + n + '">+' + n + '일</button>';
    });
    h += '</div></div>';
    h += '<div class="fld"><label for="extDate">새 퇴실일 <span class="hint">현재 퇴실일 다음 날 이후</span></label><input class="in" id="extDate" type="date" min="' + minDate + '" value="' + esc(newOut) + '"></div>';
    h += '<div class="ext-prev" id="extPrev">';
    h += '<div class="row"><span>기존 → 새 퇴실일</span><b>' + esc(fmtSlDow(curOut)) + ' → ' + (addedDays > 0 ? esc(fmtSlDow(newOut)) : '—') + '</b></div>';
    h += '<div class="row"><span>추가 일수 · 추가 요금</span><b>' + (addedDays > 0 ? '+' + addedDays + '일 · ' + fmtWon(addedFee) : '날짜를 선택해 주세요') + '</b></div>';
    h += '<div class="row"><span>변경 후 총 이용일 · 총 이용 금액</span><b>' + newTotalDays + '일 · ' + fmtWon(newTotalFee) + '</b></div>';
    h += '<div class="row total"><span>기존 결제액 대비 추가 정산 차액</span><b>' + (diff > 0 ? '+' + fmtWon(diff) + ' 추가' : diff < 0 ? fmtWon(-diff) + ' 환불' : '차액 없음') + '</b></div>';
    h += '<div class="lines">기존 선결제 ' + fmtWon(preBefore) + ' · 변경 후 총 이용 금액 ' + fmtWon(newTotalFee) + ' (' + newTotalDays + '일 × ' + fmtN(rate) + '원)</div>';
    if (extList(b).length) h += '<div class="lines">이미 연장 ' + extList(b).length + '회 · 누적 +' + extAddedDays(b) + '일</div>';
    h += '</div>';
    h += '<div class="fld" style="margin-top:10px"><label for="extNote">연장 메모 <span class="hint">선택 · 연장 이력에 기록</span></label><textarea class="in" id="extNote" rows="2" placeholder="예: 보호자 요청으로 2일 연장">' + esc(extState.note || '') + '</textarea></div>';
    h += '<p class="send-note">이미 기록한 케어시트는 그대로 유지되고, 새로 늘어난 날짜만 빈 케어시트로 추가됩니다. 적용하면 시트에 바로 저장됩니다.</p>';
    $('extBody').innerHTML = h;
    $('extDate').addEventListener('change', function () {
      extState.newDate = this.value;
      renderExtBody();
    });
    $('extNote').addEventListener('input', function () { extState.note = this.value; });
  }
  function applyExtension() {
    var b = findLocal(extState.id); if (!b) return;
    var curOut = b.stay.checkoutDate, newOut = extState.newDate;
    var addedDays = diffDays(curOut, newOut);
    if (!newOut || addedDays <= 0) { toast('새 퇴실일은 현재 퇴실일 다음 날 이후로 선택해 주세요', 'err'); return; }
    var rate = rateOf(b), addedFee = addedDays * rate;
    var preBefore = prepaidOf(b);
    if (!b.contract) b.contract = {};
    if (!b.contract.payment) b.contract.payment = { status: 'before', paidDate: '', staff: '' };
    if (prepaidFixedOf(b) === null) {
      b.contract.payment.prepaidAmount = preBefore;   // 기존 결제액(선결제) 고정 → 차액 정산
      b.contract.payment.prepaidDays = billingDays(b);
    }
    if (!Array.isArray(b.extensions)) b.extensions = [];
    b.extensions.push({
      prevCheckOut: curOut, newCheckOut: newOut, addedDays: addedDays, addedFee: addedFee,
      note: String(extState.note || '').trim().slice(0, 300),
      extendedAt: new Date().toISOString(), extendedBy: (state.user && state.user.name) || ''
    });
    b.stay.checkoutDate = newOut;
    ensureBooking(b);   // 기존 care 는 그대로, 새 날짜만 기본 케어시트로 추가
    b.updatedAt = new Date().toISOString(); markPending(b.id);
    writeStoreNow(); scheduleServerSave();
    closeExtSheet();
    toast('퇴실일을 ' + fmtSl(newOut) + '(으)로 연장했습니다 · +' + addedDays + '일 · ' + fmtWon(addedFee), 'ok');
    renderAll();
  }

  function onAct(el) {
    var act = el.dataset.act; var b = cur();
    if (act === 'new') { openSheet(); return; }
    if (act === 'open') {
      state.selectedId = el.dataset.id; var x = cur();
      if (x) { state.envSpecies = x.species; ensureCareDate(x); }
      saveUI(); switchTab('contract'); return;
    }
    if (act === 'pick') {
      state.selectedId = el.dataset.id; var y = cur();
      if (y) { state.envSpecies = y.species; ensureCareDate(y); }
      saveUI();
      if (state.tab === 'list') renderList();
      else if (state.tab === 'env') renderEnv();
      else renderDoc(state.tab, y);
      return;
    }
    if (act === 'day') { state.careDate = el.dataset.date; renderDoc('care', cur()); return; }
    if (act === 'photoCat') { state.photoCat = el.dataset.cat === 'stool' ? 'stool' : 'status'; renderDoc('care', cur()); return; }
    if (act === 'photoPick') { openPhotoPicker(el.dataset.cat, el.dataset.date || ''); return; }
    if (act === 'photoDel') { deletePhoto(el.dataset.id); return; }
    if (act === 'lightbox') { openLightbox(el.dataset.photo, el.dataset.cap || ''); return; }
    if (act === 'imgzoom') { openImageLb(el.dataset.src, el.dataset.cap || ''); return; }
    if (act === 'togglePrintStool') { state.printStool = !state.printStool; renderDoc('care', cur()); return; }
    if (act === 'print') { doPrint(el.dataset.kind); return; }
    if (act === 'preview') { openPreview(el.dataset.kind); return; }
    if (act === 'printNow') { window.print(); return; }
    if (act === 'closePreview') { closePreview(); return; }
    if (act === 'toggleDone') {
      if (!b) return;
      b.closed = !b.closed; b.closedAt = b.closed ? new Date().toISOString() : '';
      b.updatedAt = new Date().toISOString(); markPending(b.id);
      writeStoreNow(); scheduleServerSave();
      toast(b.closed ? '완료 처리했습니다' : '완료를 해제했습니다', 'ok'); renderAll(); return;
    }
    if (act === 'sync') { syncNow({ manual: true }); return; }
    if (act === 'resetHost') {
      if (!b) return;
      b.contract.host = defaultHost(); saveSoon(); renderDoc('contract', b);
      toast('게코도니아 기본값으로 되돌렸어요', 'ok'); return;
    }
    if (act === 'delete') {
      if (!b) return;
      if (confirm('이 호텔링 기록을 삭제할까요? 되돌릴 수 없습니다.')) deleteBooking(b);
      return;
    }
    if (act === 'sigclear') {
      if (!b) return;
      var p = el.dataset.sig; setP(b, p, '');
      var box = el.closest('.sigbox'); var pad = box && box.querySelector('.sigpad');
      if (pad) {
        var c = pad.querySelector('canvas');
        if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
        pad.classList.remove('has');
      }
      saveSoon(); return;
    }
    if (act === 'sigReset') {
      if (!b) return;
      if (!confirm('보호자 서명을 초기화하고 고객이 다시 서명할 수 있게 할까요?\n\n지금 저장된 보호자 서명이 삭제되며, 고객이 전용 링크에서 다시 서명해 제출해야 합니다.')) return;
      clearGuardianSignature(b); return;
    }
    if (act === 'envsp') { state.envSpecies = el.dataset.id; saveUI(); renderEnv(); updatePrintBar(); return; }
    if (act === 'spfilter') { state.spFilter = el.dataset.id; saveUI(); renderList(); return; }
    if (act === 'stfilter') { state.stFilter = el.dataset.id; saveUI(); renderList(); return; }
    if (act === 'confirmInquiry') { confirmInquiry(b); return; }
    if (act === 'copyInqLink') { copyInqLink(); return; }
    if (act === 'sendMail') { sendHotelMail(b, el.dataset.type); return; }
    if (act === 'sendPortal') { openSendSheet(el.dataset.id || (b && b.id)); return; }
    if (act === 'openExt') { openExtSheet(el.dataset.id || (b && b.id)); return; }
    if (act === 'export') { exportJSON(); return; }
    if (act === 'import') { var f = $('importFile'); if (f) { f.value = ''; f.click(); } return; }
  }

  function exportJSON() {
    var data = { app: 'geckodonia-hoteling', v: STORE_VER, exportedAt: new Date().toISOString(), bookings: state.store.bookings };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var a = document.createElement('a'), d = new Date();
    var name = 'geckodonia-hoteling-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
    toast('JSON 백업 파일을 저장했습니다', 'ok');
  }

  function importJSONFile(file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var j = JSON.parse(String(r.result));
        var arr = Array.isArray(j) ? j : (j && Array.isArray(j.bookings) ? j.bookings : null);
        if (!arr) { toast('호텔링 백업 파일이 아닙니다.', 'err'); return; }
        if (!confirm('현재 저장된 호텔링 ' + state.store.bookings.length + '건을 백업 파일의 ' + arr.length + '건으로 바꿀까요?')) return;
        var clean = arr.filter(function (x) { return x && x.id && x.species && SP[x.species]; });
        clean.forEach(function (x) { ensureBooking(x); });
        state.store = { v: STORE_VER, createdAt: new Date().toISOString(), bookings: clean };
        state.syncMeta = {}; saveMeta();
        state.selectedId = ''; pickDefaultBooking(); writeStoreNow(); saveUI(); renderAll();
        if (syncOn()) syncNow();
        toast(clean.length + '건을 불러왔습니다', 'ok');
      } catch (e) { toast('파일을 읽지 못했습니다: ' + e.message, 'err'); }
    };
    r.readAsText(file);
  }

  /* ------------------------------------------------------------------ */
  /* 새 호텔링 등록 시트                                                 */
  /* ------------------------------------------------------------------ */
  var nb = { species: 'bearded', checkin: '', checkout: '', checkMode: 'free', service: 'special', checkoutTouched: false };

  function nbBillingStart() { return nb.checkin ? addDays(nb.checkin, nb.checkMode === 'free' ? 1 : 0) : ''; }
  function nbDays() { var bs = nbBillingStart(); if (!bs || !nb.checkout) return 0; var d = diffDays(bs, nb.checkout) + 1; return d > 0 ? d : 0; }

  function renderNb() {
    var spN = SP[nb.species] || SP.bearded, szN = sizeLabelOfSp(spN);
    $('nbSpecies').innerHTML = ORDER.map(function (id) { var s = SP[id]; return '<button type="button" class="opt' + (nb.species === id ? ' on' : '') + '" data-nb="species" data-val="' + id + '">' + esc(s.name) + ' <small style="opacity:.6;font-size:10.5px">' + esc(sizeLabelOfSp(s)) + '</small></button>'; }).join('');
    $('nbFree').innerHTML = '<button type="button" class="opt' + (nb.checkMode === 'free' ? ' on' : '') + '" data-nb="checkMode" data-val="free">전날 무료 입실</button><button type="button" class="opt' + (nb.checkMode === 'same' ? ' on' : '') + '" data-nb="checkMode" data-val="same">예약일 입실</button>';
    $('nbService').innerHTML = '<button type="button" class="opt' + (nb.service === 'special' ? ' on' : '') + '" data-nb="service" data-val="special">' + svcName('special') + ' · 주력 · ' + szN + ' 1일 ' + fmtN(spN.rates.special) + '원</button><button type="button" class="opt' + (nb.service === 'general' ? ' on' : '') + '" data-nb="service" data-val="general">' + svcName('general') + ' · 건강한 아이 할인 · ' + szN + ' 1일 ' + fmtN(spN.rates.general) + '원</button>';
    $('nbCheckin').value = nb.checkin; $('nbCheckout').value = nb.checkout;
    var sp = SP[nb.species], days = nbDays(), rate = sp.rates[nb.service], bs = nbBillingStart();
    var lines = (nb.checkMode === 'free' && nb.checkin) ? esc(fmtKo(nb.checkin)) + '은 <b>무료 입실</b>입니다. ' + (bs ? esc(fmtKo(bs)) + '부터 과금합니다.' : '') : '입실일부터 과금합니다.';
    $('nbCalc').innerHTML = '<div class="lines">' + lines + '</div>' +
      '<div class="row"><span>' + esc(sp.name) + ' · ' + svcName(nb.service) + '</span><b>' + days + '일분(퇴실일 포함)</b></div>' +
      '<div class="row total"><span>선결제 예정</span><b>' + (days > 0 ? fmtN(days * rate) + '원' : '퇴실일을 정해 주세요') + '</b></div>';
  }

  function openSheet() {
    var t = todayStr();
    nb.species = 'bearded'; nb.checkin = t; nb.checkMode = 'free'; nb.service = 'special'; nb.checkoutTouched = false;
    nb.checkout = addDays(nbBillingStart(), 3);
    $('nbName').value = ''; $('nbPhone').value = ''; $('nbPet').value = ''; $('nbWeight').value = '';
    renderNb();
    $('sheetBg').classList.add('on'); $('sheet').classList.add('on');
    setTimeout(function () { try { $('nbName').focus(); } catch (e) {} }, 260);
  }
  function closeSheet() { $('sheetBg').classList.remove('on'); $('sheet').classList.remove('on'); }

  function saveNewBooking() {
    var checkin = nb.checkin, checkout = nb.checkout;
    if (!checkin || !checkout) { toast('입실일과 퇴실일을 정해 주세요', 'err'); return; }
    var bs = addDays(checkin, nb.checkMode === 'free' ? 1 : 0);
    if (checkout < bs) { toast(nb.checkMode === 'free' ? '전날 무료 입실은 퇴실일이 입실일 다음 날 이후여야 합니다' : '퇴실일은 입실일과 같거나 그 이후여야 합니다', 'err'); return; }
    var b = createBooking({
      species: nb.species,
      guardian: { name: $('nbName').value.trim(), phone: $('nbPhone').value.trim() },
      pet: { name: $('nbPet').value.trim(), weight: digits($('nbWeight').value) },
      stay: { checkinDate: checkin, checkoutDate: checkout, checkMode: nb.checkMode, billingStartDate: bs, service: nb.service }
    });
    b.contract.sign.date = todayStr();
    b.updatedAt = new Date().toISOString();
    state.store.bookings.push(b);
    state.selectedId = b.id; state.envSpecies = b.species; ensureCareDate(b);
    markPending(b.id);
    writeStoreNow(); saveUI(); closeSheet();
    scheduleServerSave();
    if (state.tab === 'list' || state.tab === 'env') switchTab('contract'); else { saveUI(); switchTab('contract'); }
    toast('새 호텔링을 등록했습니다', 'ok');
  }

  function bindStaticEvents() {
    $('gateLocal').addEventListener('click', function () { state.user = null; state.localMode = true; startApp(); });
    $('tabs').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tab]'); if (b) switchTab(b.dataset.tab);
    });
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var exq = t.closest('[data-ext]'); if (exq) { onExtQuick(exq); return; }
      var ch = t.closest('[data-choice]'); if (ch) { onChoice(ch); return; }
      var mb = t.closest('[data-multi]'); if (mb) { onMulti(mb); return; }
      var bl = t.closest('[data-bool]'); if (bl) { onBool(bl); return; }
      var act = t.closest('[data-act]'); if (act) { onAct(act); return; }
      var nbb = t.closest('[data-nb]'); if (nbb) {
        var k = nbb.getAttribute('data-nb');
        nb[k] = nbb.getAttribute('data-val');
        if (k === 'checkin' || k === 'checkMode') { if (!nb.checkoutTouched) nb.checkout = addDays(nbBillingStart(), 3); }
        renderNb(); return;
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target;
      if (t && t.classList && t.classList.contains('bcard') && t.dataset && t.dataset.act === 'open') { e.preventDefault(); onAct(t); }
    });
    $('sendBg').addEventListener('click', closeSendSheet);
    $('sendClose').addEventListener('click', closeSendSheet);
    $('sendEmailBtn').addEventListener('click', doSendPortal);
    $('sendCopyBtn').addEventListener('click', copySendLink);
    $('sendPreviewBtn').addEventListener('click', function () { if (sendState.url) window.open(sendState.url, '_blank', 'noopener'); else toast('링크를 준비하고 있어요', 'err'); });
    $('sendRotateBtn').addEventListener('click', doRotateLink);
    $('extBg').addEventListener('click', closeExtSheet);
    $('extClose').addEventListener('click', closeExtSheet);
    $('extCancel').addEventListener('click', closeExtSheet);
    $('extApply').addEventListener('click', applyExtension);
    $('nbCheckin').addEventListener('change', function () {
      nb.checkin = this.value;
      if (!nb.checkoutTouched) nb.checkout = addDays(nbBillingStart(), 3);
      renderNb();
    });
    $('nbCheckout').addEventListener('change', function () { nb.checkout = this.value; nb.checkoutTouched = true; renderNb(); });
    $('nbSave').addEventListener('click', saveNewBooking);
    $('nbCancel').addEventListener('click', closeSheet);
    $('nbClose').addEventListener('click', closeSheet);
    $('sheetBg').addEventListener('click', closeSheet);
    $('photoFile').addEventListener('change', onPhotoFileChange);
    $('lightbox').addEventListener('click', function (e) { if (e.target && e.target.id === 'lbImg') return; closeLightbox(); });
    $('lbClose').addEventListener('click', closeLightbox);
    document.addEventListener('input', function (e) { var t = e.target; if (t && t.id === 'photoCaption') state.photoCaption = t.value; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if ($('lightbox') && !$('lightbox').hidden) closeLightbox(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if ($('extSheet').classList.contains('on')) closeExtSheet(); else if ($('sendSheet').classList.contains('on')) closeSendSheet(); else if ($('sheet').classList.contains('on')) closeSheet(); else if ($('printRoot').classList.contains('preview')) closePreview(); } });
    // 다른 기기·직원이 바로 수정해도 다시 열었을 때 최신 상태를 받는다
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && syncOn() && !state.syncing && Date.now() - state.lastSyncAt > 8000) syncNow();
    });
    window.addEventListener('online', function () { if (syncOn()) { flushPending(); syncNow(); } });
    setInterval(function () { if (state.syncKind === 'synced' && !state.syncing && !state.saving) refreshSyncBadge(); }, 30000);
  }

  /* ================================================================== */
  /* 인쇄 (라이트 톤 · A4/A5 자동 용지 규격)                              */
  /* ================================================================== */
  var lastPrintKind = '';

  function pv(v, minw) {
    var s = (v == null || v === '') ? '&nbsp;' : esc(v);
    return '<span class="kw"' + (minw ? ' style="min-width:' + minw + '"' : '') + '>' + s + '</span>';
  }
  function pck(label, on) { return '<span class="ck' + (on ? ' on' : '') + '">' + (on ? '☑' : '☐') + ' ' + esc(label) + '</span>'; }
  function pSingle(options, curVal) {
    var arr = Array.isArray(curVal) ? curVal.slice() : (curVal == null || curVal === '' ? [] : [curVal]);
    return optList(options).map(function (x) { var on = arr.indexOf(x.v) >= 0; return pck(x.l, on); }).join('');
  }
  function dtKw(date, time) {
    var t = date ? (fmtKo(date) + ' ' + (time || '시 분')) : '년      월      일          시        분';
    return pv(t, '44mm');
  }
  function pFld(label, inner) { return '<div class="pfld"><i>' + esc(label) + '</i>' + inner + '</div>'; }

  function pHead(title, meta) {
    return '<div class="ph-in"><img src="../../assets/gk_black_t.png" alt="GECKODONIA">' +
      '<div class="bn"><b>GECKODONIA IN 펫코도니아 파충류센터</b><span>(주)게코도니아 · 서울특별시 강남구 언주로 627, 6층 (논현동)</span></div>' +
      '<div class="mt"><b>' + esc(title) + '</b>' + esc(meta || '') + '</div></div>';
  }
  function pFoot(left, right) {
    return '<div class="pfoot"><span>' + esc(left) + '</span><span><b>GECKODONIA HOTELING</b> · ' + esc(right || '') + '</span></div>';
  }
  function psig(roleLabel, who, sig, note) {
    return '<div class="psig"><div class="sl"><span>' + esc(roleLabel) + '</span><b>' + esc(who || '') +
      (note ? ' <i style="font-style:normal;font-weight:500;color:#555;font-size:6.6pt">' + esc(note) + '</i>' : '') + '</b></div>' +
      '<div class="simg">' + (sig ? '<img src="' + sig + '" alt="서명">' : '<span class="blank"></span>') + '</div>' +
      '<div class="sd"><span>' + (who ? esc(who) : '성명') + '</span><span>(서명)</span></div></div>';
  }
  function psigMini(who, sig) {
    return '<div style="min-height:11mm;display:flex;flex-direction:column;justify-content:flex-end;gap:0.6mm">' +
      (sig ? '<img src="' + sig + '" alt="서명" style="max-height:9.5mm;max-width:100%;align-self:flex-start">' : '<span style="display:block;width:100%;height:6mm;border-bottom:0.8px solid #666"></span>') +
      '<div style="line-height:1.3">' + pv(who || '', '22mm') + ' <span style="font-size:6.4pt;color:#666">(서명)</span></div></div>';
  }

  /* ---------------- 1. 위탁계약서 (A4 세로 2장) ---------------- */
  function printContractSheets(b) {
    var sp = spOf(b), c = b.contract, host = c.host || CENTER_DEFAULT, s = b.stay;
    var sg = c.sign || {}, pay = c.payment || {}, em = c.emergency || {}, in4 = c.intake || {};
    var n = billingDays(b), rate = rateOf(b), pre = prepaidOf(b), bs = billingStart(b);
    var mode = s.checkMode === 'same' ? 'same' : 'free';
    var addr = host.address || CENTER_DEFAULT.address;
    var phone = host.phone ? ' · 전화 ' + host.phone : '';

    /* -------- 1쪽 : 01 ~ 03 -------- */
    var p1 = '<div class="psheet a4"><div class="pin">';
    p1 += pHead('파충류 호텔링 위탁계약서', '계약일 ' + (sg.date ? fmtKo(sg.date) : '—') + ' · 1 / 2');
    p1 += '<div class="ptitle"><h2>파충류 호텔링 위탁계약서 <em>· ' + esc(sp.name) + '</em></h2>' +
      '<p>보호자는 아래 개체를 맡기고, 수탁자는 합의한 기간과 방법에 따라 개체를 안전하게 돌봅니다.</p></div>';
    var profP = profilePhotoOf(b.id);
    if (profP && photoSrc(profP.photoId)) {
      p1 += '<div class="pprofile"><img src="' + esc(photoSrc(profP.photoId)) + '" alt="프로필 사진"><div><b>' + esc(b.pet.name || '개체') + '</b><span>' + esc(sp.name) + ' · 개체 프로필 사진</span></div></div>';
    }

    /* 01 */
    p1 += '<div class="psec"><div class="psec-h"><span class="no">01</span><h3>계약 당사자와 위탁 개체</h3></div><table class="ptable">';
    p1 += '<tr><th class="kh">수탁자 상호</th><td>' + esc(host.brand || CENTER_DEFAULT.brand) + (host.corp ? ' <span style="font-size:7pt;color:#444">' + esc(host.corp) + '</span>' : '') + '</td><th class="kh">전화번호</th><td>' + pv(host.phone || '') + '</td></tr>';
    p1 += '<tr><th class="kh">영업장 주소</th><td colspan="3">' + esc(addr) + '</td></tr>';
    p1 += '<tr><th class="kh">위탁업 허가</th><td colspan="3">야생동물 위탁관리업 허가번호 ' + pv(host.permitNo || '', '66mm') + ' &nbsp; ' + pck('허가 대상 외', !!host.permitExempt) + '</td></tr>';
    p1 += '<tr><th class="kh">보호자 성명</th><td>' + pv(b.guardian.name, '40mm') + '</td><th class="kh">휴대전화</th><td>' + pv(b.guardian.phone, '36mm') + '</td></tr>';
    p1 += '<tr><th class="kh">종 / 품종</th><td>' + esc(sp.name) + ' / ' + pv(b.pet.breed, '28mm') + '</td><th class="kh">이름 / 나이</th><td>' + pv(b.pet.name, '24mm') + ' / ' + pv(b.pet.age ? (b.pet.age + ' ' + (b.pet.ageUnit || '')) : '', '18mm') + '</td></tr>';
    p1 += '<tr><th class="kh">색상 / 모프</th><td>' + pv(b.pet.morph, '40mm') + '</td><th class="kh">성별 / 체중</th><td>' + pSingle(['수', '암', '미상'], b.pet.sex) + ' ' + pv(b.pet.weight, '12mm') + ' g</td></tr>';
    if (sp.id === 'leopard') {
      p1 += '<tr><th class="kh">입실 시 외관 — 꼬리</th><td colspan="3">' + pSingle(sp.contract01.tailOptions, b.pet.tail) + '</td></tr>';
      p1 += '<tr><th class="kh">눈 주변·발가락</th><td colspan="3">' + pv(b.pet.notes, '145mm') + ' <span style="font-size:7pt;color:#555">(탈피 잔여물, 상처 등)</span></td></tr>';
    } else if (sp.id === 'crested') {
      p1 += '<tr><th class="kh">입실 시 외관 — 꼬리</th><td colspan="3">' + pSingle(sp.contract01.tailOptions, b.pet.tail) + ' &nbsp; <b style="font-size:7.6pt">발가락 부착력</b> ' + pSingle(sp.contract01.gripOptions, b.pet.grip) + '</td></tr>';
      p1 += '<tr><th class="kh">피부·발가락</th><td colspan="3">' + pv(b.pet.notes, '145mm') + ' <span style="font-size:7pt;color:#555">(탈피 잔여물, 상처 등)</span></td></tr>';
    } else {
      p1 += '<tr><th class="kh">특이사항</th><td colspan="3">' + pv(b.pet.notes, '145mm') + ' <span style="font-size:7pt;color:#555">(외관상 특징, 기존 상처 등)</span></td></tr>';
    }
    p1 += '</table></div>';

    /* 02 */
    p1 += '<div class="psec"><div class="psec-h"><span class="no">02</span><h3>입실과 과금 시작</h3></div>';
    p1 += '<div class="pnote">예약일 하루 전 입실은 무료입니다. 입실 시각은 미리 협의하며, 이용료는 예약 시작일부터 퇴실일까지(퇴실일 포함) 계산합니다.</div>';
    p1 += '<table class="ptable"><tr><th class="kh">입실 예정</th><td>' + dtKw(s.checkinDate, s.checkinTime) + '</td><th class="kh">퇴실 예정</th><td>' + dtKw(s.checkoutDate, s.checkoutTime) + '</td></tr>';
    var peEnd = prepaidEndOf(b);
    p1 += '<tr><th class="kh">예약 시작</th><td>' + dtKw(bs, s.billingStartTime) + ' ' + pck('전날 무료 입실', mode === 'free') + pck('예약일 입실', mode === 'same') + '</td>' +
      '<th class="kh">선결제 종료</th><td>' + pv(peEnd ? fmtKo(peEnd) + ' 까지' : '', '38mm') + ' <span style="font-size:7pt;color:#555">퇴실일 포함 과금</span></td></tr></table>';
    if (mode === 'free' && s.checkinDate && bs && bs > s.checkinDate) {
      p1 += '<div class="pnote">무료 입실 &nbsp;— &nbsp;' + esc(fmtKo(s.checkinDate)) + '은 무료입니다. 예약 시작일인 ' + esc(fmtKo(bs)) + ' ' + esc(s.billingStartTime || '') + '부터 과금합니다 (퇴실일 포함).</div>';
    }
    if (s.checkoutDate) {
      p1 += '<div class="pnote">' + n + '일분(퇴실일 포함) &nbsp;— &nbsp;' + esc(fmtKo(bs)) + ' ~ ' + esc(fmtKo(s.checkoutDate)) + ' · 퇴실 예정일을 넘기면 초과 요금이 적용됩니다.</div>';
    }
    p1 += '</div>';

    /* 03 */
    p1 += '<div class="psec"><div class="psec-h"><span class="no">03</span><h3>서비스 선택과 결제</h3></div><table class="ptable">';
    p1 += '<tr><td style="width:50%">' + pck('케어호텔링', s.service === 'special') + ' <b>1일 ' + fmtN(sp.rates.special) + '원</b><br><span style="font-size:7pt;color:#333">' + esc(CM.rateDesc.special) + '</span></td>' +
      '<td>' + pck('일반호텔링', s.service !== 'special') + ' <b>1일 ' + fmtN(sp.rates.general) + '원</b><br><span style="font-size:7pt;color:#333">' + esc(CM.rateDesc.general) + '</span></td></tr></table>';
    p1 += '<div class="pcalc"><span>선결제 금액</span><span>' + (prepaidFixedOf(b) !== null ? ('기존 선결제 유지' + (extList(b).length ? ' · 연장 +' + extAddedDays(b) + '일' : '')) : (n + '일분(퇴실일 포함) × ' + fmtN(rate) + '원 =')) + '</span><b>' + fmtN(pre) + '원</b></div>';
    p1 += '<table class="ptable" style="margin-top:1.4mm"><tr><th class="kh">결제 확인</th><td>' + pSingle([{ v: 'before', l: '결제 전' }, { v: 'paid', l: '수납 완료' }], pay.status || 'before') + ' 결제일 ' + pv(pay.paidDate ? fmtKo(pay.paidDate) : '년    월    일', '32mm') + ' 담당자 ' + pv(pay.staff, '24mm') + '</td></tr>';
    p1 += '<tr><th class="kh">초과분 후정산</th><td>초과 1일당 위에서 선택한 요금을 적용합니다. ' + pv(c.overPolicy, '105mm') + '</td></tr></table>';
    p1 += '<div class="pterms"><div class="t"><b>추가 결제</b>선결제 기간을 넘긴 경우 퇴실 시 초과분만 결제합니다. 1일 미만의 초과 요금은 입실 전에 합의하여 위 칸에 적습니다. 조기 퇴실 시 사용하지 않은 선결제액은 환불합니다.</div>' +
      '<div class="t"><b>요금 변경</b>케어호텔링·일반호텔링을 변경할 때는 보호자에게 사유와 적용 시점, 금액을 알리고 사전 동의를 받습니다. 같은 이용일에 두 요금을 중복해서 부과하지 않습니다.</div>' +
      '<div class="t box"><b>별도 합의 사항</b> ' + pv(c.extraAgree, '148mm') + '</div></div>';
    p1 += '</div>';
    p1 += pFoot('게코도니아 파충류센터 · ' + addr + phone, '파충류 호텔링 위탁계약서 · 1 / 2');
    p1 += '</div></div>';

    /* -------- 2쪽 : 04 ~ 06 -------- */
    var p2 = '<div class="psheet a4"><div class="pin">';
    p2 += pHead('파충류 호텔링 위탁계약서 · 돌봄 약정과 인수 확인', esc(sp.name) + ' · ' + (b.pet.name || '개체명 미입력') + ' · 2 / 2');
    p2 += '<div class="ptitle"><h2 style="font-size:12.5pt">돌봄 약정과 인수 확인 <em>· ' + esc(sp.name) + '</em></h2></div>';

    /* 04 */
    p2 += '<div class="psec" style="margin-top:1.8mm"><div class="psec-h"><span class="no">04</span><h3>입실 시 건강 상태와 관리 요청</h3></div><table class="ptable">';
    p2 += '<tr><th class="kh">마지막 식사</th><td>' + dtKw(in4.lastMealDate, in4.lastMealTime) + '</td><th class="kh">마지막 배변</th><td>' + dtKw(in4.lastPoopDate, in4.lastPoopTime) + '</td></tr>';
    p2 += '<tr><th class="kh">건강 상태</th><td colspan="3">' + pSingle([{ v: 'none', l: '특이사항 없음' }, { v: 'treat', l: '질환 또는 치료 이력 있음' }, { v: 'etc', l: '기타' }], in4.health) + '</td></tr>';
    p2 += '<tr><th class="kh">증상 / 복약 이력</th><td colspan="3">' + pv(in4.symptom, '145mm') + '</td></tr>';
    if (sp.id === 'bearded') {
      p2 += '<tr><th class="kh">먹이 / 급여량</th><td colspan="3">' + pv(in4.food, '145mm') + '</td></tr>';
      p2 += '<tr><th class="kh">온도 / UVB</th><td colspan="3">일광욕 지점 ' + pv(in4.tempBask, '10mm') + ' ℃ &nbsp; 서늘한 쪽 ' + pv(in4.tempCool, '10mm') + ' ℃ &nbsp; 평소 점등 시간 ' + pv(in4.lightHours, '26mm') + '</td></tr>';
    } else if (sp.id === 'leopard') {
      p2 += '<tr><th class="kh">생먹이</th><td colspan="3">종류와 크기 ' + pv(in4.foodKind, '48mm') + ' &nbsp; 1회 ' + pv(in4.per, '8mm') + ' 마리 &nbsp; 주 ' + pv(in4.perWeek, '8mm') + ' 회</td></tr>';
      p2 += '<tr><th class="kh">보충제</th><td colspan="3">제품명 ' + pv(in4.suppName, '50mm') + ' &nbsp; 급여량과 주기 ' + pv(in4.suppNote, '48mm') + '</td></tr>';
      p2 += '<tr><th class="kh">평소 사육환경</th><td colspan="3">따뜻한 쪽 ' + pv(in4.warmTemp, '10mm') + ' ℃ &nbsp; 서늘한 쪽 ' + pv(in4.coolTemp, '10mm') + ' ℃ &nbsp; 습식 은신처 ' + pSingle(['사용', '미사용'], in4.humidHide) + '</td></tr>';
    } else {
      p2 += '<tr><th class="kh">전용 사료</th><td colspan="3">제품명 ' + pv(in4.formulaName, '50mm') + ' &nbsp; 배합비(분말 대 물) ' + pv(in4.formulaRatio, '10mm') + ' 대</td></tr>';
      p2 += '<tr><th class="kh">급여량 / 주기</th><td colspan="3">1회량 ' + pv(in4.feedAmount, '20mm') + ' &nbsp; 주 ' + pv(in4.feedWeek, '8mm') + ' 회 &nbsp; 생먹이 ' + pSingle(['안 줌', '급여'], in4.liveFood) + '</td></tr>';
      p2 += '<tr><th class="kh">평소 사육환경</th><td colspan="3">낮 ' + pv(in4.dayTemp, '10mm') + ' ℃ &nbsp; 밤 ' + pv(in4.nightTemp, '10mm') + ' ℃ &nbsp; 습도 ' + pv(in4.humidity, '10mm') + ' % &nbsp; 분무 시각과 횟수 ' + pv(in4.mistNote, '38mm') + '</td></tr>';
    }
    p2 += '<tr><th class="kh">지참품 / 요청</th><td colspan="3">' + pv(in4.bring, '145mm') + '</td></tr>';
    p2 += '</table></div>';

    /* 05 */
    p2 += '<div class="psec"><div class="psec-h"><span class="no">05</span><h3>위탁 중 관리와 이상 발생 시 조치</h3></div><div class="pterms">';
    p2 += '<div class="t"><b>일상 관리</b>' + esc(sp.dailyCare) + '</div>';
    p2 += '<div class="t"><b>건강 이상</b>' + esc(CM.care.health) + '</div>';
    p2 += '<div class="t"><b>응급 상황</b>' + esc(CM.care.emergency) + '</div></div>';
    p2 += '<table class="ptable" style="margin-top:1.4mm"><tr><th class="kh">희망 동물병원</th><td>' + pv(em.hospital, '70mm') + '</td><th class="kh">응급진료 한도</th><td>' + pv(em.limit ? fmtN(em.limit) : '', '24mm') + ' 원까지</td></tr></table>';
    p2 += '<div class="pterms" style="margin-top:1.2mm">';
    p2 += '<div class="t"><b>비용과 책임</b>' + esc(CM.care.cost) + '</div>';
    p2 += '<div class="t"><b>기간 연장과 미인수</b>' + esc(CM.care.extend) + '</div>';
    p2 += '<div class="t"><b>개인정보</b>' + esc(CM.care.privacy) + '</div></div></div>';

    /* 06 */
    var total = totalFeeOf(b), st = settleOf(b), tDays = totalDaysOf(b);
    p2 += '<div class="psec"><div class="psec-h"><span class="no">06</span><h3>계약 서명과 퇴실 정산</h3></div>';
    p2 += '<div class="pnote">양측은 계약 내용과 요금 산정 기준을 확인하고 이에 동의합니다. &nbsp; 계약일 ' + pv(sg.date ? fmtKo(sg.date) : '년    월    일', '40mm') + '</div>';
    var gmetaP = guardianMeta(b);
    var gnote = (gmetaP.signed && gmetaP.signedAt) ? (gmetaP.remote ? '원격 제출 ' : '서명 ') + fmtStampText(gmetaP.signedAt) : '';
    p2 += '<div class="psigrow">' + psig('보호자 서명', b.guardian.name, sg.guardianSign, gnote) + psig('수탁자 담당자 서명', sg.handlerName, sg.handlerSign) + '</div>';
    p2 += '<table class="ptable" style="margin-top:1.4mm">';
    p2 += '<tr><th class="kh">실제 퇴실</th><td>' + dtKw(sg.actualOutDate, sg.actualOutTime) + '</td><th class="kh">인수자 서명</th><td>' + psigMini(sg.receiverName, sg.receiverSign) + '</td></tr>';
    p2 += '<tr><th class="kh">이용료 총액</th><td><b>' + fmtN(total) + ' 원</b> <span style="font-size:7pt;color:#444">(' + tDays + '일분(퇴실일 포함) × ' + fmtN(rate) + '원)</span></td><th class="kh">차액 정산</th><td>' + pSingle([{ v: 'add', l: '추가' }, { v: 'refund', l: '환불' }, { v: 'none', l: '없음' }], st.kind) + ' ' + fmtN(Math.abs(st.diff)) + ' 원</td></tr>';
    p2 += '<tr><th class="kh">선결제 금액</th><td colspan="3">' + (prepaidFixedOf(b) !== null ? ('기존 선결제 <b>' + fmtN(pre) + ' 원</b>' + (extList(b).length ? ' &nbsp; 연장 ' + extAddedDays(b) + '일 추가 ' + fmtN(extAddedFee(b)) + ' 원' : '')) : (n + '일분 × ' + fmtN(rate) + '원 = <b>' + fmtN(pre) + ' 원</b>')) + ' &nbsp; 결제 확인 ' + pSingle([{ v: 'before', l: '결제 전' }, { v: 'paid', l: '수납 완료' }], pay.status || 'before') + (pay.paidDate ? ' · 결제일 ' + esc(fmtKo(pay.paidDate)) : '') + (pay.staff ? ' · 담당 ' + esc(pay.staff) : '') + '</td></tr>';
    p2 += '</table></div>';
    if (extList(b).length) {
      p2 += '<div class="pnote" style="margin-top:1.2mm"><b>기간 연장 이력</b> &nbsp;' + extList(b).map(function (x) {
        return esc(fmtKo(x.prevCheckOut)) + ' → ' + esc(fmtKo(x.newCheckOut)) + ' (+' + esc(x.addedDays) + '일 · ' + fmtN(x.addedFee) + '원' + (x.note ? ' · ' + esc(x.note) : '') + ')';
      }).join(' &nbsp;/&nbsp; ') + '</div>';
    }
    p2 += pFoot('게코도니아 파충류센터 · ' + addr + phone, '파충류 호텔링 위탁계약서 · 2 / 2');
    p2 += '</div></div>';

    return p1 + p2;
  }

  /* ---------------- 2. 호텔링 계획서 (A4 1장) ---------------- */
  function printPlanSheet(b) {
    var sp = spOf(b), p = b.plan, s = b.stay, n = billingDays(b), bs = billingStart(b);
    var days = billingDayDates(b);
    var h = '<div class="psheet a4 compact"><div class="pin">';
    h += pHead(sp.name + ' 호텔링 계획서', (s.checkinDate ? fmtSl(b.stay.checkinDate) : '') + ' ~ ' + (s.checkoutDate ? fmtSl(s.checkoutDate) : '') + ' · 1 / 1');
    h += '<div class="ptitle"><h2>' + esc(sp.name) + ' ' + n + '일 호텔링 계획서</h2><p>' + esc(planSubtitle(b)) + '</p></div>';

    /* 요약 표 */
    h += '<div class="psec" style="margin-top:1.8mm"><table class="ptable">';
    h += '<tr><th class="kh">개체명 / 체중</th><td>' + pv(b.pet.name, '24mm') + ' / ' + pv(b.pet.weight, '10mm') + ' g</td><th class="kh">보호자 / 연락처</th><td>' + pv(b.guardian.name, '20mm') + ' / ' + pv(b.guardian.phone, '28mm') + '</td></tr>';
    h += '<tr><th class="kh">입실 일시</th><td>' + dtKw(s.checkinDate, s.checkinTime) + '</td><th class="kh">퇴실 예정</th><td>' + dtKw(s.checkoutDate, s.checkoutTime) + '</td></tr>';
    h += '<tr><th class="kh">연령 / 단계</th><td>' + pv(b.pet.age ? b.pet.age + ' ' + (b.pet.ageUnit || '') : '', '16mm') + ' ' + pSingle(['성장기', '성체', '확인 필요'], p.stage) + '</td><th class="kh">객실 / 담당</th><td>' + pv(s.room, '14mm') + ' / ' + pv(s.staff, '18mm') + '</td></tr>';
    h += '<tr><th class="kh">요금 확인</th><td colspan="3">' + pSingle([{ v: 'special', l: '케어호텔링' }, { v: 'general', l: '일반호텔링' }], s.service) + ' ' + n + '일분(퇴실일 포함) ' + pv(fmtN(n * rateOf(b)), '16mm') + ' 원 &nbsp; 선결제액 ' + pv(fmtN(prepaidOf(b)), '16mm') + ' 원 &nbsp; <span style="font-size:7pt;color:#444">예약 시작 ' + esc(fmtKo(bs)) + ' · 초과분 후정산</span></td></tr>';
    h += '</table></div>';

    /* 01 */
    h += '<div class="psec"><div class="psec-h"><span class="no">01</span><h3>입실 확인과 평소 돌봄 방식</h3></div>';
    h += '<div class="pgrid2">' + pFld('마지막 식사', dtKw(p.checkin.lastMealDate, p.checkin.lastMealTime)) + pFld('마지막 배변', dtKw(p.checkin.lastPoopDate, p.checkin.lastPoopTime)) + '</div>';
    h += pFld(sp.plan.dietLabel, pv(p.checkin.diet, '150mm'));
    h += pFld(sp.plan.supplementLabel, pv(p.checkin.supplement, '140mm'));
    h += pFld('외관과 특이점', pv(p.checkin.look, '146mm'));
    h += pFld('지참품 / 요청', pv(p.checkin.bring, '148mm'));
    h += '<div class="pnote"><b>적응 준비</b> ' + esc(sp.plan.adapt) + '</div></div>';

    /* 02 */
    h += '<div class="psec"><div class="psec-h"><span class="no">02</span><h3>' + n + '일간의 급여와 관찰 일정</h3></div>';
    if (!days.length) h += '<div class="pnote">일정이 없습니다.</div>';
    days.forEach(function (d) {
      var pd = p.days[d.i] || dayTemplate(b, d.i);
      var tag = String(pd.tag || '').replace(/^\d+일차\s*·?\s*/, '');
      h += '<div class="plan-day"><div class="dh">' + d.i + '일차<span>' + esc(fmtMD(d.date)) + '</span>' + (tag ? '<span style="font-weight:700;color:#111">· ' + esc(tag) + '</span>' : '') + '</div>' +
        '<div class="fl"><b>급여 계획</b>' + esc(pd.feed) + '</div><div class="fl"><b>확인·전달</b>' + esc(pd.check) + '</div></div>';
    });
    h += '<div class="pnote">' + esc(sp.plan.daysNote) + '</div></div>';

    /* 03 */
    h += '<div class="psec"><div class="psec-h"><span class="no">03</span><h3>매일 지킬 사항</h3></div><div class="pnote" style="margin:0">' + esc(p.dailyRules || CM.dailyRules) + '</div></div>';

    /* 04 */
    h += '<div class="psec"><div class="psec-h"><span class="no">04</span><h3>환경 점검과 개체별 설정</h3></div><div class="pterms">';
    h += '<div class="t"><b>' + esc(sp.plan.envTempLabel || '온도와 습도') + '</b>' + esc(sp.plan.envTemp) + '</div>';
    h += '<div class="t"><b>' + esc(sp.plan.envLightLabel || '조명과 보온') + '</b>' + esc(sp.plan.envLight) + '</div></div>';
    h += '<div class="pfld" style="margin-top:0.8mm"><i>개별 설정</i> 점등 ' + pv(p.envSet.on, '12mm') + ' &nbsp; 소등 ' + pv(p.envSet.off, '12mm') + ' &nbsp; 주간 조건 ' + pv(p.envSet.dayCond, '36mm') + ' &nbsp; 야간 조건 ' + pv(p.envSet.nightCond, '34mm') + '</div>';
    h += '<div class="pfld"><i>조정 사항</i> ' + pv(p.envSet.adjust, '152mm') + '</div>';
    h += '<div class="pnote" style="margin-bottom:0">' + esc(CM.envNote) + '</div></div>';

    /* 05 */
    h += '<div class="psec"><div class="psec-h"><span class="no">05</span><h3>기간별 변화 요약</h3></div><table class="ptable"><thead><tr><th style="width:16%">항목</th>';
    days.forEach(function (d) { h += '<th>' + d.i + '일차 <span style="font-weight:600;font-size:7pt">' + esc(fmtMD(d.date)) + '</span></th>'; });
    if (!days.length) h += '<th>—</th>';
    h += '</tr></thead><tbody>';
    sp.plan.summaryRows.forEach(function (rowLabel, r) {
      var key = ['meal', 'poop', 'act', 'env', 'contact'][r];
      h += '<tr><td class="lbl">' + esc(rowLabel) + '</td>';
      days.forEach(function (d) { var v = p.summary[d.i] && p.summary[d.i][key]; h += '<td>' + (v ? esc(v) : '&nbsp;') + '</td>'; });
      if (!days.length) h += '<td>&nbsp;</td>';
      h += '</tr>';
    });
    h += '</tbody></table></div>';

    /* 06 */
    h += '<div class="psec"><div class="psec-h"><span class="no">06</span><h3>건강 이상과 퇴실 인계</h3></div>';
    h += '<div class="pterms"><div class="t"><b>이상 시 대응</b>' + esc(sp.plan.abnormal) + '</div></div>';
    h += '<table class="ptable" style="margin-top:1.2mm"><tr><th class="kh">진료 병원</th><td>' + pv(p.out.hospital, '44mm') + '</td><th class="kh">병원 연락처</th><td>' + pv(p.out.hospitalPhone, '32mm') + '</td></tr>';
    h += '<tr><th class="kh">마지막 식사</th><td>' + dtKw(p.out.lastMealDate, p.out.lastMealTime) + '</td><th class="kh">다음 식사</th><td>' + dtKw(p.out.nextMealDate, p.out.nextMealTime) + '</td></tr>';
    h += '<tr><th class="kh">퇴실 인계</th><td colspan="3">' + pSingle(CM.checkoutCheck, p.out.checks || []) + '</td></tr>';
    h += '<tr><th class="kh">전달 사항</th><td colspan="3">' + pv(p.out.note, '145mm') + '</td></tr>';
    h += '<tr><th class="kh">퇴실 일시</th><td>' + dtKw(p.out.date, p.out.time) + '</td><th class="kh">인수자 / 담당</th><td>' + pv(p.out.receiver, '20mm') + ' / ' + pv(p.out.staff, '20mm') + '</td></tr></table>';
    h += '<div class="envsrc" style="margin-top:1mm">관리 참고 &nbsp; ' + esc(sp.plan.references.join(' · ')) + '</div></div>';

    h += pFoot(sp.name + ' ' + n + '일 호텔링 계획서 · ' + (b.pet.name || '개체명 미입력'), '호텔링 계획서 · 1 / 1');
    h += '</div></div>';
    return h;
  }

  /* ---------------- 3. 일일 케어시트 (A4 1장/일) ---------------- */
  function printCareSheet(b, info) {
    var sp = spOf(b), d = (b.care && b.care[info.date]) || {};
    var envD = d.env || {}, f = d.feed || {}, hd = d.health || {}, ho = d.handover || {};
    var h = '<div class="psheet a4"><div class="pin">';
    h += pHead(sp.name + ' 일일 케어시트', fmtSl(info.date) + ' · ' + info.label + ' · 1 / 1');
    h += '<div class="ptitle"><h2>' + esc(sp.name) + ' 일일 케어시트 <em>· ' + esc(info.label) + '</em></h2>' +
      '<p>기록일 ' + esc(fmtKo(info.date)) + ' &nbsp;·&nbsp; 개체명 ' + esc(b.pet.name || '—') + ' &nbsp;·&nbsp; 객실 / 담당 ' + esc(d.room || b.stay.room || '—') + ' / ' + esc(d.staff || b.stay.staff || '—') + '</p></div>';
    var photoArr = carePhotosOf(b.id, info.date, 'status');
    if (state.printStool) photoArr = photoArr.concat(carePhotosOf(b.id, info.date, 'stool'));
    photoArr = photoArr.filter(function (p) { return photoSrc(p.photoId); });
    if (photoArr.length) {
      h += '<div class="pphotos">' + photoArr.map(function (p) {
        return '<div class="pphoto"><img src="' + esc(photoSrc(p.photoId)) + '" alt=""><span>' + esc(photoCatLabel(p.category)) + (p.caption ? ' · ' + esc(p.caption) : '') + '</span></div>';
      }).join('') + '</div>';
    }
    h += '<div class="psec" style="margin-top:1.8mm;padding:1.6mm 2.4mm"><div class="pfld" style="margin:0"><i>오늘의 계획</i> ' + pv(d.plan, '145mm') + '</div></div>';

    /* 01 */
    h += '<div class="psec"><div class="psec-h"><span class="no">01</span><h3>사육환경 실측</h3></div><table class="ptable"><thead><tr><th style="width:15%">점검 시각</th>';
    sp.care.envCols.forEach(function (c) { h += '<th>' + esc(c.label) + ' (' + esc(c.unit) + ')' + (c.ph ? ' <span style="font-weight:600;font-size:7pt">' + esc(c.ph) + '</span>' : '') + '</th>'; });
    h += '<th style="width:13%">확인자</th></tr></thead><tbody>';
    sp.care.envRows.forEach(function (rowLabel, ri) {
      var rd = (envD.rows && envD.rows[ri]) || {};
      h += '<tr><td class="lbl">' + esc(rowLabel) + ' ' + pv(rd.time, '14mm') + '</td>';
      sp.care.envCols.forEach(function (c) { h += '<td>' + pv(rd[c.key], '10mm') + '</td>'; });
      h += '<td>' + pv(rd.by, '14mm') + '</td></tr>';
    });
    h += '</tbody></table>';
    if (sp.id === 'bearded') {
      h += '<div class="pfld" style="margin-top:1.2mm"><i>UVB</i> ' + pSingle(['점등', '소등'], envD.uvb) + ' &nbsp; UVI 실측 ' + pv(envD.uvi, '14mm') + ' <span style="font-size:7pt;color:#444">(일광욕 구역 3–5 · 그늘 0)</span></div>';
    } else if (sp.id === 'leopard') {
      h += '<div class="pfld" style="margin-top:1.2mm"><i>습식 은신처</i> ' + pSingle(sp.care.hideOptions, envD.hide) + ' &nbsp; <i>조명</i> ' + pSingle(sp.care.lightOptions, envD.light) + '</div>';
    } else {
      h += '<div class="pfld" style="margin-top:1.2mm"><i>분무</i> 시각 ' + pv(envD.mistTime, '12mm') + ' &nbsp; 횟수 ' + pv(envD.mistCount, '6mm') + ' 회 &nbsp; ' + pSingle(sp.care.mistChecks, envD.mist) + '</div>';
    }
    if (sp.care.envNote) h += '<div class="pnote" style="margin-bottom:0">' + esc(sp.care.envNote) + '</div>';
    h += '</div>';

    /* 02 */
    h += '<div class="psec"><div class="psec-h"><span class="no">02</span><h3>급여와 음수 관리</h3></div>';
    h += '<div class="pfld"><i>급여 시각</i> ' + pv(f.time, '12mm') + ' ' + pSingle([{ v: 'done', l: '급여함' }, { v: 'none', l: '급여 예정 없음' }, { v: 'hold', l: '보류' }], f.status) + ' 사유 ' + pv(f.reason, '44mm') + '</div>';
    if (sp.id === 'bearded') {
      h += '<div class="pfld"><i>채소</i> 종류 ' + pv(f.vegKind, '46mm') + ' &nbsp; 제공량 ' + pv(f.vegOffered, '8mm') + ' g &nbsp; 섭취량 ' + pv(f.vegEaten, '8mm') + ' g &nbsp; ' + pck('미확인', !!f.vegUnknown) + '</div>';
    } else if (sp.id === 'leopard') {
      h += '<div class="pfld"><i>먹이 곤충</i> 종류와 크기 ' + pv(f.insectKind, '44mm') + ' &nbsp; 급여 방법 ' + pv(f.insectMethod, '60mm') + '</div>';
    } else {
      h += '<div class="pfld"><i>전용 사료</i> 제품명 ' + pv(f.formulaName, '40mm') + ' &nbsp; 분말과 물 ' + pv(f.formulaRatio, '8mm') + ' 대 &nbsp; 제공량 ' + pv(f.formulaOffered, '10mm') + ' g</div>';
      h += '<div class="pfld"><i>섭취 / 회수</i> 사료 섭취량 ' + pv(f.formulaEaten, '10mm') + ' g &nbsp; ' + pck('흔적만 확인', !!f.traceOnly) + pck('미확인', !!f.unknown) + ' 잔식 회수 ' + pv(f.leftoverTime, '10mm') + '</div>';
    }
    h += '<div class="pfld"><i>곤충 (마리)</i> 제공 ' + pv(f.insectGiven, '8mm') + ' &nbsp; 섭취 ' + pv(f.insectEaten, '8mm') + ' &nbsp; 회수 ' + pv(f.insectReturned, '8mm') + ' &nbsp; 회수 시각 ' + pv(f.insectReturnTime, '10mm') + ' &nbsp; ' + pck('해당 없음', !!f.insectNone) + '</div>';
    h += '<div class="pfld"><i>보충제</i> ' + pv(f.supp, '75mm') + ' &nbsp; ' + pck('사용 안 함', !!f.suppNone) + '</div>';
    h += '<div class="pfld"><i>식수 / 위생</i> 물 교체 ' + pv(f.waterTime, '10mm') + ' &nbsp; ' + pck('음수 관찰', !!f.waterObs) + pck('음수 미확인', !!f.waterUnknown) + pck('식기 세척', !!f.dishWash) + pck('잔식 제거', !!f.leftoverRemove) + '</div>';
    h += '</div>';

    /* 03 */
    h += '<div class="psec"><div class="psec-h"><span class="no">03</span><h3>건강 상태와 행동</h3></div>';
    h += '<div class="pfld"><i>배변 / 요산</i> ' + pck('배변 확인', !!hd.poopSeen) + pv(hd.poopTime, '10mm') + ' &nbsp; ' + pck('미관찰', !!hd.poopMissed) + ' 마지막 확인 ' + pv(hd.poopLastDate ? fmtKo(hd.poopLastDate) : '', '26mm') + ' &nbsp; 변과 요산 ' + pv(hd.poopNote, '42mm') + '</div>';
    h += '<div class="pfld"><i>활력 / 외관</i> ' + pSingle(['평소와 같음', '감소', '기타'], hd.vitality) + ' &nbsp; <i>탈피</i> ' + pSingle(['없음', '진행 중', '잔여물'], hd.molt) + '</div>';
    sp.care.observe.forEach(function (o) {
      if (o.type === 'text') h += '<div class="pfld"><i>' + esc(o.label) + '</i> ' + pv(hd[o.key], '120mm') + '</div>';
      else h += '<div class="pfld"><i>' + esc(o.label) + '</i> ' + pSingle(o.options, hd[o.key]) + '</div>';
    });
    h += '<div class="pfld"><i>마감 점검</i> ' + pSingle(CM.closeChecks, hd.close || []) + '</div>';
    h += '</div>';

    /* 04 */
    h += '<div class="psec"><div class="psec-h"><span class="no">04</span><h3>특이사항과 인계</h3></div>';
    h += '<div class="pfld"><i>발견 / 조치</i> ' + pSingle([{ v: 'none', l: '특이사항 없음' }, { v: 'issue', l: '이상 발견' }], ho.finding) + ' 시각 ' + pv(ho.issueTime, '10mm') + ' &nbsp; ' + pv(ho.issueNote, '88mm') + '</div>';
    h += '<div class="pfld"><i>보호자 안내</i> 시각 ' + pv(ho.notifyTime, '10mm') + ' &nbsp; ' + pSingle(CM.notifyVia, ho.notifyVia || []) + ' &nbsp; ' + pv(ho.notifyNote, '76mm') + '</div>';
    h += '<div class="pfld"><i>다음 확인</i> 다음 급여 ' + pv(ho.nextFeed, '22mm') + ' &nbsp; 재확인 시각 ' + pv(ho.recheckTime, '10mm') + ' &nbsp; 인계할 사항 ' + pv(ho.passNote, '66mm') + '</div>';
    h += '<div class="pfld"><i>담당 확인</i> 기록자 ' + pv(ho.recorder, '20mm') + ' &nbsp; 인수자 ' + pv(ho.receiver, '20mm') + ' &nbsp; 인계 시각 ' + pv(ho.passTime, '10mm') + '</div>';
    h += '<div class="pnote" style="margin-bottom:0">' + esc(CM.sheetFoot) + '</div></div>';

    h += pFoot(sp.name + ' 일일 케어시트 · ' + fmtKo(info.date) + ' ' + info.label, '일일 케어시트 · 1 / 1');
    h += '</div></div>';
    return h;
  }

  /* ---------------- 4. 환경관리 안내표 (A5 가로 1장) ---------------- */
  function printEnvSheet(sp) {
    return '<div class="psheet a5">' + envCardHTML(sp) + '</div>';
  }

  /* ---------------- 4-2. A5 카드 이미지 (A5 가로 1장 꽉 채움) ---------------- */
  function a5CardPack(sp, kind) {
    var file = sp && sp.card && sp.card[kind]; if (!file) return null;
    var title = cardTitleOf(sp, kind);
    return {
      html: '<div class="psheet a5full"><img src="' + esc(cardSrcOf(file)) + '" alt="' + esc(title) + '"></div>',
      size: 'A5full',
      label: title + ' — 1장'
    };
  }

  /* ---------------- 인쇄 오케스트레이션 ---------------- */
  function buildPrint(kind) {
    var b = cur();
    if (kind === 'env') {
      var sp = SP[state.envSpecies] || (b ? spOf(b) : SP.bearded);
      var pk = a5CardPack(sp, 'env'); if (pk) return pk;
      return { html: printEnvSheet(sp), size: 'A5', label: '환경관리 안내표 (A5 가로) · ' + sp.name };
    }
    if (!b) { toast('호텔링을 먼저 선택해 주세요', 'err'); return null; }
    var sp2 = spOf(b);
    if (kind === 'feed') {
      var pf = a5CardPack(sp2, 'feed');
      if (pf) return pf;
      toast('이 종은 별도 A5 급여계획 카드가 없습니다', 'err'); return null;
    }
    if (kind === 'contract') return { html: printContractSheets(b), size: 'A4', label: '위탁계약서 (A4 세로 2쪽) · ' + sp2.name + (b.pet.name ? ' · ' + b.pet.name : '') };
    if (kind === 'plan') return { html: printPlanSheet(b), size: 'A4', label: '호텔링 계획서 (A4 세로 1쪽) · ' + sp2.name };
    if (kind === 'care') {
      var days = careDays(b), info = null;
      days.forEach(function (d) { if (d.date === state.careDate) info = d; });
      info = info || days[0];
      if (!info) { toast('케어 날짜가 없습니다', 'err'); return null; }
      return { html: printCareSheet(b, info), size: 'A4', label: '일일 케어시트 (A4 세로 1쪽) · ' + fmtMD(info.date) + ' ' + info.label };
    }
    if (kind === 'careall') {
      var ds = careDays(b); if (!ds.length) { toast('케어 날짜가 없습니다', 'err'); return null; }
      return { html: ds.map(function (d) { return printCareSheet(b, d); }).join(''), size: 'A4', label: '일일 케어시트 전체 ' + ds.length + '쪽 (' + fmtSl(ds[0].date) + '–' + fmtSl(ds[ds.length - 1].date) + ') · A4 세로' };
    }
    if (kind === 'package') {
      var ps = careDays(b);
      return { html: printContractSheets(b) + printPlanSheet(b) + ps.map(function (d) { return printCareSheet(b, d); }).join(''), size: 'A4', label: '전체 패키지 — 계약서 2쪽 + 계획서 1쪽 + 케어시트 ' + ps.length + '쪽 (A4 세로)' };
    }
    return null;
  }

  /* 문서 규격에 맞춰 @page 규칙을 즉시 교체 — 인쇄 창의 용지/방향이 자동으로 잡힌다 */
  function setPageRule(size) {
    var el = document.getElementById('dynamicPageRule');
    if (!el) { el = document.createElement('style'); el.id = 'dynamicPageRule'; document.head.appendChild(el); }
    el.textContent = size === 'A5full'
      ? '@page { size: A5 landscape; margin: 0; }'
      : size === 'A5'
        ? '@page { size: A5 landscape; margin: 6mm; }'
        : '@page { size: A4 portrait; margin: 10mm; }';
    return el.textContent;
  }

  function waitImages(root, cb) {
    var imgs = Array.prototype.slice.call(root.querySelectorAll('img'));
    var left = imgs.length, done = false;
    function fin() { if (!done) { done = true; cb(); } }
    if (!left) { fin(); return; }
    var to = setTimeout(fin, 700);
    imgs.forEach(function (img) {
      if (img.complete) { left--; if (!left) { clearTimeout(to); fin(); } return; }
      img.addEventListener('load', function () { left--; if (!left) { clearTimeout(to); fin(); } });
      img.addEventListener('error', function () { left--; if (!left) { clearTimeout(to); fin(); } });
    });
  }

  function pbarHTML(pack, kind) {
    var extra = kind === 'package' ? '<span>· 환경관리 안내표(A5 가로)는 별도 버튼으로 한 번 더 인쇄하세요</span>' : '';
    var szTxt = pack.size === 'A5full' ? 'A5 가로 · 카드 꽉 채움(여백 0mm)' : (pack.size === 'A5' ? 'A5 가로' : 'A4 세로');
    return '<div class="pbar"><b>' + esc(pack.label) + '</b><span>· 용지 ' + szTxt + ' 자동 · 배율 100% · 머리글/바닥글 끄기</span>' + extra +
      '<span class="sp"></span><button type="button" class="btn btn-lime" data-act="printNow">인쇄하기</button><button type="button" class="btn btn-ghost" data-act="closePreview">닫기</button></div>';
  }

  function doPrint(kind) {
    var pack = buildPrint(kind); if (!pack) return;
    setPageRule(pack.size);
    var root = document.getElementById('printRoot');
    root.classList.remove('preview');
    root.innerHTML = pbarHTML(pack, kind) + pack.html;
    root.setAttribute('data-kind', kind);
    document.body.setAttribute('data-print', kind);
    lastPrintKind = kind;
    waitImages(root, function () { setTimeout(function () { window.print(); }, 60); });
  }

  function openPreview(kind) {
    var pack = buildPrint(kind); if (!pack) return;
    setPageRule(pack.size);
    var root = document.getElementById('printRoot');
    root.innerHTML = pbarHTML(pack, kind) + pack.html;
    root.setAttribute('data-kind', kind);
    document.body.setAttribute('data-print', kind);
    root.classList.add('preview');
    window.scrollTo(0, 0);
  }

  function closePreview() {
    var root = document.getElementById('printRoot');
    root.classList.remove('preview');
    root.innerHTML = '';
    root.removeAttribute('data-kind');
    document.body.removeAttribute('data-print');
  }

  function updatePrintBar() {
    var el = $('pbCur'); if (!el) return;
    var b = cur();
    if (!b) { el.textContent = '호텔링을 선택하세요'; return; }
    el.textContent = spOf(b).name + ' · ' + fmtSl(b.stay.checkinDate) + '–' + fmtSl(b.stay.checkoutDate) + ' · ' + statusLabel(b);
  }

  /* QA·외부 호출용 (같은 페이지 스코프) */
  window.GD_HOTEL = {
    preview: openPreview,
    print: doPrint,
    build: buildPrint,
    setPageRule: setPageRule,
    pageRule: function () { var el = document.getElementById('dynamicPageRule'); return el ? el.textContent : ''; },
    closePreview: closePreview,
    syncNow: syncNow,
    flushPending: flushPending,
    prepaidOf: prepaidOf,
    billingDays: billingDays,
    rateOf: rateOf,
    extList: extList,
    state: function () { return state; }
  };

  bindStaticEvents();
  boot();
})();
