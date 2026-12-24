#!/usr/bin/env node
/**
 * kult-archive 데이터·개인정보·의존성 검증
 * 실행: npm run validate
 */
import { readFile, readdir, stat } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { faqItemsOf, JSONLD_START, JSONLD_END } from "./build-jsonld.mjs";
import {
  loadData as loadBuildData, countValues, withCounts, llmsTxt as buildLlmsTxt, COUNT_RE, REQUIRED_COUNT_KEYS,
  START_MARK as ORG_INDEX_START, END_MARK as ORG_INDEX_END,
  NOSCRIPT_START, NOSCRIPT_END,
} from "./build-pages.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");

const errors = [];
const warnings = [];
const checks = [];

function ok(name) { checks.push({ name, pass: true }); }
function fail(name, detail) { checks.push({ name, pass: false, detail }); errors.push(`${name}: ${detail}`); }
function warn(name, detail) { warnings.push(`${name}: ${detail}`); }

async function json(rel) {
  const raw = await readFile(join(ROOT, rel), "utf8");
  try {
    return JSON.parse(raw);
  } catch (e) {
    fail(`JSON 파싱 ${rel}`, e.message);
    return null;
  }
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(p));
    else out.push(p);
  }
  return out;
}

const isDate = (v) => /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(v || ""));
const isUrl = (v) => /^https?:\/\/[^\s]+\.[^\s]+/.test(String(v || ""));
const escHtml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const orgs = await json("public/data/orgs.json");
const lineage = await json("public/data/lineage.json");
const rulings = await json("public/data/rulings.json");
const tactics = await json("public/data/tactics.json");
const wranglerRaw = await readFile(join(ROOT, "wrangler.jsonc"), "utf8").catch(() => "");
const indexHtml = await readFile(join(PUBLIC, "index.html"), "utf8").catch(() => "");
const appJs = await readFile(join(PUBLIC, "app.js"), "utf8").catch(() => "");
const ALL_ORG_IDS = new Set([...(orgs?.orgs || []), ...(orgs?.appendix || [])].map((o) => o.id));

