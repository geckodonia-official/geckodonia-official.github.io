/* =====================================================================
   게코도니아 크루 포털 · QR 라벨 출력 (labels.js)
   - 네모닉 감열식(203dpi 흑백) 라벨: 1인치(76×25) · 3인치(76×76) 기본
   - 규격 프리셋 + 가로×세로 mm 직접 입력
   - 개체 여러 마리 체크 선택 · 마리별 매수 · 1장=1마리 연속 인쇄
   - QR은 qr.js(qrcode-generator, MIT)로 순수 JS 생성 → 외부 네트워크 없음
   ===================================================================== */
(function () {
  "use strict";

  var SITE = "https://geckodonia-official.github.io";
  var G_URL = SITE + "/g/?id=";

  var PRESETS = [
    { id: "n3",   name: "네모닉 3인치", w: 76,  h: 76,  style: "panel", note: "큰 통 · 기본" },
    { id: "n1",   name: "네모닉 1인치", w: 76,  h: 25,  style: "wide",  note: "작은 통" },
    { id: "n2",   name: "네모닉 2인치", w: 76,  h: 50,  style: "panel", note: "" },
    { id: "n4",   name: "네모닉 4인치", w: 76,  h: 101, style: "panel", note: "" },
    { id: "tag",  name: "네임택",       w: 50,  h: 12,  style: "tag",   note: "50×12" },
    { id: "tag5", name: "네임택 5분할", w: 76,  h: 50,  style: "tag5",  note: "한 번에 5마리" },
    { id: "a4",   name: "A4 다단",      w: 210, h: 297, style: "a4",    note: "24칸" },
    { id: "custom", name: "직접 입력",  w: 76,  h: 50,  style: "auto",  note: "mm" }
  ];

  var L = {
    preset: "n3",
    cw: 76, ch: 50,
    page: 0,
    items: [],
    picked: {},
    copies: {},
    q: "",
    filter: "all",
    loaded: false,
    loading: false,
    show: 40
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function sexMark(v) {
    var t = String(v || "").toLowerCase().trim();
    if (t === "male" || t === "m" || t === "수컷" || t === "수") return "♂";
    if (t === "female" || t === "f" || t === "암컷" || t === "암") return "♀";
    return "·";
  }
  function presetOf(id) {
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) return PRESETS[i];
    return PRESETS[0];
  }
  function currentPreset() {
    var p = presetOf(L.preset);
    if (p.id === "custom") { p = Object.assign({}, p, { w: L.cw, h: L.ch, style: "auto" }); }
    return p;
  }
  function layoutOf(p) {
    if (p.style === "auto") {
      var r = p.h / p.w;
      if (r <= 0.32) return "tag";
      if (r <= 0.62) return "wide";
      return "panel";
    }
    return p.style;
  }

  /* ---------------- 네임택 5분할 (12×50mm 스트립 × 5) ----------------
     카트리지: 76mm 롤에 12×50mm 세로 스트립 5개 + 사이 3mm
     2(좌여백) + 12×5 + 3×4 + 2(우여백) = 76mm
     네모닉 인쇄 폭은 72mm(576dot) = 스트립+간격 합과 정확히 같다.
     → 감열 출력은 좌우 2mm 여백을 잘라낸 72mm 로 래스터라이즈하면
       스트립 위치가 컷팅선과 1:1로 맞는다. (crop 옵션)      */
  var T5 = { n: 5, sw: 12, gap: 3 };

  function tag5Layout(p) {
    var span = T5.sw * T5.n + T5.gap * (T5.n - 1);
    var side = Math.max(0, (p.w - span) / 2);
    return { n: T5.n, sw: T5.sw, gap: T5.gap, side: side, span: span };
  }

  /* ---------------- QR ---------------- */
  function qrMake(text, ecc) {
    var qr = qrcode(0, ecc || "M");
    qr.addData(text);
    qr.make();
    return qr;
  }

  function qrPath(text, x, y, size) {
    return qrPathOf(qrMake(text), x, y, size);
  }

  function qrPathOf(qr, x, y, size) {
    var n = qr.getModuleCount();
    var cell = size / n;
    var d = "";
    var c3 = cell.toFixed(4);
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        d += "M" + (x + c * cell).toFixed(4) + " " + (y + r * cell).toFixed(4) +
          "h" + c3 + "v" + c3 + "h-" + c3 + "z";
      }
    }
    return '<path d="' + d + '" fill="#000"/>';
  }

  function fit(text, boxMm, size, minSize) {
    /* 글자 수에 맞춰 폰트 크기 축소 (한글은 폭이 넓어 0.62em, 영문/숫자 0.6em 기준) */
    var len = String(text || "").length || 1;
    var est = (boxMm / (len * 0.62));
    return Math.max(minSize || 1.6, Math.min(size, est));
  }

  /* ---------------- 라벨 SVG ---------------- */
  var FF = 'Noto Sans KR, Archivo, sans-serif';
  var FD = 'Archivo, Noto Sans KR, sans-serif';

  function labelSVG(g, preset) {
    var W = preset.w, H = preset.h;
    var layout = layoutOf(preset);
    var code = g.name || "-";
    var url = G_URL + encodeURIComponent(code);
    var sex = sexMark(g.sex);
    var born = g.borned || "";
    var sire = g.sire || "—";
    var dam = g.dam || "—";
    var morph = [g.morph, g.color].filter(Boolean).join(" · ") || "";
    var s = [];

    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + 'mm" height="' + H + 'mm" ' +
      'shape-rendering="crispEdges" text-rendering="geometricPrecision" class="lb-svg">');
    s.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="#fff"/>');
    s.push('<rect x="0.7" y="0.7" width="' + (W - 1.4) + '" height="' + (H - 1.4) +
      '" fill="none" stroke="#000" stroke-width="0.5"/>');

    if (layout === "tag") {
      /* ---- 네임택(50×12): 한 줄 + 작은 QR ---- */
      var qs = Math.min(H - 2, 9);
      s.push('<text x="2.2" y="' + (H / 2 + 2) + '" font-family="' + FD + '" font-weight="900" font-size="' +
        fit(code, W * 0.5, 5, 2.2).toFixed(2) + '" fill="#000">' + esc(code) + "</text>");
      s.push('<text x="' + (W - qs - 4.6) + '" y="' + (H / 2 + 1.8) + '" font-family="' + FF + '" font-weight="800" font-size="3.2" fill="#000">' + esc(sex) + "</text>");
      s.push(qrPath(url, W - qs - 1.6, (H - qs) / 2, qs));
      s.push("</svg>");
      return s.join("");
    }

    if (layout === "wide") {
      /* ---- 1인치(76×25): 왼쪽 3줄 + 오른쪽 QR 21mm ---- */
      var qh = Math.min(H - 3.2, 21);
      var qx = W - qh - 2.4, qy = (H - qh) / 2;
      var textW = qx - 3.4;
      var fs1 = fit(code, textW * 0.52, 6.6, 2.8);
      s.push('<text x="3" y="8.8" font-family="' + FD + '">' +
        '<tspan font-weight="900" font-size="' + fs1.toFixed(2) + '" fill="#000">' + esc(code) + "</tspan>" +
        '<tspan font-weight="800" font-size="3.2" dx="1.6" fill="#000">' + esc(sex) + "</tspan>" +
        (born ? '<tspan font-weight="700" font-size="2.7" dx="1.4" fill="#000">' + esc(born) + "</tspan>" : "") +
        "</text>");
      s.push('<line x1="3" y1="10.9" x2="' + (qx - 1.4).toFixed(2) + '" y2="10.9" stroke="#000" stroke-width="0.3"/>');
      var pair = '<text x="3" y="16.2" font-family="' + FF + '">' +
        '<tspan font-weight="900" font-size="2.5" letter-spacing="0.3" fill="#000">PAPA</tspan>' +
        '<tspan font-weight="800" font-size="3.5" dx="1.2" fill="#000">' + esc(sire) + "</tspan>" +
        '<tspan font-weight="700" font-size="3" dx="1.5" fill="#000">×</tspan>' +
        '<tspan font-weight="900" font-size="2.5" dx="1.5" letter-spacing="0.3" fill="#000">MAMA</tspan>' +
        '<tspan font-weight="800" font-size="3.5" dx="1.2" fill="#000">' + esc(dam) + "</tspan></text>";
      s.push(pair);
      s.push('<text x="3" y="22" font-family="' + FF + '" font-weight="800" font-size="' +
        fit(morph, textW, 3.8, 2.2).toFixed(2) + '" fill="#000">' + esc(morph) + "</text>");
      s.push(qrPath(url, qx, qy, qh));
      s.push("</svg>");
      return s.join("");
    }

    /* ---- 정사각·패널형(3인치 76×76 · 2인치 · 4인치 · 직접 입력) ---- */
    var isBig = H >= 60;
    var qs2 = Math.min(W * 0.42, H * 0.42);
    var qx2 = W - qs2 - 3.2;
    var qy2 = H - qs2 - 3.2;
    var leftW = W - 6.8;

    var fsCode = fit(code, leftW * 0.9, isBig ? 13 : 9, 3.4);
    var yCode = fsCode + 3.6;
    s.push('<text x="3.4" y="' + yCode.toFixed(2) + '" font-family="' + FD + '" font-weight="900" font-size="' + fsCode.toFixed(2) + '" fill="#000">' + esc(code) + "</text>");

    var metaY = yCode + (isBig ? 5.4 : 4.6);
    s.push('<text x="3.4" y="' + metaY.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 4.6 : 4) + '" fill="#000">' + esc(sex) + "</tspan>" +
      (born ? '<tspan font-weight="800" font-size="' + (isBig ? 3.5 : 3) + '" dx="2" fill="#000">HATCH ' + esc(born) + "</tspan>" : "") +
      "</text>");
    var lineY = metaY + 2.4;
    s.push('<line x1="3.4" y1="' + lineY.toFixed(2) + '" x2="' + (W - 3.4) + '" y2="' + lineY.toFixed(2) + '" stroke="#000" stroke-width="0.4"/>');

    var rowH = isBig ? 7.4 : 6;
    var y1 = lineY + (isBig ? 6.4 : 5.4);
    s.push('<text x="3.4" y="' + y1.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 3.2 : 2.8) + '" letter-spacing="0.3" fill="#000">PAPA </tspan>' +
      '<tspan font-weight="800" font-size="' + (isBig ? 5.4 : 4.4) + '" fill="#000">' + esc(sire) + "</tspan></text>");
    var y2 = y1 + rowH;
    s.push('<text x="3.4" y="' + y2.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 3.2 : 2.8) + '" letter-spacing="0.3" fill="#000">MAMA </tspan>' +
      '<tspan font-weight="800" font-size="' + (isBig ? 5.4 : 4.4) + '" fill="#000">' + esc(dam) + "</tspan></text>");
    var y3 = y2 + rowH;
    s.push('<text x="3.4" y="' + y3.toFixed(2) + '" font-family="' + FF + '" font-weight="800" font-size="' +
      fit(morph, Math.min(leftW, qx2 - 3.4), isBig ? 4.8 : 4, 2.4).toFixed(2) + '" fill="#000">' + esc(morph) + "</text>");

    s.push(qrPath(url, qx2, qy2, qs2));

    s.push('<text x="3.4" y="' + (H - 6).toFixed(2) + '" font-family="' + FD + '" font-weight="900" font-size="' + (isBig ? 3.2 : 2.8) + '" letter-spacing="0.3" fill="#000">GECKODONIA</text>');
    s.push('<text x="3.4" y="' + (H - 2.8).toFixed(2) + '" font-family="' + FF + '" font-weight="700" font-size="' + (isBig ? 2.4 : 2.1) + '" fill="#000">IN 펫코도니아 파충류센터</text>');

    s.push("</svg>");
    return s.join("");
  }

  /* ---------------- 네임택 5분할 칸(12×50mm) ----------------
     스트립은 세로로 누워 있으므로 내용을 90° 돌려 그린다.
     그룹 좌표: u = 스트립 길이(0~50mm, 페이지 위→아래)
               v = 스트립 두께(0~12mm, 페이지 오른쪽→왼쪽)  */
  /* 글자 폭 추정치가 칸을 넘으면 textLength 로 강제로 맞춘다(잘림 방지) */
  function capAttr(txt, fs, maxW) {
    var n = String(txt || "").length;
    var est = n * fs * 0.62;
    if (est <= maxW) return "";
    return ' textLength="' + maxW.toFixed(2) + '" lengthAdjust="spacingAndGlyphs"';
  }

  function tag5Cell(g, cx) {
    var CW = T5.sw, u0 = 1.35, textW = 30.5, metaW = 36.6;
    var code = g.name || "-";
    var sex = sexMark(g.sex);
    var born = String(g.borned || "").trim();
    var sire = String(g.sire || "").trim();
    var dam = String(g.dam || "").trim();
    var morph = [g.morph, g.color].filter(Boolean).join(" · ");
    var parents = (sire && dam) ? (sire + "×" + dam) : (sire || dam || "");
    var meta = [];
    if (born) meta.push("H " + born);
    meta.push(parents || morph);
    meta = meta.filter(Boolean);
    var metaTx = meta.join("  ·  ");
    /* 한 줄에 다 들어가면 코드를 크게, 아니면 두 줄로 나눠 자동 축소 */
    var twoRows = metaTx.length > 27;

    var s = [];
    s.push('<g transform="translate(' + (cx + CW) + ' 0) rotate(90)">');

    /* 개체코드(크고 굵게) + 성별 */
    var fsCode = fit(code, textW, twoRows ? 5.3 : 6.4, 3.6);
    var codeY = twoRows ? 5.4 : 6.5;
    var codeW = Math.min(textW, String(code).length * fsCode * 0.62);
    s.push('<text x="' + u0 + '" y="' + codeY + '" font-family="' + FD + '" fill="#000">' +
      '<tspan font-weight="900" font-size="' + fsCode.toFixed(2) + '"' + capAttr(code, fsCode, textW) + '>' + esc(code) + "</tspan>" +
      '</text>');
    s.push('<text x="' + (u0 + codeW + 1.5).toFixed(2) + '" y="' + codeY + '" font-family="' + FD + '" font-weight="800" font-size="' +
      (twoRows ? 4.2 : 4.8) + '" fill="#000">' + esc(sex) + "</text>");

    /* 해칭일 · 부모(없으면 모프) */
    if (twoRows) {
      s.push('<text x="' + u0 + '" y="8.6" font-family="' + FF + '" font-weight="800" font-size="' +
        fit(meta[0], metaW, 2.3, 1.8).toFixed(2) + '"' + capAttr(meta[0], 2.3, metaW) + ' fill="#000">' + esc(meta[0]) + "</text>");
      s.push('<text x="' + u0 + '" y="11.0" font-family="' + FF + '" font-weight="800" font-size="' +
        fit(meta[1] || "", metaW, 2.1, 1.7).toFixed(2) + '"' + capAttr(meta[1] || "", 2.1, metaW) + ' fill="#000">' + esc(meta[1] || "") + "</text>");
    } else if (metaTx) {
      var fsMeta = fit(metaTx, metaW, 2.8, 1.9);
      s.push('<text x="' + u0 + '" y="10.7" font-family="' + FF + '" font-weight="800" font-size="' +
        fsMeta.toFixed(2) + '"' + capAttr(metaTx, fsMeta, metaW) + ' fill="#000">' + esc(metaTx) + "</text>");
    }

    /* 통합 QR — 203dpi(8dot/mm)에 모듈이 정확히 떨어지는 크기로 맞춰
       감열 출력에서 모듈 폭이 2dot/3dot 로 흔들리지 않게 한다 */
    var qq = qrMake(G_URL + encodeURIComponent(code));
    var mods = qq.getModuleCount();
    var k = Math.max(1, Math.floor(10.4 * 8 / mods));
    var qs = mods * k / 8;
    s.push(qrPathOf(qq, 47.9 - qs, (12 - qs) / 2, qs));

    s.push("</g>");
    return s.join("");
  }

  /* 한 장(76×50mm)에 최대 5칸. list 가 5보다 짧으면 남는 칸은 비운다. */
  function tag5SVG(list, preset, opts) {
    opts = opts || {};
    var W = preset.w, H = preset.h;
    var g5 = tag5Layout(preset);
    var vx = opts.crop ? g5.side : 0;
    var vw = opts.crop ? (W - g5.side * 2) : W;
    var s = [];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vx + ' 0 ' + vw + ' ' + H + '" ' +
      'width="' + vw + 'mm" height="' + H + 'mm" ' +
      'shape-rendering="crispEdges" text-rendering="geometricPrecision" class="lb-svg">');
    s.push('<rect x="' + vx + '" y="0" width="' + vw + '" height="' + H + '" fill="#fff"/>');
    if (opts.guides) {
      s.push('<rect x="' + vx + '" y="0.15" width="' + vw + '" height="' + (H - 0.3) + '" fill="none" stroke="#0B0B0B" stroke-width="0.4"/>');
    }
    for (var i = 0; i < g5.n; i++) {
      var cx = g5.side + i * (g5.sw + g5.gap);
      if (list[i]) s.push(tag5Cell(list[i], cx));
      if (opts.guides) {
        s.push('<rect x="' + cx + '" y="0.25" width="' + g5.sw + '" height="' + (H - 0.5) + '" fill="none" ' +
          'stroke="#9BB08F" stroke-width="0.35" stroke-dasharray="1.8 1.3"/>');
      }
    }
    s.push("</svg>");
    return s.join("");
  }

  /* 장 단위로 그리는 프리셋은 sheetSVG, 낱장은 labelSVG */
  function sheetSVG(list, preset, opts) {
    if (layoutOf(preset) === "tag5") return tag5SVG(list || [], preset, opts);
    return labelSVG((list && list[0]) || {}, preset);
  }

  function isSheet(p) { return layoutOf(p) === "tag5"; }

  /* ---------------- 화면 ---------------- */
  function renderSizes() {
    $("lbSizes").innerHTML = PRESETS.map(function (p) {
      return '<button type="button" class="lbl-chip' + (L.preset === p.id ? " on" : "") + '" data-size="' + p.id + '">' +
        "<b>" + esc(p.name) + "</b>" +
        "<span>" + (p.id === "custom" ? "가로×세로 mm" : p.w + " × " + p.h + " mm") + (p.note ? " · " + esc(p.note) : "") + "</span>" +
        "</button>";
    }).join("");
    $("lbCustom").hidden = L.preset !== "custom";
    if (L.preset === "custom") { $("lbW").value = L.cw; $("lbH").value = L.ch; }
    var note = $("lbNote");
    if (note) {
      note.textContent = L.preset === "tag5"
        ? "네임택 5분할 카트리지 전용입니다. 12×50mm 스트립 5칸이 한 장에 나오고, 고른 개체를 5마리씩 묶어 1장씩 출력합니다. 5로 나누어떨어지지 않는 마지막 장의 남는 칸은 비워 둡니다."
        : "1장당 1마리씩 인쇄됩니다. 매수 칸에서 장수를 늘릴 수 있어요. 감열식(흑백) 기준으로 굵은 선·고대비로 그립니다.";
    }
  }

  function filtered() {
    var q = L.q.toLowerCase();
    return L.items.filter(function (it) {
      if (L.filter === "available" && it.status !== "available") return false;
      if (L.filter === "picked" && !L.picked[it.name]) return false;
      if (!q) return true;
      return [it.name, it.no, it.morph, it.color, it.sire, it.dam].join(" ").toLowerCase().indexOf(q) >= 0;
    });
  }

  function renderList() {
    var rows = filtered();
    var pickedCount = Object.keys(L.picked).length;
    $("lbCount").textContent = pickedCount + "마리 선택";
    if (!rows.length) {
      $("lbList").innerHTML = '<div class="empty"><b>조건에 맞는 개체가 없습니다</b>검색어나 필터를 바꿔 보세요.</div>';
      return;
    }
    var shown = rows.slice(0, L.show);
    $("lbList").innerHTML = shown.map(function (it) {
      var on = !!L.picked[it.name];
      var cp = L.copies[it.name] || 1;
      return '<div class="lbl-row' + (on ? " on" : "") + '" data-name="' + esc(it.name) + '">' +
        '<button class="lbl-ck" type="button" data-pick="' + esc(it.name) + '" aria-pressed="' + on + '">' + (on ? "✓" : "") + "</button>" +
        '<div class="lbl-tx"><b>' + esc(it.name || "-") + "</b>" +
        '<span>' + esc([it.morph, it.color, it.sex === "male" ? "♂" : it.sex === "female" ? "♀" : "", it.borned].filter(Boolean).join(" · ") || "—") + "</span></div>" +
        '<label class="lbl-cp">매수 <input type="number" min="1" max="20" value="' + cp + '" data-copy="' + esc(it.name) + '"></label>' +
        "</div>";
    }).join("") + (rows.length > L.show
      ? '<button class="btn btn-ghost btn-sm" id="lbMore" type="button" style="margin-top:8px">더 보기 (' + (rows.length - L.show) + ')</button>'
      : "");
  }

  function renderPreview() {
    var picked = pickedList();
    var p = currentPreset();
    if (!picked.length) {
      $("lbPreview").innerHTML = '<div class="empty"><b>미리보기</b>개체를 선택하면 라벨 모양이 여기에 나옵니다.</div>';
      return;
    }
    /* 미리보기는 화면 폭에 맞춰 축소 */
    var maxW = Math.min(400, ($("lbPreview").clientWidth || 340) - 8);
    var scale = Math.min(3.6, maxW / p.w);

    if (isSheet(p)) {
      var cells = cellList();
      var pages = Math.max(1, Math.ceil(cells.length / T5.n));
      if (L.page >= pages) L.page = pages - 1;
      if (L.page < 0) L.page = 0;
      var chunk = cells.slice(L.page * T5.n, L.page * T5.n + T5.n);
      var names = chunk.map(function (it) { return it.name; }).join(" · ");
      var pager = pages > 1
        ? '<div class="lbl-pager"><button type="button" data-page="-1"' + (L.page === 0 ? " disabled" : "") + '>‹</button>' +
          "<span>" + (L.page + 1) + " / " + pages + "장</span>" +
          '<button type="button" data-page="1"' + (L.page >= pages - 1 ? " disabled" : "") + '>›</button></div>'
        : "";
      $("lbPreview").innerHTML = '<div class="lbl-prev-wrap" style="width:' + (p.w * scale) + 'px">' +
        tag5SVG(chunk, p, { guides: true }) + "</div>" +
        '<p class="lbl-prev-cap">네임택 5분할 · ' + p.w + "×" + p.h + 'mm · 5칸 중 ' + chunk.length + '칸 (총 ' + pages + '장)</p>' +
        (names ? '<p class="lbl-prev-cap" style="margin-top:-2px">' + esc(names) + "</p>" : "") + pager;
      var svg0 = $("lbPreview").querySelector("svg");
      if (svg0) { svg0.style.width = (p.w * scale) + "px"; svg0.style.height = (p.h * scale) + "px"; }
      return;
    }

    var first = picked[0];
    $("lbPreview").innerHTML = '<div class="lbl-prev-wrap" style="width:' + (p.w * scale) + 'px">' +
      labelSVG(first, p) + "</div>" +
      '<p class="lbl-prev-cap">' + esc(first.name) + " · " + p.w + "×" + p.h + "mm" +
      (picked.length > 1 ? " · 총 " + totalSheets() + "장" : "") + "</p>";
    var svg = $("lbPreview").querySelector("svg");
    if (svg) { svg.style.width = (p.w * scale) + "px"; svg.style.height = (p.h * scale) + "px"; }
  }

  function pickedList() { return L.items.filter(function (it) { return L.picked[it.name]; }); }
  function copiesOf(it) { return Math.max(1, Math.min(20, Number(L.copies[it.name] || 1))); }
  function totalSheets() {
    return pickedList().reduce(function (n, it) { return n + copiesOf(it); }, 0);
  }
  /* 매수까지 펼친 출력 목록 (5분할은 이것을 5개씩 묶는다) */
  function cellList() {
    var out = [];
    pickedList().forEach(function (it) {
      for (var k = 0, n = copiesOf(it); k < n; k++) out.push(it);
    });
    return out;
  }
  function sheetCount() {
    if (isSheet(currentPreset())) return Math.ceil(cellList().length / T5.n);
    return totalSheets();
  }

  function refreshAll() { renderList(); renderPreview(); renderPickedCount(); }
  function renderPickedCount() {
    var n = Object.keys(L.picked).length;
    if (!n) {
      $("lbPrint").textContent = "🖨️ 프린터 설정 열기";
    } else if (isSheet(currentPreset())) {
      $("lbPrint").textContent = "🖨️ 프린터 설정 열기 (" + n + "마리 → " + sheetCount() + "장·5분할)";
    } else {
      $("lbPrint").textContent = "🖨️ 프린터 설정 열기 (" + totalSheets() + "장)";
    }
    $("lbCount").textContent = n + "마리 선택";
  }

  /* ---------------- 인쇄 ---------------- */
  function buildPrint() {
    var p = currentPreset();
    var picked = pickedList();
    var area = $("printArea");
    var html = [];
    if (!picked.length) return 0;

    if (p.style === "a4") {
      var per = 24, cellW = 63, cellH = 33;
      for (var i = 0; i < picked.length; i += per) {
        var chunk = picked.slice(i, i + per);
        var cells = [];
        chunk.forEach(function (it) {
          var reps = copiesOf(it);
          for (var k = 0; k < reps && cells.length < per; k++) {
            cells.push('<div class="lb-cell">' + labelSVG(it, { w: cellW, h: cellH, style: "wide" }) + "</div>");
          }
        });
        html.push('<div class="lb-page lb-a4">' + cells.join("") + "</div>");
      }
      $("printStyle").textContent = "@page{size:A4;margin:8mm}";
    } else if (isSheet(p)) {
      var cells = cellList();
      for (var j = 0; j < cells.length; j += T5.n) {
        html.push('<div class="lb-page">' + tag5SVG(cells.slice(j, j + T5.n), p) + "</div>");
      }
      $("printStyle").textContent = "@page{size:" + p.w + "mm " + p.h + "mm;margin:0}";
    } else {
      picked.forEach(function (it) {
        var reps = copiesOf(it);
        for (var k = 0; k < reps; k++) {
          html.push('<div class="lb-page">' + labelSVG(it, p) + "</div>");
        }
      });
      $("printStyle").textContent = "@page{size:" + p.w + "mm " + p.h + "mm;margin:0}";
    }
    area.innerHTML = html.join("");
    return picked.length;
  }

  function doPrint() {
    if (!Object.keys(L.picked).length) { toast("라벨로 뽑을 개체를 먼저 선택해 주세요", "err"); return; }
    buildPrint();
    toast("프린터 설정을 엽니다 · 규격 " + currentPreset().w + "×" + currentPreset().h + "mm", "ok");
    setTimeout(function () { window.print(); }, 220);
  }

  /* ---------------- PNG 저장 (203dpi) ---------------- */
  function svgToPng(svgMarkup, mmW, mmH) {
    return new Promise(function (resolve, reject) {
      var pxW = Math.round(mmW / 25.4 * 203);
      var pxH = Math.round(mmH / 25.4 * 203);
      var doc = svgMarkup.replace('<svg ', '<svg width="' + pxW + '" height="' + pxH + '" ');
      var img = new Image();
      img.onload = function () {
        var c = document.createElement("canvas");
        c.width = pxW; c.height = pxH;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, pxW, pxH);
        ctx.drawImage(img, 0, 0, pxW, pxH);
        try { resolve(c.toDataURL("image/png")); } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error("PNG 변환 실패")); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgMarkup);
    });
  }

  async function savePng() {
    var picked = pickedList();
    if (!picked.length) { toast("개체를 먼저 선택해 주세요", "err"); return; }
    var p = currentPreset();
    var btn = $("lbPng");
    btn.disabled = true; btn.textContent = "PNG 만드는 중…";
    try {
      if (isSheet(p)) {
        var cells = cellList();
        var sheets = 0;
        for (var j = 0; j < cells.length; j += T5.n) {
          var url5 = await svgToPng(tag5SVG(cells.slice(j, j + T5.n), p), p.w, p.h);
          var a5 = document.createElement("a");
          a5.href = url5;
          a5.download = "geckodonia-label5-" + (sheets + 1) + "-" + p.w + "x" + p.h + "mm.png";
          document.body.appendChild(a5);
          a5.click();
          a5.remove();
          sheets++;
          await new Promise(function (r) { setTimeout(r, 260); });
        }
        toast(sheets + "장 PNG 저장 완료 (5분할)", "ok");
        return;
      }
      for (var i = 0; i < picked.length; i++) {
        var it = picked[i];
        var url = await svgToPng(labelSVG(it, p), p.w, p.h);
        var a = document.createElement("a");
        a.href = url;
        a.download = "geckodonia-label-" + String(it.name || "gecko").replace(/[^\w.-]+/g, "_") + "-" + p.w + "x" + p.h + "mm.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise(function (r) { setTimeout(r, 260); });
      }
      toast(picked.length + "장 PNG 저장 완료", "ok");
    } catch (e) {
      toast("PNG 저장 실패: " + e.message, "err");
    } finally {
      btn.disabled = false; btn.textContent = "PNG 저장";
    }
  }

  /* ---------------- 데이터 ---------------- */
  async function loadAllGeckos() {
    if (L.loading) return;
    L.loading = true;
    $("lbList").innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
    try {
      var out = [], offset = 0, total = Infinity, guard = 0;
      while (out.length < total && guard < 5) {
        var res = await api("list", { source: "all", offset: offset, limit: 200 }, { silent: true });
        total = res.total;
        out = out.concat(res.items || []);
        offset = out.length;
        guard++;
        if (!res.items || !res.items.length) break;
      }
      L.items = out;
      L.loaded = true;
      renderList(); renderPreview(); renderPickedCount();
    } catch (ex) {
      $("lbList").innerHTML = '<div class="empty"><b>불러오지 못했습니다</b>' + esc(ex.message) + "</div>";
    } finally {
      L.loading = false;
    }
  }

  /* ---------------- 외부 연결 ---------------- */
  function initLabels() {
    renderSizes();
    if (!L.loaded) loadAllGeckos();
    else { renderList(); renderPreview(); renderPickedCount(); }
  }

  function openLabelsFor(names) {
    (names || []).forEach(function (n) { if (n) L.picked[n] = true; });
    try { goTab("labels"); } catch (e) {}
    L.filter = "all"; L.q = "";
    var q = $("lbQ"); if (q) q.value = "";
    if (L.loaded) { renderList(); renderPreview(); renderPickedCount(); }
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener("click", function (e) {
    var chip = e.target.closest("[data-size]");
    if (chip) { L.preset = chip.getAttribute("data-size"); L.page = 0; renderSizes(); renderPreview(); renderPickedCount(); return; }

    var pg = e.target.closest("[data-page]");
    if (pg) {
      e.preventDefault();
      L.page += Number(pg.getAttribute("data-page")) || 0;
      renderPreview();
      return;
    }

    var pick = e.target.closest("[data-pick]");
    if (pick) {
      var nm = pick.getAttribute("data-pick");
      if (L.picked[nm]) delete L.picked[nm]; else L.picked[nm] = true;
      L.page = 0;
      var row = pick.closest(".lbl-row");
      if (row) row.classList.toggle("on", !!L.picked[nm]);
      pick.textContent = L.picked[nm] ? "✓" : "";
      pick.setAttribute("aria-pressed", String(!!L.picked[nm]));
      renderPickedCount(); renderPreview();
      return;
    }

    if (e.target.closest("#lbMore")) { L.show += 60; renderList(); return; }

    var f = e.target.closest("[data-f]");
    if (f && f.parentNode && f.parentNode.id === "lbFilter") {
      L.filter = f.getAttribute("data-f"); L.show = 40;
      Array.prototype.forEach.call(f.parentNode.children, function (b) { b.classList.toggle("on", b === f); });
      renderList();
      return;
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "lbQ") { L.q = e.target.value.trim(); L.show = 40; renderList(); return; }
    if (e.target.id === "lbW") { L.cw = Math.max(20, Math.min(210, Number(e.target.value) || 76)); return; }
    if (e.target.id === "lbH") { L.ch = Math.max(10, Math.min(297, Number(e.target.value) || 50)); return; }
    var cp = e.target.getAttribute && e.target.getAttribute("data-copy");
    if (cp) { L.copies[cp] = Math.max(1, Math.min(20, Number(e.target.value) || 1)); renderPickedCount(); renderPreview(); }
  });

  function bind(id, fn) { var el = $(id); if (el) el.addEventListener("click", fn); }

  document.addEventListener("DOMContentLoaded", function () {
    bind("lbAll", function () { filtered().forEach(function (it) { L.picked[it.name] = true; }); refreshAll(); });
    bind("lbNone", function () { L.picked = {}; refreshAll(); });
    bind("lbApply", function () { renderPreview(); toast("규격 " + L.cw + "×" + L.ch + "mm 적용", "ok"); });
    bind("lbPrint", doPrint);
    bind("lbPng", savePng);

    var edLabel = $("edLabel");
    if (edLabel) edLabel.addEventListener("click", function () {
      var it = state.editing;
      if (!it) return;
      closeSheet();
      openLabelsFor([it.name]);
    });
  });

  /* ---------------- 딥링크(?gecko=, ?tab=labels&gecko=) ---------------- */
  function applyDeepLink() {
    var qs = new URLSearchParams(location.search);
    var gecko = (qs.get("gecko") || "").trim();
    var tab = (qs.get("tab") || "").trim();
    if (tab === "labels") {
      openLabelsFor(gecko ? [gecko] : []);
      return;
    }
    if (!gecko) return;
    (async function () {
      try {
        var res = await api("list", { source: "all", q: gecko, offset: 0, limit: 50 }, { silent: true });
        var want = gecko.replace(/\s+/g, "").toUpperCase();
        var hit = null;
        (res.items || []).forEach(function (it) {
          var nm = String(it.name || "").replace(/\s+/g, "").toUpperCase();
          if (!hit && (nm === want || String(it.no) === gecko)) hit = it;
        });
        if (hit) openSheet(hit);
        else toast("개체를 찾지 못했습니다: " + gecko, "err");
      } catch (ex) { toast(ex.message, "err"); }
    })();
  }
  window.gdApplyDeepLink = applyDeepLink;

  /* showApp이 끝나면(로그인 직후 포함) 딥링크를 적용 */
  var _showApp = showApp;
  showApp = function () {
    _showApp.apply(null, arguments);
    setTimeout(applyDeepLink, 120);
  };

  /* ---------------- 개체관리리스트 카드 체크박스 ---------------- */
  function decorateList() {
    var cards = $("cards");
    if (!cards) return;
    Array.prototype.forEach.call(cards.querySelectorAll(".card"), function (card) {
      if (card.querySelector(".card-ck")) return;
      var it = state.items[Number(card.dataset.i)];
      if (!it) return;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "card-ck" + (L.picked[it.name] ? " on" : "");
      btn.setAttribute("data-list-pick", it.name);
      btn.textContent = L.picked[it.name] ? "✓" : "";
      btn.setAttribute("aria-label", "라벨 선택: " + it.name);
      card.appendChild(btn);
    });
    renderListBar();
  }

  function renderListBar() {
    var bar = $("listLabelBar");
    if (!bar) return;
    var n = Object.keys(L.picked).length;
    bar.hidden = !n;
    var sp = bar.querySelector("span");
    if (sp) sp.textContent = n + "마리 선택";
  }

  document.addEventListener("click", function (e) {
    var ck = e.target.closest && e.target.closest("[data-list-pick]");
    if (ck) {
      e.preventDefault();
      e.stopPropagation();
      var nm = ck.getAttribute("data-list-pick");
      if (L.picked[nm]) delete L.picked[nm]; else L.picked[nm] = true;
      ck.classList.toggle("on", !!L.picked[nm]);
      ck.textContent = L.picked[nm] ? "✓" : "";
      renderListBar();
      if ($("page-labels").classList.contains("on")) { renderList(); renderPickedCount(); renderPreview(); }
      return;
    }
    if (e.target.closest && e.target.closest("#listLabelGo")) {
      e.preventDefault();
      e.stopPropagation();
      openLabelsFor([]);
    }
  }, true);

  var _renderCards = renderCards;
  renderCards = function () {
    _renderCards.apply(null, arguments);
    decorateList();
  };

  /* ---------------- 네모닉(MIP-001L) 직결 출력 ---------------- */
  function printNemonic() {
    if (!window.GDNEMONIC || !window.GDNEMONIC.available()) {
      toast("네모닉 직결 출력은 크루 앱에서만 됩니다", "err");
      return;
    }
    var picked = pickedList();
    if (!picked.length) { toast("라벨로 뽑을 개체를 먼저 선택해 주세요", "err"); return; }
    var p = currentPreset();
    if (p.style === "a4") { toast("네모닉은 A4 규격을 인쇄할 수 없습니다 · 3인치/1인치를 골라 주세요", "err"); return; }

    var jobs = [];
    if (isSheet(p)) {
      /* 네모닉 인쇄 폭 72mm · 8dot/mm → 스트립 위치가 컷팅선과 1:1 */
      var g5 = tag5Layout(p);
      var cw = p.w - g5.side * 2;
      var cells5 = cellList();
      for (var s5 = 0; s5 < cells5.length; s5 += T5.n) {
        jobs.push({
          svg: tag5SVG(cells5.slice(s5, s5 + T5.n), p, { crop: true }),
          w: cw, h: p.h, name: "5분할 " + (s5 / T5.n + 1) + "장", copies: 1
        });
      }
    } else {
      picked.forEach(function (it) {
        var svg = labelSVG(it, p);
        for (var i = 0, n = copiesOf(it); i < n; i++) {
          jobs.push({ svg: svg, w: p.w, h: p.h, name: it.name, copies: 1 });
        }
      });
    }

    var btn = $("lbNemonic");
    if (btn) { btn.disabled = true; btn.textContent = "🖨️ 출력 준비…"; }
    window.GDNEMONIC.printLabels(jobs, {
      quality: "MIDDLE",
      onProgress: function (done, total) {
        if (btn) btn.textContent = done < total ? ("🖨️ 출력 중 " + (done + 1) + "/" + total) : "🖨️ 네모닉 바로 출력";
      }
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "🖨️ 네모닉 바로 출력"; }
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = "🖨️ 네모닉 바로 출력"; }
      var m = String((e && e.message) || e);
      if (m !== "canceled") toast(m, "err");
    });
  }
  window.GDNEMONIC_REQUEST_PRINT = printNemonic;

  window.GD_LABELS = {
    init: initLabels,
    openFor: openLabelsFor,
    preset: function () { return currentPreset(); },
    sheet: sheetSVG,
    cells: function () { return cellList(); }
  };
})();
