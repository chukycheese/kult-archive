#!/usr/bin/env node
/**
 * kult-archive — JSON-LD 구조화 데이터 (이슈 #21)
 *
 * 데이터에서 기계가 읽을 수 있는 스키마를 만든다. 결과물은 build-pages.mjs가
 * 단체 정적 페이지(`/org/<id>/`)와 첫 화면(`/`)의 HTML에 넣는다. 결과를 커밋한다.
 *
 *   /org/<id>/  — Organization · WebPage(+dateModified·citation) · BreadcrumbList · FAQPage
 *   /           — Organization(발행자) · WebSite · ItemList(단체 40) · Dataset(내보내기 3종)
 *
 * FAQPage는 CKCZ-145에서 단체 페이지에만 쓴다(첫 화면에는 넣지 않는다).
 * 이전 결정(이슈 #21)은 "Q. 이 단체는 이단인가? A. 그렇다"처럼 기계가 읽는
 * 단정만 남는 것을 경계했다. 그래서 질문은 낙인이 아니라 공적 기록의 존재와
 * 수위를 묻고("이단으로 결의된 기록이 있나요?"), 답변은 본문에 이미 실린
 * 교단 결의·교령·교계 규정·사건·판결·출처 등급만 다시 적는다. 비기독교
 * 신흥종교에는 '이단' 질문 자체를 만들지 않는다. 화면에 보이는 FAQ 블록과
 * FAQPage 본문은 faqItemsOf() 하나를 공유해 글자 그대로 일치한다.
 *
 * 쓰지 않는 타입과 이유(이슈 #21 제약):
 *   - LocalBusiness 종교 단체 거점을 영업장으로 선언하는 셈이고 주소·영업시간 요건도 없다.
 *   - Article/NewsArticle/HowTo  뉴스 사이트가 아니고(저자·headline·이미지 요건 미충족),
 *                  HowTo는 리치 결과가 종료됐다.
 *   - potentialAction: SearchAction  검색이 URL로 동작하지 않는다(JS 내부 검색).
 *
 * 제약: 민감 서술(교단 결의·판결·수사)은 Organization.description에 넣지 않는다.
 * 설명은 "무엇인가" 한 문장 + 고지 한 문장까지다. 나머지는 본문과 citation에 있다.
 */
export const SITE = "https://kult-archive.inkstone.workers.dev";
export const DISCLAIMER = "교단의 신학적 판단이며 법적 유죄 판단이 아니다.";
export const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
export const JSONLD_START = "<!-- jsonld:start -->";
export const JSONLD_END = "<!-- jsonld:end -->";
export const PUBLISHER_ID = `${SITE}/#publisher`;
export const WEBSITE_ID = `${SITE}/#website`;

/** 쓰지 않는 스키마 타입 — 생성물·public/ 어디에도 문자열이 없어야 한다(FAQPage는 단체 페이지에만 허용). */
export const BANNED_TYPES = ["LocalBusiness", "Article", "NewsArticle", "HowTo"];

/**
 * 사건·판결·수사 어휘. 요약 첫 문장에 이런 말이 있으면 Organization.description에
 * 그대로 쓰지 않고 중립 문장으로 대체한다(이슈 #21 제약 5).
 */
const CASE_TERMS = /(판결|기소|구속|유죄|무죄|사건|소송|폭행|감금|수사|재판|피소|고소|처벌|징역|벌금|배상|영장|압수수색)/;

/* ---------- 문자열 ---------- */

export function firstSentence(text) {
  const s = String(text || "").trim();
  const m = s.match(/^[\s\S]*?[.!?](?=\s|$)/);
  return (m ? m[0] : s).trim();
}

export function canonicalOf(id) {
  return `${SITE}/org/${id}/`;
}

/* ---------- 정규화 ---------- */

