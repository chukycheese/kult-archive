/* kult-archive — 화면 렌더링 */
(function () {
  "use strict";
  var C = window.ArchiveCore;
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var state = {
    data: null,
    view: "lineage",
    q: "",
    stream: "all",
    tradition: "all",
    level: "all",
    court: "all",
    courtFilter: "all",
    map: null,
    checks: []
  };

  var LEVEL_TONE = { "이단": "high", "이단성": "mid", "예의주시": "low", "참여자제": "low", "미규정": "none" };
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
    var list = state.data.orgs.concat(state.data.appendix);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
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

  /* ---------- 데이터 정리 ---------- */
  function normalizeAppendix() {
    state.data.appendix = state.data.appendix.map(function (a) {
      return {
        id: a.id,
        name: a.name,
        short: a.name,
        stream: a.stream,
        founded: "",
        founder: "",
        hq: "",
        aliases: [],
        summary: a.summary,
        doctrine: [],
        cases: [],
        denomRulings: a.denomRulings || [],
        experts: [],
        caution: "",
        sources: a.sources || [],
        isAppendix: true
      };
    });
  }

  function allItems() { return state.data.orgs.concat(state.data.appendix); }

  /* ---------- 헤더 통계 ---------- */
  function renderStats() {
    var items = allItems();
    $("#stat-orgs").textContent = String(state.data.orgs.length);
    $("#stat-appendix").textContent = String(state.data.appendix.length);
    $("#stat-rulings").textContent = String(C.countRulings(items));
    $("#stat-cases").textContent = String(C.countCases(items));
    var seen = {};
    C.allSources(items).forEach(function (s) { if (s.url) seen[s.url] = 1; });
    (state.data.tactics.sources || []).forEach(function (s) { if (s.url) seen[s.url] = 1; });
    $("#stat-sources").textContent = String(Object.keys(seen).length);
    var nonChristian = state.data.orgs.filter(isNonChristian).length;
    var sub = $("#archive-sub");
    if (sub) sub.textContent = state.data.orgs.length + "개 단체(기독교계 " + (state.data.orgs.length - nonChristian) + " · 비기독교 " + nonChristian + ") + 부록 " + state.data.appendix.length;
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
      parts.push('<path class="link ' + (l.link.type === "influence" ? "influence" : "direct") + '" d="' + l.d + '" data-link="' + esc(l.link.from) + '"></path>');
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
    html += '<span class="lg"><span class="bar"></span>직접 계승·사사</span><span class="lg"><span class="bar dashed"></span>영향 관계</span>';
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
    var level = C.topLevel(item);
    var s = streamOf(item.stream);
    var rulings = (item.denomRulings || []).length;
    var courtFlag = isNonChristian(item) ? "" : st.hasPending
      ? '<span class="flag pending">재판 중</span>'
      : st.hasFinal ? '<span class="flag final">확정 판결</span>' : "";
    var rulingFoot = isNonChristian(item) ? "교단 결의 —"
      : isCatholicRuled(item) ? "천주교 교령·공문 " + C.catholicRulingsOf(item).length
      : "교단 결의 " + rulings;
    return '<article class="card" tabindex="0" role="button" data-org="' + esc(item.id) + '" aria-label="' + esc(item.short || item.name) + " 상세 보기" + '" style="--s-color:' + s.color + '">' +
      '<div class="card-top"><span class="chip">' + esc(s.name) + "</span>" + badgeSet(item) + "</div>" +
      "<h3>" + esc(item.short || item.name) +
      (item.name && item.name !== (item.short || item.name) ? '<span class="full">' + esc(item.name) + "</span>" : "") + "</h3>" +
      '<p class="card-meta">' + esc([item.founded, item.founder].filter(Boolean).join(" · ")) + "</p>" +
      '<p class="card-desc">' + esc(item.summary) + "</p>" +
      '<div class="card-foot"><span>' + rulingFoot + "</span><span>기록 " + (item.cases || []).length + '</span><span title="출처 원문 링크">출처 ' + (item.sources || []).length + "</span>" + courtFlag + "</div>" +
      "</article>";
  }

  function renderFilterOptions() {
    var sel = $("#f-stream");
    sel.innerHTML = '<option value="all">전체 흐름</option>' + state.data.streams.map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>";
    }).join("");
  }

  function renderArchive() {
    var items = C.filterItems(state.data.orgs, {
      q: state.q, stream: state.stream, tradition: state.tradition, level: state.level, court: state.court
    });
    $("#result-count").textContent = String(items.length);
    $("#org-grid").innerHTML = items.map(cardHtml).join("");
    $("#org-empty").hidden = items.length !== 0;

    var appendix = state.data.appendix.filter(function (a) {
      return C.matchesQuery(a, state.q) && (state.stream === "all" || a.stream === state.stream) &&
        (state.tradition === "all" || state.tradition === "기독교");
    });
    var box = $("#appendix-grid");
    box.innerHTML = appendix.map(cardHtml).join("");
    box.hidden = appendix.length === 0;
    var wrap = $("#appendix");
    if (wrap) wrap.hidden = appendix.length === 0;
  }

  /* ---------- 교단 규정 · 판결 ---------- */
  function renderRulings() {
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

    renderRulingLists();
    $("#milestones").innerHTML = rulings.milestones.map(function (m) {
      return '<li><span class="yr">' + esc(m.year) + '</span><span class="tx">' + esc(m.text) + "</span></li>";
    }).join("");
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
      ["법원 기록", nonChristian ? ((item.cases || []).length ? (item.cases || []).length + "건 (아래 '사건·판결' 참조)" : "형사·민사 기록 없음") : st.label],
      ["위장·연계 명칭", (item.aliases || []).join(", ")],
      ["구분 배지", (item.badges || []).join(" · ")]
    ];
    var html = '<p class="lede-line">' + esc(item.summary) + "</p>" + factsHtml(pairs);

    if (item.doctrine && item.doctrine.length) {
      html += "<h3>" + (nonChristian ? "교리·주장 <span class=\"n\">핵심 내용</span>" : isCatholicRuled(item) ? "주장·논란 <span class=\"n\">교회가 지적한 지점</span>" : "교리 문제 <span class=\"n\">지적된 지점</span>") + "</h3><ul>" +
        item.doctrine.map(function (d) { return "<li>" + esc(d) + "</li>"; }).join("") + "</ul>";
    }
    if (item.cases && item.cases.length) {
      html += "<h3>사건·판결 <span class=\"n\">" + item.cases.length + "건</span></h3><ul>" +
        item.cases.map(function (c) {
          var stateLabel = c.state === "확정" || c.state === "해산확정" ? '<span class="state final">' + esc(c.state === "해산확정" ? "해산 확정" : "확정") + "</span>"
            : c.state === "1심" ? '<span class="state pending">1심</span>'
            : c.state === "진행중" ? '<span class="state pending">재판 중</span>'
            : c.state === "불기소" ? '<span class="state clear">불기소</span>'
            : '<span class="state civil">' + esc(c.state) + "</span>";
          return "<li><span class=\"when\">" + esc(dateShort(c.date)) + "</span>" + esc(c.title) +
            (c.court ? ' <span class="court">· ' + esc(c.court) + "</span>" : "") + stateLabel +
            '<span style="display:block;color:var(--muted);font-size:12px;margin-top:2px">' + esc(c.result) + "</span></li>";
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

  /* ---------- 보기 전환 ---------- */
  var VIEWS = ["lineage", "archive", "rulings", "tactics"];
  function setView(view, opts) {
    if (VIEWS.indexOf(view) === -1) view = "lineage";
    state.view = view;
    VIEWS.forEach(function (v) {
      var tab = $("#tab-" + v);
      var panel = $("#view-" + v);
      var on = v === view;
      tab.setAttribute("aria-selected", on ? "true" : "false");
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
    });
    if (!opts || !opts.silent) {
      if (history.replaceState) history.replaceState(null, "", "#" + view);
      else location.hash = view;
    }
  }

  /* ---------- 이벤트 ---------- */
  function bind() {
    $$("[data-view]").forEach(function (btn) {
      btn.addEventListener("click", function () { setView(btn.getAttribute("data-view")); });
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
        state.q = q.value.trim();
        $("#q-clear").hidden = !state.q;
        renderArchive();
      }, 110);
    });
    $("#q-clear").addEventListener("click", function () {
      q.value = ""; state.q = ""; $("#q-clear").hidden = true; renderArchive(); q.focus();
    });
    $("#f-stream").addEventListener("change", function (e) { state.stream = e.target.value; renderArchive(); });
    $("#f-tradition").addEventListener("change", function (e) { state.tradition = e.target.value; renderArchive(); });
    $("#f-level").addEventListener("change", function (e) { state.level = e.target.value; renderArchive(); });
    $("#f-court").addEventListener("change", function (e) { state.court = e.target.value; renderArchive(); });
    $("#reset-filters").addEventListener("click", function () {
      state.q = ""; state.stream = "all"; state.tradition = "all"; state.level = "all"; state.court = "all";
      q.value = ""; $("#q-clear").hidden = true;
      $("#f-stream").value = "all"; $("#f-tradition").value = "all"; $("#f-level").value = "all"; $("#f-court").value = "all";
      renderArchive();
    });

    // 카드 열기
    document.addEventListener("click", function (e) {
      var card = e.target.closest ? e.target.closest("[data-org]") : null;
      if (card) { e.preventDefault(); openOrgDetail(card.getAttribute("data-org")); }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      var card = e.target.closest ? e.target.closest(".card[data-org]") : null;
      if (card) { e.preventDefault(); openOrgDetail(card.getAttribute("data-org")); }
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
      updateCheckProgress();
    });

    // 다이얼로그
    $("#detail-close").addEventListener("click", closeDialog);
    $("#detail").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeDialog();
    });
    $("#detail").addEventListener("close", function () { /* 포커스는 브라우저가 복원 */ });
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
      load("data/tactics.json")
    ]).then(function (res) {
      state.data = {
        orgs: res[0].orgs,
        appendix: res[0].appendix,
        lineage: res[1],
        streams: res[1].streams,
        rulings: res[2],
        tactics: res[3],
        bodies: ["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총"]
      };
      normalizeAppendix();
      renderStats();
      renderFilterOptions();
      renderLineage();
      renderArchive();
      renderRulings();
      renderTactics();
      bind();

      var v = location.hash.replace("#", "");
      setView(VIEWS.indexOf(v) !== -1 ? v : "lineage", { silent: true });
      document.body.setAttribute("data-ready", "1");
    }).catch(function (err) {
      $("main").innerHTML = '<p class="empty">데이터를 불러오지 못했습니다: ' + esc(err.message) + "</p>";
      if (window.console) console.error(err);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
