/* 크레스티드게코 성별스캐너 (천공확인 · PREANAL PORE SEXING) core
   Shared by the Pickle mini-app and the crew portal page.
   PORE.mount({ data:{list,apply}, backHref, mode, notice }) */
(function () {
  'use strict';

  var MAXDIM = 2400;          // longest side kept for display & processing
  var MAXZOOM = 10;
  var REC_PREFIX = 'pore:rec:';
  var LS_DRAFT = 'pore:draft';

  var RES = {
    male:   { label: '수컷', sub: '천공 확인' },
    unseen: { label: '미구분',   sub: '추후 재확인' },
    female: { label: '암컷 추정', sub: '무천공' }
  };

  /* 보조 판독 — 화면과 메모, app.py가 같은 문구를 쓴다 */
  var SPUR = { thick: '스퍼 굵음', small: '스퍼 작음', unknown: '스퍼 미확인' };
  var BULGE = { out: '돌출 있음', flat: '돌출 평평', unknown: '돌출 미확인' };

  var ICON = {
    camera: '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    image: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2.5"/><circle cx="8.6" cy="8.6" r="1.6"/><path d="M21 15.5l-4.4-4.4L6 21.5"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.3-9.3L3 7"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeoff: '<svg viewBox="0 0 24 24"><path d="M17.9 17.9A10.6 10.6 0 0 1 12 20C5 20 1 12 1 12a18 18 0 0 1 5.1-5.9"/><path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.3"/><path d="M1 1l22 22"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    tune: '<svg viewBox="0 0 24 24"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/></svg>',
    sliders: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.2 4.2l2.8 2.8M17 17l2.8 2.8M1 12h4M19 12h4M4.2 19.8L7 17M17 7l2.8-2.8"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    bolt: '<svg viewBox="0 0 24 24"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
    swap: '<svg viewBox="0 0 24 24"><path d="M20.5 12.5a8.5 8.5 0 0 1-15.8 3.6"/><path d="M4 21v-5h5"/><path d="M3.5 11.5a8.5 8.5 0 0 1 15.8-3.6"/><path d="M20 3v5h-5"/></svg>',
    focus: '<svg viewBox="0 0 24 24"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="3"/></svg>'
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function mmdd(d) { return pad(d.getMonth() + 1) + '/' + pad(d.getDate()); }
  function stamp(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function sexLabel(s) { return s === 'male' ? '수컷' : s === 'female' ? '암컷' : s === 'unseen' ? '미구분' : '미기록'; }
  function sexBadge(s) { return s === 'male' ? 'M' : s === 'female' ? 'F' : s === 'unseen' ? '–' : ''; }
  /* '2026.07.28' · '26.07.28' · '2026-7-28' → 'YYYY-MM-DD' (date 입력값) */
  function toDateVal(s) {
    var m = String(s == null ? '' : s).match(/(\d{2,4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (!m) return '';
    var y = parseInt(m[1], 10);
    if (y < 100) y += 2000;
    var mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
    return y + '-' + pad(mo) + '-' + pad(d);
  }
  /* '6.5g' → '6.5' */
  function numVal(s) {
    var m = String(s == null ? '' : s).match(/\d+(\.\d+)?/);
    return m ? m[0] : '';
  }

  /* memo: one format in both hosts and in app.py */
  function composeMemo(base, sex, count, note, spur, bulge, weight, hatch) {
    var lbl = sex === 'male' ? '수컷' : sex === 'female' ? '암컷' : '미구분';
    var tag = '천공확인 ' + mmdd(new Date()) + ' · ' + lbl + (count > 0 ? ' (' + count + '개)' : '');
    if (spur && SPUR[spur]) tag += ' · ' + SPUR[spur];
    if (bulge && BULGE[bulge]) tag += ' · ' + BULGE[bulge];
    var n = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (n) tag += ' · ' + n;
    var w = numVal(weight);
    var h = toDateVal(hatch);
    if (w) tag += ' · ' + w + 'g';
    if (h) tag += ' · ' + h.slice(2).replace(/-/g, '.') + '생';
    var b = String(base || '').trim();
    var out = b ? b + ' · ' + tag : tag;
    if (out.length > 480) out = tag + ' · ' + b.slice(0, Math.max(0, 480 - tag.length - 3));
    return out;
  }

  var TPL = ''
  + '<div class="wrap">'
  + '  <header class="hd">'
  + '    <div class="hd-l">'
  + '      <a class="back" id="backLink" hidden></a>'
  + '      <div class="ttl"><b>성별스캐너</b><span>CRESTED GECKO SEX SCANNER</span></div>'
  + '    </div>'
  + '    <div class="hd-sp"></div>'
  + '    <button class="who" id="whoBtn"><i class="dot"></i><b id="whoName">개체 선택</b>' + ICON.chev + '</button>'
  + '  </header>'

  + '  <section class="viewer" id="viewer">'
  + '    <canvas id="photo"></canvas>'
  + '    <canvas id="marks"></canvas>'
  + '    <div class="reticle" id="reticle" hidden></div>'
  + '    <div class="zoomBadge" id="zoomBadge" hidden><b id="zoomTxt">1.0</b>×</div>'
  + '    <div class="hintbar" id="hintbar" hidden><div class="step-h"><i class="step-b">STEP 2</i><p>두 손가락으로 확대해 항문 앞을 크게 보고, 희미하면 <b>흑백 · 선명</b> 버튼을 눌러 보세요.</p></div></div>'
  + '    <div class="empty" id="empty">'
  + '      <div class="ico">' + ICON.camera + '</div>'
  + '      <div class="step-h center"><i class="step-b">STEP 1</i><p>밝은 곳에서 <b>배(항문 바로 앞)</b>가 중앙에 오게 찍거나 기존 사진·짧은 영상을 올려 주세요.</p></div>'
  + '      <div class="acts">'
  + '        <button class="btn primary" id="pickLive">' + ICON.focus + ' 자동인식 촬영</button>'
  + '        <button class="btn" id="pickCamera">' + ICON.camera + ' 일반수동촬영</button>'
  + '        <button class="btn" id="pickAlbum">' + ICON.image + ' 기존 사진·동영상</button>'
  + '      </div>'
  + '    </div>'
  + '  </section>'
  + '  <input type="file" id="fileAlbum" accept="image/*,video/*" hidden>'
  + '  <input type="file" id="fileCamera" accept="image/*" capture="user" hidden>'

  + '  <div class="zoomrow" id="zoomRow" hidden>'
  + '    <button class="zstep" id="zOut" aria-label="축소">−</button>'
  + '    <input type="range" id="zoomRange" min="1" max="10" step="0.1" value="1" aria-label="확대 배율">'
  + '    <button class="zstep" id="zIn" aria-label="확대">+</button>'
  + '    <span class="ztag">1–10×</span>'
  + '  </div>'

  + '  <div class="chips" id="chips" hidden>'
  + '    <button class="chip" id="pickAnother">' + ICON.image + ' 다른 사진</button>'
  + '    <button class="chip" data-f="panel">' + ICON.tune + ' 보정<i hidden></i></button>'
  + '    <button class="chip" data-f="grayscale">흑백</button>'
  + '    <button class="chip" data-f="invert">반전</button>'
  + '    <button class="chip" data-f="sharpen">선명</button>'
  + '    <button class="chip" data-f="reset">' + ICON.undo + ' 리셋</button>'
  + '  </div>'

  + '  <div class="step-h mt" id="step3" hidden><i class="step-b">STEP 3</i><p>줄지어 난 미세한 구멍(천공)을 탭해 표시하고, 아래 <b>스퍼·돌출</b> 상태도 함께 골라 주세요.</p></div>'
  + '  <div class="porebar" id="porebar" hidden>'
  + '    <div class="count"><b id="pCount">0</b><small>천공</small></div>'
  + '    <div class="porerow" id="poreDots"></div>'
  + '    <div class="poreacts">'
  + '      <button id="undo" aria-label="마지막 표시 취소" disabled>' + ICON.undo + '</button>'
  + '      <button id="hideMarks" aria-label="표시 숨기기">' + ICON.eye + '</button>'
  + '      <button id="clearMarks" aria-label="표시 초기화" disabled>' + ICON.trash + '</button>'
  + '    </div>'
  + '  </div>'

  + '  <div class="checks" id="checks" hidden>'
  + '    <div class="crow">'
  + '      <div class="ch"><b>스퍼</b><span>Cloacal spurs · 수컷은 굵고 뭉툭</span></div>'
  + '      <div class="cv" id="spurRow">'
  + '        <button data-spur="thick"><b>굵고 뭉툭</b><small>수컷 경향</small></button>'
  + '        <button data-spur="small"><b>작고 뾰족</b><small>암컷 경향</small></button>'
  + '        <button data-spur="unknown"><b>미확인</b><small>가림 · 보류</small></button>'
  + '      </div>'
  + '    </div>'
  + '    <div class="crow">'
  + '      <div class="ch"><b>돌출</b><span>Hemipenile bulge · 보조 판단</span></div>'
  + '      <div class="cv" id="bulgeRow">'
  + '        <button data-bulge="out"><b>돌출 있음</b><small>수컷</small></button>'
  + '        <button data-bulge="flat"><b>평평함</b><small>암컷 경향</small></button>'
  + '        <button data-bulge="unknown"><b>미확인</b><small>저체중 등</small></button>'
  + '      </div>'
  + '    </div>'
  + '  </div>'

  + '  <section class="sect" id="resultSect" hidden>'
  + '    <div class="sect-h"><h3>판독 결과</h3></div>'
  + '    <div class="step-h"><i class="step-b">STEP 4</i><p><b>중량(g)·해칭일</b>을 넣으면 <b>미구분/암컷/수컷</b>이 자동 구분됩니다. 상단 <b>개체 선택</b> 후 저장하세요. <em>(※ 100% 확정이 아닌 참고용)</em></p></div>'
  + '    <div class="rec" id="rec" hidden>'
  + '      <div class="rec-h"><span class="rec-k">자동 구분</span><b id="recName">—</b><button id="recApply" type="button" hidden>이 추천으로</button></div>'
  + '      <p id="recWhy"></p>'
  + '    </div>'
  + '    <div class="seg" id="seg">'
  + '      <button data-r="unseen"><b>미구분</b><small>성장 후 재확인</small></button>'
  + '      <button data-r="female"><b>암컷</b><small>무천공 · 성숙</small></button>'
  + '      <button data-r="male"><b>수컷</b><small>천공 확인</small></button>'
  + '    </div>'
  + '    <div class="meas" id="meas">'
  + '      <div class="fldm"><label for="wWeight">중량 <span>g</span></label><input id="wWeight" type="number" inputmode="decimal" step="0.1" min="0" placeholder="예: 6.5"></div>'
  + '      <div class="fldm"><label for="wHatch">해칭일 <em id="wAge"></em></label><input id="wHatch" type="text" inputmode="numeric" autocomplete="off" placeholder="2026-07-28"></div>'
  + '    </div>'
  + '    <textarea id="memo" rows="2" maxlength="120" placeholder="관찰 메모 (예: 8쌍 뚜렷, 가운데 2개 흐림)"></textarea>'
  + '    <p class="caveat" id="caveat">※ 천공·스퍼 판독은 100% 확정이 아니며, 성장·개체차에 따라 달라질 수 있습니다.</p>'
  + '  </section>'

  + '  <div class="savebar" id="savebar" hidden>'
  + '    <div class="saveinfo" id="saveInfo"><i class="sw"></i><span>개체를 선택하세요</span></div>'
  + '    <button class="btn primary" id="saveBtn" disabled>개체 DB에 반영</button>'
  + '    <p class="note">저장하면 게코도니아 개체관리리스트의 성별·메모가 수정로그와 함께 바뀝니다.</p>'
  + '  </div>'

  + '  <section class="hist" id="hist" hidden>'
  + '    <div class="sect-h"><h3>최근 판독</h3><span id="histCount"></span></div>'
  + '    <div id="histList"></div>'
  + '  </section>'
  + '</div>'

  + '<div class="sheet-bg" id="sheetBg"></div>'

  + '<div class="sheet" id="filterSheet" role="dialog" aria-modal="true">'
  + '  <div class="grab"></div>'
  + '  <div class="sheet-h"><h3>보정</h3><button class="x" data-close>' + ICON.x + '</button></div>'
  + '  <div class="sheet-b">'
  + '    <div class="fld"><label for="fBright">밝기 <var id="vBright">100%</var></label><input type="range" id="fBright" min="50" max="170" step="1" value="100"></div>'
  + '    <div class="fld"><label for="fContrast">대비 <var id="vContrast">100%</var></label><input type="range" id="fContrast" min="50" max="230" step="1" value="100"></div>'
  + '    <div class="fld"><label for="fGamma">감마 <var id="vGamma">1.00</var></label><input type="range" id="fGamma" min="0.5" max="2.2" step="0.05" value="1"></div>'
  + '    <div class="fld"><label>모드</label><div class="toggles">'
  + '      <button class="chip" data-f="grayscale">흑백</button>'
  + '      <button class="chip" data-f="invert">반전</button>'
  + '      <button class="chip" data-f="sharpen">선명</button>'
  + '      <button class="chip" data-f="flipx">↔ 좌우반전</button>'
  + '      <button class="chip" data-f="flipy">↕ 상하반전</button>'
  + '    </div></div>'
  + '    <button class="btn ghost" data-f="reset" style="width:100%">' + ICON.undo + ' 보정 초기화</button>'
  + '    <p class="note" style="font-size:11px;color:var(--dim);margin:10px 2px 0;line-height:1.55">감마·선명은 원본에 한 번 계산해 두고, 밝기·대비는 화면에서 바로 조절합니다.</p>'
  + '  </div>'
  + '</div>'

  + '<div class="sheet" id="itemSheet" role="dialog" aria-modal="true">'
  + '  <div class="grab"></div>'
  + '  <div class="sheet-h"><h3>개체 선택</h3><button class="x" data-close>' + ICON.x + '</button></div>'
  + '  <div class="sheet-b">'
  + '    <div class="listhead"><span id="itemMeta">—</span><button id="itemRefresh">목록 새로고침</button></div>'
  + '    <div class="fld"><input type="search" id="itemQ" placeholder="개체코드 · 모프 · 부모로 검색" autocomplete="off"></div>'
  + '    <div class="itemlist" id="itemList"></div>'
  + '  </div>'
  + '</div>'

  + '<div class="sheet" id="confirmSheet" role="dialog" aria-modal="true">'
  + '  <div class="grab"></div>'
  + '  <div class="sheet-h"><h3>개체 DB에 반영</h3><button class="x" data-close>' + ICON.x + '</button></div>'
  + '  <div class="sheet-b">'
  + '    <div class="confirm" id="confirmBody"></div>'
  + '    <p class="caveat">※ 천공·스퍼 판독은 100% 확정이 아니며, 성장·개체차에 따라 달라질 수 있습니다.</p>'
  + '    <div style="display:flex;gap:8px;margin-top:16px">'
  + '      <button class="btn ghost" data-close style="flex:0 0 96px">취소</button>'
  + '      <button class="btn primary" id="confirmGo" style="flex:1">저장</button>'
  + '    </div>'
  + '  </div>'
  + '</div>'

  + '<div class="toast" id="toast"></div>'
  + '<div class="busy" id="busy"><div><span class="spin"></span><span id="busyTxt">불러오는 중…</span></div></div>'

  + '<div class="live" id="liveCam" hidden>'
  + '  <video id="liveVideo" playsinline autoplay muted></video>'
  + '  <div class="live-frame">'
  + '    <div class="live-guide" id="liveGuide"><span><i class="step-b">STEP 1</i> 배를 위로 · 항문 두 줄</span></div>'
  + '    <div class="live-target" id="liveTarget"><b>배 중앙</b></div>'
  + '    <p class="live-hint" id="liveHint">카메라를 여는 중…</p>'
  + '  </div>'
  + '  <div class="focus-ring" id="focusRing" hidden></div>'
  + '  <div class="live-head">'
  + '    <button class="lv-btn" id="liveClose" aria-label="닫기">' + ICON.x + '</button>'
  + '    <button class="lv-swap" id="flipCam" type="button" aria-label="전면(셀피) 카메라 사용 중 · 눌러서 후면으로 전환">' + ICON.swap + '<b>전/후면</b></button>'
  + '    <div class="lv-meter" id="liveScore"><i></i><b>—</b></div>'
  + '  </div>'
  + '  <div class="live-foot">'
  + '    <div class="lv-side">'
  + '      <button class="lv-focus" id="refocus">🎯 초점 다시 잡기</button>'
  + '      <button class="lv-toggle on" id="autoShot" aria-pressed="true"><i></i>자동인식</button>'
  + '    </div>'
  + '    <button class="lv-shutter" id="shutter" aria-label="지금 촬영"></button>'
  + '    <button class="lv-btn" id="torch" aria-label="플래시" hidden>' + ICON.bolt + '</button>'
  + '  </div>'
  + '</div>'

  + '<div class="bc" id="bcSheet" hidden>'
  + '  <div class="bc-head"><div><b>동영상 베스트 컷</b><span>가장 선명한 프레임을 찾아 판독합니다</span></div>'
  + '    <button class="lv-btn" id="bcClose" aria-label="닫기">' + ICON.x + '</button></div>'
  + '  <div class="bc-stage"><video id="bcVideo" playsinline muted preload="auto"></video>'
  + '    <div class="bc-badge" id="bcBadge" hidden>BEST</div></div>'
  + '  <div class="bc-ctrl">'
  + '    <input type="range" id="bcRange" min="0" max="1" step="0.02" value="0" aria-label="재생 위치">'
  + '    <div class="bc-row">'
  + '      <button class="bc-step" id="bcPrev" aria-label="한 프레임 전">◀</button>'
  + '      <span class="bc-time" id="bcTime">0.00s</span>'
  + '      <button class="bc-step" id="bcNext" aria-label="한 프레임 후">▶</button>'
  + '    </div>'
  + '    <p class="bc-hint" id="bcHint">영상을 읽는 중…</p>'
  + '    <div class="bc-acts">'
  + '      <button class="btn" id="bcBest">베스트 컷</button>'
  + '      <button class="btn primary" id="bcUse" disabled>이 프레임으로 판독</button>'
  + '    </div>'
  + '  </div>'
  + '</div>';

  function mount(opts) {
    opts = opts || {};
    var data = opts.data || {};

    var root = document.getElementById('app');
    root.innerHTML = TPL;

    if (opts.backHref) {
      var bl = $('backLink');
      bl.href = opts.backHref;
      bl.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>' + (opts.backLabel || '크루 포털');
      bl.hidden = false;
    }

    /* ---------------- state ---------------- */
    var S = {
      src: document.createElement('canvas'),
      work: document.createElement('canvas'),
      edge: null,
      iw: 0, ih: 0, fit: 1,
      zoom: 1, tx: 0, ty: 0,
      img: false,
      markers: [], show: true,
      f: { bright: 100, contrast: 100, gamma: 1, gray: 0, inv: 0, sharp: 0, flipX: 0, flipY: 0 },
      result: '', note: '', spur: '', bulge: '', weight: '', hatch: '',
      manual: false, rec: null,
      item: null,
      saving: false
    };
    var viewer = $('viewer'), photo = $('photo'), marks = $('marks');

    /* ---------------- toast / busy ---------------- */
    var toastT = null;
    function toast(msg, kind) {
      var t = $('toast');
      t.textContent = msg;
      t.className = 'toast on' + (kind === 'err' ? ' err' : '');
      clearTimeout(toastT);
      toastT = setTimeout(function () { t.className = 'toast' + (kind === 'err' ? ' err' : ''); }, kind === 'err' ? 3800 : 2200);
    }
    var busyN = 0;
    function busy(on, txt) {
      busyN = Math.max(0, busyN + (on ? 1 : -1));
      if (txt) $('busyTxt').textContent = txt;
      $('busy').classList.toggle('on', busyN > 0);
    }

    /* ---------------- sheets ---------------- */
    var openSheet = null;
    function sheet(id) {
      if (openSheet && openSheet !== id) closeSheets();
      $('sheetBg').classList.add('on');
      $(id).classList.add('on');
      openSheet = id;
    }
    function closeSheets() {
      $('sheetBg').classList.remove('on');
      ['filterSheet', 'itemSheet', 'confirmSheet'].forEach(function (i) { $(i).classList.remove('on'); });
      openSheet = null;
    }
    $('sheetBg').addEventListener('click', closeSheets);
    root.addEventListener('click', function (e) {
      var c = e.target.closest('[data-close]');
      if (c) closeSheets();
    });

    /* ---------------- image ---------------- */
    /* 사진 촬영(capture)과 기존 사진·앨범(파일 선택)을 나눈다.
       capture 속성이 있는 입력은 안드로이드에서 카메라만 열리므로
       앨범·갤러리는 capture 없는 #fileAlbum으로 연다. */
    $('pickCamera').addEventListener('click', function () { $('fileCamera').click(); });
    $('pickAlbum').addEventListener('click', function () { $('fileAlbum').click(); });
    $('pickAnother').addEventListener('click', function () { $('fileAlbum').click(); });
    function onFilePicked() {
      var f = this.files && this.files[0];
      this.value = '';
      if (!f) return;
      if (/^video\//i.test(f.type) || /\.(mp4|m4v|mov|webm|3gp|mkv)$/i.test(f.name || '')) openBestCut(f);
      else loadFile(f);
    }
    $('fileCamera').addEventListener('change', onFilePicked);
    $('fileAlbum').addEventListener('change', onFilePicked);

    /* ---------------- 실시간 자동초점 촬영 ----------------
       기본은 전면(셀피) 카메라 — 미리보기에서 가이드 영역의 라플라시안 선명도와
       프레임 흔들림을 재서, 초점이 맞고 손떨림이 일정 시간 멈추면 자동으로 찍는다.
       상단 '전/후면' 버튼으로 전면(user) ↔ 후면(environment) 스트림을 바로 바꾼다.
       미리보기는 좌우반전하지 않는다 — 보이는 그대로가 저장 사진이 되도록.
       권한 거부·미지원이면 기존 파일 카메라(input capture)로 내려간다. */
    var SHARP_MIN = 55;     /* 라플라시안 분산 — 낮으면 흐림 */
    var MOTION_MAX = 8;     /* 프레임 간 평균 차이 — 높으면 흔들림 */
    var STILL_MS = 170;     /* 초점·정지 유지 시간 (60ms 간격 3프레임 ≈ 0.18초) */
    var FRAME_MS = 60;      /* 분석 간격 — 약 16fps, 게코가 움직이기 전에 잡는다 */
    var BASE_MS = 600;      /* 카메라를 켜고 기준 배경을 잡는 시간 */
    var LIT_MIN = 55;       /* 이보다 어두우면 조명을 켜라고 안내 */
    var LIT_MAX = 225;      /* 이보다 밝으면 과노출·반사로 본다 */
    var GLARE_MAX = 0.22;   /* 하이라이트가 날아간 픽셀 비율 */
    var SOFT_MS = 1100;     /* 초점이 이만큼 계속 흐리면 렌즈·바닥을 닦으라고 안내 */
    var LV = { stream: null, raf: 0, on: true, alive: false, busy: false,
               last: 0, stillAt: 0, softAt: 0, cv: null, ctx: null, prev: null, gray: null,
               base: null, baseScore: 0, baseAt: 0, t0: 0,
               facing: 'user', switching: false, deviceId: '', gen: 0 };

    /* 실시간 코칭 멘트 — 분석값에 따라 카메라 가이드 바로 아래에 띄운다.
       포토박스에서는 카메라–아크릴 거리가 고정이라 거리 조절 대신
       조명·렌즈·포토박스 바닥을 짚어 준다. */
    var MSG = {
      open:   '카메라를 여는 중…',
      dark:   '조명이 어두워요<small>조명을 켜거나 밝은 곳에서 촬영해 보세요</small>',
      blown:  '빛 반사가 강해요<small>조명 각도를 살짝 조절해 보세요</small>',
      base:   '기준 배경 잡는 중…<small>잠시만요</small>',
      wait:   '개체를 가이드 중앙에<small>가져다 대세요 · 지금 찍으려면 셔터</small>',
      focus:  '초점 맞추는 중…',
      soft:   '초점이 흐려요<small>카메라 렌즈나 포토박스 바닥(배변·이물질)을 닦고 중앙에 맞춰 주세요</small>',
      motion: '개체가 움직이고 있어요<small>잠깐 멈추면 자동 촬영됩니다</small>',
      ready:  '초점 좋아요!<small>곧 자동 촬영됩니다</small>',
      manual: '준비됐어요<small>셔터를 눌러 주세요</small>',
      shot:   '촬영합니다…'
    };

    var hintHtml = '';
    function coach(html, tone) {
      var el = $('liveHint');
      if (html !== hintHtml) { el.innerHTML = html; hintHtml = html; }
      el.className = 'live-hint' + (tone ? ' ' + tone : '');
    }
    function liveHint(txt) { coach(txt, ''); }

    function camStop() {
      if (LV.stream) {
        try { LV.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        LV.stream = null;
      }
      var v = $('liveVideo');
      try { v.pause(); } catch (e) {}
      try { v.srcObject = null; } catch (e) {}
    }

    /* 카메라를 (다시) 열 때마다 기준 배경·흔들림·초점 상태를 처음으로 되돌린다.
       gen을 올려 전환 전에 시작한 캡처 결과가 뒤늦게 끼어들지 않게 한다. */
    function resetLive() {
      LV.gen++;
      if (LV.raf) { cancelAnimationFrame(LV.raf); LV.raf = 0; }
      LV.stillAt = 0; LV.softAt = 0; LV.prev = null; LV.busy = false; LV.last = 0;
      LV.base = null; LV.baseScore = 0; LV.baseAt = 0; LV.t0 = 0;
      $('torch').hidden = true;
      $('torch').classList.remove('on');
      $('liveGuide').classList.remove('lock');
      $('liveTarget').classList.remove('lock');
      hintHtml = '';
    }

    /* 전/후면 버튼 — 지금 어느 카메라인지 읽어 주고, 전환 중에는 잠근다 */
    function syncFlip() {
      var b = $('flipCam');
      if (!b) return;
      var front = LV.facing !== 'environment';
      b.setAttribute('data-facing', front ? 'user' : 'environment');
      b.setAttribute('aria-label', front
        ? '지금 전면(셀피) 카메라 · 눌러서 후면으로 전환'
        : '지금 후면 카메라 · 눌러서 전면(셀피)으로 전환');
    }

    /* facing: 'user' = 전면(셀피) · 'environment' = 후면.
       카메라를 바꿀 때는 먼저 기존 스트림을 닫는다 — 안드로이드에서
       두 카메라를 동시에 열면 새 요청이 실패하는 기기가 많다. */
    function startStream(mode, isSwitch) {
      var md = navigator.mediaDevices;
      var before = LV.deviceId;
      camStop();
      resetLive();
      LV.facing = mode;
      LV.switching = true;
      syncFlip();
      $('flipCam').disabled = true;
      liveHint(isSwitch ? (mode === 'user' ? '전면(셀피) 카메라로 바꾸는 중…' : '후면 카메라로 바꾸는 중…') : MSG.open);
      md.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 }, height: { ideal: 1080 },
          focusMode: { ideal: 'continuous' }
        }
      }).then(function (st) {
        LV.switching = false;
        $('flipCam').disabled = false;
        if (!LV.alive) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
        LV.stream = st;
        var v = $('liveVideo');
        v.srcObject = st;
        var p = v.play(); if (p && p.catch) p.catch(function () {});
        var tr = st.getVideoTracks()[0];
        var stg = {};
        try { stg = tr.getSettings ? tr.getSettings() : {}; } catch (e) { stg = {}; }
        LV.deviceId = stg.deviceId || '';
        LV.facing = stg.facingMode || mode;
        syncFlip();
        if (isSwitch) {
          if (before && LV.deviceId && before === LV.deviceId) {
            toast('이 기기에서는 전·후면 카메라를 바꿀 수 없습니다', 'err');
          } else {
            toast(LV.facing === 'user' ? '전면(셀피) 카메라로 전환' : '후면 카메라로 전환');
          }
        }
        try {
          var cap = tr.getCapabilities ? tr.getCapabilities() : {};
          if (cap.torch) $('torch').hidden = false;
          if (cap.focusMode && String(cap.focusMode).indexOf('continuous') >= 0) {
            var ac = tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
            if (ac && ac.catch) ac.catch(function () {});
          }
        } catch (e) {}
        tick();
      }).catch(function () {
        LV.switching = false;
        $('flipCam').disabled = false;
        if (isSwitch) {
          /* 전환이 안 되면 처음 쓰던 카메라로 되돌린다 */
          toast('카메라를 바꾸지 못해 이전 카메라로 돌아갑니다', 'err');
          startStream(mode === 'user' ? 'environment' : 'user', false);
          return;
        }
        closeLive();
        toast('카메라를 열 수 없습니다 · 기본 카메라로 엽니다', 'err');
        setTimeout(function () { $('fileCamera').click(); }, 350);
      });
    }

    function openLive() {
      var md = navigator.mediaDevices;
      if (!md || !md.getUserMedia) {
        toast('이 기기에서는 실시간 카메라를 열 수 없습니다 · 기본 카메라로 엽니다', 'err');
        setTimeout(function () { $('fileCamera').click(); }, 350);
        return;
      }
      LV.alive = true;
      $('liveCam').hidden = false;
      document.body.style.overflow = 'hidden';
      startStream('user', false);   /* 기본은 전면(셀피) */
    }

    function flipCam() {
      if (!LV.alive || LV.switching) return;
      startStream(LV.facing === 'environment' ? 'user' : 'environment', true);
    }

    function closeLive() {
      LV.alive = false;
      LV.switching = false;
      LV.gen++;
      if (LV.raf) { cancelAnimationFrame(LV.raf); LV.raf = 0; }
      camStop();
      $('liveCam').hidden = true;
      $('torch').hidden = true;
      $('torch').classList.remove('on');
      document.body.style.overflow = '';
    }

    function tick() {
      if (!LV.alive) return;
      LV.raf = requestAnimationFrame(tick);
      var now = (window.performance && performance.now) ? performance.now() : Date.now();
      if (now - LV.last < FRAME_MS) return;
      LV.last = now;
      analyze(now);
    }

    function analyze(now) {
      var v = $('liveVideo');
      var vw = v.videoWidth, vh = v.videoHeight;
      if (!vw || !vh) return;
      var w = 160, h = 160;
      if (!LV.cv) {
        LV.cv = document.createElement('canvas');
        LV.ctx = LV.cv.getContext('2d', { willReadFrequently: true });
      }
      LV.cv.width = w; LV.cv.height = h;
      var gw = vw * 0.62, gh = vh * 0.5;
      var gx = (vw - gw) / 2, gy = (vh - gh) / 2;
      var c = LV.ctx;
      c.drawImage(v, gx, gy, gw, gh, 0, 0, w, h);
      var d;
      try { d = c.getImageData(0, 0, w, h).data; } catch (e) { return; }

      if (!LV.gray) LV.gray = new Float32Array(w * h);
      var g = LV.gray, lum = 0, hot = 0, i, j;
      for (i = 0, j = 0; i < d.length; i += 4, j++) {
        var r = d[i], gg = d[i + 1], bb = d[i + 2];
        var gv = r * 0.299 + gg * 0.587 + bb * 0.114;
        g[j] = gv; lum += gv;
        /* 하이라이트가 날아간 픽셀 — 빛 반사 판단 */
        if (r > 245 && gg > 245 && bb > 245) hot++;
      }
      lum /= (w * h);
      var glare = hot / (w * h);

      /* 라플라시안 분산 = 초점 점수 */
      var sum = 0, sum2 = 0, n = 0;
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          var k = y * w + x;
          var lap = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w];
          sum += lap; sum2 += lap * lap; n++;
        }
      }
      var mean = n ? sum / n : 0;
      var score = n ? Math.max(0, sum2 / n - mean * mean) : 0;

      /* 프레임 간 흔들림 */
      var motion = 0;
      if (LV.prev) {
        var acc = 0;
        for (i = 0; i < g.length; i++) acc += Math.abs(g[i] - LV.prev[i]);
        motion = acc / g.length;
      }
      LV.prev = new Float32Array(g);

      /* 너무 어둡거나 빛이 반사되면 기준 배경을 잡기 전에 먼저 코칭한다 */
      var dark = lum < LIT_MIN;
      var blown = lum > LIT_MAX || glare > GLARE_MAX;
      if (dark || blown) {
        LV.stillAt = 0; LV.softAt = 0;
        $('liveGuide').classList.remove('lock');
        $('liveTarget').classList.remove('lock');
        setMeter(score, false, false);
        coach(dark ? MSG.dark : MSG.blown, 'warn');
        return;
      }

      /* 카메라를 켜자마자 1초 기준 배경을 잡는다.
         가이드 안에 개체가 들어와 장면이 바뀔 때만 자동 촬영이 가능하다. */
      if (!LV.base) {
        if (!LV.t0) LV.t0 = now;
        if (now - LV.t0 < BASE_MS) {
          coach(MSG.base);
          $('liveGuide').classList.remove('lock');
          $('liveTarget').classList.remove('lock');
          setMeter(score, false);
          return;
        }
        LV.base = new Float32Array(g);
        LV.baseScore = score;
        LV.baseAt = now;
        LV.stillAt = 0;
        coach(MSG.wait);
        return;
      }
      /* 오래 기다리는 동안 폰이나 배경을 옮길 수 있으니 15초마다 기준을 다시 잡는다 */
      if (LV.on && now - LV.baseAt > 15000 && !LV.busy) {
        LV.base = new Float32Array(g);
        LV.baseScore = score;
        LV.baseAt = now;
        LV.stillAt = 0;
      }

      var diff = 0;
      for (i = 0; i < g.length; i++) diff += Math.abs(g[i] - LV.base[i]);
      diff /= g.length;
      var edgeUp = score > LV.baseScore * 1.35 && score - LV.baseScore > 12;
      var present = diff >= 9 || edgeUp;

      var lit = !dark && !blown;
      var sharp = score >= SHARP_MIN;
      var steady = motion <= MOTION_MAX;
      var ok = lit && present && sharp && steady;

      /* 표시 */
      $('liveGuide').classList.toggle('lock', ok);
      $('liveTarget').classList.toggle('lock', ok);
      setMeter(score, ok, lit);

      if (!present) { coach(MSG.wait); LV.stillAt = 0; LV.softAt = 0; return; }
      if (!sharp) {
        /* 초점이 계속 흐리면 렌즈·포토박스 바닥을 짚어 준다 */
        if (!LV.softAt) LV.softAt = now;
        coach(now - LV.softAt > SOFT_MS ? MSG.soft : MSG.focus);
        LV.stillAt = 0;
        return;
      }
      LV.softAt = 0;
      if (!steady) { coach(MSG.motion); LV.stillAt = 0; return; }

      if (!LV.stillAt) LV.stillAt = now;
      var held = now - LV.stillAt;
      if (held < STILL_MS) {
        coach(MSG.ready, 'ok');
        return;
      }
      if (LV.on && !LV.busy) {
        coach(MSG.shot, 'ok');
        captureFromLive();
      } else {
        coach(MSG.manual, 'ok');
      }
    }

    function setMeter(score, ok, lit) {
      var meter = $('liveScore');
      meter.className = 'lv-meter' + (ok ? ' ok' : (lit === false ? ' dim' : ''));
      meter.querySelector('b').textContent = Math.round(score);
      meter.querySelector('i').style.width = Math.min(100, Math.round(score / 1.6)) + '%';
    }

    function captureFromLive() {
      var v = $('liveVideo');
      if (!v.videoWidth || LV.busy) return;
      LV.busy = true;
      var gen = LV.gen;   /* 촬영 중 전/후면을 바꾸면 이 결과는 버린다 */
      var c = document.createElement('canvas');
      var k = Math.min(1, MAXDIM / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.max(1, Math.round(v.videoWidth * k));
      c.height = Math.max(1, Math.round(v.videoHeight * k));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      var finish = function (blob) {
        if (gen !== LV.gen) return;
        LV.busy = false;
        if (!blob) { toast('사진을 만들지 못했습니다', 'err'); return; }
        if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} }
        var f;
        try { f = new File([blob], 'pore-' + Date.now() + '.jpg', { type: 'image/jpeg' }); }
        catch (e) { f = blob; f.name = 'pore-' + Date.now() + '.jpg'; }
        closeLive();
        loadFile(f);
      };
      if (c.toBlob) c.toBlob(finish, 'image/jpeg', 0.92);
      else {
        try {
          var url = c.toDataURL('image/jpeg', 0.92);
          var bin = atob(url.split(',')[1]);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          finish(new Blob([arr], { type: 'image/jpeg' }));
        } catch (e) { finish(null); }
      }
    }

        /* ---------------- 동영상 베스트 컷 ----------------
       동영상을 0.2초 간격(최대 36프레임)으로 훑으며 가이드 영역의 라플라시안
       선명도를 재고, 가장 선명한 시점으로 이동한다. 이후 슬라이더·프레임
       이동으로 미세 조정해 그 프레임을 판독 화면으로 넘긴다. */
    var BC = { url: '', dur: 0, best: 0, bestScore: 0, busy: false, cv: null, ctx: null, seekT: 0 };

    function sharpnessOf(src, sx, sy, sw, sh) {
      if (!BC.cv) {
        BC.cv = document.createElement('canvas');
        BC.ctx = BC.cv.getContext('2d', { willReadFrequently: true });
      }
      var w = 160, h = 128;
      BC.cv.width = w; BC.cv.height = h;
      var c = BC.ctx;
      try { c.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); } catch (e) { return 0; }
      var d;
      try { d = c.getImageData(0, 0, w, h).data; } catch (e) { return 0; }
      var g = new Float32Array(w * h), i, j;
      for (i = 0, j = 0; i < d.length; i += 4, j++) g[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      var sum = 0, sum2 = 0, n = 0;
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          var k = y * w + x;
          var lap = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w];
          sum += lap; sum2 += lap * lap; n++;
        }
      }
      var mean = n ? sum / n : 0;
      return n ? Math.max(0, sum2 / n - mean * mean) : 0;
    }

    function videoScore(v) {
      var vw = v.videoWidth, vh = v.videoHeight;
      if (!vw || !vh) return 0;
      var gw = vw * 0.62, gh = vh * 0.5;
      return sharpnessOf(v, (vw - gw) / 2, (vh - gh) / 2, gw, gh);
    }

    function openBestCut(file) {
      closeLive();
      BC.url = URL.createObjectURL(file);
      BC.dur = 0; BC.best = 0; BC.bestScore = 0; BC.busy = false;
      var v = $('bcVideo');
      v.src = BC.url;
      $('bcSheet').hidden = false;
      $('bcBadge').hidden = true;
      $('bcUse').disabled = true;
      $('bcRange').value = 0;
      $('bcTime').textContent = '0.00s';
      $('bcHint').textContent = '영상을 읽는 중…';
      document.body.style.overflow = 'hidden';
      v.onloadedmetadata = function () {
        BC.dur = v.duration || 0;
        $('bcRange').max = Math.max(0.2, BC.dur || 0.2);
        scanBestCut();
      };
      v.onerror = function () {
        $('bcHint').textContent = '이 동영상을 브라우저에서 읽을 수 없습니다. 다른 파일로 시도해 주세요.';
      };
    }

    function closeBestCut() {
      BC.busy = false;
      clearTimeout(BC.seekT);
      var v = $('bcVideo');
      try { v.pause(); } catch (e) {}
      try { v.removeAttribute('src'); v.load(); } catch (e) {}
      if (BC.url) { try { URL.revokeObjectURL(BC.url); } catch (e) {} BC.url = ''; }
      $('bcSheet').hidden = true;
      document.body.style.overflow = '';
    }

    function bcSeek(t, wait) {
      var v = $('bcVideo');
      return new Promise(function (res) {
        var done = false;
        function fin() {
          if (done) return;
          done = true;
          v.removeEventListener('seeked', fin);
          setTimeout(res, wait || 40);
        }
        v.addEventListener('seeked', fin);
        setTimeout(fin, 1400);
        try { v.currentTime = Math.max(0, Math.min(BC.dur || v.duration || 0, t)); }
        catch (e) { fin(); }
      });
    }

    function bcSync() {
      var v = $('bcVideo');
      var t = v.currentTime || 0;
      $('bcTime').textContent = t.toFixed(2) + 's';
      $('bcRange').value = t;
      $('bcBadge').hidden = !(BC.bestScore > 0 && Math.abs(t - BC.best) < 0.06);
    }

    function scanBestCut() {
      var v = $('bcVideo');
      if (!BC.dur || !isFinite(BC.dur)) {
        $('bcHint').textContent = '영상 길이를 알 수 없어요 · 슬라이더로 골라 주세요';
        $('bcUse').disabled = false;
        return;
      }
      BC.busy = true;
      var n = Math.max(8, Math.min(36, Math.round(BC.dur / 0.2) || 8));
      var step = BC.dur / n;
      var i = 0;
      (function next() {
        if (!BC.busy) return;
        if (i >= n) {
          BC.busy = false;
          $('bcUse').disabled = false;
          bcSeek(BC.best, 60).then(function () {
            bcSync();
            $('bcHint').textContent = '베스트 컷 ' + BC.best.toFixed(2) + 's (선명도 ' + Math.round(BC.bestScore)
              + ') · 슬라이더로 미세 조정하세요';
          });
          return;
        }
        var t = Math.min(BC.dur - 0.02, i * step + 0.05);
        i++;
        $('bcHint').textContent = '베스트 컷 찾는 중… ' + i + '/' + n;
        bcSeek(t).then(function () {
          var sc = videoScore(v);
          if (sc > BC.bestScore) { BC.bestScore = sc; BC.best = Math.max(0, v.currentTime || t); }
          bcSync();
          next();
        });
      })();
    }

    function useBestCut() {
      var v = $('bcVideo');
      if (!v.videoWidth) { toast('아직 영상을 읽는 중입니다', 'err'); return; }
      var c = document.createElement('canvas');
      var k = Math.min(1, MAXDIM / Math.max(v.videoWidth, v.videoHeight));
      c.width = Math.max(1, Math.round(v.videoWidth * k));
      c.height = Math.max(1, Math.round(v.videoHeight * k));
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(function (b) {
        if (!b) { toast('프레임을 만들지 못했습니다', 'err'); return; }
        var f;
        try { f = new File([b], 'pore-frame.jpg', { type: 'image/jpeg' }); }
        catch (e) { f = b; f.name = 'pore-frame.jpg'; }
        closeBestCut();
        loadFile(f);
      }, 'image/jpeg', 0.94);
    }

    $('bcClose').addEventListener('click', closeBestCut);
    $('bcUse').addEventListener('click', useBestCut);
    $('bcBest').addEventListener('click', function () {
      if (!BC.bestScore) { scanBestCut(); return; }
      bcSeek(BC.best, 60).then(bcSync);
    });
    $('bcPrev').addEventListener('click', function () {
      var v = $('bcVideo');
      if (!v.videoWidth) return;
      bcSeek((v.currentTime || 0) - 0.04, 30).then(bcSync);
    });
    $('bcNext').addEventListener('click', function () {
      var v = $('bcVideo');
      if (!v.videoWidth) return;
      bcSeek((v.currentTime || 0) + 0.04, 30).then(bcSync);
    });
    $('bcRange').addEventListener('input', function () {
      var v = $('bcVideo');
      if (!v.videoWidth) return;
      var t = parseFloat(this.value) || 0;
      $('bcTime').textContent = t.toFixed(2) + 's';
      clearTimeout(BC.seekT);
      BC.seekT = setTimeout(function () {
        bcSeek(t, 20).then(bcSync);
      }, 60);
    });
    $('bcVideo').addEventListener('seeked', bcSync);

    $('pickLive').addEventListener('click', function () { openLive(); });
    $('liveClose').addEventListener('click', closeLive);
    $('flipCam').addEventListener('click', flipCam);
    $('shutter').addEventListener('click', function () { captureFromLive(); });
    $('autoShot').addEventListener('click', function () {
      LV.on = !LV.on;
      this.classList.toggle('on', LV.on);
      this.setAttribute('aria-pressed', LV.on ? 'true' : 'false');
      LV.stillAt = 0;
      toast(LV.on ? '자동인식 켜짐 · 초점과 정지가 맞으면 자동으로 찍어요' : '자동인식 꺼짐 · 셔터로 찍으세요');
    });

    /* ---------------- 초점 유도 ----------------
       프리뷰를 탭하거나 '초점 다시 잡기'를 누르면 그 지점(기본 가운데)으로 한 번
       초점을 잡는다. pointsOfInterest·focusMode를 지원하는 기기에서만 시도하고,
       잡은 뒤에는 다시 continuous로 돌려 둔다. 미지원 기기에서는 조용히 넘어가고
       가운데 가이드에 맞추라는 안내만 한 번 띄운다. */
    function lvTrack() { return LV.stream ? LV.stream.getVideoTracks()[0] : null; }

    function ringAt(cx, cy) {
      var ring = $('focusRing');
      ring.hidden = true;
      void ring.offsetWidth;   /* 애니메이션 재시작 */
      ring.style.left = cx + 'px';
      ring.style.top = cy + 'px';
      ring.hidden = false;
    }

    function focusAt(cx, cy) {
      ringAt(cx, cy);
      var v = $('liveVideo'), tr = lvTrack();
      if (!v || !tr) return;
      var r = v.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var x = Math.min(1, Math.max(0, (cx - r.left) / r.width));
      var y = Math.min(1, Math.max(0, (cy - r.top) / r.height));
      var caps = {};
      try { caps = tr.getCapabilities ? tr.getCapabilities() : {}; } catch (e) { caps = {}; }
      var adv = {}, can = false, modes = [];
      if (caps.focusMode) modes = [].concat(caps.focusMode);
      if (caps.pointsOfInterest) { adv.pointsOfInterest = [{ x: x, y: y }]; can = true; }
      if (modes.indexOf('single-shot') >= 0) { adv.focusMode = 'single-shot'; can = true; }
      if (!can) {
        if (!LV.focusTip) {
          LV.focusTip = true;
          toast('이 기기는 탭 초점이 안 됩니다 · 개체를 가운데 가이드에 맞춰 주세요');
        }
        return;
      }
      try {
        var p = tr.applyConstraints({ advanced: [adv] });
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
      /* 한 번 잡은 초점은 잠시 뒤 연속 초점으로 되돌린다 */
      setTimeout(function () {
        if (!LV.stream || lvTrack() !== tr) return;
        if ([].concat(caps.focusMode || []).indexOf('continuous') < 0) return;
        try {
          var q = tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
          if (q && q.catch) q.catch(function () {});
        } catch (e) {}
      }, 1400);
    }

    $('liveVideo').addEventListener('pointerdown', function (e) {
      if (!LV.alive) return;
      focusAt(e.clientX, e.clientY);
    });
    $('refocus').addEventListener('click', function (e) {
      e.preventDefault();
      var v = $('liveVideo'), r = v.getBoundingClientRect();
      focusAt(r.left + r.width / 2, r.top + r.height / 2);
    });
    $('torch').addEventListener('click', function () {
      var st = LV.stream; if (!st) return;
      var tr = st.getVideoTracks()[0];
      var want = !this.classList.contains('on');
      var self = this;
      try {
        var ac = tr.applyConstraints({ advanced: [{ torch: want }] });
        if (ac && ac.then) ac.then(function () { self.classList.toggle('on', want); }).catch(function () { toast('플래시를 바꿀 수 없습니다', 'err'); });
        else self.classList.toggle('on', want);
      } catch (e) { toast('플래시를 바꿀 수 없습니다', 'err'); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (LV.alive) closeLive();
      else if (!$('bcSheet').hidden) closeBestCut();
    });

    function loadFile(file) {
      busy(true, '사진 불러오는 중…');
      var done = function (bmp) {
        try {
          var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
          if (!w || !h) throw new Error('empty');
          var k = Math.min(1, MAXDIM / Math.max(w, h));
          S.iw = Math.max(1, Math.round(w * k));
          S.ih = Math.max(1, Math.round(h * k));
          S.src.width = S.iw; S.src.height = S.ih;
          var c = S.src.getContext('2d');
          c.clearRect(0, 0, S.iw, S.ih);
          c.drawImage(bmp, 0, 0, S.iw, S.ih);
          if (bmp.close) { try { bmp.close(); } catch (e) {} }
          S.markers = [];
          S.zoom = 1; S.tx = 0; S.ty = 0;
          S.img = true;
          S.edge = null;
          resetJudgment();
          $('empty').hidden = true;
          ['zoomRow', 'chips', 'porebar', 'checks', 'resultSect', 'savebar'].forEach(function (id) { $(id).hidden = false; });
          $('reticle').hidden = false;
          $('zoomBadge').hidden = false;
          $('hintbar').hidden = false;
          setTimeout(function () { $('hintbar').hidden = true; }, 6800);
          syncStep3();
          measure();
          process();
          updateMarks();
          renderHist();
        } finally { busy(false); }
      };
      var fail = function () { busy(false); toast('사진을 열지 못했습니다. 다른 사진으로 시도해 주세요.', 'err'); };

      if (window.createImageBitmap) {
        var p;
        try { p = createImageBitmap(file, { imageOrientation: 'from-image' }); }
        catch (e) { p = createImageBitmap(file); }
        Promise.resolve(p).then(done).catch(function () {
          var img = new Image();
          img.onload = function () { done(img); };
          img.onerror = fail;
          img.src = URL.createObjectURL(file);
        });
      } else {
        var img = new Image();
        img.onload = function () { done(img); };
        img.onerror = fail;
        img.src = URL.createObjectURL(file);
      }
    }

    /* ---------------- processing (gamma, sharpen) ---------------- */
    var procT = null;
    function requestProcess() {
      clearTimeout(procT);
      procT = setTimeout(process, 130);
    }
    function process() {
      if (!S.img) return;
      var w = S.work.getContext('2d');
      S.work.width = S.iw; S.work.height = S.ih;
      w.clearRect(0, 0, S.iw, S.ih);
      w.drawImage(S.src, 0, 0);

      if (S.f.sharp) {
        if (!S.edge) S.edge = document.createElement('canvas');
        S.edge.width = S.iw; S.edge.height = S.ih;
        var e = S.edge.getContext('2d');
        e.clearRect(0, 0, S.iw, S.ih);
        e.drawImage(S.src, 0, 0);
        e.globalCompositeOperation = 'difference';
        e.filter = 'blur(1.1px)';
        e.drawImage(S.src, 0, 0);
        e.filter = 'none';
        e.globalCompositeOperation = 'source-over';
        w.globalCompositeOperation = 'lighter';
        w.globalAlpha = 0.62;
        w.drawImage(S.edge, 0, 0);
        w.globalAlpha = 1;
        w.globalCompositeOperation = 'source-over';
      }

      if (S.f.gamma !== 1) {
        try {
          var id = w.getImageData(0, 0, S.iw, S.ih);
          var d = id.data, lut = new Uint8ClampedArray(256), i;
          var g = S.f.gamma;
          for (i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(i / 255, 1 / g));
          for (i = 0; i < d.length; i += 4) {
            d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
          }
          w.putImageData(id, 0, 0);
        } catch (err) { /* tainted canvas: leave as drawn */ }
      }
      draw();
    }

    /* ---------------- geometry / drawing ---------------- */
    function measure() {
      var r = viewer.getBoundingClientRect();
      if (!S.iw || !S.ih) return;
      S.fit = Math.min(r.width / S.iw, r.height / S.ih);
      clampPan();
    }
    function clampPan() {
      var r = viewer.getBoundingClientRect();
      var w = S.iw * S.fit * S.zoom, h = S.ih * S.fit * S.zoom;
      if (w <= r.width) S.tx = (r.width - w) / 2;
      else S.tx = Math.min(0, Math.max(r.width - w, S.tx));
      if (h <= r.height) S.ty = (r.height - h) / 2;
      else S.ty = Math.min(0, Math.max(r.height - h, S.ty));
    }
    function draw() {
      if (!S.img) return;
      var r = viewer.getBoundingClientRect();
      var cw = Math.max(1, Math.round(r.width)), ch = Math.max(1, Math.round(r.height));
      var dpr = Math.min(2.5, window.devicePixelRatio || 1);
      [photo, marks].forEach(function (c) {
        if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) {
          c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
        }
        c.style.width = cw + 'px'; c.style.height = ch + 'px';
      });
      var s = S.fit * S.zoom;
      var p = photo.getContext('2d');
      p.setTransform(dpr, 0, 0, dpr, 0, 0);
      p.clearRect(0, 0, cw, ch);
      p.imageSmoothingEnabled = s < 2.4;
      if (p.imageSmoothingQuality !== undefined) p.imageSmoothingQuality = 'high';
      /* 거울 포토박스 대비 상하·좌우반전 — 표시만 뒤집고 원본은 그대로 둔다. */
      var dw = S.iw * s, dh = S.ih * s;
      p.save();
      p.translate(S.tx + dw / 2, S.ty + dh / 2);
      p.scale(S.f.flipX ? -1 : 1, S.f.flipY ? -1 : 1);
      p.drawImage(S.work, -dw / 2, -dh / 2, dw, dh);
      p.restore();

      var m = marks.getContext('2d');
      m.setTransform(dpr, 0, 0, dpr, 0, 0);
      m.clearRect(0, 0, cw, ch);
      if (S.show) drawMarks(m, s, cw, ch);
    }
    function drawMarks(m, s, cw, ch) {
      var n = S.markers.length;
      for (var i = 0; i < n; i++) {
        var mk = S.markers[i];
        var nx = S.f.flipX ? 1 - mk.x : mk.x;
        var ny = S.f.flipY ? 1 - mk.y : mk.y;
        var x = S.tx + nx * S.iw * s, y = S.ty + ny * S.ih * s;
        if (x < -20 || y < -20 || x > cw + 20 || y > ch + 20) continue;
        m.beginPath();
        m.arc(x, y, 8, 0, Math.PI * 2);
        m.fillStyle = 'rgba(119,240,82,.18)';
        m.fill();
        m.lineWidth = 1.6;
        m.strokeStyle = 'rgba(119,240,82,.95)';
        m.stroke();
        m.beginPath();
        m.arc(x, y, 1.7, 0, Math.PI * 2);
        m.fillStyle = '#EDF2E9';
        m.fill();
        if (n <= 16) {
          m.font = '600 8.5px "JetBrains Mono", monospace';
          m.fillStyle = 'rgba(119,240,82,.92)';
          m.fillText(String(i + 1), x + 10, y - 8);
        }
      }
    }

    function setFilterCss() {
      var f = S.f;
      photo.style.filter = 'brightness(' + f.bright + '%) contrast(' + f.contrast + '%) grayscale(' + f.gray + ') invert(' + f.inv + ')';
    }
    setFilterCss();

    function zoomAt(cx, cy, z) {
      z = Math.min(MAXZOOM, Math.max(1, Math.round(z * 100) / 100));
      var r = viewer.getBoundingClientRect();
      var px = cx - r.left, py = cy - r.top;
      var s0 = S.fit * S.zoom, s1 = S.fit * z;
      if (s0 > 0) {
        S.tx = px - (px - S.tx) * (s1 / s0);
        S.ty = py - (py - S.ty) * (s1 / s0);
      }
      S.zoom = z;
      clampPan(); syncZoom(); draw();
    }
    function zoomTo(z) {
      var r = viewer.getBoundingClientRect();
      zoomAt(r.left + r.width / 2, r.top + r.height / 2, z);
    }
    function syncZoom() {
      var rng = $('zoomRange');
      rng.value = S.zoom;
      rng.style.setProperty('--fill', ((S.zoom - 1) / (MAXZOOM - 1) * 100) + '%');
      $('zoomTxt').textContent = (Math.round(S.zoom * 10) / 10).toFixed(1);
    }
    $('zoomRange').addEventListener('input', function () { zoomTo(parseFloat(this.value)); });
    $('zIn').addEventListener('click', function () { zoomTo(S.zoom + (S.zoom < 3 ? 0.5 : 1)); });
    $('zOut').addEventListener('click', function () { zoomTo(S.zoom - (S.zoom <= 3 ? 0.5 : 1)); });

    /* ---------------- gestures ---------------- */
    var ptrs = new Map(), drag = null, pinch = null, suppressTap = false;
    function pdist() {
      var a = Array.from(ptrs.values());
      var dx = a[0].x - a[1].x, dy = a[0].y - a[1].y;
      return { d: Math.hypot(dx, dy) || 1, cx: (a[0].x + a[1].x) / 2, cy: (a[0].y + a[1].y) / 2 };
    }
    viewer.addEventListener('pointerdown', function (e) {
      if (!S.img) return;
      try { viewer.setPointerCapture(e.pointerId); } catch (err) {}
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) {
        suppressTap = false;
        drag = { x: e.clientX, y: e.clientY, tx: S.tx, ty: S.ty, moved: 0, t: Date.now() };
      } else if (ptrs.size === 2) {
        suppressTap = true;
        drag = null;
        pinch = pdist();
      }
    });
    viewer.addEventListener('pointermove', function (e) {
      if (!S.img || !ptrs.has(e.pointerId)) return;
      var prev = ptrs.get(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size >= 2 && pinch) {
        var now = pdist();
        var k = now.d / pinch.d;
        var r = viewer.getBoundingClientRect();
        var mdx = now.cx - pinch.cx, mdy = now.cy - pinch.cy;
        S.tx += mdx; S.ty += mdy;
        zoomAt(now.cx, now.cy, S.zoom * k);
        pinch = now;
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
        S.tx = drag.tx + dx; S.ty = drag.ty + dy;
        clampPan(); draw();
      }
    });
    function endPtr(e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size === 0) {
        if (drag && !suppressTap && drag.moved < 9 && Date.now() - drag.t < 600) {
          addMarker(e.clientX, e.clientY);
        }
        drag = null;
      }
    }
    viewer.addEventListener('pointerup', endPtr);
    viewer.addEventListener('pointercancel', function (e) { ptrs.delete(e.pointerId); pinch = null; drag = null; });
    viewer.addEventListener('wheel', function (e) {
      if (!S.img) return;
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, S.zoom * (e.deltaY < 0 ? 1.14 : 1 / 1.14));
    }, { passive: false });
    viewer.addEventListener('dblclick', function (e) {
      if (!S.img) return;
      zoomAt(e.clientX, e.clientY, S.zoom > 1.2 ? 1 : Math.min(MAXZOOM, S.zoom * 2.5));
    });

    /* ---------------- markers ---------------- */
    function addMarker(cx, cy) {
      var r = viewer.getBoundingClientRect();
      var s = S.fit * S.zoom;
      var ix = (cx - r.left - S.tx) / s, iy = (cy - r.top - S.ty) / s;
      var nx = ix / S.iw, ny = iy / S.ih;
      /* 화면이 반전되어 있어도 마커는 원본 사진 좌표로 저장한다 */
      if (S.f.flipX) nx = 1 - nx;
      if (S.f.flipY) ny = 1 - ny;
      if (nx < -0.02 || ny < -0.02 || nx > 1.02 || ny > 1.02) return;
      S.markers.push({ x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) });
      if (!S.show) { S.show = true; }
      updateMarks(); draw();
    }
    /* STEP 3 안내는 사진이 올라온 뒤 보이고, 천공을 찍고 스퍼·돌출까지
       고르면 접어서 화면을 가볍게 둔다 */
    function syncStep3() {
      var el = $('step3');
      if (!el) return;
      el.hidden = !S.img || (S.markers.length > 0 && (!!S.spur || !!S.bulge));
    }

    function updateMarks() {
      var n = S.markers.length;
      $('pCount').textContent = n;
      $('undo').disabled = n === 0;
      $('clearMarks').disabled = n === 0;
      var dots = $('poreDots');
      var show = Math.min(n, 24);
      var html = '';
      for (var i = 0; i < show; i++) html += '<s></s>';
      if (n > 24) html += '<em>+' + (n - 24) + '</em>';
      dots.innerHTML = html;
      var hb = $('hideMarks');
      hb.innerHTML = S.show ? ICON.eye : ICON.eyeoff;
      hb.setAttribute('aria-label', S.show ? '표시 숨기기' : '표시 보기');
      if (S.img) renderRec();
      updateSaveState();
      syncStep3();
    }
    $('undo').addEventListener('click', function () { S.markers.pop(); updateMarks(); draw(); });
    $('hideMarks').addEventListener('click', function () { S.show = !S.show; updateMarks(); draw(); });
    var clearT = 0;
    $('clearMarks').addEventListener('click', function () {
      if (Date.now() - clearT > 2500) {
        clearT = Date.now();
        toast('한 번 더 누르면 표시를 모두 지웁니다');
        return;
      }
      S.markers = []; clearT = 0; updateMarks(); draw();
    });

    /* ---------------- filters ---------------- */
    function syncFilters() {
      var f = S.f;
      $('fBright').value = f.bright; $('fContrast').value = f.contrast; $('fGamma').value = f.gamma;
      $('vBright').textContent = f.bright + '%';
      $('vContrast').textContent = f.contrast + '%';
      $('vGamma').textContent = f.gamma.toFixed(2);
      [['fBright', f.bright], ['fContrast', f.contrast], ['fGamma', f.gamma]].forEach(function (p) {
        var el = $(p[0]);
        var min = +el.min, max = +el.max;
        el.style.setProperty('--fill', ((p[1] - min) / (max - min) * 100) + '%');
      });
      document.querySelectorAll('[data-f]').forEach(function (b) {
        var k = b.getAttribute('data-f');
        if (k === 'grayscale') b.classList.toggle('on', !!f.gray);
        else if (k === 'invert') b.classList.toggle('on', !!f.inv);
        else if (k === 'sharpen') b.classList.toggle('on', !!f.sharp);
        else if (k === 'flipx') b.classList.toggle('on', !!f.flipX);
        else if (k === 'flipy') b.classList.toggle('on', !!f.flipY);
      });
      var custom = f.gray || f.inv || f.sharp || f.flipX || f.flipY || f.bright !== 100 || f.contrast !== 100 || f.gamma !== 1;
      document.querySelectorAll('[data-f="panel"]').forEach(function (b) {
        b.classList.toggle('on', !!custom);
        var i = b.querySelector('i'); if (i) i.hidden = !custom;
      });
      setFilterCss();
    }
    $('fBright').addEventListener('input', function () { S.f.bright = +this.value; syncFilters(); });
    $('fContrast').addEventListener('input', function () { S.f.contrast = +this.value; syncFilters(); });
    $('fGamma').addEventListener('input', function () {
      S.f.gamma = +this.value; syncFilters(); requestProcess();
    });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-f]');
      if (!b) return;
      var k = b.getAttribute('data-f');
      if (k === 'panel') { sheet('filterSheet'); return; }
      if (k === 'reset') {
        S.f = { bright: 100, contrast: 100, gamma: 1, gray: 0, inv: 0, sharp: 0, flipX: 0, flipY: 0 };
        S.edge = null;
        syncFilters(); process();
        toast('보정을 초기화했습니다');
        return;
      }
      if (k === 'grayscale') S.f.gray = S.f.gray ? 0 : 1;
      if (k === 'invert') S.f.inv = S.f.inv ? 0 : 1;
      if (k === 'flipx') { S.f.flipX = S.f.flipX ? 0 : 1; syncFilters(); draw(); return; }
      if (k === 'flipy') { S.f.flipY = S.f.flipY ? 0 : 1; syncFilters(); draw(); return; }
      if (k === 'sharpen') { S.f.sharp = S.f.sharp ? 0 : 1; syncFilters(); process(); return; }
      syncFilters();
    });

    /* ---------------- result ---------------- */
    /* 자동 구분 — 천공 개수 + 스퍼 + 돌출 + 중량·일령으로 미구분/암컷/수컷을 가른다.
       천공이 보이면 수컷 방향. 안 보이면 체중·일령이 충분한지로 암컷과 미구분을 나눈다:
       10g 미만이거나 5개월(150일) 미만, 또는 중량·해칭일이 비어 있으면 천공이 늦게
       올라오는 수컷일 수 있어 암컷으로 단정하지 않고 '미구분'으로 둔다. */
    var MATURE_G = 10, MATURE_DAYS = 150;

    function ageDays(iso) {
      var d = toDateVal(iso);
      if (!d) return null;
      var t = Date.parse(d + 'T00:00:00');
      if (isNaN(t)) return null;
      var now = new Date();
      now.setHours(0, 0, 0, 0);
      var n = Math.round((now.getTime() - t) / 86400000);
      return n >= 0 ? n : null;
    }
    function ageText(days) {
      if (days == null) return '';
      if (days < 60) return days + '일';
      return days + '일 · 약 ' + Math.floor(days / 30.44) + '개월';
    }
    function weightNum() {
      var v = parseFloat(numVal(S.weight));
      return isNaN(v) ? null : v;
    }
    function recommend() {
      var n = S.markers.length;
      var w = weightNum();
      var days = ageDays(S.hatch);
      var wt = w == null ? '' : String(w).replace(/\.0$/, '') + 'g';
      var at = ageText(days);
      var mature = (w != null && w >= MATURE_G) && (days != null && days >= MATURE_DAYS);

      if (n >= 1) {
        return {
          key: 'male',
          why: '천공 ' + n + '개가 보여요 · 수컷 가능성이 높습니다'
            + (wt ? ' (' + wt + ')' : '') + ' · 스퍼·돌출도 함께 봐 주세요'
        };
      }

      /* 무천공 — 여기서 미구분과 암컷을 가른다 */
      if (!mature) {
        var miss = [];
        if (w == null) miss.push('중량 미입력');
        else if (w < MATURE_G) miss.push(wt + ' 저체중');
        if (days == null) miss.push('해칭일 미입력');
        else if (days < MATURE_DAYS) miss.push(at);
        return {
          key: 'unseen',
          why: '무천공 · ' + miss.join(' · ') + ' — 아직 판단 일러요. 천공이 늦게 올라오는 수컷이 있어요. 성장 후 재확인'
        };
      }
      if (S.bulge === 'out') {
        return { key: 'unseen', why: '무천공인데 돌출 있음 · 지표가 엇갈려요. 천공을 한 번 더 확인하세요' };
      }
      if (S.spur === 'thick') {
        return { key: 'unseen', why: '무천공인데 스퍼 굵음 · 천공을 한 번 더 확인하세요' };
      }
      return {
        key: 'female',
        why: '무천공 · ' + wt + ' · ' + at + ' 성숙'
          + (S.bulge === 'flat' ? ' · 돌출 평평' : '') + (S.spur === 'small' ? ' · 스퍼 작음' : '')
          + ' — 암컷 가능성이 높습니다 (드물게 늦게 발현되는 개체가 있어요)'
      };
    }

    function setResult(key, fromUser) {
      S.result = key || '';
      document.querySelectorAll('#seg [data-r]').forEach(function (x) {
        x.classList.toggle('on', x.getAttribute('data-r') === S.result);
      });
      if (fromUser) S.manual = true;
      saveDraft();
      updateSaveState();
    }

    function renderRec() {
      var r = recommend();
      S.rec = r;
      var box = $('rec');
      box.hidden = false;
      box.className = 'rec ' + r.key;
      $('recName').textContent = sexLabel(r.key);
      $('recWhy').textContent = r.why;
      if (!S.manual) setResult(r.key, false);
      $('recApply').hidden = !(S.manual && S.result !== r.key);
      var days = ageDays(S.hatch);
      $('wAge').textContent = days == null ? '' : '· ' + ageText(days);
      return r;
    }

    function resetJudgment() {
      S.result = ''; S.spur = ''; S.bulge = ''; S.note = '';
      S.manual = false;
      $('memo').value = '';
      document.querySelectorAll('#seg [data-r], #spurRow [data-spur], #bulgeRow [data-bulge]')
        .forEach(function (x) { x.classList.remove('on'); });
      try { sessionStorage.removeItem(LS_DRAFT); } catch (e) {}
      updateSaveState();
    }
    $('seg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-r]');
      if (!b) return;
      setResult(b.getAttribute('data-r'), true);
      renderRec();
    });
    $('recApply').addEventListener('click', function () {
      S.manual = false;
      setResult(S.rec ? S.rec.key : '', false);
      renderRec();
    });
    $('memo').addEventListener('input', function () { S.note = this.value; saveDraft(); updateSaveState(); });
    /* 중량·해칭일 — 개체를 고르면 DB 값을 채우지만 언제든 직접 고칠 수 있다.
       시트에는 성별·메모만 쓰므로 이 값들은 판독 메모에만 남긴다. */
    $('wWeight').addEventListener('input', function () {
      S.weight = numVal(this.value); renderRec(); updateSaveState();
    });
    /* 날짜는 숫자만 쳐도 되게 한다: 20260728 · 260728 · 2026.7.28 모두 받는다 */
    function hatchTyped() {
      var raw = this.value;
      if (!/[-.\/]/.test(raw)) {
        var dg = raw.replace(/\D/g, '');
        if (dg.length === 8) raw = dg.slice(0, 4) + '-' + dg.slice(4, 6) + '-' + dg.slice(6, 8);
        else if (dg.length === 6) raw = '20' + dg.slice(0, 2) + '-' + dg.slice(2, 4) + '-' + dg.slice(4, 6);
        if (raw !== this.value && toDateVal(raw)) this.value = raw;
      }
      S.hatch = toDateVal(raw) || raw;
      renderRec(); updateSaveState();
    }
    $('wHatch').addEventListener('input', hatchTyped);
    $('wHatch').addEventListener('blur', function () {
      var iso = toDateVal(this.value);
      if (iso && iso !== this.value) { this.value = iso; S.hatch = iso; renderRec(); }
    });

    function pickOne(rowId, attr, key, val) {
      S[key] = S[key] === val ? '' : val;
      document.querySelectorAll('#' + rowId + ' [' + attr + ']').forEach(function (x) {
        x.classList.toggle('on', x.getAttribute(attr) === S[key]);
      });
      saveDraft();
      renderRec();
      updateSaveState();
      syncStep3();
    }
    $('spurRow').addEventListener('click', function (e) {
      var b = e.target.closest('[data-spur]');
      if (b) pickOne('spurRow', 'data-spur', 'spur', b.getAttribute('data-spur'));
    });
    $('bulgeRow').addEventListener('click', function (e) {
      var b = e.target.closest('[data-bulge]');
      if (b) pickOne('bulgeRow', 'data-bulge', 'bulge', b.getAttribute('data-bulge'));
    });

    function saveDraft() {
      try {
        sessionStorage.setItem(LS_DRAFT, JSON.stringify({ result: S.result, note: S.note, spur: S.spur, bulge: S.bulge }));
      } catch (e) {}
    }
    try {
      var d = JSON.parse(sessionStorage.getItem(LS_DRAFT) || '{}');
      if (d && d.result) S.result = d.result;
      if (d && d.note) { S.note = d.note; $('memo').value = d.note; }
      if (d && d.spur) S.spur = d.spur;
      if (d && d.bulge) S.bulge = d.bulge;
      if (S.result) {
        S.manual = true;
        document.querySelectorAll('#seg [data-r]').forEach(function (x) {
          x.classList.toggle('on', x.getAttribute('data-r') === S.result);
        });
      }
      document.querySelectorAll('#spurRow [data-spur]').forEach(function (x) {
        x.classList.toggle('on', x.getAttribute('data-spur') === S.spur);
      });
      document.querySelectorAll('#bulgeRow [data-bulge]').forEach(function (x) {
        x.classList.toggle('on', x.getAttribute('data-bulge') === S.bulge);
      });
    } catch (e) {}

    /* ---------------- item ---------------- */
    var items = [], itemsAt = 0, searching = false;

    /* ?id=개체코드 · ?code=개체코드 로 들어오면 그 개체를 자동 선택한다. */
    var wantId = '';
    try {
      var qs = new URLSearchParams(location.search);
      wantId = String(qs.get('id') || qs.get('code') || '').replace(/^\s+|\s+$/g, '');
    } catch (e) { wantId = ''; }

    function whoBar() {
      var b = $('whoBtn'), n = $('whoName');
      if (S.item) {
        b.classList.add('on');
        n.textContent = S.item.name + (S.item.sex ? ' · ' + sexLabel(S.item.sex) : '');
      } else {
        b.classList.remove('on');
        n.textContent = '개체 선택';
      }
    }
    $('whoBtn').addEventListener('click', function () { openItems(); });

    function openItems() {
      sheet('itemSheet');
      $('itemQ').value = '';
      renderList('불러오는 중…');
      loadItems('');
      setTimeout(function () { $('itemQ').focus(); }, 260);
    }
    var qT = null;
    $('itemQ').addEventListener('input', function () {
      var q = this.value;
      clearTimeout(qT);
      qT = setTimeout(function () { loadItems(q); }, 260);
    });
    $('itemRefresh').addEventListener('click', function () { loadItems($('itemQ').value, true); });

    function renderList(state, msg) {
      var box = $('itemList');
      if (state) { box.innerHTML = '<div class="listnote' + (state === 'err' ? ' err' : '') + '">' + esc(msg) + '</div>'; return; }
      if (!items.length) { box.innerHTML = '<div class="listnote">검색 결과가 없습니다.</div>'; return; }
      box.innerHTML = items.map(function (it, i) {
        return '<button class="item" data-i="' + i + '">'
          + '<span class="grow"><span class="nm">' + esc(it.name || it.no || '—') + '</span>'
          + '<span class="sub">' + esc([it.morph, it.size, it.status].filter(Boolean).join(' · ')) + '</span></span>'
          + (it.sex ? '<span class="sx ' + esc(it.sex) + '">' + sexLabel(it.sex) + '</span>' : '<span class="sx">미기록</span>')
          + '</button>';
      }).join('');
    }
    $('itemList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-i]');
      if (!b) return;
      pickItem(items[+b.getAttribute('data-i')]);
    });

    function pickItem(it) {
      if (!it) return;
      S.item = it;
      /* 기존 중량·해칭일이 있으면 채워 준다(없으면 비운다). */
      S.weight = numVal(it.weight);
      S.hatch = toDateVal(it.borned || it.hatch || it.hatched);
      $('wWeight').value = S.weight;
      $('wHatch').value = S.hatch;
      whoBar();
      closeSheets();
      if (S.img) renderRec();
      updateSaveState();
      toast((it.name || '') + ' 선택 · 현재 성별 ' + sexLabel(it.sex));
    }

    function loadItems(q, refresh) {
      if (searching) return;
      searching = true;
      renderList('wait', refresh ? '시트에서 새로 받는 중… (5초 정도 걸립니다)' : '불러오는 중…');
      Promise.resolve()
        .then(function () { return data.list(q, !!refresh); })
        .then(function (res) {
          if (!res || res.ok !== true) throw new Error((res && res.error) || '개체 목록을 불러오지 못했습니다.');
          items = res.items || [];
          itemsAt = Date.now();
          $('itemMeta').textContent = res.syncedAt ? '시트 ' + res.syncedAt + ' 기준' : '시트 실시간';
          renderList(null);
          if (wantId) {
            var want = wantId.toLowerCase();
            var hit = items.filter(function (it) {
              return String(it.name || '').toLowerCase() === want || String(it.no || '').toLowerCase() === want;
            })[0];
            if (!hit) hit = items.filter(function (it) {
              var nm = String(it.name || '').toLowerCase(), no = String(it.no || '').toLowerCase();
              return nm.indexOf(want) >= 0 || no.indexOf(want) >= 0;
            })[0];
            if (hit) { wantId = ''; pickItem(hit); }
            else if (q) { wantId = ''; toast('개체를 찾지 못했습니다: ' + q, 'err'); }
          }
          if (res.total && res.total > items.length) {
            $('itemList').insertAdjacentHTML('beforeend',
              '<div class="listnote">전체 ' + res.total + '마리 중 ' + items.length + '마리만 표시합니다. 검색어를 넣어 좁혀 주세요.</div>');
          }
        })
        .catch(function (e) { renderList('err', e.message || '개체 목록을 불러오지 못했습니다.'); })
        .finally(function () { searching = false; });
    }

    /* ---------------- save ---------------- */
    function updateSaveState() {
      var ok = !!(S.item && S.result && S.img);
      $('saveBtn').disabled = !ok;
      var info = $('saveInfo');
      info.classList.toggle('ready', ok);
      var msg;
      if (!S.item && !S.result) msg = '개체와 판독 결과를 고르면 저장할 수 있습니다';
      else if (!S.item) msg = '개체를 선택하세요';
      else if (!S.result) msg = '판독 결과를 선택하세요';
      else msg = '<b>' + esc(S.item.name) + '</b> · ' + sexLabel(S.item.sex || '') + ' → <b>' + sexLabel(S.result) + '</b>';
      info.innerHTML = '<i class="sw"></i><span>' + msg + '</span>';
    }

    $('saveBtn').addEventListener('click', function () {
      if (!S.item || !S.result) return;
      var preview = composeMemo(S.item.memo, S.result, S.markers.length, S.note, S.spur, S.bulge, S.weight, S.hatch);
      var body = $('confirmBody');
      body.innerHTML = ''
        + '<div class="kv"><span>개체</span><b>' + esc(S.item.name) + (S.item.morph ? ' · ' + esc(S.item.morph) : '') + '</b></div>'
        + '<div class="kv"><span>성별</span><b class="delta">' + sexLabel(S.item.sex || '') + ' → ' + sexLabel(S.result) + '</b></div>'
        + '<div class="kv"><span>천공</span><b>' + S.markers.length + '개 표시</b></div>'
        + (S.spur ? '<div class="kv"><span>스퍼</span><b>' + esc(SPUR[S.spur]) + '</b></div>' : '')
        + (S.bulge ? '<div class="kv"><span>돌출</span><b>' + esc(BULGE[S.bulge]) + '</b></div>' : '')
        + (numVal(S.weight) ? '<div class="kv"><span>중량</span><b>' + esc(numVal(S.weight)) + 'g</b></div>' : '')
        + (toDateVal(S.hatch) ? '<div class="kv"><span>해칭일</span><b>' + esc(toDateVal(S.hatch)) + '</b></div>' : '')
        + '<div class="kv" style="border:0;padding-bottom:2px"><span>메모</span><b style="flex:1"></b></div>'
        + '<div class="memo">' + esc(preview) + '</div>';
      $('confirmGo').disabled = false;
      $('confirmGo').textContent = '저장';
      sheet('confirmSheet');
    });

    $('confirmGo').addEventListener('click', function () {
      if (S.saving) return;
      S.saving = true;
      var btn = this;
      btn.disabled = true; btn.textContent = '저장 중…';
      busy(true, '개체 DB에 반영 중…');
      var payload = {
        source: S.item.source, row: S.item.row, name: S.item.name,
        sex: S.result, count: S.markers.length, memo: S.note,
        spur: S.spur, bulge: S.bulge,
        weight: numVal(S.weight), hatch: toDateVal(S.hatch),
        baseMemo: S.item.memo || ''
      };
      Promise.resolve()
        .then(function () { return data.apply(payload); })
        .then(function (res) {
          if (!res || res.ok !== true) throw new Error((res && res.error) || '저장하지 못했습니다.');
          var memo = res.memo || composeMemo(S.item.memo, S.result, S.markers.length, S.note, S.spur, S.bulge, S.weight, S.hatch);
          S.item.sex = S.result;
          S.item.memo = memo;
          whoBar();
          addRecord({ name: S.item.name, sex: S.result, count: S.markers.length, memo: S.note, spur: S.spur, bulge: S.bulge, row: S.item.row, source: S.item.source });
          closeSheets();
          toast(S.item.name + ' · ' + sexLabel(S.result) + ' 반영 완료');
          updateSaveState();
          if (res.warn) toast(res.warn, 'err');
        })
        .catch(function (e) {
          btn.disabled = false; btn.textContent = '저장';
          var msg = e.message || '저장하지 못했습니다.';
          $('confirmBody').insertAdjacentHTML('beforeend', '<div class="listnote err">' + esc(msg) + '</div>');
          toast(msg, 'err');
        })
        .finally(function () { S.saving = false; busy(false); });
    });

    /* ---------------- records ---------------- */
    function addRecord(rec) {
      var k = REC_PREFIX + Date.now();
      rec.at = stamp(new Date());
      try { localStorage.setItem(k, JSON.stringify(rec)); } catch (e) {}
      var keys = recKeys();
      keys.slice(6).forEach(function (kk) { try { localStorage.removeItem(kk); } catch (e) {} });
      renderHist();
    }
    function recKeys() {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(REC_PREFIX) === 0) out.push(k);
        }
      } catch (e) {}
      return out.sort().reverse();
    }
    function renderHist() {
      var keys = recKeys();
      var box = $('histList'), sec = $('hist');
      if (!keys.length) { sec.hidden = true; return; }
      sec.hidden = false;
      $('histCount').textContent = keys.length + '건';
      box.innerHTML = keys.slice(0, 6).map(function (k) {
        var r = {};
        try { r = JSON.parse(localStorage.getItem(k) || '{}'); } catch (e) {}
        return '<div class="hist-item">'
          + '<span class="n">' + esc(r.name || '—') + '</span>'
          + '<span class="r ' + esc(r.sex || '') + '">' + sexLabel(r.sex) + (r.count ? ' ' + r.count + '개' : '') + '</span>'
          + '<span class="m">' + esc((r.at || '').slice(5)) + '</span>'
          + '</div>';
      }).join('');
    }
    renderHist();

    /* ---------------- resize ---------------- */
    var rT = null;
    function onResize() {
      clearTimeout(rT);
      rT = setTimeout(function () {
        if (!S.img) return;
        measure(); draw();
      }, 120);
    }
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (window.ResizeObserver) {
      new ResizeObserver(function () { if (S.img) { measure(); draw(); } }).observe(viewer);
    }

    whoBar();
    updateSaveState();
    syncFilters();
    syncZoom();
    if (wantId) loadItems(wantId);
    if (opts.notice) {
      setTimeout(function () { toast(opts.notice, 'err'); }, 500);
    }

    /* expose a little for testing */
    window.__pore = { state: S, draw: draw, loadFile: loadFile, composeMemo: composeMemo, recommend: recommend, renderRec: renderRec,
                      live: LV, openLive: openLive, flipCam: flipCam };
  }

  window.PORE = { mount: mount, composeMemo: composeMemo };
})();