/**
 * `founded`는 자유 서술이다(`"1984. 3. 14"`, `"1980년대"`, `"1962 대구 → 1981. 11."`).
 * 선두 4자리 연도만 읽고, 날짜 형태(`YYYY. M. D.`)면 ISO 날짜로 쓴다. 불명이면 null(필드 생략).
 *   "1984. 3. 14"            → "1984-03-14"
 *   "1969. 11. 30. 서울 …"   → "1969-11-30"
 *   "1964. 4. (부산)"        → "1964"   (월까지만 있는 값은 연도로 줄인다 — 이슈 규칙)
 *   "1980년대 후반"          → "1980"
 *   "19세기 미국 …"          → null     (선두 4자리 연도 없음)
 */
export function foundingDateOf(org) {
  const raw = String((org && org.founded) || "").trim();
  const full = raw.match(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})(?!\d)\.?/);
  if (full) {
    const [y, m, d] = [full[1], full[2].padStart(2, "0"), full[3].padStart(2, "0")];
    const dt = new Date(`${y}-${m}-${d}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === `${y}-${m}-${d}`) {
      return `${y}-${m}-${d}`;
    }
  }
  const year = raw.match(/^(\d{4})(?!\d)/);
  return year ? year[1] : null;
}

/**
 * Organization.description — "무엇인가" 한 문장 + 고지 한 문장.
 * 요약 첫 문장이 사건 서술이면(예: 은혜로교회) 중립 문장으로 바꾼다.
 */
export function organizationDescriptionOf(org, streamName) {
  const first = firstSentence(org && org.summary);
  const core = first && !CASE_TERMS.test(first)
    ? first
    : `${org.short || org.name} — ${streamName} 계보의 단체.`;
  return `${core} ${DISCLAIMER}`;
}

/**
 * sameAs — 표식 자료의 공식·참조 URL(40/40). front-groups.official은 쓰지 않는다
 * (단체와 그 위장·유관 기관은 다른 대상).
 */
export function sameAsOf(org, symbols) {
  const sym = (symbols || []).find((s) => s.orgId === org.id);
  const url = sym && sym.official && sym.official.url;
  return typeof url === "string" && /^https?:\/\/[^\s"'<>]+$/.test(url) ? [url] : [];
}

/* ---------- 노드 ---------- */

export function organizationNode(org, data, streamName) {
  const url = canonicalOf(org.id);
  const node = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${url}#organization`,
    name: org.name,
    url,
    description: organizationDescriptionOf(org, streamName),
  };
  const aliases = (org.aliases || []).filter(Boolean);
  if (aliases.length) node.alternateName = aliases;
  const founded = foundingDateOf(org);
  if (founded) node.foundingDate = founded;
  if (org.hq) {
    node.address = { "@type": "PostalAddress", addressLocality: org.hq };
  }
  const sameAs = sameAsOf(org, data.symbols);
  if (sameAs.length) node.sameAs = sameAs;
  return node;
}

export function webPageNode(org, data, ctx) {
  const url = canonicalOf(org.id);
  const citations = [...new Set((org.sources || []).map((s) => s.url).filter(Boolean))];
  const node = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: ctx.title,
    description: ctx.description,
    inLanguage: "ko",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": `${url}#organization` },
    mainEntity: { "@id": `${url}#organization` },
    breadcrumb: { "@id": `${url}#breadcrumb` },
    dateModified: data.updated,
  };
  if (citations.length) node.citation = citations;
  return node;
}

export function breadcrumbNode(org) {
  const url = canonicalOf(org.id);
  const short = org.short || org.name;
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "@id": `${url}#breadcrumb`,
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "kult-archive", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "단체 아카이브", item: `${SITE}/#archive` },
      { "@type": "ListItem", position: 3, name: short, item: url },
    ],
  };
}

/* ---------- 질문형 FAQ (CKCZ-145) ---------- */

const LEVEL_ORDER = ["이단", "이단성", "예의주시", "참여자제", "미규정"];

/** 문자 수 기준으로 자르고, 낱말 경계에서 줄인 뒤 말줄임표를 붙인다(build-pages의 clip과 같은 규칙). */
function clip(text, max) {
  const chars = Array.from(String(text || ""));
  if (chars.length <= max) return chars.join("");
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,\s]+$/, "") + "…";
}

