/* 크루 포털 — 혈통·근친(블러드맵) 엔진
   work/gecko-universe 통합 가계도(135노드·167연결)의 Wright 근친계수·위험지수 계산을
   그대로 가져와 /crew/ 개체 상세 모달 안에서 쓴다. (DOM 의존 없음) */
(function () {
  'use strict';
  var D = null, N = {}, NODES = [], EDGES = [];
  var ancCache = {}, pathsCache = {}, kinCache = {}, Fcache = {}, runCache = {};

  var TIERS = [
    { key: 'green',  color: '#22c55e', emoji: '🟢', badge: '안전', range: '0–25',   short: '안전 · 아웃크로스',
      desc: '공통 조상 없음 — 안전한 아웃크로스' },
    { key: 'yellow', color: '#eab308', emoji: '🟡', badge: '관찰', range: '26–50',  short: '관찰 · 원거리 혈연',
      desc: '원거리 혈연 / 약한 라인브리딩 — 1회성 가능, 다음 세대 아웃크로스 권장' },
    { key: 'orange', color: '#f97316', emoji: '🟠', badge: '주의', range: '51–79',  short: '주의 · 2세대권',
      desc: '반형매·삼촌/조카·사촌급 — 다음 세대 아웃크로스 필수' },
    { key: 'red',    color: '#ef4444', emoji: '🔴', badge: '위험', range: '80–100', short: '위험 · 3~4세대 누적',
      desc: '직계·전형매·3~4세대 누적 — 생식능력 상실 위험, 교배 중단 권고' }
  ];
  function tierOf(score) { return score <= 25 ? 0 : score <= 50 ? 1 : score <= 79 ? 2 : 3; }

  function init(universe) {
    D = universe || {};
    NODES = D.nodes || [];
    EDGES = D.edges || [];
    N = {}; ancCache = {}; pathsCache = {}; kinCache = {}; Fcache = {}; runCache = {};
    NODES.forEach(function (n) { N[n.id] = n; });
  }
  function nodes() { return NODES; }
  function node(id) { return N[id] || null; }
  function pairNote(a, b) {
    var k = a < b ? a + '|' + b : b + '|' + a;
    return (D && D.pairNotes) ? (D.pairNotes[k] || '') : '';
  }

  function getAnc(id) {
    if (ancCache[id]) return ancCache[id];
    var res = {}; res[id] = [1];
    var n = N[id];
    if (!n) { ancCache[id] = res; return res; }
    var ps = [];
    if (n.sire) ps.push(n.sire);
    if (n.dam) ps.push(n.dam);
    ps.forEach(function (p) {
      if (!N[p]) return;
      var pa = getAnc(p);
      for (var aid in pa) {
        var sh = [0].concat(pa[aid]);
        if (!res[aid]) res[aid] = sh;
        else {
          var cur = res[aid];
          for (var i = 0; i < sh.length; i++) cur[i] = (cur[i] || 0) + sh[i];
        }
      }
    });
    ancCache[id] = res;
    return res;
  }
  function firstLen(arr) { if (!arr) return null; for (var i = 0; i < arr.length; i++) if (arr[i] > 0) return i; return null; }

  function pathsUp(from, target) {
    var key = from + '|' + target;
    if (key in pathsCache) return pathsCache[key];
    var res = [];
    if (from === target) res.push([from]);
    else {
      var anc = getAnc(from);
      if (target in anc) {
        var n = N[from];
        if (n) {
          var ps = [];
          if (n.sire) ps.push(n.sire);
          if (n.dam) ps.push(n.dam);
          for (var i = 0; i < ps.length; i++) {
            var sub = pathsUp(ps[i], target);
            for (var j = 0; j < sub.length; j++) res.push([from].concat(sub[j]));
          }
        }
      }
    }
    pathsCache[key] = res;
    return res;
  }
  function disjointPaths(pa, pb) {
    var s = new Set();
    for (var i = 0; i < pa.length - 1; i++) s.add(pa[i]);
    for (var j = 0; j < pb.length - 1; j++) if (s.has(pb[j])) return false;
    return true;
  }
  function F_of(id) {
    if (id in Fcache) return Fcache[id];
    var n = N[id];
    if (!n || !n.sire || !n.dam) return (Fcache[id] = 0);
    return (Fcache[id] = kinship(n.sire, n.dam).F);
  }
  function kinship(a, b) {
    var key = a < b ? a + '|' + b : b + '|' + a;
    if (key in kinCache) return kinCache[key];
    var A = getAnc(a), B = getAnc(b);
    var commons = [];
    var F = 0;
    for (var cid in A) {
      if (!B[cid]) continue;
      var pa = pathsUp(a, cid), pb = pathsUp(b, cid);
      var contrib = 0, pairs = 0, minA = null, minB = null;
      if (pa.length && pb.length) {
        for (var i = 0; i < pa.length; i++) {
          for (var j = 0; j < pb.length; j++) {
            var xa = pa[i], xb = pb[j];
            if (!disjointPaths(xa, xb)) continue;
            var la = xa.length - 1, lb = xb.length - 1;
            contrib += Math.pow(0.5, la + lb + 1) * (1 + F_of(cid));
            pairs++;
            if (minA === null || la < minA) minA = la;
            if (minB === null || lb < minB) minB = lb;
          }
        }
      }
      if (contrib > 0) {
        F += contrib;
        commons.push({ id: cid, pA: minA, pB: minB, contrib: contrib });
      }
    }
    kinCache[key] = { F: F, commons: commons };
    return kinCache[key];
  }
  function ancRun(id) {
    if (id in runCache) return runCache[id];
    var f = F_of(id);
    if (f < 1e-9) return (runCache[id] = 0);
    var n = N[id];
    var r = 1 + Math.max(n && n.sire ? ancRun(n.sire) : 0, n && n.dam ? ancRun(n.dam) : 0);
    return (runCache[id] = r);
  }

  function parentEdgesOf(id) { return EDGES.filter(function (e) { return e.d === id && e.kind !== 'line'; }); }
  function findPathUp(from, target) {
    if (from === target) return { nodes: [from], edges: [] };
    var q = [from]; var prev = {}; prev[from] = null;
    while (q.length) {
      var cur = q.shift();
      var pe = parentEdgesOf(cur);
      for (var i = 0; i < pe.length; i++) {
        var e = pe[i];
        if (!(e.s in prev)) {
          prev[e.s] = { p: cur, e: e };
          if (e.s === target) {
            var nodes = [target]; var edges = []; var x = e.s;
            while (prev[x]) { var st = prev[x]; edges.push(st.e.s + '>' + st.e.d); nodes.push(st.p); x = st.p; }
            return { nodes: nodes, edges: edges };
          }
          q.push(e.s);
        }
      }
    }
    return null;
  }

  function analyzePair(aId, bId) {
    if (aId === bId) return null;
    if (!N[aId] || !N[bId]) return null;
    var A = getAnc(aId), B = getAnc(bId);
    var kin = kinship(aId, bId);
    var commons = kin.commons;
    var F = kin.F;
    var direct = null;
    if (B[aId]) direct = { anc: aId, desc: bId, d: firstLen(B[aId]) };
    else if (A[bId]) direct = { anc: bId, desc: aId, d: firstLen(A[bId]) };

    var na = N[aId], nb = N[bId];
    var genDepth = 0, bestPair = null;
    if (commons.length) {
      genDepth = Math.min.apply(null, commons.map(function (c) { return Math.max(c.pA, c.pB) + 1; }));
      commons.forEach(function (c) {
        var pr = [c.pA, c.pB].sort(function (x, y) { return x - y; });
        var sc = pr[0] * 100 + pr[1];
        if (!bestPair || sc < bestPair.sc) bestPair = { pr: pr, sc: sc };
      });
    }
    var relType = 'none', relLabel = '공통 조상 없음';
    if (direct) {
      relType = 'direct';
      var d = direct.d;
      relLabel = d === 1 ? '직계 1세대 · 부모×자식' : d === 2 ? '직계 2세대 · 조부모×손자' : d === 3 ? '직계 3세대 · 증조×증손' : '직계 ' + d + '세대 · 고조 이상';
    } else if (commons.length) {
      var sameSire = na.sire && na.sire === nb.sire;
      var sameDam = na.dam && na.dam === nb.dam;
      var shareParent = (na.sire && (na.sire === nb.sire || na.sire === nb.dam)) || (na.dam && (na.dam === nb.sire || na.dam === nb.dam));
      if (sameSire && sameDam) { relType = 'fullsib'; relLabel = '전형매(동배)'; }
      else if (shareParent) { relType = 'halfsib'; relLabel = '반형매'; }
      else if (bestPair.pr[0] === 1 && bestPair.pr[1] === 1) { relType = 'close'; relLabel = '근형매급 · 부모 1세대 공유'; }
      else if (bestPair.pr[0] === 1 && bestPair.pr[1] === 2) { relType = 'uncle'; relLabel = '삼촌·조카 (숙부/조카)'; }
      else if (bestPair.pr[0] === 1 && bestPair.pr[1] === 3) { relType = 'uncle-far'; relLabel = '큰삼촌·조카급 (한 세대 차)'; }
      else if (bestPair.pr[0] === 1) { relType = 'uncle-far'; relLabel = '삼촌·조카 (먼 세대)'; }
      else if (bestPair.pr[0] === 2 && bestPair.pr[1] === 2) { relType = 'cousin'; relLabel = '사촌 (first cousins)'; }
      else if (bestPair.pr[0] === 2 && bestPair.pr[1] === 3) { relType = 'distant'; relLabel = '사촌의 자녀급 (먼 방계)'; }
      else if (bestPair.pr[0] === 2) { relType = 'distant'; relLabel = '먼 사촌 (사촌 이상)'; }
      else if (bestPair.pr[0] === 3 && bestPair.pr[1] === 3) { relType = 'distant'; relLabel = '이종사촌 (second cousins)'; }
      else { relType = 'distant'; relLabel = '방계 · 공통조상 ' + genDepth + '세대'; }
    }

    var runA = ancRun(aId), runB = ancRun(bId);
    var maxCommonRun = commons.length ? Math.max.apply(null, commons.map(function (c) { return ancRun(c.id); })) : 0;
    var score = 0, stack = 0, fourGen = false;
    if (direct) {
      var dd = direct.d;
      stack = dd + Math.max(runA, runB, maxCommonRun);
      if (dd === 1) score = 96;
      else if (dd === 2) score = 86;
      else if (dd === 3) score = stack >= 4 ? 93 : 72;
      else score = Math.min(100, 92 + Math.floor((dd - 4) * 1.5));
      fourGen = dd >= 4 || stack >= 4;
      score = Math.max(0, Math.min(100, score));
    } else if (commons.length) {
      var Fterm = 100 * Math.pow(Math.min(Math.max(F, 0), 0.5) / 0.25, 0.55);
      var genBonus = genDepth === 2 ? 12 : genDepth === 3 ? 10 : genDepth === 4 ? 5 : 2;
      var cntBonus = commons.length >= 3 ? 6 : commons.length === 2 ? 4 : 0;
      var closeBonus = bestPair && bestPair.pr[0] === 1 ? 5 : 0;
      stack = 1 + Math.max(runA, runB, maxCommonRun);
      var runBonus = Math.min(15, 7 * Math.max(0, stack - 2));
      var base = 0.82 * Fterm + genBonus + cntBonus + closeBonus + runBonus;
      fourGen = stack >= 4;
      score = Math.max(26, Math.round(base));
      score = Math.min(fourGen ? 100 : 96, score);
      if (fourGen) score = Math.max(score, 92);
    }
    var tier = tierOf(score);
    var pathNodes = new Set([aId, bId]);
    if (commons.length) {
      var minSum = Math.min.apply(null, commons.map(function (c) { return c.pA + c.pB; }));
      commons.filter(function (c) { return c.pA + c.pB === minSum; }).forEach(function (c) {
        [aId, bId].forEach(function (x) {
          var r = findPathUp(x, c.id);
          if (r) r.nodes.forEach(function (id) { pathNodes.add(id); });
        });
      });
    }
    return {
      a: aId, b: bId, F: F, commons: commons, sharedCount: commons.length, genDepth: genDepth,
      direct: direct, relType: relType, relLabel: relLabel, score: score, tier: tier,
      stack: stack, fourGen: fourGen, pathNodes: pathNodes, bestPair: bestPair
    };
  }

  /* 직계 3대 슬롯: [{gen, role, id, childId}...] — gen1 은 부모 2, gen2 4, gen3 8 */
  function ancestorSlots(rootId, depth) {
    depth = depth || 3;
    var out = [];
    var level = [{ id: rootId, slot: rootId }];
    for (var g = 1; g <= depth; g++) {
      var next = [];
      for (var i = 0; i < level.length; i++) {
        var cur = level[i];
        var n = N[cur.id];
        ['sire', 'dam'].forEach(function (role) {
          var pid = n ? (n[role] || '') : '';
          out.push({ gen: g, role: role, id: pid || null, childId: cur.id, idx: i });
          next.push({ id: pid || null, slot: (pid || ('none_' + g + '_' + i)) });
        });
      }
      level = next;
    }
    return out;
  }

  /* 같은 업체 개체와의 근친 위험 목록 — 근친 주의는 타 브리더(다른 업체) 개체도 포함해 표시 */
  function relatedTo(id, ownHouse) {
    var me = N[id]; if (!me) return { risk: [], safe: [] };
    var risk = [], safe = [];
    NODES.forEach(function (o) {
      if (o.id === id) return;
      var an = analyzePair(id, o.id);
      if (!an) return;
      var sameSex = me.sex && o.sex && me.sex === o.sex;
      if (an.score >= 26) risk.push({ node: o, an: an, sameSex: !!sameSex });
      else if (an.score === 0 && o.house === ownHouse && !sameSex) safe.push({ node: o, an: an });
    });
    risk.sort(function (a, b) {
      if (b.an.score !== a.an.score) return b.an.score - a.an.score;
      var ao = a.node.house === ownHouse ? 0 : 1, bo = b.node.house === ownHouse ? 0 : 1;
      return ao - bo;
    });
    safe.sort(function (a, b) { return ((b.node.spot && b.node.spot.cur) || 0) - ((a.node.spot && a.node.spot.cur) || 0); });
    return { risk: risk, safe: safe };
  }

  window.CrewLineage = {
    init: init, nodes: nodes, node: node, tierOf: tierOf, TIERS: TIERS,
    getAnc: getAnc, kinship: kinship, analyzePair: analyzePair,
    ancestorSlots: ancestorSlots, relatedTo: relatedTo, pairNote: pairNote
  };
})();
