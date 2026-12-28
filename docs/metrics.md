# kult-archive 트래픽·참여 지표 및 월간 점검 가이드 (CKCZ-146)

이 문서는 `kult-archive` 정적 웹에 심어진 **Umami** 분석 스크립트(`umami-gray-mu.vercel.app`)의 커스텀 이벤트 명세와, **월 1회** 주요 지표를 점검하기 위한 운영 가이드를 정리합니다.

---

## 1. 수집 원칙 (프라이버시 · 무해한 폴백)

- **무쿠키·PII 비수집**: Umami 기본 스크립트는 쿠키를 쓰지 않으며, 커스텀 이벤트에서도 개인정보(이메일·전화번호·IP·이용자 식별자)를 수집하지 않습니다.
- **검색어 정제(`sanitizeMetricQuery`)**: 검색어에 포함된 이메일 패턴은 `[email]`, 전화번호·8자리 이상 연속 숫자는 `[num]`으로 치환하고 40자로 자릅니다.
- **키 입력 스팸 방지**: 검색 입력은 폼 제출(`hero_submit`) 또는 입력 멈춤(900ms 디바운스 + 직전 전송 검색어 중복 제거) 시점에만 1회 전송합니다.
- **차단·오프라인 무해 폴백(`trackEvent`)**: 광고 차단기나 네트워크 환경으로 `window.umami.track`을 쓸 수 없으면 아무 동작도 하지 않고(`false` 반환) 화면 기능에 영향을 주지 않습니다.
- **정적 단체 페이지 무스크립트 원칙**: `/org/<id>/` 정적 페이지는 추가 실행 스크립트 없이 HTML의 `data-umami-event` 속성만 사용합니다.

---

## 2. 4대 핵심 KPI와 Umami 매핑

| 핵심 KPI | 측정 질문 | Umami 기본 지표 + 커스텀 이벤트 조합 |
|---|---|---|
| **1. 검색 쿼리 → 단체 페이지 진입** | 사용자가 어떤 검색어나 빠른 칩으로 어떤 단체 기록에 도달하는가? | 커스텀 `search_execute` (`query`, `result_count`, `has_results`) → `org_navigate` (`org`, `source`) + 기본 **Pages** `/org/<id>/` 조회수 |
| **2. 단체 페이지 체류·이탈** | 검색·외부 유입으로 들어온 사용자가 단체 문서를 끝까지 읽는가? | 기본 **Pages** 경로 필터 `/org/` 의 **Views · Visitors · Bounce Rate · Avg. Visit Duration** + 커스텀 `faq_expand` (`source="org_faq"`) |
| **3. 단체 페이지 → 예방 콘텐츠 전환율** | 단체 정보를 본 뒤 포교 수법·체크리스트·퀴즈·시나리오로 이어지는가? | `(prevention_click where source="org_page") ÷ (Pages /org/* Views)` — 보조로 전체 `prevention_click` (`target`: `tactics`/`checklist`/`scenario`/`quiz`) |
| **4. GeoJSON/CSV/JSON 다운로드 수** | 공개 거점·단체·도감 데이터가 외부 도구·연구에 얼마나 활용되는가? | 커스텀 `data_download` (`action="download"`, `format`: `geojson`/`csv`/`json`, `file`) + 보조 지표 `action="copy_url"` |

---

## 3. 커스텀 이벤트 카탈로그

### 3.1 `search_execute` — 검색 실행
- **발생 위치**: `public/app.js` (`trackSearch`)
- **트리거**:
  - 첫 화면 히어로 검색 폼 제출 (`#hero-search` `submit`)
  - 첫 화면 히어로 검색어(`#hero-q`), 아카이브 검색어(`#q`), 위장·유관 도감 검색어(`#fq`) 입력 멈춤 900ms 후(공백 제외 1자 이상, 직전 값과 다를 때)
- **속성(Properties)**:
  - `source`: `"hero_submit"` | `"hero_input"` | `"archive_input"` | `"fronts_input"`
  - `query`: 정제된 검색어 문자열 (최대 40자, 빈 제출은 `"(empty)"`)
  - `query_len`: 입력 길이(정수)
  - `result_count`: 검색 결과 건수(정수)
  - `has_results`: 결과 유무(`true` / `false`)

### 3.2 `org_navigate` — 단체 페이지·상세 진입
- **발생 위치**: `public/index.html`(`.hero-chip`), `public/app.js`(`[data-org]` 클릭/엔터), `scripts/build-pages.mjs`(`relatedSection` 같은 흐름 링크)
- **트리거**:
  - 첫 화면 '자주 찾는 단체' 칩 클릭
  - 아카이브 카드 클릭(모달 열기 또는 새 탭 이동) 및 검색 결과·시나리오·퀴즈 내 단체 링크 클릭
  - 정적 단체 페이지 `/org/<id>/` 하단 '같은 흐름' 단체 링크 클릭
- **속성(Properties)**:
  - `org`: 대상 단체 ID (예: `"scj"`, `"wmscog"`)
  - `source`: `"hero_chip"` | `"search_result_modal"` | `"search_result_link"` | `"archive_card_modal"` | `"archive_card_link"` | `"related_org"`
  - `has_query`: 검색어가 있는 상태에서 진입했는지 여부(`true` / `false`, SPA 진입 시)
  - `from`: 출발 단체 ID (정적 페이지 `related_org` 진입 시)

