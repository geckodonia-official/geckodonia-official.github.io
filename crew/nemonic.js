/* =====================================================================
   게코도니아 · 네모닉(MIP-001L) 블루투스 직결 출력 (crew/nemonic.js)
   - 크루 Android 앱(WebView) 안에서만 동작한다. 일반 브라우저에서는
     window.GeoCrew 브리지가 없으므로 버튼도 만들지 않고 조용히 빠진다.
   - 앱 쪽(NativeBridge)이 window.__gcNemonic(JSON) 으로 이벤트를 보낸다.
     · {type:"printer", printer:{name,mac,type,label}}   검색된 프린터
     · {type:"scan-start"|"scan-end"|"scan-error", result}
     · {type:"connect", ok, result, message, state, printer}
     · {type:"print", phase:"start"|"progress"|"complete", id, ok, result, message}
     · {type:"disconnected"} · {type:"permission", granted}
   - 라벨 SVG 를 프린터 해상도(576px 폭 = 203dpi) PNG 로 바꿔 한 장씩 출력한다.
   ===================================================================== */
(function () {
  "use strict";

  var PRINT_WIDTH = 576;         /* MIP-001L 인쇄 폭 (203dpi · 72mm) */
  var CONNECT_TIMEOUT = 25000;
  var PRINT_TIMEOUT = 110000;
  var SCAN_WAIT = 14000;

  /* ---------------- 브리지 ---------------- */

  function bridge() {
    try { return window.GeoCrew || null; } catch (e) { return null; }
  }

  function available() {
    var b = bridge();
    return !!(b && typeof b.nemonicPrintBase64 === "function"
      && typeof b.nemonicStatus === "function" && typeof b.nemonicScan === "function");
  }

  function call(name, args) {
    var b = bridge();
    if (!b || typeof b[name] !== "function") return null;
    try { return b[name].apply(b, args || []); } catch (e) { return null; }
  }

  function parse(raw) {
    if (!raw) return null;
    try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { return null; }
  }

  function status() {
    return parse(call("nemonicStatus")) || { available: false };
  }

  /* ---------------- 이벤트 버스 ---------------- */

  var waiters = [];

  function dispatch(ev) {
    if (!ev) return;
    for (var i = waiters.length - 1; i >= 0; i--) {
      var w = waiters[i];
      var hit = false;
      try { hit = w.match(ev); } catch (e) { hit = false; }
      if (!hit) continue;
      waiters.splice(i, 1);
      clearTimeout(w.timer);
      w.resolve(ev);
    }
    if (ev.type === "print" && ev.phase === "progress" && typeof onProgressHook === "function") {
      try { onProgressHook(ev); } catch (e) { }
    }
  }

  window.__gcNemonic = function (json) { dispatch(parse(json)); };

  function once(match, ms) {
    return new Promise(function (resolve, reject) {
      var w = {
        match: match,
        resolve: resolve,
        timer: setTimeout(function () {
          var i = waiters.indexOf(w);
          if (i >= 0) waiters.splice(i, 1);
          reject(new Error("timeout"));
        }, ms || 20000)
      };
      waiters.push(w);
    });
  }

  var onProgressHook = null;

  /* ---------------- 스타일 · UI ---------------- */

  var styled = false;
  function ensureStyle() {
    if (styled) return;
    styled = true;
    var st = document.createElement("style");
    st.id = "gdnStyle";
    st.textContent = [
      ".gdn-mask{position:fixed;inset:0;background:rgba(6,10,8,.62);backdrop-filter:blur(2px);z-index:9998;display:flex;align-items:flex-end;justify-content:center}",
      ".gdn-sheet{width:100%;max-width:520px;background:#0f1512;color:#eaf3ea;border-radius:18px 18px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -12px 40px rgba(0,0,0,.5);font-family:'Noto Sans KR',system-ui,sans-serif}",
      ".gdn-sheet h3{margin:0 0 4px;font-size:16px;font-weight:900;letter-spacing:.2px}",
      ".gdn-sheet p{margin:0 0 12px;font-size:12.5px;line-height:1.5;color:#9fb3a6}",
      ".gdn-list{max-height:44vh;overflow:auto;margin:6px 0 12px;border:1px solid #22322a;border-radius:12px}",
      ".gdn-item{display:flex;align-items:center;gap:10px;width:100%;background:transparent;border:0;border-bottom:1px solid #1a2822;color:inherit;text-align:left;padding:12px 12px;font:inherit;cursor:pointer}",
      ".gdn-item:last-child{border-bottom:0}",
      ".gdn-item:active{background:#16221c}",
      ".gdn-item b{display:block;font-size:13.5px;font-weight:800}",
      ".gdn-item span{display:block;font-size:11px;color:#8ea398;margin-top:2px}",
      ".gdn-dot{width:8px;height:8px;border-radius:50%;background:#3ddc84;flex:none}",
      ".gdn-row{display:flex;gap:8px;margin-top:6px}",
      ".gdn-btn{flex:1;border-radius:12px;border:1px solid #2b3d33;background:#16211b;color:#dff0e4;font:inherit;font-weight:800;font-size:13px;padding:12px 10px;cursor:pointer}",
      ".gdn-btn.primary{background:#b6f36b;border-color:#b6f36b;color:#0b120d}",
      ".gdn-btn:disabled{opacity:.5}",
      ".gdn-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:9999;background:#0f1512;color:#eaf3ea;border:1px solid #2b3d33;border-radius:999px;padding:10px 16px;font-size:12.5px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.45);opacity:0;pointer-events:none;transition:opacity .18s}",
      ".gdn-toast.on{opacity:1}",
      ".gdn-toast.err{border-color:#7a2d2d;color:#ffd9d9}"
    ].join("");
    document.head.appendChild(st);
  }

  var toastTimer = null;
  function toast(msg, kind) {
    ensureStyle();
    var t = document.getElementById("gdnToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "gdnToast";
      t.className = "gdn-toast";
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.className = "gdn-toast on" + (kind === "err" ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "gdn-toast" + (kind === "err" ? " err" : ""); }, 3200);
  }

  /* ---------------- 프린터 선택 시트 ---------------- */

  var activeSheet = null;

  function closeSheet() {
    if (activeSheet && activeSheet.parentNode) activeSheet.parentNode.removeChild(activeSheet);
    activeSheet = null;
    call("nemonicStopScan");
  }

  function pickPrinter(savedName) {
    return new Promise(function (resolve, reject) {
      ensureStyle();
      closeSheet();

      var mask = document.createElement("div");
      mask.className = "gdn-mask";

      var sheet = document.createElement("div");
      sheet.className = "gdn-sheet";

      var h = document.createElement("h3");
      h.textContent = "네모닉 프린터 연결";
      var sub = document.createElement("p");
      sub.textContent = savedName
        ? ("저장된 「" + savedName + "」 연결이 안 됩니다. 프린터 전원을 켜고 다시 검색해 주세요.")
        : "프린터 전원을 켜고 아래 목록에서 MIP-001L 을 선택하세요.";

      var list = document.createElement("div");
      list.className = "gdn-list";
      list.innerHTML = '<div class="gdn-item"><span>검색 중…</span></div>';

      var row = document.createElement("div");
      row.className = "gdn-row";
      var again = document.createElement("button");
      again.type = "button";
      again.className = "gdn-btn";
      again.textContent = "다시 검색";
      var cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "gdn-btn primary";
      cancel.textContent = "닫기";
      row.appendChild(again);
      row.appendChild(cancel);

      sheet.appendChild(h);
      sheet.appendChild(sub);
      sheet.appendChild(list);
      sheet.appendChild(row);
      mask.appendChild(sheet);
      document.body.appendChild(mask);
      activeSheet = mask;

      var seen = {};
      var done = false;

      function hook(ev) {
        if (ev.type === "printer") addPrinter(ev.printer);
        if (ev.type === "scan-end" && !Object.keys(seen).length) {
          list.innerHTML = '<div class="gdn-item"><span>검색된 프린터가 없습니다 · 전원을 확인하고 다시 검색하세요</span></div>';
        }
      }
      gdnHooks.push(hook);

      function cleanup() {
        var i = gdnHooks.indexOf(hook);
        if (i >= 0) gdnHooks.splice(i, 1);
        if (activeSheet === mask && mask.parentNode) mask.parentNode.removeChild(mask);
        if (activeSheet === mask) activeSheet = null;
        call("nemonicStopScan");
      }

      function addPrinter(pr) {
        if (!pr || !pr.mac || seen[pr.mac]) return;
        seen[pr.mac] = true;
        var b = document.createElement("button");
        b.type = "button";
        b.className = "gdn-item";
        var dot = document.createElement("i");
        dot.className = "gdn-dot";
        var tx = document.createElement("div");
        var nm = document.createElement("b");
        nm.textContent = pr.name || "네모닉";
        var md = document.createElement("span");
        md.textContent = (pr.label ? "라벨 프린터" : "네모닉") + " · " + pr.mac;
        tx.appendChild(nm);
        tx.appendChild(md);
        b.appendChild(dot);
        b.appendChild(tx);
        b.addEventListener("click", function () { choose(pr); });
        if (list.firstChild) list.innerHTML = "";
        list.appendChild(b);
      }

      function choose(pr) {
        again.disabled = true;
        sub.textContent = "「" + (pr.name || "네모닉") + "」 연결 중…";
        var r = parse(call("nemonicConnect", [pr.name || "", pr.mac || "", pr.type || "NEMONIC_LABEL"]));
        if (!r || r.ok !== true) {
          again.disabled = false;
          sub.textContent = (r && r.message) || "연결 요청이 실패했습니다";
          return;
        }
        once(function (ev) { return ev.type === "connect"; }, CONNECT_TIMEOUT).then(function (ev) {
          if (done) return;
          if (ev.ok) {
            done = true;
            cleanup();
            toast("네모닉 연결됨 · " + ((ev.printer && ev.printer.name) || ""), "ok");
            resolve(ev.printer || pr);
          } else {
            again.disabled = false;
            sub.textContent = ev.message || "연결하지 못했습니다";
          }
        }).catch(function () {
          again.disabled = false;
          sub.textContent = "연결 시간이 초과되었습니다 · 프린터 전원을 확인하세요";
        });
      }

      function startScan() {
        var r = parse(call("nemonicScan"));
        if (!r || r.ok !== true) {
          sub.textContent = (r && r.message) || "프린터를 검색하지 못했습니다";
          if (r && r.result === -102) promptPermission(sub);
        }
      }

      again.addEventListener("click", function () {
        again.disabled = true;
        list.innerHTML = '<div class="gdn-item"><span>검색 중…</span></div>';
        seen = {};
        sub.textContent = "프린터를 검색하고 있습니다…";
        startScan();
        setTimeout(function () { again.disabled = false; }, 1600);
      });

      cancel.addEventListener("click", function () {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error("canceled"));
      });

      mask.addEventListener("click", function (e) {
        if (e.target === mask && !done) {
          done = true;
          cleanup();
          reject(new Error("canceled"));
        }
      });

      startScan();
    });
  }

  var gdnHooks = [];
  var _emit = dispatch;
  dispatch = function (ev) {
    for (var i = gdnHooks.length - 1; i >= 0; i--) {
      try { gdnHooks[i](ev); } catch (e) { }
    }
    _emit(ev);
  };

  function promptPermission(sub) {
    sub.textContent = "블루투스 권한을 허용해 주세요";
    var r = parse(call("nemonicRequestPermissions"));
    if (r && r.granted) sub.textContent = "권한이 허용되었습니다 · 다시 검색을 눌러 주세요";
    once(function (ev) { return ev.type === "permission"; }, 30000).then(function (ev) {
      sub.textContent = ev.granted ? "권한이 허용되었습니다" : "앱 설정 › 권한에서 '근처 기기'를 허용해 주세요";
      if (ev.granted) { call("nemonicScan"); }
    }).catch(function () { });
  }

  /* ---------------- 연결 확보 ---------------- */

  function ensurePrinter() {
    var st = status();
    if (!st.available) return Promise.reject(new Error("이 앱에서는 네모닉을 쓸 수 없습니다"));
    if (st.connected && st.printer) return Promise.resolve(st.printer);

    if (st.permissions === false) {
      var pr = parse(call("nemonicRequestPermissions"));
      if (pr && pr.granted === false) {
        return once(function (ev) { return ev.type === "permission"; }, 30000).then(function (ev) {
          if (!ev.granted) throw new Error("블루투스 권한이 필요합니다 · 앱 설정 › 권한");
          return ensurePrinter();
        });
      }
    }

    if (st.saved && st.saved.mac) {
      var r = parse(call("nemonicConnectSaved"));
      if (r && r.ok === true) {
        return once(function (ev) { return ev.type === "connect"; }, CONNECT_TIMEOUT).then(function (ev) {
          if (ev.ok) return ev.printer || st.saved;
          return pickPrinter(st.saved.name);
        }).catch(function () {
          return pickPrinter(st.saved.name);
        });
      }
      return pickPrinter(st.saved.name);
    }
    return pickPrinter(null);
  }

  /* ---------------- SVG → 203dpi PNG ---------------- */

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function svgToPng(svgMarkup, mmW, mmH) {
    return new Promise(function (resolve, reject) {
      var pxW = PRINT_WIDTH;
      var pxH = Math.max(1, Math.round(mmH / mmW * PRINT_WIDTH));
      var doc = String(svgMarkup)
        .replace(/width="[\d.]+mm"/, 'width="' + pxW + '"')
        .replace(/height="[\d.]+mm"/, 'height="' + pxH + '"');
      var img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement("canvas");
          c.width = pxW; c.height = pxH;
          var ctx = c.getContext("2d");
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, pxW, pxH);
          ctx.drawImage(img, 0, 0, pxW, pxH);
          resolve(c.toDataURL("image/png"));
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error("라벨 이미지 변환 실패")); };
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(doc);
    });
  }

  /* ---------------- 출력 ---------------- */

  function printOne(dataUrl, quality, copies, dither) {
    var r = parse(call("nemonicPrintBase64", [dataUrl, quality || "MIDDLE", copies || 1, !!dither]));
    if (!r || r.ok !== true) {
      return Promise.reject(new Error((r && r.message) || "출력 요청이 실패했습니다"));
    }
    var id = r.id;
    return once(function (ev) {
      return ev.type === "print" && ev.phase === "complete" && (!id || ev.id === id);
    }, PRINT_TIMEOUT).then(function (ev) {
      if (!ev.ok) throw new Error(ev.message || ("출력 실패 (" + ev.result + ")"));
      return ev;
    }).catch(function (e) {
      if (e && e.message === "timeout") throw new Error("프린터 응답이 없습니다 · 전원과 라벨을 확인하세요");
      throw e;
    });
  }

  /**
   * jobs: [{ svg, w, h, name, copies }]  (mm 규격)
   * opts: { onProgress: fn(done,total,name), copies }
   */
  async function printLabels(jobs, opts) {
    opts = opts || {};
    if (!available()) throw new Error("네모닉 직결 출력은 크루 앱에서만 됩니다");
    if (!jobs || !jobs.length) throw new Error("출력할 라벨이 없습니다");

    var printer = await ensurePrinter();
    toast("네모닉 출력 · " + (printer.name || "MIP-001L") + " · " + jobs.length + "장", "ok");

    for (var i = 0; i < jobs.length; i++) {
      var job = jobs[i];
      if (opts.onProgress) { try { opts.onProgress(i, jobs.length, job.name); } catch (e) { } }
      var png = await svgToPng(job.svg, job.w, job.h);
      await printOne(png, opts.quality, job.copies || 1, opts.dither);
      if (i < jobs.length - 1) await sleep(400);
    }
    if (opts.onProgress) { try { opts.onProgress(jobs.length, jobs.length, ""); } catch (e) { } }
    toast("네모닉 출력 완료 · " + jobs.length + "장", "ok");
    return true;
  }

  /* ---------------- 버튼 주입 ---------------- */

  /* 일반 브라우저(폰 카메라로 QR 스캔 → 크롬)에서 크루 앱으로 넘기는 딥링크 */
  var APP_PACKAGE = "com.geckodonia.crew";
  var APP_HOST_SAFE = /^geckodonia-official\.github\.io$/;

  function isAndroid() {
    try { return /Android/i.test(String(navigator.userAgent || "")); } catch (e) { return false; }
  }

  function pageUrl() {
    return "https://" + location.host + location.pathname + location.search;
  }

  /**
   * intent://<host><path>#Intent;scheme=https;package=com.geckodonia.crew;S.browser_fallback_url=…;end
   * 앱이 설치돼 있으면 그 주소로 앱이 열리고, 없으면 browser_fallback_url(지금 페이지)로 남는다.
   */
  function appIntentUrl() {
    var host = location.host;
    var path = location.pathname + location.search;
    var fallback = encodeURIComponent("https://" + host + path);
    return "intent://" + host + path +
      "#Intent;scheme=https;package=" + APP_PACKAGE +
      ";S.browser_fallback_url=" + fallback + ";end";
  }

  function openInApp() {
    var url = appIntentUrl();
    try { window.location.href = url; } catch (e) { window.location.href = pageUrl(); }
  }

  function addButton() {
    if (!available()) return;
    if (document.getElementById("lbNemonic")) return;
    var print = document.getElementById("lbPrint");
    if (!print || !print.parentNode) return;
    var b = document.createElement("button");
    b.type = "button";
    b.id = "lbNemonic";
    b.className = (print.className || "").replace(/\bbtn-ghost\b/, "btn-primary") || "btn";
    b.textContent = "🖨️ 네모닉 바로 출력";
    b.style.marginTop = "8px";
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.GDNEMONIC_REQUEST_PRINT === "function") window.GDNEMONIC_REQUEST_PRINT();
    });
    print.parentNode.insertBefore(b, print.nextSibling);
  }

  /**
   * 앱 브리지가 없는 일반 브라우저 + Android 일 때만 「📱 크루 앱으로 열어 네모닉 출력」 버튼.
   * 인쇄 버튼 줄(.lbl-actions / .lbl-acts) 바로 아래에 전체 폭으로 붙는다.
   * 앱 안에서는 available() === true 라 이 버튼은 나오지 않고 「🖨️ 네모닉 바로 출력」만 남는다.
   */
  function addAppButton() {
    if (available() || !isAndroid()) return;
    if (document.getElementById("lbOpenApp")) return;
    if (!APP_HOST_SAFE.test(location.host)) return;
    var print = document.getElementById("lbPrint");
    if (!print || !print.parentNode) return;

    var b = document.createElement("button");
    b.type = "button";
    b.id = "lbOpenApp";
    b.className = print.className || "btn";
    b.textContent = "📱 크루 앱으로 열어 네모닉 출력";
    b.title = "설치된 게코도니아 크루 앱에서 이 화면을 열어 네모닉 프린터로 바로 출력합니다";
    b.style.display = "block";
    b.style.width = "100%";
    b.style.marginTop = "8px";
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      openInApp();
    });

    var row = null;
    try { row = print.closest ? print.closest(".lbl-actions, .lbl-acts") : null; } catch (err) { row = null; }
    if (row && row.parentNode) row.parentNode.insertBefore(b, row.nextSibling);
    else print.parentNode.insertBefore(b, print.nextSibling);
  }

  function ready() {
    addAppButton();
    if (!available()) return;
    ensureStyle();
    addButton();
    var st = status();
    if (st.saved && st.saved.name) {
      /* 다음에 열 때 바로 붙도록 조용히 미리 연결 */
      setTimeout(function () {
        var s = status();
        if (!s.connected && s.saved) call("nemonicConnectSaved");
      }, 1200);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ready);
  } else {
    ready();
  }
  setTimeout(ready, 1600);

  /* ---------------- 공개 API ---------------- */

  window.GDNEMONIC = {
    available: available,
    status: status,
    ready: ready,
    addAppButton: addAppButton,
    appIntentUrl: appIntentUrl,
    openInApp: openInApp,
    ensure: ensurePrinter,
    printLabels: printLabels,
    printDataUrl: printOne,
    svgToPng: svgToPng,
    disconnect: function () { call("nemonicDisconnect"); },
    forget: function () { call("nemonicForget"); },
    toast: toast
  };
})();
