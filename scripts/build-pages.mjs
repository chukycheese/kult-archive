#!/usr/bin/env node
/**
 * kult-archive — 단체 정적 페이지 빌드
 *
 * 데이터(orgs·lineage·symbols·front-groups·locations·rulings)를 읽어
 *   1) public/org/<id>/index.html — 단체 40곳 정적 페이지
 *   2) public/sitemap.xml        — / + /org/<id>/ 41개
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
  orgJsonLd, jsonLdHtml, siteJsonLdHtml, JSONLD_START, JSONLD_END,
} from "./build-jsonld.mjs";

export const SITE = "https://kult-archive.inkstone.workers.dev";
export const SITE_NAME = "kult-archive";
export const TITLE_SUFFIX = "국내 사이비·이단 계보 아카이브";
export const DISCLAIMER_SENTENCE = "교단의 신학적 판단이며 법적 유죄 판단이 아니다.";
export const START_MARK = "<!-- org-index:start -->";
export const END_MARK = "<!-- org-index:end -->";
export const NOSCRIPT_START = "<!-- org-index-noscript:start -->";
export const NOSCRIPT_END = "<!-- org-index-noscript:end -->";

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
  const [orgs, lineage, rulings, symbols, fronts, locations] = await Promise.all([
    readJson("public/data/orgs.json"),
    readJson("public/data/lineage.json"),
    readJson("public/data/rulings.json"),
    readJson("public/data/symbols.json"),
    readJson("public/data/front-groups.json"),
    readJson("public/data/locations.geojson"),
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
    locations: locations.features || [],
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

/** 사건 상태 라벨 — 앱의 단체 상세와 같은 문구. */
function caseStateLabel(state) {
  if (state === "확정") return { text: "확정", tone: "final" };
  if (state === "해산확정") return { text: "해산 확정", tone: "final" };
  if (state === "1심") return { text: "1심 선고", tone: "pending" };
  if (state === "진행중") return { text: "재판 중", tone: "pending" };
  if (state === "수사") return { text: "수사 중", tone: "pending" };
  if (state === "불기소") return { text: "불기소", tone: "clear" };
  return { text: state || "—", tone: "civil" };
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
      '<a href="/#archive">단체 아카이브</a>의 표식 갤러리에서 수록된 40개 단체를 볼 수 있습니다.</p></section>';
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
        `<li><a href="/org/${esc(o.id)}/">${esc(shortNameOf(o))}</a></li>`).join("") + "</ul>"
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
    '<li><a href="/#archive">단체 40곳 전체</a></li>' +
    '<li><a href="/#rulings">교단 규정 · 판결</a></li>' +
    '<li><a href="/#tactics">포교 수법 · 예방</a></li>' +
    '<li><a href="/#quiz">감별 퀴즈</a></li>' +
    "</ul></div>");

  return '<nav class="org-related" aria-labelledby="related-title">' +
    '<h2 id="related-title">관련 기록</h2>' + blocks.join("\n") + "</nav>";
}

/* ---------- 페이지 ---------- */

export function pageHtml(org, data) {
  const stream = streamOf(data, org.stream);
  const def = firstSentence(org.summary);
  const rest = restSentences(org.summary);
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
  if (rest) out.push(`<p class="org-summary">${esc(rest)}</p>`);
  out.push(`<dl class="org-facts">${facts}</dl>`);

  if ((org.doctrine || []).length) {
    const h = nonChristian ? "교리·주장" : catholic ? "주장·논란" : "교리 문제";
    out.push(`<section class="org-section" id="doctrine"><h2>${h}</h2><ul>` +
      org.doctrine.map((d) => `<li>${esc(d)}</li>`).join("") + "</ul></section>");
  }

  if ((org.denomRulings || []).length && !nonChristian) {
    out.push('<section class="org-section" id="denom"><h2>교단 결의 ' +
      `<span class="org-h2-sub">${org.denomRulings.length}건 · 신학적 판단</span></h2>` +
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

  out.push(relatedSection(org, data));
  out.push("</article>");
  out.push("</main>");

  out.push('<footer class="site-foot">');
  out.push('<div class="foot-grid"><div><h2>이 아카이브에 대하여</h2>' +
    "<p>국내 사이비·이단 계보와 비기독교 신흥종교, 그 공적 기록을 정리한 정적 웹 아카이브입니다. " +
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
  out.push(`<p class="colophon">기록 기준일 ${esc(dateLabel(data.updated))} · 데이터: 공개 보도·판결·교단 결의·공식 사이트 · ` +
    "정적 웹 (외부 스크립트 없음)</p>");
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
    '  <div class="section-head tight">',
    `    <h2 id="org-index-title">단체 전체 목록 <span class="section-sub">${data.orgs.length}곳 · 정적 페이지</span></h2>`,
    "    <p>목록의 링크는 JavaScript 없이도 열리는 정적 페이지입니다. 카드에서 여는 상세와 같은 기록(교리·교단 결의·판결·출처)을 텍스트로 담았습니다.</p>",
    "  </div>",
    '  <div class="org-index-groups">',
    body,
    "  </div>",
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
    `  <p class="noscript-list"><strong>단체 ${data.orgs.length}곳 — 정적 페이지</strong> ${links}</p>`,
    NOSCRIPT_END,
  ].join("\n");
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
  await writeFile(indexPath, indexHtml, "utf8");

  return {
    pages: data.orgs.length,
    sitemapUrls: data.orgs.length + 1,
    indexLinks: data.orgs.length,
    jsonLdBlocks: data.orgs.length * 3,
    updated: data.updated,
  };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  buildAll().then((r) => {
    console.log(`  단체 정적 페이지 ${r.pages}개 · sitemap ${r.sitemapUrls} URL · 첫 화면 목록 링크 ${r.indexLinks}개`);
    console.log(`  JSON-LD — 단체 페이지 ${r.pages}장 × 3블록(Organization·WebPage·BreadcrumbList) + 첫 화면 4블록`);
    console.log(`  기록 기준일 ${r.updated}`);
  }).catch((err) => {
    console.error("빌드 실패:", err.message);
    process.exit(1);
  });
}