### 3.3 `faq_expand` — FAQ · 접힘 영역 펼침
- **발생 위치**: `scripts/build-pages.mjs`(`.org-faq-item`), `public/app.js`(`details` `toggle` 이벤트)
- **트리거**:
  - 정적 단체 페이지 `/org/<id>/` 의 '자주 묻는 질문' 항목(`.org-faq-item`) 클릭
  - '포교 수법 · 예방' 탭 내 포교 경로 상세(`<details class="route">`) 펼침 (`open === true`)
  - '위장·유관 도감' 안내 접힘(`<details id="front-notice">`) 펼침 (`open === true`)
  - '단체 전체 목록' 접힘(`<details class="org-index-details">`) 펼침 (`open === true`)
  - '표식 · 식별 도식' 접힘(`<details id="symbol-section">`) 펼침 (`open === true`)
  - '단체 아카이브' 카드 목록 '더 보기' 버튼(`#org-more`) 클릭
- **속성(Properties)**:
  - `org`: 단체 ID (정적 페이지 FAQ 클릭 시)
  - `index`: 문항 번호 `1`~`3` (정적 페이지 FAQ 클릭 시)
  - `source`: `"tactics_route"` | `"front_notice"` | `"org_index"` | `"symbol_gallery"` | `"archive_more"` (SPA `<details>` 펼침·더 보기 시)
  - `item`: 경로 ID 또는 `"front-notice"` | `"org-index"` | `"symbol-section"` | `"org-grid"` (SPA `<details>` 펼침·더 보기 시)

### 3.4 `prevention_click` — 예방·대응 콘텐츠 링크 클릭 및 실행
- **발생 위치**: `public/app.js`, `scripts/build-pages.mjs`(`relatedSection`)
- **트리거**:
  - 정적 단체 페이지 `/org/<id>/` → '포교 수법 · 예방'(`/#tactics`) / '감별 퀴즈'(`/#quiz`) 링크 클릭
  - 첫 화면 히어로 CTA('이런 신호가 보이면 → 체크리스트', '포교 수법 감별 퀴즈') 클릭
  - 상단 탭('포교 수법 · 예방', '감별 퀴즈') 클릭 및 퀴즈↔시나리오 모드 전환
  - 퀴즈/시나리오 결과 화면의 체크리스트·도움 안내 이동 버튼, 시나리오 카드 선택, 자가 점검 체크리스트 항목 체크
- **속성(Properties)**:
  - `target`: `"tactics"` | `"checklist"` | `"checklist_item"` | `"scenario"` | `"quiz"` | `"help"`
  - `source`: `"org_page"` | `"hero_cta"` | `"tab"` | `"quiz_mode"` | `"quiz"` | `"scenario"` | `"scenario_card"` | `"tactics"`
  - `org`: 출발 단체 ID (`source="org_page"` 일 때)
  - `item`: 시나리오 ID 또는 체크리스트 항목 번호(선택)

### 3.5 `data_download` — 데이터 파일 다운로드 및 주소 복사
- **발생 위치**: `public/app.js` (`initExport`)
- **트리거**:
  - '거점 지도' 탭 하단 내보내기 카드(`a.export-card[download]`) 클릭
  - 라이브 GeoJSON URL '주소 복사'(`#copy-url`) 버튼 클릭
- **속성(Properties)**:
  - `file`: `"locations.geojson"` | `"locations.csv"` | `"orgs.json"` | `"symbols.json"` | `"front-groups.json"` | `"tactics-by-group.json"`
  - `format`: `"geojson"` | `"csv"` | `"json"`
  - `action`: `"download"` | `"copy_url"`

---

## 4. 월간 지표 점검 템플릿 (1-Page Monthly Review)

매월 첫 주에 Umami 대시보드에서 **지난 1개월(Last 30 days 또는 직전 월 1일~말일)** 기준으로 아래 표를 채웁니다.

```markdown
# kult-archive 월간 지표 점검 — YYYY년 MM월

- **점검일**: YYYY-MM-DD
- **대상 기간**: YYYY-MM-01 ~ YYYY-MM-DD (직전 월 대비 증감)

## 1) 전체 트래픽 요약 (Umami Overview)
- Visitors: ________명 (전월 대비 ____%)
- Views: ________회 (전월 대비 ____%)
- Bounce Rate: ____% / Avg. Visit Duration: __분 __초
- 주요 유입 경로(Referrers Top 3): 1) ________  2) ________  3) ________

## 2) 4대 핵심 KPI
| KPI | 이번 달 | 전월 | 메모 / 해석 |
|---|---|---|---|
| 검색 실행 (`search_execute`) | ____건 (무결과 ____건) | ____건 | 자주 검색된 단체·초성 Top 5: |
| 단체 페이지 진입 (`org_navigate` + `/org/*` Views) | ____건 / ____Views | ____건 | 가장 많이 본 단체 Top 5: |
| 단체 페이지 체류·이탈 (`/org/*` 필터) | 이탈 ____% · 체류 __분 __초 | 이탈 ____% | 이탈률 높거나 체류 짧은 페이지: |
| 단체 → 예방 콘텐츠 전환 (`prevention_click` `org_page`) | ____건 (전환율 ____%) | ____% | 주 이동 대상(`tactics` vs `quiz`): |
| 데이터 다운로드 (`data_download` `download`) | ____건 (복사 ____건) | ____건 | GeoJSON ____ · CSV ____ · JSON ____ |

## 3) 참여·예방 세부 확인 (Events)
- `prevention_click` 인기 콘텐츠 순위: 1) ________  2) ________  3) ________
- `faq_expand` 상위 항목(정적 FAQ / 포교 경로): ________________________
- 결과 0건 검색어(`has_results=false`) 중 수록·별칭 보강 후보: ________________________

## 4) 다음 달 액션 1~3건
1. [ ] (예: 무결과 검색어 별칭 추가 / 단체 페이지 요약·FAQ 다듬기 / 예방 링크 위치 조정)
2. [ ]
```
