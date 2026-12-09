#!/usr/bin/env node
/**
 * kult-archive — JSON-LD 구조화 데이터 (이슈 #21)
 *
 * 데이터에서 기계가 읽을 수 있는 스키마를 만든다. 결과물은 build-pages.mjs가
 * 단체 정적 페이지(`/org/<id>/`)와 첫 화면(`/`)의 HTML에 넣는다. 결과를 커밋한다.
 *
 *   /org/<id>/  — Organization · WebPage(+dateModified·citation) · BreadcrumbList
 *   /           — Organization(발행자) · WebSite · ItemList(단체 40) · Dataset(내보내기 3종)
 *
 * 쓰지 않는 타입과 이유(이슈 #21 제약):
 *   - FAQPage      Google이 2023년 8월부터 FAQ 리치 결과를 정부·의료기관으로 제한 —
 *                  얻는 것 없이 "Q. 이 단체는 이단인가? A. 그렇다"는 기계 판독 주장만 남는다.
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

/** 쓰지 않는 스키마 타입 — 생성물·public/ 어디에도 문자열이 없어야 한다. */
export const BANNED_TYPES = ["FAQPage", "LocalBusiness", "Article", "NewsArticle", "HowTo"];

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

/** 단체 페이지 한 장의 JSON-LD 3블록. */
export function orgJsonLd(org, data, ctx) {
  const streamName = ctx.streamName;
  return [
    organizationNode(org, data, streamName),
    webPageNode(org, data, ctx),
    breadcrumbNode(org),
  ];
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
