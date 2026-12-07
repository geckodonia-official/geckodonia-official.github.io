/* =====================================================================
   게코도니아 · 고객용 QR 라벨 출력 (g/label.js)
   - 네모닉 감열식(203dpi 흑백) 기준 라벨: 3인치(76×76) · 1인치(76×25) · 직접 mm
   - 여러 개체 선택 + 매수 지정 → 1장=1마리 연속 인쇄
   - QR은 ../crew/qr.js(qrcode-generator, MIT)로 순수 JS 생성 (외부 네트워크 없음)
   ===================================================================== */
(function () {
  "use strict";

  var SITE = "https://geckodonia-official.github.io";

  var PRESETS = [
    { id: "n3", name: "3인치", w: 76, h: 76, style: "panel", note: "큰 통 · 정사각 76×76mm" },
    { id: "n1", name: "1인치", w: 76, h: 25, style: "wide", note: "작은 통 · 직사각 76×25mm" },
    { id: "custom", name: "사용자 지정", w: 60, h: 40, style: "auto", note: "가로 × 세로 mm 직접 입력" }
  ];

  var L = {
    preset: "n3", cw: 60, ch: 40,
    items: [], picked: {}, copies: {}, ready: false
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

  /* ---------------- QR 경로 ---------------- */
  function qrPath(text, x, y, size) {
    var qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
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
    var len = String(text || "").length || 1;
    var est = (boxMm / (len * 0.62));
    return Math.max(minSize || 1.6, Math.min(size, est));
  }

  /* ---------------- 라벨 SVG ---------------- */
  var FF = 'Noto Sans KR, Archivo, sans-serif';
  var FD = 'Archivo, Noto Sans KR, sans-serif';

  function urlOf(g) {
    if (g.url) return g.url;
    return SITE + (g.cid ? "/g/?cid=" : "/g/?id=") + encodeURIComponent(g.cid || g.name || "");
  }

  function labelSVG(g, preset) {
    var W = preset.w, H = preset.h;
    var layout = layoutOf(preset);
    var code = g.name || "-";
    var url = urlOf(g);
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
      var qs = Math.min(H - 2, 9);
      s.push('<text x="2.2" y="' + (H / 2 + 2) + '" font-family="' + FD + '" font-weight="900" font-size="' +
        fit(code, W * 0.5, 5, 2.2).toFixed(2) + '" fill="#000">' + esc(code) + "</text>");
      s.push('<text x="' + (W - qs - 4.6) + '" y="' + (H / 2 + 1.8) + '" font-family="' + FF + '" font-weight="800" font-size="3.2" fill="#000">' + esc(sex) + "</text>");
      s.push(qrPath(url, W - qs - 1.6, (H - qs) / 2, qs));
      s.push("</svg>");
      return s.join("");
    }

    if (layout === "wide") {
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
      s.push('<text x="3" y="16.2" font-family="' + FF + '">' +
        '<tspan font-weight="900" font-size="2.5" letter-spacing="0.3" fill="#000">PAPA</tspan>' +
        '<tspan font-weight="800" font-size="3.5" dx="1.2" fill="#000">' + esc(sire) + "</tspan>" +
        '<tspan font-weight="700" font-size="3" dx="1.5" fill="#000">×</tspan>' +
        '<tspan font-weight="900" font-size="2.5" dx="1.5" letter-spacing="0.3" fill="#000">MAMA</tspan>' +
        '<tspan font-weight="800" font-size="3.5" dx="1.2" fill="#000">' + esc(dam) + "</tspan></text>");
      s.push('<text x="3" y="22" font-family="' + FF + '" font-weight="800" font-size="' +
        fit(morph, textW, 3.8, 2.2).toFixed(2) + '" fill="#000">' + esc(morph) + "</text>");
      s.push(qrPath(url, qx, qy, qh));
      s.push("</svg>");
      return s.join("");
    }

    /* 정사각·패널형 (높이가 낮으면 전체를 비례 축소해 겹치지 않게) */
    var isBig = H >= 60;
    var k = isBig ? 1 : Math.max(0.6, Math.min(1, H / 50));
    var qs2 = Math.min(W * 0.42, H * 0.42);
    var qx2 = W - qs2 - 3.2;
    var qy2 = H - qs2 - 3.2;
    var leftW = W - 6.8;

    var fsCode = fit(code, leftW * 0.9, (isBig ? 13 : 9 * k), 3.4 * k);
    var yCode = fsCode + (isBig ? 3.6 : 3.4 * k);
    s.push('<text x="3.4" y="' + yCode.toFixed(2) + '" font-family="' + FD + '" font-weight="900" font-size="' + fsCode.toFixed(2) + '" fill="#000">' + esc(code) + "</text>");

    var metaY = yCode + (isBig ? 5.4 : 4.6 * k);
    s.push('<text x="3.4" y="' + metaY.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 4.6 : 4 * k).toFixed(2) + '" fill="#000">' + esc(sex) + "</tspan>" +
      (born ? '<tspan font-weight="800" font-size="' + (isBig ? 3.5 : 3 * k).toFixed(2) + '" dx="2" fill="#000">HATCH ' + esc(born) + "</tspan>" : "") +
      "</text>");
    var lineY = metaY + 2.4 * k;
    s.push('<line x1="3.4" y1="' + lineY.toFixed(2) + '" x2="' + (W - 3.4) + '" y2="' + lineY.toFixed(2) + '" stroke="#000" stroke-width="0.4"/>');

    var rowH = isBig ? 7.4 : 6 * k;
    var y1 = lineY + (isBig ? 6.4 : 5.4 * k);
    s.push('<text x="3.4" y="' + y1.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 3.2 : 2.8 * k).toFixed(2) + '" letter-spacing="0.3" fill="#000">PAPA </tspan>' +
      '<tspan font-weight="800" font-size="' + (isBig ? 5.4 : 4.4 * k).toFixed(2) + '" fill="#000">' + esc(sire) + "</tspan></text>");
    var y2 = y1 + rowH;
    s.push('<text x="3.4" y="' + y2.toFixed(2) + '" font-family="' + FF + '">' +
      '<tspan font-weight="900" font-size="' + (isBig ? 3.2 : 2.8 * k).toFixed(2) + '" letter-spacing="0.3" fill="#000">MAMA </tspan>' +
      '<tspan font-weight="800" font-size="' + (isBig ? 5.4 : 4.4 * k).toFixed(2) + '" fill="#000">' + esc(dam) + "</tspan></text>");
    var y3 = y2 + rowH;
    s.push('<text x="3.4" y="' + y3.toFixed(2) + '" font-family="' + FF + '" font-weight="800" font-size="' +
      fit(morph, Math.min(leftW, qx2 - 3.4), (isBig ? 4.8 : 4 * k), 2.4 * k).toFixed(2) + '" fill="#000">' + esc(morph) + "</text>");

    s.push(qrPath(url, qx2, qy2, qs2));

    s.push('<text x="3.4" y="' + (H - 6 * k).toFixed(2) + '" font-family="' + FD + '" font-weight="900" font-size="' + (isBig ? 3.2 : 2.8 * k).toFixed(2) + '" letter-spacing="0.3" fill="#000">GECKODONIA</text>');
    s.push('<text x="3.4" y="' + (H - 2.8 * k).toFixed(2) + '" font-family="' + FF + '" font-weight="700" font-size="' + (isBig ? 2.4 : 2.1 * k).toFixed(2) + '" fill="#000">IN 펫코도니아 파충류센터</text>');

    s.push("</svg>");
    return s.join("");
  }

  /* ---------------- 화면 ---------------- */
  function renderSizes() {
    $("lbSizes").innerHTML = PRESETS.map(function (p) {
      return '<button type="button" class="lbl-chip' + (L.preset === p.id ? " on" : "") + '" data-size="' + p.id + '">' +
        "<b>" + esc(p.name) + "</b>" +
        "<span>" + (p.id === "custom" ? "가로×세로" : p.w + "×" + p.h + "mm") + (p.note ? " · " + esc(p.note) : "") + "</span>" +
        "</button>";
    }).join("");
    $("lbCustom").hidden = L.preset !== "custom";
    if (L.preset === "custom") { $("lbW").value = L.cw; $("lbH").value = L.ch; }
  }

  function pickedList() { return L.items.filter(function (it) { return L.picked[it.key]; }); }
  function copiesOf(it) { return Math.max(1, Math.min(20, Number(L.copies[it.key] || 1))); }
  function totalSheets() {
    return pickedList().reduce(function (n, it) { return n + copiesOf(it); }, 0);
  }

  function renderList() {
    var box = $("lbList");
    if (!box) return;
    var n = Object.keys(L.picked).length;
    $("lbCount").textContent = n + "마리 선택";
    if (!L.items.length) {
      box.innerHTML = '<div class="empty">개체 정보를 불러오지 못했습니다.</div>';
      return;
    }
    box.innerHTML = L.items.map(function (it) {
      var on = !!L.picked[it.key];
      return '<div class="lbl-row' + (on ? " on" : "") + '">' +
        '<button class="lbl-ck" type="button" data-pick="' + esc(it.key) + '" aria-pressed="' + on + '">' + (on ? "✓" : "") + "</button>" +
        '<div class="lbl-tx"><b>' + esc(it.name || "-") + "</b>" +
        "<span>" + esc([it.morph, it.color, sexMark(it.sex) === "·" ? "" : sexMark(it.sex), it.borned].filter(Boolean).join(" · ") || (it.cid ? "내 등록 개체" : "—")) + "</span></div>" +
        '<label class="lbl-cp">매수 <input type="number" min="1" max="20" value="' + copiesOf(it) + '" data-copy="' + esc(it.key) + '"></label>' +
        "</div>";
    }).join("");
  }

  function renderPreview() {
    var picked = pickedList();
    var p = currentPreset();
    var box = $("lbPreview");
    if (!picked.length) {
      box.innerHTML = '<div class="empty">개체를 선택하면 라벨 모양이 여기에 나옵니다.</div>';
      $("lbPrint").textContent = "🖨️ 인쇄";
      return;
    }
    var maxW = Math.min(420, (box.clientWidth || 340) - 8);
    var scale = Math.min(4, maxW / p.w);
    box.innerHTML = '<div class="lbl-prev-wrap" style="width:' + (p.w * scale) + 'px">' +
      labelSVG(picked[0], p) + "</div>" +
      '<p class="lbl-prev-cap">' + esc(picked[0].name) + " · " + p.w + "×" + p.h + "mm" +
      (totalSheets() > 1 ? " · 총 " + totalSheets() + "장" : "") + "</p>";
    var svg = box.querySelector("svg");
    if (svg) { svg.style.width = (p.w * scale) + "px"; svg.style.height = (p.h * scale) + "px"; }
    $("lbPrint").textContent = "🖨️ 인쇄" + (totalSheets() ? " (" + totalSheets() + "장)" : "");
  }

  function refresh() { renderList(); renderPreview(); ensureAppButton(); }

  /* ---------------- 크루 앱 전환 (일반 브라우저 + Android) ----------------
     폰 카메라로 QR을 찍어 크롬으로 들어온 경우, 설치된 「게코도니아 크루」 앱에서
     이 화면을 그대로 열어 네모닉 프린터로 바로 출력할 수 있게 한다. */
  function crewAppIntent() {
    var host = location.host;
    var path = location.pathname + location.search;
    return "intent://" + host + path + "#Intent;scheme=https;package=com.geckodonia.crew" +
      ";S.browser_fallback_url=" + encodeURIComponent("https://" + host + path) + ";end";
  }

  function ensureAppButton() {
    if (document.getElementById("lbOpenApp")) return;
    /* nemonic.js 가 있으면 같은 버튼을 만들도록 맡긴다 (id lbOpenApp 으로 중복 방지) */
    if (window.GDNEMONIC && typeof window.GDNEMONIC.addAppButton === "function") {
      window.GDNEMONIC.addAppButton();
      if (document.getElementById("lbOpenApp")) return;
    }
    if (window.GDNEMONIC && typeof window.GDNEMONIC.available === "function" && window.GDNEMONIC.available()) return;
    if (!/Android/i.test(String(navigator.userAgent || ""))) return;
    var print = $("lbPrint");
    if (!print || !print.parentNode) return;
    var b = document.createElement("button");
    b.type = "button";
    b.id = "lbOpenApp";
    b.className = print.className || "g-btn";
    b.textContent = "📱 크루 앱으로 열어 네모닉 출력";
    b.title = "설치된 게코도니아 크루 앱에서 이 화면을 열어 네모닉 프린터로 바로 출력합니다";
    b.style.display = "block";
    b.style.width = "100%";
    b.style.marginTop = "8px";
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      window.location.href = crewAppIntent();
    });
    var row = null;
    try { row = print.closest ? print.closest(".lbl-acts") : null; } catch (err) { row = null; }
    if (row && row.parentNode) row.parentNode.insertBefore(b, row.nextSibling);
    else print.parentNode.insertBefore(b, print.nextSibling);
  }

  /* ---------------- 인쇄 · PNG ---------------- */
  function buildPrint() {
    var p = currentPreset();
    var picked = pickedList();
    var area = $("printArea");
    var html = [];
    picked.forEach(function (it) {
      var k = copiesOf(it);
      for (var i = 0; i < k; i++) html.push('<div class="lb-page">' + labelSVG(it, p) + "</div>");
    });
    area.innerHTML = html.join("");
    $("printStyle").textContent = "@page{size:" + p.w + "mm " + p.h + "mm;margin:0}";
    return picked.length;
  }

  function doPrint() {
    if (!pickedList().length) { toast("라벨로 뽑을 개체를 먼저 선택해 주세요"); return; }
    buildPrint();
    setTimeout(function () { window.print(); }, 200);
  }

  function svgToPng(svgMarkup, mmW, mmH) {
    return new Promise(function (resolve, reject) {
      var pxW = Math.round(mmW / 25.4 * 203);
      var pxH = Math.round(mmH / 25.4 * 203);
      var doc = svgMarkup.replace("<svg ", '<svg width="' + pxW + '" height="' + pxH + '" ');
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
    if (!picked.length) { toast("개체를 먼저 선택해 주세요"); return; }
    var p = currentPreset();
    var btn = $("lbPng");
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = "PNG 만드는 중…";
    try {
      for (var i = 0; i < picked.length; i++) {
        var it = picked[i];
        var url = await svgToPng(labelSVG(it, p), p.w, p.h);
        var a = document.createElement("a");
        a.href = url;
        a.download = "geckodonia-label-" + String(it.name || "gecko").replace(/[\\/:*?"<>|\s]+/g, "_") + "-" + p.w + "x" + p.h + "mm.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise(function (r) { setTimeout(r, 260); });
      }
      toast(picked.length + "장 PNG 저장 완료");
    } catch (e) {
      toast("PNG 저장 실패: " + e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = old || "PNG 저장";
    }
  }

  function toast(msg) {
    var t = $("lbToast");
    if (!t) { return; }
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("on"); }, 2600);
  }

  /* ---------------- 공개 API ---------------- */
  function setItems(items, focusKey) {
    L.items = (items || []).map(function (g, i) {
      g.key = g.key || g.cid || g.name || ("g" + i);
      return g;
    });
    if (focusKey) {
      L.picked = {};
      L.picked[focusKey] = true;
    }
    refresh();
  }

  function init(items, focusKey) {
    if (!$("lbSizes")) return;
    renderSizes();
    setItems(items || [], focusKey);
    L.ready = true;
    ensureAppButton();
  }

  document.addEventListener("click", function (e) {
    var chip = e.target.closest && e.target.closest("[data-size]");
    if (chip) { L.preset = chip.getAttribute("data-size"); renderSizes(); renderPreview(); return; }

    var pick = e.target.closest && e.target.closest("[data-pick]");
    if (pick) {
      var key = pick.getAttribute("data-pick");
      if (L.picked[key]) delete L.picked[key]; else L.picked[key] = true;
      var row = pick.closest(".lbl-row");
      if (row) row.classList.toggle("on", !!L.picked[key]);
      pick.textContent = L.picked[key] ? "✓" : "";
      pick.setAttribute("aria-pressed", String(!!L.picked[key]));
      var c = $("lbCount");
      if (c) c.textContent = Object.keys(L.picked).length + "마리 선택";
      renderPreview();
      return;
    }

    if (e.target.id === "lbPrint") { e.preventDefault(); doPrint(); return; }
    if (e.target.id === "lbPng") { e.preventDefault(); savePng(); return; }
    if (e.target.id === "lbApply") { e.preventDefault(); renderPreview(); return; }
  });

  document.addEventListener("input", function (e) {
    if (e.target.id === "lbW") { L.cw = Math.max(20, Math.min(210, Number(e.target.value) || 60)); renderPreview(); return; }
    if (e.target.id === "lbH") { L.ch = Math.max(10, Math.min(297, Number(e.target.value) || 40)); renderPreview(); return; }
    var cp = e.target.getAttribute && e.target.getAttribute("data-copy");
    if (cp) { L.copies[cp] = Math.max(1, Math.min(20, Number(e.target.value) || 1)); renderPreview(); }
  });

  /* ---------------- 네모닉(MIP-001L) 직결 출력 ---------------- */
  function printNemonic() {
    if (!window.GDNEMONIC || !window.GDNEMONIC.available()) {
      toast("네모닉 직결 출력은 크루 앱에서만 됩니다");
      return;
    }
    var picked = pickedList();
    if (!picked.length) { toast("라벨로 뽑을 개체를 먼저 선택해 주세요"); return; }
    var p = currentPreset();

    var jobs = [];
    picked.forEach(function (it) {
      var svg = labelSVG(it, p);
      for (var i = 0, n = copiesOf(it); i < n; i++) {
        jobs.push({ svg: svg, w: p.w, h: p.h, name: it.name, copies: 1 });
      }
    });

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
      if (m !== "canceled") toast(m);
    });
  }
  window.GDNEMONIC_REQUEST_PRINT = printNemonic;

  window.GD_LABEL = {
    init: init,
    setItems: setItems,
    svg: labelSVG,
    urlOf: urlOf,
    preset: currentPreset,
    appIntent: crewAppIntent
  };
})();