/* ---------- 1. 단체 데이터 ---------- */
if (orgs) {
  const list = orgs.orgs || [];
  const appendix = orgs.appendix || [];
  list.length >= 20 ? ok(`단체 ${list.length}건 (>=20)`) : fail("단체 수", `${list.length}건`);
  appendix.length === 0 ? ok("부록 0건 — 부록 단체 본편 승격 완료") : fail("부록 수", `${appendix.length}건 (본편으로 옮겼으므로 0이어야 함)`);

  const ids = new Set();
  const streams = new Set((lineage?.streams || []).map((s) => s.id));
  const levels = new Set((rulings?.levels || []).map((l) => l.id));
  const bodies = new Set(["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총", "기독교하나님의성회", "예하성"]);
  /* cases[].state — 법원 형사판결·수사기관 수사의 진행 단계만 쓴다(이슈 #49).
     민사·행정 판결은 cases에 넣지 않고, 판결 매트릭스(rulings.json)·timeline에 적는다. */
  const states = new Set(["수사", "진행중", "1심", "항소심", "확정", "불기소", "공소기각"]);
  const traditions = new Set(["기독교", "비기독교"]);
  const BADGES = new Set(["신흥종교", "사회적 논란", "분열·내부 갈등"]);
  const orgIds = new Set();

  for (const o of [...list, ...appendix]) {
    const tag = o.id || o.name;
    if (!o.id) fail("단체 id 누락", o.name);
    if (ids.has(o.id)) fail("단체 id 중복", o.id);
    ids.add(o.id);
    if (!traditions.has(o.tradition)) fail(`계통 값 ${tag}`, String(o.tradition));
    if (o.tradition === "비기독교") {
      if ((o.denomRulings || []).length) fail(`비기독교 단체에 교단 결의 ${tag}`, "이단 배지와 혼동");
      if (!Array.isArray(o.badges) || o.badges.length === 0) fail(`비기독교 단체 배지 없음 ${tag}`, "badges");
      for (const b of o.badges || []) if (!BADGES.has(b)) fail(`배지 값 ${tag}`, b);
      for (const r of o.churchRulings || []) {
        if (!r.body || !r.level) fail(`교계 규정 필드 ${tag}`, JSON.stringify(r));
        if (r.year !== null && !Number.isInteger(r.year)) fail(`교계 규정 연도 ${tag}`, r.year);
      }
    } else if (o.badges) {
      fail(`기독교계 단체에 신흥종교 배지 ${tag}`, JSON.stringify(o.badges));
    } else if (o.churchRulings) {
      fail(`기독교계 단체에 교계 규정 ${tag}`, "denomRulings를 써야 함");
    }
    if (!o.summary || o.summary.length < 20) fail(`요약 부족 ${tag}`, String(o.summary || "").length);
    /* 천주교 교구 교령·공문은 개신교 교단 결의(denomRulings)와 섞지 않는다. */
    const catholic = o.catholicRulings || [];
    if (catholic.length) {
      if (o.tradition !== "기독교") fail(`비기독교 단체에 천주교 교령 ${tag}`, "catholicRulings");
      if ((o.denomRulings || []).length) fail(`천주교 교령과 개신교 결의 혼용 ${tag}`, "catholicRulings/denomRulings");
      if (o.stream !== "catholic") fail(`천주교 교령 사례의 흐름 ${tag}`, String(o.stream));
      for (const r of catholic) {
        if (!r.body || !r.kind || !r.note) fail(`천주교 교령 필드 ${tag}`, JSON.stringify(r));
        if (r.year !== null && !Number.isInteger(r.year)) fail(`천주교 교령 연도 ${tag}`, r.year);
      }
    }
    if (streams.size && !streams.has(o.stream)) fail(`알 수 없는 흐름 ${tag}`, o.stream);
    if (!Array.isArray(o.sources) || o.sources.length === 0) fail(`출처 없음 ${tag}`, "sources");
    for (const s of o.sources || []) {
      if (!s.outlet || !s.title) fail(`출처 필드 누락 ${tag}`, JSON.stringify(s));
      if (!isUrl(s.url)) fail(`출처 URL 형식 ${tag}`, s.url);
      if (s.date && !isDate(s.date)) fail(`출처 날짜 형식 ${tag}`, s.date);
    }
    for (const r of o.denomRulings || []) {
      if (!bodies.has(r.body)) fail(`교단명 ${tag}`, r.body);
      if (!levels.has(r.level)) fail(`규정 수위 ${tag}`, r.level);
      if (r.year !== null && !Number.isInteger(r.year)) fail(`결의 연도 ${tag}`, r.year);
    }
    for (const c of o.cases || []) {
      if (!isDate(c.date)) fail(`사건 날짜 ${tag}`, c.date);
      if (!states.has(c.state)) fail(`사건 상태 ${tag}`, `${c.state} — 형사·수사 단계가 아니거나 허용 목록 밖`);
      if (!c.title || !c.result) fail(`사건 필드 ${tag}`, c.title || "");
      /* 상태를 문자열로 추측하지 않고 open으로 판정한다 — 단계가 있는 상태에는 open 필수. */
      if (c.open !== undefined && typeof c.open !== "boolean") fail(`사건 open 형식 ${tag}`, String(c.open));
      if (["수사", "1심", "항소심", "진행중"].includes(c.state) && typeof c.open !== "boolean") {
        fail(`사건 open 누락 ${tag}`, `${c.date} ${c.state} — 단계가 있는 상태에는 open이 필요`);
      }
      /* 재판 진행 중(진행중)은 open=true, 끝난 상태는 open=true일 수 없다. */
      if (c.state === "진행중" && c.open !== true) fail(`사건 진행 상태 ${tag}`, `${c.date} 진행중인데 open=${c.open}`);
      if (["확정", "불기소", "공소기각"].includes(c.state) && c.open === true) {
        fail(`사건 종결 상태 ${tag}`, `${c.date} ${c.state}인데 open=true`);
      }
      /* 오래된 미확정 사건은 확인 시점을 사건 note에 남긴다. */
      if (c.open === true) {
        const t = Date.parse(c.date.length === 7 ? c.date + "-01" : c.date);
        if (Number.isFinite(t) && Date.now() - t > 365 * 24 * 3600 * 1000) {
          if (!/기준|확인/.test(String(c.note || ""))) fail(`미확정 사건 확인 시점 없음 ${tag}`, `${c.date} ${c.title}`);
        }
      }
    }
    if (!Array.isArray(o.doctrine) && list.indexOf(o) !== -1) warn(`교리 목록 없음 ${tag}`, "");
  }
  for (const o of [...list, ...appendix]) orgIds.add(o.id);

  const withFinal = list.filter((o) => (o.cases || []).some((c) => c.state === "확정")).length;
  const withFirst = list.filter((o) => (o.cases || []).some((c) => c.state === "1심")).length;
  const withPending = list.filter((o) => (o.cases || []).some((c) => c.open === true)).length;
  const openTagged = list.flatMap((o) => (o.cases || []).filter((c) => typeof c.open === "boolean")).length;
  const withCatholic = list.filter((o) => (o.catholicRulings || []).length > 0);
  withCatholic.length >= 1 && withCatholic.every((o) => !(o.denomRulings || []).length)
    ? ok(`천주교 교령·공문 사례 ${withCatholic.length}건 (개신교 결의와 분리)`)
    : fail("천주교 교령·공문 사례", String(withCatholic.length));
  checks.push({ name: `확정 판결 단체 ${withFinal} / 1심 선고 단체 ${withFirst} / 재판 중 단체 ${withPending}`, pass: withFinal > 0 && withFirst > 0 && withPending > 0 });
  ok(`사건 open 필드 ${openTagged}건 — 재판 단계 상태 누락 0, 재판 중 ${withPending}곳`);

  /* ---------- 1.5 문체·표기 규칙 (이슈 #51) ----------
     · doctrine는 체언 종결(‘…주장’, ‘…지적’, ‘…운영’). 인용문 하나가 항목인 경우는 예외.
     · 곡선따옴표·낫표(‘ ’ “ ” 「 」)는 쓰지 않는다 — 기사 원제(sources[].title)는 원문 표기 유지.
     · 날짜에 00 자리표시를 쓰지 않고 확인된 정밀도(YYYY-MM-DD / YYYY-MM / YYYY)로 적는다. */
  const QUOTE_BAN = /[\u2018\u2019\u201c\u201d\u300c\u300d]/;
  const nounTail = (s) => {
    const core = String(s).trim().replace(/\s*[(（][^()（）]*[)）]\s*$/, "").trim();
    return core;
  };
  const sentenceTail = (core) =>
    (/[다까]$/.test(core) && !/(불필요|필요)$/.test(core)) || /(함|음|됨)$/.test(core);
  const doctrineBad = [];
  const quoteBad = [];
  const collectStrings = (value, path, out) => {
    if (typeof value === "string") out.push([path, value]);
    else if (Array.isArray(value)) value.forEach((v, i) => collectStrings(v, `${path}[${i}]`, out));
    else if (value && typeof value === "object") for (const k of Object.keys(value)) collectStrings(value[k], `${path}.${k}`, out);
    return out;
  };
  for (const o of [...list, ...appendix]) {
    (o.doctrine || []).forEach((t, i) => {
      const core = nounTail(t);
      if (/^["']/.test(core) && /["']$/.test(core)) return; /* 인용 자체가 항목 */
      if (sentenceTail(core)) doctrineBad.push(`${o.id}[${i}] ${core.slice(-18)}`);
    });
    for (const [path, s] of collectStrings(o, o.id, [])) {
      if (/^[\w.[\]]*sources\[\d+\]\.title$/.test(path)) continue;
      if (QUOTE_BAN.test(s)) quoteBad.push(path);
    }
  }
  doctrineBad.length === 0
    ? ok(`doctrine ${list.flatMap((o) => o.doctrine || []).length}항목 명사형(체언) 종결`)
    : fail("doctrine 종결형", doctrineBad.slice(0, 5).join(" | "));
  quoteBad.length === 0
    ? ok("따옴표: 곡선따옴표·낫표 0 (기사 원제 제외)")
    : fail("따옴표 표기", quoteBad.slice(0, 5).join(", "));

  /* ---------- 2. 계보 ---------- */
  if (lineage) {
    const nodeIds = new Set();
    const streamIds = new Set(lineage.streams.map((s) => s.id));
    for (const n of lineage.nodes) {
      if (nodeIds.has(n.id)) fail("계보 노드 id 중복", n.id);
      nodeIds.add(n.id);
      if (!streamIds.has(n.stream)) fail("계보 노드 흐름", `${n.id}: ${n.stream}`);
      if (!Number.isInteger(n.col) || !Number.isInteger(n.row)) fail("계보 좌표", n.id);
      if (n.org && !orgIds.has(n.org)) fail("계보 노드가 없는 단체 참조", `${n.id} -> ${n.org}`);
      if (!n.desc && !n.sub) fail("계보 노드 설명 없음", n.id);
    }
    for (const l of lineage.links) {
      if (!nodeIds.has(l.from)) fail("계보 링크 from", l.from);
      if (!nodeIds.has(l.to)) fail("계보 링크 to", l.to);
      if (!["direct", "influence", "claim"].includes(l.type)) fail("계보 링크 type", l.type);
      if (l.type === "claim" && !/주장|사료/.test(l.label || "")) fail("계보 주장 링크 label", `${l.from}->${l.to}`);
      if (l.from === l.to) fail("자기 자신 링크", l.from);
    }
    checks.push({ name: `계보 노드 ${lineage.nodes.length} · 링크 ${lineage.links.length}`, pass: lineage.nodes.length >= 25 && lineage.links.length >= 20 });
    checks.push({ name: `계보 흐름 ${lineage.streams.length}개`, pass: lineage.streams.length >= 5 });
    const linkedOrgs = new Set(lineage.nodes.filter((n) => n.org).map((n) => n.org));
    list.length - linkedOrgs.size === 0
      ? ok(`계보-단체 연결 ${linkedOrgs.size}/${list.length}`)
      : fail("계보-단체 연결", `${linkedOrgs.size}/${list.length}`);
    const foreign = lineage.streams.find((s) => s.id === "foreign");
    if (!foreign) fail("외국계 흐름", "foreign 없음");
    else if (foreign.name === "외국계") ok("외국계 흐름 라벨");
    else fail("외국계 흐름 라벨", foreign.name);
    const nonChristianOrgs = list.filter((o) => o.tradition === "비기독교");
    const nonChristianNodes = lineage.nodes.filter((n) => n.org && nonChristianOrgs.some((o) => o.id === n.org));
    nonChristianOrgs.length >= 5 && nonChristianNodes.length >= nonChristianOrgs.length - 1
      ? ok(`비기독교 흐름 노드 ${nonChristianNodes.length}`)
      : fail("비기독교 흐름 노드", `${nonChristianNodes.length}`);
  }

  /* ---------- 3. 판결 데이터 ---------- */
  if (rulings) {
    const groups = [["criminalFinal", 8], ["pending", 3], ["civil", 4], ["milestones", 8]];
    for (const [key, min] of groups) {
      const arr = rulings[key] || [];
      arr.length >= min ? ok(`${key} ${arr.length}건`) : fail(`${key} 부족`, `${arr.length} < ${min}`);
    }
    for (const key of ["criminalFinal", "pending", "civil"]) {
      for (const it of rulings[key] || []) {
        if (!isDate(it.date)) fail(`${key} 날짜`, `${it.name}: ${it.date}`);
        if (it.org && !orgIds.has(it.org)) fail(`${key} 단체 참조`, `${it.name}: ${it.org}`);
        if (key === "criminalFinal" && !it.court) fail(`${key} 법원 누락`, it.name);
      }
    }
    for (const m of rulings.milestones || []) {
      if (!m.year || !m.text) fail("연표 항목", JSON.stringify(m));
    }
  }

  /* ---------- 3.1 2026년 교단 총회 결의 ---------- */
  const DR_BODIES = new Set(["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총", "예하성"]);
  const DR_STATUS = new Set(["결의", "진행", "해지", "유지"]);
  const BANNED_2026 = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파", "민들레"];
  const orgById = new Map([...(orgs?.orgs || []), ...(orgs?.appendix || [])].map((o) => [o.id, o]));

  /* 단체 카드의 교단 결의에 선택적으로 붙는 회기(session) 값 검사 */
  let sessionBad = 0;
  for (const o of [...(orgs?.orgs || []), ...(orgs?.appendix || [])]) {
    for (const r of o.denomRulings || []) {
      if (r.session !== undefined && !Number.isInteger(r.session)) sessionBad++;
    }
  }
  sessionBad === 0 ? ok("단체 교단 결의 회기 값 정수") : fail("단체 교단 결의 회기", String(sessionBad));

  if (!rulings?.denomRulings) fail("2026년 결의 데이터", "denomRulings 없음");
  else {
    const dr = rulings.denomRulings;
    const items = dr.items || [];
    items.length >= 10 ? ok(`2026년 교단 결의 ${items.length}건`) : fail("2026년 교단 결의 수", String(items.length));
    if (!dr.note || dr.note.length < 40) fail("2026년 결의 안내문", "note");
    else ok("2026년 결의 안내문(교단 판단 명시)");
    const ids = new Set();
    let linked = 0;
    for (const it of items) {
      const tag = it.id || it.subject || "(id 없음)";
      if (!it.id) fail("2026 결의 id 누락", tag);
      if (ids.has(it.id)) fail("2026 결의 id 중복", it.id);
      ids.add(it.id);
      if (!DR_BODIES.has(it.body)) fail(`2026 결의 교단명 ${tag}`, String(it.body));
      if (!Number.isInteger(it.session)) fail(`2026 결의 회기 ${tag}`, String(it.session));
      if (!isDate(it.date)) fail(`2026 결의 날짜 ${tag}`, String(it.date));
      if (!it.subject || it.subject.length < 2) fail(`2026 결의 대상 ${tag}`, String(it.subject || ""));
      if (!(rulings.levels || []).some((l) => l.id === it.level)) fail(`2026 결의 수위 ${tag}`, String(it.level));
      if (!DR_STATUS.has(it.status)) fail(`2026 결의 상태 ${tag}`, String(it.status));
      if (!it.decision || it.decision.length < 15) fail(`2026 결의 문구 부족 ${tag}`, String((it.decision || "").length));
      if (!Array.isArray(it.sources) || it.sources.length === 0) fail(`2026 결의 출처 없음 ${tag}`, "sources");
      for (const s of it.sources || []) {
        if (!s.outlet || !s.title) fail(`2026 결의 출처 필드 ${tag}`, JSON.stringify(s).slice(0, 50));
        if (!isUrl(s.url)) fail(`2026 결의 출처 URL ${tag}`, String(s.url));
        if (s.date && !isDate(s.date)) fail(`2026 결의 출처 날짜 ${tag}`, String(s.date));
        for (const banned of BANNED_2026) if (String(s.outlet).includes(banned) || String(s.url).includes(banned)) fail(`2026 결의 제외 매체 ${tag}`, s.outlet);
      }
      if (it.orgId) {
        const org = orgById.get(it.orgId);
        if (!org) fail(`2026 결의 단체 참조 ${tag}`, it.orgId);
        else if (it.inMatrix !== false) {
          const year = Number(String(it.date).slice(0, 4));
          const match = (org.denomRulings || []).find((r) => r.body === it.body && r.year === year);
          if (!match) fail(`2026 결의-단체 카드 불일치 ${tag}`, `${it.orgId} ${it.body} ${year}`);
          else if (match.level !== it.level) fail(`2026 결의-단체 카드 수위 불일치 ${tag}`, `${match.level} ≠ ${it.level}`);
          else linked++;
        }
      }
    }
    linked >= 3 ? ok(`2026 결의-단체 카드 연결 ${linked}건`) : fail("2026 결의-단체 카드 연결", String(linked));

    const up = rulings.upcoming || [];
    up.length >= 3 ? ok(`계류·예고 안건 ${up.length}건`) : fail("계류·예고 안건", String(up.length));
    for (const u of up) {
      const tag = u.subject || "(대상 없음)";
      if (!DR_BODIES.has(u.body)) fail(`계류 교단명 ${tag}`, String(u.body));
      if (!Number.isInteger(u.session)) fail(`계류 회기 ${tag}`, String(u.session));
      if (!u.subject || !u.due || !u.note || u.note.length < 20) fail(`계류 필드 ${tag}`, JSON.stringify(u).slice(0, 60));
      if (!Array.isArray(u.sources) || !u.sources.length) fail(`계류 출처 없음 ${tag}`, "sources");
      for (const s of u.sources || []) if (!isUrl(s.url) || !s.outlet || !s.title) fail(`계류 출처 ${tag}`, String(s.url));
    }

    const other = rulings.otherDecisions || [];
    other.length >= 3 ? ok(`같은 총회 부수 결정 ${other.length}건`) : fail("같은 총회 부수 결정", String(other.length));
    for (const o of other) {
      const tag = o.subject || "(대상 없음)";
      if (!DR_BODIES.has(o.body)) fail(`부수 결정 교단명 ${tag}`, String(o.body));
      if (!Number.isInteger(o.session)) fail(`부수 결정 회기 ${tag}`, String(o.session));
      if (!isDate(o.date)) fail(`부수 결정 날짜 ${tag}`, String(o.date));
      if (!o.subject || !o.text || o.text.length < 15) fail(`부수 결정 필드 ${tag}`, JSON.stringify(o).slice(0, 60));
      if (!Array.isArray(o.sources) || !o.sources.length) fail(`부수 결정 출처 없음 ${tag}`, "sources");
      for (const s of o.sources || []) if (!isUrl(s.url) || !s.outlet || !s.title) fail(`부수 결정 출처 ${tag}`, String(s.url));
    }
  }

  /* ---------- 3.2 최근 동향 타임라인 ---------- */
  const timeline = await json("public/data/timeline.json").catch(() => null);
  if (!timeline) fail("timeline.json", "파일 없음/파싱 실패");
  else {
    const KIND_IDS = new Set((timeline.kinds || []).map((k) => k.id));
    const TONE_SET = new Set(["final", "pending", "info"]);
    const PENDING_LABELS = new Set(["재판 중", "수사 중", "1심", "항소심"]);
    const BANNED_TL = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파", "민들레"];
    const BANNED_TL_HOSTS = ["wikitree.co.kr", "huffingtonpost.kr", "insight.co.kr", "newdaily.co.kr", "dailian.co.kr", "sisatapa.com", "mindlenews.com"];

    /* 타임라인 출처는 다른 데이터 파일에 이미 있는 주소만 — 새 인용을 만들지 않는다 */
    const archiveUrls = new Set();
    const collectUrls = (node) => {
      if (!node) return;
      if (Array.isArray(node)) { node.forEach(collectUrls); return; }
      if (typeof node !== "object") return;
      if (typeof node.url === "string") archiveUrls.add(node.url);
      for (const k of Object.keys(node)) collectUrls(node[k]);
    };
    const dataFiles = (await readdir(join(PUBLIC, "data")).catch(() => []))
      .filter((n) => n.endsWith(".json") && n !== "timeline.json");
    for (const f of dataFiles) {
      const raw = await readFile(join(PUBLIC, "data", f), "utf8").catch(() => "");
      try { collectUrls(JSON.parse(raw)); } catch { /* 파싱 오류는 해당 데이터 검사에서 잡는다 */ }
    }

    const items = timeline.items || [];
    const dayOf = (s) => {
      const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    };

    timeline.updated === orgs?.updated ? ok(`타임라인 기준일 = 데이터 updated (${timeline.updated})`) : fail("타임라인 기준일", String(timeline.updated));
    if (!timeline.range || timeline.range.length < 8) fail("타임라인 기간 표기", String(timeline.range));
    else ok(`타임라인 기간 표기 — ${timeline.range}`);
    if (!timeline.note || !/확정되지 않/.test(timeline.note)) fail("타임라인 읽는 법", "미확정 고지 없음");
    else ok("타임라인 읽는 법 — 미확정·교단 판단 고지 포함");
    if (KIND_IDS.size < 3) fail("타임라인 구분 수", String(KIND_IDS.size));
    else ok(`타임라인 구분 ${KIND_IDS.size}종`);
    items.length >= 20 ? ok(`타임라인 항목 ${items.length}건`) : fail("타임라인 항목 수", String(items.length));

    const seen = new Set();
    const kindCount = {};
    for (const it of items) {
      const tag = `${it.date || "(날짜 없음)"} ${it.title || "(제목 없음)"}`.slice(0, 60);
      if (!dayOf(it.date)) fail(`타임라인 날짜 ${tag}`, String(it.date));
      else if (it.date > String(timeline.updated)) fail(`타임라인 미래 날짜 ${tag}`, it.date);
      if (!KIND_IDS.has(it.kind)) fail(`타임라인 구분 ${tag}`, String(it.kind));
      else kindCount[it.kind] = (kindCount[it.kind] || 0) + 1;
      if (!it.title || it.title.length < 10) fail(`타임라인 제목 ${tag}`, String((it.title || "").length));
      if (!it.summary || it.summary.length < 40) fail(`타임라인 요약 ${tag}`, String((it.summary || "").length));
      const dupKey = `${it.date}|${it.title}`;
      if (seen.has(dupKey)) fail("타임라인 중복 항목", dupKey);
      seen.add(dupKey);
      if (!Array.isArray(it.orgs)) fail(`타임라인 단체 목록 ${tag}`, "orgs");
      for (const id of it.orgs || []) if (!ALL_ORG_IDS.has(id)) fail(`타임라인 단체 참조 ${tag}`, id);

      const st = it.status || {};
      if (!st.label || !TONE_SET.has(st.tone)) fail(`타임라인 상태 ${tag}`, JSON.stringify(st).slice(0, 40));
      if (st.label === "확정" && st.tone !== "final") fail(`타임라인 확정 표기 ${tag}`, JSON.stringify(st));
      if (st.tone === "final" && !["확정", "해산 확정"].includes(st.label)) fail(`타임라인 확정 상태 ${tag}`, String(st.label));
      if (st.tone === "pending" && !PENDING_LABELS.has(st.label)) fail(`타임라인 미확정 표기 ${tag}`, String(st.label));

      if (it.kind === "denom") {
        const d = it.denom || {};
        const hit = (rulings?.denomRulings?.items || []).some((r) => r.body === d.body && r.session === d.session && r.date === it.date);
        hit ? ok(`타임라인 결의 정합 — ${d.body} 제${d.session}회`) : fail(`타임라인 결의 불일치 ${tag}`, `${d.body || "?"} ${d.session || "?"}`);
        if (st.tone === "final") fail(`타임라인 결의에 확정 표기 ${tag}`, "교단 결의는 법원 판단이 아니다");
      }

      if (!Array.isArray(it.sources) || it.sources.length === 0) fail(`타임라인 출처 없음 ${tag}`, "sources");
      let nearest = null;
      for (const s of it.sources || []) {
        if (!s.outlet || !s.title) fail(`타임라인 출처 필드 ${tag}`, JSON.stringify(s).slice(0, 50));
        if (!isUrl(s.url)) fail(`타임라인 출처 URL ${tag}`, String(s.url));
        if (!dayOf(s.date)) fail(`타임라인 출처 날짜 ${tag}`, String(s.date));
        if (BANNED_TL.some((n) => String(s.outlet).includes(n))) fail(`타임라인 제외 매체 ${tag}`, s.outlet);
        if (BANNED_TL_HOSTS.some((h) => String(s.url).includes(h))) fail(`타임라인 제외 매체 URL ${tag}`, s.url);
        if (!archiveUrls.has(s.url)) fail(`타임라인 출처 미등록 ${tag}`, `${s.outlet} ${s.url} — 다른 데이터 파일에 먼저 실어야 함`);
        const gap = dayOf(s.date) !== null && dayOf(it.date) !== null ? Math.abs(dayOf(s.date) - dayOf(it.date)) / 86400000 : null;
        if (gap !== null && (nearest === null || gap < nearest)) nearest = gap;
      }
      if (nearest !== null && nearest > 180) fail(`타임라인 출처 시점 ${tag}`, `${nearest}일 차이`);
    }
    for (const k of KIND_IDS) {
      (kindCount[k] || 0) >= 1 ? ok(`타임라인 '${k}' ${kindCount[k]}건`) : fail(`타임라인 '${k}'`, "항목 없음");
    }
    if (!/data\/timeline\.json/.test(appJs)) fail("앱 타임라인 데이터 로드", "timeline.json");
    else ok("앱이 타임라인 데이터를 불러옴");
    if (!indexHtml.includes('id="timeline"') || !indexHtml.includes('id="timeline-chips"')) fail("타임라인 요소", "#timeline/#timeline-chips");
    else ok("타임라인 요소 id 존재");
  }

  /* ---------- 4. 포교 수법 ---------- */
  if (tactics) {
    (tactics.funnel || []).length === 4 ? ok("포교 4단계") : fail("포교 단계", String((tactics.funnel || []).length));
    (tactics.routes || []).length >= 8 ? ok(`포교 경로 ${tactics.routes.length}종`) : fail("포교 경로 부족", "");
    (tactics.checklist || []).length >= 10 ? ok(`체크리스트 ${tactics.checklist.length}항목`) : fail("체크리스트 부족", "");
    for (const r of tactics.routes || []) {
      if (!r.surface || !r.real || !Array.isArray(r.signals) || !r.signals.length) fail("포교 경로 필드", r.id || r.title);
    }
    for (const s of tactics.sources || []) if (!isUrl(s.url)) fail("포교 출처 URL", s.url);
    for (const h of tactics.help || []) if (!isUrl(h.url)) fail("도움 링크 URL", h.url);
  }
}


/* ---------- 5. 거점 지도 데이터 (GeoJSON · CSV) ---------- */
const KIND_SET = new Set(["본부", "연수원·수련원", "성지·의전", "역사적 거점"]);
const STATUS_SET = new Set(["현존", "이전·철거", "해산·현황 미확인"]);
const PRECISION_SET = new Set(["건물", "부지", "부지(일대)", "동", "일대(추정)", "시군구"]);
const REGION_SET = new Set(["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주"]);

let locations = null;
const geoRaw = await readFile(join(PUBLIC, "data/locations.geojson"), "utf8").catch(() => "");
if (!geoRaw) fail("locations.geojson", "파일 없음");
else {
  try { locations = JSON.parse(geoRaw); } catch (e) { fail("locations.geojson 파싱", e.message); }
}
if (locations) {
  const feats = locations.features || [];
  locations.type === "FeatureCollection" ? ok("GeoJSON FeatureCollection") : fail("GeoJSON type", String(locations.type));
  feats.length >= 15 ? ok(`거점 ${feats.length}건 (>=15)`) : fail("거점 수", String(feats.length));
  if (!locations.license || !locations.attribution) fail("GeoJSON 라이선스·출처 표기", "license/attribution");
  else ok("GeoJSON 라이선스·출처 표기");
  if (!locations.scope || !/개별 지부/.test(locations.scope)) fail("GeoJSON 수록 범위 설명", "scope");
  else ok("GeoJSON 수록 범위(개별 지부 제외) 명시");

  const ids = new Set();
  const usedOrgs = new Set();
  let badCoord = 0;
  for (const f of feats) {
    const p = f.properties || {};
    const tag = p.id || p.name || "(id 없음)";
    if (f.type !== "Feature") fail("Feature type", tag);
    if (!p.id) fail("거점 id 누락", tag);
    if (ids.has(p.id)) fail("거점 id 중복", p.id);
    ids.add(p.id);
    if (!ALL_ORG_IDS.has(p.orgId)) fail(`거점 orgId ${tag}`, String(p.orgId));
    usedOrgs.add(p.orgId);
    if (!KIND_SET.has(p.kind)) fail(`거점 종류 ${tag}`, String(p.kind));
    if (!STATUS_SET.has(p.status)) fail(`거점 상태 ${tag}`, String(p.status));
    if (!REGION_SET.has(p.region)) fail(`거점 지역 ${tag}`, String(p.region));
    if (!PRECISION_SET.has(p.precision)) fail(`좌표 정밀도 ${tag}`, String(p.precision));
    for (const key of ["name", "address", "basis", "note"]) {
      if (!p[key] || String(p[key]).length < 4) fail(`거점 ${key} ${tag}`, String(p[key] || ""));
    }
    if (!Array.isArray(p.sources) || !p.sources.length) fail(`거점 출처 없음 ${tag}`, "sources");
    for (const s of p.sources || []) {
      if (!s.outlet || !s.title) fail(`거점 출처 필드 ${tag}`, JSON.stringify(s));
      if (!isUrl(s.url)) fail(`거점 출처 URL ${tag}`, s.url);
    }
    const g = f.geometry || {};
    const c = g.coordinates || [];
    if (g.type !== "Point" || c.length !== 2) fail(`거점 geometry ${tag}`, JSON.stringify(g).slice(0, 60));
    else if (!(c[0] >= 124.4 && c[0] <= 131.1 && c[1] >= 33.0 && c[1] <= 38.7)) {
      badCoord++;
    }
  }
  badCoord === 0 ? ok("거점 좌표 한국 범위(124.4~131.1E, 33.0~38.7N)") : fail("거점 좌표 범위 이탈", String(badCoord));
  usedOrgs.size >= 15 ? ok(`거점-단체 연결 ${usedOrgs.size}개 단체`) : fail("거점-단체 연결", String(usedOrgs.size));
  for (const id of usedOrgs) if (id && !ALL_ORG_IDS.has(id)) fail("거점 단체 참조", id);

  /* CSV는 GeoJSON에서 생성한다 — 두 파일의 행·id·좌표가 같아야 한다. */
  const csvRaw = await readFile(join(PUBLIC, "data/locations.csv"), "utf8").catch(() => "");
  if (!csvRaw) fail("locations.csv", "파일 없음");
  else {
    const lines = csvRaw.replace(/\n$/, "").split("\n");
    const head = lines[0].split(",");
    if (head[0] !== "id" || head[1] !== "name" || !head.includes("lat") || !head.includes("lon")) fail("CSV 헤더", lines[0].slice(0, 60));
    else ok("CSV 헤더");
    lines.length - 1 === feats.length ? ok(`CSV ${lines.length - 1}행 = GeoJSON ${feats.length}건`) : fail("CSV 행 수", `${lines.length - 1} vs ${feats.length}`);
    const csvIds = lines.slice(1).map((l) => l.slice(0, l.indexOf(",")));
    const geoIds = feats.map((f) => f.properties.id);
    JSON.stringify(csvIds) === JSON.stringify(geoIds) ? ok("CSV id 순서 = GeoJSON") : fail("CSV id 불일치", csvIds.filter((x, i) => x !== geoIds[i]).slice(0, 3).join(", "));
  }
}

/* ---------- 5.1 표식 도식 데이터 ---------- */
const symbols = await json("public/data/symbols.json").catch(() => null);
if (symbols) {
  const list = symbols.symbols || [];
  list.length === (orgs?.orgs || []).length ? ok(`표식 도식 ${list.length}개 단체`) : fail("표식 도식 수", `${list.length} vs 단체 ${(orgs?.orgs || []).length}`);
  if (!/상표/.test(symbols.notice || "") || !/복제/.test(symbols.notice || "")) fail("표식 상표권 고지", "notice");
  else ok("표식 상표권 고지(복제 금지) 포함");
  if (!symbols.grades || !["A", "B", "C", "D"].every((k) => symbols.grades[k])) fail("표식 등급 설명", "grades");
  else ok("표식 등급 A~D 설명");

  /* symbols.js의 art 함수와 대조 */
  const sandbox = { module: { exports: {} }, exports: {}, globalThis: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(await readFile(join(PUBLIC, "symbols.js"), "utf8"), sandbox);
  const art = sandbox.module.exports.art || {};

  const seen = new Set();
  for (const sym of list) {
    const tag = sym.orgId || sym.orgName;
    if (!ALL_ORG_IDS.has(sym.orgId)) fail(`표식 orgId ${tag}`, String(sym.orgId));
    if (seen.has(sym.orgId)) fail("표식 orgId 중복", sym.orgId);
    seen.add(sym.orgId);
    if (!/^[A-D]/.test(String(sym.grade))) fail(`표식 등급 값 ${tag}`, String(sym.grade));
    if (!Array.isArray(sym.marks) || !sym.marks.length) fail(`표식 marks 없음 ${tag}`, "marks");
    for (const m of sym.marks || []) {
      if (!m.label || !m.structure) fail(`표식 mark 필드 ${tag}`, JSON.stringify(m).slice(0, 50));
      if (!m.art) fail(`표식 art 없음 ${tag}`, m.label);
      else if (m.art !== "none" && typeof art[m.art] !== "function") fail(`표식 art 함수 없음 ${tag}`, m.art);
      for (const c of m.colors || []) {
        if (!/^#[0-9A-Fa-f]{6}$/.test(String(c.hex))) fail(`표식 색상 값 ${tag}`, c.hex);
        if (!c.name) fail(`표식 색상 이름 ${tag}`, c.hex);
      }
    }
    if (sym.official && !isUrl(sym.official.url)) fail(`표식 공식 URL ${tag}`, sym.official.url);
    if (!sym.official) fail(`표식 공식 링크 없음 ${tag}`, "");
    /* 등급 D는 도식을 그리지 않고 사유를 적는다. */
    if (String(sym.grade).trim() === "D") {
      if (!(sym.marks || []).every((m) => m.art === "none")) fail(`등급 D 표식에 도형이 있음 ${tag}`, "art");
      if (!sym.caveat) fail(`등급 D 표식 사유 없음 ${tag}`, "caveat");
    }
  }
  seen.size === (orgs?.orgs || []).length ? ok(`표식-단체 연결 ${seen.size}`) : fail("표식-단체 연결", String(seen.size));
  const uncovered = (orgs?.orgs || []).filter((o) => !seen.has(o.id)).map((o) => o.id);
  uncovered.length === 0 ? ok(`모든 단체에 표식 항목 있음 (${seen.size}/${(orgs?.orgs || []).length})`) : fail("표식 미수록 단체", uncovered.join(", "));
  const artsUsed = new Set(list.flatMap((s) => (s.marks || []).map((m) => m.art)).filter((a) => a !== "none"));
  [...artsUsed].every((a) => typeof art[a] === "function") ? ok(`도식 art ${artsUsed.size}종 모두 존재`) : fail("도식 art", "누락");
}

/* ---------- 5.2 지도 윤곽 데이터 ---------- */
const kmap = await json("public/data/korea-map.json").catch(() => null);
if (kmap) {
  const vb = kmap.viewBox || [];
  const t = kmap.transform || {};
  vb.length === 4 && vb.every((n, i) => typeof n === "number" && (i < 2 ? n >= 0 : n > 0)) ? ok(`지도 viewBox ${vb.join(" ")}`) : fail("지도 viewBox", JSON.stringify(vb));
  ["a", "b", "c", "d"].every((k) => typeof t[k] === "number") ? ok("지도 투영 변환(a·b·c·d)") : fail("지도 투영 변환", JSON.stringify(t));
  const provs = kmap.provinces || [];
  provs.length >= 16 ? ok(`시도 윤곽 ${provs.length}개`) : fail("시도 윤곽", String(provs.length));
  let badPath = 0, badLabel = 0;
  for (const p of provs) {
    if (!/^M[\d.]/.test(p.path || "") || !/Z$/.test(p.path || "")) badPath++;
    if (!p.name || !Array.isArray(p.label)) badLabel++;
    else if (!(p.label[0] >= 0 && p.label[0] <= vb[2] && p.label[1] >= 0 && p.label[1] <= vb[3])) badLabel++;
  }
  badPath === 0 ? ok("시도 path 형식") : fail("시도 path", String(badPath));
  badLabel === 0 ? ok("시도 라벨 좌표") : fail("시도 라벨", String(badLabel));
  if (!isUrl(kmap.source?.via)) fail("지도 출처 URL", kmap.source?.via);
  else ok("지도 출처(경계 데이터) 표기");
}

/* ---------- 5.3 내보내기 링크 ---------- */
for (const href of ["data/locations.geojson", "data/locations.csv", "data/orgs.json", "data/symbols.json", "data/front-groups.json", "data/tactics-by-group.json"]) {
  if (!indexHtml.includes(`href="${href}"`)) fail("내보내기 링크", href);
}
ok("내보내기 링크 6종(GeoJSON·CSV·orgs·symbols·front-groups·tactics-by-group)");

/* ---------- 5.4 위장·유관 도감 ---------- */
let fronts = null;
try { fronts = await json("public/data/front-groups.json"); } catch (e) { fail("front-groups.json", e.message); }
if (fronts) {
  const groups = fronts.groups || [];
  groups.length >= 30 ? ok(`위장·유관 기관 ${groups.length}건 (>=30)`) : fail("위장·유관 기관 수", `${groups.length}건`);
  const FIELD_IDS = new Set((fronts.fields || []).map((f) => f.id));
  const LINK_IDS = new Set((fronts.linkTypes || []).map((l) => l.id));
  const CERT_IDS = new Set(Object.keys(fronts.certainties || {}));
  FIELD_IDS.size >= 6 ? ok(`도감 분야 ${FIELD_IDS.size}종`) : fail("도감 분야", String(FIELD_IDS.size));
  LINK_IDS.size === 5 ? ok(`도감 관계 유형 ${LINK_IDS.size}종`) : fail("도감 관계 유형", String(LINK_IDS.size));
  LINK_IDS.has("offshoot") ? ok("도감 관계 유형 '아류·분파'") : fail("도감 관계 유형", "offshoot 누락");
  ["A", "B", "C", "D"].every((k) => CERT_IDS.has(k)) ? ok("도감 근거 수준 A~D") : fail("도감 근거 수준", "A~D 누락");
  if (!fronts.notice || fronts.notice.length < 60) fail("도감 안내문", "notice");
  else if (!/판결|법적/.test(fronts.notice)) fail("도감 안내문", "법적 구분 없음");
  else ok("도감 안내문(관계 유형·근거 구분)");
  if (!fronts.caution || fronts.caution.length < 40 || !/판결/.test(fronts.caution)) fail("도감 주의문", "caution");
  else if (!/아류/.test(fronts.caution)) fail("도감 주의문", "아류 구분 없음");
  else ok("도감 주의문(판결·수사·아류 구분)");
  if (!fronts.notice || !/아류/.test(fronts.notice)) fail("도감 안내문", "아류 관계 유형 설명 없음");
  if (!fronts.offshootNote || fronts.offshootNote.length < 200) fail("도감 아류 설명", String((fronts.offshootNote || "").length));
  else if (!/추정/.test(fronts.offshootNote) || !/\d/.test(fronts.offshootNote)) fail("도감 아류 설명", "추정·수치 구분 없음");
  else ok("도감 아류 설명(규모 추정·집계 차이)");
  if (!Array.isArray(fronts.offshootSources) || fronts.offshootSources.length < 2) fail("도감 아류 설명 출처", String((fronts.offshootSources || []).length));
  else {
    for (const s of fronts.offshootSources) {
      if (!s.outlet || !s.title || !isUrl(s.url)) fail("도감 아류 설명 출처 필드", JSON.stringify(s));
    }
    ok(`도감 아류 설명 출처 ${fronts.offshootSources.length}건`);
  }
  const offshoots = groups.filter((g) => g.relation === "offshoot");
  offshoots.length >= 5 ? ok(`도감 아류·분파 ${offshoots.length}곳`) : fail("도감 아류·분파", String(offshoots.length));
  const offOrgs = new Set(offshoots.map((g) => g.orgId));
  offOrgs.size >= 2 ? ok(`도감 아류 모체 ${offOrgs.size}곳`) : fail("도감 아류 모체", String(offOrgs.size));
  for (const g of offshoots) {
    if (!g.caution || g.caution.length < 20) fail(`도감 아류 주의문 ${g.id}`, String((g.caution || "").length));
    if (!/아류|분파|갈라|탈퇴|계보|설립/.test(String(g.link || ""))) fail(`도감 아류 계보 문구 ${g.id}`, String(g.link || "").slice(0, 40));
  }

  const BLOCKED_OUTLETS = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파뉴스", "민들레"];
  const ids = new Set();
  const usedOrgs = new Set();
  for (const g of groups) {
    const tag = g.id || g.name || "(id 없음)";
    if (!g.id) fail("도감 id 누락", tag);
    if (ids.has(g.id)) fail("도감 id 중복", g.id);
    ids.add(g.id);
    if (!g.name || g.name.length < 2) fail(`도감 기관명 ${tag}`, String(g.name || ""));
    if (!ALL_ORG_IDS.has(g.orgId)) fail(`도감 모체 orgId ${tag}`, String(g.orgId));
    usedOrgs.add(g.orgId);
    if (!FIELD_IDS.has(g.field)) fail(`도감 분야 값 ${tag}`, String(g.field));
    if (!LINK_IDS.has(g.relation)) fail(`도감 관계 유형 값 ${tag}`, String(g.relation));
    if (!CERT_IDS.has(g.certainty)) fail(`도감 근거 수준 값 ${tag}`, String(g.certainty));
    if (!g.surface || g.surface.length < 30) fail(`도감 겉으로 내세우는 활동 부족 ${tag}`, String(g.surface || "").length);
    if (!g.link || g.link.length < 50) fail(`도감 실제 연관성 부족 ${tag}`, String(g.link || "").length);
    if (!Array.isArray(g.signals) || g.signals.length < 2) fail(`도감 식별 신호 ${tag}`, String((g.signals || []).length));
    else for (const s of g.signals) if (String(s).length < 10) fail(`도감 식별 신호 내용 ${tag}`, String(s));
    if (!Array.isArray(g.sources) || g.sources.length === 0) fail(`도감 출처 없음 ${tag}`, "sources");
    for (const s of g.sources || []) {
      if (!s.outlet || !s.title) fail(`도감 출처 필드 ${tag}`, JSON.stringify(s));
      if (!isUrl(s.url)) fail(`도감 출처 URL ${tag}`, s.url);
      if (s.date && !isDate(s.date)) fail(`도감 출처 날짜 ${tag}`, s.date);
      for (const banned of BLOCKED_OUTLETS) {
        if (String(s.outlet).includes(banned)) fail(`도감 제외 매체 ${tag}`, s.outlet);
      }
    }
    if (g.official && !isUrl(g.official.url)) fail(`도감 공식 URL ${tag}`, g.official.url);
    if (g.founded && !/^\d{4}(년대)?$/.test(String(g.founded))) fail(`도감 설립 표기 ${tag}`, String(g.founded));
  }
  usedOrgs.size >= 7 ? ok(`도감 모체 단체 ${usedOrgs.size}곳 (>=7)`) : fail("도감 모체 단체", String(usedOrgs.size));
  const relMix = new Set(groups.map((g) => g.relation));
  relMix.size >= 3 ? ok(`도감 관계 유형 분포 ${relMix.size}종`) : fail("도감 관계 유형 분포", String(relMix.size));
  const certMix = new Set(groups.map((g) => g.certainty));
  certMix.size >= 2 ? ok(`도감 근거 수준 분포 ${[...certMix].sort().join("/")}`) : fail("도감 근거 수준 분포", String(certMix.size));
  const srcCount = groups.reduce((n, g) => n + g.sources.length, 0);
  ok(`도감 출처 ${srcCount}건`);

  /* 5.4.1 부록 기관의 포교·접근 수법 — 기관마다 창구·경로·근거 등급을 적는다 */
  const meta = fronts.tacticsMeta;
  if (!meta || !meta.intro || meta.intro.length < 60) fail("도감 수법 안내문", String((meta && meta.intro) || ""));
  else ok("도감 수법 안내문");
  if (!meta || !meta.note || meta.note.length < 40) fail("도감 수법 수록 범위", String((meta && meta.note) || ""));
  else ok("도감 수법 수록 범위 설명");
  const CH_IDS = new Set(((meta && meta.channels) || []).map((c) => c.id));
  CH_IDS.size >= 6 ? ok(`부록 기관 접근 창구 ${CH_IDS.size}종`) : fail("부록 기관 접근 창구", String(CH_IDS.size));
  for (const c of (meta && meta.channels) || []) {
    if (!c.id || !c.label || !c.icon) fail("접근 창구 필드", JSON.stringify(c).slice(0, 40));
    if (!c.desc || c.desc.length < 10) fail(`접근 창구 설명 ${c.id || "?"}`, String((c.desc || "").length));
  }
  const tacticRouteIds = new Set((tactics?.routes || []).map((r) => r.id));
  const noTactics = [], badChan = [], badTacticRoute = [], shortIntro = [], badEvidence = [];
  const usedChannels = new Set();
  let routeLinks = 0;
  for (const g of groups) {
    const t = g.tactics;
    if (!t) { noTactics.push(g.id); continue; }
    if (!Array.isArray(t.channels) || !t.channels.length) fail(`접근 창구 없음 ${g.id}`, "channels");
    else for (const c of t.channels) {
      if (!CH_IDS.has(c)) badChan.push(`${g.id}:${c}`);
      usedChannels.add(c);
    }
    if (!Array.isArray(t.routes)) fail(`접근 경로 목록 ${g.id}`, "routes");
    else for (const r of t.routes) {
      if (!tacticRouteIds.has(r)) badTacticRoute.push(`${g.id}:${r}`);
      else routeLinks++;
    }
    if (!t.intro || t.intro.length < 40) shortIntro.push(g.id);
    if (!["A", "B", "C", "D"].includes(t.evidence)) badEvidence.push(String(t.evidence));
    if (t.note && t.note.length < 15) fail(`수법 주의문 부족 ${g.id}`, String(t.note.length));
  }
  noTactics.length === 0 ? ok(`부록 기관 수법 ${groups.length}/${groups.length}곳`) : fail("부록 기관 수법 누락", noTactics.join(", "));
  badChan.length === 0 ? ok("부록 기관 접근 창구 참조 정합") : fail("부록 기관 창구 참조", badChan.join(", "));
  badTacticRoute.length === 0 ? ok(`부록 기관 포교 경로 참조 ${routeLinks}건 정합`) : fail("부록 기관 경로 참조", badTacticRoute.join(", "));
  shortIntro.length === 0 ? ok("부록 기관 수법 설명 40자 이상") : fail("부록 기관 수법 설명 부족", shortIntro.join(", "));
  badEvidence.length === 0 ? ok("부록 기관 수법 근거 등급 A~D") : fail("부록 기관 근거 등급", badEvidence.join(", "));
  usedChannels.size === CH_IDS.size ? ok(`접근 창구 ${usedChannels.size}종 모두 사용`) : fail("미사용 접근 창구", [...CH_IDS].filter((c) => !usedChannels.has(c)).join(", "));
}
if (!/locations\.geojson/.test(appJs) || !/data\/korea-map\.json/.test(appJs)) fail("앱 데이터 로드", "locations/korea-map");
else ok("앱이 거점·지도 데이터를 불러옴");

/* ---------- 5.6 단체별 포교 수법 · 감별 신호 ---------- */
const tbg = await json("public/data/tactics-by-group.json").catch(() => null);
if (!tbg) fail("tactics-by-group.json", "파일 없음/파싱 실패");
else {
  const groups = tbg.groups || [];
  groups.length >= 12 ? ok(`단체별 포교 수법 ${groups.length}개 단체`) : fail("단체별 포교 수법 단체 수", String(groups.length));
  const routeIds = new Set((tactics?.routes || []).map((r) => r.id));
  const gradeSet = new Set(["A", "B", "C", "D"]);
  const seenOrg = new Set();
  let quizSigs = 0;
  const allTexts = [];
  const allSources = [];
  for (const g of groups) {
    const tag = g.org || g.name || "(id 없음)";
    if (!g.org) fail("단체별 수법 org 누락", g.name);
    if (!ALL_ORG_IDS.has(g.org)) fail(`단체별 수법 orgId ${tag}`, String(g.org));
    if (seenOrg.has(g.org)) fail("단체별 수법 org 중복", g.org);
    seenOrg.add(g.org);
    if (!g.name || g.name.length < 2) fail(`단체별 수법 이름 ${tag}`, String(g.name || ""));
    if (!g.short || g.short.length < 2) fail(`단체별 보기 이름 ${tag}`, String(g.short || ""));
    if (!Array.isArray(g.routes)) fail(`포교 경로 목록 ${tag}`, "routes");
    else for (const r of g.routes) if (!routeIds.has(r)) fail(`포교 경로 참조 ${tag}`, String(r));
    if (!g.intro || g.intro.length < 40) fail(`첫 접근 설명 부족 ${tag}`, String((g.intro || "").length));
    if (!gradeSet.has(g.evidence)) fail(`근거 등급 ${tag}`, String(g.evidence));
    if (typeof g.common !== "boolean") fail(`공통 여부 ${tag}`, String(g.common));
    if (!Array.isArray(g.sources) || g.sources.length === 0) fail(`단체 출처 없음 ${tag}`, "sources");
    const sigs = g.signatures || [];
    if (sigs.length < 3 || sigs.length > 6) fail(`감별 신호 수 ${tag}`, String(sigs.length));
    const sigIds = new Set();
    for (const s of sigs) {
      const stag = `${tag}/${s.id || "(id 없음)"}`;
      if (!s.id) fail("감별 신호 id 누락", tag);
      if (sigIds.has(s.id)) fail("감별 신호 id 중복", stag);
      sigIds.add(s.id);
      if (!s.text || s.text.length < 30) fail(`감별 신호 설명 부족 ${stag}`, String((s.text || "").length));
      if (!gradeSet.has(s.grade)) fail(`감별 신호 등급 ${stag}`, String(s.grade));
      if (!Array.isArray(s.sources) || s.sources.length === 0) fail(`감별 신호 출처 없음 ${stag}`, "sources");
      for (const src of s.sources || []) {
        if (!src.outlet || !src.title) fail(`감별 신호 출처 필드 ${stag}`, JSON.stringify(src).slice(0, 50));
        if (!isUrl(src.url)) fail(`감별 신호 출처 URL ${stag}`, String(src.url));
        if (src.date && !isDate(src.date)) fail(`감별 신호 출처 날짜 ${stag}`, String(src.date));
        if (!(g.sources || []).some((x) => x.url === src.url)) fail(`단체 출처 목록 누락 ${stag}`, String(src.url));
        allSources.push({ outlet: src.outlet, url: src.url });
      }
      allTexts.push(String(s.text || ""));
      if (s.quiz) {
        quizSigs++;
        if (!s.prompt || s.prompt.length < 20) fail(`퀴즈 문장 부족 ${stag}`, String((s.prompt || "").length));
        if (s.grade === "D") fail(`퀴즈에 D 등급 사용 ${stag}`, "quiz");
      }
    }
  }
  seenOrg.size >= 12 ? ok(`감별 신호가 있는 단체 ${seenOrg.size}`) : fail("감별 신호 단체 수", String(seenOrg.size));
  quizSigs >= 30 ? ok(`퀴즈용 감별 신호 ${quizSigs}건`) : fail("퀴즈용 감별 신호", String(quizSigs));

  /* 커버리지: 수록하지 않은 단체는 사유를 데이터에 남긴다. */
  const cov = tbg.coverage;
  if (!cov || !Array.isArray(cov.excluded)) fail("감별 신호 커버리지 기록", "coverage.excluded 없음");
  else {
    const excluded = new Set();
    for (const e of cov.excluded) {
      if (!e.org || !ALL_ORG_IDS.has(e.org)) fail("커버리지 제외 단체 참조", String(e.org));
      if (!e.reason || e.reason.length < 30) fail(`커버리지 제외 사유 ${e.org}`, String((e.reason || "").length));
      if (seenOrg.has(e.org)) fail("커버리지 제외로 적었는데 수록됨", e.org);
      excluded.add(e.org);
    }
    const orgTotal = (orgs?.orgs || []).length;
    const uncovered = (orgs?.orgs || []).filter((o) => !seenOrg.has(o.id) && !excluded.has(o.id)).map((o) => o.id);
    if (cov.orgs !== orgTotal) fail("커버리지 단체 수", `${cov.orgs} vs ${orgTotal}`);
    else if (cov.covered !== seenOrg.size) fail("커버리지 수록 수", `${cov.covered} vs ${seenOrg.size}`);
    else if (uncovered.length) fail("감별 신호 미수록 단체", uncovered.join(", "));
    else ok(`감별 신호 커버리지 ${seenOrg.size}/${orgTotal} (제외 ${excluded.size}곳 사유 기재)`);
  }

  const shared = tbg.shared || [];
  shared.length >= 3 ? ok(`공통 수법 ${shared.length}건`) : fail("공통 수법", String(shared.length));
  const sharedIds = new Set();
  for (const s of shared) {
    const stag = `공통/${s.id || "(id 없음)"}`;
    if (!s.id || sharedIds.has(s.id)) fail("공통 수법 id", stag);
    sharedIds.add(s.id);
    if (!s.text || s.text.length < 20) fail(`공통 수법 문장 ${stag}`, String((s.text || "").length));
    if (!s.why || s.why.length < 20) fail(`공통 수법 설명 ${stag}`, String((s.why || "").length));
    if (!gradeSet.has(s.grade) || s.grade === "D") fail(`공통 수법 등급 ${stag}`, String(s.grade));
    if (!Array.isArray(s.sources) || s.sources.length === 0) fail(`공통 수법 출처 ${stag}`, "sources");
    for (const src of s.sources || []) {
      if (!isUrl(src.url)) fail(`공통 수법 출처 URL ${stag}`, String(src.url));
      allSources.push({ outlet: src.outlet, url: src.url });
    }
    allTexts.push(String(s.text || ""));
  }
  const dup = allTexts.filter((t, i) => allTexts.indexOf(t) !== i);
  dup.length === 0 ? ok("감별 신호 문장 중복 0") : fail("감별 신호 문장 중복", String(dup.length));

  const BANNED_HOSTS = ["wikitree.co.kr", "huffingtonpost.kr", "insight.co.kr", "newdaily.co.kr", "dailian.co.kr", "sisatapa.com", "mindlenews.com"];
  const banned = allSources.filter((s) => BANNED_HOSTS.some((h) => String(s.url).includes(h)) || ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파", "민들레"].some((n) => String(s.outlet).includes(n)));
  banned.length === 0 ? ok(`제외 매체 출처 0 (감별 신호 출처 ${allSources.length}건)`) : fail("감별 신호 제외 매체", banned.map((b) => b.outlet).join(", "));
  const uniqUrls = new Set(allSources.map((s) => s.url));
  ok(`감별 신호 출처 URL ${uniqUrls.size}종`);
  if (!tbg.gradeScale || !["A", "B", "C", "D"].every((k) => tbg.gradeScale[k])) fail("근거 등급 설명", "gradeScale");
  else ok("근거 등급 A~D 설명");
  if (!tbg.scopeNote || tbg.scopeNote.length < 20) fail("감별 신호 수록 범위 설명", "scopeNote");
  else ok("감별 신호 수록 범위 설명");
  if (!/tactics-by-group\.json/.test(appJs)) fail("앱 감별 데이터 로드", "tactics-by-group.json");
  else ok("앱이 감별 데이터를 불러옴");
}

/* ---------- 5.7 포교 시나리오 체험 ---------- */
const scen = await json("public/data/scenarios.json").catch(() => null);
if (!scen) fail("scenarios.json", "파일 없음/파싱 실패");
else {
  const list = scen.scenarios || [];
  list.length >= 5 ? ok(`포교 시나리오 ${list.length}개`) : fail("시나리오 수", String(list.length));
  if (!scen.intro || scen.intro.length < 40) fail("시나리오 소개", "intro");
  else ok("시나리오 소개 문장");
  if (!scen.scopeNote || scen.scopeNote.length < 40) fail("시나리오 수록 범위 설명", "scopeNote");
  else ok("시나리오 수록 범위 설명");
  if (!Array.isArray(scen.method?.options) || scen.method.options.length !== 2) fail("시나리오 대응 선택 설명", "method.options");
  else ok("시나리오 대응 선택 2종 설명");

  const routeIds = new Set((tactics?.routes || []).map((r) => r.id));
  const tones = new Set(["safe", "caution", "danger"]);
  const sigRefs = new Set();
  for (const g of tbg?.groups || []) for (const s of g.signatures || []) sigRefs.add(`${g.org}/${s.id}`);
  for (const s of tbg?.shared || []) sigRefs.add(`shared/${s.id}`);
  const seenSc = new Set();
  let nodeTotal = 0;
  let signalLinks = 0;
  const stepCounts = [];
  for (const sc of list) {
    const tag = sc.id || "(id 없음)";
    if (!sc.id) fail("시나리오 id 누락", sc.title);
    if (seenSc.has(sc.id)) fail("시나리오 id 중복", sc.id);
    seenSc.add(sc.id);
    if (!sc.title || sc.title.length < 2) fail(`시나리오 제목 ${tag}`, String(sc.title || ""));
    if (!sc.icon) fail(`시나리오 아이콘 ${tag}`, "icon");
    if (sc.route !== null && !routeIds.has(sc.route)) fail(`시나리오 경로 참조 ${tag}`, String(sc.route));
    if (!sc.routeLabel || sc.routeLabel.length < 2) fail(`시나리오 경로 이름 ${tag}`, String(sc.routeLabel || ""));
    if (!ALL_ORG_IDS.has(sc.org)) fail(`시나리오 단체 ${tag}`, String(sc.org));
    if (!Array.isArray(sc.groups) || !sc.groups.length) fail(`시나리오 단체 목록 ${tag}`, "groups");
    else for (const id of sc.groups) if (!ALL_ORG_IDS.has(id)) fail(`시나리오 단체 목록 참조 ${tag}`, String(id));
    if (!sc.intro || sc.intro.length < 40) fail(`시나리오 소개 부족 ${tag}`, String((sc.intro || "").length));

    const nodes = sc.nodes || [];
    stepCounts.push(nodes.length);
    nodeTotal += nodes.length;
    if (nodes.length < 3 || nodes.length > 4) fail(`시나리오 단계 수 ${tag}`, String(nodes.length));
    const nodeIds = new Set(nodes.map((n) => n.id));
    if (nodeIds.size !== nodes.length) fail(`시나리오 단계 id 중복 ${tag}`, "nodes");
    nodes.forEach((n, i) => {
      const ntag = `${tag}/${n.id || "(id 없음)"}`;
      if (!n.id) fail("시나리오 단계 id 누락", tag);
      if (!n.title || n.title.length < 2) fail(`단계 제목 ${ntag}`, String(n.title || ""));
      if (!n.situation || n.situation.length < 60) fail(`단계 상황 설명 부족 ${ntag}`, String((n.situation || "").length));
      const refs = n.signals || [];
      if (!refs.length) fail(`단계 신호 없음 ${ntag}`, "signals");
      for (const ref of refs) {
        if (!sigRefs.has(ref)) fail(`단계 신호 참조 ${ntag}`, String(ref));
        else signalLinks++;
      }
      const last = i === nodes.length - 1;
      if (last) {
        if (n.stay !== null) fail(`마지막 단계는 stay=null ${ntag}`, String(n.stay));
        if (!n.end) fail(`마지막 단계 end 없음 ${ntag}`, "end");
      } else {
        if (!n.stay || !nodeIds.has(n.stay)) fail(`다음 단계 참조 ${ntag}`, String(n.stay));
        if (n.stay === n.id) fail(`단계 자기 참조 ${ntag}`, "stay");
      }
      for (const [kind, e] of [["exit", n.exit], ["end", n.end]]) {
        if (!e) continue;
        if (!tones.has(e.tone)) fail(`종료 톤 ${ntag}/${kind}`, String(e.tone));
        if (!e.title || e.title.length < 4) fail(`종료 제목 ${ntag}/${kind}`, String(e.title || ""));
        if (!e.text || e.text.length < 40) fail(`종료 설명 부족 ${ntag}/${kind}`, String((e.text || "").length));
        if (!e.lesson || e.lesson.length < 20) fail(`종료 교훈 부족 ${ntag}/${kind}`, String((e.lesson || "").length));
      }
      if (!n.exit) fail(`단계 exit 없음 ${ntag}`, "exit");
      else if (!n.exit.label || n.exit.label.length < 4) fail(`선 긋기 선택지 문구 ${ntag}`, String(n.exit.label || ""));
    });
  }
  const minStep = Math.min(...stepCounts);
  const maxStep = Math.max(...stepCounts);
  minStep >= 3 && maxStep <= 4 ? ok(`시나리오 단계 ${minStep}~${maxStep}단계 (총 ${nodeTotal}단계)`) : fail("시나리오 단계 범위", `${minStep}~${maxStep}`);
  signalLinks >= 20 ? ok(`시나리오→감별 신호 참조 ${signalLinks}건`) : fail("시나리오 신호 참조", String(signalLinks));
  seenSc.size >= 5 ? ok(`시나리오 경로 ${seenSc.size}종`) : fail("시나리오 경로", String(seenSc.size));

  const scenRaw = await readFile(join(PUBLIC, "data/scenarios.json"), "utf8");
  const bannedNames = ["위키트리", "허프포스트", "인사이트", "뉴데일리", "데일리안", "시사타파", "민들레"];
  const bannedHit = bannedNames.filter((n) => scenRaw.includes(n));
  bannedHit.length === 0 ? ok("시나리오 제외 매체 0") : fail("시나리오 제외 매체", bannedHit.join(", "));
  if (/https?:\/\//.test(scenRaw)) fail("시나리오 파일에 직접 URL", "출처는 tactics-by-group 참조로만");
  else ok("시나리오 출처는 감별 신호 참조로만 (직접 URL 0)");
  if (!/data\/scenarios\.json/.test(appJs)) fail("앱 시나리오 데이터 로드", "scenarios.json");
  else ok("앱이 시나리오 데이터를 불러옴");
  const modeBtns = (indexHtml.match(/data-mode="(quiz|scenario)"/g) || []).length;
  modeBtns === 2 ? ok("감별 훈련 모드 전환 버튼 2개") : fail("모드 전환 버튼", String(modeBtns));
}

/* ---------- 5.8 배포 설정 ---------- */
if (/"?name"?\s*:\s*"kult-archive"/.test(wranglerRaw)) ok("wrangler name = kult-archive");
else fail("wrangler name", "kult-archive 아님");
if (/"?assets"?\s*:\s*\{[^}]*"?directory"?\s*:\s*"\.\/public"/s.test(wranglerRaw)) ok("wrangler assets = ./public");
else fail("wrangler assets", "./public 아님");

/* ---------- 5.7 브랜드 자산·OG 메타 ---------- */
const pngInfo = async (file) => {
  const buf = await readFile(join(PUBLIC, file)).catch(() => null);
  if (!buf || buf.length < 24 || buf.subarray(12, 16).toString("latin1") !== "IHDR") return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
};
const brandSvg = await readFile(join(PUBLIC, "favicon.svg"), "utf8").catch(() => "");
/<svg[^>]*viewBox="0 0 64 64"/.test(brandSvg) && brandSvg.includes("aria-label=\"kult-archive\"")
  ? ok("favicon.svg = 계시의 전시안 도안")
  : fail("favicon.svg", "viewBox/aria-label 불일치");

const icoBuf = await readFile(join(PUBLIC, "favicon.ico")).catch(() => null);
if (!icoBuf) fail("favicon.ico", "없음");
else {
  const count = icoBuf.readUInt16LE(4);
  const icoSizes = [];
  for (let i = 0; i < count; i++) icoSizes.push(icoBuf.readUInt8(6 + 16 * i));
  const want = [16, 32, 48];
  want.every((s) => icoSizes.includes(s))
    ? ok(`favicon.ico = ${icoSizes.join("/")}px ${count}종`)
    : fail("favicon.ico 크기", icoSizes.join(","));
}
for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192]]) {
  const info = await pngInfo(file);
  info && info.w === size && info.h === size ? ok(`${file} = ${size}×${size}`) : fail(file, info ? `${info.w}×${info.h}` : "없음/PNG 아님");
}
const ogInfo = await pngInfo("og.png");
ogInfo && ogInfo.w === 1200 && ogInfo.h === 630 ? ok("og.png = 1200×630") : fail("og.png", ogInfo ? `${ogInfo.w}×${ogInfo.h}` : "없음/PNG 아님");

for (const [name, re] of [
  ["icon favicon.ico", /<link rel="icon" href="favicon\.ico"/],
  ["icon favicon.svg", /<link rel="icon" href="favicon\.svg" type="image\/svg\+xml"/],
  ["apple-touch-icon", /<link rel="apple-touch-icon" href="apple-touch-icon\.png"/],
  ["og:image 절대 URL", /<meta property="og:image" content="https:\/\/[^"]+\/og\.png">/],
  ["og:image:width", /<meta property="og:image:width" content="1200">/],
  ["og:image:height", /<meta property="og:image:height" content="630">/],
  ["twitter:card", /<meta name="twitter:card" content="summary_large_image">/],
  ["twitter:image", /<meta name="twitter:image" content="https:\/\/[^"]+\/og\.png">/],
]) {
  re.test(indexHtml) ? ok(`메타 ${name}`) : fail("메타 태그", name);
}

/* ---------- 6. 외부 의존성 0 ---------- */
const UMAMI_URL = "https://umami-gray-mu.vercel.app/script.js";
const externalRefs = [...indexHtml.matchAll(/<(script|link|img)[^>]+(?:src|href)="([^"]+)"/g)]
  .filter((m) => !/^<link rel="canonical"/.test(m[0])) // canonical은 불러오는 리소스가 아님
  .map((m) => m[2])
  .filter((u) => /^(https?:)?\/\//.test(u) && !u.includes(UMAMI_URL));
externalRefs.length === 0 ? ok("외부 스크립트/스타일/이미지 0 (canonical·Umami 제외)") : fail("외부 리소스", externalRefs.join(", "));
if (/@import\s+url\(/.test(await readFile(join(PUBLIC, "styles.css"), "utf8").catch(() => ""))) fail("CSS @import", "외부 폰트 등");
else ok("CSS @import 없음");
if (/fetch\(\s*["']https?:/.test(appJs)) fail("절대 URL fetch", "app.js");
else ok("fetch는 상대 경로만");

/* ---------- 7. 개인정보 0 ---------- */
const FORBIDDEN = [
  "Kyoyoung", "kyoyoung", "chukycheese", "chu.kyoyoung", "수지", "용인", "yongin",
  "@gmail", "@naver", "9478"
];
const PHONE_RE = /01[016789][-.\s]\d{3,4}[-.\s]\d{4}/;
const files = await walk(PUBLIC);
const leaks = [];
for (const f of files) {
  if (![".html", ".js", ".css", ".json", ".svg", ".txt", ".geojson", ".csv"].includes(extname(f))) continue;
  const text = await readFile(f, "utf8");
  /* 정식 도메인 kult.chukycheese.dev는 공식 URL(#60)이므로 스캔에서 제외 — 도메인 밖 사용자명 노출은 계속 잡는다. */
  const scanned = text.replaceAll("chukycheese.dev", "");
  for (const needle of FORBIDDEN) {
    if (scanned.includes(needle)) leaks.push(`${f.replace(ROOT + "/", "")} ← ${needle}`);
  }
  if (PHONE_RE.test(scanned)) leaks.push(`${f.replace(ROOT + "/", "")} ← 전화번호 패턴`);
}
leaks.length === 0 ? ok(`개인정보 문자열 0 (public/ ${files.length}개 파일)`) : fail("개인정보 노출", leaks.join(" | "));

/* ---------- 8. 접근성·구조 기초 ---------- */
for (const id of ["tab-lineage", "tab-archive", "tab-fronts", "tab-map", "tab-rulings", "tab-tactics", "tab-quiz", "view-lineage", "view-archive", "view-fronts", "view-map", "view-rulings", "view-tactics", "view-quiz", "detail", "lineage-map", "kmap", "kmap-list", "export-box", "sym-grid", "symbol-section", "front-grid", "fq", "ff-org", "ff-field", "ff-link", "ff-channel", "front-channels", "front-count", "front-legend", "front-notes", "quiz-body", "quiz-actions", "quiz-n", "quiz-total", "quiz-score", "quiz-bar", "quiz-sub", "stat-signals", "panel-quiz", "panel-scenario", "mode-quiz", "mode-scenario", "scenario-pick", "scenario-grid", "scenario-shell", "scenario-body", "scenario-actions", "scenario-step", "scenario-total", "scenario-bar", "scenario-flags", "scenario-sub", "scenario-notes"]) {
  if (!indexHtml.includes(`id="${id}"`)) fail("필수 요소 id", id);
}
ok("필수 탭·뷰·다이얼로그 id 존재");
if ((indexHtml.match(/role="tab"/g) || []).length === 7) ok("탭 role 7개");
else fail("탭 role", String((indexHtml.match(/role="tab"/g) || []).length));
if (!/data\/front-groups\.json/.test(appJs)) fail("앱 도감 데이터 로드", "front-groups.json");
else ok("앱이 도감 데이터를 불러옴");
if (!/<html lang="ko">/.test(indexHtml)) fail("html lang", "ko 아님");
else ok('html lang="ko"');

/* ---------- 9. 사건 상태·연대 표기 정합성 ---------- */
if (indexHtml.includes('value="first"')) ok("법원 기록 필터에 '1심 선고' 단계 존재");
else fail("법원 기록 필터", "1심 선고(first) 단계 누락");
const ledeYear = (indexHtml.match(/(\d{4})년대 신비주의/g) || []).map((m) => m.slice(0, 4));
const firstNode = (lineage?.nodes || []).filter((n) => (n.year || "").startsWith("19")).sort((a, b) => String(a.year).localeCompare(String(b.year)))[0];
if (ledeYear.length && ledeYear.every((y) => y === "1910") && firstNode && String(firstNode.year).startsWith("1910")) {
  ok(`연대 표기 일치 — 메타·lede ${ledeYear[0]}년대 = 계보 첫 노드 ${firstNode.label} (${firstNode.year})`);
} else {
  fail("연대 표기 불일치", `메타·lede ${ledeYear.join(",") || "없음"} · 계보 첫 노드 ${firstNode ? firstNode.year : "없음 "}`);
}
const mysticStream = (lineage?.streams || []).find((s) => s.id === "mystic");
if (mysticStream && !/1930년대/.test(mysticStream.name)) ok(`흐름 이름 연대 표기 — ${mysticStream.name}`);
else fail("흐름 이름 연대 표기", mysticStream ? mysticStream.name : "mystic 흐름 없음");

/* ---------- 10. 검색 기본기 — canonical·OG·manifest·404 ---------- */
const canonicalLinks = [...indexHtml.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
canonicalLinks.length === 1 ? ok("canonical 1개") : fail("canonical 개수", `${canonicalLinks.length}개 (1개여야 함)`);
const canonical = canonicalLinks[0] || "";
const SITE_ORIGIN = "https://kult.chukycheese.dev";
new RegExp(`^${SITE_ORIGIN.replaceAll(".", "\\.")}/$`).test(canonical)
  ? ok(`canonical = ${canonical}`)
  : fail("canonical URL", canonical || "없음 — 절대 URL·루트(끝 슬래시)여야 함");
const ogUrl = (indexHtml.match(/<meta property="og:url" content="([^"]+)">/) || [])[1] || "";
ogUrl && ogUrl === canonical ? ok("og:url == canonical") : fail("og:url", ogUrl ? `${ogUrl} ≠ ${canonical}` : "없음");
for (const [name, re, want] of [
  ["og:site_name", /<meta property="og:site_name" content="([^"]+)">/, "kult-archive"],
  ["og:locale", /<meta property="og:locale" content="([^"]+)">/, "ko_KR"],
  ["twitter:title", /<meta name="twitter:title" content="([^"]+)">/, null],
  ["twitter:description", /<meta name="twitter:description" content="([^"]+)">/, null],
]) {
  const v = (indexHtml.match(re) || [])[1] || "";
  const pass = want ? v === want : v.length > 10;
  pass ? ok(`메타 ${name} — ${v.slice(0, 42)}${v.length > 42 ? "…" : ""}`) : fail("메타 태그", `${name} ${v ? `값 ${v}` : "없음"}`);
}
const robotsMeta = (indexHtml.match(/<meta name="robots" content="([^"]+)">/) || [])[1] || "";
/\bindex\b/.test(robotsMeta) && /\bfollow\b/.test(robotsMeta) && robotsMeta.includes("max-image-preview:large")
  ? ok(`robots — ${robotsMeta}`)
  : fail("robots 메타", robotsMeta || "없음 (index,follow,max-image-preview:large 필요)");
const desc = (indexHtml.match(/<meta name="description" content="([^"]+)">/) || [])[1] || "";
const descLen = [...desc].length;
descLen >= 60 && descLen <= 80
  ? ok(`description ${descLen}자 (60~80 — 네이버 권장)`)
  : fail("description 길이", `${descLen}자 — 60~80자로 다시 써야 함 (네이버 서치어드바이저 권장)`);
if (desc.startsWith("국내 사이비·이단")) ok("description 앞부분에 식별어 배치");
else fail("description 앞부분", desc.slice(0, 30));
if (/\d+\s*곳/.test(desc)) fail("description 고정 수치", `${desc} — 수록 수는 바뀌므로 설명에 넣지 않는다`);
else ok("description 에 고정 수치(곳) 없음");

const manifestHref = (indexHtml.match(/<link rel="manifest" href="([^"]+)">/) || [])[1] || "";
manifestHref ? ok(`manifest 링크 — ${manifestHref}`) : fail("manifest 링크", "index.html에 없음");
const manifestRaw = await readFile(join(PUBLIC, "manifest.webmanifest"), "utf8").catch(() => "");
let manifest = null;
try {
  manifest = manifestRaw ? JSON.parse(manifestRaw) : null;
} catch (e) {
  fail("manifest JSON", e.message);
}
if (!manifestRaw) fail("manifest.webmanifest", "파일 없음");
else if (manifest) {
  for (const [field, want] of [
    ["name", null], ["short_name", null], ["start_url", "/"], ["scope", "/"],
    ["display", "standalone"], ["background_color", "#0a0c10"], ["theme_color", "#0a0c10"],
  ]) {
    const v = manifest[field] || "";
    const pass = want ? v === want : typeof v === "string" && v.length > 0;
    pass ? ok(`manifest ${field}`) : fail("manifest 필드", `${field} ${v ? `값 ${v}` : "없음"}`);
  }
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  icons.length >= 3 ? ok(`manifest icons ${icons.length}개`) : fail("manifest icons", `${icons.length}개`);
  const iconPngSizes = new Set();
  let hasSvg = false;
  for (const icon of icons) {
    const src = String(icon.src || "");
    if (!src) { fail("manifest icon src", "빈 값"); continue; }
    if (src === "og.png") { fail("manifest icon", "og.png를 아이콘으로 쓰면 안 됨"); continue; }
    const st = await stat(join(PUBLIC, src)).catch(() => null);
    if (!st || !st.isFile()) { fail("manifest icon 파일", `${src} 없음`); continue; }
    if (icon.type === "image/svg+xml") {
      hasSvg = true;
      icon.sizes === "any" ? ok(`manifest icon ${src} (any)`) : fail("manifest icon sizes", `${src} — svg는 any`);
      continue;
    }
    const info = await pngInfo(src);
    if (!info) { fail("manifest icon PNG", `${src} PNG 아님/없음`); continue; }
    const declared = String(icon.sizes || "").split(/\s+/)[0];
    const [dw, dh] = declared.split("x").map(Number);
    if (dw === info.w && dh === info.h) {
      iconPngSizes.add(`${info.w}`);
      ok(`manifest icon ${src} = ${info.w}×${info.h}`);
    } else {
      fail("manifest icon 크기", `${src} 선언 ${declared} ≠ 실제 ${info.w}×${info.h}`);
    }
  }
  iconPngSizes.has("192") && iconPngSizes.has("512") && iconPngSizes.has("180")
    ? ok("manifest PNG 아이콘 180·192·512 존재")
    : fail("manifest 아이콘 크기 세트", [...iconPngSizes].join(","));
  hasSvg ? ok("manifest SVG 아이콘 포함") : fail("manifest icon", "favicon.svg 없음");
}

const notFoundHtml = await readFile(join(PUBLIC, "404.html"), "utf8").catch(() => "");
if (!notFoundHtml) fail("404.html", "파일 없음");
else {
  /<meta name="robots" content="noindex/.test(notFoundHtml) ? ok("404.html noindex") : fail("404.html", "noindex 메타 없음");
  const nfLinks = [...notFoundHtml.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]);
  for (const need of ["/", "/#archive", "/#lineage"]) {
    nfLinks.includes(need) ? ok(`404.html 링크 ${need}`) : fail("404.html 링크", `${need} 없음`);
  }
  nfLinks.every((h) => h.startsWith("/")) ? ok("404.html 링크는 모두 절대 경로") : fail("404.html 링크", nfLinks.filter((h) => !h.startsWith("/")).join(", "));
  notFoundHtml.includes("페이지를 찾을 수 없습니다") ? ok("404.html 본문 문구") : fail("404.html 본문", "'페이지를 찾을 수 없습니다' 없음");
  /<link rel="stylesheet" href="\/styles\.css">/.test(notFoundHtml) ? ok("404.html 공용 CSS") : fail("404.html CSS", "/styles.css 아님");
  const nfUmami = `<script defer src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"></script>`;
  notFoundHtml.includes(nfUmami) ? ok("404.html Umami 스크립트 (첫 화면과 동일)") : fail("404.html Umami", "첫 화면과 같은 Umami 스크립트 없음");
  indexHtml.includes(nfUmami) ? ok("첫 화면 Umami 스크립트 존재") : fail("첫 화면 Umami", "404.html과 같은 스크립트 태그 없음");
  const nfLabel = `${orgs?.updated?.slice(0, 4)}. ${Number(orgs?.updated?.slice(5, 7))}. ${Number(orgs?.updated?.slice(8, 10))}.`;
  const nfUpdatedMarker = `<!-- updated:start -->${nfLabel}<!-- updated:end -->`;
  notFoundHtml.split(nfUpdatedMarker).length - 1 === 1
    ? ok("404.html: 기록 기준일이 데이터 updated로 치환됨")
    : fail("404.html 날짜", "updated 마커가 없거나 데이터 기준일과 다름");
}
/* 낡은 '외부 스크립트 없음' 문구 금지 — Umami(쿠키 없는 방문 통계)를 쓰므로 부정확하다 */
{
  const wordingTargets = [["public/index.html", indexHtml], ["public/404.html", notFoundHtml]];
  const readme = await readFile(join(ROOT, "README.md"), "utf8").catch(() => "");
  wordingTargets.push(["README.md", readme]);
  for (const f of await walk(join(PUBLIC, "org"))) {
    if (extname(f) === ".html") wordingTargets.push([f.replace(ROOT + "/", ""), await readFile(f, "utf8")]);
  }
  const stale = wordingTargets.filter(([, t]) => t.includes("외부 스크립트 없음") || t.includes("외부 스크립트·폰트")).map(([n]) => n);
  stale.length === 0
    ? ok(`낡은 '외부 스크립트 없음' 문구 0 (${wordingTargets.length}개 문서)`)
    : fail("낡은 외부 스크립트 문구", stale.slice(0, 6).join(", "));
  const footerWording = "쿠키 없는 Umami 방문 통계";
  [["public/index.html", indexHtml], ["public/404.html", notFoundHtml]].every(([, t]) => t.includes(footerWording))
    ? ok("첫 화면·404 푸터: 쿠키 없는 Umami 방문 통계 명시")
    : fail("푸터 문구", `'${footerWording}' 없음`);
}
/* Cloudflare Workers 보안 헤더 — public/_headers */
{
  const headersRaw = await readFile(join(PUBLIC, "_headers"), "utf8").catch(() => "");
  if (!headersRaw) fail("public/_headers", "파일 없음");
  else {
    /^\/\*\s*$/m.test(headersRaw) ? ok("_headers: 전역 규칙 /*") : fail("_headers", "/* 규칙 없음");
    const hv = (name) => (headersRaw.match(new RegExp(`^\\s+${name}:\\s*(.+)$`, "mi")) || [])[1]?.trim() || "";
    hv("X-Content-Type-Options") === "nosniff" ? ok("_headers X-Content-Type-Options: nosniff") : fail("_headers", "X-Content-Type-Options: nosniff 없음");
    hv("X-Frame-Options") === "DENY" ? ok("_headers X-Frame-Options: DENY") : fail("_headers", "X-Frame-Options: DENY 없음");
    hv("Referrer-Policy") === "strict-origin-when-cross-origin" ? ok("_headers Referrer-Policy") : fail("_headers", "Referrer-Policy: strict-origin-when-cross-origin 없음");
    hv("Permissions-Policy") ? ok("_headers Permissions-Policy") : fail("_headers", "Permissions-Policy 없음");
    const csp = hv("Content-Security-Policy");
    const dir = (n) => (csp.split(";").map((x) => x.trim()).find((x) => x.startsWith(n + " ")) || "").split(/\s+/).slice(1);
    const UMAMI_ORIGIN = "https://umami-gray-mu.vercel.app";
    if (!csp) fail("_headers CSP", "Content-Security-Policy 없음");
    else {
      dir("default-src").join(" ") === "'self'" ? ok("CSP default-src 'self'") : fail("CSP default-src", dir("default-src").join(" "));
      dir("script-src").sort().join(" ") === ["'self'", UMAMI_ORIGIN].sort().join(" ") ? ok("CSP script-src 'self' + Umami") : fail("CSP script-src", dir("script-src").join(" "));
      dir("connect-src").sort().join(" ") === ["'self'", UMAMI_ORIGIN].sort().join(" ") ? ok("CSP connect-src 'self' + Umami") : fail("CSP connect-src", dir("connect-src").join(" "));
      dir("style-src").includes("'self'") && dir("style-src").includes("'unsafe-inline'") ? ok("CSP style-src 'self' 'unsafe-inline'") : fail("CSP style-src", dir("style-src").join(" "));
      /'unsafe-inline'|'unsafe-eval'/.test(dir("script-src").join(" ")) ? fail("CSP script-src", "unsafe-inline/eval 금지") : ok("CSP script-src: unsafe-inline/eval 없음");
      dir("object-src").join(" ") === "'none'" && dir("frame-ancestors").join(" ") === "'none'" ? ok("CSP object-src·frame-ancestors 'none'") : fail("CSP", "object-src/frame-ancestors 'none' 아님");
    }
  }
}
if (/"not_found_handling"\s*:\s*"404-page"/.test(wranglerRaw)) ok('wrangler not_found_handling = "404-page"');
else fail("wrangler not_found_handling", "404-page 아님");
if (/"single-page-application"/.test(wranglerRaw)) fail("wrangler not_found_handling", "single-page-application은 소프트 404를 만든다");
else ok("wrangler 소프트 404 설정 없음");
if (/"directory"\s*:\s*"\.\/public"/.test(wranglerRaw)) ok("wrangler assets.directory = ./public");
else fail("wrangler assets.directory", "./public 아님");

/* ---------- 11. 단체 정적 페이지 — /org/<id>/ ---------- */
const STATIC_DISCLAIMER = "교단의 신학적 판단이며 법적 유죄 판단이 아니다.";
const dataOrgs = orgs?.orgs || [];
const dataIds = dataOrgs.map((o) => o.id);
const orgRoot = join(PUBLIC, "org");
const orgEntries = await readdir(orgRoot, { withFileTypes: true }).catch(() => []);
const orgDirs = orgEntries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
const strayFiles = orgEntries.filter((e) => !e.isDirectory()).map((e) => e.name);

orgDirs.length === dataIds.length
  ? ok(`단체 정적 페이지 ${orgDirs.length}개 (데이터 ${dataIds.length}곳과 일치)`)
  : fail("정적 페이지 수", `${orgDirs.length}개 ≠ 데이터 ${dataIds.length}곳`);
const missingDirs = dataIds.filter((id) => !orgDirs.includes(id));
missingDirs.length === 0 ? ok("모든 단체에 정적 페이지 있음 (누락 0)") : fail("정적 페이지 누락", missingDirs.join(", "));
const extraDirs = orgDirs.filter((id) => !dataIds.includes(id));
extraDirs.length === 0
  ? ok("데이터에 없는 정적 페이지 0 (억지 페이지·얇은 페이지 없음)")
  : fail("정적 페이지 과잉", `${extraDirs.join(", ")} — 데이터에 없는 단체 페이지는 만들지 않는다`);
strayFiles.length === 0 ? ok("public/org 에 디렉터리 외 파일 0") : fail("public/org 파일", strayFiles.join(", "));

const pageTitles = new Map();
const pageCanonicals = new Map();
const pageDescs = new Map();
const pageErrors = [];
for (const item of dataOrgs) {
  const id = item.id;
  const rel = `public/org/${id}/index.html`;
  const html = await readFile(join(PUBLIC, "org", id, "index.html"), "utf8").catch(() => "");
  if (!html) { fail(`정적 페이지 ${rel}`, "파일 없음/읽기 실패"); continue; }
  const short = item.short || item.name;
  const wantTitle = `${short} — 국내 사이비·이단 계보 아카이브`;
  const wantCanonical = `${SITE_ORIGIN}/org/${id}/`;

  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  if (title === wantTitle) { if (pageTitles.has(title)) pageErrors.push(`title 중복 ${id}`); pageTitles.set(title, id); }
  else pageErrors.push(`title ${id}: ${title}`);

  const canon = [...html.matchAll(/<link rel="canonical" href="([^"]+)">/g)].map((m) => m[1]);
  const ogUrl = (html.match(/<meta property="og:url" content="([^"]+)">/) || [])[1] || "";
  if (canon.length !== 1) pageErrors.push(`canonical ${id}: ${canon.length}개`);
  else if (canon[0] !== wantCanonical) pageErrors.push(`canonical ${id}: ${canon[0]}`);
  else if (pageCanonicals.has(canon[0])) pageErrors.push(`canonical 중복 ${id}`);
  else pageCanonicals.set(canon[0], id);
  if (ogUrl !== wantCanonical) pageErrors.push(`og:url ${id}: ${ogUrl || "없음"}`);

  const desc2 = (html.match(/<meta name="description" content="([^"]+)">/) || [])[1] || "";
  const descLen2 = [...desc2].length;
  if (descLen2 < 60 || descLen2 > 160) pageErrors.push(`description 길이 ${id}: ${descLen2}자`);
  if (!desc2.includes(STATIC_DISCLAIMER)) pageErrors.push(`description 고지 문장 ${id}`);
  if (pageDescs.has(desc2)) pageErrors.push(`description 중복 ${id} = ${pageDescs.get(desc2)}`);
  else pageDescs.set(desc2, id);

  if (!/<html lang="ko">/.test(html)) pageErrors.push(`lang ${id}`);
  if (!/<h1>[^<]*<\/h1>/.test(html)) pageErrors.push(`h1 ${id}`);
  else if (!html.includes(`<h1>${escHtml(item.name)}</h1>`)) pageErrors.push(`h1 정식명 ${id}`);
  if (!/<meta property="og:type" content="article">/.test(html)) pageErrors.push(`og:type ${id}`);
  if (!/<meta property="og:site_name" content="kult-archive">/.test(html)) pageErrors.push(`og:site_name ${id}`);
  if (!new RegExp(`<meta property="og:image" content="${SITE_ORIGIN.replaceAll(".", "\\.")}/og\\.png">`).test(html)) pageErrors.push(`og:image ${id}`);
  if (!/<meta name="robots" content="index,follow/.test(html)) pageErrors.push(`robots ${id}`);

  /* 본문이 데이터에서 나왔는지 — 요약 첫 문장·사건 수·출처 수로 대조한다(생성물 동기 검사). */
  const firstSentence = String(item.summary || "").trim().match(/^[\s\S]*?[.!?](?=\s|$)/);
  const firstText = (firstSentence ? firstSentence[0] : "").trim();
  if (firstText && !html.includes(escHtml(firstText))) pageErrors.push(`정의 문장 ${id}`);
  if (firstText && !html.includes('<p class="org-def">')) pageErrors.push(`정의 블록 ${id}`);
  const caseRows = (html.match(/data-label="사건"/g) || []).length;
  const wantCases = (item.cases || []).length;
  if (wantCases && caseRows !== wantCases) pageErrors.push(`사건 표 ${id}: ${caseRows}행 ≠ ${wantCases}건`);
  const sourceRows = (html.match(/<li><span class="outlet">/g) || []).length;
  if (sourceRows !== (item.sources || []).length) pageErrors.push(`출처 목록 ${id}: ${sourceRows}건 ≠ ${(item.sources || []).length}건`);
  const denomRows = (html.match(/data-label="수위"/g) || []).length;
  const wantDenom = (item.denomRulings || []).length + (item.churchRulings || []).length;
  if (wantDenom && denomRows !== wantDenom) pageErrors.push(`결의 표 ${id}: ${denomRows}행 ≠ ${wantDenom}건`);

  /* 내부 링크 — 홈·아카이브로 돌아갈 수 있고, 모든 href는 절대 경로/외부 URL/앵커뿐이다. */
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  if (!hrefs.includes("/")) pageErrors.push(`홈 링크 ${id}`);
  if (!hrefs.includes("/#archive")) pageErrors.push(`아카이브 링크 ${id}`);
  const relative = hrefs.filter((h) => !/^(https?:|\/|#|mailto:)/.test(h));
  if (relative.length) pageErrors.push(`상대 경로 링크 ${id}: ${relative.slice(0, 3).join(", ")}`);
  const otherOrgs = hrefs.filter((h) => /^\/org\/[^/]+\/$/.test(h) && h !== `/org/${id}/`);
  const streamPeers = dataOrgs.filter((o) => o.stream === item.stream && o.id !== id).length;
  if (streamPeers && otherOrgs.length === 0) pageErrors.push(`같은 흐름 내부 링크 ${id}`);

  /* 외부 리소스 0 · 스크립트 0 (Umami 허용) */
  const UMAMI_URL = "https://umami-gray-mu.vercel.app/script.js";
  const extRes = [...html.matchAll(/<(?:link|img)[^>]+(?:href|src)="(https?:)?\/\/[^"]+"/g)]
    .filter((m) => !/<link rel="canonical"/.test(m[0]))
    .filter((m) => !m[0].includes(UMAMI_URL));
  if (extRes.length) pageErrors.push(`외부 리소스 ${id}: ${extRes[0][0].slice(0, 60)}`);
  if (/<script/i.test(html
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
    .replace(new RegExp(`<script defer src="${UMAMI_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"><\\/script>`, "i")))) {
    pageErrors.push(`스크립트 ${id}`);
  }
  if (!/<link rel="stylesheet" href="\/org\.css">/.test(html)) pageErrors.push(`org.css ${id}`);
}
if (pageErrors.length) fail("단체 정적 페이지 내용", pageErrors.slice(0, 6).join(" | ") + (pageErrors.length > 6 ? ` … ${pageErrors.length}건` : ""));
else ok(`${dataOrgs.length}개 정적 페이지 내용 — title·description·canonical 고유, 본문·표·출처 데이터 일치, 내부 링크 절대 경로`);

const indexBlockStart = indexHtml.indexOf("<!-- org-index:start -->");
const blockStart = indexBlockStart;
const blockEnd = indexHtml.indexOf("<!-- org-index:end -->");
if (blockStart === -1 || blockEnd === -1) fail("org-index 블록", "index.html에 마커 없음");
else if (indexHtml.indexOf("<!-- org-index:start -->", blockStart + 1) !== -1) fail("org-index 블록", "마커 중복");
else {
  ok("org-index 블록 마커 1쌍");
  const block = indexHtml.slice(blockStart, blockEnd);
  const blockIds = [...block.matchAll(/href="\/org\/([a-z0-9-]+)\//g)].map((m) => m[1]);
  if (blockIds.length === dataIds.length) ok(`첫 화면 단체 전체 목록 ${blockIds.length}개 링크`);
  else fail("첫 화면 목록 링크 수", `${blockIds.length}개 ≠ ${dataIds.length}곳`);
  const dupBlock = blockIds.filter((x, i) => blockIds.indexOf(x) !== i);
  dupBlock.length === 0 ? ok("첫 화면 목록 중복 링크 0") : fail("첫 화면 목록 중복", dupBlock.join(", "));
  const notLinked = dataIds.filter((id) => !blockIds.includes(id));
  notLinked.length === 0 ? ok(`${dataIds.length}곳 모두 첫 화면에서 링크됨`) : fail("첫 화면 목록 누락", notLinked.join(", "));
  const labelMiss = dataOrgs.filter((o) => !block.includes(`<span class="nm">${escHtml(o.short || o.name)}</span>`)).map((o) => o.id);
  labelMiss.length === 0 ? ok("목록 링크에 단체 짧은 이름 표시") : fail("목록 링크 이름", labelMiss.slice(0, 4).join(", "));
}

/* 스크립트 없이도 단체 페이지로 갈 수 있는 noscript 목록 */
const nsStart = indexHtml.indexOf("<!-- org-index-noscript:start -->");
const nsEnd = indexHtml.indexOf("<!-- org-index-noscript:end -->");
if (nsStart === -1 || nsEnd === -1 || nsEnd < nsStart) fail("noscript 목록", "index.html에 마커 없음");
else {
  const nsBlock = indexHtml.slice(nsStart, nsEnd);
  const nsIds = [...nsBlock.matchAll(/href="\/org\/([a-z0-9-]+)\//g)].map((m) => m[1]);
  nsIds.length === dataIds.length ? ok(`noscript 단체 목록 ${nsIds.length}개 링크`) : fail("noscript 목록 수", `${nsIds.length}개`);
  dataIds.every((id) => nsIds.includes(id)) ? ok(`noscript 목록에 ${dataIds.length}곳 모두`) : fail("noscript 목록 누락", dataIds.filter((id) => !nsIds.includes(id)).join(","));
}

/* 카드가 정적 URL 링크인지 — app.js cardHtml */
if (/class="card" href="\/org\/' \+ esc\(item\.id\) \+ '\/"/.test(appJs)) ok("단체 카드는 /org/<id>/ 링크 (앵커)");
else fail("단체 카드 링크", "app.js cardHtml이 <a href=\"/org/<id>/\"> 가 아님");
if (/role="button" data-org=/.test(appJs)) fail("카드 role", "카드가 아직 role=button");
else ok("카드 role=button 제거");

/* sitemap.xml */
const sitemap = await readFile(join(PUBLIC, "sitemap.xml"), "utf8").catch(() => "");
if (!sitemap) fail("sitemap.xml", "파일 없음");
else {
  /^<\?xml version="1\.0" encoding="UTF-8"\?>/.test(sitemap) ? ok("sitemap XML 선언") : fail("sitemap 선언", "XML 선언 없음");
  /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/.test(sitemap)
    ? ok("sitemap 네임스페이스") : fail("sitemap 네임스페이스", "표준 아님");
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  locs.length === dataIds.length + 1 ? ok(`sitemap URL ${locs.length}개 (홈 + 단체 ${dataIds.length})`) : fail("sitemap URL 수", `${locs.length}개`);
  const wantLocs = [`${SITE_ORIGIN}/`, ...dataIds.map((id) => `${SITE_ORIGIN}/org/${id}/`)];
  const missingLocs = wantLocs.filter((u) => !locs.includes(u));
  const extraLocs = locs.filter((u) => !wantLocs.includes(u));
  missingLocs.length === 0 && extraLocs.length === 0
    ? ok(`sitemap URL = 홈 + 단체 ${dataIds.length}곳 (해시 뷰 없음)`)
    : fail("sitemap URL", `누락 ${missingLocs.slice(0, 2).join(",")} / 과잉 ${extraLocs.slice(0, 2).join(",")}`);
  const lastmods = [...new Set([...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]))];
  lastmods.length === 1 && lastmods[0] === orgs?.updated
    ? ok(`sitemap lastmod = 데이터 기준일 ${lastmods[0]}`)
    : fail("sitemap lastmod", lastmods.join(",") || "없음");
}
const robotsTxt = await readFile(join(PUBLIC, "robots.txt"), "utf8").catch(() => "");
const robotsSitemap = (robotsTxt.match(/^Sitemap:\s*(\S+)\s*$/m) || [])[1] || "";
robotsSitemap === `${SITE_ORIGIN}/sitemap.xml` ? ok("robots.txt Sitemap 줄") : fail("robots.txt Sitemap", robotsSitemap || "없음");
if (/Disallow:\s*\/org/.test(robotsTxt)) fail("robots.txt Disallow", "/org 차단은 색인 목적과 어긋남");
else ok("robots.txt 가 /org 를 막지 않음");

/* ---------- 12. 구조화 데이터 — JSON-LD (이슈 #21) ---------- */
const LD_RE = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
const ldBlocksOf = (html) => [...String(html || "").matchAll(LD_RE)].map((m) => {
  try { return JSON.parse(m[1]); } catch (e) { return { __error: e.message }; }
});
/* FAQPage는 CKCZ-145로 단체 페이지에만 허용한다(첫 화면·다른 타입 금지 유지). */
const LD_BANNED = ["LocalBusiness", "Article", "NewsArticle", "HowTo"];
const LD_CASE_TERMS = /(판결|기소|구속|유죄|무죄|사건|소송|폭행|감금|수사|재판|피소|고소|처벌|징역|벌금|배상|영장|압수수색)/;
const LD_DISCLAIMER = "교단의 신학적 판단이며 법적 유죄 판단이 아니다.";
const ldCanonical = (id) => `${SITE_ORIGIN}/org/${id}/`;
const indexMetaDescription = (indexHtml.match(/<meta name="description" content="([^"]+)">/) || [])[1] || "";
const symById = new Map((symbols?.symbols || []).map((s) => [s.orgId, s]));

const indexLd = ldBlocksOf(indexHtml);
const indexLdBad = indexLd.filter((n) => n.__error || !n["@context"] || !n["@type"]);
indexLdBad.length === 0 && indexLd.length === 4
  ? ok(`첫 화면 JSON-LD ${indexLd.length}블록 — JSON 파싱·@context·@type 정상`)
  : fail("첫 화면 JSON-LD", `${indexLd.length}블록 중 오류 ${indexLdBad.length}건`);
const indexLdByType = Object.fromEntries(indexLd.filter((n) => n["@type"]).map((n) => [n["@type"], n]));

const ldSite = indexLdByType.WebSite;
ldSite && ldSite.name === "kult-archive" && ldSite.url === `${SITE_ORIGIN}/` && ldSite.inLanguage === "ko"
  && ldSite["@id"] === `${SITE_ORIGIN}/#website` && ldSite.publisher?.["@id"] === `${SITE_ORIGIN}/#publisher`
  ? ok("WebSite — name·url·inLanguage·@id·publisher")
  : fail("WebSite 노드", JSON.stringify(ldSite || null));
ldSite && ldSite.description === indexMetaDescription && indexMetaDescription
  ? ok("WebSite.description = 첫 화면 meta description")
  : fail("WebSite.description", "meta description과 다름");

const ldList = indexLdByType.ItemList;
const ldItems = (ldList?.itemListElement || []);
const ldItemUrls = ldItems.map((i) => i.url);
const ldWantUrls = dataIds.map(ldCanonical);
ldItems.length === dataIds.length && ldWantUrls.every((u) => ldItemUrls.includes(u)) && !ldItemUrls.some((u) => !ldWantUrls.includes(u))
  ? ok(`ItemList — 단체 ${ldItems.length}곳 = /org/<id>/ URL`)
  : fail("ItemList 노드", `${ldItems.length}개 · 누락/과잉 ${ldWantUrls.filter((u) => !ldItemUrls.includes(u)).length}`);
ldItems.every((i, k) => i["@type"] === "ListItem" && i.position === k + 1 && i.name)
  ? ok("ItemList — ListItem position 연속·name 있음")
  : fail("ItemList ListItem", "position/name 불일치");

const ldDataSet = indexLdByType.Dataset;
const ldDist = (ldDataSet?.distribution || []);
ldDataSet && ldDataSet.license === "https://creativecommons.org/licenses/by/4.0/" && ldDataSet.spatialCoverage === "대한민국"
  && ldDataSet.dateModified === orgs?.updated && ldDataSet.isAccessibleForFree === true
  ? ok("Dataset — license CC BY 4.0·spatialCoverage·dateModified·isAccessibleForFree")
  : fail("Dataset 노드", JSON.stringify(ldDataSet || null).slice(0, 160));
const ldDistWant = ["locations.geojson", "locations.csv", "orgs.json"];
ldDist.length === 3 && ldDistWant.every((f) => ldDist.some((d) => d.name === f && d.contentUrl === `${SITE_ORIGIN}/data/${f}`))
  ? ok("Dataset distribution 3종 — locations.geojson·locations.csv·orgs.json")
  : fail("Dataset distribution", ldDist.map((d) => d.name).join(",") || "없음");
const ldDistFilesOk = ldDist.every((d) => d["@type"] === "DataDownload" && d.encodingFormat && (/^https:\/\/[^\s]+$/.test(d.contentUrl || "")));
ldDistFilesOk ? ok("Dataset distribution — DataDownload·encodingFormat·절대 URL") : fail("Dataset distribution 형식", "DataDownload/encodingFormat 누락");
const ldMissingFiles = [];
for (const f of ldDistWant) {
  const st = await stat(join(PUBLIC, "data", f)).catch(() => null);
  if (!st || !st.isFile()) ldMissingFiles.push(f);
}
ldMissingFiles.length === 0 ? ok("Dataset 파일 3종 실재 — data/locations.geojson·locations.csv·orgs.json") : fail("Dataset 파일", ldMissingFiles.join(", "));

const orgLdErrors = {
  blocks: [], name: [], aliases: [], founded: [], address: [], sameAs: [],
  orgDesc: [], webPage: [], breadcrumb: [], extraScript: [], anchors: [], banned: [], faq: [],
};
/* FAQPage 기대 문항 — 생성기와 같은 faqItemsOf로 센다(화면·스키마 단일 소스). */
const faqData = { symbols: symbols?.symbols || [], tactics: tbg?.groups || [] };
const faqWantById = new Map(dataOrgs.map((o) => [o.id, faqItemsOf(o, faqData)]));
const faqOrgCount = [...faqWantById.values()].filter((items) => items.length >= 2).length;
const unescHtml = (s) => String(s || "")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
let ldBlockCount = 0;
let ldAllText = "";
for (const item of dataOrgs) {
  const html = await readFile(join(PUBLIC, "org", item.id, "index.html"), "utf8").catch(() => "");
  const nodes = ldBlocksOf(html);
  ldBlockCount += nodes.length;
  ldAllText += JSON.stringify(nodes);
  const tag = item.id;
  const wantItems = faqWantById.get(tag) || [];
  const wantBlocks = wantItems.length >= 2 ? 4 : 3;
  if (nodes.length !== wantBlocks) { orgLdErrors.blocks.push(`${tag}:${nodes.length}`); continue; }
  if (nodes.some((n) => n.__error || !n["@context"] || !n["@type"])) { orgLdErrors.blocks.push(`${tag}:파싱`); continue; }
  const byType = Object.fromEntries(nodes.map((n) => [n["@type"], n]));
  const org2 = byType.Organization;
  const page = byType.WebPage;
  const crumb = byType.BreadcrumbList;
  if (!org2 || !page || !crumb) { orgLdErrors.blocks.push(`${tag}:타입`); continue; }
  const url = ldCanonical(tag);

  if (org2["@id"] !== `${url}#organization` || page["@id"] !== `${url}#webpage` || crumb["@id"] !== `${url}#breadcrumb`) orgLdErrors.anchors.push(tag);
  if (org2.url !== url || page.url !== url) orgLdErrors.anchors.push(`${tag}:url`);

  if (org2.name !== item.name) orgLdErrors.name.push(`${tag}`);
  const wantAliases = item.aliases || [];
  const gotAliases = org2.alternateName === undefined ? [] : (Array.isArray(org2.alternateName) ? org2.alternateName : [org2.alternateName]);
  if (JSON.stringify(gotAliases) !== JSON.stringify(wantAliases)) orgLdErrors.aliases.push(tag);

  const desc = String(org2.description || "");
  const descCore = desc.replace(` ${LD_DISCLAIMER}`, "").trim();
  if (!desc.endsWith(LD_DISCLAIMER) || LD_CASE_TERMS.test(descCore)) orgLdErrors.orgDesc.push(tag);

  const year = (String(item.founded || "").match(/^(\d{4})(?!\d)/) || [])[1];
  const fd = org2.foundingDate;
  if (fd === undefined) {
    if (year) orgLdErrors.founded.push(`${tag}:누락`);
  } else if (!/^\d{4}(-\d{2}-\d{2})?$/.test(fd) || !year || !fd.startsWith(year)) {
    orgLdErrors.founded.push(`${tag}:${fd}`);
  }

  if (item.hq) {
    if (org2.address?.["@type"] !== "PostalAddress" || org2.address.addressLocality !== item.hq) orgLdErrors.address.push(tag);
  } else if (org2.address) orgLdErrors.address.push(`${tag}:과잉`);

  const official = symById.get(tag)?.official?.url;
  if (official && !(org2.sameAs || []).includes(official)) orgLdErrors.sameAs.push(tag);

  const srcUrls = [...new Set((item.sources || []).map((s) => s.url))];
  const cite = page.citation || [];
  if (page.dateModified !== orgs?.updated || page.inLanguage !== "ko"
    || page.name !== `${item.short || item.name} — 국내 사이비·이단 계보 아카이브`
    || cite.length !== srcUrls.length || !srcUrls.every((u) => cite.includes(u))) orgLdErrors.webPage.push(tag);

  const items = crumb.itemListElement || [];
  if (items.length !== 3 || items[0]?.item !== `${SITE_ORIGIN}/` || items[1]?.item !== `${SITE_ORIGIN}/#archive`
    || items[2]?.item !== url || items[2]?.name !== (item.short || item.name)
    || !items.every((i, k) => i.position === k + 1 && i["@type"] === "ListItem")) orgLdErrors.breadcrumb.push(tag);

  /* FAQPage (CKCZ-145) — 문항 2개 이상인 단체만, 화면 FAQ 블록과 글자 그대로 일치해야 한다. */
  const faqNode = byType.FAQPage;
  if (wantItems.length >= 2) {
    const got = (faqNode?.mainEntity || []).map((e) => ({
      q: e.name || "", a: e.acceptedAnswer?.text || "",
    }));
    const faqSect = (html.match(/<section class="org-section org-faq"[\s\S]*?<\/section>/) || [""])[0];
    const visQ = [...faqSect.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => unescHtml(m[1]));
    const visA = [...faqSect.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map((m) => unescHtml(m[1].trim()));
    const wantPairs = wantItems.map((i) => [i.q, i.a]);
    if (!faqNode || faqNode["@id"] !== `${url}#faq` || faqNode.inLanguage !== "ko"
      || JSON.stringify(got.map((g) => [g.q, g.a])) !== JSON.stringify(wantPairs)
      || JSON.stringify(visQ) !== JSON.stringify(wantItems.map((i) => i.q))
      || JSON.stringify(visA) !== JSON.stringify(wantItems.map((i) => i.a))
      || got.some((g, k) => g.q !== wantItems[k]?.q || g.a !== wantItems[k]?.a)) {
      orgLdErrors.faq.push(tag);
    }
  } else if (faqNode) {
    orgLdErrors.faq.push(`${tag}:과잉`);
  }

  if (nodes.some((n) => LD_BANNED.includes(n["@type"]))) orgLdErrors.banned.push(tag);
  const UMAMI_SCRIPT = 'src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"';
  const withoutUmami = html.replace(LD_RE, "").replace(new RegExp(`<script defer ${UMAMI_SCRIPT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}><\\/script>`, "i"), "");
  if (/<script/i.test(withoutUmami)) orgLdErrors.extraScript.push(tag);
}

const ldSummary = [
  ["blocks", `단체 페이지 JSON-LD = 3블록 × ${dataOrgs.length}장 + FAQPage ${faqOrgCount}장 (${ldBlockCount}/${dataOrgs.length * 3 + faqOrgCount})`],
  ["faq", `FAQPage — 문항 2개 이상 단체 ${faqOrgCount}곳, 화면 FAQ와 본문 일치`],
  ["name", `Organization.name = 데이터 정식명 ${dataOrgs.length}/${dataOrgs.length}`],
  ["aliases", "Organization.alternateName = aliases (없으면 생략)"],
  ["founded", "foundingDate — 선두 연도와 일치·ISO(YYYY 또는 YYYY-MM-DD)·불명 생략"],
  ["address", "Organization.address — PostalAddress.addressLocality = hq"],
  ["sameAs", `Organization.sameAs — 표식 자료 공식 URL ${dataOrgs.length}/${dataOrgs.length}`],
  ["orgDesc", "Organization.description — 고지 문장 포함, 사건·판결 서술 없음"],
  ["webPage", "WebPage — dateModified=기준일·citation=출처 URL·inLanguage=ko"],
  ["breadcrumb", "BreadcrumbList — 홈 › 단체 아카이브 › 단체명 3단계"],
  ["anchors", "@id 앵커 — #organization·#webpage·#breadcrumb = 정본 URL"],
  ["banned", "금지 타입 0 (LocalBusiness·Article·NewsArticle·HowTo) — FAQPage는 단체 페이지만 허용"],
  ["extraScript", "정적 페이지 실행 스크립트 0 (JSON-LD·Umami 제외)"],
];
for (const [key, label] of ldSummary) {
  const list = orgLdErrors[key];
  if (list.length) fail(label, `${list.slice(0, 5).join(", ")}${list.length > 5 ? ` … ${list.length}건` : ""}`);
  else ok(label);
}

/* 금지 타입 문자열이 public/ 어디에도 없다 — LocalBusiness·HowTo·NewsArticle (FAQPage는 단체 페이지에만 허용) */
const bannedHits = [];
for (const f of await walk(PUBLIC)) {
  if (![".html", ".js", ".json", ".txt", ".xml"].includes(extname(f))) continue;
  const text = await readFile(f, "utf8");
  for (const t of ["LocalBusiness", "HowTo", "NewsArticle"]) {
    if (text.includes(t)) bannedHits.push(`${f.replace(ROOT + "/", "")} ← ${t}`);
  }
  /* FAQPage는 단체 정적 페이지(/org/<id>/index.html) 밖에서는 금지 — 첫 화면 포함 다른 파일에 있으면 실패 */
  if (text.includes('"@type": "FAQPage"') && !/(^|\/)org\/[^/]+\/index\.html$/.test(f.replace(ROOT + "/", ""))) {
    bannedHits.push(`${f.replace(ROOT + "/", "")} ← FAQPage(단체 페이지 밖)`);
  }
}
bannedHits.length === 0 ? ok("LocalBusiness·HowTo·NewsArticle 문자열 0 · FAQPage는 단체 페이지만 (public/ 전체)") : fail("금지 스키마 문자열", bannedHits.slice(0, 4).join(" | "));
if (/potentialAction|SearchAction/.test(indexHtml) || /potentialAction|SearchAction/.test(ldAllText)) {
  fail("SearchAction", "검색이 URL로 동작하지 않으므로 쓰지 않는다");
} else ok("potentialAction·SearchAction 0");

/* ---------- 13. AEO — llms.txt·AI 크롤러 정책·한 문장 정의·질문과 답 (이슈 #22) ---------- */
const LLMS_READ_NOTE = "'이단'은 해당 교단의 신학적 판단이며 법적 유죄 판단이 아니다. " +
  "형사 사건은 확정 판결과 재판 중을 구분했다. 인용 시 출처(kult-archive, CC BY 4.0)를 밝혀 주세요.";
const llmsTxt = await readFile(join(PUBLIC, "llms.txt"), "utf8").catch(() => "");
llmsTxt ? ok("llms.txt 존재") : fail("llms.txt", "없음");
llmsTxt.split("\n")[0] === "# kult-archive" ? ok("llms.txt 첫 줄 = '# kult-archive'") : fail("llms.txt 제목", llmsTxt.split("\n")[0] || "빈 파일");
["## 무엇이 있나", "## 데이터", "## 읽을 때", "## FAQ"].every((h) => llmsTxt.includes(h))
  ? ok("llms.txt 절 4개 — 무엇이 있나·데이터·FAQ·읽을 때")
  : fail("llms.txt 절", "무엇이 있나/데이터/FAQ/읽을 때 중 누락");
llmsTxt.includes("질문형 FAQ") && llmsTxt.includes("FAQPage")
  ? ok(`llms.txt FAQ 절 — 질문형 FAQ ${faqOrgCount}곳 안내`)
  : fail("llms.txt FAQ", "질문형 FAQ·FAQPage 안내 없음");
llmsTxt.includes(LLMS_READ_NOTE) ? ok("llms.txt 읽을 때 — 고지·인용 문구") : fail("llms.txt 고지", "이슈 #22 문구 없음");

const llmsLinks = [...llmsTxt.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
const dataLinks = llmsLinks.filter((u) => u.startsWith(`${SITE_ORIGIN}/data/`));
const missingDataLinks = [];
for (const u of dataLinks) {
  const rel = u.slice(`${SITE_ORIGIN}/`.length);
  const st = await stat(join(PUBLIC, rel)).catch(() => null);
  if (!st || !st.isFile()) missingDataLinks.push(rel);
}
dataLinks.length >= 6 && missingDataLinks.length === 0
  ? ok(`llms.txt data/ 링크 ${dataLinks.length}개 — 모두 실제 파일`)
  : fail("llms.txt data/ 링크", `${dataLinks.length}개 · 없는 파일: ${missingDataLinks.join(", ") || "없음"}`);
llmsLinks.every((u) => u.startsWith(`${SITE_ORIGIN}/`)) ? ok("llms.txt 링크 — 모두 정본 도메인 절대 URL") : fail("llms.txt 링크", "상대/외부 링크");

const AI_BOTS = ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"];
const robotsLines = robotsTxt.split("\n").map((l) => l.trim());
const botMiss = [];
for (const bot of AI_BOTS) {
  const i = robotsLines.findIndex((l) => l === `User-agent: ${bot}`);
  const next = i === -1 ? "" : robotsLines.slice(i + 1).find((l) => l && !l.startsWith("#")) || "";
  if (i === -1 || next !== "Allow: /") botMiss.push(bot);
}
botMiss.length === 0
  ? ok(`robots.txt AI 크롤러 ${AI_BOTS.length}종 명시 허용 — ${AI_BOTS.join("·")}`)
  : fail("robots.txt AI 크롤러", `${botMiss.join(", ")} 허용 없음`);
/# AI 크롤러 허용/.test(robotsTxt) ? ok("robots.txt 허용 이유 주석") : fail("robots.txt 주석", "허용 이유 없음");
/FAQPage/.test(robotsTxt) && /llms\.txt/.test(robotsTxt) ? ok("robots.txt FAQ·llms.txt 안내 주석") : fail("robots.txt FAQ 주석", "FAQPage·llms.txt 언급 없음");

const firstSentenceOf = (text) => {
  const s = String(text || "").trim();
  const m = s.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
};
const UPDATED_LABEL = `${orgs?.updated?.slice(0, 4)}. ${Number(orgs?.updated?.slice(5, 7))}. ${Number(orgs?.updated?.slice(8, 10))}.`;
const QA_QUESTIONS = ["무엇인가", "언제 시작됐나", "어떤 공적 기록이 있나", "어떻게 구별하나"];
const QUIZ = { def: [], notice: [], qa: [], date: [] };
for (const item of dataOrgs) {
  const html = await readFile(join(PUBLIC, "org", item.id, "index.html"), "utf8").catch(() => "");
  const headEnd = html.indexOf("</head>");
  const body = headEnd === -1 ? "" : html.slice(headEnd);
  /* 정의·고지는 상단 고정 블록(h1 다음 ~ 핵심표 앞)에서 정확히 한 번씩 — 계보 노드 설명 등 다른 글에 같은 표현이 와도 정의 블록은 하나다. */
  const leadStart = body.indexOf("<h1>");
  const leadEnd = body.indexOf('<dl class="org-facts">');
  const lead = leadStart === -1 || leadEnd === -1 ? "" : body.slice(leadStart, leadEnd);
  const defCount = lead.split(escHtml(firstSentenceOf(item.summary))).length - 1;
  if (defCount !== 1) QUIZ.def.push(`${item.id}:${defCount}`);
  const wantNotice = item.defNote === false ? 0 : 1;
  const noticeCount = lead.split(LD_DISCLAIMER).length - 1;
  if (noticeCount !== wantNotice) QUIZ.notice.push(`${item.id}:${noticeCount}`);
  if (!lead.includes('class="org-def"') || (wantNotice && !lead.includes('class="org-def-note"'))) QUIZ.def.push(`${item.id}:요소 없음`);
  const qaSect = (body.match(/<section class="org-section org-qa"[\s\S]*?<\/section>/) || [""])[0];
  const gotQuestions = [...qaSect.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1]);
  const answers = [...qaSect.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map((m) => m[1].trim());
  if (JSON.stringify(gotQuestions) !== JSON.stringify(QA_QUESTIONS) || answers.length !== 4 || answers.some((a) => !a)) {
    QUIZ.qa.push(`${item.id}:${gotQuestions.join("/") || "질문 없음"}`);
  }
  if (!body.includes(`<time datetime="${orgs?.updated}">${UPDATED_LABEL}</time>`)) QUIZ.date.push(item.id);
}
QUIZ.def.length === 0 ? ok(`단체 페이지: 상단 정의 문장 정확히 1회 (${dataOrgs.length}/${dataOrgs.length}, 머리·메타 제외)`) : fail("정의 문장 개수", QUIZ.def.slice(0, 6).join(", "));
QUIZ.notice.length === 0 ? ok("단체 페이지: 상단 고지 문장 정확히 1회 — 정의 바로 아래 (defNote:false 항목은 0회)") : fail("고지 문장 개수", QUIZ.notice.slice(0, 6).join(", "));
QUIZ.qa.length === 0 ? ok("단체 페이지: 질문과 답 4문항 — 무엇인가·언제·기록·구별") : fail("질문과 답", QUIZ.qa.slice(0, 6).join(", "));
QUIZ.date.length === 0 ? ok(`단체 페이지: 기록 기준일 = 데이터 updated (${UPDATED_LABEL})`) : fail("기록 기준일", QUIZ.date.slice(0, 6).join(", "));

const updatedMarker = `<!-- updated:start -->${UPDATED_LABEL}<!-- updated:end -->`;
indexHtml.split(updatedMarker).length - 1 === 2
  ? ok("첫 화면: 기록 기준일 2곳이 데이터 updated로 치환됨")
  : fail("첫 화면 날짜", "updated 마커가 데이터 기준일로 치환되지 않음");
if (/2026\. 12\. 5\./.test(indexHtml) && !indexHtml.includes(updatedMarker)) fail("첫 화면 수동 날짜", "손으로 적은 날짜 남음");
indexHtml.includes(`<!-- updated:start --><!-- updated:end -->`) ? fail("첫 화면 날짜", "빈 마커") : ok("첫 화면: 빈 날짜 마커 0");
const dateModifiedMismatch = [];
for (const item of dataOrgs) {
  const html = await readFile(join(PUBLIC, "org", item.id, "index.html"), "utf8").catch(() => "");
  const page = ldBlocksOf(html).find((n) => n["@type"] === "WebPage");
  if (!page || page.dateModified !== orgs?.updated) dateModifiedMismatch.push(item.id);
}
dateModifiedMismatch.length === 0 ? ok("dateModified = orgs.json.updated (전 페이지)") : fail("dateModified", dateModifiedMismatch.slice(0, 6).join(", "));

/* ---------- 14. 첫 화면 정적 수치 — 데이터와 동기 (손으로 적은 수치 금지) ---------- */
const buildData = await loadBuildData();
const expectedCounts = countValues(buildData);
const countHits = [...indexHtml.matchAll(COUNT_RE)].map((m) => ({ key: m[1], value: m[2] }));
const missingCountKeys = REQUIRED_COUNT_KEYS.filter((k) => !countHits.some((h) => h.key === k));
missingCountKeys.length
  ? fail("첫 화면 수치 마커", `누락: ${missingCountKeys.join(", ")} — build가 채우는 자리`)
  : ok(`첫 화면 수치 마커 ${REQUIRED_COUNT_KEYS.length}종 — 단체·표식·기관·신호·시나리오·단계`);
const badCounts = countHits
  .filter((h) => !(h.key in expectedCounts) || h.value !== expectedCounts[h.key])
  .map((h) => `${h.key}: 마커 ${h.value} ≠ 데이터 ${expectedCounts[h.key] ?? "모르는 키"}`);
badCounts.length === 0
  ? ok(`첫 화면 수치 마커 ${countHits.length}곳 = 데이터가 센 값`)
  : fail("첫 화면 수치", `${badCounts.join(" · ")} — npm run build`);
const rebuilt = withCounts(indexHtml, expectedCounts);
rebuilt.unknown.length === 0
  ? ok("첫 화면 수치 마커 키 — 모두 데이터에서 오는 이름")
  : fail("첫 화면 수치 마커 키", `모르는 키: ${rebuilt.unknown.join(", ")}`);

/* 손으로 적은 단체·기관 수가 생성 블록·마커 밖에 남아 있지 않은지 */
function stripBlock(html, startMark, endMark) {
  let rest = html;
  for (;;) {
    const s = rest.indexOf(startMark);
    if (s === -1) return rest;
    const e = rest.indexOf(endMark, s + startMark.length);
    if (e === -1) return rest;
    rest = rest.slice(0, s) + rest.slice(e + endMark.length);
  }
}
const NOT_FOUND_HTML = await readFile(join(PUBLIC, "404.html"), "utf8").catch(() => "");
function stripGenerated(html) {
  let out = html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
  for (const [s, e] of [[ORG_INDEX_START, ORG_INDEX_END], [NOSCRIPT_START, NOSCRIPT_END], [JSONLD_START, JSONLD_END]]) {
    out = stripBlock(out, s, e);
  }
  return out.replace(COUNT_RE, "〈수치〉");
}
const hardcodedCounts = [
  ...stripGenerated(indexHtml).matchAll(/(?:단체|기관)\s*\d+/g),
  ...stripGenerated(NOT_FOUND_HTML).matchAll(/(?:단체|기관)\s*\d+/g),
].map((m) => m[0]);
const LLMS_TXT = await readFile(join(PUBLIC, "llms.txt"), "utf8").catch(() => "");
hardcodedCounts.length === 0
  ? ok("첫 화면: 손으로 적은 단체·기관 수 0 — 수치는 count 마커로만")
  : fail("첫 화면 하드코딩 수치", `${hardcodedCounts.slice(0, 5).join(", ")} — <!--count:orgs--> 마커로 바꾸고 npm run build`);
LLMS_TXT === buildLlmsTxt(buildData)
  ? ok(`llms.txt: 생성기 출력과 동기 — 단체 ${expectedCounts.orgs}곳 수치 포함`)
  : fail("llms.txt 동기", "디스크 파일이 생성기 출력과 다름 — npm run build");

/* ---------- 4.0 날짜 자리표시(00) 금지 (이슈 #51) ---------- */
const dataFiles = (await readdir(join(PUBLIC, "data"))).filter((f) => f.endsWith(".json"));
const datePlaceholders = [];
for (const f of dataFiles) {
  const raw = await readFile(join(PUBLIC, "data", f), "utf8");
  for (const m of raw.matchAll(/"date"\s*:\s*"(\d{4}-00(?:-\d{2})?|\d{4}-\d{2}-00)"/g)) datePlaceholders.push(`${f}: ${m[1]}`);
}
datePlaceholders.length === 0
  ? ok(`날짜 00 자리표시 0 — 데이터 ${dataFiles.length}개 파일`)
  : fail("날짜 자리표시", `${datePlaceholders.slice(0, 5).join(", ")} — 확인된 정밀도로 적기`);

/* ---------- 출력 ---------- */
const width = 58;
console.log("\n  kult-archive — 데이터 검증\n" + "  " + "─".repeat(width));
for (const c of checks) {
  console.log(`  ${c.pass ? "✓" : "✗"} ${c.name}${c.detail ? "  — " + c.detail : ""}`);
}
if (warnings.length) {
  console.log("\n  경고");
  for (const w of warnings) console.log("  ! " + w);
}
console.log("  " + "─".repeat(width));
console.log(`  ${checks.filter((c) => c.pass).length}/${checks.length} 통과 · 오류 ${errors.length}\n`);

if (errors.length) {
  console.error("검증 실패:");
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}
