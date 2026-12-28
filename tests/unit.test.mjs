import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CORE_SRC = await readFile(join(ROOT, "public/core.js"), "utf8");
const sandbox = { module: { exports: {} }, exports: {}, globalThis: {}, console };
vm.createContext(sandbox);
vm.runInContext(CORE_SRC, sandbox);
const C = sandbox.module.exports;

const read = async (rel) => JSON.parse(await readFile(join(ROOT, rel), "utf8"));
const orgs = await read("public/data/orgs.json");
const lineage = await read("public/data/lineage.json");
const rulings = await read("public/data/rulings.json");
const tactics = await read("public/data/tactics.json");
const locations = await read("public/data/locations.geojson");
const symbols = await read("public/data/symbols.json");
const kmap = await read("public/data/korea-map.json");

/* symbols.js — 도식 그리기 함수 */
const SYM_SRC = await readFile(join(ROOT, "public/symbols.js"), "utf8");
const symBox = { module: { exports: {} }, exports: {}, globalThis: {}, console };
vm.createContext(symBox);
vm.runInContext(SYM_SRC, symBox);
const SymArt = symBox.module.exports;
const Art = SymArt.art;

const byId = Object.fromEntries([...orgs.orgs, ...orgs.appendix].map((o) => [o.id, o]));

/* ---------- 초성 · 검색 ---------- */
test("초성 변환", () => {
  assert.equal(C.chosung("신천지"), "ㅅㅊㅈ");
  assert.equal(C.chosung("하나님의교회"), "ㅎㄴㄴㅇㄱㅎ");
  assert.equal(C.chosung("JMS 정명석"), "JMS ㅈㅁㅅ");
});

test("초성 질의 판별", () => {
  assert.equal(C.isChosungQuery("ㅅㅊㅈ"), true);
  assert.equal(C.isChosungQuery("ㅅㅊㅈ ㅇㅁㅎ"), true);
  assert.equal(C.isChosungQuery("신천지"), false);
  assert.equal(C.isChosungQuery("scj"), false);
  assert.equal(C.isChosungQuery(""), false);
});

test("검색: 이름·별칭·교리·초성", () => {
  const scj = byId.scj;
  assert.equal(C.matchesQuery(scj, "신천지"), true);
  assert.equal(C.matchesQuery(scj, "ㅅㅊㅈ"), true);
  assert.equal(C.matchesQuery(scj, "HWPL"), true);
  assert.equal(C.matchesQuery(scj, "요한계시록"), true);
  assert.equal(C.matchesQuery(scj, "마인크래프트"), false);
  assert.equal(C.matchesQuery(byId.jms, "정명석"), true);
  assert.equal(C.matchesQuery(byId.jms, "ㅈㅁㅅ"), true);
  assert.equal(C.matchesQuery(byId.intercop, "최바울"), true);
});

test("검색: 여러 단어 AND", () => {
  assert.equal(C.matchesQuery(byId.gnl, "박옥수 IYF"), true);
  assert.equal(C.matchesQuery(byId.gnl, "박옥수 신천지"), false);
});

test("검색: 천부교의 '신앙촌' 명칭", () => {
  const c = byId.cheonbu;
  assert.ok(c.name.includes("신앙촌"), c.name);
  assert.ok(c.aliases.includes("신앙촌"));
  assert.ok(c.summary.includes("신앙촌"));
  assert.equal(C.matchesQuery(c, "신앙촌"), true);
  assert.equal(C.matchesQuery(c, "ㅅㅇㅊ"), true);
  assert.equal(C.matchesQuery(c, "기장신앙촌"), true);
  const found = C.filterItems(orgs.orgs, { q: "신앙촌" }).map((o) => o.id);
  assert.ok(found.includes("cheonbu"), found.join(","));
  assert.equal(found[0], "cheonbu", "직접 일치가 첫 카드");
  const node = lineage.nodes.find((n) => n.org === "cheonbu");
  assert.ok(node.label.includes("신앙촌"), node.label);
});

test("가톨릭 파생: 천주교 교령은 개신교 결의와 분리", () => {
  const naju = byId.naju;
  assert.ok(naju, "나주 사례");
  assert.equal(naju.tradition, "기독교");
  assert.equal(naju.stream, "catholic");
  assert.equal(naju.denomRulings.length, 0, "개신교 교단 결의에 넣으면 안 된다");
  assert.ok(naju.catholicRulings.length >= 2, String(naju.catholicRulings.length));
  assert.equal(C.hasCatholicRulings(naju), true);
  assert.equal(C.hasCatholicRulings(byId.scj), false);
  assert.equal(C.matchesQuery(naju, "나주"), true);
  assert.equal(C.filterItems(orgs.orgs, { q: "나주" })[0].id, "naju", "검색 정렬: 직접 일치 우선");
  assert.equal(C.matchesQuery(naju, "ㅁㄹㅇ" ) , true);
  assert.ok(naju.catholicRulings.some((r) => r.body === "한국천주교주교회의" && r.year === 2026));
  assert.ok(naju.catholicRulings.some((r) => r.year === 2008 && r.body === "천주교 광주대교구"));
  const bayside = byId.bayside;
  assert.ok(bayside, "베이사이드 사례");
  assert.equal(bayside.stream, "catholic");
  assert.equal(bayside.denomRulings.length, 0);
  assert.ok(bayside.catholicRulings.some((r) => r.year === 1986), "브루클린교구 1986 선언문");
  assert.equal(C.matchesQuery(bayside, "미카엘회"), true);
  assert.equal(C.matchesQuery(bayside, "베이사이드"), true);
  for (const level of ["이단", "이단성", "미규정"]) {
    const ids = C.filterItems(orgs.orgs, { level }).map((o) => o.id);
    assert.ok(!ids.includes("naju"), level + " 필터에 나주가 들어감");
    assert.ok(!ids.includes("bayside"), level + " 필터에 베이사이드가 들어감");
  }
  assert.ok(lineage.streams.some((s) => s.id === "catholic"));
  for (const n of lineage.nodes.filter((x) => x.org === "naju" || x.org === "bayside")) {
    assert.equal(n.stream, "catholic", n.id);
  }
});

/* ---------- 필터 ---------- */
test("흐름 필터", () => {
  const list = C.filterItems(orgs.orgs, { stream: "guwonpa" });
  const ids = list.map((o) => o.id).sort();
  assert.deepEqual(ids, ["gbcc", "gnl", "lwm"]);
});

test("교단 규정 필터", () => {
  const ids = C.filterItems(orgs.orgs, { level: "이단" }).map((o) => o.id);
  for (const id of ["scj", "jms", "wmscog", "ffwpu", "gbcc", "jw", "sda", "darakbang", "intercop"]) {
    assert.ok(ids.includes(id), id + "가 이단 필터에 없음");
  }
  assert.ok(!ids.includes("sarangjeil"), "전광훈은 '이단성'이므로 제외되어야 함");
  const mid = C.filterItems(orgs.orgs, { level: "이단성" }).map((o) => o.id);
  assert.ok(mid.includes("sarangjeil"));
  assert.equal(C.topLevel(byId.grace), "이단", "은혜로교회는 합신 이단 결의가 있어 이단");
});

test("법원 기록 필터", () => {
  const pending = C.filterItems(orgs.orgs, { court: "pending" }).map((o) => o.id);
  for (const id of ["scj", "ffwpu", "intercop", "ansany", "haneulgung"]) assert.ok(pending.includes(id), id);
  const final = C.filterItems(orgs.orgs, { court: "final" }).map((o) => o.id);
  for (const id of ["jms", "grace", "manmin", "agadongsan"]) assert.ok(final.includes(id), id);
  const clear = C.filterItems(orgs.orgs, { court: "clear" }).map((o) => o.id);
  assert.ok(clear.includes("cheonbu"));
  assert.ok(!clear.includes("jms"));
});

test("필터 결합", () => {
  const list = C.filterItems(orgs.orgs, { stream: "guwonpa", court: "clear", q: "구원" });
  assert.ok(list.length >= 2);
  assert.ok(list.every((o) => o.stream === "guwonpa"));
});

/* ---------- 수위·상태 ---------- */
test("최고 규정 수위", () => {
  assert.equal(C.topLevel(byId.scj), "이단");
  assert.equal(C.topLevel(byId.sarangjeil), "이단성");
  assert.equal(C.topLevel(byId.manmin), "이단");
  assert.equal(C.topLevel(byId.agadongsan), "미규정");
});

test("법원 상태 요약", () => {
  assert.equal(C.courtState(byId.jms).label, "재판 중");
  assert.equal(C.courtState(byId.jms).hasFinal, true);
  assert.equal(C.courtState(byId.intercop).hasPending, true);
  assert.equal(C.courtState(byId.cheonbu).hasFinal, false);
});

/* ---------- 사건 상태 정합성 (이슈 #23) ---------- */
test("사건 상태: 2000년 1심 선고를 '재판 중'으로 세지 않는다", () => {
  const c = byId.daesoon.cases.find((x) => x.date === "2000-03-29");
  assert.ok(c, "대순진리회 2000년 사건");
  assert.equal(c.state, "1심");
  assert.equal(c.open, false);
  assert.ok(/미확인/.test(c.note || ""), c.note);
  const st = C.courtState(byId.daesoon);
  assert.equal(st.hasPending, false);
  assert.equal(st.label, "1심 선고");
  const pending = C.filterItems(orgs.orgs, { court: "pending" }).map((o) => o.id);
  assert.ok(!pending.includes("daesoon"), pending.join(","));
});

test("사건 상태: 1990년 수사 건(결론 미확인)은 재판 중이 아니다", () => {
  const c = byId.cheonbu.cases.find((x) => x.date === "1990-11");
  assert.ok(c, "천부교 1990년 수사");
  assert.equal(c.open, false);
  assert.equal(C.courtState(byId.cheonbu).hasPending, false);
  const pending = C.filterItems(orgs.orgs, { court: "pending" }).map((o) => o.id);
  assert.ok(!pending.includes("cheonbu"), pending.join(","));
});

test("사건 상태: open 필드로만 판정한다", () => {
  assert.equal(C.courtState({ cases: [{ state: "1심", date: "2000-03-29" }] }).hasPending, false);
  assert.equal(C.courtState({ cases: [{ state: "1심", date: "2000-03-29" }] }).label, "1심 선고");
  assert.equal(C.courtState({ cases: [{ state: "수사", date: "1990-11-00" }] }).hasPending, false);
  assert.equal(C.courtState({ cases: [{ state: "진행중", open: true }] }).hasPending, true);
  assert.equal(C.courtState({ cases: [{ state: "1심", open: true }] }).label, "재판 중");
});

test("사건 상태: 형사·수사 단계 7종만 쓴다", () => {
  const allowed = new Set(["수사", "진행중", "1심", "항소심", "확정", "불기소", "공소기각"]);
  for (const o of orgs.orgs) {
    for (const c of o.cases || []) {
      assert.ok(allowed.has(c.state), `${o.id} ${c.date} ${c.state}`);
      if (c.state === "진행중") assert.equal(c.open, true, `${o.id} ${c.date} 진행중은 open=true`);
      if (["확정", "불기소", "공소기각"].includes(c.state)) assert.notEqual(c.open, true, `${o.id} ${c.date} ${c.state}`);
    }
  }
  /* cases에는 법원 형사판결·수사만 — 민사·교단 결의·언론 보도가 다시 섞이지 않는다. */
  for (const o of orgs.orgs) {
    for (const c of o.cases || []) {
      assert.ok(!/민사|가처분|반환 청구|기자회견|총회|노회|사과문|신문 광고/.test(c.court || ""), `${o.id} ${c.date} ${c.court}`);
    }
  }
  assert.equal(byId.choetaemin.cases.length, 0, "최태민 카드는 비법적 항목을 cases에서 뺐다");
  for (const id of ["sarangjeil", "sda", "gnl", "lwm", "pyeonggang", "bigfaith"]) {
    assert.equal(byId[id].cases.length, 0, `${id}는 cases가 비어야 한다`);
  }
  assert.ok(byId.darakbang.denomRulings.some((r) => r.body === "한기총" && r.year === 2013 && /67명/.test(r.note)), "한기총 해제 표결은 결의 비고로 옮겼다");
});

test("법원 기록 '1심 선고' 필터", () => {
  const first = C.filterItems(orgs.orgs, { court: "first" }).map((o) => o.id);
  for (const id of ["agadongsan", "yeongsaeng", "daesoon", "damission", "ansany"]) assert.ok(first.includes(id), id + " ← " + first.join(","));
  const clear = C.filterItems(orgs.orgs, { court: "clear" }).map((o) => o.id);
  assert.ok(!clear.includes("daesoon"), "1심 선고 단체는 '형사 기록 없음'에 없음");
});

test("신천지 2026 진행 사건은 미확정으로 표기", () => {
  const scj = byId.scj;
  const y2026 = scj.cases.filter((c) => c.date.startsWith("2026"));
  assert.ok(y2026.some((c) => c.date === "2026-01-30" && c.state === "수사"), "압수수색(수사 단계)");
  assert.ok(y2026.some((c) => c.date === "2026-06-29" && c.state === "진행중"), "구속기소");
  assert.ok(y2026.some((c) => c.date === "2026-12-01" && c.state === "진행중"), "보석 허가");
  assert.ok(
    !y2026.some((c) => c.date !== "2026-02-25" && (c.state === "확정" || c.state === "해산확정")),
    "2026년 수사·재판 사건을 확정으로 적지 않는다"
  );
  assert.match(scj.caution, /미확정/);
  const pending = rulings.pending.find((p) => p.org === "scj" && p.name.includes("이만희"));
  assert.match(pending.status, /보석/);
  assert.match(pending.detail, /1심 진행 중/);
});

test("날짜 표기·정렬", () => {
  assert.equal(C.formatDate("2026-06-29"), "2026. 6. 29.");
  assert.equal(C.formatDate("2024-10"), "2024년 10월");
  assert.equal(C.formatDate("2026-10-00"), "2026년");
  assert.equal(C.formatDate("1992"), "1992년");
  const sorted = C.sortByDateDesc([{ date: "2020-01-01" }, { date: "2026-10-19" }, { date: "1998-06-23" }]);
  assert.deepEqual(sorted.map((x) => x.date), ["2026-10-19", "2020-01-01", "1998-06-23"]);
});

/* ---------- 계보 레이아웃 ---------- */
test("계보 레이아웃: 노드·링크 좌표", () => {
  const layout = C.layoutLineage(lineage);
  assert.equal(layout.nodes.length, lineage.nodes.length);
  assert.equal(layout.links.length, lineage.links.length);
  assert.ok(layout.width > 1000 && layout.width < 1800, "width " + layout.width);
  assert.ok(layout.height > 800 && layout.height < 1800, "height " + layout.height);
  for (const p of layout.nodes) {
    assert.ok(p.x >= 0 && p.x + p.w <= layout.width, p.id + " x");
    assert.ok(p.y >= 0 && p.y + p.h <= layout.height, p.id + " y");
  }
  assert.ok(layout.links.every((l) => /^M[\d.]+,[\d.]+ C/.test(l.d)));
});

