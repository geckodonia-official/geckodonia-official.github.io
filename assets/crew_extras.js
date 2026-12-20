/* 크루 포털(/crew/) 개체 상세 모달 확장 — 실물 사진 · 스팟 정밀 평가 · 부모 정보 · 블러드맵(근친 확인)
   geckodonia-official / primalmorph 양쪽 저장소에 같은 파일이 들어가고,
   데이터(assets/crew_data.json)와 언어(window.GX_LANG)만 달라진다. */
(function () {
  'use strict';
  var LANG = window.GX_LANG || 'ko';
  var isEn = LANG === 'en';

  var L = isEn ? {
    photos: 'Photos', photosSub: function (n) { return n + ' photos · tap to enlarge'; },
    photoAlt: 'photo', photoOf: function (i, n) { return (i + 1) + ' / ' + n; },
    spot: 'Spot analysis', curr: 'Current', pot: 'Potential', ret: 'Ink retention', cov: 'Coverage',
    clsInk: 'Black deep ink', clsChili: 'Chili spot', clsOil: 'Oil spot',
    miniTotal: 'Total', mini35: '3–5mm', mini5: '5mm+', mini3: '3mm+ total',
    dist: 'Distribution', paleline: 'Pale line', breederNote: 'Breeder note · expert analysis',
    spotFoot: 'Estimated from average SVL for the size class (no scale reference). Black deep ink = dark, even core / Chili spot = reddish-brown ink / Oil spot = grey, olive or faint smudge.',
    spotVis: 'Spot analysis visualisation', spotVisTap: 'tap to enlarge',
    spotVisCap: 'Detected spot overlay — black deep ink (black/blue) · chili spot (pink) · oil spot (orange)',
    unreliable: 'Photo taken right after hatching — reference figures only.',
    parents: 'Parents', parentsSub: 'Sire × dam · tap for details', sire: 'SIRE · 부', dam: 'DAM · 모',
    notRecorded: 'Not recorded', back: '← Back to', openCrew: 'Open crew detail', compareWith: 'Compare kinship',
    bloodmap: 'Blood map · lineage', bloodmapSub: '3-generation pedigree · pairing kinship check',
    lineageTitle: 'Blood map · lineage', close: 'Close',
    gens: ['Gen 1 · Parents', 'Gen 2 · Grandparents', 'Gen 3 · Great-grandparents'],
    roles: { sire: 'Sire', dam: 'Dam' },
    directTree: 'Direct 3-generation pedigree', sharedBadge: 'shared',
    riskTitle: 'Kinship caution', riskSub: 'risk index 26+ · incl. other breeders',
    safeTitle: 'Recommended outcross', safeSub: '🟢 safe · risk 0 · own stock',
    pickTitle: 'Compare with another individual', pickPh: 'Choose an individual to compare…',
    noRisk: 'No related individuals found in the confirmed pedigree.',
    noSafe: 'No opposite-sex outcross candidates in own stock.',
    noPedigree: 'This individual has no pedigree graph yet. Showing the sire / dam recorded on the sheet only.',
    sexM: 'male ♂', sexF: 'female ♀', sexU: 'sex n/a',
    F: 'Wright inbreeding F', riskIdx: 'Kinship risk', common: 'Common ancestors', stack: 'Accumulated inbred generations',
    none: 'none', sameSex: 'same sex — not a pairing candidate',
    warning4: '⚠️ 4 generations of inbreeding — risk of lost fertility',
    footnote: 'Basis: Gecko Universe integrated pedigree',
    footnoteTail: 'Reference only.',
    foundNo: 'Not found in the crew list.',
    univLink: 'View this individual on the integrated blood map (Gecko Universe)',
    univSub: 'Whole lineage map · crowding & kinship simulation',
    valueTitle: 'Estimated value', valueSub: 'Internal only', vQuick: 'Quick sale', vConsumer: 'Retail', vHigh: 'High-end ask', vNone: 'N/A', vHighNote: 'High-end individuals only',
    vQuickHint: 'Fast-turn / trade-in floor', vConsumerHint: 'Standard breeder price', vCurrent: 'Current ask', vBasis: 'BASIS',
    vFoot: 'Internal estimate only — never shown on public /available/ or /g/ pages.',
    univNoNode: 'Open integrated blood map (Gecko Universe)'
  } : {
    photos: '실물 사진', photosSub: function (n) { return '총 ' + n + '장 · 탭해서 크게 보기'; },
    photoAlt: '개체 사진', photoOf: function (i, n) { return (i + 1) + ' / ' + n; },
    spot: '스팟 정밀 분석', curr: '커런트', pot: '포텐셜', ret: '잉크 유지율', cov: '체표 피복률',
    clsInk: '블랙 딥잉크', clsChili: '칠리스팟', clsOil: '오일스팟',
    miniTotal: '총 스팟', mini35: '3~5mm', mini5: '5mm↑', mini3: '3mm↑ 합계',
    dist: '분포', paleline: '페일라인', breederNote: '브리더 노트 · 전문가 분석',
    spotFoot: '※ 기준자 없는 사진 → 체급 평균 SVL 환산 추정치. 블랙 딥잉크 = 내부가 짙고 균일 / 칠리스팟 = 적갈색·붉은 계열 잉크 / 오일스팟 = 회색·올리브·연하게 번짐.',
    spotVis: '스팟 분석 시각화', spotVisTap: '탭해서 크게 보기',
    spotVisCap: '블랙 딥잉크(검정·파랑) · 칠리스팟(분홍) · 오일스팟(주황) 영역 표시',
    unreliable: '해칭 직후 사진으로 식별이 제한된 참고용 수치입니다.',
    parents: '부모 정보', parentsSub: '부 × 모 · 탭해서 상세 보기', sire: 'PAPA · 부', dam: 'MAMA · 모',
    notRecorded: '미등록', back: '← 돌아가기', openCrew: '크루 상세 열기', compareWith: '이 개체와 근친 비교',
    bloodmap: '블러드맵 · 혈통 계보', bloodmapSub: '직계 3대 혈통 · 짝짓기 근친 위험 확인',
    lineageTitle: '블러드맵 · 혈통 계보', close: '닫기',
    gens: ['1대 · 부모', '2대 · 조부모', '3대 · 증조부모'],
    roles: { sire: '부', dam: '모' },
    directTree: '직계 3대 혈통', sharedBadge: '공유',
    riskTitle: '근친 주의 대상', riskSub: '위험지수 26+ · 타 브리더 포함',
    safeTitle: '추천 아웃크로스', safeSub: '🟢 안전 · 위험 0 · 우리 업체 개체',
    pickTitle: '다른 개체와 비교', pickPh: '직접 비교할 개체 선택…',
    noRisk: '확인된 가계도 기준으로 혈연이 있는 개체가 없습니다.',
    noSafe: '조건에 맞는 아웃크로스 후보(이성·우리 개체)가 없습니다.',
    noPedigree: '가계도(블러드맵) 데이터가 등록되지 않은 개체입니다. 시트에 적힌 부·모 정보만 표시합니다.',
    sexM: '수컷 ♂', sexF: '암컷 ♀', sexU: '성별 미기재',
    F: 'Wright 근친계수 F', riskIdx: '근친위험지수', common: '공통 조상', stack: '누적 근친 세대',
    none: '없음', sameSex: '같은 성별 — 짝짓기 후보 아님',
    warning4: '⚠️ 4세대 근친 교배 시 생식능력 상실 위험',
    footnote: '기준: 게코 유니버스 통합 가계도',
    footnoteTail: '참고용.',
    foundNo: '크루 목록에서 해당 개체를 찾지 못했습니다.',
    univLink: '통합 가계도(게코 유니버스)에서 이 개체 중심으로 보기',
    univSub: '전체 혈통 맵 · 근친 시뮬레이션 · 성단별 개체 보기',
    valueTitle: '개체 예상 가치', valueSub: '내부 전용', vQuick: '급매가', vConsumer: '소비자가', vHigh: '하이엔드호가', vNone: '해당없음', vHighNote: '하이엔드급 한정',
    vQuickHint: '빠른 회전·매입 기준', vConsumerHint: '일반 적정 분양가', vCurrent: '현 책정가', vBasis: '산정 근거',
    vFoot: '※ 내부 브리딩·판매 참고용 추정 밴드 — 고객 공개 페이지(/available/·/g/)에 노출하지 않습니다.',
    univNoNode: '통합 가계도(게코 유니버스) 열기'
  };

  var TIER_EN = [
    { badge: 'Safe', short: 'Safe · outcross', desc: 'No common ancestor — safe outcross' },
    { badge: 'Watch', short: 'Watch · distant kin', desc: 'Distant kin / weak line-breeding — one-time OK, outcross next generation' },
    { badge: 'Caution', short: 'Caution · 2-gen', desc: 'Half-sib, uncle/niece or cousin level — outcross required next generation' },
    { badge: 'Danger', short: 'Danger · 3–4 gen', desc: 'Direct, full-sib or 3–4 gen accumulation — stop breeding (fertility risk)' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function fmt1(v) { var n = Number(v); return isFinite(n) ? (Math.round(n * 10) / 10) : 0; }
  /* 20점 만점(소수 1자리) 표기 — 데이터가 20점으로 저장됐으면 그대로, 100점 원점수면 ÷5 */
  function score20(v) {
    if (v === null || v === undefined || v === '') return '—';
    var n = Number(v);
    if (!isFinite(n)) return '—';
    if (!GX.spotIs20) n = n / 5;
    return n.toFixed(1);
  }
  function norm(s) {
    s = String(s == null ? '' : s).trim();
    var i = s.search(/[(\u00b7]/);
    if (i >= 0) s = s.slice(0, i);
    return s.replace(/\s+/g, '').toUpperCase();
  }
  function sexLabel(sex) { return sex === 'M' ? L.sexM : sex === 'F' ? L.sexF : (sex ? sex : L.sexU); }

  var GX = {
    ready: false, data: null, spots: null, spotKeys: {},
    photosCache: {}, navStack: [], sheetItem: null, sheetPhotos: [], sheetPhotoIdx: 0
  };

  function resolveNodeId(name) {
    if (!GX.data || !name) return null;
    var k = norm(name);
    if (!k) return null;
    var id = (GX.data.keys || {})[k];
    if (id) return id;
    // 직접 id/이름 매치
    var nodes = (GX.data.universe && GX.data.universe.nodes) || [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].id === name) return nodes[i].id;
    }
    return null;
  }
  function LNode(id) { return (window.CrewLineage && id) ? window.CrewLineage.node(id) : null; }

  function photosForNode(nid) {
    if (!GX.data || !nid) return [];
    var g = GX.data.photos[nid];
    if (!g) g = GX.data.photos['x_' + nid.toUpperCase()];
    return (g && g.photos) || [];
  }
  function photosForName(name, nid) {
    var ps = photosForNode(nid);
    if (ps.length) return ps;
    if (GX.data && name) {
      var g = GX.data.photos['x_' + norm(name)];
      if (g) return g.photos || [];
    }
    return [];
  }

  function spotFor(it) {
    if (!GX.spots) return null;
    var k = norm(it.name);
    if (GX.spotKeys[k]) return GX.spotKeys[k];
    var nid = resolveNodeId(it.name);
    if (nid && GX.spotKeys[nid.toUpperCase()]) return GX.spotKeys[nid.toUpperCase()];
    // 괄호 앞 코드로도 한 번 더
    var m = String(it.name || '').match(/^([A-Za-z0-9-]+)/);
    if (m && GX.spotKeys[m[1].toUpperCase()]) return GX.spotKeys[m[1].toUpperCase()];
    return null;
  }

  function houseInfo(node) {
    if (!node || !GX.data) return { cls: '', text: '' };
    if (node.house === GX.data.house) return { cls: 'own', text: GX.data.self_label };
    if (node.house === GX.data.other_house) return { cls: 'other', text: GX.data.other_label };
    return { cls: 'anc', text: node.breeder ? node.breeder : (isEn ? 'External breeder' : '외부 브리더') };
  }
  function paleClass(tone) {
    return { pure: 'pure', line: 'line', maybe: 'maybe', no: 'no' }[tone] || 'no';
  }

  /* ---------- 개체명으로 크루 목록 검색 후 상세 열기 ---------- */
  async function openCrewByName(name) {
    var target = norm(name);
    if (!target) return;
    var base = String(name || '').split(/[(\u00b7]/)[0].trim();
    var q = base || String(name);
    try {
      var res = await api('list', { source: 'all', q: q, offset: 0, limit: 100 }, { silent: true });
      var items = (res && res.items) || [];
      var hit = null;
      for (var i = 0; i < items.length; i++) {
        if (norm(items[i].name) === target) { hit = items[i]; break; }
      }
      if (!hit) {
        // 한 번 더: 전체(다음 페이지 포함)에서 정확히 비교
        var res2 = await api('list', { source: 'all', q: q, offset: 100, limit: 100 }, { silent: true });
        var it2 = (res2 && res2.items) || [];
        for (var j = 0; j < it2.length; j++) {
          if (norm(it2[j].name) === target) { hit = it2[j]; break; }
        }
      }
      if (!hit) { toast(L.foundNo + ' (' + name + ')', 'err'); return; }
      var cur = (typeof state !== 'undefined') ? state.editing : null;
      if (cur && cur !== hit) GX.navStack.push(cur);
      closeLineage();
      openSheet(hit);
      var sb = document.getElementById('sheetBody');
      if (sb) sb.scrollTop = 0;
    } catch (ex) {
      toast(ex.message || 'error', 'err');
    }
  }

  /* ---------- 사진 갤러리 ---------- */
  function renderPhotos(it) {
    var box = document.getElementById('edPhotos');
    if (!box) return;
    var nid = resolveNodeId(it.name);
    var ps = photosForName(it.name, nid);
    GX.sheetPhotos = ps; GX.sheetPhotoIdx = 0;
    if (!ps.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var main = '<div class="gx-gal-main" id="gxGalMain" role="button" tabindex="0">' +
      '<img id="gxGalImg" src="' + esc(ps[0].src) + '" alt="' + esc(it.name) + ' ' + esc(L.photoAlt) + '" loading="lazy">' +
      '<span class="cnt" id="gxGalCnt">' + esc(L.photoOf(0, ps.length)) + '</span></div>';
    var thumbs = ps.length > 1 ? '<div class="gx-thumbs" id="gxThumbs">' + ps.map(function (p, i) {
      return '<button type="button" data-i="' + i + '"' + (i === 0 ? ' class="on"' : '') + ' aria-label="' + (i + 1) + '">' +
        '<img src="' + esc(p.src) + '" alt="" loading="lazy"></button>';
    }).join('') + '</div>' : '';
    var memo = '<div class="gx-gal-memo" id="gxGalMemo">' + esc(ps[0].memo || '') + '</div>';
    box.innerHTML = '<div class="gx-h"><b>' + esc(L.photos) + '</b><span>' + esc(L.photosSub(ps.length)) + '</span></div>' +
      main + thumbs + memo;
    var thumbsEl = document.getElementById('gxThumbs');
    if (thumbsEl) {
      thumbsEl.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-i]'); if (!b) return;
        selectPhoto(Number(b.dataset.i));
      });
    }
    var mainEl = document.getElementById('gxGalMain');
    if (mainEl) {
      mainEl.addEventListener('click', function () { openLightbox(GX.sheetPhotoIdx); });
      mainEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') openLightbox(GX.sheetPhotoIdx); });
    }
  }
  function selectPhoto(i) {
    var ps = GX.sheetPhotos || []; if (!ps[i]) return;
    GX.sheetPhotoIdx = i;
    var img = document.getElementById('gxGalImg'); if (img) img.src = ps[i].src;
    var cnt = document.getElementById('gxGalCnt'); if (cnt) cnt.textContent = L.photoOf(i, ps.length);
    var memo = document.getElementById('gxGalMemo'); if (memo) memo.textContent = ps[i].memo || '';
    document.querySelectorAll('#gxThumbs button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.i) === i); });
  }
  function openLightbox(i) {
    var ps = GX.sheetPhotos || []; if (!ps[i]) return;
    var it = (typeof state !== 'undefined') ? state.editing : null;
    openLightboxAt(ps[i].src, (it ? it.name : '') + ' · ' + L.photoOf(i, ps.length), ps[i].memo || '');
  }
  function openLightboxAt(src, name, cap) {
    var lb = document.getElementById('gxLb'); if (!lb) return;
    document.getElementById('gxLbName').textContent = name || '';
    document.getElementById('gxLbImg').src = src;
    document.getElementById('gxLbCap').textContent = cap || '';
    lb.classList.add('on');
  }
  function closeLightbox() { var lb = document.getElementById('gxLb'); if (lb) lb.classList.remove('on'); }

  function spotImageFor(p) {
    if (!GX.data || !GX.data.spotImages || !p) return '';
    var map = GX.data.spotImages;
    var cands = [p.id];
    if (p.id) cands.push(norm(p.id));
    var nid = resolveNodeId(p.id);
    if (nid) cands.push(nid, nid.toUpperCase());
    (p.aliases || []).forEach(function (a) {
      cands.push(a, norm(a));
      var x = resolveNodeId(a); if (x) cands.push(x);
    });
    for (var i = 0; i < cands.length; i++) {
      if (cands[i] && map[cands[i]]) return map[cands[i]];
    }
    return '';
  }

  /* ---------- 개체 예상 가치 (내부 전용 · 2026-12-20) ---------- */
  function fmtValOne(n) { return Math.round(Number(n) / 10000).toLocaleString('ko-KR') + (isEn ? '만' : '만'); }
  function fmtValBand(r) {
    if (!r || r.length < 2) return '—';
    if (isEn) return '₩' + Number(r[0]).toLocaleString('en-US') + ' – ₩' + Number(r[1]).toLocaleString('en-US');
    return fmtValOne(r[0]) + ' ~ ' + fmtValOne(r[1]);
  }
  function valueHeadHtml(v) {
    return '<div class="gx-h"><b>' + esc(L.valueTitle) + '</b><span><span>' + esc(L.valueSub) + '</span>' + (v.updated_at ? ' · ' + esc(v.updated_at) : '') + '</span><span class="tag">VALUE</span></div>';
  }
  function valueBoxHtml(v) {
    if (!v) return '';
    var cells =
      '<div class="qs"><div class="k">' + esc(L.vQuick) + '</div><div class="v">' + esc(fmtValBand(v.quick_sale)) + '</div><div class="s">' + esc(L.vQuickHint) + '</div></div>' +
      '<div class="cs"><div class="k">' + esc(L.vConsumer) + '</div><div class="v">' + esc(fmtValBand(v.consumer)) + '</div><div class="s">' + esc(L.vConsumerHint) + '</div></div>' +
      (v.high_end
        ? '<div class="he"><div class="k">' + esc(L.vHigh) + '</div><div class="v">' + esc(fmtValBand(v.high_end)) + '</div><div class="s">' + esc(v.high_end_label || L.vHighNote) + '</div></div>'
        : '<div class="na"><div class="k">' + esc(L.vHigh) + '</div><div class="v">' + esc(L.vNone) + '</div><div class="s">' + esc(L.vHighNote) + '</div></div>');
    var cur = '';
    if (v.current_price != null) {
      cur = '<div class="gxv-cur">' + esc(L.vCurrent) + ' <b>₩' + Number(v.current_price).toLocaleString('en-US') + '</b>' + (v.price_judgment ? ' · ' + esc(v.price_judgment) : '') + '</div>';
    } else if (v.price_judgment) {
      cur = '<div class="gxv-cur">' + esc(v.price_judgment) + '</div>';
    }
    return '<div class="gxv-box">' +
      '<div class="gxv-top">' + cells + '</div>' + cur +
      (v.basis ? '<div class="gxv-basis"><b>' + esc(L.vBasis) + '</b>' + esc(v.basis) + '</div>' : '') +
      '<div class="gxv-foot">' + esc(L.vFoot) + '</div></div>';
  }
  function valueHtml(p) {
    var v = p && p.value_estimate;
    if (!v) return { head: '', body: '' };
    return { head: valueHeadHtml(v), body: valueBoxHtml(v) };
  }
  function valueLineFor(it) {
    var p = spotFor(it);
    var v = p && p.value_estimate;
    if (!v) return '';
    if (v.quick_sale == null && v.consumer == null && !v.high_end) {
      return '<div class="gxv-line"><span class="h">💰 <span>' + esc(L.valueTitle) + '</span></span><span class="c">' + esc(v.price_judgment || L.vNone) + '</span></div>';
    }
    return '<div class="gxv-line"><span class="h">💰 <span>' + esc(L.valueTitle) + '</span></span>' +
      '<span class="c">' + esc(L.vQuick) + ' <b>' + esc(fmtValBand(v.quick_sale)) + '</b></span>' +
      '<span class="c">' + esc(L.vConsumer) + ' <b>' + esc(fmtValBand(v.consumer)) + '</b></span>' +
      (v.high_end ? '<span class="c he">' + esc(L.vHigh) + ' <b>' + esc(fmtValBand(v.high_end)) + '</b></span>' : '') + '</div>';
  }
  /* ---------- 스팟 정밀 분석 카드 ---------- */
  function renderSpot(it) {
    var box = document.getElementById('edSpot');
    if (!box) return;
    var p = spotFor(it);
    if (!p) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var szP = String(p.size_class || '').trim().toLowerCase();
    var szS = String((it && it.size) || '').trim().toLowerCase();
    var adult = szP === 'adult' || szP === '성체' || szS === 'adult' || szS === '성체';
    var showPot = !adult && p.potential_score !== null && p.potential_score !== undefined && p.potential_score !== '' && isFinite(Number(p.potential_score));
    var deep3 = num(p.deep_ink_3plus), deep5 = num(p.deep_ink_5plus);
    var chili3raw = (p.chili_3plus != null) ? p.chili_3plus : p.red_3plus;
    var chili5raw = (p.chili_5plus != null) ? p.chili_5plus : p.red_5plus;
    var chili3 = num(chili3raw), chili5 = num(chili5raw);
    var oil3 = num(p.oil_fade_3plus), oil5 = num(p.oil_fade_5plus);
    var sizeKo = { adult: '성체', subadult: '아성체', juvenile: '유체', hatchling: '해치링' }[p.size_class] || p.size_class || '';
    var sizeTxt = isEn ? ({ adult: 'Adult', subadult: 'Subadult', juvenile: 'Juvenile', hatchling: 'Hatchling' }[p.size_class] || sizeKo) : sizeKo;
    var hint = [p.analyzed_at || '', sizeTxt].filter(Boolean).join(' · ');
    var topCls = showPot ? 'gx-spot-top' : 'gx-spot-top three';
    var meta = [];
    if (p.balance_short) meta.push('<b>' + esc(L.dist) + '</b> ' + esc(p.balance_short));
    if (p.paleline_label) meta.push('<b>' + esc(L.paleline) + '</b> ' + esc(p.paleline_label));
    var vh = valueHtml(p);
    box.innerHTML =
      vh.head + vh.body +
      '<div class="gx-h"' + (vh.head ? ' style="margin-top:16px"' : '') + '><b>' + esc(L.spot) + '</b><span>' + esc(hint) + '</span><span class="tag">SPOT</span></div>' +
      '<div class="gx-spot">' +
        '<div class="' + topCls + '">' +
          '<div class="cur"><div class="k">' + esc(L.curr) + '</div><div class="v">' + esc(score20(p.current_score)) + '<small> / 20</small></div></div>' +
          (showPot ? '<div class="pot"><div class="k">' + esc(L.pot) + '</div><div class="v">' + esc(score20(p.potential_score)) + '<small> / 20</small></div></div>' : '') +
          '<div><div class="k">' + esc(L.ret) + '</div><div class="v">' + esc(fmt1(p.ink_retention_pct)) + '<small>%</small></div></div>' +
          '<div><div class="k">' + esc(L.cov) + '</div><div class="v">' + esc(fmt1(p.coverage_pct)) + '<small>%</small></div></div>' +
        '</div>' +
        '<div class="gx-cards">' +
          clsRow('#111111', L.clsInk, deep3, deep5) +
          clsRow('#D9432E', L.clsChili, chili3, chili5) +
          clsRow('#C08A2E', L.clsOil, oil3, oil5) +
        '</div>' +
        '<div class="gx-mini">' +
          '<div><div class="k">' + esc(L.miniTotal) + '</div><div class="v">' + esc(num(p.total)) + '</div></div>' +
          '<div><div class="k">' + esc(L.mini35) + '</div><div class="v">' + esc(num(p.mm3to5)) + '</div></div>' +
          '<div><div class="k">' + esc(L.mini5) + '</div><div class="v">' + esc(num(p.mm5plus)) + '</div></div>' +
          '<div><div class="k">' + esc(L.mini3) + '</div><div class="v">' + esc(num(p.mm3plus)) + '</div></div>' +
        '</div>' +
        (meta.length ? '<p class="gx-meta">' + meta.join('　') + '</p>' : '') +
        visHtml(p) +
        ((p.internal_comment || p.expert_comment) ? '<div class="gx-note"><span class="h">' + esc(L.breederNote) + '</span>' + esc(p.internal_comment || p.expert_comment) + '</div>' : '') +
        '<p class="gx-foot">' + esc(L.spotFoot) + (p.reliable === false ? ' ' + esc(L.unreliable) : '') + '</p>' +
      '</div>';
    var vis = document.getElementById('gxVis');
    if (vis) {
      var img = document.getElementById('gxVisImg');
      if (img) {
        img.addEventListener('error', function () { vis.hidden = true; });
        if (img.complete && img.naturalWidth === 0) vis.hidden = true;
      }
      vis.addEventListener('click', function () {
        if (!vis.dataset.src) return;
        openLightboxAt(vis.dataset.src, (it.name || '') + ' · ' + L.spotVis, L.spotVisCap);
      });
    }
    function visHtml(p) {
      var src = spotImageFor(p);
      if (!src) return '';
      return '<div class="gx-vis" id="gxVis" role="button" tabindex="0" data-src="' + esc(src) + '">' +
        '<img id="gxVisImg" src="' + esc(src) + '" alt="' + esc(L.spotVis) + '" loading="lazy">' +
        '<span class="cap">' + esc(L.spotVis) + ' · ' + esc(L.spotVisTap) + '</span></div>';
    }
    function clsRow(color, name, c3, c5) {
      var inner = isEn ? '3mm+ <b>' + c3 + '</b> · 5mm+ <b>' + c5 + '</b>' : '3mm↑ <b>' + c3 + '</b> · 5mm↑ <b>' + c5 + '</b>';
      return '<div class="gx-cls"><span class="dot" style="background:' + color + '"></span><span class="nm">' + esc(name) + '</span><span class="q">' + inner + '</span></div>';
    }
  }

  /* ---------- 부모 정보 ---------- */
  function parentInfo(it, role) {
    var nid = resolveNodeId(it.name);
    var me = LNode(nid);
    var pid = me ? (me[role] || '') : '';
    var text = String(it[role] || '').trim();
    var pnode = pid ? LNode(pid) : (text ? LNode(resolveNodeId(text)) : null);
    if (pnode && !pid) pid = pnode.id;
    return { node: pnode || null, id: pid || null, text: text || (pnode ? pnode.name : ''), role: role };
  }
  function parentPhoto(p) {
    if (!p) return '';
    if (p.node) {
      var ps = photosForNode(p.node.id);
      if (ps.length) return ps[0].src;
      if (GX.data && GX.data.parentPhotos && GX.data.parentPhotos[p.node.id]) return GX.data.parentPhotos[p.node.id];
    }
    if (p.text) {
      var rid = resolveNodeId(p.text);
      if (rid) {
        var ps2 = photosForNode(rid);
        if (ps2.length) return ps2[0].src;
        if (GX.data && GX.data.parentPhotos && GX.data.parentPhotos[rid]) return GX.data.parentPhotos[rid];
      }
    }
    return '';
  }
  function parCard(roleLabel, role, p) {
    var nm = p.node ? p.node.name : (p.text || '');
    if (!nm) {
      return '<div class="gx-par"><div class="ph">?</div><div class="tx"><span class="role">' + esc(roleLabel) + '</span>' +
        '<span class="nm" style="color:#A3A3A0">' + esc(L.notRecorded) + '</span></div></div>';
    }
    var img = parentPhoto(p);
    var hb = houseInfo(p.node);
    var own = p.node && GX.data && p.node.house === GX.data.house;
    var subs = [];
    if (p.node) {
      if (p.node.morph) subs.push(p.node.morph);
      if (p.node.pale) subs.push(p.node.pale);
      if (p.node.sex) subs.push(p.node.sex === 'M' ? '♂' : p.node.sex === 'F' ? '♀' : p.node.sex);
    } else {
      subs.push(p.text);
    }
    var badge = hb.text ? '<span class="hb ' + hb.cls + '">' + esc(hb.text) + '</span>' : '';
    var inner =
      '<div class="ph">' + (img ? '<img src="' + esc(img) + '" alt="' + esc(nm) + '" loading="lazy">' : '🦎') + '</div>' +
      '<div class="tx"><span class="role">' + esc(roleLabel) + '</span>' +
        '<span class="nm">' + esc(nm) + '</span>' +
        '<span class="sub">' + esc(subs.filter(Boolean).join(' · ')) + '</span>' + badge +
      '</div>';
    if (own) {
      return '<button type="button" class="gx-par" data-gxopen="' + esc(nm) + '">' + inner +
        '<span class="go">›</span></button>';
    }
    return '<div class="gx-par">' + inner + '</div>';
  }
  function renderParents(it) {
    var box = document.getElementById('edParents');
    if (!box) return;
    var sire = parentInfo(it, 'sire'), dam = parentInfo(it, 'dam');
    if (!sire.text && !dam.text && !sire.node && !dam.node) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<div class="gx-h"><b>' + esc(L.parents) + '</b><span>' + esc(L.parentsSub) + '</span></div>' +
      '<div class="gx-pars">' + parCard(L.sire, 'sire', sire) + parCard(L.dam, 'dam', dam) + '</div>';
  }
  function onParentsClick(e) {
    var b = e.target.closest('[data-gxopen]');
    if (b) openCrewByName(b.dataset.gxopen);
  }

  /* ---------- 블러드맵 버튼 ---------- */
  function renderLineageBtn(it) {
    var box = document.getElementById('edLineage');
    if (!box) return;
    var nid = resolveNodeId(it.name);
    var node = LNode(nid);
    if (!node) {
      // 가계도 없어도 부모 텍스트가 있으면 버튼을 보여 줄 수 있게 (열면 안내)
      var hasP = (it.sire || it.dam);
      if (!hasP) { box.hidden = true; box.innerHTML = ''; return; }
    }
    var sub = L.bloodmapSub;
    if (node) {
      var rel = window.CrewLineage.relatedTo(node.id, GX.data.house);
      var bits = [];
      if (rel.risk.length) bits.push((isEn ? 'risk ' : '근친 주의 ') + rel.risk.length);
      if (rel.safe.length) bits.push((isEn ? 'outcross ' : '아웃크로스 ') + rel.safe.length);
      if (bits.length) sub = L.bloodmapSub + ' · ' + bits.join(' / ');
    }
    box.hidden = false;
    box.innerHTML =
      '<button type="button" class="gx-bm" id="gxBmBtn">' +
        '<span class="ico">🧬</span>' +
        '<span class="tx"><b>' + esc(L.bloodmap) + '</b><small>' + esc(sub) + '</small></span>' +
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6l6 6-6 6"/></svg>' +
      '</button>';
    var btn = document.getElementById('gxBmBtn');
    if (btn) btn.addEventListener('click', function () { openLineage(it); });
  }

  /* ---------- 블러드맵 모달 ---------- */
  function ensureLineageDom() {
    if (document.getElementById('gxLin')) return;
    var div = document.createElement('div');
    div.innerHTML =
      '<div class="gx-lin-bg" id="gxLinBg"></div>' +
      '<div class="gx-lin" id="gxLin" role="dialog" aria-modal="true" aria-labelledby="gxLinName">' +
        '<div class="gx-lin-h">' +
          '<div style="min-width:0;flex:1"><div class="k">BLOOD MAP</div><div class="nm" id="gxLinName">—</div></div>' +
          '<button type="button" class="icon-btn" id="gxLinClose" style="color:#6B6B6B" aria-label="close">' +
            '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="gx-lin-body" id="gxLinBody"></div>' +
      '</div>' +
      '<div class="gx-lb" id="gxLb">' +
        '<div class="gx-lb-bar"><span id="gxLbName"></span><button type="button" id="gxLbClose" aria-label="close">✕</button></div>' +
        '<div class="gx-lb-wrap"><img id="gxLbImg" alt=""></div>' +
        '<div class="gx-lb-cap" id="gxLbCap"></div>' +
      '</div>';
    while (div.firstChild) document.body.appendChild(div.firstChild);
    document.getElementById('gxLinClose').addEventListener('click', closeLineage);
    document.getElementById('gxLinBg').addEventListener('click', closeLineage);
    document.getElementById('gxLbClose').addEventListener('click', closeLightbox);
    document.getElementById('gxLb').addEventListener('click', function (e) { if (e.target.id === 'gxLb') closeLightbox(); });
    document.getElementById('gxLinBody').addEventListener('click', onLineageClick);
    document.getElementById('gxLinBody').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'gxLinPick' && e.target.value) showPair(GX.linNodeId, e.target.value);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var lb = document.getElementById('gxLb');
      if (lb && lb.classList.contains('on')) { closeLightbox(); e.stopPropagation(); return; }
      var ln = document.getElementById('gxLin');
      if (ln && ln.classList.contains('on')) { closeLineage(); e.stopPropagation(); e.preventDefault(); }
    }, true);
  }
  function universeUrl(it, nid) {
    var base = (GX.data && GX.data.house === 'pm') ? 'primal' : 'gecko';
    var q = nid ? ('id=' + encodeURIComponent(nid)) : ('name=' + encodeURIComponent(it && it.name || ''));
    return 'universe/?' + q + '&base=' + base;
  }
  function univLinkHtml(it, nid) {
    return '<a class="gx-univ" href="' + esc(universeUrl(it, nid)) + '">' +
      '<span class="ico">🌌</span>' +
      '<span class="tx"><b>' + esc(nid ? L.univLink : L.univNoNode) + '</b><small>' + esc(L.univSub) + '</small></span>' +
      '<span class="arw">→</span></a>';
  }

  function openLineage(it) {
    ensureLineageDom();
    GX.linItem = it; GX.linNodeId = resolveNodeId(it.name);
    document.getElementById('gxLinName').textContent = (it.name || '') + ' · ' + L.lineageTitle;
    var body = document.getElementById('gxLinBody');
    var nid = GX.linNodeId;
    if (!nid || !LNode(nid)) {
      body.innerHTML = univLinkHtml(it, null) + '<div class="gx-empty">' + esc(L.noPedigree) + '</div>' +
        directParentsFallback(it);
      showLineageModal();
      return;
    }
    renderLineage(body, nid, univLinkHtml(it, nid));
    showLineageModal();
  }
  function showLineageModal() {
    document.getElementById('gxLinBg').classList.add('on');
    document.getElementById('gxLin').classList.add('on');
    var b = document.getElementById('gxLinBody'); if (b) b.scrollTop = 0;
  }
  function closeLineage() {
    var ln = document.getElementById('gxLin'), bg = document.getElementById('gxLinBg');
    if (ln) ln.classList.remove('on');
    if (bg) bg.classList.remove('on');
  }
  function directParentsFallback(it) {
    var sire = parentInfo(it, 'sire'), dam = parentInfo(it, 'dam');
    return '<div class="gx-pars">' + parCard(L.sire, 'sire', sire) + parCard(L.dam, 'dam', dam) + '</div>';
  }

  function nodeChip(n, extraCls) {
    if (!n) return '<span class="gx-chip none' + (extraCls ? ' ' + extraCls : '') + '">' + esc(L.notRecorded) + '</span>';
    var hb = houseInfo(n);
    return '<button type="button" class="gx-chip h-' + n.house + (extraCls ? ' ' + extraCls : '') + '" data-linnode="' + esc(n.id) + '">' +
      '<span class="nm">' + esc(n.name) + '</span>' +
      '<span class="hbt ' + hb.cls + '">' + esc(hb.text) + '</span></button>';
  }

  function renderLineage(body, nid, topHtml) {
    var CL = window.CrewLineage;
    var n = LNode(nid);
    var hb = houseInfo(n);
    var prettyP = esc(n.pale || '').replace('논페일(표기 없음)', isEn ? 'Non-pale' : '논페일').replace('논페일(미확인)', isEn ? 'Non-pale (n/a)' : '논페일(미확인)');
    var badges = '<div class="gx-badges">' +
      '<span class="bd ' + hb.cls + '">' + esc(hb.text) + '</span>' +
      '<span class="bd">' + esc(sexLabel(n.sex)) + '</span>' +
      (n.born ? '<span class="bd">' + esc(n.born) + '</span>' : '') +
      (n.morph ? '<span class="bd">' + esc(n.morph) + '</span>' : '') +
      (n.pale ? '<span class="bd pale-' + paleClass(n.paleTone) + '">' + (isEn ? 'Pale · ' : '페일 · ') + prettyP + '</span>' : '') +
      (n.breeder ? '<span class="bd">' + esc(n.breeder) + '</span>' : '') +
      '</div>';

    // 직계 3대 슬롯
    var slots = CL.ancestorSlots(nid, 3);
    var idCount = {};
    slots.forEach(function (s) { if (s.id) idCount[s.id] = (idCount[s.id] || 0) + 1; });
    var html = (topHtml || '') + badges;
    html += '<div class="gx-sec-h"><b>' + esc(L.directTree) + '</b><span class="cnt" id="gxNodeCnt"></span></div>';
    for (var g = 1; g <= 3; g++) {
      var gs = slots.filter(function (s) { return s.gen === g; });
      var gridCls = g === 1 ? 'g2' : 'g4';
      html += '<div class="gx-gen"><div class="gx-gen-l">' + esc(L.gens[g - 1]) + '</div><div class="gx-slots ' + gridCls + '">';
      gs.forEach(function (s) {
        var pn = s.id ? LNode(s.id) : null;
        var dup = s.id && idCount[s.id] > 1;
        var h = houseInfo(pn);
        var role = '<span class="rl">' + esc(L.roles[s.role] || s.role) + '</span>';
        if (!pn) {
          html += '<span class="gx-chip none">' + role + '<span class="nm">' + esc(L.notRecorded) + '</span></span>';
        } else {
          html += '<button type="button" class="gx-chip h-' + pn.house + (dup ? ' dup' : '') + '" data-linnode="' + esc(pn.id) + '">' +
            role + '<span class="nm">' + esc(pn.name) + '</span>' +
            '<span class="hbt ' + h.cls + '">' + esc(h.text) + '</span>' +
            (dup ? '<span class="dupb">' + esc(L.sharedBadge) + '</span>' : '') +
            '</button>';
        }
      });
      html += '</div></div>';
    }
    html += '<div class="gx-detail" id="gxLinDetail" hidden></div>';

    // 근친 위험 목록
    var rel = CL.relatedTo(nid, GX.data.house);
    html += '<div class="gx-sec-h"><b>' + esc(L.riskTitle) + '</b><span class="cnt">' + esc(L.riskSub) + '</span></div>';
    if (!rel.risk.length) html += '<div class="gx-empty sm">' + esc(L.noRisk) + '</div>';
    else {
      html += '<div class="gx-cands">' + rel.risk.slice(0, 12).map(function (r) { return candRow(r.node, r.an); }).join('') + '</div>';
    }
    html += '<div class="gx-sec-h"><b>' + esc(L.safeTitle) + '</b><span class="cnt">' + esc(L.safeSub) + '</span></div>';
    if (!rel.safe.length) html += '<div class="gx-empty sm">' + esc(L.noSafe) + '</div>';
    else {
      html += '<div class="gx-cands">' + rel.safe.slice(0, 4).map(function (r) { return candRow(r.node, r.an); }).join('') + '</div>';
    }

    // 직접 비교
    var opts = CL.nodes().filter(function (o) { return o.house === GX.data.house && o.id !== nid; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); });
    html += '<div class="gx-sec-h"><b>' + esc(L.pickTitle) + '</b><span class="cnt">' + esc(GX.data.self_label) + '</span></div>' +
      '<select class="gx-sel" id="gxLinPick"><option value="">' + esc(L.pickPh) + '</option>' +
      opts.map(function (o) {
        return '<option value="' + esc(o.id) + '">' + esc(o.name) + (o.sex ? ' · ' + (o.sex === 'M' ? '♂' : '♀') : '') + '</option>';
      }).join('') + '</select>' +
      '<div class="gx-pairbox" id="gxLinPair"></div>';

    html += '<p class="gx-linfoot">' + esc(footLine() ) + '</p>';
    body.innerHTML = html;
    var cnt = document.getElementById('gxNodeCnt');
    if (cnt) cnt.textContent = CL.nodes().length ? '' : '';
  }
  function footLine() {
    var meta = (GX.data && GX.data.universe && GX.data.universe.meta) || {};
    var bits = [];
    if (meta.nodes) bits.push(isEn ? (meta.nodes + ' nodes') : (meta.nodes + '노드'));
    if (meta.edges) bits.push(isEn ? (meta.edges + ' links') : (meta.edges + '연결'));
    if (meta.clusters) bits.push(isEn ? (meta.clusters + ' clusters') : (meta.clusters + '성단'));
    var date = meta.generated || '2026-12-18';
    return L.footnote + (bits.length ? ' ' + bits.join(isEn ? ' · ' : ' · ') : '') + (date ? ' (' + date + ')' : '') + '. ' + L.footnoteTail;
  }

  function candRow(o, an) {
    var t = window.CrewLineage.TIERS[an.tier];
    var h = houseInfo(o);
    var badge = isEn ? TIER_EN[an.tier].badge : t.badge;
    return '<button type="button" class="gx-cand" data-pair="' + esc(o.id) + '">' +
      '<span class="emj">' + t.emoji + '</span>' +
      '<span class="ci"><span class="c1">' + esc(o.name) + (o.sex ? ' <small>' + (o.sex === 'M' ? '♂' : '♀') + '</small>' : '') + '</span>' +
      '<span class="c2">' + esc(an.relLabel) + ' · ' + esc(h.text) + '</span></span>' +
      '<span class="sc" style="color:' + t.color + '">' + an.score + '</span></button>';
  }

  function onLineageClick(e) {
    var pairBtn = e.target.closest('[data-pair]');
    if (pairBtn) { showPair(GX.linNodeId, pairBtn.dataset.pair); return; }
    var chip = e.target.closest('[data-linnode]');
    if (chip) { showNodeDetail(chip.dataset.linnode); return; }
    var cmp = e.target.closest('[data-cmp]');
    if (cmp) { var sel = document.getElementById('gxLinPick'); if (sel) sel.value = cmp.dataset.cmp; showPair(GX.linNodeId, cmp.dataset.cmp); return; }
    var openBtn = e.target.closest('[data-opencrew]');
    if (openBtn) { openCrewByName(openBtn.dataset.opencrew); return; }
  }

  function showNodeDetail(id) {
    var n = LNode(id); if (!n) return;
    var box = document.getElementById('gxLinDetail'); if (!box) return;
    var hb = houseInfo(n);
    var CL = window.CrewLineage;
    var own = GX.data && n.house === GX.data.house;
    var extra = '';
    if (own) {
      extra = '<button type="button" class="gx-btn" data-cmp="' + esc(n.id) + '">' + esc(L.compareWith) + '</button>' +
              '<button type="button" class="gx-btn dark" data-opencrew="' + esc(n.name) + '">' + esc(L.openCrew) + '</button>';
    } else if (n.house === GX.data.other_house) {
      extra = '<div class="gx-othernote">' + esc(GX.data.other_label) + '</div>';
    }
    box.hidden = false;
    box.innerHTML =
      '<div class="gx-d-h"><b>' + esc(n.name) + '</b><span class="bd ' + hb.cls + '">' + esc(hb.text) + '</span></div>' +
      '<div class="gx-badges">' +
        '<span class="bd">' + esc(sexLabel(n.sex)) + '</span>' +
        (n.born ? '<span class="bd">' + esc(n.born) + '</span>' : '') +
        (n.morph ? '<span class="bd">' + esc(n.morph) + '</span>' : '') +
        (n.pale ? '<span class="bd">' + esc(n.pale) + '</span>' : '') +
      '</div>' +
      (n.breeder ? '<div class="gx-d-meta"><b>' + (isEn ? 'Breeder' : '브리더') + '</b> ' + esc(n.breeder) + '</div>' : '') +
      (n.memo ? '<div class="gx-d-memo">' + esc(n.memo) + '</div>' : '') +
      (extra ? '<div class="gx-d-btns">' + extra + '</div>' : '');
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function pairOtherLine(na, nb) {
    if (!GX.data) return '';
    var o = (na.house === GX.data.other_house) ? na : ((nb.house === GX.data.other_house) ? nb : null);
    if (!o) return '';
    return '<div class="gx-pair-oth">' + esc(o.name) + ' · ' + esc(GX.data.other_label) + '</div>';
  }

  function showPair(aId, bId) {
    var box = document.getElementById('gxLinPair'); if (!box) return;
    var CL = window.CrewLineage;
    var na = LNode(aId), nb = LNode(bId);
    if (!na || !nb) return;
    var an = CL.analyzePair(aId, bId); if (!an) return;
    var t = CL.TIERS[an.tier];
    var badge = isEn ? TIER_EN[an.tier].badge : t.badge;
    var desc = isEn ? TIER_EN[an.tier].desc : t.desc;
    var Fpct = (an.F * 100);
    var commons = an.commons.slice().sort(function (x, y) { return y.contrib - x.contrib; }).slice(0, 4)
      .map(function (c) { var cn = LNode(c.id); return cn ? cn.name : c.id; });
    var note = CL.pairNote(aId, bId);
    var warn = '';
    if (an.fourGen || an.stack >= 4) warn += '<div class="gx-warn">' + esc(L.warning4) + '</div>';
    if (an.sameSexNote) warn += '';
    var stackTxt = an.stack ? an.stack : 0;
    box.innerHTML =
      '<div class="gx-pair" style="--tc:' + t.color + '">' +
        '<div class="gx-pair-top">' +
          '<span class="gx-tier">' + t.emoji + ' ' + esc(badge) + '</span>' +
          '<span class="gx-sc">' + an.score + '<small> / 100</small></span>' +
        '</div>' +
        '<div class="gx-pair-nm">' + esc(na.name) + ' <i>×</i> ' + esc(nb.name) + '</div>' +
        '<div class="gx-pair-rel">' + esc(an.relLabel) + '</div>' +
        pairOtherLine(na, nb) +
        '<div class="gx-pair-grid">' +
          '<div><span class="k">' + esc(L.F) + '</span><span class="v">' + (Math.round(Fpct * 100) / 100).toFixed(2) + '%</span></div>' +
          '<div><span class="k">' + esc(L.riskIdx) + '</span><span class="v" style="color:' + t.color + '">' + an.score + ' / 100</span></div>' +
          '<div><span class="k">' + esc(L.common) + '</span><span class="v">' + esc(commons.length ? commons.join(', ') : L.none) + '</span></div>' +
          '<div><span class="k">' + esc(L.stack) + '</span><span class="v' + (an.fourGen ? ' h4' : '') + '">' + esc(stackTxt) + (isEn ? ' gen' : '세대') + '</span></div>' +
        '</div>' +
        '<div class="gx-pair-desc">' + esc(desc) + '</div>' +
        (note ? '<div class="gx-pair-note">📌 ' + esc(note) + '</div>' : '') +
        warn +
      '</div>';
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* ---------- 상세 시트 진입 시 ---------- */
  function onSheet(it) {
    GX.sheetItem = it;
    // 뒤로가기 칩
    var back = document.getElementById('edBack');
    if (back) {
      if (GX.navStack.length) {
        var prev = GX.navStack[GX.navStack.length - 1];
        back.hidden = false;
        back.innerHTML = '<button type="button" class="gx-backbtn" id="gxBackBtn">' + esc(L.back) + ' · ' + esc(prev.name || '') + '</button>';
        var bb = document.getElementById('gxBackBtn');
        if (bb) bb.addEventListener('click', function () {
          var p = GX.navStack.pop();
          if (p) { openSheet(p); var sb = document.getElementById('sheetBody'); if (sb) sb.scrollTop = 0; }
        });
      } else { back.hidden = true; back.innerHTML = ''; }
    }
    if (!GX.ready) { // 데이터 로드 전 — 로드되면 다시 그림
      var boxes = ['edPhotos', 'edSpot', 'edParents', 'edLineage'];
      boxes.forEach(function (id) { var b = document.getElementById(id); if (b) { b.hidden = true; } });
      return;
    }
    renderPhotos(it);
    renderSpot(it);
    // 부모 정보가 있으면 기본정보 kv의 부개체·모개체 중복 행은 숨긴다
    if (document.getElementById('edParents')) {
      var hasParents = (parentInfo(it, 'sire').node || parentInfo(it, 'sire').text || parentInfo(it, 'dam').node || parentInfo(it, 'dam').text);
      if (hasParents) {
        var dts = document.querySelectorAll('#sheetKV dt');
        for (var i = 0; i < dts.length; i++) {
          var lab = dts[i].textContent;
          if (lab === '부개체' || lab === '모개체' || lab === 'Sire' || lab === 'Dam') {
            if (dts[i].nextElementSibling) dts[i].nextElementSibling.remove();
            dts[i].remove();
          }
        }
      }
    }
    renderParents(it);
    renderLineageBtn(it);
  }

  /* ---------- 초기화 ---------- */
  function indexSpots(doc) {
    GX.spots = (doc && doc.profiles) || {};
    GX.spotKeys = {};
    /* 점수 체계 감지: 2026-12-20 부터 20점 만점 저장본(값 ≤ 20 또는 score_scale / *_100 필드) 지원 */
    var is20 = false, maxSc = 0;
    if (doc && typeof doc.score_scale === 'string' && doc.score_scale.indexOf('20') >= 0) is20 = true;
    Object.keys(GX.spots).forEach(function (id) {
      var p = GX.spots[id];
      if (p.current_score_100 != null || p.potential_score_100 != null || p.current_score_20 != null) is20 = true;
      [p.current_score, p.potential_score].forEach(function (v) {
        var n = Number(v);
        if (v !== null && v !== undefined && v !== '' && isFinite(n) && n > maxSc) maxSc = n;
      });
      GX.spotKeys[String(id).toUpperCase()] = p;
      (p.aliases || []).forEach(function (a) {
        var k = norm(a); if (k) GX.spotKeys[k] = p;
        var nid = resolveNodeId(a); if (nid) GX.spotKeys[nid.toUpperCase()] = p;
      });
    });
    if (!is20 && maxSc > 0 && maxSc <= 20.5) is20 = true;
    GX.spotIs20 = is20;
  }

  /* 내부 전용 예상 가치·내부 코멘트 병합 — 크루 전용 assets/crew_valuations.json (공개 JSON과 분리, 2026-12-20) */
  function applyValuations(doc) {
    if (!doc || !doc.profiles) return;
    Object.keys(doc.profiles).forEach(function (id) {
      var v = doc.profiles[id] || {};
      var p = GX.spots[id] || GX.spotKeys[String(id).toUpperCase()];
      if (!p) return;
      if (v.value_estimate) p.value_estimate = v.value_estimate;
      if (v.internal_comment) p.internal_comment = v.internal_comment;
      if (v.internal_comment_at) p.internal_comment_at = v.internal_comment_at;
    });
  }

  function boot() {
    ensureLineageDom();
    var dEl = document.getElementById('edParents');
    if (dEl) dEl.addEventListener('click', onParentsClick);
    Promise.all([
      fetch('../assets/crew_data.json?v=20261220d').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch('../assets/spot_profiles.json?v=20261220g').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      fetch('../assets/crew_valuations.json?v=20261220a').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (arr) {
      GX.data = arr[0];
      if (GX.data) {
        try { document.documentElement.setAttribute('data-gx-house', GX.data.house || 'ged'); } catch (e) {}
      }
      if (GX.data && GX.data.universe && window.CrewLineage) window.CrewLineage.init(GX.data.universe);
      indexSpots(arr[1]);
      applyValuations(arr[2]);
      GX.ready = true;
      if (typeof window.renderCards === 'function' && typeof state !== 'undefined' && state.items && state.items.length) { try { window.renderCards(); } catch (e) {} }
      if (typeof state !== 'undefined' && state.editing && document.getElementById('sheet').classList.contains('on')) {
        onSheet(state.editing);
      }
    });
    // closeSheet 호출 시 네비 스택 초기화
    if (typeof window.closeSheet === 'function') {
      var origClose = window.closeSheet;
      window.closeSheet = function () {
        GX.navStack.length = 0;
        closeLineage(); closeLightbox();
        return origClose.apply(this, arguments);
      };
    }
  }

  window.GX = {
    onSheet: onSheet, openLineage: openLineage, closeLineage: closeLineage, valueLineFor: valueLineFor,
    openCrewByName: openCrewByName, _state: GX
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
