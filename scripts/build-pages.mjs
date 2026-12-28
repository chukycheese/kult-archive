#!/usr/bin/env node
/**
 * kult-archive — 단체 정적 페이지 빌드
 *
 * 데이터(orgs·lineage·symbols·front-groups·locations·rulings)를 읽어
 *   1) public/org/<id>/index.html — 단체 정적 페이지 (데이터 단체 수만큼)
 *   2) public/sitemap.xml        — / + /org/<id>/ (단체 수 + 1개)
 *   3) public/index.html 의 <!-- org-index:start --> … <!-- org-index:end --> 블록
 * 을 만든다. 결과물은 커밋한다(요청마다 서버에서 그리지 않는다).
 *
 * 실행: npm run build
 * 데이터를 고친 뒤에는 반드시 다시 실행한다(validate·unit 테스트가 동기 상태를 검사).
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";
import {
  orgJsonLd, jsonLdHtml, siteJsonLdHtml, faqItemsOf, JSONLD_START, JSONLD_END,
} from "./build-jsonld.mjs";

export const SITE = "https://kult.chukycheese.dev";
export const SITE_NAME = "kult-archive";
export const TITLE_SUFFIX = "국내 사이비·이단 계보 아카이브";
export const DISCLAIMER_SENTENCE = "교단의 신학적 판단이며 법적 유죄 판단이 아니다.";
export const START_MARK = "<!-- org-index:start -->";
export const END_MARK = "<!-- org-index:end -->";
export const NOSCRIPT_START = "<!-- org-index-noscript:start -->";
export const NOSCRIPT_END = "<!-- org-index-noscript:end -->";
export const UPDATED_START = "<!-- updated:start -->";
export const UPDATED_END = "<!-- updated:end -->";

/** llms.txt 의 '읽을 때' 고지 — 이슈 #22 문구 그대로. */
export const LLMS_READ_NOTE = "'이단'은 해당 교단의 신학적 판단이며 법적 유죄 판단이 아니다. " +
  "형사 사건은 확정 판결과 재판 중을 구분했다. 인용 시 출처(kult-archive, CC BY 4.0)를 밝혀 주세요.";

/** 화면 '기록 기준일'·dateModified 를 만드는 단일 출처. */
export function updatedLabel(updated) {
  return C.formatDate(updated);
}

/** `<!-- updated:start -->…<!-- updated:end -->` 사이를 데이터 기준일로 바꾼다(모든 쌍). */
export function withUpdated(html, label) {
  let rest = String(html || "");
  const out = [];
  let count = 0;
  for (;;) {
    const s = rest.indexOf(UPDATED_START);
    if (s === -1) break;
    const e = rest.indexOf(UPDATED_END, s + UPDATED_START.length);
    if (e === -1) throw new Error(`${UPDATED_START} 뒤에 ${UPDATED_END} 가 없습니다`);
    out.push(rest.slice(0, s + UPDATED_START.length), label);
    rest = rest.slice(e);
    count += 1;
  }
  out.push(rest);
  return { html: out.join(""), count };
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");

/* core.js·symbols.js는 브라우저·Node 공용 UMD — 테스트와 같은 방식(vm)으로 읽는다. */
async function loadUmd(file) {
  const src = await readFile(file, "utf8");
  const box = { module: { exports: {} }, exports: {}, globalThis: {}, console };
  vm.createContext(box);
  vm.runInContext(src, box, { filename: file });
  return box.module.exports;
}
const C = await loadUmd(join(PUBLIC, "core.js"));
const SymArt = await loadUmd(join(PUBLIC, "symbols.js"));

/* ---------- 문자열 ---------- */

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

/** 첫 문장 — 마침표·물음표·느낌표 뒤에 공백이 오는 지점까지. */
export function firstSentence(text) {
  const s = String(text || "").trim();
  const m = s.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
}

/** 첫 문장 뒤에 남은 문장들. */
export function restSentences(text) {
  const s = String(text || "").trim();
  const first = firstSentence(s);
  return s.startsWith(first) ? s.slice(first.length).trim() : "";
}

/** 문자 수 기준으로 자르고, 낱말 경계에서 줄인 뒤 말줄임표를 붙인다. */
export function clip(text, max) {
  const chars = Array.from(String(text || ""));
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,\s]+$/, "") + "…";
}

const count = (s) => Array.from(String(s || "")).length;

/* ---------- 페이지 메타 ---------- */

export function shortNameOf(org) {
  return org.short || org.name;
}

export function titleOf(org) {
  return `${shortNameOf(org)} — ${TITLE_SUFFIX}`;
}

export function canonicalOf(id) {
  return `${SITE}/org/${id}/`;
}

/**
 * 검색 결과에 보일 설명 — 단체 이름 + 요약 첫 문장(필요하면 둘째 문장까지) +
 * "교단의 신학적 판단이며 법적 유죄 판단이 아니다." 1문장. 60~160자.
 */
export function descriptionOf(org) {
  const first = firstSentence(org.summary);
  const rest = restSentences(org.summary);
  let core = `${shortNameOf(org)} — ${first}`;
  if (count(core) < 80 && rest) {
    const second = firstSentence(rest);
    const joined = `${core} ${second}`;
    core = count(joined) <= 108 ? joined : clip(joined, 106);
  } else if (count(core) > 108) {
    core = clip(core, 106);
  }
  return `${core} ${DISCLAIMER_SENTENCE}`;
}

/* ---------- 데이터 ---------- */

async function readJson(rel) {
  return JSON.parse(await readFile(join(ROOT, rel), "utf8"));
}

export async function loadData() {
  const [orgs, lineage, rulings, symbols, fronts, locations, tacticsByGroup, scenarios, timeline] = await Promise.all([
    readJson("public/data/orgs.json"),
    readJson("public/data/lineage.json"),
    readJson("public/data/rulings.json"),
    readJson("public/data/symbols.json"),
    readJson("public/data/front-groups.json"),
    readJson("public/data/locations.geojson"),
    readJson("public/data/tactics-by-group.json"),
    readJson("public/data/scenarios.json"),
    readJson("public/data/timeline.json"),
  ]);
  return {
    orgs: orgs.orgs || [],
    updated: orgs.updated,
    streams: lineage.streams || [],
    nodes: lineage.nodes || [],
    levels: rulings.levels || [],
    symbols: symbols.symbols || [],
    fronts: fronts.groups || [],
    linkTypes: fronts.linkTypes || [],
    frontChannels: (fronts.tacticsMeta && fronts.tacticsMeta.channels) || [],
    locations: locations.features || [],
    tactics: tacticsByGroup.groups || [],
    scenarios: scenarios.scenarios || [],
    timeline: timeline.items || [],
  };
}