test("계보 레이아웃: 겹치는 노드 없음", () => {
  const layout = C.layoutLineage(lineage);
  const seen = new Set();
  for (const p of layout.nodes) {
    const key = p.x + ":" + p.y;
    assert.ok(!seen.has(key), p.id + " 좌표 중복");
    seen.add(key);
  }
});

test("계보 링크 유형과 주장 링크", () => {
  const types = new Set(lineage.links.map((l) => l.type));
  for (const t of types) assert.ok(["direct", "influence", "claim"].includes(t), t);
  assert.ok(types.has("claim"), "주장 링크가 없음");
  const claim = lineage.links.filter((l) => l.type === "claim");
  for (const l of claim) assert.ok(/주장|사료/.test(l.label), l.from + "->" + l.to);
  assert.equal(C.layoutLineage(lineage).links.length, lineage.links.length);
});

test("계보 노드가 단체와 연결됨", () => {
  for (const n of lineage.nodes) {
    if (n.org) assert.ok(byId[n.org], n.id + " → " + n.org);
  }
  const linked = new Set(lineage.nodes.filter((n) => n.org).map((n) => n.org));
  assert.ok(linked.size >= 15, "연결 단체 " + linked.size);
});

/* ---------- 매트릭스 ---------- */
test("교단 매트릭스", () => {
  const bodies = ["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총"];
  const m = C.buildMatrix(orgs.orgs, bodies);
  assert.equal(m.bodies.length, 7);
  const scj = m.rows.find((r) => r.item.id === "scj");
  assert.equal(scj.cells["예장합동"].level, "이단");
  assert.equal(scj.cells["예장합동"].year, 1995);
  assert.equal(scj.cells["기감"].year, 2014);
  assert.equal(scj.cells["한기총"], undefined);
  const sda = m.rows.find((r) => r.item.id === "sda");
  assert.equal(sda.cells["기감"].level, "이단");
});

/* ---------- 계통(기독교/비기독교) ---------- */
test("계통 구분", () => {
  assert.equal(C.traditionOf(byId.scj), "기독교");
  assert.equal(C.traditionOf(byId.sgi), "비기독교");
  assert.equal(C.traditionOf(byId.tenrikyo), "비기독교");
  assert.equal(C.traditionOf(byId.daesoon), "비기독교");
  assert.equal(C.traditionOf(byId.jeungsando), "비기독교");
  assert.equal(C.traditionOf(byId.danworld), "비기독교");
  assert.equal(C.traditionOf(byId.haneulgung), "비기독교");
  const ids = C.filterItems(orgs.orgs, { tradition: "비기독교" }).map((o) => o.id).sort();
  assert.deepEqual(ids, ["daesoon", "danworld", "haneulgung", "jeungsando", "maum", "sgi", "tenrikyo", "yeongche"]);
  assert.ok(!C.filterItems(orgs.orgs, { tradition: "기독교" }).some((o) => o.tradition !== "기독교"));
});

test("비기독교 단체는 교단 규정 필터에서 제외", () => {
  const unset = C.filterItems(orgs.orgs, { level: "미규정" }).map((o) => o.id);
  assert.ok(!unset.includes("sgi"));
  assert.ok(!unset.includes("danworld"));
  for (const o of orgs.orgs.filter((x) => x.tradition === "비기독교")) {
    assert.equal(o.denomRulings.length, 0, o.id + " 교단 결의");
    assert.ok(o.badges.length >= 1, o.id + " 배지");
    assert.equal(C.topLevel(o), "미규정");
  }
});

/* ---------- 데이터 규모 ---------- */
test("데이터 규모", () => {
  assert.equal(orgs.orgs.length, 42);
  assert.ok(byId.haneulgung, "하늘궁 수록");
  assert.ok(byId.ansany, "안산 Y교회 수록");
  assert.equal(orgs.appendix.length, 0, "부록은 본편으로 승격");
  for (const id of ["damission", "choetaemin", "pyeonggang", "berea", "bigfaith"]) {
    assert.ok(byId[id], id + " 승격");
    assert.ok(byId[id].cases !== undefined && byId[id].doctrine.length > 0, id + " 필드");
  }
  assert.ok(!orgs.orgs.some((a) => a.id === "mormon" && false), "기존 승격 유지");
  assert.ok(byId.mormon && byId.jeonneung, "본문 승격");
  assert.equal(byId.mormon.stream, "foreign");
  assert.equal(byId.sgi.stream, "foreign");
  assert.equal(byId.tenrikyo.stream, "foreign");
  assert.ok(C.countRulings(orgs.orgs) >= 45, String(C.countRulings(orgs.orgs)));
  assert.ok(C.countCases(orgs.orgs) >= 40, String(C.countCases(orgs.orgs)));
  assert.ok(C.allSources(orgs.orgs).length >= 60, String(C.allSources(orgs.orgs).length));
  assert.equal(tactics.funnel.length, 4);
  assert.ok(tactics.routes.length >= 8);
  assert.ok(tactics.checklist.length >= 10);
});

test("판결 타임라인 데이터", () => {
  assert.ok(rulings.criminalFinal.length >= 10);
  assert.ok(rulings.pending.length >= 4);
  assert.ok(rulings.civil.length >= 5);
  assert.ok(rulings.milestones.length >= 10);
  for (const it of rulings.criminalFinal) {
    assert.ok(it.org === null || byId[it.org], it.name);
    /* 확인된 정밀도만 적는다 — 00 자리표시 없이 YYYY-MM-DD / YYYY-MM / YYYY (이슈 #51) */
    assert.match(it.date, /^\d{4}(-\d{2}(-\d{2})?)?$/, it.name);
    assert.ok(!it.date.includes("-00"), `${it.name}: ${it.date}`);
  }
});

test("모든 단체에 출처 2건 이상", () => {
  for (const o of orgs.orgs) {
    assert.ok(o.sources.length >= 2, o.id + " sources " + o.sources.length);
    for (const s of o.sources) assert.match(s.url, /^https?:\/\//);
  }
});

test("개인정보 문자열이 공개 자산에 없음", async () => {
  const { readdir } = await import("node:fs/promises");
  const walk = async (dir) => {
    const out = [];
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out.push(...await walk(p));
      else out.push(p);
    }
    return out;
  };
  const forbidden = ["Kyoyoung", "kyoyoung", "chukycheese", "수지", "용인", "yongin", "@gmail"];
  const phoneRe = /01[016789][-.\s]\d{3,4}[-.\s]\d{4}/;
  for (const f of await walk(join(ROOT, "public"))) {
    if (!/\.(html|js|css|json|svg|txt)$/.test(f)) continue;
    const text = await readFile(f, "utf8");
    /* 정식 도메인 kult.chukycheese.dev는 공식 URL(#60)이므로 스캔에서 제외 — 도메인 밖 사용자명 노출은 계속 잡는다. */
    const scanned = text.replaceAll("chukycheese.dev", "");
    for (const needle of forbidden) assert.ok(!scanned.includes(needle), `${f} contains ${needle}`);
    assert.ok(!phoneRe.test(scanned), `${f} contains phone number`);
  }
});

/* ---------- 지리산 영체마을 ---------- */
test("영체마을: 비기독교 카드 · 이단 배지 없음 · 미확정 구분", () => {
  const yc = byId.yeongche;
  assert.ok(yc, "영체마을 카드");
  assert.equal(yc.tradition, "비기독교");
  assert.equal(yc.stream, "healing");
  assert.equal(yc.denomRulings.length, 0, "개신교 교단 결의 없음");
  assert.ok(yc.badges.includes("사회적 논란"), String(yc.badges));
  assert.ok(!yc.badges.includes("이단"), "이단 배지를 쓰지 않는다");
  assert.equal(C.topLevel(yc), "미규정");
  assert.match(yc.summary, /영체/);
  assert.match(yc.summary, /미확정|의혹/);
  assert.match(yc.caution, /미확정|의혹/);
  assert.match(yc.caution, /특정 단체를 명시하지 않았/);
  assert.ok(yc.cases.length >= 2, String(yc.cases.length));
  assert.ok(yc.cases.every((c) => c.state === "수사"), "수사 단계로만 적는다");
  assert.ok(yc.sources.length >= 5, String(yc.sources.length));
  assert.ok(yc.sources.some((s) => /스트레이트/.test(s.outlet)));
  assert.ok(yc.sources.some((s) => s.date === "2016-06-13"), "자운선가 2016 보도");
  assert.equal(C.matchesQuery(yc, "영체마을"), true);
  assert.equal(C.matchesQuery(yc, "자운선가"), true);
  assert.equal(C.matchesQuery(yc, "ㅇㅊㅁㅇ"), true);
  assert.equal(C.filterItems(orgs.orgs, { q: "영체" })[0].id, "yeongche", "직접 일치가 첫 카드");
  const node = lineage.nodes.find((n) => n.org === "yeongche");
  assert.ok(node, "계보 노드");
  assert.equal(node.stream, "healing");
  assert.ok(lineage.streams.some((s) => s.id === "healing"));
  const loc = locations.features.find((f) => f.properties.orgId === "yeongche");
  assert.ok(loc, "거점");
  assert.equal(loc.properties.region, "경남");
  assert.ok(["시군구", "일대(추정)", "부지(일대)"].includes(loc.properties.precision), loc.properties.precision);
  assert.match(loc.properties.note, /주거|좌표/);
  assert.ok(tactics.routes.some((r) => r.id === "healing"), "포교 수법 힐링 경로");
});

/* ---------- 거점 지도 ---------- */
test("투영: 위도가 높을수록 위쪽(y 작음)", () => {
  const t = kmap.transform;
  const seoul = C.projectPoint(t, 126.98, 37.57);
  const busan = C.projectPoint(t, 129.04, 35.18);
  assert.ok(seoul.y < busan.y, "서울이 부산보다 위");
  assert.ok(seoul.x < busan.x, "서울이 부산보다 왼쪽");
  assert.ok(C.inKorea(126.98, 37.57));
  assert.ok(!C.inKorea(139.7, 35.7), "도쿄는 한국 아님");
  assert.ok(!C.inKorea(126.98, 45.0));
});

test("거점: 좌표가 지도 viewBox 안에 들어온다", () => {
  const [x0, y0, w, h] = kmap.viewBox;
  for (const f of locations.features) {
    const [lon, lat] = f.geometry.coordinates;
    assert.ok(C.inKorea(lon, lat), f.properties.id + " 좌표");
    const p = C.projectPoint(kmap.transform, lon, lat);
    assert.ok(p.x >= x0 && p.x <= x0 + w, f.properties.id + " x=" + p.x);
    assert.ok(p.y >= y0 && p.y <= y0 + h, f.properties.id + " y=" + p.y);
  }
});

test("거점: orgId·종류·정밀도·출처", () => {
  const kinds = new Set(["본부", "연수원·수련원", "성지·의전", "역사적 거점"]);
  for (const f of locations.features) {
    const p = f.properties;
    assert.ok(byId[p.orgId], p.id + " → " + p.orgId);
    assert.ok(kinds.has(p.kind), p.id + " kind " + p.kind);
    assert.ok(p.sources.length >= 1, p.id + " sources");
    for (const s of p.sources) assert.match(s.url, /^https?:\/\//);
    assert.ok(p.note.length > 10, p.id + " note");
  }
  const ids = locations.features.map((f) => f.properties.id);
  assert.equal(new Set(ids).size, ids.length, "id 중복");
  assert.ok(locations.features.length >= 15);
  assert.ok(new Set(locations.features.map((f) => f.properties.orgId)).size >= 15);
});

test("거점: 대표 좌표 검산(과천·금산·여주·나주)", () => {
  const get = (id) => locations.features.find((f) => f.properties.id === id).geometry.coordinates;
  const [lon1, lat1] = get("scj-hq");
  assert.ok(Math.abs(lon1 - 126.99) < 0.01 && Math.abs(lat1 - 37.427) < 0.005, "과천");
  const [lon2, lat2] = get("jms-wolmyeong");
  assert.ok(Math.abs(lon2 - 127.37) < 0.01 && Math.abs(lat2 - 36.124) < 0.005, "금산 월명동");
  const [lon3, lat3] = get("daesoon-yeoju");
  assert.ok(Math.abs(lon3 - 127.69) < 0.01 && Math.abs(lat3 - 37.277) < 0.005, "여주");
  const [lon4, lat4] = get("naju-mary");
  assert.ok(Math.abs(lon4 - 126.685) < 0.01 && Math.abs(lat4 - 35.052) < 0.005, "나주");
});

test("거점 필터: 흐름·계통·종류", () => {
  const lookup = byId;
  const kinds = C.filterLocations(locations.features, lookup, { kind: "역사적 거점" });
  assert.deepEqual(kinds.map((f) => f.properties.id).sort(), ["agadongsan", "choetaemin-daesa", "choetaemin-seonhwa", "damission-hq", "odaeyang-namsa", "scj-jangmak"]);
  const guwon = C.filterLocations(locations.features, lookup, { stream: "guwonpa" });
  assert.deepEqual(guwon.map((f) => f.properties.orgId).sort(), ["gbcc", "gnl", "lwm"]);
  const nonChristian = C.filterLocations(locations.features, lookup, { tradition: "비기독교" });
  assert.deepEqual(nonChristian.map((f) => f.properties.orgId).sort(), ["daesoon", "danworld", "haneulgung", "jeungsando", "maum", "sgi", "tenrikyo", "yeongche"]);
  const gi = C.filterLocations(locations.features, lookup, { stream: "gi" });
  assert.deepEqual(gi.map((f) => f.properties.id), ["danworld-hq"], "단월드 본사");
});

test("거점: 좌표를 넣지 않은 단체는 안산 Y교회 1곳(사유 기재)", () => {
  const pinned = new Set(locations.features.map((f) => f.properties.orgId));
  const missing = [...orgs.orgs, ...orgs.appendix].filter((o) => !pinned.has(o.id)).map((o) => o.id).sort();
  assert.deepEqual(missing, ["ansany"]);
  assert.ok(pinned.size >= 28, "거점이 있는 단체 " + pinned.size);
});

test("핀 묶음: 임계 거리로 묶고 순서가 결정적", () => {
  const pts = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 50, y: 0 }, { x: 52, y: 1 }];
  const a = C.clusterPoints(pts, 10);
  const b = C.clusterPoints(pts, 10);
  assert.equal(a.length, 2);
  assert.equal(a.map((c) => c.items.length).join(","), "2,2");
  assert.equal(a.map((c) => c.items.length).join(","), b.map((c) => c.items.length).join(","));
  assert.equal(C.clusterPoints(pts, 1).length, 4);
  assert.equal(C.clusterPoints(pts, 100).length, 1);
});