/** 최고 규정 수위 — core.js topLevel과 같은 규칙(낮은 인덱스가 강한 수위). */
function topLevelOf(org) {
  const rulings = org.denomRulings || [];
  if (!rulings.length) return "미규정";
  let best = "미규정";
  for (const r of rulings) {
    const rank = (v) => { const i = LEVEL_ORDER.indexOf(v); return i === -1 ? LEVEL_ORDER.length : i; };
    if (rank(r.level) < rank(best)) best = r.level;
  }
  return best;
}

function rulingCountsText(rulings) {
  const counts = new Map();
  for (const r of rulings) counts.set(r.level, (counts.get(r.level) || 0) + 1);
  return LEVEL_ORDER.filter((lv) => counts.has(lv))
    .concat([...counts.keys()].filter((lv) => !LEVEL_ORDER.includes(lv)))
    .map((lv) => `${lv} ${counts.get(lv)}건`).join(" · ");
}

/** 이름 끝 글자에 받침이 있으면 '은', 없으면 '는'. */
function topicParticle(name) {
  const ch = String(name || "").trimEnd().slice(-1);
  const code = ch.codePointAt(0) || 0;
  const hasBatchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return hasBatchim ? "은" : "는";
}

function bodiesText(rulings, take = 3) {
  const seen = [];
  for (const r of rulings) if (r.body && !seen.includes(r.body)) seen.push(r.body);
  const head = seen.slice(0, take).join("·");
  return seen.length > take ? `${head} 등` : head;
}

/**
 * 단체 페이지 질문형 FAQ — 화면 블록과 FAQPage JSON-LD가 함께 쓰는 단일 소스.
 * 답변은 이미 수록된 내용(summary 첫 문장·doctrine·교단 결의·천주교 교령·
 * 교계 규정·사건·판결·출처 수)만 재구성한다. 새 주장·평가 없음.
 * 문구는 일반 독자용 설명문으로 쓰고 내부 데이터 표현은 쓰지 않는다.
 * 질문 3개: ① 결의(수위) 기록이 있나 ② 판단 근거(교리·주장)가 뭔가 ③ 판결·사건 기록이 뭔가.
 */