/* ---------- 조회 ---------- */

const TRADITION_LABEL = { "기독교": "기독교계", "비기독교": "비기독교 신흥종교" };

function streamOf(data, id) {
  return data.streams.find((s) => s.id === id) || { id, name: id, color: "#8e97a4" };
}

function levelOf(data, id) {
  return data.levels.find((l) => l.id === id) || { id, label: id, tone: "none" };
}

function dateLabel(value) {
  return C.formatDate(value);
}

/** 교단 규정 한 줄 요약 — 앱의 단체 상세와 같은 규칙. */
function rulingSummary(org) {
  const nonChristian = org.tradition !== "기독교";
  if (nonChristian) {
    const n = (org.churchRulings || []).length;
    return n ? `교계 규정 ${n}건` : "기독교 교단 결의 없음";
  }
  if ((org.catholicRulings || []).length) return `천주교 교령·공문 ${org.catholicRulings.length}건`;
  const n = (org.denomRulings || []).length;
  return n ? `${C.topLevel(org)} (${n}건 결의)` : "확인된 결의 없음";
}

/** 사건 상태 라벨 — 앱의 단체 상세와 같은 문구. cases.state는 형사·수사 단계만 쓴다(#49). */
function caseStateLabel(state) {
  if (state === "확정") return { text: "확정", tone: "final" };
  if (state === "1심") return { text: "1심 선고", tone: "pending" };
  if (state === "항소심") return { text: "항소심 선고", tone: "pending" };
  if (state === "진행중") return { text: "재판 중", tone: "pending" };
  if (state === "수사") return { text: "수사 중", tone: "pending" };
  if (state === "불기소") return { text: "불기소", tone: "clear" };
  if (state === "공소기각") return { text: "공소기각", tone: "clear" };
  return { text: state || "—", tone: "civil" };
}

/* ---------- 한 문장 정의 · 질문과 답 (이슈 #22) ---------- */

/**
 * 단체 페이지 위쪽에 고정하는 정의 문장 — 데이터 summary 의 첫 문장 그대로, 새로 쓰지 않는다.
 * 고지 문장은 DISCLAIMER_SENTENCE, 바로 아래에 붙인다.
 */
export function definitionOf(org) {
  return firstSentence(org.summary);
}

/** "어떤 공적 기록이 있나" — 데이터에 있는 교단 결의·사건·출처 개수만 센다. */
export function recordAnswer(org) {
  const parts = [];
  const denom = org.denomRulings || [];
  if (denom.length) {
    const bodies = [...new Set(denom.map((r) => r.body))];
    parts.push(`교단 결의 ${denom.length}건(${bodies.slice(0, 3).join("·")}${bodies.length > 3 ? " 등" : ""})`);
  }
  const catholic = org.catholicRulings || [];
  if (catholic.length) parts.push(`천주교 교령·공문 ${catholic.length}건`);
  const church = org.churchRulings || [];
  if (church.length) parts.push(`교계 규정 ${church.length}건`);
  const cases = org.cases || [];
  if (cases.length) {
    const fin = cases.filter((c) => c.state === "확정").length;
    const open = cases.filter((c) => c.open === true).length;
    const first = cases.filter((c) => c.state === "1심" && c.open !== true).length;
    const bits = [];
    if (first) bits.push(`1심 ${first}`);
    if (fin) bits.push(`확정 ${fin}`);
    if (open) bits.push(`재판 중 ${open}`);
    const detail = bits.length ? `(${bits.join(" · ")})` : "";
    parts.push(`형사 사건·수사 ${cases.length}건${detail}`);
  }
  const tail = "확정 판결과 재판 중인 사건은 본문 표에서 구분했습니다.";
  if (!parts.length) return `확인된 교단 결의·형사 사건 기록이 없습니다. ${tail}`;
  const sources = (org.sources || []).length;
  return `${sources ? `공적 출처 ${sources}건을 바탕으로 ` : ""}${parts.join(" · ")}를 정리했습니다. ${tail}`;
}

/** "어떻게 구별하나" — 표식의 현장 표기와 단체 고유 수법 신호에서만 가져온다. */
export function distinguishAnswer(org, data) {
  const sym = (data.symbols || []).find((s) => s.orgId === org.id);
  const field = ((sym && sym.field) || []).slice(0, 3).map((t) => clip(t, 90));
  const group = (data.tactics || []).find((g) => g.org === org.id);
  const sigs = ((group && group.signatures) || [])
    .filter((s) => s.grade !== "D").slice(0, 2)
    .map((s) => firstSentence(s.text));
  const parts = [];
  if (field.length) parts.push(`표식의 현장 표기 — ${field.join(" / ")}`);
  if (sigs.length) parts.push(`고유한 접근 신호 — ${sigs.join(" ")}`);
  if (!parts.length) {
    return "표식·수법 신호가 수록되지 않았습니다. 본문의 표식 도식과 계보도에서 위치를 확인할 수 있습니다.";
  }
  return `${parts.join(" ")} 근거 등급은 아래 표식 항목과 첫 화면의 포교 수법 절에 적었습니다.`;
}

/** 단체 페이지 4문항 — 스키마가 아니라 화면에 보이는 문장이다. */
export function qaItems(org, data) {
  const founded = String(org.founded || "").trim();
  return [
    { q: "무엇인가", a: restSentences(org.summary) || "요약은 정 위 정의 문장이 전부입니다." },
    { q: "언제 시작됐나", a: founded || "설립 연도는 확인되지 않았습니다." },
    { q: "어떤 공적 기록이 있나", a: recordAnswer(org) },
    { q: "어떻게 구별하나", a: distinguishAnswer(org, data) },
  ];
}