test("CSV 내보내기 = 저장된 locations.csv", async () => {
  const csv = C.locationsToCsv(locations);
  const file = await readFile(join(ROOT, "public/data/locations.csv"), "utf8");
  assert.equal(csv.split("\n")[0], file.split("\n")[0]);
  assert.equal(csv.trim().split("\n").length, file.trim().split("\n").length);
  const ids = csv.trim().split("\n").slice(1).map((l) => l.slice(0, l.indexOf(",")));
  assert.deepEqual(ids, locations.features.map((f) => f.properties.id));
  assert.match(csv, /scj-hq,.*37\.4273,126\.993/);
});

/* ---------- 표식 도식 ---------- */
test("표식: 전체 단체 · art 함수 존재", () => {
  assert.equal(symbols.symbols.length, orgs.orgs.length);
  const orgIds = new Set(orgs.orgs.map((o) => o.id));
  for (const id of orgIds) assert.ok(symbols.symbols.some((s) => s.orgId === id), id + " 표식 항목 없음");
  for (const s of symbols.symbols) {
    assert.ok(byId[s.orgId], s.orgId);
    assert.ok(s.marks.length >= 1, s.orgId);
    for (const m of s.marks) {
      assert.ok(m.label && m.structure, s.orgId + " mark");
      assert.equal(typeof Art[m.art], "function", s.orgId + " art " + m.art);
      for (const c of m.colors || []) assert.match(c.hex, /^#[0-9A-Fa-f]{6}$/);
    }
    assert.ok(s.official && /^https?:\/\//.test(s.official.url), s.orgId + " official");
  }
  assert.match(symbols.notice, /상표|복제/);
});

test("표식: 도식 SVG가 유효한 마크업을 돌려준다", () => {
  const html = SymArt.render(symbols.symbols[0].marks[0], 96);
  assert.match(html, /^<svg class="sym-art" viewBox="0 0 100 100"/);
  assert.match(html, /role="img"/);
  assert.match(html, /<title>/);
  assert.match(html, /<\/svg>$/);
  assert.ok(html.length > 200, "도형이 그려져야 함");
  for (const s of symbols.symbols) {
    for (const m of s.marks) {
      const out = SymArt.render(m, 72);
      assert.ok(out.includes("</svg>"), s.orgId);
      assert.ok(!/NaN|undefined/.test(out), s.orgId + " " + m.art + " 에 NaN/undefined");
    }
  }
});

test("표식 없는 단체: none 도식", () => {
  const gnl = symbols.symbols.find((s) => s.orgId === "gnl");
  assert.equal(gnl.marks[0].art, "none");
  assert.match(SymArt.render(gnl.marks[0], 96), /stroke-dasharray/);
});

test("표식: 기독교복음침례회·생명의말씀선교회 공식 마크 도식", () => {
  const gbcc = symbols.symbols.find((s) => s.orgId === "gbcc");
  const lwm = symbols.symbols.find((s) => s.orgId === "lwm");
  assert.equal(gbcc.grade, "A");
  assert.equal(gbcc.marks[0].art, "ebcGlobeDove");
  assert.match(gbcc.official.url, /ebcworld\.org/);
  assert.equal(lwm.grade, "A");
  assert.equal(lwm.marks[0].art, "lwmGlobeDove");
  assert.match(lwm.official.url, /jbch\.org/);
  const gsvg = SymArt.render(gbcc.marks[0], 96);
  const lsvg = SymArt.render(lwm.marks[0], 96);
  assert.ok(gsvg.length > 800, "gbcc 도식이 그려져야 함");
  assert.ok(lsvg.length > 800, "lwm 도식이 그려져야 함");
  assert.ok(!/NaN|undefined/.test(gsvg + lsvg));
  assert.notEqual(gsvg, lsvg, "두 단체는 서로 다른 도식");
  assert.match(gsvg, /1E4C9A|2E74C0/);
  assert.match(lsvg, /23B2E8|005197/);
});

test("표식: 인터콥·사랑제일교회 표식 도식", () => {
  const intercop = symbols.symbols.find((s) => s.orgId === "intercop");
  const sarangjeil = symbols.symbols.find((s) => s.orgId === "sarangjeil");
  assert.equal(intercop.grade, "A");
  assert.equal(intercop.marks[0].art, "intercopVortex");
  assert.match(intercop.official.url, /intercp\.net/);
  assert.equal(sarangjeil.grade, "A");
  assert.equal(sarangjeil.marks[0].art, "sarangjeilFlame");
  assert.match(sarangjeil.official.url, /sarangjeil\.com/);
  const isvg = SymArt.render(intercop.marks[0], 96);
  const jsvg = SymArt.render(sarangjeil.marks[0], 96);
  assert.ok(isvg.length > 600, "intercop 도식이 그려져야 함");
  assert.ok(jsvg.length > 600, "sarangjeil 도식이 그려져야 함");
  assert.ok(!/NaN|undefined/.test(isvg + jsvg));
  assert.notEqual(isvg, jsvg, "두 단체는 서로 다른 도식");
  assert.match(isvg, /E03E6C|8CC63F|00AEEF/);
  assert.match(isvg, /2B3990/);
  assert.match(jsvg, /F3B328/);
  assert.match(jsvg, /E11D48|F97316|FACC15/);
});

test("표식: 다락방(세계복음화전도협회) 원형 씰 도식", () => {
  const darakbang = symbols.symbols.find((s) => s.orgId === "darakbang");
  assert.ok(darakbang, "다락방 표식 항목");
  assert.equal(darakbang.grade, "A");
  assert.equal(darakbang.marks[0].art, "darakbangSeal");
  assert.match(darakbang.marks[0].label, /세계복음화전도협회/);
  assert.match(darakbang.official.url, /weea\.kr/);
  assert.ok(darakbang.meanings.some((m) => /익투스/.test(m)), "익투스 서술");
  assert.match(symbols.scope, new RegExp(`${orgs.orgs.length}개 단체`));
  assert.ok(!/다락방/.test(symbols.scope), "다락방은 제외 목록에서 빠져야 함");
  const svg = SymArt.render(darakbang.marks[0], 96);
  assert.ok(svg.length > 500, "도식이 그려져야 함");
  assert.ok(!/NaN|undefined/.test(svg));
  assert.match(svg, /viewBox="0 0 100 100"/);
  assert.equal((svg.match(/<circle/g) || []).length >= 3, true, "고리·눈 원");
  assert.match(svg, /#FFFFFF/);
});

test("표식: 이슈 #4 신규 도식 4종 + 미수록 6곳 등급 D", () => {
  const cases = { manmin: "manminFacade", pyeonggang: "pyeonggangSeal", berea: "sungrakScroll", bigfaith: "heartCross" };
  for (const [id, art] of Object.entries(cases)) {
    const sym = symbols.symbols.find((s) => s.orgId === id);
    assert.ok(sym, id + " 표식 항목");
    assert.equal(sym.grade, "A", id + " 등급");
    assert.equal(sym.marks[0].art, art);
    assert.ok(sym.official && /^https?:\/\//.test(sym.official.url), id + " official");
    const svg = SymArt.render(sym.marks[0], 96);
    assert.ok(svg.length > 200, id + " 도식");
    assert.ok(!/NaN|undefined/.test(svg), id + " NaN");
  }
  const heart = SymArt.render(symbols.symbols.find((s) => s.orgId === "bigfaith").marks[0], 96);
  assert.match(heart, /EF4378/);
  const pkg = SymArt.render(symbols.symbols.find((s) => s.orgId === "pyeonggang").marks[0], 96);
  /* 먹색(#231F20) 원본은 어두운 카드에서 읽히도록 밝은 잉크로 바꿔 그린다. */
  assert.equal(symbols.symbols.find((s) => s.orgId === "pyeonggang").marks[0].colors[0].hex, "#231F20");
  assert.match(pkg, /e9e5dc/i);
  const mn = SymArt.render(symbols.symbols.find((s) => s.orgId === "manmin").marks[0], 96);
  assert.match(mn, /1F64C3/);

  for (const id of ["grace", "agadongsan", "odaeyang", "damission", "choetaemin", "yeongche"]) {
    const sym = symbols.symbols.find((s) => s.orgId === id);
    assert.ok(sym, id + " 표식 항목");
    assert.equal(sym.grade, "D", id + " 등급");
    assert.equal(sym.marks[0].art, "none", id + " art");
    assert.ok(sym.caveat && sym.caveat.length > 20, id + " 사유");
  }
});

/* ---------- 위장·유관 도감 ---------- */
const fronts = await read("public/data/front-groups.json");
const frontGroups = fronts.groups;
const frontFields = new Set(fronts.fields.map((f) => f.id));
const frontLinks = new Set(fronts.linkTypes.map((l) => l.id));
const frontIds = (ids) => C.filterFrontGroups(frontGroups, { orgLookup: byId, q: ids }).map((g) => g.id);
const frontByOrg = (orgId) => C.filterFrontGroups(frontGroups, { orgLookup: byId, org: orgId }).map((g) => g.id);

test("도감: 규모·모체 연결·id", () => {
  assert.equal(frontGroups.length, 44);
  const ids = frontGroups.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length, "id 중복");
  assert.ok(new Set(frontGroups.map((g) => g.orgId)).size >= 7);
  for (const g of frontGroups) {
    assert.ok(byId[g.orgId], g.id + " → " + g.orgId);
    assert.ok(frontFields.has(g.field), g.id + " field " + g.field);
    assert.ok(frontLinks.has(g.relation), g.id + " relation " + g.relation);
    assert.ok("ABCD".includes(g.certainty), g.id + " certainty " + g.certainty);
    assert.ok(g.surface.length >= 30, g.id + " surface");
    assert.ok(g.link.length >= 50, g.id + " link");
    assert.ok(g.signals.length >= 2, g.id + " signals");
    assert.ok(g.sources.length >= 1, g.id + " sources");
    for (const s of g.sources) {
      assert.match(s.url, /^https?:\/\//, g.id + " url " + s.url);
      assert.ok(s.outlet && s.title, g.id + " source field");
    }
    if (g.official) assert.match(g.official.url, /^https?:\/\//, g.id + " official");
  }
});

test("도감: 분야·관계 유형 정의", () => {
  const fieldIds = new Set(fronts.fields.map((f) => f.id));
  const linkIds = new Set(fronts.linkTypes.map((l) => l.id));
  assert.deepEqual([...linkIds].sort(), ["alleged", "corporate", "disclosed", "offshoot", "school"]);
  assert.ok(fieldIds.has("education") && fieldIds.has("media") && fieldIds.has("volunteer"));
  assert.deepEqual(Object.keys(fronts.certainties).sort(), ["A", "B", "C", "D"]);
  assert.match(fronts.notice, /공식 산하·유관|법적/);
  assert.match(fronts.caution, /판결/);
});

test("도감 검색: 모체 단체·초성·이름", () => {
  const scj = frontIds("신천지");
  for (const id of ["hwpl", "iwpg", "ipyg", "zion-center", "cheonji-ilbo", "zion-online", "unpo"]) {
    assert.ok(scj.includes(id), id + "가 신천지 검색에 없음");
  }
  assert.deepEqual(frontIds("ㅅㅊㅈ").sort(), scj.sort());
  assert.equal(frontIds("HWPL")[0], "hwpl");
  assert.deepEqual(frontIds("ㅎㅇㅍ"), ["sunhak-up"], "ㅎㅇㅍ → 선학유피대학원대학교 별칭");
  assert.equal(frontIds("국제위러브유")[0], "weloveu");
  assert.ok(frontIds("통일교").includes("upf"));
  assert.ok(frontIds("박옥수").includes("iyf"));
  assert.deepEqual(frontIds("단월드").slice(0, 4).sort(), frontByOrg("danworld").sort());
  assert.ok(frontIds("ㄷㅇㄷ").includes("br-brain"), "초성은 본문 부분 일치도 포함");
  assert.equal(frontIds("없는기관이름").length, 0);
});

test("도감 검색: 여러 단어 AND", () => {
  assert.ok(frontIds("신천지 성경교육").includes("zion-center"));
  assert.equal(frontIds("신천지 성경교육").includes("hwpl"), false, "평화 기관은 성경교육 조건에서 제외");
  assert.equal(frontIds("신천지 없는다른말").length, 0);
});

test("도감 필터: 분야·모체·관계 유형", () => {
  const edu = C.filterFrontGroups(frontGroups, { orgLookup: byId, field: "education" }).map((g) => g.id);
  assert.equal(edu.length, 13);
  assert.ok(edu.includes("sunmoon") && edu.includes("rutc") && edu.includes("br-brain"));
  assert.equal(frontByOrg("scj").length, 12);
  assert.equal(frontByOrg("ffwpu").length, 9);
  assert.equal(frontByOrg("gnl").length, 6);
  const alleged = C.filterFrontGroups(frontGroups, { orgLookup: byId, link: "alleged" }).map((g) => g.id);
  assert.equal(alleged.length, 7);
  const school = C.filterFrontGroups(frontGroups, { orgLookup: byId, link: "school" }).map((g) => g.id);
  assert.deepEqual(school.sort(), ["daejin", "gcuf", "sunhak-up", "sunmoon", "ube"]);
  const combo = C.filterFrontGroups(frontGroups, { orgLookup: byId, org: "scj", field: "education" }).map((g) => g.id);
  assert.deepEqual(combo.sort(), ["zion-center", "zion-online"]);
  assert.equal(C.filterFrontGroups(frontGroups, { orgLookup: byId, field: "culture" })[0].id, "gracias");
});

test("도감: 개별 항목의 근거·주의 문구", () => {
  const byIdFront = Object.fromEntries(frontGroups.map((g) => [g.id, g]));
  assert.equal(byIdFront.hwpl.orgId, "scj");
  assert.equal(byIdFront.hwpl.relation, "disclosed");
  assert.equal(byIdFront.hwpl.certainty, "A");
  assert.ok(byIdFront.hwpl.signals.length >= 3);
  assert.match(byIdFront.hwpl.caution, /취소/);
  assert.match(byIdFront["cheonji-ilbo"].caution, /기관지/);
  assert.match(byIdFront.rutc.caution, /수사|확정/);
  assert.match(byIdFront.gracias.caution, /판결/);
  assert.ok(byIdFront.gracias.sources.some((s) => s.url.includes("6464237")), "대법원 확정 보도");
  assert.equal(byIdFront["asez-star"].relation, "disclosed");
  assert.match(byIdFront.weloveu.link, /새생명복지회/);
  assert.match(byIdFront.segye.link, /유지재단/);
});

test("도감: 아류·분파 계보", () => {
  const offshoots = frontGroups.filter((g) => g.relation === "offshoot");
  assert.equal(offshoots.length, 7);
  assert.deepEqual([...new Set(offshoots.map((g) => g.orgId))].sort(), ["cheonbu", "ffwpu", "scj"]);
  const ids = C.filterFrontGroups(frontGroups, { orgLookup: byId, link: "offshoot" }).map((g) => g.id).sort();
  assert.deepEqual(ids, ["cheonbu-eden", "ffwpu-sanctuary", "scj-baekgwanseok", "scj-choiwoopyeong", "scj-jeunggeo", "scj-mujigae", "scj-sungsan"]);
  for (const g of offshoots) {
    assert.ok(g.caution && g.caution.length >= 20, g.id + " caution");
    assert.ok(g.signals.length >= 2, g.id + " signals");
  }
  const byIdFront = Object.fromEntries(frontGroups.map((g) => [g.id, g]));
  assert.equal(byIdFront["scj-mujigae"].certainty, "B");
  assert.match(byIdFront["scj-mujigae"].link, /아류/);
  assert.equal(byIdFront["scj-jeunggeo"].certainty, "B");
  assert.equal(byIdFront["scj-sungsan"].certainty, "C");
  assert.match(byIdFront["scj-sungsan"].caution, /2020/);
  assert.equal(byIdFront["scj-baekgwanseok"].orgId, "scj");
  assert.equal(byIdFront["scj-choiwoopyeong"].orgId, "scj");
  assert.equal(byIdFront["ffwpu-sanctuary"].orgId, "ffwpu");
  assert.match(byIdFront["ffwpu-sanctuary"].caution, /인정하지 않습니다/);
  assert.equal(byIdFront["cheonbu-eden"].orgId, "cheonbu");
  assert.match(byIdFront["cheonbu-eden"].link, /천부교/);
  assert.match(fronts.offshootNote, /120~150/);
  assert.match(fronts.offshootNote, /추정/);
  assert.equal(fronts.offshootSources.length, 4);
  assert.ok(fronts.offshootSources.some((s) => s.url.includes("D7Lp4_ghGjQ")));
  assert.ok(fronts.offshootSources.some((s) => s.url.includes("19990513005004")));
  assert.ok(frontIds("무지개").includes("scj-mujigae"));
  assert.ok(frontIds("신천지").includes("scj-sungsan"));
});

test("도감: 제외 매체 출처 없음", () => {
  const banned = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파뉴스", "민들레"];
  for (const g of frontGroups) {
    for (const s of g.sources) {
      for (const b of banned) assert.ok(!s.outlet.includes(b), g.id + " ← " + s.outlet);
    }
  }
});

/* ---------- 수법 감별 퀴즈 ---------- */
const tacticsByGroup = await read("public/data/tactics-by-group.json");
const quizGroups = tacticsByGroup.groups;
const quizSigs = quizGroups.flatMap((g) => g.signatures.map((s) => ({ ...s, org: g.org })));

test("감별 신호: 단체 40곳 · orgs.json 연결", () => {
  assert.equal(quizGroups.length, 40);
  const ids = quizGroups.map((g) => g.org);
  assert.equal(new Set(ids).size, ids.length, "org 중복 없음");
  for (const g of quizGroups) {
    assert.ok(byId[g.org], g.org + " orgs.json에 없음");
    assert.ok(g.intro.length >= 40, g.org + " intro");
    assert.ok(g.signatures.length >= 3 && g.signatures.length <= 6, g.org + " signatures");
    assert.ok(g.sources.length >= 1, g.org + " sources");
    for (const s of g.signatures) {
      assert.match(s.grade, /^[A-D]$/, s.id + " grade");
      assert.ok(s.sources.length >= 1, s.id + " source");
      assert.ok(g.sources.some((x) => x.url === s.sources[0].url), s.id + " group source");
    }
  }
});

test("감별 신호: 전체 단체 중 제외 단체만 사유를 남기고 전부 수록", () => {
  const cov = tacticsByGroup.coverage;
  assert.ok(cov, "coverage 없음");
  assert.equal(cov.orgs, orgs.orgs.length);
  assert.deepEqual(cov.excluded.map((e) => e.org), ["odaeyang", "ansany"]);
  for (const e of cov.excluded) assert.ok(e.reason.length >= 30, e.org + " 사유");
  const covered = new Set(quizGroups.map((g) => g.org));
  const excluded = new Set(cov.excluded.map((e) => e.org));
  assert.equal(cov.covered, covered.size);
  assert.deepEqual([...covered].filter((id) => excluded.has(id)), [], "제외 단체가 수록됨");
  const uncovered = orgs.orgs.filter((o) => !covered.has(o.id) && !excluded.has(o.id)).map((o) => o.id);
  assert.deepEqual(uncovered, [], "미수록 단체");
  for (const id of ["grace", "pyeonggang", "bigfaith", "berea", "naju", "bayside", "sda", "sgi", "tenrikyo", "daesoon", "jeungsando", "danworld", "cheonbu", "yeongsaeng", "damission", "choetaemin", "agadongsan"]) {
    assert.ok(covered.has(id), id + " 누락");
  }
});

test("감별 신호: 퀴즈 문장은 고유하고 D 등급을 쓰지 않는다", () => {
  const prompts = quizSigs.filter((s) => s.quiz).map((s) => s.prompt);
  assert.equal(new Set(prompts).size, prompts.length, "prompt 중복");
  assert.ok(quizSigs.filter((s) => s.quiz).length >= 30);
  for (const s of quizSigs.filter((x) => x.quiz)) {
    assert.ok(s.prompt.length >= 20, s.id + " prompt");
    assert.notEqual(s.grade, "D", s.id + " D 등급");
  }
  assert.ok(tacticsByGroup.shared.length >= 3);
  for (const s of tacticsByGroup.shared) assert.ok(s.why.length >= 20, s.id + " why");
});

test("감별 신호: 제외 매체 미사용", () => {
  const banned = ["wikitree.co.kr", "huffingtonpost.kr", "insight.co.kr", "newdaily.co.kr", "dailian.co.kr", "sisatapa.com", "mindlenews.com"];
  const urls = [
    ...quizGroups.flatMap((g) => g.sources.map((s) => s.url)),
    ...tacticsByGroup.shared.flatMap((s) => s.sources.map((x) => x.url)),
  ];
  for (const u of urls) for (const b of banned) assert.ok(!u.includes(b), u);
});

/* ---------- 하늘궁(허경영) ---------- */
test("하늘궁: 비기독교 카드 · 교단 결의 없음 · 1심 재판 중 구분", () => {
  const hg = byId.haneulgung;
  assert.ok(hg, "하늘궁 카드");
  assert.equal(hg.tradition, "비기독교");
  assert.equal(hg.stream, "spirit");
  assert.equal(hg.denomRulings.length, 0, "개신교 교단 결의 없음");
  assert.equal(hg.churchRulings.length, 1, "예장합동 106회 헌의안 기각 기록");
  assert.ok(hg.badges.includes("사회적 논란"), String(hg.badges));
  assert.ok(!hg.badges.includes("이단"), "이단 배지를 쓰지 않는다");
  assert.equal(C.topLevel(hg), "미규정");
  assert.match(hg.summary, /하늘궁/);
  assert.match(hg.summary, /재판/);
  assert.match(hg.summary, /선고/);
  assert.match(hg.caution, /확정되지 않았/);
  assert.match(hg.caution, /부인/);
  assert.ok(hg.cases.length >= 4, String(hg.cases.length));
  assert.ok(hg.cases.some((c) => c.state === "확정" && c.date === "2023-10-25"), "공직선거법 확정");
  const trial = hg.cases.find((c) => c.open === true);
  assert.ok(trial, "재판 중 사건");
  assert.equal(trial.state, "진행중");
  assert.match(trial.note, /고지|재판 중/);
  assert.ok(hg.sources.length >= 15, String(hg.sources.length));
  assert.ok(hg.sources.some((s) => s.url.includes("AKR20261210166900060")), "12. 10. 구형 보도");
  assert.equal(C.matchesQuery(hg, "허경영"), true);
  assert.equal(C.matchesQuery(hg, "초종교하늘궁"), true);
  const node = lineage.nodes.find((n) => n.org === "haneulgung");
  assert.ok(node, "계보 노드");
  assert.equal(node.stream, "spirit");
  assert.ok(lineage.streams.some((s) => s.id === "spirit"));
  const loc = locations.features.find((f) => f.properties.orgId === "haneulgung");
  assert.ok(loc, "거점");
  assert.equal(loc.properties.region, "경기");
  assert.equal(loc.properties.kind, "본부");
  assert.ok(["부지", "부지(일대)", "건물"].includes(loc.properties.precision), loc.properties.precision);
  const sym = symbols.symbols.find((s) => s.orgId === "haneulgung");
  assert.ok(sym, "표식 항목");
  assert.equal(sym.grade, "C");
  assert.equal(typeof Art[sym.marks[0].art], "function", sym.marks[0].art);
  const tbg = tacticsByGroup.groups.find((g) => g.org === "haneulgung");
  assert.ok(tbg, "감별 신호");
  assert.ok(tbg.routes.includes("healing") && tbg.routes.includes("politics"), String(tbg.routes));
  assert.ok(tbg.signatures.length >= 3);
  assert.ok(tbg.signatures.some((s) => s.id === "hg-price"), "영성 상품 가격 신호");
  const rel = fronts.groups.filter((g) => g.orgId === "haneulgung").map((g) => g.id).sort();
  assert.deepEqual(rel, ["haneulgung-center", "hky-tv", "nrp"]);
  const nrp = fronts.groups.find((g) => g.id === "nrp");
  assert.equal(nrp.field, "politics");
  assert.ok(fronts.fields.some((f) => f.id === "politics"));
  assert.equal(nrp.relation, "disclosed");
});

test("퀴즈: 10문제 = 고유 신호 8 + 공통 2, 보기 4개에 정답 포함", () => {
  const items = C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(20261205) });
  assert.equal(items.length, 10);
  assert.equal(items.filter((q) => q.common).length, 2);
  assert.equal(new Set(items.map((q) => q.id)).size, 10, "문제 중복 없음");
  const distinctOrgs = new Set(items.filter((q) => !q.common).map((q) => q.groupOrg));
  assert.equal(distinctOrgs.size, 8, "단체별 1문제");
  for (const q of items) {
    assert.equal(q.choices.length, 4, q.id + " 보기 4개");
    assert.equal(new Set(q.choices.map((c) => c.key)).size, 4, q.id + " 보기 중복");
    assert.ok(q.choices.some((c) => c.key === q.correctKey), q.id + " 정답 포함");
    assert.ok(q.text.length >= 30, q.id + " 신호 원문");
    assert.ok(q.sources.length >= 1, q.id + " 출처");
    if (q.common) assert.equal(q.correctKey, "common");
    else assert.equal(q.correctKey, "org:" + q.groupOrg);
    if (!q.common) assert.ok(q.prompt !== q.text, q.id + " 상황 문장과 신호 원문 분리");
  }
});

test("퀴즈: 시드가 같으면 같은 세트·같은 보기 배치", () => {
  const a = C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(7) });
  const b = C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(7) });
  assert.deepEqual(a.map((q) => q.id), b.map((q) => q.id));
  assert.deepEqual(a.map((q) => q.choices.map((c) => c.key)), b.map((q) => q.choices.map((c) => c.key)));
});

