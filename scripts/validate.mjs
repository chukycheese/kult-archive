#!/usr/bin/env node
/**
 * kult-archive 데이터·개인정보·의존성 검증
 * 실행: npm run validate
 */
import { readFile, readdir, stat } from "node:fs/promises";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";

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

const orgs = await json("public/data/orgs.json");
const lineage = await json("public/data/lineage.json");
const rulings = await json("public/data/rulings.json");
const tactics = await json("public/data/tactics.json");
const wranglerRaw = await readFile(join(ROOT, "wrangler.jsonc"), "utf8").catch(() => "");
const indexHtml = await readFile(join(PUBLIC, "index.html"), "utf8").catch(() => "");
const appJs = await readFile(join(PUBLIC, "app.js"), "utf8").catch(() => "");

/* ---------- 1. 단체 데이터 ---------- */
if (orgs) {
  const list = orgs.orgs || [];
  const appendix = orgs.appendix || [];
  list.length >= 20 ? ok(`단체 ${list.length}건 (>=20)`) : fail("단체 수", `${list.length}건`);
  appendix.length === 4 ? ok(`부록 ${appendix.length}건 (국내 사례·인물)`) : fail("부록 수", `${appendix.length}건`);

  const ids = new Set();
  const streams = new Set((lineage?.streams || []).map((s) => s.id));
  const levels = new Set((rulings?.levels || []).map((l) => l.id));
  const bodies = new Set(["예장합동", "예장통합", "예장고신", "예장합신", "기성", "기감", "한기총"]);
  const states = new Set(["확정", "1심", "진행중", "기소", "무죄", "불기소", "민사", "해산확정", "미규명", "수사"]);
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
      if (!states.has(c.state)) fail(`사건 상태 ${tag}`, c.state);
      if (!c.title || !c.result) fail(`사건 필드 ${tag}`, c.title || "");
    }
    if (!Array.isArray(o.doctrine) && list.indexOf(o) !== -1) warn(`교리 목록 없음 ${tag}`, "");
  }
  for (const o of [...list, ...appendix]) orgIds.add(o.id);

  const withFinal = list.filter((o) => (o.cases || []).some((c) => c.state === "확정" || c.state === "해산확정")).length;
  const withPending = list.filter((o) => (o.cases || []).some((c) => ["진행중", "1심", "기소"].includes(c.state))).length;
  const withCatholic = list.filter((o) => (o.catholicRulings || []).length > 0);
  withCatholic.length >= 1 && withCatholic.every((o) => !(o.denomRulings || []).length)
    ? ok(`천주교 교령·공문 사례 ${withCatholic.length}건 (개신교 결의와 분리)`)
    : fail("천주교 교령·공문 사례", String(withCatholic.length));
  checks.push({ name: `확정 판결 단체 ${withFinal} / 재판 중 단체 ${withPending}`, pass: withFinal > 0 && withPending > 0 });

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
      if (!["direct", "influence"].includes(l.type)) fail("계보 링크 type", l.type);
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
    const nonChristianNodes = lineage.nodes.filter((n) => ["jeungsan", "gi"].includes(n.stream) || (n.stream === "foreign" && nonChristianOrgs.some((o) => o.id === n.org)));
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

/* ---------- 5. 배포 설정 ---------- */
if (/"?name"?\s*:\s*"kult-archive"/.test(wranglerRaw)) ok("wrangler name = kult-archive");
else fail("wrangler name", "kult-archive 아님");
if (/"?assets"?\s*:\s*\{[^}]*"?directory"?\s*:\s*"\.\/public"/s.test(wranglerRaw)) ok("wrangler assets = ./public");
else fail("wrangler assets", "./public 아님");

/* ---------- 6. 외부 의존성 0 ---------- */
const externalRefs = [...indexHtml.matchAll(/<(script|link|img)[^>]+(?:src|href)="([^"]+)"/g)]
  .map((m) => m[2])
  .filter((u) => /^(https?:)?\/\//.test(u));
externalRefs.length === 0 ? ok("외부 스크립트/스타일/이미지 0") : fail("외부 리소스", externalRefs.join(", "));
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
  if (![".html", ".js", ".css", ".json", ".svg", ".txt"].includes(extname(f))) continue;
  const text = await readFile(f, "utf8");
  for (const needle of FORBIDDEN) {
    if (text.includes(needle)) leaks.push(`${f.replace(ROOT + "/", "")} ← ${needle}`);
  }
  if (PHONE_RE.test(text)) leaks.push(`${f.replace(ROOT + "/", "")} ← 전화번호 패턴`);
}
leaks.length === 0 ? ok(`개인정보 문자열 0 (public/ ${files.length}개 파일)`) : fail("개인정보 노출", leaks.join(" | "));

/* ---------- 8. 접근성·구조 기초 ---------- */
for (const id of ["tab-lineage", "tab-archive", "tab-rulings", "tab-tactics", "view-lineage", "view-archive", "view-rulings", "view-tactics", "detail", "lineage-map"]) {
  if (!indexHtml.includes(`id="${id}"`)) fail("필수 요소 id", id);
}
ok("필수 탭·뷰·다이얼로그 id 존재");
if ((indexHtml.match(/role="tab"/g) || []).length === 4) ok("탭 role 4개");
else fail("탭 role", String((indexHtml.match(/role="tab"/g) || []).length));
if (!/<html lang="ko">/.test(indexHtml)) fail("html lang", "ko 아님");
else ok('html lang="ko"');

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