/**
 * 질문형 FAQ 블록 (CKCZ-145) — 검색·AI가 묻는 질문에 본문 기록으로만 답한다.
 * 문항·답변은 faqItemsOf() 하나를 FAQPage JSON-LD와 공유해 글자 그대로 일치한다.
 * 문항이 2개 미만인 단체는 블록과 스키마를 함께 생략한다(억지로 만들지 않는다).
 */
export function faqSection(org) {
  const items = faqItemsOf(org);
  if (items.length < 2) return "";
  return '<section class="org-section org-faq" id="faq" aria-labelledby="faq-title">' +
    `<h2 id="faq-title">자주 묻는 질문 <span class="org-h2-sub">${items.length}문항</span></h2>` +
    '<p class="org-note">자주 묻는 질문에 이 페이지에 정리한 요약·교리·교단 결의·판결·출처 기록으로 답했습니다. 새로운 판단은 더하지 않았습니다.</p>' +
    '<dl class="org-faq-list">' +
    items.map(({ q, a }, i) => `<div class="org-faq-item" data-umami-event="faq_expand" data-umami-event-org="${esc(org.id)}" data-umami-event-index="${i + 1}"><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join("") +
    "</dl></section>";
}

function qaSection(org, data) {
  const items = qaItems(org, data);
  return '<section class="org-section org-qa" id="qa" aria-labelledby="qa-title">' +
    '<h2 id="qa-title">질문과 답 <span class="org-h2-sub">4문항</span></h2>' +
    '<dl class="org-qa-list">' +
    items.map(({ q, a }) => `<div class="org-qa-item"><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join("") +
    "</dl></section>";
}

/* ---------- 페이지 조각 ---------- */

function headHtml(org, data, streamName) {
  const title = titleOf(org);
  const desc = descriptionOf(org);
  const canonical = canonicalOf(org.id);
  return [
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    '<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">',
    '<meta name="color-scheme" content="dark">',
    '<meta name="theme-color" content="#0a0c10">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    '<meta property="og:locale" content="ko_KR">',
    '<meta property="og:type" content="article">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:image" content="${SITE}/og.png">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${SITE}/og.png">`,
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="icon" href="/favicon.ico" sizes="any">',
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">',
    '<link rel="stylesheet" href="/styles.css">',
    '<link rel="stylesheet" href="/org.css">',
    '<script defer src="https://umami-gray-mu.vercel.app/script.js" data-website-id="4356421b-88fe-422e-9b37-d7cdd1ac1121"></script>',
    jsonLdHtml(orgJsonLd(org, data, { title, description: desc, streamName, updated: data.updated })),
  ].join("\n");
}

function factsHtml(org, streamName) {
  const rows = [
    ["흐름", streamName],
    ["계통", TRADITION_LABEL[org.tradition] || org.tradition],
    ["설립", org.founded],
    ["창시자", org.founder],
    ["본부", org.hq],
    ["교단 규정", rulingSummary(org)],
    ["법원 기록", C.courtState(org).label],
    ["구분 배지", (org.badges || []).join(" · ")],
  ];
  return rows.filter((r) => r[1]);
}

function symbolsSection(org, data) {
  const sym = data.symbols.find((s) => s.orgId === org.id);
  if (!sym) {
    return '<section class="org-section" id="symbol"><h2>표식 · 식별 도식</h2>' +
      '<p class="org-note">이 단체의 표식 도식은 아직 준비되지 않았습니다. ' +
      `<a href="/#archive">단체 아카이브</a>의 표식 갤러리에서 수록된 ${data.orgs.length}개 단체를 볼 수 있습니다.</p></section>`;
  }
  const marks = (sym.marks || []).map((m) => {
    const colors = (m.colors || []).map((c) =>
      `<li><span class="sw" style="background:${esc(c.hex)}" aria-hidden="true"></span>` +
      `<span class="nm">${esc(c.name)}${c.approx ? " ≈" : ""}</span>` +
      `<code>${esc(c.hex)}</code></li>`).join("");
    return '<figure class="org-mark">' +
      `<div class="org-mark-art">${SymArt.render(m, 132)}</div>` +
      "<figcaption>" +
      `<strong>${esc(m.label || "표식")}</strong>` +
      (m.structure ? `<span class="struct">${esc(m.structure)}</span>` : "") +
      (colors ? `<ul class="org-mark-colors">${colors}</ul>` : "") +
      "</figcaption></figure>";
  }).join("");
  const meanings = (sym.meanings || []).length
    ? "<h3>표식의 의미</h3><ul>" + sym.meanings.map((m) => `<li>${esc(m)}</li>`).join("") + "</ul>" : "";
  const field = (sym.field || []).length
    ? "<h3>현장 표기 · 식별점</h3><ul>" + sym.field.map((m) => `<li>${esc(m)}</li>`).join("") + "</ul>" : "";
  return '<section class="org-section" id="symbol"><h2>표식 · 식별 도식 ' +
    `<span class="org-h2-sub">근거 ${esc(sym.grade)}</span></h2>` +
    '<p class="org-note">공식 로고·등록상표를 복제하지 않고, 원·선·꽃잎의 개수와 배치만 새로 그린 구조 도식입니다. ' +
    "색은 화면에서 본 근사값입니다.</p>" +
    `<div class="org-marks">${marks}</div>` +
    meanings + field +
    (sym.trademark ? `<p class="org-note">상표 — ${esc(sym.trademark)}</p>` : "") +
    (sym.caveat ? `<p class="org-note">주의 — ${esc(sym.caveat)}</p>` : "") +
    (sym.official ? `<p class="org-official"><a href="${esc(sym.official.url)}" target="_blank" rel="noopener">${esc(sym.official.label)} →</a></p>` : "") +
    "</section>";
}

function relatedSection(org, data) {
  const sameStream = data.orgs.filter((o) => o.id !== org.id && o.stream === org.stream);
  const stream = streamOf(data, org.stream);
  const nodes = data.nodes.filter((n) => n.org === org.id);
  const fronts = data.fronts.filter((f) => f.orgId === org.id);
  const places = data.locations.filter((f) => f.properties.orgId === org.id);
  const linkTypes = data.linkTypes;

  const blocks = [];

  blocks.push('<div class="org-related-block"><h3>같은 흐름 — ' + esc(stream.name) + "</h3>" +
    '<p class="org-note">같은 흐름의 단체를 함께 읽으면 계보가 이어집니다. <a href="/#lineage">계보도 전체 보기</a></p>' +
    (sameStream.length
      ? '<ul class="org-chips">' + sameStream.map((o) =>
        `<li><a href="/org/${esc(o.id)}/" data-umami-event="org_navigate" data-umami-event-source="related_org" data-umami-event-org="${esc(o.id)}" data-umami-event-from="${esc(org.id)}">${esc(shortNameOf(o))}</a></li>`).join("") + "</ul>"
      : '<p class="org-note">이 흐름에 홀로 수록된 단체입니다.</p>') +
    "</div>");

  if (nodes.length) {
    blocks.push('<div class="org-related-block"><h3>계보도 노드</h3><ul class="org-lines">' +
      nodes.map((n) =>
        `<li><strong>${esc(n.label)}</strong> <span class="dim">${esc(n.sub || n.year || "")}</span>` +
        (n.desc ? ` — ${esc(n.desc)}` : "") + "</li>").join("") +
      '</ul><p class="org-note"><a href="/#lineage">계보도에서 위치 보기</a></p></div>');
  }

  if (fronts.length) {
    blocks.push('<div class="org-related-block"><h3>위장·유관 · 아류 기관 ' +
      `<span class="org-h2-sub">${fronts.length}곳</span></h3><ul class="org-lines">` +
      fronts.map((f) => {
        const lt = linkTypes.find((l) => l.id === f.relation) || { label: f.relation };
        return `<li><strong>${esc(f.name)}</strong> <span class="badge neutral">${esc(lt.label)}</span>` +
          (f.surface ? `<span class="dim">${esc(clip(f.surface, 120))}</span>` : "") + "</li>";
      }).join("") +
      '</ul><p class="org-note"><a href="/#fronts">위장·유관 도감에서 관계 근거 보기</a></p></div>');
  }

  if (places.length) {
    blocks.push('<div class="org-related-block"><h3>공식 거점 ' +
      `<span class="org-h2-sub">${places.length}곳</span></h3><ul class="org-lines">` +
      places.map((f) => {
        const p = f.properties;
        return `<li><strong>${esc(p.name)}</strong> <span class="dim">${esc([p.kind, p.status, p.region].filter(Boolean).join(" · "))}</span>` +
          `<br><span class="dim">${esc(p.address || "")}</span></li>`;
      }).join("") +
      '</ul><p class="org-note">공개된 공식 본부·연수원만 실었습니다. <a href="/#map">거점 지도 보기</a></p></div>');
  }

  blocks.push('<div class="org-related-block"><h3>아카이브 안에서 더 보기</h3><ul class="org-chips">' +
    '<li><a href="/">첫 화면</a></li>' +
    `<li><a href="/#archive">단체 ${data.orgs.length}곳 전체</a></li>` +
    '<li><a href="/#rulings">교단 규정 · 판결</a></li>' +
    `<li><a href="/#tactics" data-umami-event="prevention_click" data-umami-event-target="tactics" data-umami-event-source="org_page" data-umami-event-org="${esc(org.id)}">포교 수법 · 예방</a></li>` +
    `<li><a href="/#quiz" data-umami-event="prevention_click" data-umami-event-target="quiz" data-umami-event-source="org_page" data-umami-event-org="${esc(org.id)}">감별 퀴즈</a></li>` +
    "</ul></div>");

  return '<nav class="org-related" aria-labelledby="related-title">' +
    '<h2 id="related-title">관련 기록</h2>' + blocks.join("\n") + "</nav>";
}

/* ---------- 페이지 ---------- */

export function pageHtml(org, data) {
  const stream = streamOf(data, org.stream);
  const def = firstSentence(org.summary);
  const aliases = org.aliases || [];
  const nonChristian = org.tradition !== "기독교";
  const catholic = (org.catholicRulings || []).length > 0;
  const facts = factsHtml(org, stream.name).map(([k, v]) =>
    `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");

  const out = [];
  out.push("<!DOCTYPE html>");
  out.push('<html lang="ko">');
  out.push("<head>");
  out.push(headHtml(org, data, stream.name));
  out.push("</head>");
  out.push('<body class="org-body">');
  out.push('<a class="skip-link" href="#org-main">본문으로 건너뛰기</a>');
  out.push('<header class="org-top">');
  out.push('<nav class="org-breadcrumb" aria-label="위치">' +
    '<a href="/">kult-archive</a><span class="sep" aria-hidden="true">›</span>' +
    '<a href="/#archive">단체 아카이브</a><span class="sep" aria-hidden="true">›</span>' +
    `<span aria-current="page">${esc(shortNameOf(org))}</span></nav>`);
  out.push('<a class="org-back" href="/#archive">← 아카이브로</a>');
  out.push("</header>");
  out.push('<main id="org-main" class="org-page">');
  out.push('<article class="org-article">');
  out.push(`<p class="org-kicker" style="--s-color:${esc(stream.color || "#c8a45c")}">` +
    `<span class="chip">${esc(stream.name)}</span><span class="chip">${esc(TRADITION_LABEL[org.tradition] || org.tradition)}</span>` +
    (org.badges || []).map((b) => `<span class="badge neutral">${esc(b)}</span>`).join("") +
    "</p>");
  out.push(`<h1>${esc(org.name)}</h1>`);
  if (aliases.length) {
    out.push(`<p class="org-aliases">다른 이름 — ${aliases.map((a) => esc(a)).join(" · ")}</p>`);
  }
  out.push(`<p class="org-def">${esc(def)}</p>`);
  /* defNote:false 항목은 정의 아래 고지를 두지 않는다 (형사 판결이 핵심인 사건 항목 등). 고지 성격은 교단 결의 섹션에 적는다. */
  if (org.defNote !== false) out.push(`<p class="org-def-note">${esc(DISCLAIMER_SENTENCE)}</p>`);
  out.push(`<dl class="org-facts">${facts}</dl>`);
  out.push(qaSection(org, data));

  if ((org.doctrine || []).length) {
    const h = nonChristian ? "교리·주장" : catholic ? "주장·논란" : "교리 문제";
    out.push(`<section class="org-section" id="doctrine"><h2>${h}</h2><ul>` +
      org.doctrine.map((d) => `<li>${esc(d)}</li>`).join("") + "</ul></section>");
  }

  if ((org.denomRulings || []).length && !nonChristian) {
    const denomNote = org.defNote === false
      ? '<p class="org-note">교단 결의는 교단의 신학적 판단이며 법적 유죄 판단이 아닙니다. 이 항목의 형사 사건은 법원 판결로, 아래 \'사건·판결\' 표에서 구분했습니다.</p>'
      : "";
    out.push('<section class="org-section" id="denom"><h2>교단 결의 ' +
      `<span class="org-h2-sub">${org.denomRulings.length}건 · 신학적 판단</span></h2>` + denomNote +
      '<div class="table-scroll"><table class="org-table"><thead><tr><th scope="col">교단</th>' +
      '<th scope="col">연도</th><th scope="col">수위</th><th scope="col">비고</th></tr></thead><tbody>' +
      org.denomRulings.map((r) => {
        const lv = levelOf(data, r.level);
        return `<tr><td data-label="교단">${esc(r.body)}</td><td data-label="연도">${r.year ? esc(String(r.year)) : "—"}</td>` +
          `<td data-label="수위"><span class="badge ${esc(lv.tone)}">${esc(r.level)}</span></td>` +
          `<td data-label="비고">${esc(r.note || "")}</td></tr>`;
      }).join("") + "</tbody></table></div></section>");
  }

  if ((org.catholicRulings || []).length) {
    out.push('<section class="org-section" id="catholic"><h2>천주교 교령·공문 ' +
      `<span class="org-h2-sub">${org.catholicRulings.length}건</span></h2>` +
      '<div class="table-scroll"><table class="org-table"><thead><tr><th scope="col">교구·기관</th>' +
      '<th scope="col">종류</th><th scope="col">연도</th><th scope="col">비고</th></tr></thead><tbody>' +
      org.catholicRulings.map((r) =>
        `<tr><td data-label="교구·기관">${esc(r.body)}</td><td data-label="종류">${esc(r.kind || "교령")}</td>` +
        `<td data-label="연도">${r.year ? esc(String(r.year)) : "—"}</td><td data-label="비고">${esc(r.note || "")}</td></tr>`).join("") +
      "</tbody></table></div></section>");
  }

  if ((org.churchRulings || []).length) {
    out.push('<section class="org-section" id="church"><h2>교계 규정 ' +
      `<span class="org-h2-sub">${org.churchRulings.length}건</span></h2>` +
      '<div class="table-scroll"><table class="org-table"><thead><tr><th scope="col">교단</th>' +
      '<th scope="col">수위</th><th scope="col">연도</th><th scope="col">비고</th></tr></thead><tbody>' +
      org.churchRulings.map((r) =>
        `<tr><td data-label="교단">${esc(r.body)}</td><td data-label="수위">${esc(r.level)}</td>` +
        `<td data-label="연도">${r.year ? esc(String(r.year)) : "—"}</td><td data-label="비고">${esc(r.note || "")}</td></tr>`).join("") +
      "</tbody></table></div></section>");
  }

  if ((org.cases || []).length) {
    out.push('<section class="org-section" id="cases"><h2>사건·판결 ' +
      `<span class="org-h2-sub">${org.cases.length}건</span></h2>` +
      '<p class="org-note">확정 판결과 재판 중인 사건을 구분했습니다. 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다.</p>' +
      '<div class="table-scroll"><table class="org-table org-table-cases"><thead><tr><th scope="col">날짜</th>' +
      '<th scope="col">법원</th><th scope="col">사건</th><th scope="col">결과</th><th scope="col">상태</th></tr></thead><tbody>' +
      org.cases.map((c) => {
        const st = caseStateLabel(c.state);
        return `<tr><td class="nowrap" data-label="날짜">${esc(dateLabel(c.date))}</td>` +
          `<td class="nowrap" data-label="법원">${esc(c.court || "—")}</td>` +
          `<td data-label="사건">${esc(c.title)}${c.note ? `<span class="dim">${esc(c.note)}</span>` : ""}</td>` +
          `<td data-label="결과">${esc(c.result)}</td>` +
          `<td class="nowrap" data-label="상태"><span class="state ${esc(st.tone)}">${esc(st.text)}</span></td></tr>`;
      }).join("") + "</tbody></table></div></section>");
  }

  if ((org.experts || []).length) {
    out.push('<section class="org-section" id="experts"><h2>전문가 진단 ' +
      '<span class="org-h2-sub">연구·보도</span></h2><ul>' +
      org.experts.map((e) => `<li><strong>${esc(e.who)}</strong> — ${esc(e.text)}</li>`).join("") +
      "</ul></section>");
  }

  out.push(symbolsSection(org, data));

  if (org.caution) {
    out.push(`<section class="org-section"><div class="org-caution"><strong>주의</strong> ${esc(org.caution)}</div></section>`);
  }

  if ((org.sources || []).length) {
    out.push('<section class="org-section" id="sources"><h2>출처 ' +
      `<span class="org-h2-sub">${org.sources.length}건</span></h2>` +
      '<ol class="org-sources">' +
      org.sources.map((s) =>
        `<li><span class="outlet">${esc(s.outlet)}</span>` +
        `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>` +
        `<span class="when">${esc(dateLabel(s.date))}</span></li>`).join("") +
      "</ol>" +
      `<p class="org-updated">기록 기준일 <time datetime="${esc(data.updated)}">${esc(dateLabel(data.updated))}</time> · ` +
      `${org.sources.length}건의 공적 출처를 바탕으로 정리했습니다.</p></section>`);
  }

  const faq = faqSection(org);
  if (faq) out.push(faq);

  out.push(relatedSection(org, data));
  out.push("</article>");
  out.push("</main>");

  out.push('<footer class="site-foot">');
  out.push('<div class="foot-grid"><div><h2>이 아카이브에 대하여</h2>' +
    "<p>국내 사이비·이단 계보와 비기독교 신흥종교, 그 공적 기록을 정리한 아카이브입니다. " +
    "교리 판단과 법적 판단을 구분하고, 확인되지 않은 사안은 '미확인'으로 남겼습니다.</p></div>" +
    '<div><h2>주요 출처</h2><ul class="foot-links">' +
    '<li><a href="https://new.pck.or.kr/bbs/board.php?bo_table=SM02_18_06" target="_blank" rel="noopener">예장합동 총회 이단사이비대책위 자료실</a></li>' +
    '<li><a href="https://www.savethecult.kr/projects-3" target="_blank" rel="noopener">부산성시화 이단상담소</a></li>' +
    '<li><a href="http://www.hdjk.co.kr" target="_blank" rel="noopener">현대종교</a></li>' +
    '<li><a href="https://www.law.go.kr" target="_blank" rel="noopener">국가법령정보센터 (판례)</a></li>' +
    "</ul></div></div>");
  out.push('<p class="disclaimer"><strong>고지</strong> — 이 문서는 연구·예방 목적의 정리이며 특정 개인을 공격할 목적이 아닙니다. \'' +
    "이단' 표기는 해당 교단의 신학적 판단이고, 비기독교 신흥종교에는 쓰지 않았습니다. 형사 사건은 확정 판결과 재판 중인 사건을 " +
    "구분했습니다. 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다. 당사자 측 반론이 있는 경우 함께 적었습니다.</p>");
  out.push(`<p class="colophon">기록 기준일 ${esc(dateLabel(data.updated))} · 데이터: 공개 보도·판결·교단 결의·공식 사이트 (` +
    "쿠키 없는 Umami 방문 통계만 사용 · 외부 폰트·CDN·광고 추적 없음)</p>");
  out.push("</footer>");
  out.push("</body>");
  out.push("</html>");
  return out.join("\n") + "\n";
}

/* ---------- 사이트맵 ---------- */

export function sitemapXml(data) {
  const urls = [
    { loc: `${SITE}/`, priority: "1.0" },
    ...data.orgs.map((o) => ({ loc: canonicalOf(o.id), priority: "0.8" })),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) =>
      `  <url><loc>${u.loc}</loc><lastmod>${data.updated}</lastmod><priority>${u.priority}</priority></url>`),
    "</urlset>",
    "",
  ].join("\n");
}

