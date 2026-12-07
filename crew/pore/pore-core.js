/* 천공확인(PREANAL PORE SEXING) core
   Shared by the Pickle mini-app and the crew portal page.
   PORE.mount({ data:{list,apply}, backHref, mode, notice }) */
(function () {
  'use strict';

  var MAXDIM = 2400;          // longest side kept for display & processing
  var MAXZOOM = 10;
  var REC_PREFIX = 'pore:rec:';
  var LS_DRAFT = 'pore:draft';

  var RES = {
    male:   { label: '수컷 확정', sub: '천공 확인' },
    unseen: { label: '미구분',   sub: '추후 재확인' },
    female: { label: '암컷 추정', sub: '무천공' }
  };

  /* 보조 판독 — 화면과 메모, app.py가 같은 문구를 쓴다 */
  var SPUR = { thick: '스퍼 굵음', small: '스퍼 작음', unknown: '스퍼 미확인' };
  var BULGE = { out: '돌출 있음', flat: '돌출 평평', unknown: '돌출 미확인' };

  var ICON = {
    camera: '<svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
    undo: '<svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.3-9.3L3 7"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeoff: '<svg viewBox="0 0 24 24"><path d="M17.9 17.9A10.6 10.6 0 0 1 12 20C5 20 1 12 1 12a18 18 0 0 1 5.1-5.9"/><path d="M9.9 4.2A10.8 10.8 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.2 3.3"/><path d="M1 1l22 22"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    tune: '<svg viewBox="0 0 24 24"><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1 14h6M9 8h6M17 16h6"/></svg>',
    sliders: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.2 4.2l2.8 2.8M17 17l2.8 2.8M1 12h4M19 12h4M4.2 19.8L7 17M17 7l2.8-2.8"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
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

  /* memo: one format in both hosts and in app.py */
  function composeMemo(base, sex, count, note, spur, bulge) {
    var lbl = sex === 'male' ? '수컷' : sex === 'female' ? '암컷' : '미구분';
    var tag = '천공확인 ' + mmdd(new Date()) + ' · ' + lbl + (count > 0 ? ' (' + count + '개)' : '');
    if (spur && SPUR[spur]) tag += ' · ' + SPUR[spur];
    if (bulge && BULGE[bulge]) tag += ' · ' + BULGE[bulge];
    var n = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (n) tag += ' · ' + n;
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
  + '      <div class="ttl"><b>천공확인</b><span>PREANAL PORE SEXING</span></div>'
  + '    </div>'
  + '    <div class="hd-sp"></div>'
  + '    <button class="who" id="whoBtn"><i class="dot"></i><b id="whoName">개체 선택</b>' + ICON.chev + '</button>'
  + '  </header>'

  + '  <section class="viewer" id="viewer">'
  + '    <canvas id="photo"></canvas>'
  + '    <canvas id="marks"></canvas>'
  + '    <div class="reticle" id="reticle" hidden></div>'
  + '    <div class="zoomBadge" id="zoomBadge" hidden><b id="zoomTxt">1.0</b>×</div>'
  + '    <div class="hintbar" id="hintbar" hidden><span>두 손가락으로 확대</span><span>탭해서 천공 표시</span></div>'
  + '    <div class="empty" id="empty">'
  + '      <div class="ico">' + ICON.camera + '</div>'
  + '      <p><b>배를 위로, 밝은 곳에서.</b><br>항문 바로 앞 두 줄의 천공을 확인합니다.</p>'
  + '      <button class="btn primary" id="pickPhoto">' + ICON.camera + ' 사진 촬영 · 앨범</button>'
  + '    </div>'
  + '  </section>'
  + '  <input type="file" id="file" accept="image/*" capture="environment" hidden>'

  + '  <div class="zoomrow" id="zoomRow" hidden>'
  + '    <button class="zstep" id="zOut" aria-label="축소">−</button>'
  + '    <input type="range" id="zoomRange" min="1" max="10" step="0.1" value="1" aria-label="확대 배율">'
  + '    <button class="zstep" id="zIn" aria-label="확대">+</button>'
  + '    <span class="ztag">1–10×</span>'
  + '  </div>'

  + '  <div class="chips" id="chips" hidden>'
  + '    <button class="chip" data-f="panel">' + ICON.tune + ' 보정<i hidden></i></button>'
  + '    <button class="chip" data-f="grayscale">흑백</button>'
  + '    <button class="chip" data-f="invert">반전</button>'
  + '    <button class="chip" data-f="sharpen">선명</button>'
  + '    <button class="chip" data-f="reset">' + ICON.undo + ' 리셋</button>'
  + '  </div>'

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
  + '    <div class="sect-h"><h3>판독 결과</h3><span>개체 DB의 성별 값을 바꿉니다</span></div>'
  + '    <div class="seg" id="seg">'
  + '      <button data-r="male"><b>수컷 확정</b><small>천공 확인</small></button>'
  + '      <button data-r="unseen"><b>미구분</b><small>추후 재확인</small></button>'
  + '      <button data-r="female"><b>암컷 추정</b><small>무천공</small></button>'
  + '    </div>'
  + '    <textarea id="memo" rows="2" maxlength="120" placeholder="관찰 메모 (예: 8쌍 뚜렷, 가운데 2개 흐림)"></textarea>'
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
  + '    <div style="display:flex;gap:8px;margin-top:16px">'
  + '      <button class="btn ghost" data-close style="flex:0 0 96px">취소</button>'
  + '      <button class="btn primary" id="confirmGo" style="flex:1">저장</button>'
  + '    </div>'
  + '  </div>'
  + '</div>'

  + '<div class="toast" id="toast"></div>'
  + '<div class="busy" id="busy"><div><span class="spin"></span><span id="busyTxt">불러오는 중…</span></div></div>';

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
      f: { bright: 100, contrast: 100, gamma: 1, gray: 0, inv: 0, sharp: 0 },
      result: '', note: '', spur: '', bulge: '',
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
    $('pickPhoto').addEventListener('click', function () { $('file').click(); });
    $('file').addEventListener('change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      if (f) loadFile(f);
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
          setTimeout(function () { $('hintbar').hidden = true; }, 5200);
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
      p.drawImage(S.work, S.tx, S.ty, S.iw * s, S.ih * s);

      var m = marks.getContext('2d');
      m.setTransform(dpr, 0, 0, dpr, 0, 0);
      m.clearRect(0, 0, cw, ch);
      if (S.show) drawMarks(m, s, cw, ch);
    }
    function drawMarks(m, s, cw, ch) {
      var n = S.markers.length;
      for (var i = 0; i < n; i++) {
        var mk = S.markers[i];
        var x = S.tx + mk.x * S.iw * s, y = S.ty + mk.y * S.ih * s;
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
      if (nx < -0.02 || ny < -0.02 || nx > 1.02 || ny > 1.02) return;
      S.markers.push({ x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) });
      if (!S.show) { S.show = true; }
      updateMarks(); draw();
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
      if (!n) html += '<span style="font-size:11px;color:#5F695E">사진을 탭해 천공을 하나씩 표시하세요</span>';
      dots.innerHTML = html;
      var hb = $('hideMarks');
      hb.innerHTML = S.show ? ICON.eye : ICON.eyeoff;
      hb.setAttribute('aria-label', S.show ? '표시 숨기기' : '표시 보기');
      updateSaveState();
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
      });
      var custom = f.gray || f.inv || f.sharp || f.bright !== 100 || f.contrast !== 100 || f.gamma !== 1;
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
        S.f = { bright: 100, contrast: 100, gamma: 1, gray: 0, inv: 0, sharp: 0 };
        S.edge = null;
        syncFilters(); process();
        toast('보정을 초기화했습니다');
        return;
      }
      if (k === 'grayscale') S.f.gray = S.f.gray ? 0 : 1;
      if (k === 'invert') S.f.inv = S.f.inv ? 0 : 1;
      if (k === 'sharpen') { S.f.sharp = S.f.sharp ? 0 : 1; syncFilters(); process(); return; }
      syncFilters();
    });

    /* ---------------- result ---------------- */
    function resetJudgment() {
      S.result = ''; S.spur = ''; S.bulge = ''; S.note = '';
      $('memo').value = '';
      document.querySelectorAll('#seg [data-r], #spurRow [data-spur], #bulgeRow [data-bulge]')
        .forEach(function (x) { x.classList.remove('on'); });
      try { sessionStorage.removeItem(LS_DRAFT); } catch (e) {}
      updateSaveState();
    }
    $('seg').addEventListener('click', function (e) {
      var b = e.target.closest('[data-r]');
      if (!b) return;
      S.result = b.getAttribute('data-r');
      document.querySelectorAll('#seg [data-r]').forEach(function (x) { x.classList.toggle('on', x === b); });
      saveDraft();
      updateSaveState();
    });
    $('memo').addEventListener('input', function () { S.note = this.value; saveDraft(); updateSaveState(); });

    function pickOne(rowId, attr, key, val) {
      S[key] = S[key] === val ? '' : val;
      document.querySelectorAll('#' + rowId + ' [' + attr + ']').forEach(function (x) {
        x.classList.toggle('on', x.getAttribute(attr) === S[key]);
      });
      saveDraft();
      updateSaveState();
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
      whoBar();
      closeSheets();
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
      var preview = composeMemo(S.item.memo, S.result, S.markers.length, S.note, S.spur, S.bulge);
      var body = $('confirmBody');
      body.innerHTML = ''
        + '<div class="kv"><span>개체</span><b>' + esc(S.item.name) + (S.item.morph ? ' · ' + esc(S.item.morph) : '') + '</b></div>'
        + '<div class="kv"><span>성별</span><b class="delta">' + sexLabel(S.item.sex || '') + ' → ' + sexLabel(S.result) + '</b></div>'
        + '<div class="kv"><span>천공</span><b>' + S.markers.length + '개 표시</b></div>'
        + (S.spur ? '<div class="kv"><span>스퍼</span><b>' + esc(SPUR[S.spur]) + '</b></div>' : '')
        + (S.bulge ? '<div class="kv"><span>돌출</span><b>' + esc(BULGE[S.bulge]) + '</b></div>' : '')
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
        baseMemo: S.item.memo || ''
      };
      Promise.resolve()
        .then(function () { return data.apply(payload); })
        .then(function (res) {
          if (!res || res.ok !== true) throw new Error((res && res.error) || '저장하지 못했습니다.');
          var memo = res.memo || composeMemo(S.item.memo, S.result, S.markers.length, S.note, S.spur, S.bulge);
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
    if (opts.notice) {
      setTimeout(function () { toast(opts.notice, 'err'); }, 500);
    }

    /* expose a little for testing */
    window.__pore = { state: S, draw: draw, loadFile: loadFile, composeMemo: composeMemo };
  }

  window.PORE = { mount: mount, composeMemo: composeMemo };
})();