test("퀴즈: 신규 단체 신호가 출제 후보에 들어간다(단체당 1문제 유지)", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 120; seed++) {
    const items = C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(seed) });
    assert.equal(items.length, 10);
    assert.equal(new Set(items.filter((q) => !q.common).map((q) => q.groupOrg)).size, 8, "단체당 1문제");
    items.filter((q) => !q.common).forEach((q) => seen.add(q.groupOrg));
  }
  for (const id of ["grace", "pyeonggang", "bigfaith", "berea", "naju", "bayside", "sda", "sgi", "tenrikyo", "daesoon", "jeungsando", "danworld", "cheonbu", "yeongsaeng", "damission", "choetaemin", "agadongsan"]) {
    assert.ok(seen.has(id), id + " 120시드 안에 한 번도 출제되지 않음");
  }
  assert.ok(seen.size >= 35, "출제된 단체 " + seen.size);
});

test("퀴즈: 보기 배치는 문제 id로 고정된다", () => {
  const runs = [11, 12, 13, 14, 15, 16].map((seed) => C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(seed) }));
  const layouts = {};
  let repeats = 0;
  for (const items of runs) {
    for (const q of items) {
      const order = q.choices.map((c) => c.key).join(",");
      if (layouts[q.id]) { assert.equal(layouts[q.id], order, q.id + " 배치 고정"); repeats += 1; }
      else layouts[q.id] = order;
    }
  }
  assert.ok(Object.keys(layouts).length >= 25, String(Object.keys(layouts).length));
  assert.ok(repeats >= 8, String(repeats));
});

test("퀴즈: 정답 위치가 한쪽에 몰리지 않는다", () => {
  const pos = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (let seed = 1; seed <= 8; seed++) {
    const items = C.buildQuizItems(tacticsByGroup, { routes: tactics.routes, rng: C.quizRandom(seed) });
    for (const q of items) pos[q.choices.findIndex((c) => c.key === q.correctKey)] += 1;
  }
  for (const k of Object.keys(pos)) assert.ok(pos[k] >= 12, "위치 " + k + " = " + pos[k]);
});

test("퀴즈 점수 계산", () => {
  const items = [{ correctKey: "a" }, { correctKey: "b" }, { correctKey: "c" }];
  assert.equal(C.quizScore(items, [{ key: "a", ok: true }, { key: "x", ok: false }]), 1);
  assert.equal(C.quizScore(items, []), 0);
});

/* ---------- 포교 시나리오 체험 ---------- */
const scenarios = await read("public/data/scenarios.json");
const routeIds = new Set(tactics.routes.map((r) => r.id));
const orgIds = new Set([...orgs.orgs, ...orgs.appendix].map((o) => o.id));

function signalOf(ref) {
  return C.scenarioSignalOf(tacticsByGroup, ref);
}

function allWalks(sc) {
  const out = [];
  const nodes = C.scenarioNodes(sc);
  for (let depth = 0; depth <= nodes.length; depth++) {
    const keys = [];
    for (let i = 0; i < depth; i++) keys.push("stay");
    keys.push("leave");
    out.push(C.scenarioWalk(tacticsByGroup, sc, keys));
  }
  out.push(C.scenarioWalk(tacticsByGroup, sc, new Array(nodes.length).fill("stay")));
  return out;
}

test("시나리오: 5~7개 경로 · 3~4단계 · 단체·경로 참조 정합", () => {
  assert.ok(scenarios.scenarios.length >= 5 && scenarios.scenarios.length <= 7, String(scenarios.scenarios.length));
  assert.ok(scenarios.intro.length >= 40);
  assert.ok(scenarios.scopeNote.length >= 40);
  assert.equal(scenarios.method.options.length, 2);
  const ids = scenarios.scenarios.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, "시나리오 id 중복");
  for (const sc of scenarios.scenarios) {
    assert.ok(sc.title.length >= 2, sc.id + " title");
    assert.ok(sc.icon, sc.id + " icon");
    assert.ok(sc.route === null || routeIds.has(sc.route), sc.id + " route");
    assert.ok(orgIds.has(sc.org), sc.id + " org");
    assert.ok(sc.groups.includes(sc.org), sc.id + " groups");
    for (const g of sc.groups) assert.ok(orgIds.has(g), sc.id + " groups " + g);
    assert.ok(sc.intro.length >= 40, sc.id + " intro");
    const nodes = sc.nodes;
    assert.ok(nodes.length >= 3 && nodes.length <= 4, sc.id + " 단계 수 " + nodes.length);
    assert.equal(new Set(nodes.map((n) => n.id)).size, nodes.length, sc.id + " 단계 id 중복");
  }
});