/* ---------- 첫 화면의 단체 전체 목록 ---------- */

export function indexBlock(data) {
  const groups = data.streams
    .map((s) => ({ stream: s, orgs: data.orgs.filter((o) => o.stream === s.id) }))
    .filter((g) => g.orgs.length);
  const known = new Set(data.streams.map((s) => s.id));
  const orphan = data.orgs.filter((o) => !known.has(o.stream));
  if (orphan.length) groups.push({ stream: { name: "기타", color: "#8e97a4" }, orgs: orphan });

  const body = groups.map((g) =>
    `<div class="org-index-group" style="--s-color:${esc(g.stream.color || "#c8a45c")}">` +
    `<h4>${esc(g.stream.name)} <span class="n">${g.orgs.length}</span></h4><ul>` +
    g.orgs.map((o) =>
      `<li><a href="/org/${esc(o.id)}/"><span class="nm">${esc(shortNameOf(o))}</span>` +
      `<span class="full">${esc(o.name)}</span></a></li>`).join("") +
    "</ul></div>").join("\n");

  return [
    START_MARK,
    '<section class="org-index" id="org-index" aria-labelledby="org-index-title">',
    '  <details class="org-index-details">',
    "    <summary>",
    `      <h2 id="org-index-title">단체 전체 목록 <span class="section-sub">${data.orgs.length}곳 · 단체별 기록</span></h2>`,
    "      <span class=\"fold-hint\">목록의 링크를 누르면 단체마다 따로 정리한 기록 페이지가 열립니다. 카드에서 여는 상세와 같은 기록(교리·교단 결의·판결·출처)을 글로 담았습니다.</span>",
    "    </summary>",
    '    <div class="org-index-groups">',
    body,
    "    </div>",
    "  </details>",
    "</section>",
    END_MARK,
  ].join("\n");
}

