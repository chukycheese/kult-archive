/* kult-archive — 화면 렌더링 */
(function () {
  "use strict";
  var C = window.ArchiveCore;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function track(name, props) {
    return C.trackEvent(name, props);
  }
  var lastTrackedSearch = { archive: "", fronts: "" };
  var searchTrackTimer = null;
  var frontTrackTimer = null;
  function trackSearch(channel, source, query, resultCount) {
    var clean = C.sanitizeMetricQuery(query);
    if (!clean && source !== "hero_submit") return;
    if (source !== "hero_submit" && lastTrackedSearch[channel] === clean) return;
    lastTrackedSearch[channel] = clean;
    track("search_execute", {
      source: source,
      query: clean || "(empty)",
      query_len: String(query || "").trim().length,
      result_count: resultCount,
      has_results: resultCount > 0
    });
  }

  var state = {
    data: null,
    view: "archive",
    q: "",
    stream: "all",
    tradition: "all",
    level: "all",
    court: "all",
    archiveShowAll: false,
    courtFilter: "all",
    timelineKind: "all",
    map: null,
    checks: [],
    tacticsByGroup: null,
    quiz: { items: null, i: 0, answers: [], done: false, shared: false },
    scenarios: null,
    quizMode: "quiz",
    scenario: { id: null, node: null, path: [], ending: null, seen: {} },
    symbols: null,
    locations: null,
    fronts: null,
    frontQ: "",
    frontField: "all",
    frontOrg: "all",
    frontLink: "all",
    frontChannel: "all",
    kmap: null,
    mapKind: "all",
    mapSelected: null,
    mapClusters: [],
    zoom: null
  };

  var LEVEL_TONE = { "이단": "high", "이단성": "mid", "예의주시": "low", "참여자제": "low", "미규정": "none" };
  var ARCHIVE_PAGE_SIZE = 12;

  /* ---------- 위장·유관 도감: 관계 유형·분야 조회 ---------- */
  function frontLinkOf(id) {
    var list = (state.fronts && state.fronts.linkTypes) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, label: id, tone: "neutral", desc: "" };
  }
  function frontFieldOf(id) {
    var list = (state.fronts && state.fronts.fields) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, label: id, icon: "•" };
  }
  function frontChannelOf(id) {
    var list = (state.fronts && state.fronts.tacticsMeta && state.fronts.tacticsMeta.channels) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return { id: id, label: id, icon: "•", desc: "" };
  }
  function frontRouteTitle(id) {
    var list = (state.data.tactics && state.data.tactics.routes) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function frontOrgName(g) {
    var o = orgById(g.orgId);
    return o ? (o.short || o.name) : g.orgId;
  }
  var TRADITION_LABEL = { "기독교": "기독교계", "비기독교": "비기독교 신흥종교" };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function truncate(s, n) {
    var chars = Array.from(String(s));
    return chars.length > n ? chars.slice(0, n - 1).join("") + "…" : chars.join("");
  }
  function streamOf(id) {
    var d = state.data;
    return d.streams.find(function (s) { return s.id === id; }) || { id: id, name: id, color: "#8e97a4", desc: "" };
  }
  function orgById(id) {
    var list = state.data.orgs;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function orgMap() {
    var map = {};
    state.data.orgs.forEach(function (o) { map[o.id] = o; });
    return map;
  }
  /* ---------- 표식 도식 ---------- */
  function symbolOf(orgId) {
    var list = (state.symbols && state.symbols.symbols) || [];
    for (var i = 0; i < list.length; i++) if (list[i].orgId === orgId) return list[i];
    return null;
  }
  function gradeTone(grade) {
    var g = String(grade || "").charAt(0);
    return g === "A" ? "low" : g === "B" ? "neutral" : g === "C" ? "mid" : "none";
  }
  function colorChips(colors) {
    if (!colors || !colors.length) return "";
    return '<div class="sym-colors">' + colors.map(function (c) {
      return '<span class="chipc"><span class="sw" style="background:' + esc(c.hex) + '"></span>' +
        esc(c.name) + (c.pantone ? " · " + esc(c.pantone) : "") + (c.approx ? " ≈" : "") + "</span>";
    }).join("") + "</div>";
  }
  function levelBadge(level) {
    var tone = LEVEL_TONE[level] || "none";
    return '<span class="badge ' + tone + '">' + esc(level) + "</span>";
  }
  function isNonChristian(item) { return C.traditionOf(item) !== "기독교"; }
  /* 천주교 교구 교령·공문이 있는 사례는 개신교 교단 결의와 구분해 표기한다. */
  function isCatholicRuled(item) { return C.hasCatholicRulings(item); }
  function traditionLabel(item) {
    var base = TRADITION_LABEL[C.traditionOf(item)] || "기독교계";
    return item.branch ? base + " · " + item.branch : base;
  }
  /* 교단 '이단' 배지는 기독교계 교단 결의에만 쓴다. 비기독교 신흥종교는 자체 배지로, 천주교 파생은 교령 배지로 표시한다. */
  function badgeSet(item) {
    var html;
    if (isNonChristian(item) && Array.isArray(item.badges) && item.badges.length) {
      html = item.badges.map(function (b) { return '<span class="badge neutral">' + esc(b) + "</span>"; }).join("");
    } else if (isCatholicRuled(item)) {
      html = '<span class="badge mid">천주교 교령</span>';
    } else {
      html = levelBadge(C.topLevel(item));
    }
    return '<span class="badge-set">' + html + "</span>";
  }
  function dateShort(s) { return C.formatDate(s); }

  function allItems() { return state.data.orgs; }

  /* ---------- 헤더 통계 ---------- */
  function renderStats() {
    var items = allItems();
    $("#stat-orgs").textContent = String(state.data.orgs.length);
    $("#stat-rulings").textContent = String(C.countRulings(items));
    $("#stat-cases").textContent = String(C.countCases(items));
    var seen = {};
    C.allSources(items).forEach(function (s) { if (s.url) seen[s.url] = 1; });
    (state.data.tactics.sources || []).forEach(function (s) { if (s.url) seen[s.url] = 1; });
    $("#stat-sources").textContent = String(Object.keys(seen).length);
    var nonChristian = state.data.orgs.filter(isNonChristian).length;
    var sub = $("#archive-sub");
    if (sub) sub.textContent = state.data.orgs.length + "개 단체(기독교계 " + (state.data.orgs.length - nonChristian) + " · 비기독교 " + nonChristian + ")";
    var fronts = (state.fronts && state.fronts.groups) || [];
    var fstat = $("#stat-fronts");
    if (fstat) fstat.textContent = String(fronts.length);
    var fcn = $("#front-callout-n");
    if (fcn) fcn.textContent = String(fronts.length);
    var fsub = $("#fronts-sub");
    if (fsub && fronts.length) {
      var ids = {};
      fronts.forEach(function (g) { ids[g.orgId] = 1; });
      fsub.textContent = fronts.length + "개 기관 · " + Object.keys(ids).length + "개 모체 단체";
    }
    var qstat = $("#stat-signals");
    if (qstat && state.tacticsByGroup) {
      var n = 0;
      state.tacticsByGroup.groups.forEach(function (g) {
        (g.signatures || []).forEach(function (s) { if (s.quiz) n++; });
      });
      qstat.textContent = String(n + (state.tacticsByGroup.shared || []).length);
    }
    var lsub = $("#lineage-sub");
    if (lsub) lsub.textContent = state.data.streams.length + "개 흐름 · " + state.data.lineage.nodes.length + "개 노드";
  }

  /* ---------- 계보도 ---------- */
  function renderLineage() {
    var lineage = state.data.lineage;
    var layout = C.layoutLineage(lineage);
    state.map = layout;
    var svg = $("#lineage-map");
    svg.setAttribute("viewBox", "0 0 " + layout.width + " " + layout.height);
    svg.setAttribute("width", layout.width);
    svg.setAttribute("height", layout.height);
    svg.style.setProperty("--map-w", layout.width + "px");

    var parts = [];
    layout.headers.forEach(function (h) {
      if (!h.label) return;
      parts.push('<text class="col-head" x="' + (h.x + 2) + '" y="30">' + esc(h.label.toUpperCase()) + "</text>");
      parts.push('<line class="col-rule" x1="' + (h.x - 13) + '" y1="42" x2="' + (h.x - 13) + '" y2="' + (layout.height - 10) + '"></line>');
    });

    layout.links.forEach(function (l) {
      var kind = l.link.type === "influence" ? "influence" : l.link.type === "claim" ? "claim" : "direct";
      parts.push('<path class="link ' + kind + '" d="' + l.d + '" data-link="' + esc(l.link.from) + '"></path>');
    });

    layout.nodes.forEach(function (p) {
      var n = p.node;
      var color = streamOf(n.stream).color;
      var isOrg = !!n.org;
      parts.push(
        '<g class="node" data-node="' + esc(n.id) + '" tabindex="0" role="button" aria-label="' +
        esc(n.label + " — " + (n.sub || "") + " 상세 보기") + '">' +
        '<rect class="node-box" x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="2"></rect>' +
        '<rect class="node-mark" x="' + (p.x + 1) + '" y="' + (p.y + 1) + '" width="3" height="' + (p.h - 2) + '" fill="' + color + '" stroke="none"></rect>' +
        '<text class="node-label" x="' + (p.x + 14) + '" y="' + (p.y + 23) + '">' + esc(truncate(n.label, 14)) + "</text>" +
        '<text class="node-sub" x="' + (p.x + 14) + '" y="' + (p.y + 41) + '">' + esc(truncate(n.sub || "", 21)) + "</text>" +
        (isOrg ? '<circle cx="' + (p.x + p.w - 11) + '" cy="' + (p.y + p.h / 2) + '" r="2.6" fill="' + color + '"></circle>' : "") +
        "</g>"
      );
    });
    svg.innerHTML = parts.join("");

    // 링크 요소에 원본 링크 데이터 연결
    var paths = $$("path.link", svg);
    paths.forEach(function (p, i) { p.__link = layout.links[i]; });

    renderStreamCards(layout);
    renderLineageLegend();
    $("#lineage-notes").innerHTML = "<h3>계보를 읽는 법</h3><ul>" +
      lineage.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>";
  }

  function renderLineageLegend() {
    var streams = state.data.streams;
    var html = streams.map(function (s) {
      return '<span class="lg"><span class="sw" style="background:' + s.color + '"></span>' + esc(s.name) + "</span>";
    }).join("");
    html += '<span class="lg"><span class="bar"></span>직접 계승·사사</span><span class="lg"><span class="bar dashed"></span>영향 관계</span>' +
      '<span class="lg"><span class="bar dotted"></span>주장만 있는 연결(사료에 따라 다름)</span>';
    html += '<span class="lg"><span class="sw" style="background:transparent;border:1px solid var(--brass-soft);width:8px;height:8px"></span>단체 카드 있음</span>';
    $("#lineage-legend").innerHTML = html;
  }

  function renderStreamCards(layout) {
    var byStream = {};
    layout.nodes.forEach(function (p) {
      (byStream[p.node.stream] = byStream[p.node.stream] || []).push(p.node);
    });
    var html = state.data.streams.map(function (s) {
      var nodes = (byStream[s.id] || []).sort(function (a, b) { return a.col - b.col || a.row - b.row; });
      var chips = nodes.map(function (n) {
        return '<button type="button" class="node-chip" data-node-chip="' + esc(n.id) + '">' + esc(n.label) + "</button>";
      }).join("");
      return '<article class="stream-card" style="--s-color:' + s.color + '">' +
        "<h3><span class=\"sw\"></span>" + esc(s.name) + "</h3>" +
        "<p>" + esc(s.desc) + "</p>" +
        '<div class="chips">' + chips + "</div></article>";
    }).join("");
    $("#stream-cards").innerHTML = html;
  }

  function highlightNode(id) {
    var svg = $("#lineage-map");
    if (!id) {
      svg.classList.remove("focused");
      $$(".node, .link", svg).forEach(function (el) { el.classList.remove("hi"); });
      return;
    }
    var connected = {};
    connected[id] = true;
    state.map.links.forEach(function (l) {
      if (l.from.id === id) connected[l.to.id] = true;
      if (l.to.id === id) connected[l.from.id] = true;
    });
    svg.classList.add("focused");
    $$(".node", svg).forEach(function (g) { g.classList.toggle("hi", !!connected[g.getAttribute("data-node")]); });
    $$("path.link", svg).forEach(function (p) {
      var l = p.__link;
      p.classList.toggle("hi", !!l && (l.from.id === id || l.to.id === id));
    });
  }

  /* ---------- 단체 카드 ---------- */
  function cardHtml(item) {
    var st = C.courtState(item);
    var s = streamOf(item.stream);
    var rulings = (item.denomRulings || []).length;
    var courtFlag = isNonChristian(item) ? "" : item.courtLabel
      ? '<span class="flag pending">' + esc(st.label) + '</span>'
      : st.hasPending
      ? '<span class="flag pending">재판 중</span>'
      : st.hasFirstInstance ? '<span class="flag pending">1심 선고</span>'
      : st.hasFinal ? '<span class="flag final">확정 판결</span>' : "";
    var rulingFoot = isNonChristian(item) ? "교단 결의 —"
      : isCatholicRuled(item) ? "천주교 교령·공문 " + C.catholicRulingsOf(item).length
      : "교단 결의 " + rulings;
    var sym = symbolOf(item.id);
    var glyph = sym && sym.marks && sym.marks.length
      ? '<span class="card-sym" aria-hidden="true">' + window.SymbolArt.render(sym.marks[0], 30, "small") + "</span>" : "";
    return '<a class="card" href="/org/' + esc(item.id) + '/" data-org="' + esc(item.id) + '" aria-label="' + esc(item.short || item.name) + " 상세 보기" + '" style="--s-color:' + s.color + '">' +
      '<div class="card-top"><span class="chip">' + esc(s.name) + "</span>" + badgeSet(item) + "</div>" +
      '<div class="card-title-row">' + glyph + "<h3>" + esc(item.short || item.name) +
      (item.name && item.name !== (item.short || item.name) ? '<span class="full">' + esc(item.name) + "</span>" : "") + "</h3></div>" +
      '<p class="card-meta">' + esc([item.founded, item.founder].filter(Boolean).join(" · ")) + "</p>" +
      '<p class="card-desc">' + esc(item.summary) + "</p>" +
      '<div class="card-foot"><span>' + rulingFoot + "</span><span>기록 " + (item.cases || []).length + '</span><span title="출처 원문 링크">출처 ' + (item.sources || []).length + "</span>" + courtFlag + "</div>" +
      "</a>";
  }

  function renderFilterOptions() {
    var html = '<option value="all">전체 흐름</option>' + state.data.streams.map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>";
    }).join("");
    var sel = $("#f-stream");
    if (sel) sel.innerHTML = html;
    var msel = $("#map-stream");
    if (msel) msel.innerHTML = html;
  }

  function archiveIsFiltered() {
    return Boolean(state.q) || state.stream !== "all" || state.tradition !== "all" ||
      state.level !== "all" || state.court !== "all";
  }

  function renderArchive() {
    var items = C.filterItems(state.data.orgs, {
      q: state.q, stream: state.stream, tradition: state.tradition, level: state.level, court: state.court
    });
    // 기본 화면은 12곳만 먼저 보여 주고 '더 보기'로 펼친다. 검색·필터 중에는 매칭되는 곳을 모두 보여 준다.
    var all = archiveIsFiltered() || state.archiveShowAll;
    var shown = all ? items : items.slice(0, ARCHIVE_PAGE_SIZE);
    var rest = items.length - shown.length;
    $("#result-count").textContent = String(items.length);
    $("#org-grid").innerHTML = shown.map(cardHtml).join("");
    $("#org-empty").hidden = items.length !== 0;
    var row = $("#org-more-row");
    if (row) {
      row.hidden = rest <= 0;
      var more = $("#org-more");
      if (more) more.textContent = rest > 0 ? "남은 " + rest + "곳 더 보기" : "";
    }
    return items.length;
  }

  /* 첫 화면 히어로 검색 — 단체 아카이브 검색(#q)과 같은 state.q를 공유한다(검색 로직은 C.filterItems 하나로 재사용). */
  function syncArchiveQuery(value) {
    var raw = String(value == null ? "" : value);
    state.q = raw.trim();
    state.archiveShowAll = false;
    var q = $("#q");
    if (q && q.value !== raw) q.value = raw;
    var hero = $("#hero-q");
    if (hero && hero.value !== raw) hero.value = raw;
    var clear = $("#q-clear");
    if (clear) clear.hidden = !state.q;
    return renderArchive();
  }
  function applyArchiveQuery(value) {
    if (state.view !== "archive") setView("archive");
    return syncArchiveQuery(value);
  }

  /* ---------- 표식 도식 ---------- */
  function renderSymbols() {
    var data = state.symbols;
    if (!data) return;
    var grid = $("#sym-grid");
    if (!grid) return;
    $("#symbol-sub").textContent = data.symbols.length + "개 단체 · 구조 도식";
    var g = data.grades || {};
    $("#sym-notice").innerHTML = "<strong>상표권 안내</strong> " + esc(data.notice) +
      '<span class="grades">확인 등급 — ' + ["A", "B", "C", "D"].filter(function (k) { return g[k]; }).map(function (k) {
        return esc(k + ": " + g[k]);
      }).join(" · ") + "</span>";
    grid.innerHTML = data.symbols.map(symCardHtml).join("");
    $("#sym-foot").textContent = data.scope + " 색상은 화면에서 본 근사값이며, 등급은 각 단체 카드의 '표식·식별 도식'에서 자세히 볼 수 있습니다.";
  }

  function symCardHtml(sym) {
    var org = orgById(sym.orgId) || { short: sym.orgName, name: sym.orgName };
    var marks = sym.marks || [];
    var first = marks[0] || {};
    var arts = marks.map(function (m) { return window.SymbolArt.render(m, marks.length > 1 ? 70 : 92); }).join("");
    var field = sym.field && sym.field.length ? '<p class="sym-field"><strong>현장</strong> ' + esc(sym.field[0]) + "</p>" : "";
    return '<article class="sym-card" data-sym="' + esc(sym.orgId) + '">' +
      '<div class="sym-art-wrap">' + arts + "</div>" +
      '<div class="sym-head"><h3>' + esc(org.short || org.name) + '</h3><span class="badge ' + gradeTone(sym.grade) + '">근거 ' + esc(sym.grade) + "</span></div>" +
      '<p class="sym-mark">' + esc(first.label || "") + "</p>" +
      '<p class="sym-struct">' + esc(first.structure || "") + "</p>" +
      colorChips(first.colors) + field +
      '<div class="sym-foot"><span>공식 로고가 아닌 구조 도식</span>' +
      (sym.official ? '<a href="' + esc(sym.official.url) + '" target="_blank" rel="noopener">' + esc(sym.official.label) + " →</a>" : "") +
      '<button type="button" class="linkish" data-org="' + esc(sym.orgId) + '">단체 기록</button></div>' +
      "</article>";
  }

  function symbolDetailHtml(orgId) {
    var sym = symbolOf(orgId);
    if (!sym) {
      return '<div class="sym-empty">표식 · 식별 도식 — 이 단체의 표식 도식은 아직 준비되지 않았습니다. 표식 갤러리(' +
        ((state.symbols && state.symbols.symbols.length) || 0) + "개 단체)를 확인하세요.</div>";
    }
    var marks = sym.marks || [];
    var html = "<h3>표식 · 식별 도식 <span class=\"n\">공식 로고 아님 · 근거 " + esc(sym.grade) + "</span></h3>";
    html += marks.map(function (m) {
      return '<div class="sym-detail"><div class="art">' + window.SymbolArt.render(m, 96) +
        '<span class="cap">구조 도식</span></div><div>' +
        '<h4>' + esc(m.label || "") + "</h4>" +
        '<p class="struct">' + esc(m.structure || "") + "</p>" +
        colorChips(m.colors) +
        (m.art === "none" ? '<p class="note">확인된 자체 표식이 없습니다. 아래 현장 표기로 식별합니다.</p>' : "") +
        "</div></div>";
    }).join("");

    html += '<div class="sym-detail" style="grid-template-columns:minmax(0,1fr)"><div>';
    html += '<h4>확인 근거</h4><p class="meta">등급 ' + esc(sym.grade) + " — " + esc((state.symbols.grades || {})[String(sym.grade).charAt(0)] || "") + "</p>";
    if (sym.meanings && sym.meanings.length) {
      html += "<h4>표식의 의미</h4><ul>" + sym.meanings.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>";
    }
    if (sym.field && sym.field.length) {
      html += "<h4>현장 표기·식별점</h4><ul>" + sym.field.map(function (m) { return "<li>" + esc(m) + "</li>"; }).join("") + "</ul>";
    }
    if (sym.trademark) html += '<span class="tm">상표 — ' + esc(sym.trademark) + "</span>";
    if (sym.caveat) html += '<p class="note">확인 한계 — ' + esc(sym.caveat) + "</p>";
    html += '<p class="note">※ 공식 로고가 아닌 구조 도식입니다. 실제 로고와 상표는 각 단체의 것입니다.</p>';
    html += '<div class="links">' + (sym.official ? '<a href="' + esc(sym.official.url) + '" target="_blank" rel="noopener">' + esc(sym.official.label) + " →</a>" : "") +
      '<a href="#symbol-section">표식 도식 모아보기</a></div>';
    html += "</div></div>";
    return html;
  }

  /* ---------- 위장·유관 도감 ---------- */
  function frontBadges(g) {
    var lt = frontLinkOf(g.relation);
    return '<span class="badge ' + esc(lt.tone || "neutral") + '">' + esc(lt.label) + "</span>" +
      '<span class="badge none" title="근거 수준">근거 ' + esc(g.certainty) + "</span>";
  }

  function frontChannelChip(g) {
    var chans = (g.tactics && g.tactics.channels) || [];
    if (!chans.length) return "";
    var first = frontChannelOf(chans[0]);
    var all = chans.map(function (id) { return frontChannelOf(id).label; }).join(" · ");
    return '<span class="chip chip-chan" title="접근 창구 · ' + esc(all) + '">' +
      esc((first.icon ? first.icon + " " : "") + first.label) + (chans.length > 1 ? " +" + (chans.length - 1) : "") + "</span>";
  }

  function frontCardHtml(g) {
    var f = frontFieldOf(g.field);
    return '<article class="front-card lt-' + esc(g.relation) + '" data-front="' + esc(g.id) + '">' +
      '<div class="front-top"><span class="chip">' + esc((f.icon ? f.icon + " " : "") + f.label) + "</span>" + frontChannelChip(g) + frontBadges(g) + "</div>" +
      '<h3><button type="button" class="front-open" data-front="' + esc(g.id) + '" aria-label="' + esc(g.name) + " 관계·출처 보기" + '">' + esc(g.name) + "</button>" +
      (g.nameEn ? '<span class="front-en">' + esc(g.nameEn) + "</span>" : "") + "</h3>" +
      '<p class="front-surface">' + esc(g.surface) + "</p>" +
      '<p class="front-rel"><strong>연관</strong> ' + esc(g.link) + "</p>" +
      '<div class="front-foot"><button type="button" class="front-org" data-org="' + esc(g.orgId) + '">모체 · ' + esc(frontOrgName(g)) + "</button>" +
      '<span class="front-src">출처 ' + g.sources.length + "</span>" +
      (g.official ? '<a class="front-off" href="' + esc(g.official.url) + '" target="_blank" rel="noopener">공식 →</a>' : "") +
      "</div></article>";
  }

  function renderFrontStatic() {
    var data = state.fronts;
    if (!data) return;
    var notice = $("#front-notice-body");
    if (notice && !notice.getAttribute("data-ready")) {
      notice.innerHTML = esc(data.notice) +
        (data.offshootNote ? '<p class="front-offshoot"><strong>아류·분파</strong> ' + esc(data.offshootNote) +
          ((data.offshootSources && data.offshootSources.length) ? '<span class="front-offshoot-src">근거 · ' +
            data.offshootSources.map(function (s) {
              return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.outlet) + " — " + esc(s.title) + "</a>";
            }).join(" · ") + "</span>" : "") + "</p>" : "") +
        '<span class="front-scope">' + esc(data.scope) + "</span>";
      notice.setAttribute("data-ready", "1");
    }
    var legend = $("#front-legend");
    if (legend && !legend.getAttribute("data-ready")) {
      legend.innerHTML = '<h3 class="block-title">관계 유형 · 근거 수준 <span class="mini">읽는 법</span></h3><div class="front-legend-grid">' +
        data.linkTypes.map(function (l) {
          return '<div class="front-lg"><span class="badge ' + esc(l.tone) + '">' + esc(l.label) + "</span><p>" + esc(l.desc) + "</p></div>";
        }).join("") + '</div><p class="front-certainty">근거 수준 — ' +
        Object.keys(data.certainties || {}).map(function (k) {
          return "<strong>" + esc(k) + "</strong> " + esc(data.certainties[k]);
        }).join(" · ") + "</p>";
      legend.setAttribute("data-ready", "1");
    }
    var notes = $("#front-notes");
    if (notes && !notes.getAttribute("data-ready")) {
      var lines = [
        data.caution,
        "관계 유형과 근거 수준을 함께 보세요. 같은 기관이라도 '공식 산하'와 '언론 지적'은 무게가 다릅니다.",
        "'공식 산하·유관'은 모체가 관계를 숨기지 않는다는 뜻이지, 활동이 문제없다는 판정이 아닙니다.",
        "기관명이 같아도 다른 단체일 수 있습니다. 연결된 모체 단체와 출처를 확인하세요."
      ].filter(Boolean);
      notes.innerHTML = "<h3>이 도감을 읽는 법</h3><ul>" + lines.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";
      notes.setAttribute("data-ready", "1");
    }
  }

  function renderFronts() {
    var data = state.fronts;
    if (!data) {
      var g0 = $("#front-grid");
      if (g0) g0.innerHTML = '<p class="empty">도감을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>';
      return;
    }
    var groups = data.groups || [];
    renderFrontStatic();

    var orgSel = $("#ff-org");
    if (orgSel && !orgSel.getAttribute("data-ready")) {
      var counts = {};
      groups.forEach(function (g) { counts[g.orgId] = (counts[g.orgId] || 0) + 1; });
      var ids = Object.keys(counts).sort(function (a, b) {
        var oa = orgById(a), ob = orgById(b);
        return String(oa ? (oa.short || oa.name) : a).localeCompare(String(ob ? (ob.short || ob.name) : b), "ko");
      });
      orgSel.innerHTML = '<option value="all">전체 모체 (' + groups.length + ")</option>" + ids.map(function (id) {
        var o = orgById(id);
        return '<option value="' + esc(id) + '">' + esc(o ? (o.short || o.name) : id) + " (" + counts[id] + ")";
      }).join("");
      orgSel.setAttribute("data-ready", "1");
    }
    if (orgSel) orgSel.value = state.frontOrg;

    var chanSel = $("#ff-channel");
    if (chanSel && !chanSel.getAttribute("data-ready")) {
      var chans = C.frontChannelSummary(data, 0).filter(function (c) { return c.count > 0; });
      chanSel.innerHTML = '<option value="all">전체 창구 (' + groups.length + ")</option>" + chans.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc((c.icon ? c.icon + " " : "") + c.label) + " (" + c.count + ")";
      }).join("");
      chanSel.setAttribute("data-ready", "1");
    }
    if (chanSel) chanSel.value = state.frontChannel;

    var fieldCount = {};
    groups.forEach(function (g) { fieldCount[g.field] = (fieldCount[g.field] || 0) + 1; });
    var fieldBox = $("#ff-field");
    if (fieldBox) {
      fieldBox.innerHTML = '<button type="button" data-ff-field="all" aria-pressed="' + (state.frontField === "all") + '">전체 분야</button>' +
        data.fields.filter(function (f) { return fieldCount[f.id]; }).map(function (f) {
          return '<button type="button" data-ff-field="' + esc(f.id) + '" aria-pressed="' + (state.frontField === f.id) + '">' +
            esc((f.icon ? f.icon + " " : "") + f.label) + " " + fieldCount[f.id] + "</button>";
        }).join("");
    }

    var linkCount = {};
    groups.forEach(function (g) { linkCount[g.relation] = (linkCount[g.relation] || 0) + 1; });
    var linkBox = $("#ff-link");
    if (linkBox) {
      linkBox.innerHTML = '<button type="button" data-ff-link="all" aria-pressed="' + (state.frontLink === "all") + '">전체 관계</button>' +
        data.linkTypes.filter(function (l) { return linkCount[l.id]; }).map(function (l) {
          return '<button type="button" data-ff-link="' + esc(l.id) + '" aria-pressed="' + (state.frontLink === l.id) + '">' +
            esc(l.label) + " " + linkCount[l.id] + "</button>";
        }).join("");
    }

    var list = C.filterFrontGroups(groups, {
      q: state.frontQ, field: state.frontField, org: state.frontOrg, link: state.frontLink,
      channel: state.frontChannel, orgLookup: orgMap()
    });
    $("#front-count").textContent = String(list.length);
    $("#front-grid").innerHTML = list.map(frontCardHtml).join("");
    $("#front-empty").hidden = list.length !== 0;
  }

  function frontTacticsHtml(g, org) {
    var t = g.tactics;
    if (!t || !t.intro) return "";
    var grades = (state.tacticsByGroup && state.tacticsByGroup.gradeScale) || {};
    var chan = (t.channels || []).map(function (id) {
      var c = frontChannelOf(id);
      return '<span class="chip chip-chan">' + esc((c.icon ? c.icon + " " : "") + c.label) + "</span>";
    }).join("");
    var routes = (t.routes || []).map(function (id) {
      var r = frontRouteTitle(id);
      return r ? '<span class="chip chip-route" title="' + esc(r.surface) + '">경로 · ' + esc(r.title) + "</span>" : "";
    }).join("");
    var ev = t.evidence ? '<span class="badge low ft-ev">근거 ' + esc(t.evidence) + (grades[t.evidence] ? " · " + esc(grades[t.evidence]) : "") + "</span>" : "";
    var out = "<h3>포교·접근 수법 <span class=\"n\">창구 " + (t.channels || []).length + "가지 · 이 기관의 접근 방식</span></h3>" +
      '<div class="ft-chips">' + chan + routes + ev + "</div>" +
      '<p class="ft-intro">' + esc(t.intro) + "</p>";
    if (t.note) out += '<p class="ft-note">' + esc(t.note) + "</p>";
    var parent = org ? (org.short || org.name) : null;
    if (parent) {
      out += '<p class="ft-link">이 기관의 접근은 <strong>' + esc(parent) + '</strong>의 포교 단계와 이어집니다. ' +
        '<button type="button" class="linkish" data-goto-view="tactics">포교 수법 · 예방에서 보기 →</button></p>';
    }
    return out;
  }

  function openFrontDetail(id) {
    var data = state.fronts;
    if (!data) return;
    var g = null;
    data.groups.forEach(function (x) { if (x.id === id) g = x; });
    if (!g) return;
    var org = orgById(g.orgId);
    var lt = frontLinkOf(g.relation), f = frontFieldOf(g.field);
    var pairs = [
      ["모체 단체", org ? (org.short || org.name) : g.orgId],
      ["분야", (f.icon ? f.icon + " " : "") + f.label],
      ["관계 유형", lt.label],
      ["근거 수준", g.certainty + " — " + ((data.certainties || {})[g.certainty] || "")],
      ["설립·확인", g.founded],
      ["다른 이름", (g.aliases || []).join(", ")]
    ];
    var html = '<p class="lede-line">' + esc(g.surface) + "</p>" + factsHtml(pairs);
    html += "<h3>실제 연관성 <span class=\"n\">식별 포인트</span></h3><p>" + esc(g.link) + "</p>";
    if (g.signals && g.signals.length) {
      html += "<h3>식별 신호 <span class=\"n\">" + g.signals.length + "가지</span></h3><ul>" +
        g.signals.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>";
    }
    html += frontTacticsHtml(g, org);
    if (g.caution) html += '<div class="caution-box"><strong>주의</strong> ' + esc(g.caution) + "</div>";
    if (g.sources && g.sources.length) {
      html += "<h3>출처 <span class=\"n\">" + g.sources.length + "건</span></h3><ul class=\"src-list\">" +
        g.sources.map(function (s) {
          return '<li><span class="outlet">' + esc(s.outlet) + '</span><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' +
            esc(s.title) + "</a>" + (s.date ? '<span style="color:var(--muted);font-size:10.5px;white-space:nowrap">' + esc(dateShort(s.date)) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    html += '<div class="front-detail-links">' +
      (g.official ? '<a href="' + esc(g.official.url) + '" target="_blank" rel="noopener">' + esc(g.official.label) + " →</a>" : "") +
      (org ? '<button type="button" class="linkish" data-org="' + esc(g.orgId) + '">모체 단체 기록 열기 →</button>' : "") + "</div>";
    openDialog(html, "위장·유관 도감 · " + f.label, g.name);
  }

  /* ---------- 거점 지도 ---------- */
  var KMAP_MIN_W = 24;

  function kmapFull() { var vb = state.kmap.viewBox; return { x: 0, y: 0, w: vb[2], h: vb[3] }; }
  function currentView() { return state.zoom || kmapFull(); }
  function kmapLL(lon, lat) { return C.projectPoint(state.kmap.transform, lon, lat); }
  function kmapPoint(f) { var c = f.geometry.coordinates; return kmapLL(c[0], c[1]); }
  function kmapColor(orgId) {
    var o = orgById(orgId);
    return o ? streamOf(o.stream).color : "#8e97a4";
  }
  function filteredLocations() {
    return C.filterLocations(state.locations.features, orgMap(), {
      stream: state.stream, tradition: state.tradition, kind: state.mapKind
    });
  }

  function renderMapBase() {
    var svg = $("#kmap");
    if (!svg) return;
    if (!state.locations || !state.kmap) {
      svg.innerHTML = "";
      $("#kmap-info").innerHTML = '<p class="empty-note">거점 정보를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>';
      return;
    }
    var vb = state.kmap.viewBox;
    var parts = ['<g class="kprovs">'];
    state.kmap.provinces.forEach(function (p) {
      parts.push('<path class="kprov" data-prov="' + esc(p.code) + '" d="' + p.path + '"></path>');
    });
    parts.push("</g><g id=\"kmap-labels\"></g><g id=\"kmap-pins\"></g>");
    svg.innerHTML = parts.join("");
    svg.setAttribute("viewBox", "0 0 " + vb[2] + " " + vb[3]);
    renderMapKindChips();
    renderMapList();
    renderMapInfo();
    renderMapLegend();
    applyZoom();
  }

  function applyZoom() {
    var v = currentView(), svg = $("#kmap");
    if (!svg) return;
    var u = v.w / kmapFull().w;
    svg.style.setProperty("--kw", (0.95 * u).toFixed(4));
    svg.setAttribute("viewBox", [v.x, v.y, v.w, v.h].map(function (n) { return Math.round(n * 100) / 100; }).join(" "));
    renderMapPins();
    renderMapLabels(state.mapClusters);
  }

  /* 핀·묶음과 겹치는 도 이름표는 숨긴다(확대하면 다시 나온다). */
  function renderMapLabels(clusters) {
    var g = $("#kmap-labels");
    if (!g) return;
    var v = currentView(), full = kmapFull();
    var u = v.w / full.w;
    var skip = 19 * u;
    var pts = clusters || [];
    var seas = (state.kmap.seas || []).map(function (sx) {
      return '<text class="sea" x="' + sx.label[0] + '" y="' + sx.label[1] + '" font-size="' + (8.4 * u).toFixed(3) +
        '" stroke-width="' + (2.2 * u).toFixed(3) + '">' + esc(sx.name) + "</text>";
    }).join("");
    g.innerHTML = seas + state.kmap.provinces.map(function (p) {
      for (var i = 0; i < pts.length; i++) {
        var dx = pts[i].x - p.label[0], dy = pts[i].y - p.label[1];
        if (Math.sqrt(dx * dx + dy * dy) < skip) return "";
      }
      return '<text class="klabel" x="' + p.label[0] + '" y="' + p.label[1] + '" font-size="' + (9.2 * u).toFixed(3) +
        '" stroke-width="' + (2.6 * u).toFixed(3) + '">' + esc(p.short) + "</text>";
    }).join("");
  }

  /* 핀 이름표가 서로 겹치면 뒤에 오는 것을 숨긴다(확대하면 자리가 생겨 다시 나온다). */
  function placeLabel(placed, x, baseline, w, h) {
    var box = { x0: x, y0: baseline - h * 0.8, x1: x + w, y1: baseline + h * 0.25 };
    for (var i = 0; i < placed.length; i++) {
      var p = placed[i];
      if (box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0) return false;
    }
    placed.push(box);
    return true;
  }

  function renderMapPins() {
    var g = $("#kmap-pins");
    if (!g) return;
    var v = currentView(), full = kmapFull();
    var unit = v.w / full.w;
    var pts = filteredLocations().map(function (f) {
      var p = kmapPoint(f);
      return { f: f, x: p.x, y: p.y };
    });
    var clusters = C.clusterPoints(pts, 13 * unit);
    state.mapClusters = clusters;
    var r = 5.2 * unit;
    var sw = 0.95 * unit;
    var fs = 8.8 * unit;
    /* 이름표 배치는 선택된 핀을 먼저 잡고, 나머지는 앞 순서부터 빈 자리에만 넣는다. */
    var placed = [];
    var labelOn = {};
    /* 묶음 원과 다른 핀의 점 위에는 이름표를 올리지 않는다. */
    pts.forEach(function (p) {
      placed.push({ x0: p.x - r * 1.2, y0: p.y - r * 1.2, x1: p.x + r * 1.2, y1: p.y + r * 1.2 });
    });
    clusters.forEach(function (cl) {
      if (cl.items.length < 2) return;
      var n = cl.items.length;
      var rr = 8.6 * unit * (n > 6 ? 1.45 : n > 3 ? 1.2 : 1);
      placed.push({ x0: cl.x - rr, y0: cl.y - rr, x1: cl.x + rr, y1: cl.y + rr });
    });
    clusters.filter(function (cl) { return cl.items.length === 1; })
      .sort(function (a, b) {
        var sa = state.mapSelected === a.items[0].f.properties.id ? 0 : 1;
        var sb = state.mapSelected === b.items[0].f.properties.id ? 0 : 1;
        return sa - sb;
      }).forEach(function (cl) {
        var it = cl.items[0], pr = it.f.properties, org = orgById(pr.orgId) || {};
        var short = org.short || pr.name;
        if (unit >= 0.55 && state.mapSelected !== pr.id) { labelOn[pr.id] = false; return; }
        labelOn[pr.id] = placeLabel(placed, it.x + r * 1.7, it.y + 3.1 * unit, short.length * fs * 0.92, fs);
      });
    var out = [];
    clusters.forEach(function (cl, i) {
      if (cl.items.length > 1) {
        var n = cl.items.length;
        var rr = 8.6 * unit * (n > 6 ? 1.45 : n > 3 ? 1.2 : 1);
        out.push('<g class="kcluster" data-cluster="' + i + '" tabindex="0" role="button" aria-label="거점 ' + n +
          '곳 묶음 — 눌러서 확대"><circle cx="' + cl.x + '" cy="' + cl.y + '" r="' + rr + '" stroke-width="' + sw + '"></circle>' +
          '<text x="' + cl.x + '" y="' + (cl.y + rr * 0.42) + '" font-size="' + (rr * 1.25) + '">' + n + "</text></g>");
        return;
      }
      var it = cl.items[0], pr = it.f.properties;
      var org = orgById(pr.orgId) || {};
      var sel = state.mapSelected === pr.id;
      var label = (org.short || pr.name) + " — " + pr.name + " (" + pr.kind + ")";
      out.push('<g class="kpin" data-loc="' + esc(pr.id) + '" tabindex="0" role="button" aria-label="' + esc(label) + '">' +
        "<title>" + esc(pr.name) + " · " + esc(pr.kind) + "</title>" +
        '<circle class="hit" cx="' + it.x + '" cy="' + it.y + '" r="' + (r * 2.6) + '" fill="transparent"></circle>' +
        (sel ? '<circle class="ring" cx="' + it.x + '" cy="' + it.y + '" r="' + (r * 2.1) + '" stroke-width="' + (1.3 * unit) + '"></circle>' : "") +
        '<circle class="dot" cx="' + it.x + '" cy="' + it.y + '" r="' + r + '" fill="' + kmapColor(pr.orgId) + '" stroke-width="' + sw + '"></circle>' +
        (labelOn[pr.id] ? '<text x="' + (it.x + r * 1.7) + '" y="' + (it.y + 3.1 * unit) + '" font-size="' + fs +
          '" stroke-width="' + (1.9 * unit) + '">' + esc(org.short || pr.name) + "</text>" : "") + "</g>");
    });
    g.innerHTML = out.join("");
  }

  function renderMapKindChips() {
    var box = $("#map-kind");
    if (!box || !state.locations) return;
    var kinds = [];
    state.locations.features.forEach(function (f) {
      if (kinds.indexOf(f.properties.kind) === -1) kinds.push(f.properties.kind);
    });
    var order = ["본부", "연수원·수련원", "성지·의전", "역사적 거점"];
    kinds.sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
    var html = '<button type="button" data-kind="all" aria-pressed="' + (state.mapKind === "all") + '">전체</button>';
    kinds.forEach(function (k) {
      html += '<button type="button" data-kind="' + esc(k) + '" aria-pressed="' + (state.mapKind === k) + '">' + esc(k) + "</button>";
    });
    box.innerHTML = html;
  }

  function renderMapLegend() {
    var box = $("#kmap-legend");
    if (!box || !state.locations) return;
    var locs = filteredLocations();
    box.innerHTML = state.data.streams.map(function (s) {
      var n = locs.filter(function (f) {
        var o = orgById(f.properties.orgId);
        return o && o.stream === s.id;
      }).length;
      return n ? '<span class="lg"><span class="sw" style="background:' + s.color + '"></span>' + esc(s.name) + " " + n + "</span>" : "";
    }).join("") + '<span class="lg">〈숫자〉= 겹친 거점 묶음</span>';
  }

  /* 거점 데이터가 없는 단체 — 목록은 데이터에서 계산하고, 사유만 여기에 적는다. */
  var MAP_MISSING_REASON = {
    ansany: "사건·판결 기록이 중심이고 교회 건물·간판 같은 현장 표식이 확인되지 않아 좌표를 넣지 않았습니다"
  };
  function mapMissingNote() {
    var pinned = {};
    state.locations.features.forEach(function (f) { pinned[f.properties.orgId] = 1; });
    var rows = allItems().filter(function (o) { return !pinned[o.id]; }).map(function (o) {
      return "<strong>" + esc(o.short || o.name) + "</strong> — " +
        esc(MAP_MISSING_REASON[o.id] || "좌표를 확인하지 못했습니다") + ".";
    });
    return rows.length ? rows.join(" ") + " 개별 지부·사적 주소도 넣지 않았습니다."
      : "모든 단체에 공개된 거점이 있습니다. 개별 지부·사적 주소는 넣지 않았습니다.";
  }

  function mapQueryOf(pr) { return pr.name + " " + pr.address; }
  function naverUrl(pr) { return "https://map.naver.com/p/search/" + encodeURIComponent(mapQueryOf(pr)); }
  function kakaoUrl(pr) { return "https://map.kakao.com/?q=" + encodeURIComponent(mapQueryOf(pr)); }
  function googleUrl(coords) {
    return "https://www.google.com/maps/search/?api=1&query=" + coords[1] + "," + coords[0];
  }

  function renderMapInfo() {
    var box = $("#kmap-info");
    if (!box || !state.locations) return;
    var locs = filteredLocations();
    var sel = null;
    locs.forEach(function (f) { if (f.properties.id === state.mapSelected) sel = f; });
    if (!sel) {
      var orgIds = {};
      state.locations.features.forEach(function (f) { orgIds[f.properties.orgId] = 1; });
      box.innerHTML = '<p class="kicker">거점 지도</p><h3>공식 거점 ' + locs.length + "곳</h3>" +
        '<p class="empty-note">' + (locs.length
          ? "핀이 겹치는 곳은 숫자 묶음으로 보입니다. <strong>묶음을 누르면 그 일대로 확대</strong>되고, 핀을 누르면 거점 요약이 열립니다."
          : "이 필터에 해당하는 거점이 없습니다. 흐름·계통·종류를 바꿔 보세요.") + "</p>" +
        '<dl class="kfacts" style="margin-top:12px"><div><dt>수록 거점</dt><dd>' + state.locations.features.length +
        "곳 · 단체 " + Object.keys(orgIds).length + "곳</dd></div><div><dt>수록 기준</dt><dd>공식 본부·연수원·역사적 거점</dd></div>" +
        "<div><dt>제외</dt><dd>개별 지부·사적 주소</dd></div></dl>" +
        '<p class="ksrc">좌표 정밀도는 항목마다 다릅니다(건물 · 부지 · 동 · 일대). 각 거점의 정밀도와 출처는 핀을 누르거나 아래 목록에서 확인하세요.</p>' +
        '<div class="kacts" style="margin-top:12px"><a href="#export-box">거점 파일 내려받기 ↓</a></div>' +
        '<h4 class="kmore-h">지도에 넣지 않은 단체</h4>' +
        '<p class="ksrc">' + mapMissingNote() + "</p>" +
        '<h4 class="kmore-h">정밀도 표기</h4>' +
        '<p class="ksrc"><strong>건물</strong> 도로명주소 건물 단위 · <strong>부지</strong> 단지·부지 단위 · <strong>일대</strong> 보도 기반 추정(터 비정 불가) · <strong>동</strong> 행정동 단위</p>';
      return;
    }
    var pr = sel.properties, coords = sel.geometry.coordinates;
    var org = orgById(pr.orgId) || { name: pr.orgId, short: pr.orgId };
    var s = streamOf(org.stream);
    box.innerHTML = '<p class="kicker">' + esc(pr.kind) + " · " + esc(pr.status) + "</p>" +
      "<h3>" + esc(pr.name) + "</h3>" +
      '<p class="addr">' + esc(pr.address) + "</p>" +
      '<dl class="kfacts">' +
      "<div><dt>단체</dt><dd>" + esc(org.short || org.name) + " · " + esc(s.name) + "</dd></div>" +
      "<div><dt>좌표 정밀도</dt><dd>" + esc(pr.precision) + "</dd></div>" +
      "<div><dt>좌표</dt><dd>" + Number(coords[1]).toFixed(4) + ", " + Number(coords[0]).toFixed(4) + "</dd></div>" +
      "<div><dt>기준</dt><dd>" + esc(pr.basis) + "</dd></div></dl>" +
      '<div class="kacts">' +
      '<button type="button" class="primary" data-org="' + esc(pr.orgId) + '">단체 기록 열기 →</button>' +
      '<a href="' + esc(naverUrl(pr)) + '" target="_blank" rel="noopener">네이버지도</a>' +
      '<a href="' + esc(kakaoUrl(pr)) + '" target="_blank" rel="noopener">카카오맵</a>' +
      '<a href="' + esc(googleUrl(coords)) + '" target="_blank" rel="noopener">Google 지도</a></div>' +
      (pr.note ? '<p class="note">' + esc(pr.note) + "</p>" : "") +
      '<p class="ksrc">출처 · ' + (pr.sources || []).map(function (x) {
        return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.outlet) + " " + esc(x.title) + "</a>";
      }).join(" · ") + "</p>";
  }

  function renderMapList() {
    var box = $("#kmap-list");
    if (!box || !state.locations) return;
    var locs = filteredLocations();
    var cnt = $("#map-count");
    if (cnt) cnt.textContent = locs.length + "곳 / 전체 " + state.locations.features.length + "곳";
    var sub = $("#map-sub");
    if (sub) sub.textContent = state.locations.features.length + "곳 · 단체 " + (function () {
      var ids = {};
      state.locations.features.forEach(function (f) { ids[f.properties.orgId] = 1; });
      return Object.keys(ids).length;
    })() + "곳";
    if (!locs.length) {
      box.innerHTML = '<p class="empty">이 필터에 해당하는 거점이 없습니다.</p>';
      return;
    }
    box.innerHTML = locs.map(function (f) {
      var pr = f.properties;
      var org = orgById(pr.orgId) || {};
      return '<button type="button" class="kloc" data-loc="' + esc(pr.id) + '" aria-current="' + (state.mapSelected === pr.id ? "true" : "false") +
        '" style="--s-color:' + kmapColor(pr.orgId) + '">' +
        '<span class="bar"></span><span class="tx"><strong>' + esc(pr.name) + '</strong><span class="sub">' +
        esc((org.short || pr.orgId) + " · " + pr.kind + " · " + pr.region + " · " + pr.precision) + "</span></span>" +
        '<span class="go" aria-hidden="true">→</span></button>';
    }).join("");
  }

  function selectLocation(id) {
    state.mapSelected = id;
    renderMapPins();
    renderMapInfo();
    renderMapList();
    var info = $("#kmap-info");
    if (info && window.innerWidth < 981) {
      try { info.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch { /* 스크롤을 지원하지 않는 환경은 그냥 둔다 */ }
    }
  }

  function setZoom(v) {
    var full = kmapFull();
    if (!v) { state.zoom = null; applyZoom(); return; }
    var w = Math.max(KMAP_MIN_W, Math.min(full.w, v.w));
    var h = w * full.h / full.w;
    var x = Math.max(0, Math.min(full.w - w, v.x));
    var y = Math.max(0, Math.min(full.h - h, v.y));
    state.zoom = (w >= full.w - 0.5) ? null : { x: x, y: y, w: w, h: h };
    applyZoom();
  }

  function zoomAt(factor) {
    var v = currentView(), full = kmapFull();
    var w = v.w * factor;
    var h = w * full.h / full.w;
    setZoom({ x: v.x + v.w / 2 - w / 2, y: v.y + v.h / 2 - h / 2, w: w });
  }

  function zoomBox(points, pad) {
    if (!points || !points.length) return;
    var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    points.forEach(function (p) {
      minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x);
      miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y);
    });
    var full = kmapFull();
    var P = pad || 22;
    var w = Math.max((maxx - minx) + P * 2, 46);
    var h = w * full.h / full.w;
    var cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    setZoom({ x: cx - w / 2, y: cy - h / 2, w: w });
  }

  function zoomSeoul() {
    var a = kmapLL(126.55, 37.86), b = kmapLL(127.50, 36.95);
    zoomBox([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], 8);
  }

  /* ---------- 교단 규정 · 판결 ---------- */
  function timelineData() {
    var t = state.timeline;
    return t && Array.isArray(t.items) ? t : null;
  }

  function timelineKindLabel(id) {
    var t = timelineData();
    if (!t) return id;
    var k = (t.kinds || []).filter(function (x) { return x.id === id; })[0];
    return k ? k.label : id;
  }

  function renderTimelineChips() {
    var t = timelineData();
    var box = $("#timeline-chips");
    if (!box) return;
    if (!t) { box.innerHTML = ""; return; }
    var counts = C.timelineCounts(t.items);
    var chips = [{ id: "all", label: "전체" }].concat((t.kinds || []).map(function (k) { return { id: k.id, label: k.label }; }));
    box.innerHTML = chips.map(function (c) {
      var n = c.id === "all" ? counts.all : (counts[c.id] || 0);
      return '<button type="button" data-tl-kind="' + esc(c.id) + '" aria-pressed="' +
        (state.timelineKind === c.id ? "true" : "false") + '">' + esc(c.label) +
        ' <span class="tl-n">' + n + "</span></button>";
    }).join("");
  }

  function renderTimelineList() {
    var t = timelineData();
    var box = $("#timeline");
    if (!box) return;
    if (!t) { box.innerHTML = ""; return; }
    var list = C.timelineFilter(t.items, state.timelineKind);
    box.innerHTML = list.map(function (it) {
      var tone = it.status && it.status.tone ? it.status.tone : "info";
      var stateCls = tone === "final" ? "final" : (tone === "pending" ? "pending" : "clear");
      var orgLinks = (it.orgs || []).map(function (id) {
        var org = state.data.orgs.filter(function (o) { return o.id === id; })[0];
        if (!org) return "";
        return '<a href="/org/' + esc(id) + '/" data-org="' + esc(id) + '">' + esc(org.short || org.name) + "</a>";
      }).filter(Boolean).join(" · ");
      var src = (it.sources || []).map(function (s) {
        return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.outlet) + "</a>" +
          (s.date ? ' <span class="when">' + esc(dateShort(s.date)) + "</span>" : "");
      }).join(" · ");
      return '<li class="tl-item" data-kind="' + esc(it.kind) + '" data-tone="' + esc(tone) + '">' +
        '<time class="tl-date" datetime="' + esc(it.date) + '">' + esc(dateShort(it.date)) + "</time>" +
        '<div class="tl-body">' +
          '<p class="tl-head"><span class="tl-kind ' + esc(it.kind) + '">' + esc(timelineKindLabel(it.kind)) + "</span>" +
            "<strong>" + esc(it.title) + "</strong>" +
            (it.status && it.status.label ? '<span class="state ' + stateCls + '">' + esc(it.status.label) + "</span>" : "") +
          "</p>" +
          '<p class="tl-sum">' + esc(it.summary) + "</p>" +
          (orgLinks ? '<p class="tl-org">관련 단체 — ' + orgLinks + "</p>" : "") +
          (src ? '<p class="tl-src">출처 — ' + src + "</p>" : "") +
        "</div></li>";
    }).join("");
  }

  function renderTimeline() {
    var t = timelineData();
    var range = $("#timeline-range");
    if (range) range.textContent = t ? (t.range || "") : "";
    var intro = $("#timeline-intro");
    if (intro) intro.textContent = t ? (t.intro || "") : "";
    var note = $("#timeline-note");
    if (note) note.innerHTML = t && t.note ? "<h3>읽는 법</h3><p>" + esc(t.note) + "</p>" : "";
    renderTimelineChips();
    renderTimelineList();
  }

  function renderRulings() {
    renderTimeline();
    var rulings = state.data.rulings;
    $("#level-legend").innerHTML = rulings.levels.map(function (l) {
      return '<span class="lv"><span class="dot ' + l.tone + '"></span>' + esc(l.label) + "</span>";
    }).join("");

    var bodies = state.data.bodies;
    var items = allItems().filter(function (i) { return !isNonChristian(i) && !isCatholicRuled(i); }).sort(function (a, b) {
      var sa = state.data.streams.findIndex(function (s) { return s.id === a.stream; });
      var sb = state.data.streams.findIndex(function (s) { return s.id === b.stream; });
      return sa - sb || String(a.name).localeCompare(String(b.name), "ko");
    });
    var matrix = C.buildMatrix(items, bodies);

    var head = '<thead><tr><th class="row-head" scope="col">단체</th>' +
      bodies.map(function (b) { return '<th scope="col">' + esc(b) + "</th>"; }).join("") + "</tr></thead>";
    var body = matrix.rows.map(function (row) {
      var cells = bodies.map(function (b) {
        var r = row.cells[b];
        if (!r) return '<td class="cell none"><span class="lbl">—</span></td>';
        var tone = LEVEL_TONE[r.level] || "none";
        return '<td class="cell ' + tone + '" title="' + esc(b + " " + r.level + (r.year ? " (" + r.year + ")" : "") + (r.note ? " — " + r.note : "")) + '">' +
          '<span class="dot"></span><span class="lbl">' + esc(r.level) + "</span>" +
          (r.year ? '<span class="yr">' + r.year + "</span>" : "") + "</td>";
      }).join("");
      return '<tr><th class="row-head" scope="row"><button type="button" data-org="' + esc(row.item.id) + '">' +
        esc(row.item.short || row.item.name) +
        '<span class="sub">' + esc(streamOf(row.item.stream).name) + "</span></button></th>" + cells + "</tr>";
    }).join("");
    $("#matrix").innerHTML = '<caption class="sr-only">단체별 교단 규정 비교 — ‘—’는 확인된 결의를 찾지 못했다는 뜻</caption>' + head + "<tbody>" + body + "</tbody>";

    var outside = allItems().filter(isNonChristian);
    var catholic = allItems().filter(function (i) { return !isNonChristian(i) && isCatholicRuled(i); });
    var noteBox = $("#matrix-note");
    if (noteBox) {
      var notes = [];
      if (outside.length) {
        notes.push('<p>비기독교 신흥종교 ' + outside.length + "곳(" + outside.map(function (o) {
            return '<button type="button" class="linkish" data-org="' + esc(o.id) + '">' + esc(o.short || o.name) + "</button>";
          }).join("·") + ")은 기독교 교단의 교리 판단 대상이 아니므로 이 표에서 제외했다. 교계·사회 논란과 판결 기록은 각 단체 카드에 적었다.</p>");
      }
      if (catholic.length) {
        notes.push('<p>천주교에서 갈라진 사례 ' + catholic.length + "곳(" + catholic.map(function (o) {
            return '<button type="button" class="linkish" data-org="' + esc(o.id) + '">' + esc(o.short || o.name) + "</button>";
          }).join("·") + ")는 개신교 교단 결의의 대상이 아니므로 이 표에서 제외했다. 판단 근거는 천주교 교구 교령·주교회의 공문으로 각 단체 카드에 적었다.</p>");
      }
      noteBox.innerHTML = notes.join("");
    }

    $("#ruling-notes").innerHTML = "<h3>읽는 법</h3><ul>" +
      rulings.reading.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>";

    renderDenomRulings();
    renderRulingLists();
    $("#milestones").innerHTML = rulings.milestones.map(function (m) {
      return '<li><span class="yr">' + esc(m.year) + '</span><span class="tx">' + esc(m.text) + "</span></li>";
    }).join("");
  }

  function renderDenomRulings() {
    var dr = state.data.rulings.denomRulings;
    var box = $("#denom-list");
    var notes = $("#denom-notes");
    if (!box) return;
    if (!dr || !Array.isArray(dr.items) || !dr.items.length) { box.innerHTML = ""; if (notes) notes.innerHTML = ""; return; }

    var groups = {}, order = [];
    dr.items.forEach(function (it) {
      if (!groups[it.body]) { groups[it.body] = []; order.push(it.body); }
      groups[it.body].push(it);
    });
    box.innerHTML = order.map(function (body) {
      var list = groups[body].slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
      var sessions = list.map(function (x) { return x.session; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join("·");
      var lis = list.map(function (it) {
        var tone = LEVEL_TONE[it.level] || "none";
        var src = (it.sources || []).map(function (s) {
          return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.outlet) + "</a>";
        }).join(" · ");
        return '<li data-level="' + esc(it.level) + '">' +
          '<div class="dh"><span class="lvl ' + tone + '">' + esc(it.level) + "</span> <strong>" + esc(it.subject) + "</strong>" +
          (it.orgId ? ' <button type="button" class="linkish" data-org="' + esc(it.orgId) + '">단체 카드</button>' : "") +
          '<span class="dd">' + esc(dateShort(it.date)) + "</span></div>" +
          '<p class="dec">' + esc(it.decision) + "</p>" +
          (it.detail ? '<p class="det">' + esc(it.detail) + "</p>" : "") +
          (it.vote ? '<p class="vote">표결 — ' + esc(it.vote) + "</p>" : "") +
          (it.counter ? '<p class="ctr">반론 — ' + esc(it.counter) + "</p>" : "") +
          (src ? '<p class="src">출처 — ' + src + "</p>" : "") +
          "</li>";
      }).join("");
      return '<section class="denom-group"><h4>' + esc(body) + ' <span class="n">제' + esc(sessions) + "회 · " + list.length + "건</span></h4><ul class=\"denom-items\">" + lis + "</ul></section>";
    }).join("");

    if (!notes) return;
    var up = state.data.rulings.upcoming || [];
    var other = state.data.rulings.otherDecisions || [];
    var html = "";
    if (up.length) {
      html += '<h3>계류·예고 <span class="n">결의 아님</span></h3><ul class="denom-sub">' + up.map(function (u) {
        return "<li><strong>" + esc(u.body) + "</strong> · " + esc(u.subject) + ' <span class="dd">' + esc(u.due) + "</span><br>" + esc(u.note) + "</li>";
      }).join("") + "</ul>";
    }
    if (other.length) {
      html += '<h3>같은 총회의 다른 결정</h3><ul class="denom-sub">' + other.map(function (o) {
        return "<li><strong>" + esc(o.body) + "</strong> 제" + esc(o.session) + "회 · " + esc(o.subject) + " — " + esc(o.text) + "</li>";
      }).join("") + "</ul>";
    }
    html += '<p class="denom-foot">예수교대한하나님의성회(예하성)의 정동수 이단 결의는 위 매트릭스 7개 교단에 들지 않아 별도 줄로 적었습니다. 교단 결의는 신학적 판단이며 법원의 유죄 판단과 다릅니다.</p>';
    notes.innerHTML = html;
  }

  function renderRulingLists() {
    var r = state.data.rulings;
    var filter = state.courtFilter;
    var groups = [
      { key: "final", title: "형사 확정 판결", n: r.criminalFinal.length, items: r.criminalFinal, state: "final", extra: "court" },
      { key: "pending", title: "재판 중 (확정 아님)", n: r.pending.length, items: r.pending, state: "pending", extra: "court" },
      { key: "civil", title: "민사 · 헌법적 판결", n: r.civil.length, items: r.civil, state: "civil", extra: "court" }
    ];
    var html = groups.filter(function (g) { return filter === "all" || filter === g.key; }).map(function (g) {
      var list = g.key === "final" ? C.sortByDateDesc(g.items) : g.items;
      var lis = list.map(function (it) {
        var court = it.court ? '<span class="court">' + esc(it.court) + "</span>" : "";
        var res = g.key === "civil" ? it.result : it.result;
        var note = it.note ? '<span class="note">' + esc(it.note) + "</span>" : "";
        var detail = g.key === "pending" && it.detail ? '<span class="note">' + esc(it.detail) + "</span>" : "";
        var stateLabel = g.key === "pending" ? '<span class="state pending">' + esc(it.status || "진행 중") + "</span>" : "";
        var orgId = it.org;
        var who = orgId
          ? '<button type="button" class="linkish" data-org="' + esc(orgId) + '">' + esc(it.name) + "</button>"
          : esc(it.name);
        return '<li><span class="date">' + esc(dateShort(it.date)) + "</span>" +
          '<span class="who">' + who + stateLabel + court + "</span>" +
          '<span class="res">' + esc(res) + note + detail + "</span></li>";
      }).join("");
      return '<section class="ruling-group" data-group="' + g.key + '"><h3>' + esc(g.title) + ' <span class="n">' + g.n + "건</span></h3><ul class=\"ruling-list\">" + lis + "</ul></section>";
    }).join("");
    $("#ruling-lists").innerHTML = html;
  }

  /* ---------- 포교 수법 ---------- */
  function renderTactics() {
    var t = state.data.tactics;
    $("#tactics-intro").textContent = t.intro;

    $("#funnel").innerHTML = t.funnel.map(function (f) {
      return '<li data-step="' + f.step + '"><span class="step">STEP ' + String(f.step).padStart(2, "0") + "</span>" +
        "<h4>" + esc(f.title) + "</h4><p>" + esc(f.text) + "</p></li>";
    }).join("");

    $("#control-grid").innerHTML = t.control.map(function (c) {
      return "<article><h4>" + esc(c.title) + "</h4><p>" + esc(c.text) + "</p></article>";
    }).join("");

    $("#pullquote").innerHTML = "“" + esc(t.quote.text) + '”<cite>— ' + esc(t.quote.who) + "</cite>";

    $("#route-grid").innerHTML = t.routes.map(function (r) {
      return '<details class="route" data-route="' + esc(r.id) + '">' +
        '<summary><span class="ic" aria-hidden="true">' + r.icon + '</span><span class="ttl">' + esc(r.title) + '</span><span class="sur">' + esc(r.surface) + "</span></summary>" +
        '<div class="body"><p>' + esc(r.real) + "</p>" +
        "<h5>이런 신호</h5><ul>" + r.signals.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" +
        '<p class="src">출처 · ' + esc(r.source) + "</p></div></details>";
    }).join("");

    var fch = $("#front-channels");
    if (fch) {
      var fsum = C.frontChannelSummary(state.fronts, 2);
      fch.innerHTML = fsum.map(function (c) {
        return '<button type="button" class="fchan" data-front-channel="' + esc(c.id) + '">' +
          '<span class="fchan-ic" aria-hidden="true">' + esc(c.icon || "•") + "</span>" +
          '<span class="fchan-body"><strong>' + esc(c.label) + ' <span class="n">' + c.count + "곳</span></strong>" +
          '<span class="fchan-desc">' + esc(c.desc) + "</span>" +
          (c.examples.length ? '<span class="fchan-ex">' + esc(c.examples.join(" · ")) + (c.count > c.examples.length ? " 외" : "") + "</span>" : "") +
          "</span></button>";
      }).join("");
    }

    state.checks = t.checklist.map(function (label, i) { return { i: i, label: label, done: false }; });
    $("#check-total").textContent = String(state.checks.length);
    $("#checklist").innerHTML = state.checks.map(function (c) {
      return '<li><label><input type="checkbox" data-check="' + c.i + '"><span>' + esc(c.label) + "</span></label></li>";
    }).join("");
    updateCheckProgress();

    $("#exit-grid").innerHTML = t.afterExit.map(function (e) {
      return "<article><h4>" + esc(e.title) + "</h4><p>" + esc(e.text) + "</p></article>";
    }).join("");

    $("#trend-list").innerHTML = t.trends.map(function (tr) {
      return '<li><span class="t">' + esc(tr.title) + '</span><span class="d">' + esc(tr.text) + "</span></li>";
    }).join("");

    $("#help-list").innerHTML = t.help.map(function (h) {
      return '<li><a href="' + esc(h.url) + '" target="_blank" rel="noopener">' + esc(h.name) + "</a>" +
        '<span class="d">' + esc(h.desc) + "</span></li>";
    }).join("");

    $("#tactics-sources").innerHTML = "출처 · " + t.sources.map(function (s) {
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.outlet) + " " + esc(s.title) + "</a>";
    }).join(" · ");
  }

  function updateCheckProgress() {
    var done = state.checks.filter(function (c) { return c.done; }).length;
    var total = state.checks.length || 1;
    $("#check-count").textContent = String(done);
    $("#check-bar").style.width = Math.round((done / total) * 100) + "%";
  }

  /* ---------- 수법 감별 퀴즈 ---------- */
  function buildQuiz() {
    var items = C.buildQuizItems(state.tacticsByGroup, { routes: state.data.tactics.routes });
    if (!items.length) return null;
    state.quiz.items = items;
    state.quiz.i = 0;
    state.quiz.answers = [];
    state.quiz.done = false;
    return state.quiz.items;
  }
  function resetQuiz() {
    if (!buildQuiz()) return false;
    renderQuiz();
    return true;
  }
  function quizGradeChip(grade) {
    var g = esc(grade || "-");
    if (grade === "C" || grade === "D") {
      return '<span class="badge mid q-grade">근거 낮음 · ' + g + "</span>";
    }
    return '<span class="badge low q-grade">근거 ' + g + "</span>";
  }
  function quizSourcesHtml(sources) {
    if (!sources || !sources.length) return "";
    return '<ul class="qr-src">' + sources.map(function (s) {
      return "<li><span class=\"outlet\">" + esc(s.outlet) + "</span><a href=\"" + esc(s.url) + "\" target=\"_blank\" rel=\"noopener\">" + esc(s.title) + "</a>" +
        (s.date ? ' <span class="when">' + esc(dateShort(s.date)) + "</span>" : "") + "</li>";
    }).join("") + "</ul>";
  }
  function renderQuizQuestion() {
    var q = state.quiz.items[state.quiz.i];
    var ans = state.quiz.answers[state.quiz.i];
    var body = $("#quiz-body");
    var actions = $("#quiz-actions");
    var letters = ["A", "B", "C", "D"];
    var html = '<article class="quiz-card" data-qid="' + esc(q.id) + '">' +
      '<p class="quiz-kicker"><span class="qno">SIGNAL ' + String(state.quiz.i + 1).padStart(2, "0") + "</span>" +
      (q.routeHint ? '<span class="qroute">' + esc(q.routeHint) + "</span>" : "") + "</p>" +
      '<h3 class="quiz-q">' + esc(q.prompt) + "</h3>" +
      '<div class="quiz-options" role="group" aria-label="보기 4개">' + q.choices.map(function (c, idx) {
        var cls = "quiz-opt";
        if (ans) {
          if (c.key === q.correctKey) cls += " right";
          else if (c.key === ans.key) cls += " wrong";
          else cls += " dim";
        }
        return '<button type="button" class="' + cls + '" data-choice="' + esc(c.key) + '"' + (ans ? " disabled" : "") + ">" +
          '<span class="k" aria-hidden="true">' + letters[idx] + '</span><span class="v">' + esc(c.label) + "</span></button>";
      }).join("") + "</div></article>";

    if (ans) {
      var picked = null;
      q.choices.forEach(function (c) { if (c.key === ans.key) picked = c; });
      html += '<div class="quiz-result ' + (ans.ok ? "ok" : "no") + '" role="status">' +
        '<p class="qr-verdict">' + (ans.ok ? "정답입니다" : "아쉽습니다") + ' — ' + esc(q.correctLabel) + "</p>" +
        (ans.ok ? "" : '<p class="qr-picked">고른 보기 · ' + esc(picked ? picked.label : "-") + "</p>") +
        '<p class="qr-line"><strong>' + (q.common ? "특정 단체에만 해당하지 않는 장면입니다" : esc(q.groupName)) + "</strong>" +
        (q.intro ? " — " + esc(q.intro) : "") + "</p>" +
        '<div class="qr-sig"><p class="qr-label">확인된 신호</p><p class="qr-text">' + esc(q.text) + "</p>" +
        (q.why ? '<p class="qr-why">' + esc(q.why) + "</p>" : "") + "</div>" +
        '<p class="qr-foot">' + quizGradeChip(q.grade) + (q.common ? "" : ' <a class="qr-org" href="#archive" data-org-link="' + esc(q.groupOrg) + '">단체 기록 열기 →</a>') + "</p>" +
        quizSourcesHtml(q.sources) + "</div>";
    }
    body.innerHTML = html;

    if (!ans) {
      actions.innerHTML = '<p class="quiz-hint">보기를 고르면 정답과 근거가 열립니다 · 키보드 1~4</p>';
    } else {
      var last = state.quiz.i === state.quiz.items.length - 1;
      actions.innerHTML = '<button type="button" class="quiz-next" data-act="' + (last ? "finish" : "next") + '">' +
        (last ? "결과 보기" : "다음 문제") + ' <span aria-hidden="true">→</span></button>';
      actions.querySelector(".quiz-next").focus();
    }
    var done = C.quizScore(state.quiz.items, state.quiz.answers);
    $("#quiz-n").textContent = String(state.quiz.i + 1);
    $("#quiz-total").textContent = String(state.quiz.items.length);
    $("#quiz-score").textContent = "정답 " + done;
    $("#quiz-bar").style.width = Math.round(((state.quiz.i + (ans ? 1 : 0)) / state.quiz.items.length) * 100) + "%";
    $("#quiz-sub").textContent = state.quiz.items.length + "문제 · " + C.quizPool(state.tacticsByGroup).groups.length + "개 단체";
  }
  function renderQuizResult() {
    var body = $("#quiz-body");
    var actions = $("#quiz-actions");
    var items = state.quiz.items;
    var answers = state.quiz.answers;
    var score = C.quizScore(items, answers);
    var missed = items.filter(function (q, i) { return answers[i] && !answers[i].ok; });
    var line = score === items.length ? "모든 신호를 알아봤습니다. 이 정도면 감별 준비는 된 셈입니다."
      : score >= 7 ? "대부분 알아봤습니다. 놓친 신호만 다시 보면 충분합니다."
      : score >= 4 ? "절반쯤 알아봤습니다. 아래 '놓친 신호'를 한 번 더 읽어 보세요."
      : "처음이라면 정상입니다. 놓친 신호를 읽는 것만으로도 예방 효과가 있습니다.";
    var html = '<article class="quiz-score-card">' +
      '<p class="qs-kicker">RESULT</p>' +
      '<p class="qs-number"><strong>' + score + "</strong><span>/ " + items.length + "</span></p>" +
      '<p class="qs-line">' + esc(line) + "</p>" +
      '<p class="qs-note">"공통 수법"은 여러 단체가 함께 쓰는 방식이라 어느 한 단체의 정답이 될 수 없습니다.</p>' +
      "</article>" +
      '<h3 class="block-title">' + (missed.length ? "내가 놓친 신호 <span class=\"mini\">" + missed.length + "건</span>" : "놓친 신호 <span class=\"mini\">없음</span>") + "</h3>" +
      (missed.length ? '<ul class="quiz-missed">' + missed.map(function (q) {
        return "<li><p class=\"qm-prompt\">" + esc(q.prompt) + "</p>" +
          '<p class="qm-ans">정답 · ' + esc(q.correctLabel) + " " + quizGradeChip(q.grade) + "</p>" +
          '<p class="qm-text">' + esc(q.text) + "</p>" + quizSourcesHtml(q.sources) + "</li>";
      }).join("") + "</ul>" : '<p class="quiz-perfect">10문제를 모두 맞혔습니다. 그래도 낯선 모임에서는 체크리스트를 한 번 더 확인하세요.</p>');
    body.innerHTML = html;
    actions.innerHTML = '<button type="button" class="quiz-next" data-act="restart">다시 하기</button>' +
      '<button type="button" class="quiz-ghost" data-act="share">공유 링크 복사</button>' +
      '<button type="button" class="quiz-ghost" data-act="checklist">자가 점검 체크리스트</button>' +
      '<button type="button" class="quiz-ghost" data-act="help">도움받을 곳</button>';
    $("#quiz-n").textContent = String(items.length);
    $("#quiz-score").textContent = "정답 " + score;
    $("#quiz-bar").style.width = "100%";
    actions.querySelector(".quiz-next").focus();
  }
  function renderQuiz() {
    var body = $("#quiz-body");
    if (!body) return;
    if (!state.tacticsByGroup) {
      body.innerHTML = '<p class="empty">퀴즈를 불러오지 못했습니다. 포교 수법 화면은 그대로 볼 수 있습니다.</p>';
      $("#quiz-actions").innerHTML = '<button type="button" class="quiz-ghost" data-goto-view="tactics">포교 수법 · 예방으로 이동</button>';
      return;
    }
    $("#quiz-sub").textContent = state.quiz.items ? state.quiz.items.length + "문제" : "10문제";
    if (!state.quiz.items) { if (!buildQuiz()) return; }
    if (state.quiz.done) renderQuizResult();
    else renderQuizQuestion();
  }
  function answerQuiz(key) {
    if (state.quiz.done || !state.quiz.items) return;
    if (state.quiz.answers[state.quiz.i]) return;
    var q = state.quiz.items[state.quiz.i];
    state.quiz.answers[state.quiz.i] = { key: key, ok: key === q.correctKey };
    renderQuizQuestion();
  }
  function nextQuiz() {
    if (state.quiz.i >= state.quiz.items.length - 1) {
      state.quiz.done = true;
      renderQuizResult();
    } else {
      state.quiz.i += 1;
      renderQuizQuestion();
    }
    var shell = $(".quiz-shell");
    if (shell && shell.getBoundingClientRect().top < -80) {
      var y = shell.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo(0, y);
    }
  }
  function copyQuizLink(btn) {
    var score = C.quizScore(state.quiz.items, state.quiz.answers);
    var url = location.origin + location.pathname + "#quiz";
    var text = "kult-archive 수법 감별 퀴즈 — " + state.quiz.items.length + "문제 중 " + score + "개 정답 · " + url;
    var done = function () {
      btn.textContent = "복사됨";
      setTimeout(function () { btn.textContent = "공유 링크 복사"; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt("아래 링크를 복사하세요", text); });
    } else {
      window.prompt("아래 링크를 복사하세요", text);
    }
  }
  function bindQuiz() {
    var view = $("#view-quiz");
    if (!view) return;
    view.addEventListener("click", function (e) {
      var opt = e.target.closest ? e.target.closest("[data-choice]") : null;
      if (opt && !opt.disabled) { answerQuiz(opt.getAttribute("data-choice")); return; }
      var org = e.target.closest ? e.target.closest("[data-org-link]") : null;
      if (org) { e.preventDefault(); openOrgDetail(org.getAttribute("data-org-link")); return; }
      var act = e.target.closest ? e.target.closest("[data-act]") : null;
      if (!act) return;
      var name = act.getAttribute("data-act");
      if (name === "next" || name === "finish") nextQuiz();
      else if (name === "restart") resetQuiz();
      else if (name === "share") copyQuizLink(act);
      else if (name === "checklist") { track("prevention_click", { target: "checklist", source: "quiz" }); setView("tactics"); scrollToTactics(".checklist-wrap"); }
      else if (name === "help") { track("prevention_click", { target: "help", source: "quiz" }); setView("tactics"); scrollToTactics("#help-list"); }
    });
    view.addEventListener("keydown", function (e) {
      if (state.quizMode !== "quiz") return;
      if (state.quiz.done || !state.quiz.items || state.quiz.answers[state.quiz.i]) return;
      if (e.key >= "1" && e.key <= "4") {
        var q = state.quiz.items[state.quiz.i];
        var choice = q.choices[Number(e.key) - 1];
        if (choice) { e.preventDefault(); answerQuiz(choice.key); }
      }
    });
  }
  function scrollToTactics(sel) {
    var el = $(sel);
    if (!el) return;
    var y = el.getBoundingClientRect().top + window.scrollY - 64;
    window.scrollTo(0, y);
  }

  /* ---------- 포교 시나리오 체험 ---------- */
  function currentScenario() {
    return state.scenarios ? C.scenarioById(state.scenarios, state.scenario.id) : null;
  }
  function scenarioOrgName(id) {
    var o = orgById(id);
    return o ? (o.short || o.name) : id;
  }
  function scenarioGroupOrgs(sc) {
    var list = C.scenarioRoutesOf(state.tacticsByGroup, sc.route).map(function (g) { return g.org; });
    return list.length ? list : (sc.groups || [sc.org]).slice();
  }
  function setScenarioFlagCount(n) {
    var el = $("#scenario-flags");
    if (el) el.innerHTML = "빨간 신호 <strong>" + n + "</strong>";
  }
  function scenarioSignalItem(s, step) {
    return '<li class="sc-sig">' +
      (step ? '<span class="sf-step">STEP ' + String(step).padStart(2, "0") + "</span>" : "") +
      '<p class="sc-sig-head"><span class="badge neutral">' + esc(s.short) + "</span>" + quizGradeChip(s.grade) +
      (s.org ? '<button type="button" class="linkish" data-org-link="' + esc(s.org) + '">' + esc(s.short) + " 기록 열기 →</button>" : "") +
      "</p>" +
      '<p class="sc-sig-text">' + esc(s.text) + "</p>" + quizSourcesHtml(s.sources) + "</li>";
  }
  function scenarioSubText() {
    if (!state.scenarios) return;
    var counts = state.scenarios.scenarios.map(function (s) { return C.scenarioStepCount(s); });
    var min = Math.min.apply(null, counts);
    var max = Math.max.apply(null, counts);
    $("#scenario-sub").textContent = state.scenarios.scenarios.length + "개 경로 · " + (min === max ? min : min + "~" + max) + "단계";
  }
  function renderScenarioPick() {
    var grid = $("#scenario-grid");
    if (!grid) return;
    if (!state.scenarios) {
      grid.innerHTML = '<p class="empty">시나리오를 불러오지 못했습니다. 포교 수법 화면은 그대로 볼 수 있습니다.</p>';
      return;
    }
    grid.innerHTML = state.scenarios.scenarios.map(function (sc) {
      var refs = C.scenarioSignalRefs(sc);
      return '<article class="sc-card" data-scenario="' + esc(sc.id) + '">' +
        '<p class="sc-card-kicker"><span class="ic" aria-hidden="true">' + sc.icon + '</span><span class="rt">' + esc(sc.routeLabel) + "</span>" +
        (state.scenario.seen[sc.id] ? '<span class="done">체험 완료</span>' : "") + "</p>" +
        '<h3 class="sc-card-title">' + esc(sc.title) + "</h3>" +
        '<p class="sc-card-intro">' + esc(sc.intro) + "</p>" +
        '<p class="sc-card-meta">' + C.scenarioStepCount(sc) + "단계 · 빨간 신호 " + refs.length + "개 · " + (sc.groups || [sc.org]).map(scenarioOrgName).join(" · ") + "</p>" +
        '<button type="button" class="sc-start" data-start="' + esc(sc.id) + '">체험 시작 <span aria-hidden="true">→</span></button>' +
        "</article>";
    }).join("");
  }
  function renderScenarioNode() {
    var sc = currentScenario();
    if (!sc) return;
    var node = C.scenarioNode(sc, state.scenario.node);
    if (!node) return;
    var idx = C.scenarioNodeIndex(sc, node.id);
    var total = C.scenarioStepCount(sc);
    var flags = C.scenarioFlags(state.tacticsByGroup, sc, state.scenario.path);
    var stepFlags = flags.filter(function (f) { return f.step === idx + 1; });
    var choices = C.scenarioChoices(sc, node.id);
    $("#scenario-body").innerHTML = '<article class="scenario-card" data-node="' + esc(node.id) + '">' +
      '<p class="sc-kicker"><span class="sno">STEP ' + String(idx + 1).padStart(2, "0") + "</span>" +
      '<span class="sroute">' + sc.icon + " " + esc(sc.routeLabel) + "</span></p>" +
      '<h3 class="sc-title">' + esc(node.title) + "</h3>" +
      '<p class="sc-situation">' + esc(node.situation) + "</p>" +
      '<div class="sc-signals"><p class="sc-label">이 단계의 빨간 신호 <span class="n">' + stepFlags.length + "개</span></p>" +
      (stepFlags.length ? '<ul class="sc-sig-list">' + stepFlags.map(function (s) { return scenarioSignalItem(s); }).join("") + "</ul>"
        : '<p class="sc-sig-empty">이 단계에서는 아직 단체별 신호가 드러나지 않았습니다.</p>') + "</div>" +
      '<div class="sc-choices" role="group" aria-label="대응 선택">' + choices.map(function (ch) {
        return '<button type="button" class="sc-choice ' + (ch.key === "leave" ? "leave" : "stay") + '" data-sc-choice="' + ch.key + '">' +
          '<span class="k">' + (ch.key === "leave" ? "선 긋기" : "계속") + '</span>' +
          '<span class="v"><strong>' + esc(ch.label) + "</strong><small>" + esc(ch.hint) + "</small></span></button>";
      }).join("") + "</div></article>";
    $("#scenario-actions").hidden = false;
    $("#scenario-actions").innerHTML = '<button type="button" class="quiz-ghost" data-sc-act="pick">다른 시나리오</button>' +
      '<p class="quiz-hint">키보드 1 · 2 로도 고를 수 있습니다</p>';
    $("#scenario-step").textContent = String(idx + 1);
    $("#scenario-total").textContent = String(total);
    $("#scenario-bar").style.width = Math.round(((idx + 1) / total) * 100) + "%";
    setScenarioFlagCount(flags.length);
  }
  function renderScenarioEnding() {
    var sc = currentScenario();
    var e = state.scenario.ending;
    if (!sc || !e) return;
    var flags = C.scenarioFlags(state.tacticsByGroup, sc, state.scenario.path);
    $("#scenario-body").innerHTML = '<article class="sc-ending ' + esc(e.tone) + '">' +
      '<p class="se-kicker">STEP ' + String(e.stoppedAt).padStart(2, "0") + " / " + C.scenarioStepCount(sc) + " · 체험 종료</p>" +
      '<p class="se-tone">' + esc(e.toneLabel) + "</p>" +
      '<h3 class="se-title">' + esc(e.title) + "</h3>" +
      '<p class="se-text">' + esc(e.text) + "</p>" +
      (e.lesson ? '<p class="se-lesson"><span class="lbl">기억할 것</span>' + esc(e.lesson) + "</p>" : "") +
      '<h4 class="se-sub">쌓인 빨간 신호 <span class="n">' + flags.length + "개</span></h4>" +
      (flags.length ? '<ul class="sc-flag-list">' + flags.map(function (s) { return scenarioSignalItem(s, s.step); }).join("") + "</ul>"
        : '<p class="sc-sig-empty">아직 단체별 신호는 나오지 않았습니다.</p>') +
      '<p class="se-groups">이 경로를 쓰는 단체 ' + scenarioGroupOrgs(sc).map(function (id) {
        return '<button type="button" class="linkish" data-org="' + esc(id) + '">' + esc(scenarioOrgName(id)) + "</button>";
      }).join(" · ") + "</p></article>";
    var actionsHtml = '<div class="scenario-actions sc-actions-in" role="group" aria-label="다음에 할 일">' +
      '<button type="button" class="quiz-next" data-sc-act="restart">같은 시나리오 다시</button>' +
      '<button type="button" class="quiz-ghost" data-sc-act="pick">다른 시나리오</button>' +
      '<button type="button" class="quiz-ghost" data-sc-act="checklist">예방 체크리스트</button>' +
      '<button type="button" class="quiz-ghost" data-sc-act="help">도움받을 곳</button>' +
      '<button type="button" class="quiz-ghost" data-sc-act="share">결과 공유</button></div>';
    $("#scenario-actions").innerHTML = "";
    $("#scenario-actions").hidden = true;
    var body = $("#scenario-body");
    var lessonEl = body.querySelector(".se-lesson");
    if (lessonEl) lessonEl.insertAdjacentHTML("afterend", actionsHtml);
    else body.querySelector(".sc-ending").insertAdjacentHTML("beforeend", actionsHtml);
    $("#scenario-step").textContent = String(e.stoppedAt);
    $("#scenario-bar").style.width = "100%";
    setScenarioFlagCount(flags.length);
    var primary = $("#scenario-body .sc-actions-in .quiz-next");
    if (primary) primary.focus();
  }
  function renderScenario() {
    var pick = $("#scenario-pick");
    var shell = $("#scenario-shell");
    if (!pick || !shell) return;
    renderScenarioPick();
    var running = !!state.scenario.id;
    pick.hidden = running;
    shell.hidden = !running;
    if (!running) return;
    if (state.scenario.ending) renderScenarioEnding();
    else renderScenarioNode();
  }
  function scrollToScenarioShell() {
    var shell = $(".scenario-shell");
    if (!shell) return;
    var y = shell.getBoundingClientRect().top + window.scrollY - 70;
    window.scrollTo(0, y);
  }
  function startScenario(id) {
    var sc = C.scenarioById(state.scenarios, id);
    if (!sc) return;
    var first = C.scenarioFirstNode(sc);
    state.scenario.id = id;
    state.scenario.node = first;
    state.scenario.path = first ? [first] : [];
    state.scenario.ending = null;
    renderScenario();
    scrollToScenarioShell();
  }
  function chooseScenario(key) {
    var sc = currentScenario();
    if (!sc || !state.scenario.node || state.scenario.ending) return;
    var node = C.scenarioNode(sc, state.scenario.node);
    if (!node) return;
    if (key === "leave" || !node.stay) {
      var ending = C.scenarioEnding(sc, node.id, key === "leave" ? "leave" : "stay");
      if (!ending) return;
      state.scenario.ending = ending;
      state.scenario.seen[sc.id] = true;
      renderScenario();
      scrollToScenarioShell();
      return;
    }
    state.scenario.node = node.stay;
    state.scenario.path.push(node.stay);
    renderScenario();
    scrollToScenarioShell();
  }
  function backToScenarioPick() {
    state.scenario.id = null;
    state.scenario.node = null;
    state.scenario.path = [];
    state.scenario.ending = null;
    renderScenario();
    var head = $("#view-quiz .section-head");
    if (head) {
      var y = head.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo(0, y);
    }
  }
  function copyScenarioLink(btn) {
    var sc = currentScenario();
    if (!sc) return;
    var e = state.scenario.ending;
    var url = location.origin + location.pathname + "#scenario";
    var text = "kult-archive 포교 시나리오 체험 — '" + sc.title + "' " + (e ? "STEP " + e.stoppedAt + " / " + C.scenarioStepCount(sc) + "에서 멈춤" : "") + " · " + url;
    var done = function () {
      btn.textContent = "복사됨";
      setTimeout(function () { btn.textContent = "결과 공유"; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt("아래 링크를 복사하세요", text); });
    } else {
      window.prompt("아래 링크를 복사하세요", text);
    }
  }
  function setQuizMode(mode, opts) {
    mode = mode === "scenario" ? "scenario" : "quiz";
    state.quizMode = mode;
    var qp = $("#panel-quiz");
    var sp = $("#panel-scenario");
    if (qp) qp.hidden = mode !== "quiz";
    if (sp) sp.hidden = mode !== "scenario";
    $$("#view-quiz .mode-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-mode") === mode ? "true" : "false");
    });
    if (!opts || !opts.silent) {
      var hash = mode === "scenario" ? "#scenario" : "#quiz";
      if (history.replaceState) history.replaceState(null, "", hash);
      else location.hash = hash.slice(1);
      track("prevention_click", { target: mode, source: "quiz_mode" });
    }
  }
  function bindScenario() {
    var view = $("#view-quiz");
    if (!view) return;
    view.addEventListener("click", function (e) {
      if (!e.target.closest) return;
      var mode = e.target.closest("[data-mode]");
      if (mode) { setQuizMode(mode.getAttribute("data-mode")); return; }
      var start = e.target.closest("[data-start]");
      if (start) {
        var scId = start.getAttribute("data-start");
        track("prevention_click", { target: "scenario", source: "scenario_card", item: scId });
        startScenario(scId);
        return;
      }
      var choice = e.target.closest("[data-sc-choice]");
      if (choice) { chooseScenario(choice.getAttribute("data-sc-choice")); return; }
      var act = e.target.closest("[data-sc-act]");
      if (!act) return;
      var name = act.getAttribute("data-sc-act");
      if (name === "restart") startScenario(state.scenario.id);
      else if (name === "pick") backToScenarioPick();
      else if (name === "checklist") { track("prevention_click", { target: "checklist", source: "scenario" }); setView("tactics"); scrollToTactics(".checklist-wrap"); }
      else if (name === "help") { track("prevention_click", { target: "help", source: "scenario" }); setView("tactics"); scrollToTactics("#help-list"); }
      else if (name === "share") copyScenarioLink(act);
    });
    view.addEventListener("keydown", function (e) {
      if (state.quizMode !== "scenario" || state.scenario.ending || !state.scenario.node) return;
      if (e.key !== "1" && e.key !== "2") return;
      var sc = currentScenario();
      if (!sc) return;
      var ch = C.scenarioChoices(sc, state.scenario.node)[Number(e.key) - 1];
      if (ch) { e.preventDefault(); chooseScenario(ch.key); }
    });
    var sw = $(".mode-switch");
    if (sw) {
      sw.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        var next = state.quizMode === "scenario" ? "quiz" : "scenario";
        setQuizMode(next);
        $("#mode-" + next).focus();
      });
    }
  }

  /* ---------- 상세 ---------- */
  function openDialog(html, kicker, title) {
    var dlg = $("#detail");
    $("#detail-kicker").textContent = kicker;
    $("#detail-title").textContent = title;
    $("#detail-body").innerHTML = html;
    if (typeof dlg.showModal === "function") { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute("open", "");
    $("#detail-body").scrollTop = 0;
    dlg.focus();
  }
  function closeDialog() {
    var dlg = $("#detail");
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  function factsHtml(pairs) {
    return '<dl class="facts">' + pairs.filter(function (p) { return p && p[1]; }).map(function (p) {
      return "<div><dt>" + esc(p[0]) + "</dt><dd>" + esc(p[1]) + "</dd></div>";
    }).join("") + "</dl>";
  }

  function openOrgDetail(id) {
    var item = orgById(id);
    if (!item) return;
    var st = C.courtState(item);
    var level = C.topLevel(item);
    var nonChristian = isNonChristian(item);
    var pairs = [
      ["흐름", streamOf(item.stream).name],
      ["계통", traditionLabel(item)],
      ["창시자", item.founder],
      ["설립", item.founded],
      ["본산·거점", item.hq],
      ["교단 규정", nonChristian
        ? (item.churchRulings && item.churchRulings.length ? "교계 규정 " + item.churchRulings.length + "건 (아래 참조)" : "기독교 교단 결의 없음")
        : isCatholicRuled(item) ? "천주교 교령·공문 " + item.catholicRulings.length + "건 (아래 참조)"
        : item.denomRulings.length ? level + " (" + item.denomRulings.length + "건 결의)" : "확인된 결의 없음"],
      ["법원 기록", nonChristian ? ((item.cases || []).length ? (item.cases || []).length + "건 (아래 '사건·판결' 참조)" + (st.label !== "형사 기록 없음" ? " · " + st.label : "") : "형사·민사 기록 없음") : st.label],
      ["위장·연계 명칭", (item.aliases || []).join(", ")],
      ["구분 배지", (item.badges || []).join(" · ")]
    ];
    var html = '<p class="lede-line">' + esc(item.summary) + "</p>" + factsHtml(pairs) + symbolDetailHtml(item.id);

    var frontsOfOrg = (state.fronts ? state.fronts.groups : []).filter(function (g) { return g.orgId === item.id; });
    if (frontsOfOrg.length) {
      html += "<h3>위장·유관·아류 기관 <span class=\"n\">" + frontsOfOrg.length + "곳</span></h3><ul class=\"front-org-list\">" +
        frontsOfOrg.map(function (g) {
          var lt = frontLinkOf(g.relation);
          return "<li><button type=\"button\" class=\"linkish\" data-front=\"" + esc(g.id) + "\">" + esc(g.name) + "</button> " +
            '<span class="badge ' + esc(lt.tone) + '">' + esc(lt.label) + "</span></li>";
        }).join("") + "</ul>";
    }

    if (item.doctrine && item.doctrine.length) {
      html += "<h3>" + (nonChristian ? "교리·주장 <span class=\"n\">핵심 내용</span>" : isCatholicRuled(item) ? "주장·논란 <span class=\"n\">교회가 지적한 지점</span>" : "교리 문제 <span class=\"n\">지적된 지점</span>") + "</h3><ul>" +
        item.doctrine.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + "</ul>";
    }
    if (item.cases && item.cases.length) {
      html += "<h3>사건·판결 <span class=\"n\">" + item.cases.length + "건</span></h3><ul>" +
        item.cases.map(function (c) {
          var stateLabel = c.state === "확정" ? '<span class="state final">확정</span>'
            : c.state === "1심" ? '<span class="state pending">1심 선고</span>'
            : c.state === "항소심" ? '<span class="state pending">항소심 선고</span>'
            : c.state === "진행중" ? '<span class="state pending">재판 중</span>'
            : c.state === "수사" ? '<span class="state pending">수사 중</span>'
            : c.state === "불기소" ? '<span class="state clear">불기소</span>'
            : c.state === "공소기각" ? '<span class="state clear">공소기각</span>'
            : '<span class="state civil">' + esc(c.state) + "</span>";
          return "<li><span class=\"when\">" + esc(dateShort(c.date)) + "</span>" + esc(c.title) +
            (c.court ? ' <span class="court">· ' + esc(c.court) + "</span>" : "") + stateLabel +
            '<span style="display:block;color:var(--muted);font-size:12px;margin-top:2px">' + esc(c.result) + "</span>" +
            (c.note ? '<span class="case-note">' + esc(c.note) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    if (item.catholicRulings && item.catholicRulings.length) {
      html += "<h3>천주교 교령·공문 <span class=\"n\">천주교의 판단</span></h3><ul>" +
        item.catholicRulings.map(function (r) {
          return "<li>" + esc(r.body) + " · " + esc(r.kind || "교령") + (r.year ? " (" + r.year + ")" : "") +
            (r.note ? '<span style="color:var(--muted);font-size:11.5px"> — ' + esc(r.note) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    if (item.churchRulings && item.churchRulings.length) {
      html += "<h3>교계 규정 <span class=\"n\">기독교 교단의 판단</span></h3><ul>" +
        item.churchRulings.map(function (r) {
          return "<li>" + esc(r.body) + " · " + esc(r.level) + (r.year ? " (" + r.year + ")" : "") +
            (r.note ? '<span style="color:var(--muted);font-size:11.5px"> — ' + esc(r.note) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    if (item.denomRulings && item.denomRulings.length && !nonChristian) {
      html += "<h3>교단 결의 <span class=\"n\">신학적 판단</span></h3><ul>" +
        item.denomRulings.map(function (r) {
          return "<li>" + esc(r.body) + " · " + esc(r.level) + (r.year ? " (" + r.year + ")" : "") +
            (r.note ? '<span style="color:var(--muted);font-size:11.5px"> — ' + esc(r.note) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    if (item.experts && item.experts.length) {
      html += "<h3>전문가 진단 <span class=\"n\">연구·보도</span></h3><ul>" +
        item.experts.map(function (e) {
          return "<li><strong style=\"color:var(--ink)\">" + esc(e.who) + "</strong> — " + esc(e.text) + "</li>";
        }).join("") + "</ul>";
    }
    if (item.caution) {
      html += '<div class="caution-box"><strong>주의</strong> ' + esc(item.caution) + "</div>";
    }
    if (item.sources && item.sources.length) {
      html += "<h3>출처 <span class=\"n\">" + item.sources.length + "건</span></h3><ul class=\"src-list\">" +
        item.sources.map(function (s) {
          return '<li><span class="outlet">' + esc(s.outlet) + '</span><a href="' + esc(s.url) + '" target="_blank" rel="noopener">' +
            esc(s.title) + "</a><span style=\"color:var(--muted);font-size:10.5px;white-space:nowrap\">" + esc(dateShort(s.date)) + "</span></li>";
        }).join("") + "</ul>";
    }
    openDialog(html, streamOf(item.stream).name + " · " + (item.isAppendix ? "부록" : "단체 기록"), item.name);
  }

  function openNodeDetail(id) {
    var node = null;
    state.data.lineage.nodes.forEach(function (n) { if (n.id === id) node = n; });
    if (!node) return;
    var s = streamOf(node.stream);
    var ins = state.map.links.filter(function (l) { return l.to.id === id; });
    var outs = state.map.links.filter(function (l) { return l.from.id === id; });
    var html = '<p class="lede-line">' + esc(node.desc || "") + "</p>" +
      factsHtml([["흐름", s.name], ["시기", node.sub || node.year], ["단체 카드", node.org ? "있음" : "없음 (인물·주석)"]]);
    if (ins.length) {
      html += "<h3>앞선 연결</h3><ul>" + ins.map(function (l) {
        return "<li>" + '<button type="button" class="linkish" data-node-chip="' + esc(l.from.id) + '">' + esc(l.from.node.label) + "</button>" +
          ' <span style="color:var(--muted)">— ' + esc(l.link.label) + "</span></li>";
      }).join("") + "</ul>";
    }
    if (outs.length) {
      html += "<h3>이어지는 연결</h3><ul>" + outs.map(function (l) {
        return "<li>" + '<button type="button" class="linkish" data-node-chip="' + esc(l.to.id) + '">' + esc(l.to.node.label) + "</button>" +
          ' <span style="color:var(--muted)">— ' + esc(l.link.label) + "</span></li>";
      }).join("") + "</ul>";
    }
    if (node.org) {
      html += '<button type="button" class="linkish detail-link" data-org="' + esc(node.org) + '">단체 상세 기록 열기 →</button>';
    }
    html += '<div class="caution-box" style="margin-top:18px">계보는 혈통이 아니라 교리·조직의 계승 관계입니다. 개별 인물 간 직접 사사 관계는 사료에 따라 서술이 다릅니다.</div>';
    openDialog(html, "계보 노드 · " + (node.year || ""), node.label);
  }

  function syncMapFilters() {
    var ms = $("#map-stream"), mt = $("#map-tradition");
    if (ms) ms.value = state.stream;
    if (mt) mt.value = state.tradition;
    if (state.locations && state.kmap) {
      renderMapPins();
      renderMapList();
      renderMapInfo();
      renderMapLegend();
    }
  }

  /* ---------- 보기 전환 ---------- */
  var VIEWS = ["archive", "lineage", "fronts", "map", "rulings", "tactics", "quiz"];
  function setView(view, opts) {
    var alias = view === "scenario";
    if (alias) view = "quiz";
    if (VIEWS.indexOf(view) === -1) view = "archive";
    state.view = view;
    VIEWS.forEach(function (v) {
      var tab = $("#tab-" + v);
      var panel = $("#view-" + v);
      var on = v === view;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
    });
    if (alias) setQuizMode("scenario", { silent: true });
    if (!opts || !opts.silent) {
      var hash = (view === "quiz" && state.quizMode === "scenario") ? "scenario" : view;
      if (history.replaceState) history.replaceState(null, "", "#" + hash);
      else location.hash = hash;
    }
  }

  /* ---------- 이벤트 ---------- */
  function bind() {
    $$("[data-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var v = btn.getAttribute("data-view");
        if (v === "tactics" || v === "quiz") track("prevention_click", { target: v, source: "tab" });
        setView(v);
      });
    });
    $(".tabs").addEventListener("keydown", function (e) {
      var idx = VIEWS.indexOf(state.view);
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var next = (idx + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length;
        setView(VIEWS[next]);
        $("#tab-" + VIEWS[next]).focus();
      }
    });
    window.addEventListener("hashchange", function () {
      var v = location.hash.replace("#", "");
      if (v === "scenario") { setView("scenario", { silent: true }); return; }
      if (v === "quiz") { setQuizMode("quiz", { silent: true }); setView("quiz", { silent: true }); return; }
      if (VIEWS.indexOf(v) !== -1 && v !== state.view) setView(v, { silent: true });
    });

    // 계보도 상호작용 (위임)
    var svg = $("#lineage-map");
    svg.addEventListener("click", function (e) {
      var g = e.target.closest ? e.target.closest(".node") : null;
      if (g) openNodeDetail(g.getAttribute("data-node"));
    });
    svg.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var g = e.target.closest ? e.target.closest(".node") : null;
      if (g) { e.preventDefault(); openNodeDetail(g.getAttribute("data-node")); }
    });
    svg.addEventListener("mouseover", function (e) {
      var g = e.target.closest ? e.target.closest(".node") : null;
      highlightNode(g ? g.getAttribute("data-node") : null);
    });
    svg.addEventListener("focusin", function (e) {
      var g = e.target.closest ? e.target.closest(".node") : null;
      if (g) highlightNode(g.getAttribute("data-node"));
    });
    svg.addEventListener("mouseleave", function () { highlightNode(null); });
    svg.addEventListener("focusout", function () { highlightNode(null); });
    document.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-node-chip]") : null;
      if (b) openNodeDetail(b.getAttribute("data-node-chip"));
    });
    $("#map-left").addEventListener("click", function () { $("#map-scroll").scrollBy({ left: -300, behavior: "smooth" }); });
    $("#map-right").addEventListener("click", function () { $("#map-scroll").scrollBy({ left: 300, behavior: "smooth" }); });

    // 검색·필터
    var q = $("#q");
    var timer = null;
    q.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var n = syncArchiveQuery(q.value);
        clearTimeout(searchTrackTimer);
        searchTrackTimer = setTimeout(function () { trackSearch("archive", "archive_input", state.q, n); }, 900);
      }, 110);
    });
    $("#q-clear").addEventListener("click", function () {
      clearTimeout(searchTrackTimer);
      lastTrackedSearch.archive = "";
      syncArchiveQuery(""); q.focus();
    });
    /* 히어로 검색 — 입력 즉시 아카이브 결과에 반영하고, 제출하면 결과 위치로 이동한다.
       JS가 없으면 폼이 ?q= 로 제출되고, 부팅 때 그 값을 아카이브 검색어로 읽는다. */
    var heroQ = $("#hero-q");
    var heroForm = $("#hero-search");
    if (heroQ) {
      var heroTimer = null;
      heroQ.addEventListener("input", function () {
        clearTimeout(heroTimer);
        heroTimer = setTimeout(function () {
          var n = applyArchiveQuery(heroQ.value);
          clearTimeout(searchTrackTimer);
          searchTrackTimer = setTimeout(function () { trackSearch("archive", "hero_input", state.q, n); }, 900);
        }, 110);
      });
    }
    if (heroForm && heroQ) {
      heroForm.addEventListener("submit", function (e) {
        e.preventDefault();
        clearTimeout(searchTrackTimer);
        var n = applyArchiveQuery(heroQ.value);
        trackSearch("archive", "hero_submit", state.q, n);
        var panel = $("#view-archive");
        if (panel) {
          var y = panel.getBoundingClientRect().top + window.scrollY - 64;
          window.scrollTo(0, y);
        }
      });
    }
    document.addEventListener("click", function (e) {
      var cta = e.target.closest ? e.target.closest("[data-hero-checklist]") : null;
      if (!cta) return;
      e.preventDefault();
      track("prevention_click", { target: "checklist", source: "hero_cta" });
      setView("tactics");
      scrollToTactics(".checklist-wrap");
    });
    $("#f-stream").addEventListener("change", function (e) { state.stream = e.target.value; state.archiveShowAll = false; renderArchive(); syncMapFilters(); });
    $("#f-tradition").addEventListener("change", function (e) { state.tradition = e.target.value; state.archiveShowAll = false; renderArchive(); syncMapFilters(); });
    $("#f-level").addEventListener("change", function (e) { state.level = e.target.value; state.archiveShowAll = false; renderArchive(); });
    $("#f-court").addEventListener("change", function (e) { state.court = e.target.value; state.archiveShowAll = false; renderArchive(); });
    $("#reset-filters").addEventListener("click", function () {
      state.q = ""; state.stream = "all"; state.tradition = "all"; state.level = "all"; state.court = "all";
      state.archiveShowAll = false;
      q.value = ""; $("#q-clear").hidden = true;
      var hero0 = $("#hero-q"); if (hero0) hero0.value = "";
      $("#f-stream").value = "all"; $("#f-tradition").value = "all"; $("#f-level").value = "all"; $("#f-court").value = "all";
      renderArchive();
    });
    var orgMore = $("#org-more");
    if (orgMore) orgMore.addEventListener("click", function () {
      var before = $$("#org-grid .card").length;
      state.archiveShowAll = true;
      renderArchive();
      track("faq_expand", { source: "archive_more", item: "org-grid" });
      var cards = $$("#org-grid .card");
      if (cards[before]) cards[before].focus();
    });

    // 카드 열기 — 카드는 /org/<id>/ 로 가는 링크이고, JS가 있으면 다이얼로그로 연다.
    // 새 탭·새 창으로 열려는 클릭(수정키·가운데 버튼)은 링크 이동을 그대로 둔다.
    document.addEventListener("click", function (e) {
      var card = e.target.closest ? e.target.closest("[data-org]") : null;
      if (!card) return;
      var orgId = card.getAttribute("data-org");
      var isModified = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (typeof e.button === "number" && e.button !== 0);
      track("org_navigate", {
        org: orgId,
        source: state.q
          ? (isModified ? "search_result_link" : "search_result_modal")
          : (isModified ? "archive_card_link" : "archive_card_modal"),
        has_query: Boolean(state.q)
      });
      if (isModified) return;
      e.preventDefault(); openOrgDetail(orgId);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target.closest ? e.target.closest(".card[data-org]") : null;
      if (card) {
        e.preventDefault();
        var orgId = card.getAttribute("data-org");
        track("org_navigate", {
          org: orgId,
          source: state.q ? "search_result_modal" : "archive_card_modal",
          has_query: Boolean(state.q)
        });
        openOrgDetail(orgId);
      }
    });

    // 위장·유관 도감
    var fq = $("#fq");
    if (fq) {
      var ftimer = null;
      fq.addEventListener("input", function () {
        clearTimeout(ftimer);
        ftimer = setTimeout(function () {
          state.frontQ = fq.value.trim();
          $("#fq-clear").hidden = !state.frontQ;
          renderFronts();
          clearTimeout(frontTrackTimer);
          frontTrackTimer = setTimeout(function () {
            var fc = $("#front-count");
            trackSearch("fronts", "fronts_input", state.frontQ, fc ? Number(fc.textContent || 0) : 0);
          }, 900);
        }, 110);
      });
      $("#fq-clear").addEventListener("click", function () {
        clearTimeout(frontTrackTimer);
        lastTrackedSearch.fronts = "";
        fq.value = ""; state.frontQ = ""; $("#fq-clear").hidden = true; renderFronts(); fq.focus();
      });
      $("#ff-org").addEventListener("change", function (e) { state.frontOrg = e.target.value; renderFronts(); });
      var chanSel = $("#ff-channel");
      if (chanSel) chanSel.addEventListener("change", function (e) { state.frontChannel = e.target.value; renderFronts(); });
      $("#ff-field").addEventListener("click", function (e) {
        var b = e.target.closest("[data-ff-field]");
        if (!b) return;
        state.frontField = b.getAttribute("data-ff-field");
        renderFronts();
      });
      $("#ff-link").addEventListener("click", function (e) {
        var b = e.target.closest("[data-ff-link]");
        if (!b) return;
        state.frontLink = b.getAttribute("data-ff-link");
        renderFronts();
      });
      $("#front-reset").addEventListener("click", function () {
        state.frontQ = ""; state.frontField = "all"; state.frontOrg = "all"; state.frontLink = "all"; state.frontChannel = "all";
        fq.value = ""; $("#fq-clear").hidden = true; $("#ff-org").value = "all";
        if ($("#ff-channel")) $("#ff-channel").value = "all";
        renderFronts();
      });
    }
    document.addEventListener("click", function (e) {
      var fcn = e.target.closest ? e.target.closest("[data-front-channel]") : null;
      if (fcn) {
        e.preventDefault();
        state.frontChannel = fcn.getAttribute("data-front-channel");
        state.frontField = "all"; state.frontLink = "all"; state.frontOrg = "all"; state.frontQ = "";
        var fqEl = $("#fq"); if (fqEl) fqEl.value = "";
        var fcEl = $("#fq-clear"); if (fcEl) fcEl.hidden = true;
        var foEl = $("#ff-org"); if (foEl) foEl.value = "all";
        renderFronts();
        setView("fronts");
        window.scrollTo(0, 0);
        return;
      }
      var go = e.target.closest ? e.target.closest("[data-goto-view]") : null;
      if (go) {
        e.preventDefault();
        var gv = go.getAttribute("data-goto-view");
        if (gv === "quiz" || gv === "tactics") track("prevention_click", { target: gv, source: "hero_cta" });
        if ($("#detail") && $("#detail").open) closeDialog();
        setView(gv);
        return;
      }
      if (e.target.closest && (e.target.closest("a") || e.target.closest("[data-org]"))) return;
      var fc = e.target.closest ? e.target.closest("[data-front]") : null;
      if (fc) { e.preventDefault(); openFrontDetail(fc.getAttribute("data-front")); }
    });
    // 최근 동향 타임라인 필터
    var tlChips = $("#timeline-chips");
    if (tlChips) tlChips.addEventListener("click", function (e) {
      var b = e.target.closest("[data-tl-kind]");
      if (!b) return;
      state.timelineKind = b.getAttribute("data-tl-kind");
      $$("#timeline-chips button").forEach(function (x) {
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      renderTimelineList();
    });

    // 판결 필터
    $("#court-chips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-court]");
      if (!b) return;
      state.courtFilter = b.getAttribute("data-court");
      $$("#court-chips button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      renderRulingLists();
    });

    // 체크리스트
    $("#checklist").addEventListener("change", function (e) {
      var i = Number(e.target.getAttribute("data-check"));
      if (!isNaN(i) && state.checks[i]) state.checks[i].done = e.target.checked;
      if (e.target.checked && !isNaN(i)) {
        track("prevention_click", { target: "checklist_item", source: "tactics", item: String(i + 1) });
      }
      updateCheckProgress();
    });

    // 펼침(<details>) 상호작용 — 포교 경로·안내 펼침
    document.addEventListener("toggle", function (e) {
      var el = e.target;
      if (!el || el.tagName !== "DETAILS" || !el.open) return;
      if (el.classList.contains("route")) {
        track("faq_expand", { source: "tactics_route", item: el.getAttribute("data-route") || "" });
      } else if (el.id === "front-notice") {
        track("faq_expand", { source: "front_notice", item: "front-notice" });
      } else if (el.classList.contains("org-index-details")) {
        track("faq_expand", { source: "org_index", item: "org-index" });
      } else if (el.id === "symbol-section") {
        track("faq_expand", { source: "symbol_gallery", item: "symbol-section" });
      }
    }, true);

    // 단체 상세의 '표식 도식 모아보기' 링크 — 접힌 표식 섹션을 펼치고 상세 창을 닫는다.
    document.addEventListener("click", function (e) {
      var link = e.target.closest ? e.target.closest('a[href="#symbol-section"]') : null;
      if (!link) return;
      var sym = $("#symbol-section");
      if (sym && sym.tagName === "DETAILS") sym.open = true;
      if ($("#detail") && $("#detail").open) closeDialog();
    });

    // 다이얼로그
    $("#detail-close").addEventListener("click", closeDialog);
    $("#detail").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeDialog();
    });
    $("#detail").addEventListener("close", function () { /* 포커스는 브라우저가 복원 */ });

    // 거점 지도
    var kmap = $("#kmap");
    if (kmap) {
      kmap.addEventListener("click", function (e) {
        var cl = e.target.closest ? e.target.closest(".kcluster") : null;
        if (cl) {
          var ci = Number(cl.getAttribute("data-cluster"));
          if (state.mapClusters[ci]) zoomBox(state.mapClusters[ci].items);
          return;
        }
        var pin = e.target.closest ? e.target.closest(".kpin") : null;
        if (pin) selectLocation(pin.getAttribute("data-loc"));
      });
      kmap.addEventListener("keydown", function (e) {
        if (e.key !== "Enter" && e.key !== " ") return;
        var cl = e.target.closest ? e.target.closest(".kcluster") : null;
        if (cl) {
          e.preventDefault();
          var ci = Number(cl.getAttribute("data-cluster"));
          if (state.mapClusters[ci]) zoomBox(state.mapClusters[ci].items);
          return;
        }
        var pin = e.target.closest ? e.target.closest(".kpin") : null;
        if (pin) { e.preventDefault(); selectLocation(pin.getAttribute("data-loc")); }
      });
    }
    $("#kmap-in").addEventListener("click", function () { zoomAt(1 / 1.7); });
    $("#kmap-out").addEventListener("click", function () { zoomAt(1.7); });
    $("#kmap-reset").addEventListener("click", function () { setZoom(null); });
    $("#kmap-seoul").addEventListener("click", zoomSeoul);
    $("#map-kind").addEventListener("click", function (e) {
      var b = e.target.closest("[data-kind]");
      if (!b) return;
      state.mapKind = b.getAttribute("data-kind");
      state.mapSelected = null;
      renderMapKindChips();
      renderMapPins();
      renderMapList();
      renderMapInfo();
      renderMapLegend();
    });
    $("#map-stream").addEventListener("change", function (e) {
      state.stream = e.target.value;
      state.archiveShowAll = false;
      state.mapSelected = null;
      $("#f-stream").value = state.stream;
      renderArchive();
      renderMapPins();
      renderMapList();
      renderMapInfo();
      renderMapLegend();
    });
    $("#map-tradition").addEventListener("change", function (e) {
      state.tradition = e.target.value;
      state.archiveShowAll = false;
      state.mapSelected = null;
      $("#f-tradition").value = state.tradition;
      renderArchive();
      renderMapPins();
      renderMapList();
      renderMapInfo();
      renderMapLegend();
    });
    document.addEventListener("click", function (e) {
      var row = e.target.closest ? (e.target.closest("#kmap-list [data-loc]")) : null;
      if (row) selectLocation(row.getAttribute("data-loc"));
    });
    initExport();
  }

  function initExport() {
    var code = $("#live-url");
    var url = "data/locations.geojson";
    try {
      var abs = new URL("data/locations.geojson", location.href).href;
      if (/^https?:/.test(abs)) url = abs;
    } catch { /* file:// 등에서는 상대 경로 유지 */ }
    if (code) code.textContent = url;
    var box = $("#export-box");
    if (box) {
      box.addEventListener("click", function (e) {
        var card = e.target.closest ? e.target.closest("a.export-card[download]") : null;
        if (!card) return;
        var meta = C.parseDownloadMeta(card.getAttribute("href"));
        track("data_download", { file: meta.file, format: meta.format, action: "download" });
      });
    }
    var btn = $("#copy-url");
    if (!btn) return;
    btn.addEventListener("click", function () {
      track("data_download", { file: "locations.geojson", format: "geojson", action: "copy_url" });
      var done = function () {
        btn.textContent = "복사됨";
        setTimeout(function () { btn.textContent = "주소 복사"; }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, done);
      } else {
        done();
      }
    });
  }

  /* ---------- 부팅 ---------- */
  function load(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  function boot() {
    Promise.all([
      load("data/orgs.json"),
      load("data/lineage.json"),
      load("data/rulings.json"),
      load("data/tactics.json"),
      load("data/symbols.json").catch(function () { return null; }),
      load("data/locations.geojson").catch(function () { return null; }),
      load("data/korea-map.json").catch(function () { return null; }),
      load("data/front-groups.json").catch(function () { return null; }),
      load("data/tactics-by-group.json").catch(function () { return null; }),
      load("data/scenarios.json").catch(function () { return null; }),
      load("data/timeline.json").catch(function () { return null; })
    ]).then(function (res) {
      state.data = {
        orgs: res[0].orgs,
        appendix: res[0].appendix || [],
        lineage: res[1],
        streams: res[1].streams,
        rulings: res[2],
        tactics: res[3],
        bodies: ["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총"]
      };
      state.symbols = res[4];
      state.locations = res[5];
      state.kmap = res[6];
      state.fronts = res[7];
      state.tacticsByGroup = res[8];
      state.scenarios = res[9];
      state.timeline = res[10];
      renderStats();
      renderFilterOptions();
      renderLineage();
      try {
        var qp = new URLSearchParams(location.search).get("q");
        if (qp) {
          state.q = qp.trim();
          var q0 = $("#q"); if (q0) q0.value = qp;
          var h0 = $("#hero-q"); if (h0) h0.value = qp;
          var qc = $("#q-clear"); if (qc) qc.hidden = !state.q;
        }
      } catch { /* 쿼리 없이 열려도 첫 화면은 그대로 동작한다 */ }
      renderArchive();
      renderSymbols();
      renderFronts();
      renderMapBase();
      renderRulings();
      renderTactics();
      renderQuiz();
      scenarioSubText();
      renderScenario();
      bind();
      bindQuiz();
      bindScenario();

      var v = location.hash.replace("#", "");
      if (v === "scenario") setView("scenario", { silent: true });
      else setView(VIEWS.indexOf(v) !== -1 ? v : "archive", { silent: true });
      document.body.setAttribute("data-ready", "1");
    }).catch(function (err) {
      $("main").innerHTML = '<p class="empty">내용을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>';
      if (window.console) console.error(err);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