export function faqItemsOf(org, data) {
  const short = org.short || org.name;
  const nonChristian = org.tradition !== "기독교";
  const denom = org.denomRulings || [];
  const catholic = org.catholicRulings || [];
  const church = org.churchRulings || [];
  const cases = org.cases || [];
  const sources = (org.sources || []).length;

  let statusQ, statusA;
  if (catholic.length) {
    statusQ = `${short}에 천주교 교령·공문 기록이 있나요?`;
    const entries = catholic.slice(0, 3)
      .map((r) => `${r.body}${r.year ? ` ${r.year}년` : ""}`).join(" · ");
    statusA = `${entries}${catholic.length > 3 ? " 등" : ""} 천주교 교령·공문 ${catholic.length}건이 수록되어 있습니다. ` +
      "개신교 교단 결의가 아니라 천주교 교령·공문으로 다루었습니다.";
  } else if (denom.length) {
    statusQ = `${short}${topicParticle(short)} 이단으로 결의된 기록이 있나요?`;
    const hasHeresy = denom.some((r) => r.level === "이단");
    const lead = hasHeresy
      ? "이단 결의 기록이 있습니다."
      : "이단으로 결의된 기록은 없습니다.";
    const levels = [...new Set(denom.map((r) => r.level))];
    const levelSentence = levels.length === 1
      ? `결의 수위는 모두 '${levels[0]}'입니다.`
      : `결의 수위는 ${rulingCountsText(denom)}입니다.`;
    statusA = `${lead} ${bodiesText(denom)} ${denom.length}건의 교단 결의가 수록되어 있고, ${levelSentence} ` +
      `'이단'은 해당 교단의 신학적 판단이며 법적 유죄 판단이 아니다.`;
  } else if (church.length) {
    statusQ = `${short}에 교계 규정이 있나요?`;
    statusA = `${bodiesText(church)} 교계 규정 ${church.length}건(${rulingCountsText(church)})이 수록되어 있습니다. ` +
      `${short}${topicParticle(short)} 비기독교 신흥종교로 분류되며, '이단' 표기는 쓰지 않습니다.`;
  } else if (nonChristian) {
    statusQ = `${short}에 기독교 교단 결의가 있나요?`;
    statusA = `기독교 교단 결의는 수록되어 있지 않습니다. ${short}${topicParticle(short)} 비기독교 신흥종교로 분류되며, 이 아카이브에서는 '이단' 표기를 쓰지 않습니다.`;
  } else {
    statusQ = `${short}에 확인된 교단 결의가 있나요?`;
    statusA = `확인된 교단 결의는 없습니다. ${short}에 대한 기록은 관련 사건·판결 기록과 공적 출처 ${sources}건으로 정리되어 있습니다.`;
  }

  const doctrine = (org.doctrine || []).filter(Boolean);
  const basisA = `${firstSentence(org.summary)} ` +
    (doctrine.length ? `수록된 교리·주장으로는 ${doctrine.join("; ")} 등이 있습니다. ` : "") +
    `공적 출처 ${sources}건을 바탕으로 정리했습니다.`;

  let recordA;
  if (cases.length) {
    const fin = cases.filter((c) => c.state === "확정" || c.state === "해산확정").length;
    const open = cases.filter((c) => c.open === true).length;
    const first = cases.filter((c) => c.state === "1심" && c.open !== true).length;
    const bits = [];
    if (fin) bits.push(`확정 ${fin}건`);
    if (open) bits.push(`재판 중 ${open}건`);
    if (first) bits.push(`1심 선고 ${first}건`);
    const otherStates = new Map();
    for (const c of cases) {
      if (c.state === "확정" || c.state === "해산확정" || c.open === true || c.state === "1심") continue;
      otherStates.set(c.state, (otherStates.get(c.state) || 0) + 1);
    }
    for (const [state, n] of otherStates) bits.push(`${state} ${n}건`);
    const lead = bits.length
      ? `${bits.join(", ")}을 포함해 모두 ${cases.length}건의 사건·판결 기록이 있습니다.`
      : `${cases.length}건의 사건·판결 기록이 있습니다.`;
    const finals = cases.filter((c) => c.state === "확정" || c.state === "해산확정").slice(0, 2);
    const finText = finals.length
      ? `확정 기록으로는 ${finals.map((c) => c.title).join("; ")}${finals.length < fin ? " 등이" : "가"} 있습니다.`
      : "";
    recordA = [lead, finText, open ? "재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다." : ""]
      .filter(Boolean).join(" ");
  } else if (nonChristian) {
    recordA = `사건·판결 기록이 없습니다. ${short}${topicParticle(short)} 비기독교 신흥종교로 분류되며, 기록은 공적 출처 ${sources}건으로 정리되어 있습니다.`;
  } else {
    recordA = `사건·판결 기록이 없습니다. 공적 출처 ${sources}건으로 기록을 정리했습니다.`;
  }

  return [
    { q: statusQ, a: statusA },
    { q: `${short} 판단 근거는 무엇인가요?`, a: clip(basisA, 640) },
    { q: "어떤 판결·사건 기록이 있나요?", a: recordA },
  ].filter((it) => it.q.trim() && it.a.trim());
}