/* ---------- 스크립트 없이도 첫 화면에서 단체 페이지로 갈 수 있게 ---------- */

export function noscriptBlock(data) {
  const links = data.orgs.map((o) =>
    `<a href="/org/${esc(o.id)}/">${esc(shortNameOf(o))}</a>`).join(" · ");
  return [
    NOSCRIPT_START,
    `  <p class="noscript-list"><strong>단체 ${data.orgs.length}곳 — 단체별 기록</strong> ${links}</p>`,
    NOSCRIPT_END,
  ].join("\n");
}

/* ---------- llms.txt (이슈 #22) ---------- */

/** 데이터에 있는 것만 수치로 만든다 — 손으로 적은 숫자가 데이터와 어그러지지 않게. */
export function llmsStats(data) {
  const count = (key) => data.orgs.reduce((n, o) => n + (o[key] || []).length, 0);
  const cases = data.orgs.flatMap((o) => o.cases || []);
  return {
    orgs: data.orgs.length,
    nodes: data.nodes.length,
    streams: data.streams.length,
    fronts: data.fronts.length,
    frontChannels: (data.frontChannels || []).length,
    frontTactics: data.fronts.filter((f) => f.tactics && f.tactics.intro).length,
    places: data.locations.length,
    placeOrgs: new Set(data.locations.map((f) => f.properties.orgId)).size,
    signals: data.tactics.reduce((n, g) => n + (g.signatures || []).length, 0),
    denom: count("denomRulings"),
    catholic: count("catholicRulings"),
    church: count("churchRulings"),
    cases: cases.length,
    casesFinal: cases.filter((c) => c.state === "확정").length,
    casesOpen: cases.filter((c) => c.open === true).length,
    sources: count("sources"),
    scenarios: (data.scenarios || []).length,
    scenarioSteps: (data.scenarios || []).reduce((n, sc) => n + (sc.nodes || []).length, 0),
    faqOrgs: data.orgs.filter((o) => faqItemsOf(o).length >= 2).length,
    faqQuestions: data.orgs.reduce((n, o) => n + faqItemsOf(o).length, 0),
    timeline: (data.timeline || []).length,
  };
}

