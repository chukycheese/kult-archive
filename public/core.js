/* kult-archive — 공용 로직 (브라우저 + Node 테스트 공용) */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.ArchiveCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var LEVEL_ORDER = ["이단", "이단성", "예의주시", "참여자제", "미규정"];
  var CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
  var CHO_SET = {};
  CHO.forEach(function (c) { CHO_SET[c] = true; });

  function chosung(text) {
    var out = "";
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0xac00 && code <= 0xd7a3) {
        out += CHO[Math.floor((code - 0xac00) / 588)];
      } else {
        out += text.charAt(i);
      }
    }
    return out;
  }

  function isChosungQuery(q) {
    var s = String(q || "").replace(/\s+/g, "");
    if (!s) return false;
    for (var i = 0; i < s.length; i++) {
      if (!CHO_SET[s.charAt(i)]) return false;
    }
    return true;
  }

  function norm(value) {
    return String(value == null ? "" : value).toLowerCase().replace(/\s+/g, " ").trim();
  }

  function searchHaystack(item) {
    var parts = [item.name, item.short, item.founder, item.hq, item.summary];
    if (Array.isArray(item.aliases)) parts = parts.concat(item.aliases);
    if (Array.isArray(item.doctrine)) parts = parts.concat(item.doctrine);
    if (Array.isArray(item.denomRulings)) {
      item.denomRulings.forEach(function (r) { parts.push(r.body, r.level, r.note); });
    }
    if (Array.isArray(item.catholicRulings)) {
      item.catholicRulings.forEach(function (r) { parts.push(r.body, r.kind, r.note); });
    }
    if (Array.isArray(item.experts)) {
      item.experts.forEach(function (e) { parts.push(e.who, e.text); });
    }
    if (Array.isArray(item.cases)) {
      item.cases.forEach(function (c) { parts.push(c.title, c.result); });
    }
    if (item.streamName) parts.push(item.streamName);
    return parts.filter(Boolean).join(" ");
  }

  function matchesQuery(item, rawQuery) {
    var query = norm(rawQuery);
    if (!query) return true;
    var hay = norm(searchHaystack(item));
    var choHay = chosung(hay);
    var terms = query.split(" ");
    return terms.every(function (term) {
      if (!term) return true;
      if (isChosungQuery(term)) return choHay.indexOf(term) !== -1;
      if (hay.indexOf(term) !== -1) return true;
      return chosung(term) !== term && choHay.indexOf(chosung(term)) !== -1;
    });
  }

  /* 검색 정렬: 이름·별칭에 직접 닿는 결과 → 본문 직접 일치 → 초성만 일치 순. */
  function searchRelevance(item, rawQuery) {
    var query = norm(rawQuery);
    if (!query) return 0;
    var hay = norm(searchHaystack(item));
    var nameHay = norm([item.name, item.short].concat(item.aliases || []).join(" "));
    var terms = query.split(" ").filter(Boolean);
    var direct = terms.every(function (t) { return hay.indexOf(t) !== -1; });
    if (!direct) return 1;
    return terms.every(function (t) { return nameHay.indexOf(t) !== -1; }) ? 3 : 2;
  }

  function levelRank(level) {
    var i = LEVEL_ORDER.indexOf(level);
    return i === -1 ? LEVEL_ORDER.length : i;
  }

  function topLevel(item) {
    var rulings = Array.isArray(item.denomRulings) ? item.denomRulings : [];
    if (!rulings.length) return "미규정";
    var best = "미규정";
    rulings.forEach(function (r) {
      if (levelRank(r.level) < levelRank(best)) best = r.level;
    });
    return best;
  }

  /* 사건 상태는 문자열을 보고 '진행 중'을 추측하지 않고, 사건마다 적힌 open(현재 재판이 진행 중인가)으로 판정한다.
     1심 선고는 '확정'도 '재판 중'도 아닌 별도 단계로 두고, 항소·확정 여부는 사건 note에 적는다.
     state는 형사판결·수사의 단계(수사·진행중·1심·항소심·확정·불기소·공소기각)만 쓴다(#49). */
  function courtState(item) {
    var cases = Array.isArray(item.cases) ? item.cases : [];
    var hasFinal = cases.some(function (c) { return c.state === "확정"; });
    var hasPending = cases.some(function (c) { return c.open === true; });
    var hasFirstInstance = cases.some(function (c) { return c.state === "1심"; });
    var hasCleared = cases.some(function (c) { return c.state === "불기소" || c.state === "공소기각"; });
    var label = hasPending ? "재판 중"
      : hasFirstInstance ? "1심 선고"
      : hasFinal ? "확정 판결"
      : hasCleared ? "불기소·공소기각" : "형사 기록 없음";
    /* 단체별 표시 문구를 데이터에 적힌 경우 그 문구를 우선한다 (예: 확정과 재판 중이 함께 있는 사건 항목). */
    if (item && typeof item.courtLabel === "string" && item.courtLabel) label = item.courtLabel;
    return { hasFinal: hasFinal, hasPending: hasPending, hasFirstInstance: hasFirstInstance, hasCleared: hasCleared, label: label };
  }

  function traditionOf(item) {
    return item && item.tradition ? item.tradition : "기독교";
  }

  /* 천주교 교구 교령·공문은 개신교 교단 결의(denomRulings)와 별도로 다룬다. */
  function catholicRulingsOf(item) {
    return item && Array.isArray(item.catholicRulings) ? item.catholicRulings : [];
  }

  function hasCatholicRulings(item) {
    return catholicRulingsOf(item).length > 0;
  }

  function filterItems(items, options) {
    var opts = options || {};
    var list = items.filter(function (item) {
      if (opts.stream && opts.stream !== "all" && item.stream !== opts.stream) return false;
      if (opts.tradition && opts.tradition !== "all" && traditionOf(item) !== opts.tradition) return false;
      // 교단 규정 수위는 기독교계 교단의 결의에만 적용된다. 비기독교 신흥종교와 천주교 교령·공문 사례는 이 필터에서 제외한다.
      if (opts.level && opts.level !== "all" && (traditionOf(item) !== "기독교" || hasCatholicRulings(item) || topLevel(item) !== opts.level)) return false;
      if (opts.court && opts.court !== "all") {
        var st = courtState(item);
        if (opts.court === "final" && !st.hasFinal) return false;
        if (opts.court === "first" && !st.hasFirstInstance) return false;
        if (opts.court === "pending" && !st.hasPending) return false;
        if (opts.court === "clear" && (st.hasFinal || st.hasPending || st.hasFirstInstance)) return false;
      }
      if (opts.q && !matchesQuery(item, opts.q)) return false;
      return true;
    });
    if (opts.q && norm(opts.q)) {
      list = list.map(function (item, i) { return { item: item, i: i, r: searchRelevance(item, opts.q) }; })
        .sort(function (a, b) { return b.r - a.r || a.i - b.i; })
        .map(function (x) { return x.item; });
    }
    return list;
  }

  function formatDate(value) {
    if (!value) return "";
    var m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      if (m[2] === "00" || m[3] === "00") return m[1] + "년";
      return m[1] + ". " + Number(m[2]) + ". " + Number(m[3]) + ".";
    }
    /* 월까지만 확인된 기록은 00 자리표시 없이 'YYYY-MM'으로 적는다. */
    var ym = String(value).match(/^(\d{4})-(\d{2})$/);
    if (ym) return ym[1] + "년 " + Number(ym[2]) + "월";
    var y = String(value).match(/^(\d{4})$/);
    if (y) return y[1] + "년";
    return String(value);
  }

  function sortByDateDesc(list) {
    return list.slice().sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
  }

  /* ---------- 계보도 레이아웃 ---------- */
  function layoutLineage(lineage) {
    var NODE_W = 180, NODE_H = 56, COL_GAP = 206, ROW_GAP = 76, PAD_X = 24, TOP = 84;
    var nodes = (lineage && lineage.nodes) || [];
    var cols = [];
    nodes.forEach(function (n) { if (cols.indexOf(n.col) === -1) cols.push(n.col); });
    cols.sort(function (a, b) { return a - b; });
    var colIndex = {};
    cols.forEach(function (c, i) { colIndex[c] = i; });
    var maxRow = 0;
    nodes.forEach(function (n) { if (n.row > maxRow) maxRow = n.row; });
    var width = PAD_X * 2 + (cols.length - 1) * COL_GAP + NODE_W;
    var height = TOP + maxRow * ROW_GAP + NODE_H + 16;

    var placed = nodes.map(function (n) {
      return {
        id: n.id,
        node: n,
        x: PAD_X + colIndex[n.col] * COL_GAP,
        y: TOP + n.row * ROW_GAP,
        w: NODE_W,
        h: NODE_H
      };
    });
    var byId = {};
    placed.forEach(function (p) { byId[p.id] = p; });

    var links = ((lineage && lineage.links) || [])
      .map(function (l) {
        var a = byId[l.from], b = byId[l.to];
        if (!a || !b) return null;
        return { link: l, from: a, to: b, d: linkPath(a, b) };
      })
      .filter(Boolean);

    var headers = cols.map(function (c, i) {
      return { col: c, x: PAD_X + i * COL_GAP, label: colLabel(c) };
    });

    return { width: width, height: height, nodes: placed, links: links, headers: headers, byId: byId };
  }

  function linkPath(a, b) {
    var ay = a.y + a.h / 2, by = b.y + b.h / 2;
    if (Math.abs(a.x - b.x) < 12) {
      // 같은 열: 열 왼쪽으로 빠져나와 세로로 잇는다
      var out = 22 + Math.abs(by - ay) * 0.06;
      return "M" + a.x + "," + ay + " C" + (a.x - out) + "," + ay + " " + (b.x - out) + "," + by + " " + b.x + "," + by;
    }
    var ax = a.x + a.w, bx = b.x;
    if (bx < ax) {
      // 뒤로 가는 연결: 위쪽으로 크게 우회
      var lift = Math.min(a.y, b.y) - 40;
      return "M" + a.x + "," + ay + " C" + (a.x - 80) + "," + lift + " " + (b.x + b.w + 80) + "," + lift + " " + (b.x + b.w) + "," + by;
    }
    var dx = Math.max(8, (bx - ax) * 0.5);
    return "M" + ax + "," + ay + " C" + (ax + dx) + "," + ay + " " + (bx - dx) + "," + by + " " + bx + "," + by;
  }

  function colLabel(col) {
    var map = {
      "-2": "해외 기원 (19~20세기)",
      "-1": "배경 · 19세기",
      "0": "1세대 · 1910~30년대",
      "1": "2세대 · 1940년대",
      "2": "3세대 · 1950~60년대",
      "3": "1980~90년대 · 이후",
      "4": "2000년대 이후",
      "5": "비기독교 신흥종교"
    };
    return map[String(col)] || "";
  }

  /* ---------- 교단 매트릭스 ---------- */
  function buildMatrix(items, bodies) {
    var rows = items.map(function (item) {
      var map = {};
      (item.denomRulings || []).forEach(function (r) {
        var prev = map[r.body];
        if (!prev || levelRank(r.level) < levelRank(prev.level)) map[r.body] = r;
      });
      return { item: item, cells: map };
    });
    return { bodies: bodies.slice(), rows: rows };
  }

  function countRulings(items) {
    var n = 0;
    items.forEach(function (i) { n += (i.denomRulings || []).length; });
    return n;
  }

  function countCases(items) {
    var n = 0;
    items.forEach(function (i) { n += (i.cases || []).length; });
    return n;
  }

  /* ---------- 거점 지도 ---------- */
  function projectPoint(transform, lon, lat) {
    var t = transform || { a: 1, b: 0, c: -1, d: 90 };
    return { x: t.a * lon + t.b, y: t.c * lat + t.d };
  }

  /* 대한민국 본토·제주·울릉/독도 범위. 이 밖의 좌표는 데이터 오류로 본다. */
  function inKorea(lon, lat) {
    return typeof lon === "number" && typeof lat === "number" &&
      lon >= 124.4 && lon <= 131.1 && lat >= 33.0 && lat <= 38.7;
  }

  /* 화면 좌표에서 minDist 이내의 점을 하나의 묶음으로 모은다(결정적 순서). */
  function clusterPoints(points, minDist) {
    var out = [];
    (points || []).forEach(function (p) {
      for (var i = 0; i < out.length; i++) {
        var cl = out[i];
        var dx = p.x - cl.x, dy = p.y - cl.y;
        if (Math.sqrt(dx * dx + dy * dy) <= minDist) {
          var n = cl.items.length;
          cl.x = (cl.x * n + p.x) / (n + 1);
          cl.y = (cl.y * n + p.y) / (n + 1);
          cl.items.push(p);
          return;
        }
      }
      out.push({ x: p.x, y: p.y, items: [p] });
    });
    return out;
  }

  function filterLocations(features, orgLookup, options) {
    var opts = options || {};
    return (features || []).filter(function (f) {
      var org = orgLookup[f.properties.orgId];
      if (!org) return false;
      if (opts.stream && opts.stream !== "all" && org.stream !== opts.stream) return false;
      if (opts.tradition && opts.tradition !== "all" && traditionOf(org) !== opts.tradition) return false;
      if (opts.kind && opts.kind !== "all" && f.properties.kind !== opts.kind) return false;
      return true;
    });
  }

  function csvCell(value) {
    var s = String(value == null ? "" : value);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function locationsToCsv(collection) {
    var cols = ["id", "name", "orgId", "kind", "status", "region", "address", "precision",
      "lat", "lon", "basis", "source_outlet", "source_title", "source_url", "note", "updated"];
    var rows = [cols.join(",")];
    ((collection && collection.features) || []).forEach(function (f) {
      var p = f.properties || {};
      var s0 = (p.sources && p.sources[0]) || {};
      var coords = (f.geometry && f.geometry.coordinates) || [];
      rows.push([p.id, p.name, p.orgId, p.kind, p.status, p.region, p.address, p.precision,
        coords[1], coords[0], p.basis, s0.outlet, s0.title, s0.url, p.note, p.updated].map(csvCell).join(","));
    });
    return rows.join("\n") + "\n";
  }

  /* ---------- 위장·유관 도감 ---------- */
  function matchesText(haystack, rawQuery) {
    var query = norm(rawQuery);
    if (!query) return true;
    var hay = norm(haystack);
    var choHay = chosung(hay);
    return query.split(" ").every(function (term) {
      if (!term) return true;
      if (isChosungQuery(term)) return choHay.indexOf(term) !== -1;
      if (hay.indexOf(term) !== -1) return true;
      return chosung(term) !== term && choHay.indexOf(chosung(term)) !== -1;
    });
  }

  function frontChannelsOf(group) {
    return (group && group.tactics && Array.isArray(group.tactics.channels)) ? group.tactics.channels : [];
  }

  function frontChannelCounts(groups) {
    var counts = {};
    (groups || []).forEach(function (g) {
      frontChannelsOf(g).forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    });
    return counts;
  }

  /* 창구별 기관 수와 예시 이름 — 포교 수법 탭의 '부록 기관 창구' 블록에 쓴다. */
  function frontChannelSummary(fronts, limit) {
    var meta = (fronts && fronts.tacticsMeta) || {};
    var groups = (fronts && fronts.groups) || [];
    var counts = frontChannelCounts(groups);
    var cap = limit || 3;
    return (meta.channels || []).map(function (c) {
      return {
        id: c.id,
        label: c.label,
        icon: c.icon,
        desc: c.desc,
        count: counts[c.id] || 0,
        examples: groups.filter(function (g) { return frontChannelsOf(g).indexOf(c.id) !== -1; })
          .slice(0, cap).map(function (g) { return g.name; })
      };
    });
  }

  function frontTacticsCoverage(fronts) {
    var groups = (fronts && fronts.groups) || [];
    var withTactics = groups.filter(function (g) { return g.tactics && g.tactics.intro; });
    var channels = frontChannelCounts(groups);
    return {
      total: groups.length,
      covered: withTactics.length,
      channelsUsed: Object.keys(channels).length
    };
  }

  function frontTacticsOf(fronts, id) {
    var groups = (fronts && fronts.groups) || [];
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].id === id) return { group: groups[i], tactics: groups[i].tactics || null };
    }
    return null;
  }

  function frontHaystack(group, org) {
    var parts = [group.name, group.nameEn, group.surface, group.link, group.certainty];
    if (Array.isArray(group.aliases)) parts = parts.concat(group.aliases);
    if (Array.isArray(group.signals)) parts = parts.concat(group.signals);
    if (org) {
      parts.push(org.name, org.short);
      if (Array.isArray(org.aliases)) parts = parts.concat(org.aliases);
    }
    return parts.filter(Boolean).join(" ");
  }

  function frontRelevance(group, org, rawQuery) {
    var query = norm(rawQuery);
    if (!query) return 0;
    var hay = norm(frontHaystack(group, org));
    var nameHay = norm([group.name, group.nameEn].concat(group.aliases || []).join(" "));
    var orgHay = org ? norm([org.name, org.short].join(" ")) : "";
    var terms = query.split(" ").filter(Boolean);
    var direct = terms.every(function (t) { return hay.indexOf(t) !== -1; });
    if (!direct) return 1;
    if (terms.every(function (t) { return nameHay.indexOf(t) !== -1; })) return 3;
    if (orgHay && terms.every(function (t) { return orgHay.indexOf(t) !== -1; })) return 2.5;
    return 2;
  }

  /* 분야·모체·관계 유형으로 거르고, 검색어가 있으면 이름 → 모체 → 본문 순으로 정렬한다. */
  function filterFrontGroups(groups, options) {
    var opts = options || {};
    var lookup = opts.orgLookup || {};
    var list = (groups || []).filter(function (g) {
      if (opts.field && opts.field !== "all" && g.field !== opts.field) return false;
      if (opts.org && opts.org !== "all" && g.orgId !== opts.org) return false;
      if (opts.link && opts.link !== "all" && g.relation !== opts.link) return false;
      if (opts.channel && opts.channel !== "all" && frontChannelsOf(g).indexOf(opts.channel) === -1) return false;
      if (opts.q && !matchesText(frontHaystack(g, lookup[g.orgId]), opts.q)) return false;
      return true;
    });
    if (opts.q && norm(opts.q)) {
      list = list.map(function (g, i) {
        return { g: g, i: i, r: frontRelevance(g, lookup[g.orgId], opts.q) };
      }).sort(function (a, b) { return b.r - a.r || a.i - b.i; }).map(function (x) { return x.g; });
    }
    return list;
  }

  function allSources(items) {
    var seen = {};
    var out = [];
    items.forEach(function (i) {
      (i.sources || []).forEach(function (s) {
        if (!s.url || seen[s.url]) return;
        seen[s.url] = true;
        out.push(s);
      });
    });
    return out;
  }

  /* ---------- 수법 감별 퀴즈 (단체별 감별 신호 → 4지선다) ---------- */
  var QUIZ_TOTAL = 10;
  var QUIZ_SIGNATURES = 8;
  var QUIZ_COMMON = "common";
  var QUIZ_COMMON_LABEL = "공통 수법";

  function quizSeed(str) {
    var h = 2166136261;
    for (var i = 0; i < String(str).length; i++) {
      h = Math.imul(h ^ String(str).charCodeAt(i), 16777619);
    }
    return h >>> 0;
  }
  function quizRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function quizShuffle(list, seed) {
    var rnd = quizRandom(seed);
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function quizPool(data) {
    if (!data || !Array.isArray(data.groups)) return null;
    var groups = data.groups.filter(function (g) { return g.quiz !== false; });
    var sigs = [];
    groups.forEach(function (g) {
      (g.signatures || []).forEach(function (s) { if (s.quiz) sigs.push({ kind: "sig", group: g, item: s }); });
    });
    if (!sigs.length) return null;
    var shared = (data.shared || []).map(function (s) { return { kind: "shared", item: s }; });
    return { groups: groups, sigs: sigs, shared: shared };
  }
  function quizRouteHint(routes, ids) {
    var out = [];
    (ids || []).forEach(function (id) {
      for (var i = 0; i < (routes || []).length; i++) {
        if (routes[i].id === id) { out.push(routes[i].icon + " " + String(routes[i].title).split(" · ")[0]); return; }
      }
    });
    return out.slice(0, 2).join(" · ");
  }
  function quizQuestion(entry, pool, routes, slot) {
    var isSig = entry.kind === "sig";
    var id = entry.item.id;
    var correctKey = isSig ? "org:" + entry.group.org : QUIZ_COMMON;
    var correctLabel = isSig ? entry.group.short : QUIZ_COMMON_LABEL;
    var others = pool.groups.filter(function (g) { return !isSig || g.org !== entry.group.org; });
    var distractors = quizShuffle(others, quizSeed(id + "|pick")).slice(0, 3).map(function (g) {
      return { key: "org:" + g.org, label: g.short };
    });
    /* 정답 위치는 문제 id를 정렬한 순번으로 정해 네 위치에 고르게 퍼지고, 다시 열어도 같은 자리다. */
    var choices = [];
    for (var i = 0; i < 4; i++) {
      if (i === slot) choices.push({ key: correctKey, label: correctLabel });
      else choices.push(distractors.pop());
    }
    return {
      id: id,
      common: !isSig,
      prompt: isSig ? entry.item.prompt : entry.item.text,
      correctKey: correctKey,
      correctLabel: correctLabel,
      groupName: isSig ? entry.group.name : null,
      groupOrg: isSig ? entry.group.org : null,
      intro: isSig ? entry.group.intro : null,
      text: entry.item.text,
      why: isSig ? null : entry.item.why,
      grade: entry.item.grade,
      sources: entry.item.sources || [],
      routeHint: isSig ? quizRouteHint(routes, entry.group.routes) : "여러 단체에 공통",
      choices: choices
    };
  }
  /* opts: { total, signatures, shared, routes, rng } — 기본값은 10문제(고유 신호 8 + 공통 2). */
  function buildQuizItems(data, opts) {
    opts = opts || {};
    var pool = quizPool(data);
    if (!pool) return [];
    var total = opts.total || QUIZ_TOTAL;
    var sigN = Math.min(opts.signatures || QUIZ_SIGNATURES, pool.sigs.length);
    var sharedN = Math.min(opts.shared == null ? Math.max(0, total - sigN) : opts.shared, pool.shared.length);
    var rng = opts.rng || Math.random;
    var seedOf = function () { return Math.floor(rng() * 4294967296); };

    var byGroup = {};
    pool.sigs.forEach(function (s) { (byGroup[s.group.org] = byGroup[s.group.org] || []).push(s); });
    var picked = [];
    var orgOrder = quizShuffle(Object.keys(byGroup), seedOf());
    for (var i = 0; i < orgOrder.length && picked.length < sigN; i++) {
      var list = byGroup[orgOrder[i]];
      picked.push(list[Math.floor(rng() * list.length)]);
    }
    var shared = quizShuffle(pool.shared, seedOf()).slice(0, sharedN);
    var all = quizShuffle(picked.concat(shared), seedOf()).slice(0, total);
    var allIds = pool.sigs.map(function (s) { return s.item.id; })
      .concat(pool.shared.map(function (s) { return s.item.id; })).sort();
    var slotOf = {};
    allIds.forEach(function (id, i) { slotOf[id] = i % 4; });
    return all.map(function (e) { return quizQuestion(e, pool, opts.routes || [], slotOf[e.item.id] || 0); });
  }
  function quizScore(items, answers) {
    var n = 0;
    for (var i = 0; i < (items || []).length; i++) if (answers && answers[i] && answers[i].ok) n++;
    return n;
  }

  /* ---------- 포교 시나리오 체험 (단계별 접근 신호 → 대응 선택) ---------- */
  var SCENARIO_TONES = { safe: "안전하게 멈춤", caution: "주의", danger: "위험" };
  var SCENARIO_STAY = "계속 대화를 이어 간다";
  var SCENARIO_STAY_FINAL = "끝까지 따라간다";
  var SCENARIO_LEAVE = "선을 긋고 자리를 뜬다";

  function scenarioById(data, id) {
    var list = (data && data.scenarios) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function scenarioNodes(sc) {
    return (sc && Array.isArray(sc.nodes)) ? sc.nodes : [];
  }
  function scenarioNode(sc, nodeId) {
    var list = scenarioNodes(sc);
    for (var i = 0; i < list.length; i++) if (list[i].id === nodeId) return list[i];
    return null;
  }
  function scenarioNodeIndex(sc, nodeId) {
    var list = scenarioNodes(sc);
    for (var i = 0; i < list.length; i++) if (list[i].id === nodeId) return i;
    return -1;
  }
  function scenarioFirstNode(sc) {
    var list = scenarioNodes(sc);
    return list.length ? list[0].id : null;
  }
  function scenarioStepCount(sc) {
    return scenarioNodes(sc).length;
  }
  function scenarioTarget(sc, nodeId, key) {
    if (key !== "stay") return null;
    var n = scenarioNode(sc, nodeId);
    return n && n.stay ? n.stay : null;
  }
  function scenarioIsFinal(sc, nodeId) {
    var n = scenarioNode(sc, nodeId);
    return !!(n && !n.stay);
  }
  /* key: "stay"는 다음 단계(마지막 단계면 end), "leave"는 그 단계의 exit. 없으면 null. */
  function scenarioEnding(sc, nodeId, key) {
    var n = scenarioNode(sc, nodeId);
    if (!n) return null;
    var e = key === "stay" ? n.end : n.exit;
    if (!e) return null;
    return {
      tone: e.tone,
      toneLabel: SCENARIO_TONES[e.tone] || String(e.tone || ""),
      title: e.title,
      text: e.text,
      lesson: e.lesson || "",
      stoppedAt: scenarioNodeIndex(sc, nodeId) + 1,
      choice: key
    };
  }
  function scenarioChoices(sc, nodeId) {
    var n = scenarioNode(sc, nodeId);
    if (!n) return [];
    var final = !n.stay;
    return [
      {
        key: "stay",
        label: n.stayLabel || (final ? SCENARIO_STAY_FINAL : SCENARIO_STAY),
        hint: final ? "끝까지 갔을 때 실제로 벌어지는 일을 봅니다." : "다음 단계로 넘어가고, 신호가 더 쌓입니다."
      },
      {
        key: "leave",
        label: (n.exit && n.exit.label) || SCENARIO_LEAVE,
        hint: "여기서 멈추고, 쌓인 신호를 정리합니다."
      }
    ];
  }
  /* 참조 "org/sig-id" 또는 "shared/sig-id" → 감별 신호 원문·등급·출처 */
  function scenarioSignalOf(tbg, ref) {
    if (!tbg || !ref) return null;
    var s = String(ref);
    var cut = s.indexOf("/");
    if (cut < 1) return null;
    var scope = s.slice(0, cut);
    var id = s.slice(cut + 1);
    var i, j, k;
    if (scope === "shared") {
      var shared = tbg.shared || [];
      for (i = 0; i < shared.length; i++) if (shared[i].id === id) {
        var sh = shared[i];
        return { ref: ref, kind: "shared", org: null, short: "공통 수법", name: "여러 단체에 공통", text: sh.text, why: sh.why || "", grade: sh.grade, sources: sh.sources || [] };
      }
      return null;
    }
    var groups = tbg.groups || [];
    for (j = 0; j < groups.length; j++) {
      if (groups[j].org !== scope) continue;
      var sigs = groups[j].signatures || [];
      for (k = 0; k < sigs.length; k++) if (sigs[k].id === id) {
        return { ref: ref, kind: "org", org: groups[j].org, short: groups[j].short, name: groups[j].name, text: sigs[k].text, why: "", grade: sigs[k].grade, sources: sigs[k].sources || [] };
      }
    }
    return null;
  }
  function scenarioFlags(tbg, sc, path) {
    var out = [];
    (path || []).forEach(function (nodeId, i) {
      var n = scenarioNode(sc, nodeId);
      if (!n) return;
      (n.signals || []).forEach(function (ref) {
        var sig = scenarioSignalOf(tbg, ref);
        if (!sig) return;
        var copy = {};
        for (var key in sig) if (Object.prototype.hasOwnProperty.call(sig, key)) copy[key] = sig[key];
        copy.step = i + 1;
        out.push(copy);
      });
    });
    return out;
  }
  /* keys: ["stay","stay","leave"] 같은 선택 열 → 지나온 단계와 종료 판정 */
  function scenarioWalk(tbg, sc, keys) {
    var nodeId = scenarioFirstNode(sc);
    var path = [];
    var ending = null;
    for (var i = 0; i < (keys || []).length && nodeId; i++) {
      path.push(nodeId);
      if (keys[i] === "leave") { ending = scenarioEnding(sc, nodeId, "leave"); break; }
      var next = scenarioTarget(sc, nodeId, "stay");
      if (!next) { ending = scenarioEnding(sc, nodeId, "stay"); break; }
      nodeId = next;
    }
    return { path: path, nodeId: nodeId, ending: ending, flags: scenarioFlags(tbg, sc, path) };
  }
  function scenarioRoutesOf(tbg, route) {
    if (!tbg || !route) return [];
    return (tbg.groups || []).filter(function (g) {
      return (g.routes || []).indexOf(route) !== -1;
    });
  }
  function scenarioSignalRefs(sc) {
    var out = [];
    scenarioNodes(sc).forEach(function (n) {
      (n.signals || []).forEach(function (ref) { if (out.indexOf(ref) === -1) out.push(ref); });
    });
    return out;
  }

  /* 최근 동향 타임라인 — 날짜 내림차순, 구분 필터, 구분별 건수 */
  function timelineSort(items) {
    return (items || []).slice().sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)) ||
        String(a.title).localeCompare(String(b.title), "ko");
    });
  }
  function timelineFilter(items, kind) {
    var list = kind && kind !== "all"
      ? (items || []).filter(function (it) { return it.kind === kind; })
      : (items || []);
    return timelineSort(list);
  }
  function timelineCounts(items) {
    var out = { all: (items || []).length };
    (items || []).forEach(function (it) { out[it.kind] = (out[it.kind] || 0) + 1; });
    return out;
  }

  /* ---------- 분석 이벤트 (Umami, PII 비수집 · 차단 시 무해한 no-op) ---------- */
  function sanitizeMetricQuery(raw) {
    var s = String(raw == null ? "" : raw).replace(/\s+/g, " ").trim();
    if (!s) return "";
    s = s.replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[email]");
    s = s.replace(/\d{2,4}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, "[num]");
    s = s.replace(/\d{8,}/g, "[num]");
    return s.length > 40 ? s.slice(0, 40) : s;
  }

  function sanitizeMetricProps(props) {
    if (!props || typeof props !== "object") return undefined;
    var out = {};
    var count = 0;
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === undefined || v === null || v === "") return;
      if (typeof v === "string") out[k] = v.length > 80 ? v.slice(0, 80) : v;
      else if (typeof v === "number" || typeof v === "boolean") out[k] = v;
      else return;
      count += 1;
    });
    return count ? out : undefined;
  }

  function parseDownloadMeta(href) {
    var raw = String(href || "").split("?")[0].split("#")[0];
    var file = raw.split("/").pop() || "";
    var ext = file.indexOf(".") !== -1 ? file.split(".").pop().toLowerCase() : "";
    return { file: file, format: ext };
  }

  function trackEvent(name, props, win) {
    if (!name || typeof name !== "string") return false;
    var w = win !== undefined ? win : (typeof window !== "undefined" ? window : null);
    var u = w && w.umami;
    if (!u || typeof u.track !== "function") return false;
    var clean = sanitizeMetricProps(props);
    try {
      if (clean) u.track(name, clean);
      else u.track(name);
      return true;
    } catch {
      return false;
    }
  }

  return {
    LEVEL_ORDER: LEVEL_ORDER,
    chosung: chosung,
    isChosungQuery: isChosungQuery,
    matchesQuery: matchesQuery,
    searchRelevance: searchRelevance,
    topLevel: topLevel,
    traditionOf: traditionOf,
    catholicRulingsOf: catholicRulingsOf,
    hasCatholicRulings: hasCatholicRulings,
    levelRank: levelRank,
    courtState: courtState,
    filterItems: filterItems,
    formatDate: formatDate,
    sortByDateDesc: sortByDateDesc,
    layoutLineage: layoutLineage,
    projectPoint: projectPoint,
    inKorea: inKorea,
    clusterPoints: clusterPoints,
    filterLocations: filterLocations,
    locationsToCsv: locationsToCsv,
    colLabel: colLabel,
    buildMatrix: buildMatrix,
    countRulings: countRulings,
    countCases: countCases,
    matchesText: matchesText,
    frontHaystack: frontHaystack,
    frontChannelsOf: frontChannelsOf,
    frontChannelCounts: frontChannelCounts,
    frontChannelSummary: frontChannelSummary,
    frontTacticsCoverage: frontTacticsCoverage,
    frontTacticsOf: frontTacticsOf,
    frontRelevance: frontRelevance,
    filterFrontGroups: filterFrontGroups,
    allSources: allSources,
    QUIZ_TOTAL: QUIZ_TOTAL,
    QUIZ_COMMON: QUIZ_COMMON,
    QUIZ_COMMON_LABEL: QUIZ_COMMON_LABEL,
    quizSeed: quizSeed,
    quizRandom: quizRandom,
    quizShuffle: quizShuffle,
    quizPool: quizPool,
    buildQuizItems: buildQuizItems,
    quizScore: quizScore,
    SCENARIO_TONES: SCENARIO_TONES,
    scenarioById: scenarioById,
    scenarioNodes: scenarioNodes,
    scenarioNode: scenarioNode,
    scenarioNodeIndex: scenarioNodeIndex,
    scenarioFirstNode: scenarioFirstNode,
    scenarioStepCount: scenarioStepCount,
    scenarioTarget: scenarioTarget,
    scenarioIsFinal: scenarioIsFinal,
    scenarioEnding: scenarioEnding,
    scenarioChoices: scenarioChoices,
    scenarioSignalOf: scenarioSignalOf,
    scenarioFlags: scenarioFlags,
    scenarioWalk: scenarioWalk,
    scenarioRoutesOf: scenarioRoutesOf,
    scenarioSignalRefs: scenarioSignalRefs,
    timelineSort: timelineSort,
    timelineFilter: timelineFilter,
    timelineCounts: timelineCounts,
    sanitizeMetricQuery: sanitizeMetricQuery,
    sanitizeMetricProps: sanitizeMetricProps,
    parseDownloadMeta: parseDownloadMeta,
    trackEvent: trackEvent
  };
});