export function faqPageNode(org, data) {
  const items = faqItemsOf(org, data);
  if (items.length < 2) return null;
  const url = canonicalOf(org.id);
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    inLanguage: "ko",
    isPartOf: { "@id": `${url}#webpage` },
    about: { "@id": `${url}#organization` },
    mainEntity: items.map(({ q, a }) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
}

/** 단체 페이지 한 장의 JSON-LD — Organization · WebPage · BreadcrumbList · FAQPage(문항 2개 이상일 때). */
export function orgJsonLd(org, data, ctx) {
  const streamName = ctx.streamName;
  const nodes = [
    organizationNode(org, data, streamName),
    webPageNode(org, data, ctx),
    breadcrumbNode(org),
  ];
  const faq = faqPageNode(org, data);
  if (faq) nodes.push(faq);
  return nodes;
}

/* ---------- 첫 화면 ---------- */

/** 첫 화면 설명 — meta description·manifest·WebSite JSON-LD가 같은 문장을 쓴다.
 *  네이버 서치어드바이저 권장(80자 이내)에 맞춰 75자로 유지하고, 수록 단체 수가
 *  늘어나도 틀리지 않도록 고정 숫자를 넣지 않는다. */
export const SITE_DESCRIPTION =
  "국내 사이비·이단과 신흥종교의 계보·교단 결의·판결·포교 수법을 공적 기록으로 정리한 아카이브. 교단 판단과 법정 판단을 구분했습니다.";

export function siteDescriptionOf() {
  return SITE_DESCRIPTION;
}

export function publisherNode() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": PUBLISHER_ID,
    name: "kult-archive",
    url: `${SITE}/`,
    description: "국내 사이비·이단과 비기독교 신흥종교의 계보·공적 기록을 정리한 정적 웹 아카이브.",
  };
}

export function websiteNode(data) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: "kult-archive",
    alternateName: "국내 사이비·이단 · 신흥종교 계보 아카이브",
    url: `${SITE}/`,
    inLanguage: "ko",
    description: siteDescriptionOf(),
    publisher: { "@id": PUBLISHER_ID },
  };
}

export function itemListNode(data) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${SITE}/#org-list`,
    name: `단체 아카이브 ${data.orgs.length}곳`,
    numberOfItems: data.orgs.length,
    itemListOrder: "https://schema.org/ItemListUnordered",
    itemListElement: data.orgs.map((org, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: canonicalOf(org.id),
      name: org.name,
    })),
  };
}

export function datasetNode(data) {
  const places = (data.locations || []).length;
  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    "@id": `${SITE}/#dataset`,
    name: "kult-archive 거점·단체 데이터",
    description: `언론·백과·공식 사이트에 공개된 단체 ${data.orgs.length}곳의 공식 본부·연수원·역사적 거점 ${places}곳과 단체 기록(교리·교단 결의·사건·출처)을 GeoJSON·CSV·JSON으로 제공합니다. 좌표는 공개 주소를 바탕으로 한 근사값이고 정밀도는 항목마다 표기했습니다.`,
    url: `${SITE}/#map`,
    license: CC_BY,
    creator: { "@id": PUBLISHER_ID },
    publisher: { "@id": PUBLISHER_ID },
    isAccessibleForFree: true,
    inLanguage: "ko",
    spatialCoverage: "대한민국",
    dateModified: data.updated,
    keywords: ["사이비 종교", "이단", "신흥종교", "계보", "교단 결의", "판결", "거점", "GeoJSON"],
    distribution: [
      {
        "@type": "DataDownload",
        name: "locations.geojson",
        contentUrl: `${SITE}/data/locations.geojson`,
        encodingFormat: "application/geo+json",
      },
      {
        "@type": "DataDownload",
        name: "locations.csv",
        contentUrl: `${SITE}/data/locations.csv`,
        encodingFormat: "text/csv",
      },
      {
        "@type": "DataDownload",
        name: "orgs.json",
        contentUrl: `${SITE}/data/orgs.json`,
        encodingFormat: "application/json",
      },
    ],
  };
}

export function siteJsonLd(data) {
  return [publisherNode(), websiteNode(data), itemListNode(data), datasetNode(data)];
}

/* ---------- HTML ---------- */

/** JSON을 script 안에 넣는다 — `<`를 이스케이프해 태그가 일찍 닫히지 않게 한다. */
export function scriptTag(node) {
  const body = JSON.stringify(node, null, 1).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${body}\n</script>`;
}

export function jsonLdHtml(nodes) {
  return nodes.map(scriptTag).join("\n");
}

/** 첫 화면의 JSON-LD 블록 — 마커까지 포함해 그대로 index.html에 넣는다. */
export function siteJsonLdHtml(data) {
  return [JSONLD_START, jsonLdHtml(siteJsonLd(data)), JSONLD_END].join("\n");
}