/** llms.txt 의 데이터 링크 — 파일이 실제로 있는 것만 넣는다(validate 가 대조). */
export const LLMS_DATA_FILES = [
  ["data/orgs.json", (s) => `단체 ${s.orgs}곳의 정식명·별칭·요약·교리·교단 결의·사건·출처 — 화면 카드와 같은 원본(updated 포함)`],  ["data/front-groups.json", (s) => `위장·유관 기관 ${s.fronts}곳의 모체 단체·관계 유형·접근 창구 ${s.frontChannels}종과 기관별 포교·접근 수법`],
  ["data/tactics-by-group.json", (s) => `단체별 포교 접근과 그 단체에서만 확인된 감별 신호 ${s.signals}건 — 근거 등급(A~D)과 출처 포함`],
  ["data/symbols.json", (s) => `표식 구조 도식 ${s.orgs}곳 — 도형·색·의미·현장 표기. 공식 로고·등록상표는 복제하지 않음`],
  ["data/locations.geojson", (s) => `공개된 공식 본부·연수원 좌표 ${s.places}곳 (GeoJSON, Point)`],
  ["data/rulings.json", () => "교단 결의 수위 정의와 판결 타임라인 — 확정·재판 중 구분"],
  ["data/scenarios.json", (s) => `포교 접근 시나리오 ${s.scenarios}개 경로·${s.scenarioSteps}단계. 단계별 상황·감별 신호 참조·대응(계속/선 긋기)·종료. 설득 문구 없음`],
];