test("시나리오: 모든 단계 신호가 감별 신호 id로 해석되고 D 등급을 쓰지 않는다", () => {
  let refs = 0;
  for (const sc of scenarios.scenarios) {
    for (const n of sc.nodes) {
      assert.ok(n.signals.length >= 1, sc.id + "/" + n.id + " signals");
      for (const ref of n.signals) {
        const sig = signalOf(ref);
        assert.ok(sig, sc.id + "/" + n.id + " ← " + ref);
        assert.ok(sig.text.length >= 30, ref + " 신호 원문");
        assert.ok(sig.sources.length >= 1, ref + " 출처");
        assert.notEqual(sig.grade, "D", ref + " D 등급");
        refs++;
      }
    }
  }
  assert.ok(refs >= 20, String(refs));
});

test("시나리오: 상황 설명과 신호 원문을 구분하고 설득 대사를 재현하지 않는다", () => {
  const situations = [];
  for (const sc of scenarios.scenarios) {
    for (const n of sc.nodes) {
      assert.ok(n.situation.length >= 60, sc.id + "/" + n.id + " situation");
      assert.ok(!/["“”]/.test(n.situation), sc.id + "/" + n.id + " 상황에 직접 대사");
      for (const ref of n.signals) {
        const sig = signalOf(ref);
        assert.notEqual(n.situation, sig.text, sc.id + "/" + n.id + " 상황 = 신호 원문 복사");
      }
      situations.push(n.situation);
    }
  }
  assert.equal(new Set(situations).size, situations.length, "상황 문장 중복");
});

test("시나리오: 모든 단계의 두 선택지가 다음 단계나 종료로 이어진다", () => {
  for (const sc of scenarios.scenarios) {
    const nodes = C.scenarioNodes(sc);
    nodes.forEach((n, i) => {
      const last = i === nodes.length - 1;
      const choices = C.scenarioChoices(sc, n.id);
      assert.equal(choices.length, 2, sc.id + "/" + n.id + " 선택지 2개");
      assert.deepEqual(Array.from(choices.map((c) => c.key)), ["stay", "leave"]);
      assert.ok(choices[0].label.length >= 4 && choices[1].label.length >= 4, sc.id + "/" + n.id + " 선택지 문구");
      if (last) {
        assert.equal(n.stay, null, sc.id + "/" + n.id + " 마지막 단계 stay");
        assert.ok(C.scenarioIsFinal(sc, n.id));
        assert.equal(C.scenarioTarget(sc, n.id, "stay"), null);
        const end = C.scenarioEnding(sc, n.id, "stay");
        assert.ok(end && end.text.length >= 40, sc.id + "/" + n.id + " end");
      } else {
        assert.ok(C.scenarioNode(sc, n.stay), sc.id + "/" + n.id + " stay 대상");
        assert.equal(C.scenarioTarget(sc, n.id, "stay"), n.stay);
        assert.equal(C.scenarioEnding(sc, n.id, "stay"), null, sc.id + "/" + n.id + " 중간 단계는 stay 종료 없음");
      }{
        const exit = C.scenarioEnding(sc, n.id, "leave");
        assert.ok(exit, sc.id + "/" + n.id + " exit");
        assert.ok(["safe", "caution", "danger"].includes(exit.tone), sc.id + "/" + n.id + " tone");
        assert.equal(exit.stoppedAt, i + 1);
        assert.ok(exit.title.length >= 4 && exit.text.length >= 40 && exit.lesson.length >= 20, sc.id + "/" + n.id + " exit 문장");
        assert.equal(C.scenarioEnding(sc, n.id, "leave").choice, "leave");
      }
    });
  }
});

test("시나리오 엔진: 끝까지 가면 마지막 단계의 end에서 끝나고 신호가 전부 쌓인다", () => {
  for (const sc of scenarios.scenarios) {
    const nodes = C.scenarioNodes(sc);
    const walk = C.scenarioWalk(tacticsByGroup, sc, new Array(nodes.length).fill("stay"));
    assert.equal(walk.path.length, nodes.length, sc.id + " 모든 단계 통과");
    assert.deepEqual(Array.from(walk.path), nodes.map((n) => n.id));
    assert.ok(walk.ending, sc.id + " 종료 없음");
    assert.equal(walk.ending.choice, "stay");
    assert.equal(walk.ending.tone, nodes[nodes.length - 1].end.tone);
    const expected = nodes.reduce((n, x) => n + x.signals.length, 0);
    assert.equal(walk.flags.length, expected, sc.id + " 누적 신호");
    assert.deepEqual(Array.from(walk.flags.map((f) => f.step)), nodes.flatMap((n, i) => n.signals.map(() => i + 1)), sc.id + " 단계 표시");
  }
});

test("시나리오 엔진: 어느 단계에서든 선을 그으면 그 단계에서 멈추고 그때까지의 신호만 남는다", () => {
  for (const sc of scenarios.scenarios) {
    const nodes = C.scenarioNodes(sc);
    for (let stop = 1; stop <= nodes.length; stop++) {
      const keys = new Array(stop - 1).fill("stay").concat(["leave"]);
      const walk = C.scenarioWalk(tacticsByGroup, sc, keys);
      assert.equal(walk.path.length, stop, sc.id + " " + stop + "단계 정지 경로");
      assert.ok(walk.ending, sc.id + " " + stop + "단계 종료");
      assert.equal(walk.ending.choice, "leave");
      assert.equal(walk.ending.stoppedAt, stop);
      assert.equal(walk.ending.title, nodes[stop - 1].exit.title);
      const expected = nodes.slice(0, stop).reduce((n, x) => n + x.signals.length, 0);
      assert.equal(walk.flags.length, expected, sc.id + " " + stop + "단계까지 신호");
      assert.ok(walk.flags[walk.flags.length - 1].step <= stop);
    }
  }
});

test("시나리오 엔진: 첫 단계에서 멈추면 신호는 첫 단계 것만 남는다", () => {
  const sc = C.scenarioById(scenarios, "game");
  const walk = C.scenarioWalk(tacticsByGroup, sc, ["leave"]);
  assert.equal(walk.path.length, 1);
  assert.equal(walk.flags.length, sc.nodes[0].signals.length);
  assert.equal(C.scenarioById(scenarios, "없는-id"), null);
  assert.equal(C.scenarioWalk(tacticsByGroup, sc, []).ending, null);
});

test("시나리오: 경로별 단체 목록이 감별 신호 데이터와 맞는다", () => {
  for (const sc of scenarios.scenarios) {
    if (sc.route === null) {
      assert.equal(C.scenarioRoutesOf(tacticsByGroup, null).length, 0);
      continue;
    }
    const orgsOnRoute = C.scenarioRoutesOf(tacticsByGroup, sc.route).map((g) => g.org);
    assert.ok(orgsOnRoute.includes(sc.org), sc.id + " 경로에 단체 없음");
    for (const ref of C.scenarioSignalRefs(sc)) {
      const sig = signalOf(ref);
      if (sig.kind === "shared") continue;
      assert.ok(sc.groups.includes(sig.org), sc.id + " ← 신호 단체 " + sig.org);
    }
  }
});

test("시나리오: 최종 화면의 톤은 단계가 깊어질수록 무겁고, 첫 단계 출구는 안전하다", () => {
  for (const sc of scenarios.scenarios) {
    assert.equal(sc.nodes[0].exit.tone, "safe", sc.id + " 첫 단계 = safe");
    const walks = allWalks(sc);
    assert.ok(walks.every((w) => w.ending), sc.id + " 모든 경로 종료");
    assert.ok(walks.some((w) => w.ending.tone === "danger" || w.ending.tone === "caution"), sc.id + " 경고 종료");
    assert.equal(sc.nodes[sc.nodes.length - 1].end.tone === "danger" || sc.nodes[sc.nodes.length - 1].end.tone === "caution", true, sc.id + " 마지막 end 톤");
  }
});

/* ---------- SEO 기본기 — canonical·OG·manifest·404 (#20) ---------- */
const INDEX_HTML = await readFile(join(ROOT, "public/index.html"), "utf8");
const NOT_FOUND_HTML = await readFile(join(ROOT, "public/404.html"), "utf8");
const MANIFEST = await read("public/manifest.webmanifest");
const WRANGLER = await readFile(join(ROOT, "wrangler.jsonc"), "utf8");
const SITE = "https://kult.chukycheese.dev/";
const png = async (rel) => {
  const buf = await readFile(join(ROOT, rel));
  assert.equal(buf.subarray(12, 16).toString("latin1"), "IHDR", rel);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
};

test("head: canonical 1개 = og:url = 사이트 루트", () => {
  const canon = [...INDEX_HTML.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
  assert.equal(canon.length, 1);
  assert.equal(canon[0], SITE);
  const ogUrl = INDEX_HTML.match(/<meta property="og:url" content="([^"]+)">/);
  assert.ok(ogUrl);
  assert.equal(ogUrl[1], canon[0]);
});

test("head: robots·og:site_name·og:locale·twitter 명시", () => {
  assert.match(INDEX_HTML, /<meta name="robots" content="index,follow,max-image-preview:large/);
  assert.match(INDEX_HTML, /<meta property="og:site_name" content="kult-archive">/);
  assert.match(INDEX_HTML, /<meta property="og:locale" content="ko_KR">/);
  assert.match(INDEX_HTML, /<meta name="twitter:title" content="[^"]{10,}">/);
  assert.match(INDEX_HTML, /<meta name="twitter:description" content="[^"]{10,}">/);
});

test("head: description 60~80자·식별어 앞배치·고정 수치 없음", () => {
  const desc = INDEX_HTML.match(/<meta name="description" content="([^"]+)">/)[1];
  const len = [...desc].length;
  assert.ok(len >= 60 && len <= 80, `길이 ${len}`);
  assert.ok(desc.startsWith("국내 사이비·이단"), desc.slice(0, 30));
  assert.ok(!/\d+\s*곳/.test(desc), "수록 수는 바뀌므로 설명에 넣지 않는다");
});

test("manifest: 필수 필드·start_url·표시 모드", () => {
  assert.equal(MANIFEST.start_url, "/");
  assert.equal(MANIFEST.scope, "/");
  assert.equal(MANIFEST.display, "standalone");
  assert.equal(MANIFEST.background_color, "#0a0c10");
  assert.equal(MANIFEST.theme_color, "#0a0c10");
  assert.ok(MANIFEST.name.includes("kult-archive"));
  assert.ok(!JSON.stringify(MANIFEST).includes("chukycheese"));
});

test("manifest: 아이콘 파일 실재·선언 크기 일치·512 포함·og.png 미사용", async () => {
  const sizes = [];
  for (const icon of MANIFEST.icons) {
    assert.notEqual(icon.src, "og.png");
    const rel = `public/${icon.src}`;
    const st = await stat(join(ROOT, rel)).catch(() => null);
    assert.ok(st && st.isFile(), rel);
    if (icon.type === "image/svg+xml") {
      assert.equal(icon.sizes, "any");
      continue;
    }
    const [dw, dh] = icon.sizes.split("x").map(Number);
    const info = await png(rel);
    assert.deepEqual([info.w, info.h], [dw, dh], rel);
    sizes.push(info.w);
  }
  for (const s of [180, 192, 512]) assert.ok(sizes.includes(s), String(s));
});

test("404.html: noindex·절대 경로 링크·공용 CSS", () => {
  assert.match(NOT_FOUND_HTML, /<meta name="robots" content="noindex,follow">/);
  const links = [...NOT_FOUND_HTML.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]);
  for (const need of ["/", "/#archive", "/#lineage", "/styles.css"]) assert.ok(links.includes(need), need);
  assert.ok(links.every((h) => h.startsWith("/")));
  assert.ok(NOT_FOUND_HTML.includes("페이지를 찾을 수 없습니다"));
  const UMAMI_TAG = '<script defer src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"></script>';
  assert.ok(NOT_FOUND_HTML.includes(UMAMI_TAG), "404에도 첫 화면과 같은 Umami 스크립트가 있어야 함");
  assert.ok(!/<script/.test(NOT_FOUND_HTML.replace(UMAMI_TAG, "")), "404는 Umami 외 스크립트 없이 그려져야 함");
  assert.match(NOT_FOUND_HTML, /<!-- updated:start -->[^<]+<!-- updated:end -->/, "404 기록 기준일 마커");
  assert.ok(!NOT_FOUND_HTML.includes("외부 스크립트 없음"));
});

test("wrangler: 404-page(하드 404), single-page-application 아님", () => {
  assert.match(WRANGLER, /"not_found_handling"\s*:\s*"404-page"/);
  assert.ok(!WRANGLER.includes("single-page-application"));
  assert.match(WRANGLER, /"directory"\s*:\s*"\.\/public"/);
});

/* ---------- 정적 단체 페이지 — /org/<id>/ (이슈 #19) ---------- */
const BP = await import("../scripts/build-pages.mjs");
const pageData = await BP.loadData();
const pageById = Object.fromEntries(pageData.orgs.map((o) => [o.id, o]));
const pageHtmlOf = (id) => BP.pageHtml(pageById[id], pageData);

test("정적 페이지: 제목·설명이 전체 단체 모두 유일하고 설명은 60~160자", () => {
  const titles = new Set();
  const descs = new Set();
  for (const org of pageData.orgs) {
    const title = BP.titleOf(org);
    const desc = BP.descriptionOf(org);
    assert.equal(title, `${org.short || org.name} — 국내 사이비·이단 계보 아카이브`);
    assert.ok(!titles.has(title), `title 중복 ${org.id}`);
    assert.ok(!descs.has(desc), `description 중복 ${org.id}`);
    titles.add(title);
    descs.add(desc);
    const len = [...desc].length;
    assert.ok(len >= 60 && len <= 160, `${org.id} ${len}자`);
    assert.ok(desc.includes("교단의 신학적 판단이며 법적 유죄 판단이 아니다."), `고지 문장 ${org.id}`);
    assert.ok(desc.startsWith(`${org.short || org.name} — `), `이름 앞배치 ${org.id}`);
  }
});

test("정적 페이지: 머리 — canonical·og:url·og:type·robots·og:image", () => {
  const html = pageHtmlOf("scj");
  assert.match(html, /<link rel="canonical" href="https:\/\/kult\.chukycheese\.dev\/org\/scj\/">/);
  assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1);
  assert.match(html, /<meta property="og:url" content="https:\/\/kult\.chukycheese\.dev\/org\/scj\/">/);
  assert.match(html, /<meta property="og:type" content="article">/);
  assert.match(html, /<meta name="robots" content="index,follow/);
  assert.match(html, /<meta property="og:image" content="https:\/\/kult\.chukycheese\.dev\/og\.png">/);
  assert.match(html, /<html lang="ko">/);
});

test("정적 페이지: 본문에 정의 한 문장·핵심표·판결·출처가 텍스트로 있다", () => {
  const org = pageById.scj;
  const html = pageHtmlOf("scj");
  const first = org.summary.match(/^[^.!?]*[.!?]/)[0].trim();
  assert.ok(html.includes(BP.esc(first)), "요약 첫 문장");
  assert.match(html, /<p class="org-def">/);
  for (const key of ["설립", "창시자", "본부", "흐름", "계통"]) {
    assert.ok(html.includes(`<dt>${key}</dt>`), key);
  }
  for (const c of org.cases) assert.ok(html.includes(BP.esc(c.title)), `사건 ${c.date}`);
  for (const s of org.sources) assert.ok(html.includes(BP.esc(s.title)), `출처 ${s.outlet}`);
  assert.ok(html.includes(BP.esc(org.name)), "정식명 h1");
  assert.ok(html.includes("기록 기준일"));
});

test("정적 페이지: Umami 허용 외 스크립트 0 · 외부 리소스 0 · 내부 링크는 절대 경로", () => {
  const UMAMI_SCRIPT = 'src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"';
  for (const org of pageData.orgs) {
    const html = pageHtmlOf(org.id);
    // Remove JSON-LD scripts and Umami script, then check no other scripts remain
    const noLd = html
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
      .replace(new RegExp(`<script defer ${UMAMI_SCRIPT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}><\\/script>`, "i"), "");
    assert.ok(!/<script/i.test(noLd), `script ${org.id}`);
    const refs = [...html.matchAll(/<(?:link|img)[^>]+(?:href|src)="([^"]+)"/g)]
      .filter((m) => !/rel="canonical"/.test(m[0]))
      .filter((m) => !UMAMI_SCRIPT.includes(m[1])).map((m) => m[1]);
    assert.ok(refs.every((u) => u.startsWith("/")), `외부 리소스 ${org.id}: ${refs.join(",")}`);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(hrefs.every((h) => /^(https?:|\/|#|mailto:)/.test(h)), `상대 경로 ${org.id}`);
    assert.ok(hrefs.includes("/") && hrefs.includes("/#archive"), `홈 링크 ${org.id}`);
  }
});

test("정적 페이지: 같은 흐름 단체로 가는 내부 링크가 있다", () => {
  for (const org of pageData.orgs) {
    const peers = pageData.orgs.filter((o) => o.stream === org.stream && o.id !== org.id);
    if (!peers.length) continue;
    const html = pageHtmlOf(org.id);
    const links = [...html.matchAll(/href="\/org\/([a-z0-9-]+)\//g)].map((m) => m[1]);
    const shared = links.filter((id) => peers.some((p) => p.id === id));
    assert.ok(shared.length > 0, `같은 흐름 링크 ${org.id}`);
    assert.ok(!links.includes(org.id), `자기 링크 ${org.id}`);
  }
});

test("정적 페이지: 디스크 파일이 생성기 출력과 같다 (npm run build 동기)", async () => {
  const diffs = [];
  for (const org of pageData.orgs) {
    const disk = await readFile(join(ROOT, "public/org", org.id, "index.html"), "utf8").catch(() => null);
    if (disk !== pageHtmlOf(org.id)) diffs.push(org.id);
  }
  assert.deepEqual(diffs, [], `데이터와 페이지가 어긋남 — npm run build: ${diffs.join(", ")}`);
});

test("정적 페이지: public/org 디렉터리 = 데이터 단체 (얇은 페이지 0)", async () => {
  const { readdir } = await import("node:fs/promises");
  const entries = await readdir(join(ROOT, "public/org"), { withFileTypes: true });
  const dirs = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  assert.deepEqual(dirs, pageData.orgs.map((o) => o.id).sort());
  assert.ok(entries.every((e) => e.isDirectory()));
});

test("sitemap.xml: 홈 + 단체 전체, lastmod는 데이터 기준일 — 디스크와 일치", async () => {
  const xml = BP.sitemapXml(pageData);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, pageData.orgs.length + 1);
  assert.equal(locs[0], "https://kult.chukycheese.dev/");
  assert.ok(locs.includes("https://kult.chukycheese.dev/org/maum/"));
  assert.ok(!locs.some((u) => u.includes("#")), "해시 뷰는 넣지 않는다");
  const lastmods = new Set([...xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]));
  assert.deepEqual([...lastmods], [pageData.updated]);
  assert.equal(await readFile(join(ROOT, "public/sitemap.xml"), "utf8"), xml);
});

test("index.html: org-index 블록이 데이터와 같고 디스크와 동기", async () => {
  const block = BP.indexBlock(pageData);
  const ids = [...block.matchAll(/href="\/org\/([a-z0-9-]+)\//g)].map((m) => m[1]);
  assert.equal(ids.length, pageData.orgs.length);
  assert.equal(new Set(ids).size, pageData.orgs.length);
  assert.deepEqual(ids.slice().sort(), pageData.orgs.map((o) => o.id).sort());
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  assert.ok(html.includes(block), "index.html의 목록 블록이 생성기 출력과 다름 — npm run build");
  assert.equal((html.match(/<!-- org-index:start -->/g) || []).length, 1);
});

test("모바일 간소화: 전체 목록·표식 도식은 기본 접힌 details, 카드 더 보기 버튼이 있다", async () => {
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  const orgIndex = html.slice(html.indexOf("<!-- org-index:start -->"), html.indexOf("<!-- org-index:end -->"));
  assert.match(orgIndex, /<details class="org-index-details">/, "단체 전체 목록은 details로 감싼다");
  assert.ok(!/<details[^>]*\bopen\b/.test(orgIndex), "전체 목록 details는 기본 closed");
  assert.match(html, /<details class="symbol-section symbol-details" id="symbol-section">/, "표식 도식은 details로 감싼다");
  assert.ok(!/<details[^>]*id="symbol-section"[^>]*\bopen\b/.test(html), "표식 도식 details는 기본 closed");
  assert.match(html, /id="org-more"/, "카드 더 보기 버튼");
  const app = await readFile(join(ROOT, "public/app.js"), "utf8");
  assert.match(app, /ARCHIVE_PAGE_SIZE = 12/, "기본 카드 12개");
});

test("index.html: count 마커가 데이터가 센 값과 같고 디스크와 동기", async () => {
  const values = BP.countValues(pageData);
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  const hits = [...html.matchAll(BP.COUNT_RE)].map((m) => ({ key: m[1], value: m[2] }));
  assert.equal(hits.length > 0, true, "count 마커가 없다");
  for (const key of BP.REQUIRED_COUNT_KEYS) {
    assert.ok(hits.some((h) => h.key === key), `count 마커 누락: ${key}`);
  }
  for (const h of hits) {
    assert.ok(h.key in values, `모르는 count 키: ${h.key}`);
    assert.equal(h.value, values[h.key], `${h.key} 마커가 데이터와 다름 — npm run build`);
  }
  const rebuilt = BP.withCounts(html, values);
  assert.equal(rebuilt.html, html, "count 마커가 디스크와 다름 — npm run build");
  assert.equal(values.orgs, String(pageData.orgs.length), "단체 수는 orgs.json 길이");
});

test("count 마커: 값이 바뀌면 따라가고, 모르는 키는 build가 거절한다", () => {
  const values = BP.countValues(pageData);
  const tpl = "<b id=\"archive-sub\">단체 <!--count:orgs-->999<!--/count:orgs--></b>";
  assert.equal(BP.withCounts(tpl, values).html, `<b id="archive-sub">단체 <!--count:orgs-->${pageData.orgs.length}<!--/count:orgs--></b>`);
  const unknown = BP.withCounts("<!--count:nope-->1<!--/count:nope-->", values);
  assert.deepEqual(unknown.unknown, ["nope"], "모르는 키는 알려 준다 — build가 실패");
});

test("카드: app.js cardHtml이 /org/<id>/ 앵커를 만들고 role=button을 쓰지 않는다", async () => {
  const app = await readFile(join(ROOT, "public/app.js"), "utf8");
  assert.match(app, /class="card" href="\/org\/' \+ esc\(item\.id\) \+ '\/"/);
  assert.ok(!/role="button" data-org=/.test(app));
  assert.ok(app.includes("e.metaKey || e.ctrlKey"), "수정키 클릭은 링크 이동을 막지 않는다");
});

test("noscript: 스크립트 없이도 전체 단체 페이지로 가는 링크가 있고 디스크와 동기", async () => {
  const block = BP.noscriptBlock(pageData);
  const ids = [...block.matchAll(/href="\/org\/([a-z0-9-]+)\//g)].map((m) => m[1]);
  assert.equal(ids.length, pageData.orgs.length);
  assert.deepEqual(ids, pageData.orgs.map((o) => o.id));
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  assert.ok(html.includes(block), "noscript 목록이 생성기 출력과 다름 — npm run build");
  assert.match(html, /<noscript><div class="noscript">/);
});

/* ---------- 구조화 데이터 — JSON-LD (이슈 #21) ---------- */
const JL = await import("../scripts/build-jsonld.mjs");
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map((m) => JSON.parse(m[1]));
const ldOfOrg = (id) => ldOf(pageHtmlOf(id));
const ldNode = (nodes, type) => nodes.find((n) => n["@type"] === type);

test("JSON-LD 상수: build-pages와 같은 사이트·고지 문장", () => {
  assert.equal(JL.SITE, BP.SITE);
  assert.equal(JL.DISCLAIMER, "교단의 신학적 판단이며 법적 유죄 판단이 아니다.");
  assert.equal(JL.DISCLAIMER, BP.DISCLAIMER_SENTENCE);
});

test("foundingDateOf: 선두 4자리 연도만 · YYYY. M. D.는 ISO · 불명은 null", () => {
  const cases = [
    ["1984. 3. 14", "1984-03-14"],
    ["1969. 11. 30. 서울 영등포 신길동 (성락교회) · 1978 베뢰아아카데미", "1969-11-30"],
    ["1964. 4. (부산)", "1964"],
    ["1980년대 후반", "1980"],
    ["2014년 무렵", "2014"],
    ["1962 대구 → 1981. 11. 기독교복음침례회", "1962"],
    ["1970년대 초 (대전 대사동)", "1970"],
    ["19세기 미국 (찰스 테이즈 러셀)", null],
    ["", null],
    [undefined, null],
  ];
  for (const [founded, want] of cases) {
    assert.equal(JL.foundingDateOf({ founded }), want, String(founded));
  }
  /* 데이터 전체 — 값이 있으면 선두 연도로 시작하는 ISO, 없으면 필드를 넣지 않는다 */
  const withDate = pageData.orgs.filter((o) => JL.foundingDateOf(o));
  assert.equal(withDate.length, 39);
  assert.equal(JL.foundingDateOf(pageById.ansany), null);
  assert.equal(JL.foundingDateOf(pageById.intercop), null);
  assert.equal(JL.foundingDateOf(pageById.jw), null);
  for (const org of withDate) {
    const value = JL.foundingDateOf(org);
    assert.match(value, /^\d{4}(-\d{2}-\d{2})?$/, `${org.id} ${value}`);
    assert.ok(value.startsWith(org.founded.trim().slice(0, 4)), `${org.id} 선두 연도`);
  }
});

test("Organization.description: 무엇인가 한 문장 + 고지 — 사건·판결 서술은 넣지 않는다", () => {
  const CASE = /(판결|기소|구속|유죄|무죄|사건|소송|폭행|감금|수사|재판|피소|고소|처벌|징역|벌금|배상|영장|압수수색)/;
  for (const org of pageData.orgs) {
    const streamName = pageData.streams.find((s) => s.id === org.stream)?.name || org.stream;
    const desc = JL.organizationDescriptionOf(org, streamName);
    assert.ok(desc.endsWith(JL.DISCLAIMER), `고지 ${org.id}`);
    const core = desc.replace(` ${JL.DISCLAIMER}`, "").trim();
    assert.ok(core.length >= 10, `한 문장 ${org.id}`);
    assert.ok(!CASE.test(core), `사건 어휘 ${org.id}: ${core}`);
  }
  /* 은혜로교회 — 요약 첫 문장이 사건 서술이라 중립 문장으로 대체한다 */
  const grace = JL.organizationDescriptionOf(pageById.grace, "1980년대 이후 신흥");
  assert.ok(grace.startsWith("은혜로교회 — 1980년대 이후 신흥 계보의 단체."), grace);
  assert.ok(!grace.includes("폭행") && !grace.includes("감금"), grace);
  /* 신천지 — 첫 문장 그대로 */
  assert.ok(JL.organizationDescriptionOf(pageById.scj, "전도관·장막성전 계열").startsWith("이만희를 요한계시록의"));
});

test("sameAs: 표식 자료의 공식·참조 URL 전체 단체", () => {
  assert.equal(pageData.symbols.length, pageData.orgs.length);
  for (const org of pageData.orgs) {
    const sameAs = JL.sameAsOf(org, pageData.symbols);
    assert.equal(sameAs.length, 1, org.id);
    assert.match(sameAs[0], /^https?:\/\/[^\s]+$/, org.id);
    const official = pageData.symbols.find((s) => s.orgId === org.id)?.official?.url;
    assert.equal(sameAs[0], official, org.id);
  }
  /* front-groups의 official은 쓰지 않는다 — 다른 대상(기관)이다 */
  const frontOfficial = new Set(pageData.fronts.map((f) => f.official).filter(Boolean));
  for (const org of pageData.orgs) {
    for (const url of JL.sameAsOf(org, pageData.symbols)) {
      assert.ok(!frontOfficial.has(url) || pageData.symbols.some((s) => s.official?.url === url), url);
    }
  }
});

test("단체 페이지 JSON-LD: Organization·WebPage·BreadcrumbList·FAQPage 4블록이 데이터와 같다", () => {
  for (const org of pageData.orgs) {
    const nodes = ldOfOrg(org.id);
    assert.equal(nodes.length, 4, org.id);
    assert.deepEqual(nodes.map((n) => n["@type"]), ["Organization", "WebPage", "BreadcrumbList", "FAQPage"], org.id);
    for (const n of nodes) {
      assert.equal(n["@context"], "https://schema.org", org.id);
    }
    const url = `https://kult.chukycheese.dev/org/${org.id}/`;
    const o = ldNode(nodes, "Organization");
    const page = ldNode(nodes, "WebPage");
    const crumb = ldNode(nodes, "BreadcrumbList");

    assert.equal(o["@id"], `${url}#organization`);
    assert.equal(o.name, org.name);
    assert.equal(o.url, url);
    assert.deepEqual(o.alternateName || [], org.aliases || []);
    assert.equal(o.foundingDate, JL.foundingDateOf(org) || undefined);
    assert.equal(o.address["@type"], "PostalAddress");
    assert.equal(o.address.addressLocality, org.hq);
    assert.deepEqual(o.sameAs, JL.sameAsOf(org, pageData.symbols));

    assert.equal(page["@id"], `${url}#webpage`);
    assert.equal(page.url, url);
    assert.equal(page.name, BP.titleOf(org));
    assert.equal(page.description, BP.descriptionOf(org));
    assert.equal(page.inLanguage, "ko");
    assert.equal(page.dateModified, pageData.updated);
    assert.deepEqual(page.isPartOf, { "@id": "https://kult.chukycheese.dev/#website" });
    assert.deepEqual(page.mainEntity, { "@id": `${url}#organization` });
    assert.deepEqual(page.citation, [...new Set(org.sources.map((s) => s.url))]);

    assert.equal(crumb["@id"], `${url}#breadcrumb`);
    assert.deepEqual(crumb.itemListElement.map((i) => [i.position, i.item]), [
      [1, "https://kult.chukycheese.dev/"],
      [2, "https://kult.chukycheese.dev/#archive"],
      [3, url],
    ]);
    assert.equal(crumb.itemListElement[2].name, org.short || org.name);
  }
});

test("단체 페이지 JSON-LD: 금지 타입·실행 스크립트(Umami 제외)·SearchAction 0 (FAQPage는 허용)", () => {
  const UMAMI_SCRIPT = 'src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"';
  for (const org of pageData.orgs) {
    const html = pageHtmlOf(org.id);
    for (const banned of ["LocalBusiness", "NewsArticle", "HowTo"]) {
      assert.ok(!html.includes(`"@type": "${banned}"`), `${org.id} ${banned}`);
    }
    assert.ok(!html.includes('"@type": "Article"'), `${org.id} Article`);
    assert.ok(!/potentialAction|SearchAction/.test(html), `${org.id} SearchAction`);
    const rest = html
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
      .replace(new RegExp(`<script defer ${UMAMI_SCRIPT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}><\\/script>`, "i"), "");
    assert.ok(!/<script/i.test(rest), `${org.id} 실행 스크립트`);
    const scripts = (html.match(/<script/g) || []).length;
    assert.equal(scripts, 5, `${org.id} script 태그 ${scripts} (4 JSON-LD + Umami)`);
  }
  /* FAQPage는 단체 페이지만 — 첫 화면 스키마에는 없다 */
  assert.ok(!JL.siteJsonLd(pageData).some((n) => n["@type"] === "FAQPage"), "첫 화면 FAQPage 없음");
});

test("첫 화면 JSON-LD: Organization(발행자)·WebSite·ItemList 전체·Dataset 3종", () => {
  const nodes = JL.siteJsonLd(pageData);
  assert.deepEqual(nodes.map((n) => n["@type"]), ["Organization", "WebSite", "ItemList", "Dataset"]);
  for (const n of nodes) assert.equal(n["@context"], "https://schema.org");

  const site = nodes[1];
  assert.equal(site.name, "kult-archive");
  assert.equal(site.url, "https://kult.chukycheese.dev/");
  assert.equal(site.inLanguage, "ko");
  assert.equal(site.description, JL.siteDescriptionOf(pageData.orgs.length));
  assert.deepEqual(site.publisher, { "@id": "https://kult.chukycheese.dev/#publisher" });

  const list = nodes[2];
  assert.equal(list.numberOfItems, pageData.orgs.length);
  assert.equal(list.itemListElement.length, pageData.orgs.length);
  assert.deepEqual(list.itemListElement.map((i) => i.url).sort(),
    pageData.orgs.map((o) => `https://kult.chukycheese.dev/org/${o.id}/`).sort());
  assert.ok(list.itemListElement.every((i, k) => i.position === k + 1 && i.name));

  const ds = nodes[3];
  assert.equal(ds.license, "https://creativecommons.org/licenses/by/4.0/");
  assert.equal(ds.spatialCoverage, "대한민국");
  assert.equal(ds.dateModified, pageData.updated);
  assert.equal(ds.distribution.length, 3);
  for (const f of ["locations.geojson", "locations.csv", "orgs.json"]) {
    const d = ds.distribution.find((x) => x.name === f);
    assert.ok(d, f);
    assert.equal(d.contentUrl, `https://kult.chukycheese.dev/data/${f}`);
    assert.ok(d.encodingFormat, f);
  }
});

test("첫 화면 JSON-LD: WebSite.description = meta description, 블록이 디스크와 동기", async () => {
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  const meta = (html.match(/<meta name="description" content="([^"]+)">/) || [])[1];
  assert.equal(JL.websiteNode(pageData).description, meta);
  const block = JL.siteJsonLdHtml(pageData);
  assert.ok(html.includes(block), "index.html의 JSON-LD 블록이 생성기 출력과 다름 — npm run build");
  const start = html.indexOf("<!-- jsonld:start -->");
  assert.equal(html.indexOf("<!-- jsonld:start -->", start + 1), -1, "마커 중복");
  assert.ok(html.indexOf("<!-- jsonld:end -->") > start);
  assert.equal(ldOf(html).length, 4);
});

test("JSON-LD: script 안의 < 이스케이프 — 태그가 일찍 닫히지 않는다", () => {
  const tag = JL.scriptTag({ "@type": "Thing", note: "</script><b>x</b>" });
  assert.ok(!tag.slice(0, tag.lastIndexOf("</script>")).includes("</script>"));
  assert.ok(tag.includes("\\u003c"));
  assert.equal(JSON.parse(tag.replace(/^<script[^>]*>\n/, "").replace(/\n<\/script>$/, "")).note, "</script><b>x</b>");
});

/* ---------- AEO — llms.txt · AI 크롤러 · 정의·4문항 (이슈 #22) ---------- */

test("llms.txt: 첫 줄 # kult-archive · 절 3개 · 데이터 링크 6개 이상 실재", async () => {
  const txt = BP.llmsTxt(pageData);
  assert.equal(txt.split("\n")[0], "# kult-archive");
  for (const h of ["## 무엇이 있나", "## 데이터", "## 읽을 때"]) assert.ok(txt.includes(h), h);
  assert.ok(txt.includes(BP.LLMS_READ_NOTE), "읽을 때 고지 문구");
  const links = [...txt.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
  const dataLinks = links.filter((u) => u.startsWith(`${BP.SITE}/data/`));
  assert.ok(dataLinks.length >= 6, `data 링크 ${dataLinks.length}개`);
  const want = ["orgs.json", "front-groups.json", "tactics-by-group.json", "symbols.json", "locations.geojson", "rulings.json"];
  for (const f of want) assert.ok(dataLinks.some((u) => u.endsWith(`/data/${f}`)), f);
  for (const u of dataLinks) {
    const st = await stat(join(ROOT, "public", u.slice(BP.SITE.length + 1))).catch(() => null);
    assert.ok(st?.isFile(), `없는 파일 ${u}`);
  }
  assert.ok(links.every((u) => u.startsWith(`${BP.SITE}/`)), "절대 URL 아님");
});

test("llms.txt: 수치가 데이터와 같고 디스크 파일과 동기", async () => {
  const s = BP.llmsStats(pageData);
  const txt = BP.llmsTxt(pageData);
  for (const n of [s.orgs, s.nodes, s.fronts, s.places, s.signals, s.denom, s.cases, s.sources]) {
    assert.ok(txt.includes(String(n)), `${n} 누락`);
  }
  assert.ok(txt.includes(`기록 기준일 ${pageData.updated}`), "기준일");
  const disk = await readFile(join(ROOT, "public/llms.txt"), "utf8");
  assert.equal(disk, txt, "public/llms.txt 가 생성기 출력과 다름 — npm run build");
});

test("robots.txt: AI 크롤러 4종 명시 허용 + 이유 주석 + sitemap", async () => {
  const txt = await readFile(join(ROOT, "public/robots.txt"), "utf8");
  const lines = txt.split("\n").map((l) => l.trim());
  for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
    const i = lines.indexOf(`User-agent: ${bot}`);
    assert.ok(i !== -1, bot);
    const next = lines.slice(i + 1).find((l) => l && !l.startsWith("#"));
    assert.equal(next, "Allow: /", bot);
  }
  assert.match(txt, /# AI 크롤러 허용/);
  assert.ok(txt.includes(`Sitemap: ${BP.SITE}/sitemap.xml`));
  assert.ok(!lines.some((l) => !l.startsWith("#") && /^Disallow:\s*\/\s*$/.test(l)), "차단 아님");
});

test("단체 페이지: 상단 정의 1문장 + 고지 1문장이 데이터 그대로", () => {
  for (const org of pageData.orgs) {
    const html = BP.pageHtml(org, pageData);
    const body = html.slice(html.indexOf("</head>"));
    const lead = body.slice(body.indexOf("<h1>"), body.indexOf('<dl class="org-facts">'));
    assert.equal(lead.split(BP.esc(BP.definitionOf(org))).length - 1, 1, `정의 ${org.id}`);
    if (org.defNote === false) {
      assert.equal(lead.split(BP.esc(BP.DISCLAIMER_SENTENCE)).length - 1, 0, `고지 없음 ${org.id}`);
      assert.ok(!lead.includes('class="org-def-note"'), `고지 요소 없음 ${org.id}`);
    } else {
      assert.equal(lead.split(BP.esc(BP.DISCLAIMER_SENTENCE)).length - 1, 1, `고지 ${org.id}`);
      assert.match(lead, /<p class="org-def">[\s\S]*<\/p>\n<p class="org-def-note">교단의 신학적 판단이며 법적 유죄 판단이 아니다\.<\/p>/);
    }
  }
});

test("단체 페이지: 4문항 — 무엇인가·언제·기록·구별, 답은 데이터에서만", () => {
  for (const org of pageData.orgs) {
    const items = BP.qaItems(org, pageData);
    assert.deepEqual(items.map((i) => i.q), ["무엇인가", "언제 시작됐나", "어떤 공적 기록이 있나", "어떻게 구별하나"], org.id);
    assert.ok(items.every((i) => i.a.trim().length > 0), `빈 답 ${org.id}`);
    assert.equal(items[0].a, BP.restSentences(org.summary), `무엇인가 ${org.id}`);
    assert.equal(items[1].a, String(org.founded || "").trim() || "설립 연도는 확인되지 않았습니다.", `언제 ${org.id}`);
  }
  assert.equal(BP.qaItems(pageById.intercop, pageData)[1].a, "설립 연도는 확인되지 않았습니다.");
  assert.equal(C.courtState(byId.ansany).label, "확정 1 · 재판 중 1");
  assert.ok(BP.recordAnswer(byId.ansany).includes("형사 사건·수사 3건(1심 1 · 확정 1 · 재판 중 1)"), BP.recordAnswer(byId.ansany));
  const scj = BP.qaItems(pageById.scj, pageData);
  assert.ok(scj[2].a.includes("교단 결의 5건") && scj[2].a.includes("형사 사건·수사 8건"), scj[2].a);
  assert.ok(scj[3].a.includes("성경공부"), scj[3].a);
});

test("단체 페이지: 4문항은 스키마가 아니고, 질문형 FAQ만 FAQPage로 실린다", async () => {
  const html = BP.pageHtml(pageById.scj, pageData);
  const nodes = ldOf(html);
  const faq = nodes.find((n) => n["@type"] === "FAQPage");
  assert.ok(faq, "FAQPage 없음");
  const faqQs = faq.mainEntity.map((e) => e.name);
  for (const qaQ of ["무엇인가", "언제 시작됐나", "어떤 공적 기록이 있나", "어떻게 구별하나"]) {
    assert.ok(!faqQs.includes(qaQ), `4문항 '${qaQ}'이 FAQPage에 섞임`);
  }
  const disk = await readFile(join(ROOT, "public/org/scj/index.html"), "utf8");
  assert.ok(disk.includes('class="org-section org-qa"'), "디스크에 질문과 답 블록 없음 — npm run build");
  assert.ok(disk.includes('class="org-section org-faq"'), "디스크에 FAQ 블록 없음 — npm run build");
});

/* ---------- 질문형 FAQ (CKCZ-145) ---------- */
test("FAQ: 단체 전부 문항 3개 — 데이터만으로 답하고 화면·스키마가 일치한다", () => {
  for (const org of pageData.orgs) {
    const items = JL.faqItemsOf(org, pageData);
    assert.equal(items.length, 3, org.id);
    assert.ok(items.every((i) => i.q.trim() && i.a.trim().length >= 20), `${org.id} 빈 문항·답변`);
    const html = pageHtmlOf(org.id);
    const faq = ldOfOrg(org.id).find((n) => n["@type"] === "FAQPage");
    assert.deepEqual(faq.mainEntity.map((e) => [e.name, e.acceptedAnswer.text]),
      items.map((i) => [i.q, i.a]), `${org.id} JSON-LD ≠ faqItemsOf`);
    for (const { q, a } of items) {
      assert.ok(html.includes(BP.esc(q)), `${org.id} 화면에 질문 없음: ${q}`);
      assert.ok(html.includes(BP.esc(a)), `${org.id} 화면에 답변 없음`);
    }
    /* 답변은 데이터 밖 주장을 만들지 않는다 — 핵심 조각이 데이터에 그대로 있어야 한다 */
    assert.ok(items[1].a.includes(org.doctrine[0]) || items[1].a.includes(BP.firstSentence(org.summary)), `${org.id} 근거 답변 ≠ 데이터`);
  }
});

test("FAQ: 이단 결의 질문은 수위를 사실대로 답한다 (낙인 문장 금지)", () => {
  const scj = JL.faqItemsOf(pageById.scj, pageData);
  assert.match(scj[0].q, /이단으로 결의된 기록이 있나요/);
  assert.ok(scj[0].a.includes("이단 결의 기록이 있습니다") && scj[0].a.includes("예장합동"), scj[0].a);
  assert.ok(scj[0].a.includes("교단의 신학적 판단이며 법적 유죄 판단이 아니다"), scj[0].a);
  const sj = JL.faqItemsOf(pageById.sarangjeil, pageData);
  assert.ok(sj[0].a.includes("이단으로 결의된 기록은 없습니다") && sj[0].a.includes("이단성"), sj[0].a);
  const naju = JL.faqItemsOf(pageById.naju, pageData);
  assert.ok(naju[0].q.includes("천주교 교령") && naju[0].a.includes("광주대교구"), naju[0].a);
  assert.ok(!naju[0].q.includes("이단으로 결의"), naju[0].q);
});

test("FAQ: 비기독교 단체에는 이단 질문을 만들지 않고 결의 없음을 답한다", () => {
  for (const org of pageData.orgs.filter((o) => o.tradition === "비기독교")) {
    const items = JL.faqItemsOf(org, pageData);
    assert.ok(!items[0].q.includes("이단으로 결의된"), `${org.id} ${items[0].q}`);
    assert.ok(items[0].a.includes("비기독교 신흥종교"), `${org.id} ${items[0].a}`);
    assert.ok(items[0].a.includes("'이단' 표기는 쓰지 않습니다") || items[0].a.includes("'이단' 표기를 쓰지 않습니다"), `${org.id} ${items[0].a}`);
  }
  const tenrikyo = JL.faqItemsOf(pageById.tenrikyo, pageData);
  assert.ok(tenrikyo[2].a.includes("형사 사건·수사 기록이 없습니다"), tenrikyo[2].a);
});

test("FAQ 문구: 내부 데이터 언어·등급 메타 문장이 질문·답변에 없다", () => {
  const banned = ["데이터에 있고", "데이터에 적힌", "데이터에 있습니다", "본문 기록 요약",
    "본문에 이미 실린", "본문 표에서 구분했습니다", "근거 등급은"];
  for (const org of pageData.orgs) {
    const items = JL.faqItemsOf(org, pageData);
    const sect = BP.faqSection(org, pageData);
    for (const it of items) {
      for (const b of banned) {
        assert.ok(!it.q.includes(b) && !it.a.includes(b), `${org.id} 금지 표현 '${b}': ${it.a}`);
      }
    }
    for (const b of banned) assert.ok(!sect.includes(b), `${org.id} FAQ 블록 금지 표현 '${b}'`);
    /* 유리 문항 답변은 공적 출처 문장으로 한 번만 닫는다 */
    assert.equal(items[1].a.split("공적 출처").length - 1, 1, `${org.id} 출처 문장 횟수`);
  }
});

test("FAQ: llms.txt에 FAQ 절과 문항 수가 실리고 디스크와 동기다", async () => {
  const txt = BP.llmsTxt(pageData);
  assert.ok(txt.includes("## FAQ"), "FAQ 절 없음");
  const s = BP.llmsStats(pageData);
  assert.equal(s.faqOrgs, pageData.orgs.length);
  assert.equal(s.faqQuestions, pageData.orgs.length * 3);
  assert.ok(txt.includes(`질문형 FAQ — 단체 ${s.faqOrgs}곳 · ${s.faqQuestions}문항`), "llms FAQ 수치");
  const disk = await readFile(join(ROOT, "public/llms.txt"), "utf8");
  assert.equal(disk, txt, "llms.txt 디스크 동기 — npm run build");
});

test("첫 화면: 기록 기준일 두 곳이 데이터 updated로 치환된다", async () => {
  const label = BP.updatedLabel(pageData.updated);
  const html = await readFile(join(ROOT, "public/index.html"), "utf8");
  const marker = `<!-- updated:start -->${label}<!-- updated:end -->`;
  assert.equal(html.split(marker).length - 1, 2, "머리·푸터 두 곳");
  assert.ok(!html.includes("<!-- updated:start --><!-- updated:end -->"), "빈 마커");
  assert.equal(BP.withUpdated("<a><!-- updated:start -->x<!-- updated:end --></a>", label).html,
    `<a><!-- updated:start -->${label}<!-- updated:end --></a>`);
  assert.throws(() => BP.withUpdated("<!-- updated:start -->x", label));
});

/* ---------- 최근 동향 타임라인 ---------- */
const timeline = await read("public/data/timeline.json");

test("타임라인: 날짜 내림차순 — 같은 날은 제목 가나다순", () => {
  const rows = [
    { date: "2026-09-16", title: "나" },
    { date: "2026-11-24", title: "가" },
    { date: "2026-09-16", title: "가" }
  ];
  const out = C.timelineSort(rows);
  assert.deepEqual(out.map((r) => r.date + " " + r.title), ["2026-11-24 가", "2026-09-16 가", "2026-09-16 나"]);
  assert.deepEqual(rows.map((r) => r.date), ["2026-09-16", "2026-11-24", "2026-09-16"], "원본은 그대로");
});

test("타임라인: 구분 필터와 구분별 건수 — 'all'은 전체", () => {
  const items = [
    { date: "2026-01-02", kind: "court", title: "a" },
    { date: "2026-03-02", kind: "denom", title: "b" },
    { date: "2026-02-02", kind: "court", title: "c" }
  ];
  assert.equal(C.timelineFilter(items, "all").length, 3);
  assert.deepEqual(C.timelineFilter(items, "court").map((i) => i.title), ["c", "a"]);
  assert.deepEqual(C.timelineFilter(items, "denom").map((i) => i.title), ["b"]);
  assert.deepEqual({ ...C.timelineCounts(items) }, { all: 3, court: 2, denom: 1 });
  assert.deepEqual({ ...C.timelineCounts([]) }, { all: 0 });
});

test("타임라인 데이터: 구분·단체·출처가 실재하고 정렬이 유지된다", () => {
  const kindIds = new Set(timeline.kinds.map((k) => k.id));
  assert.ok(timeline.items.length >= 20, "항목 20건 이상");
  const dates = C.timelineSort(timeline.items).map((it) => it.date);
  assert.deepEqual(timeline.items.map((it) => it.date).slice().sort().reverse(), dates, "데이터 자체가 날짜 내림차순");
  for (const it of timeline.items) {
    assert.ok(kindIds.has(it.kind), `구분 ${it.kind}`);
    assert.ok(it.orgs.every((id) => byId[id]), `단체 ${it.orgs.join(",")}`);
    assert.ok(it.sources.length >= 1, `출처 ${it.title}`);
    assert.ok(it.sources.every((s) => /^https?:\/\//.test(s.url)), `출처 URL ${it.title}`);
  }
  const kinds = C.timelineCounts(timeline.items);
  for (const k of kindIds) assert.ok(kinds[k] >= 1, `구분 ${k} 항목 없음`);
});

test("타임라인 데이터: 미확정 항목은 '재판 중'·'수사 중' 표기를 유지한다", () => {
  const open = timeline.items.filter((it) => it.status.tone === "pending");
  assert.ok(open.length >= 10, String(open.length));
  assert.ok(open.every((it) => ["재판 중", "수사 중", "1심", "항소심"].includes(it.status.label)), "미확정 표기");
  const finals = timeline.items.filter((it) => it.status.tone === "final");
  assert.ok(finals.every((it) => it.kind === "court"), "확정 표기는 법원 판결에만");
  assert.ok(timeline.items.filter((it) => it.kind === "denom").every((it) => it.status.tone !== "final"), "교단 결의는 확정 아님");
});

test("타임라인: 결의 항목은 rulings.denomRulings와 회기·날짜가 같다", () => {
  const denom = timeline.items.filter((it) => it.kind === "denom");
  assert.equal(denom.length, new Set(denom.map((it) => it.denom.body + it.denom.session)).size, "교단·회기 중복 없음");
  for (const it of denom) {
    const hit = rulings.denomRulings.items.some((r) => r.body === it.denom.body && r.session === it.denom.session && r.date === it.date);
    assert.ok(hit, `${it.denom.body} 제${it.denom.session}회 ${it.date}`);
  }
});

/* ---------- 부록 기관의 포교·접근 수법 ---------- */
test("부록 수법: 기관 41곳 전부에 접근 창구·수법 설명·근거 등급이 있다", () => {
  const cov = C.frontTacticsCoverage(fronts);
  assert.equal(cov.total, fronts.groups.length);
  assert.equal(cov.covered, cov.total, "수법이 없는 기관 " + (cov.total - cov.covered));
  assert.equal(cov.channelsUsed, fronts.tacticsMeta.channels.length);
  for (const g of fronts.groups) {
    assert.ok(Array.isArray(g.tactics.channels) && g.tactics.channels.length, `${g.id} 창구 없음`);
    assert.ok(Array.isArray(g.tactics.routes), `${g.id} 경로 목록`);
    assert.ok(g.tactics.intro.length >= 40, `${g.id} 설명 ${g.tactics.intro.length}자`);
    assert.ok(["A", "B", "C", "D"].includes(g.tactics.evidence), `${g.id} 근거 등급`);
    assert.ok(!/https?:\/\//.test(g.tactics.intro), `${g.id} 본문에 직접 URL`);
  }
});

test("부록 수법: 창구 id는 정의된 8종 안에 있고 모두 쓰인다", () => {
  const ids = fronts.tacticsMeta.channels.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "창구 id 중복");
  const used = new Set();
  for (const g of fronts.groups) for (const c of g.tactics.channels) used.add(c);
  assert.equal(used.size, ids.length, "미사용 창구 " + ids.filter((i) => !used.has(i)).join(","));
  for (const id of used) assert.ok(ids.includes(id), id);
});

test("부록 수법: 경로 참조는 tactics.json 경로만 쓴다", () => {
  const routeIds = new Set(tactics.routes.map((r) => r.id));
  for (const g of fronts.groups) {
    for (const r of g.tactics.routes) assert.ok(routeIds.has(r), `${g.id}:${r}`);
  }
});

test("부록 수법: 창구별 집계는 실제 기관 수와 같고 예시는 그 창구 기관이다", () => {
  const summary = C.frontChannelSummary(fronts, 2);
  assert.equal(summary.length, fronts.tacticsMeta.channels.length);
  const total = summary.reduce((n, c) => n + c.count, 0);
  const manual = fronts.groups.reduce((n, g) => n + g.tactics.channels.length, 0);
  assert.equal(total, manual);
  for (const c of summary) {
    assert.ok(c.count >= 1, `${c.id} 0곳`);
    assert.ok(c.examples.length <= 2);
    for (const name of c.examples) {
      const g = fronts.groups.find((x) => x.name === name);
      assert.ok(g && g.tactics.channels.includes(c.id), `${c.id} 예시 ${name}`);
    }
  }
});

test("부록 수법: 창구 필터는 그 창구 기관만 남긴다", () => {
  const campus = C.filterFrontGroups(fronts.groups, { channel: "campus" });
  assert.ok(campus.length > 0);
  assert.ok(campus.every((g) => g.tactics.channels.includes("campus")));
  assert.equal(C.filterFrontGroups(fronts.groups, { channel: "all" }).length, fronts.groups.length);
  assert.equal(C.filterFrontGroups(fronts.groups, { channel: "nope" }).length, 0);
  const both = C.filterFrontGroups(fronts.groups, { channel: "doctrine", link: "offshoot" });
  assert.ok(both.length >= 5);
  assert.ok(both.every((g) => g.relation === "offshoot" && g.tactics.channels.includes("doctrine")));
});

test("부록 수법: 기관 상세 lookup은 미확인 id에 null을 준다", () => {
  const hit = C.frontTacticsOf(fronts, "hwpl");
  assert.equal(hit.group.id, "hwpl");
  assert.ok(hit.tactics.channels.includes("event"));
  assert.equal(C.frontTacticsOf(fronts, "없는-기관"), null);
});

test("부록 수법: 기업·언론은 포교 접점이 아님을 본문에 밝힌다", () => {
  for (const id of ["ilhwa", "segye", "stb", "hj-hospital"]) {
    const g = fronts.groups.find((x) => x.id === id);
    assert.ok(/접점|창구/.test(g.tactics.intro), `${id} — 접점 여부 서술 없음`);
  }
});

/* ---------- Umami 이벤트 계측 · 프라이버시 · 문서 (CKCZ-146) ---------- */

test("분석 헬퍼: window.umami가 없거나 차단돼도 예외 없이 no-op이다", () => {
  assert.equal(C.trackEvent("search_execute", { source: "hero_submit" }, null), false);
  assert.equal(C.trackEvent("search_execute", { source: "hero_submit" }, {}), false);
  assert.equal(C.trackEvent("search_execute", { source: "hero_submit" }, { umami: {} }), false);
  assert.equal(C.trackEvent("", { source: "hero_submit" }, { umami: { track: () => {} } }), false);
  assert.equal(C.trackEvent("data_download", { file: "locations.geojson" }, {
    umami: { track: () => { throw new Error("blocked"); } },
  }), false);
});

test("분석 헬퍼: window.umami.track이 있으면 정제된 속성만 전달한다", () => {
  const calls = [];
  const win = { umami: { track: (name, props) => calls.push([name, props]) } };
  const ok = C.trackEvent("data_download", {
    file: "locations.geojson",
    format: "geojson",
    empty: "",
    missing: undefined,
    nested: { ignore: true },
    count: 1,
  }, win);
  assert.equal(ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [["data_download", { file: "locations.geojson", format: "geojson", count: 1 }]]);
});

test("분석 헬퍼: sanitizeMetricQuery는 이메일·전화번호·긴 숫자를 가리고 40자로 자른다", () => {
  assert.equal(C.sanitizeMetricQuery("  신천지   검색  "), "신천지 검색");
  assert.equal(C.sanitizeMetricQuery("test@example.com 문의"), "[email] 문의");
  assert.equal(C.sanitizeMetricQuery("010-1234-5678 연락"), "[num] 연락");
  assert.equal(C.sanitizeMetricQuery("12345678"), "[num]");
  assert.equal(C.sanitizeMetricQuery("가".repeat(50)).length, 40);
  assert.equal(C.sanitizeMetricQuery(""), "");
});

test("분석 헬퍼: parseDownloadMeta는 파일명과 확장자를 추출한다", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(C.parseDownloadMeta("data/locations.geojson"))), { file: "locations.geojson", format: "geojson" });
  assert.deepEqual(JSON.parse(JSON.stringify(C.parseDownloadMeta("/data/locations.csv?v=1"))), { file: "locations.csv", format: "csv" });
  assert.deepEqual(JSON.parse(JSON.stringify(C.parseDownloadMeta("data/orgs.json#top"))), { file: "orgs.json", format: "json" });
});

test("이벤트 계측: 첫 화면·앱·정적 페이지에 4대 여정 이벤트가 연결돼 있다", async () => {
  const [appJs, indexHtml, metricsDoc] = await Promise.all([
    readFile(join(ROOT, "public/app.js"), "utf8"),
    readFile(join(ROOT, "public/index.html"), "utf8"),
    readFile(join(ROOT, "docs/metrics.md"), "utf8"),
  ]);
  for (const ev of ["search_execute", "org_navigate", "faq_expand", "prevention_click", "data_download"]) {
    assert.ok(appJs.includes(`"${ev}"`) || indexHtml.includes(ev), `계측 누락: ${ev}`);
    assert.ok(metricsDoc.includes(ev), `docs/metrics.md 누락: ${ev}`);
  }
  assert.ok(indexHtml.includes('data-umami-event="org_navigate"'), "히어로 칩 org_navigate 누락");
  const scj = pageHtmlOf("scj");
  assert.ok(scj.includes('data-umami-event="faq_expand"'), "정적 페이지 faq_expand 누락");
  assert.ok(scj.includes('data-umami-event="prevention_click"'), "정적 페이지 prevention_click 누락");
  assert.ok(scj.includes('data-umami-event="org_navigate"'), "정적 페이지 org_navigate 누락");
});