/** 보탬 링크 — 이슈 #22 의 6개 목록 밖, 같은 데이터의 다른 형식. */
export const LLMS_EXTRA_FILES = [
  ["data/timeline.json", (s) => `최근 동향 타임라인 ${s.timeline}건 — 판결·수사·교단 결의·공적 조치·당사자 반응, 항목별 출처`],
  ["data/lineage.json", (s) => `계보 노드 ${s.nodes}·링크`],
  ["data/locations.csv", () => "거점 표 (CSV)"],
  ["data/tactics.json", () => "여러 단체가 함께 쓰는 공통 수법"],
];

export function llmsTxt(data) {
  const s = llmsStats(data);
  const fileLine = ([f, desc]) => `- [${f}](${SITE}/${f}) — ${desc(s)}`;
  return [
    "# kult-archive",
    "",
    "> 국내 사이비·이단과 비기독교 신흥종교의 계보·교단 결의·판결·포교 수법을 공적 기록으로 정리한 정적 웹 아카이브.",
    "> 교단의 신학적 판단과 법정 판단을 구분했고, 확인되지 않은 사안은 확인되지 않았다고 적었습니다.",
    "",
    `기록 기준일 ${data.updated} · ${SITE}/`,
    "",
    "## 무엇이 있나",
    "",
    `- 단체 ${s.orgs}곳 — 단체마다 요약·교리·교단 결의·사건·출처를 담은 정적 페이지 ${SITE}/org/<id>/`,
    `- 계보 ${s.nodes}노드 · 흐름 ${s.streams}개 — 신비주의 계열부터 2020년대까지 이어지는 계보도`,
    `- 위장·유관 도감 ${s.fronts}곳 — 모체 단체와의 관계 유형을 공적 근거로 붙이고, 기관마다 접근 창구·포교 수법을 적은 목록`,
    `- 부록 기관 접근 창구 ${s.frontChannels}종 — 봉사·행사·강좌·진학·기업·언론·교계·교리로 나눈 자리별 접근 방식(기관 ${s.frontTactics}곳)`,
    `- 거점 ${s.places}곳(단체 ${s.placeOrgs}곳) — 공개된 공식 본부·연수원 좌표`,
    `- 감별 신호 ${s.signals}건 — 단체에서만 확인된 포교 접근 신호, 근거 등급 포함`,
    `- 포교 시나리오 ${s.scenarios}개 경로 · ${s.scenarioSteps}단계 — 단계별 접근 신호와 대응(계속/선 긋기) 훈련, 감별용`,
    `- 교단 결의 ${s.denom}건 · 천주교 교령·공문 ${s.catholic}건 · 교계 규정 ${s.church}건 · ` +
      `형사 사건·수사 ${s.cases}건(그중 확정 ${s.casesFinal} · 재판 중 ${s.casesOpen})`,
    `- 공적 출처 ${s.sources}건 — 보도·판결·교단 결의·공식 사이트`,
    `- 질문형 FAQ — 단체 ${s.faqOrgs}곳 · ${s.faqQuestions}문항 (단체 페이지마다 화면 텍스트 + FAQPage 구조화 데이터)`,
    `- 최근 동향 타임라인 ${s.timeline}건 — 판결·수사·교단 결의·공적 조치·당사자 반응을 날짜순으로`,
    "",
    "## 데이터",
    "",
    ...LLMS_DATA_FILES.map(fileLine),
    "",
    `더 — ${LLMS_EXTRA_FILES.map(([f, d]) => `[${f}](${SITE}/${f}) ${d(s)}`).join(" · ")}`,
    "",
    "## FAQ",
    "",
    `단체 페이지 ${SITE}/org/<id>/마다 '자주 묻는 질문' 블록(${s.faqOrgs}곳 · ${s.faqQuestions}문항)이 정적 HTML에 있습니다. ` +
      "질문은 '이단으로 결의된 기록이 있나요?'처럼 공적 기록의 존재와 수위를 묻고(비기독교 신흥종교·천주교 교령 사례는 질문 자체가 다릅니다), " +
      "답변은 각 페이지에 정리한 교단 결의·교령·교계 규정·사건·판결·출처 기록으로만 적었습니다. 새로운 판단은 없습니다. " +
      "같은 문항·답변이 FAQPage JSON-LD(#faq)에도 그대로 들어 있습니다. 인용할 때는 답변과 함께 고지(" +
      "'이단'은 해당 교단의 신학적 판단이며 법적 유죄 판단이 아니다)를 밝혀 주세요.",
    "",
    "## 읽을 때",
    "",
    `**${LLMS_READ_NOTE}**`,
    "",
    "확정 판결과 재판 중인 사건을 구분했고, 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다. " +
      "비기독교 신흥종교에는 '이단' 표기를 쓰지 않았습니다.",
    "",
  ].join("\n");
}

/* ---------- 첫 화면의 수치 (정적 HTML 하드코딩 방지) ----------/

/**
 * `<!--count:key-->…<!--/count:key-->` 안쪽을 데이터에서 센 값으로 바꾼다.
 *  손으로 적은 '단체 40' 같은 수치가 데이터와 어긋나지 않게, 수치는 전부 여기서 나온다.
 *  build 가 바꾸고, validate·npm test 가 마커 안쪽이 데이터와 같은지 검사한다.
 */
export function countValues(data) {
  const s = llmsStats(data);
  const steps = (data.scenarios || []).map((sc) => (sc.nodes || []).length);
  const min = steps.length ? Math.min(...steps) : 0;
  const max = steps.length ? Math.max(...steps) : 0;
  return {
    orgs: String(s.orgs),
    symbols: String((data.symbols || []).length),
    fronts: String(s.fronts),
    signals: String(s.signals),
    scenarios: String(s.scenarios),
    "scenario-steps": min === max ? String(min) : `${min}~${max}`,
  };
}

/** 첫 화면에 반드시 있어야 하는 마커 — validate 가 이 목록으로 검사한다. */
export const REQUIRED_COUNT_KEYS = ["orgs", "symbols", "fronts", "signals", "scenarios", "scenario-steps"];

/** 마커 한 쌍 — 키 이름은 소문자·하이픈만. */
export const COUNT_RE = /<!--\s*count:([a-z-]+)\s*-->([\s\S]*?)<!--\s*\/count:\1\s*-->/g;

export function withCounts(html, values) {
  const keys = [];
  const unknown = [];
  const out = String(html).replace(COUNT_RE, (_m, key) => {
    if (!(key in values)) {
      unknown.push(key);
      return _m;
    }
    keys.push(key);
    return `<!--count:${key}-->${values[key]}<!--/count:${key}-->`;
  });
  return { html: out, keys, unknown };
}

/* ---------- 쓰기 ---------- */

export async function buildAll() {
  const data = await loadData();
  const ids = data.orgs.map((o) => o.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) throw new Error(`단체 id 중복: ${dupes.join(", ")}`);
  const titles = new Set();
  const descs = new Set();
  for (const org of data.orgs) {
    const t = titleOf(org);
    const d = descriptionOf(org);
    if (titles.has(t)) throw new Error(`title 중복: ${t}`);
    if (descs.has(d)) throw new Error(`description 중복: ${org.id}`);
    titles.add(t);
    descs.add(d);
  }

  for (const org of data.orgs) {
    const dir = join(PUBLIC, "org", org.id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "index.html"), pageHtml(org, data), "utf8");
  }

  await writeFile(join(PUBLIC, "sitemap.xml"), sitemapXml(data), "utf8");

  const indexPath = join(PUBLIC, "index.html");
  let indexHtml = await readFile(indexPath, "utf8");
  for (const [startMark, endMark, makeBlock] of [
    [START_MARK, END_MARK, indexBlock],
    [NOSCRIPT_START, NOSCRIPT_END, noscriptBlock],
    [JSONLD_START, JSONLD_END, siteJsonLdHtml],
  ]) {
    const start = indexHtml.indexOf(startMark);
    const end = indexHtml.indexOf(endMark);
    if (start === -1 || end === -1 || end < start) {
      throw new Error(`public/index.html 에 ${startMark} 마커가 없습니다`);
    }
    indexHtml = indexHtml.slice(0, start) + makeBlock(data) + indexHtml.slice(end + endMark.length);
  }
  const upd = withUpdated(indexHtml, updatedLabel(data.updated));
  if (upd.count !== 2) {
    throw new Error(`public/index.html 에 ${UPDATED_START}…${UPDATED_END} 쌍이 ${upd.count}개 — 2개(머리·푸터)가 필요합니다`);
  }
  indexHtml = upd.html;
  const counts = withCounts(indexHtml, countValues(data));
  if (counts.unknown.length) {
    throw new Error(`public/index.html 에 모르는 count 마커: ${counts.unknown.join(", ")}`);
  }
  const missingCounts = REQUIRED_COUNT_KEYS.filter((k) => !counts.keys.includes(k));
  if (missingCounts.length) {
    throw new Error(`public/index.html 에 count 마커가 없습니다: ${missingCounts.join(", ")}`);
  }
  indexHtml = counts.html;
  await writeFile(indexPath, indexHtml, "utf8");

  const nfPath = join(PUBLIC, "404.html");
  const nfUpd = withUpdated(await readFile(nfPath, "utf8"), updatedLabel(data.updated));
  if (nfUpd.count !== 1) {
    throw new Error(`public/404.html 에 ${UPDATED_START}…${UPDATED_END} 쌍이 ${nfUpd.count}개 — 1개(푸터)가 필요합니다`);
  }
  await writeFile(nfPath, nfUpd.html, "utf8");

  await writeFile(join(PUBLIC, "llms.txt"), llmsTxt(data), "utf8");

  const faqOrgs = data.orgs.filter((o) => faqItemsOf(o).length >= 2).length;
  return {
    pages: data.orgs.length,
    sitemapUrls: data.orgs.length + 1,
    indexLinks: data.orgs.length,
    jsonLdBlocks: data.orgs.length * 3 + faqOrgs,
    faqOrgs,
    llmsDataLinks: LLMS_DATA_FILES.length,
    countMarkers: counts.keys.length,
    updatedMarkers: upd.count + nfUpd.count,
    updated: data.updated,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  buildAll().then((r) => {
    console.log(`  단체 정적 페이지 ${r.pages}개 · sitemap ${r.sitemapUrls} URL · 첫 화면 목록 링크 ${r.indexLinks}개`);
    console.log(`  JSON-LD — 단체 페이지 ${r.pages}장 × 3블록(Organization·WebPage·BreadcrumbList) + FAQPage ${r.faqOrgs}장 + 첫 화면 4블록`);
    console.log(`  llms.txt — 데이터 링크 ${r.llmsDataLinks}개 · 첫 화면 날짜 마커 ${r.updatedMarkers}곳 치환`);
    console.log(`  첫 화면 수치 마커 ${r.countMarkers}곳 — 데이터에서 센 값으로 치환`);
    console.log(`  기록 기준일 ${r.updated}`);
  }).catch((err) => {
    console.error("빌드 실패:", err.message);
    process.exit(1);
  });
}
