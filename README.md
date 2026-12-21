# kult-archive · 국내 사이비·이단 · 신흥종교 계보 아카이브

국내 사이비종교·이단 단체, 비기독교 신흥종교, 천주교에서 갈라진 사례를 **계보와 공적 기록**으로 한 화면에서 읽는 정적 웹 아카이브입니다.
외부 폰트·CDN·지도 라이브러리·광고 추적 없이 HTML/CSS/JS + JSON만으로 동작하며(쿠키 없는 Umami 방문 통계 스크립트만 사용), Cloudflare Workers Static Assets로 그대로 배포할 수 있습니다.

- 저장소: `chukycheese/kult-archive`
- 배포 주소(Cloudflare 연결 후): https://kult-archive.inkstone.workers.dev/
- 기록 기준일: 2026-12-13

## 보기 7개

| 탭 | 내용 |
|---|---|
| 🌳 계보도 | **12개 흐름 · 66개 노드 · 37개 링크**. 1917년 이순화·정도교와 남방여왕·한에녹에서 김성도·유명화·백남주·김백문·황국주·정득은을 거쳐 문선명·박태선(전도관·신앙촌)까지, 다시 유재열·백만봉·홍종효·이만희·조희성·김풍일·구인회, 구원파 3파, 안상홍→장길자, 그리고 돌나라·예수중심교회·에덴성회·세광중앙교회·지방교회·사랑침례교회·마음수련·하늘궁(허경영)까지 인터랙티브 SVG 관계도. 한쪽 사료에만 있는 연결은 '주장'(점선+점)으로 구분하고, '해외 기원'·'비기독교 신흥종교'·'영성상품·신격화'·'가톨릭 파생' 사례는 연결선 없이 연대 위치만 표시. 노드 클릭 시 상세. 출처와 판단 근거는 `docs/lineage-sources.md`. |
| 🗂️ 단체 아카이브 | **42개 단체(기독교계 34 · 비기독교 8)**. 2026-12-05에 부록 5건(다미선교회·최태민 영세교·평강제일교회·베뢰아·큰믿음교회)을 본편으로 승격해 부록 섹션을 없앴고, 같은 날 돌나라 한농복구회·예수중심교회·에덴성회·지방교회·세광중앙교회·사랑침례교회·마음수련 7곳을 더했다. 2026-12-10에는 안산 Y교회(순복음열방교회) 사건 항목을, 2026-12-13에는 하늘궁(초종교하늘궁·허경영)을 더해 42곳이 됐다. 흐름·계통·교단 규정·법원 기록(확정 판결 / 1심 선고 / 재판 중 / 형사 기록 없음) 필터, 키워드·초성(ㅅㅊㅈ) 검색(직접 일치 우선 정렬), 카드 클릭 시 교리·판결·교단 결의·전문가 진단·**표식 도식**·출처. 아래에 **표식·식별 도식 42개 단체 전수** 갤러리. 카드는 `/org/<id>/` **정적 페이지로 가는 링크**이고(JS가 있으면 지금처럼 다이얼로그로 열고, 새 탭 클릭은 링크로 이동), 카드 아래 **'단체 전체 목록'**이 42곳을 흐름별로 링크한다. |
| 🎭 위장·유관 도감 | **기관 44곳 · 모체 단체 10곳**(위장·유관 37 · 아류·분파 7). 이름만 봐서는 모체가 드러나지 않는 평화·청년·봉사·교육·언론·기업·학교·정치 기관과, 모체에서 갈라져 나온 아류·분파를 기관명·모체·초성 검색과 분야·모체·관계 유형 필터로 찾는다. 관계 유형(공식 산하·유관 / 위장·전위 지적 / 법인·기업 / 학교법인 / 아류·분파)과 근거 수준(A~D)을 분리하고, 카드에서 실제 연관성·식별 신호·출처·주의를 연다. 아류는 실태·피해 규모를 파악하기 어렵다는 점과, 단체 수 추정(교단·연구기관 150여~200종, 영상 강연 120~150개)이 전수 조사가 아니라는 설명을 도감 상단에 적었다. |
| 📍 거점 지도 | **순수 SVG 대한민국 지도**(시도 윤곽 17개 + 서해·동해·남해) 위에 **공식 본부·연수원·역사적 거점 44곳**(41개 단체 — 2026-12-04 다락방 237센터·만민중앙교회·단월드·몰몬교 서울 성전·은혜로교회·평강제일교회·성락교회·다미선교회 터, 2026-12-05 돌나라 본부·예수중심교회 예배 장소·에덴성회 알곡성전·한국복음서원·세광중앙교회·사랑침례교회·마음수련 논산 메인센터·사랑하는교회(큰믿음) 본당, 2026-12-13 하늘궁 본관 추가). 지도에 넣지 않은 단체는 사유와 함께 지도 옆에 적었습니다. 흐름·계통·거점 종류 필터가 아카이브와 연동되고, 핀/묶음 클릭 → 거점 요약 · 단체 상세 · 네이버지도/카카오맵/Google 지도. GeoJSON·CSV 내려받기. |
| ⚖️ 교단 규정 · 판결 | 예장합동·통합·고신·합신·기성·기감·한기총 7개 교단 매트릭스(비기독교·천주교 파생 제외), **2026년 정기총회 결의 13건(회기·날짜·결의 문구·표결·반론·출처)과 계류·예고 5건**, 형사 확정 / 재판 중 / 민사·헌법 판결 타임라인, 연표. |
| 🛡️ 포교 수법 · 예방 | 2025~2026 보도 기반 포교 4단계, 통제 3요소, 접근 경로 11종(힐링·명상 프로그램 포함), 자가 점검 체크리스트, 탈퇴 이후, 도움받을 곳. |
| 🎯 감별 퀴즈 | **단체 40곳의 감별 신호 159건 + 공통 수법 4건**(퀴즈용 141건)으로 만든 10문제 4지선다. 오대양은 포교·모집 수법을 다룬 공적 자료가 없어 사유와 함께 제외했습니다. 상황 한 줄 → 보기 4개(단체 3 + '공통 수법') → 정답·신호 원문·근거 등급(A~D)·출처 공개, 마지막에 점수와 '내가 놓친 신호', 다시 하기·공유 링크·체크리스트 연결. 정답 위치는 문제별로 고정되지만 네 자리에 고르게 퍼지고, C·D 등급에는 '근거 낮음' 표시. 같은 탭 안 **`🎭 시나리오 체험` 모드 전환** — `#scenario` 딥링크. |
| 🎭 시나리오 체험 (같은 탭 안 모드) | **포교 접근 7개 경로 · 25단계**. 대학가 동아리(JMS)·러닝크루(하나님의교회)·게임/디스코드(신천지)·취미 클래스(다락방)·힐링 수련원(영체마을)·지인 소개(대순진리회)·심리상담(마음수련)을 3~4단계로 겪으며 **계속 대화 / 선을 긋고 자리 뜨기**를 고른다. 단계마다 감별 신호(`tactics-by-group.json` 참조)와 출처가 쌓이고, 어느 단계에서 멈춰도 그 지점의 정리·쌓인 신호 전체·이 경로를 쓰는 단체·예방 체크리스트로 이어진다. **설득 문구·교리 스크립트는 싣지 않는다**. |

## 거점 지도 · 데이터 내보내기

거점은 **언론·백과·공식 사이트에 공개된 공식 본부·연수원·역사적 거점만** 담았습니다. 개별 지부·소규모 모임 장소·사적 주소는 넣지 않았습니다.
좌표는 공개된 도로명주소를 바탕으로 한 근사값이고, 항목마다 `precision`(건물 · 부지 · 부지(일대) · 동 · 일대(추정))으로 정밀도를 밝혔습니다.

| 파일 | 내용 |
|---|---|
| `public/data/locations.geojson` | 표준 `FeatureCollection`(Point). `id` · `name` · `orgId` · `kind` · `status` · `region` · `address` · `precision` · `basis` · `note` · `sources[]` · `updated` |
| `public/data/locations.csv` | 위 GeoJSON에서 생성한 표(엑셀용). `npm run locations:csv`로 다시 만든다 |
| `public/data/orgs.json` | 단체 42 (부록 0 — 전건 본편 승격, 교리·판결·교단 결의·출처) |
| `public/data/symbols.json` | 표식 도식 42개 단체 전수 — 구조·색·현장 표기·근거 등급 |
| `public/data/front-groups.json` | 위장·유관·아류 기관 44곳 — 모체 `orgId`·분야·관계 유형·근거 수준·식별 신호·출처 |
| `public/data/tactics-by-group.json` | 단체별 포교 수법 40개 단체 — 경로·첫 접근·감별 신호 159 + 공통 수법 4·근거 등급·출처·커버리지 제외 사유 |
| `public/data/scenarios.json` | 포교 접근 시나리오 7개 경로·25단계 — 단계별 상황·신호 참조(`org/sig-id`)·선택지·종료(안전/주의/위험). 출처는 `tactics-by-group.json` 참조로만 붙는다 |

사이트 안의 **📍 거점 지도 → 데이터 내보내기**에서 파일로 받거나, 배포 후 아래 URL로 바로 가져다 쓸 수 있습니다.

```
https://kult-archive.inkstone.workers.dev/data/locations.geojson
https://kult-archive.inkstone.workers.dev/data/locations.csv
https://kult-archive.inkstone.workers.dev/data/orgs.json
https://kult-archive.inkstone.workers.dev/data/symbols.json
https://kult-archive.inkstone.workers.dev/data/front-groups.json
https://kult-archive.inkstone.workers.dev/data/tactics-by-group.json
```

GeoJSON 머리말에 `license`(CC BY 4.0) · `attribution` · `scope` · `disclaimer`를 넣었습니다. 인용할 때 `출처: kult-archive`를 밝혀 주세요.
QGIS·Kepler.gl·Leaflet 등에 그대로 올릴 수 있고, `[lon, lat]` 순서의 WGS84 좌표입니다.

## 표식 · 식별 도식

`research/kult-symbols.md`(2026-11-23 조사, 20개 단체)를 바탕으로 **공식 로고·등록상표를 복제하지 않고** 표식의 기하 구조(원·선·꽃잎의 개수와 배치)만 새로 그린 SVG 도식입니다. 2026-12-05에 수록 41개 단체 전수로 넓혔고, 2026-12-10 안산 Y교회(순복음열방교회)를, 2026-12-13 하늘궁(허경영 본관 구조 도식, 등급 C)을 더해 42개 단체 전수입니다 — 새로 확인한 만민중앙교회(성전 실루엣)·평강제일교회(방패 문장)·베뢰아 성락교회(붉은 봉·11권의 책)·사랑하는교회(하트·십자)는 등급 A, 표식이 확인되지 않은 14곳(은혜로교회·아가동산·오대양·다미선교회·최태민 영세교·지리산 영체마을·돌나라·예수중심교회·에덴성회·지방교회·세광중앙교회·사랑침례교회·마음수련·안산 Y교회)은 등급 D로 사유를 적었습니다.

- 등급 **A**(공식 홈페이지·디자인 가이드) · **B**(백과·논문·교구 공문·상표 공보) · **C**(형태는 확인, 의미 설명은 미확인) · **D**(자체 표식 확인 실패)
- 색은 화면에서 본 근사값(`≈`)이고, 공식 색 규정이 확인된 곳(마리아의 구원방주 PANTONE 297C·285C·281C)만 정확한 값을 적었습니다.
- 상표가 확인된 표식(신천지 제42-0001873호, 여호와의 증인 미국 제6006447호, 안식교)은 상표 사실을 카드에 명시하고, 도식은 구조 설명임을 라벨로 붙였습니다.
- 카드마다 "공식 로고가 아닌 구조 도식" 문구와 **공식 로고 링크**를 함께 둡니다.

## 정적 단체 페이지 — `/org/<id>/`

JavaScript를 실행하지 않는 검색엔진·LLM 크롤러(GPTBot·ClaudeBot·PerplexityBot 등)도 읽을 수 있도록, 단체 42곳에 **각자의 제목·설명·주소를 가진 정적 HTML 페이지**를 둔다. 루트 `/`는 지금처럼 SPA(계보도·지도·검색)로 동작하고 해시 뷰도 그대로다.

```
/org/scj/  →  public/org/scj/index.html   (단체 42개)
```

| 페이지 요소 | 내용 |
|---|---|
| `<title>` | `<짧은이름> — 국내 사이비·이단 계보 아카이브` (42곳 고유) |
| `description` | 요약 첫 문장(필요하면 둘째 문장까지) + "교단의 신학적 판단이며 법적 유죄 판단이 아니다." — 60~160자·고유 |
| canonical · OG | `/org/<id>/` 자기 주소, `og:type=article`, 사이트 공용 `og.png` |
| 본문 | 한 문장 정의 + 고지 1문장(정의 바로 아래), 4문항 질문과 답(무엇인가·언제 시작됐나·어떤 공적 기록이 있나·어떻게 구별하나), 핵심표(흐름·계통·설립·창시자·본부·교단 규정·법원 기록·배지), 교리, 교단 결의 표, 천주교 교령·교계 규정 표, 사건·판결 표(상태 라벨), 전문가 진단, 표식 도식(미리 그린 SVG), 출처 목록, 기록 기준일 |
| 내부 링크 | `/`, `/#archive`, 같은 흐름 단체 `/org/<id>/`, 계보도·도감·지도 앵커 |

- 실행 스크립트 0, 외부 리소스 0(같은 사이트의 `styles.css`·`org.css`만). 머리에 JSON-LD 3블록만 `<script type="application/ld+json">`로 들어간다. 표는 좁은 화면에서 가로 스크롤 대신 **행마다 카드처럼 쌓인다**.
- **단체 42곳만 만든다.** 위장·유관 44 + 계보 66 + 거점 44까지 페이지로 나누면 180여 개의 얇은 페이지가 되어 doorway page 판정 위험이 있다.
- `sitemap.xml` = `/` + `/org/<id>/` 42개, `lastmod`는 데이터 기준일. `robots.txt`에 `Sitemap:` 한 줄.
- 첫 화면 `index.html`의 `<!-- org-index:start --> … <!-- org-index:end -->` 블록과 `<noscript>` 목록도 같은 스크립트가 채운다.
- **화면의 수치는 데이터에서 센다.** 단체·표식·기관·감별 신호·시나리오 수처럼 늘어나는 값은 `public/index.html`에 `<!--count:orgs-->42<!--/count:orgs-->` 처럼 마커로 적고 `npm run build`가 채운다. 손으로 적은 `단체 40` 같은 수치는 `validate`가 거절한다(`index.html`·`404.html` 밖에 남으면 실패) — 41곳에서 42곳으로 늘던 날 숫자 하나가 뒤처지는 일을 막는다.
- 데이터를 고치면 **`npm run build`**로 다시 만든다. `validate`·`npm test`가 페이지 내용·파일이 데이터와 어긋나면 실패한다(`title`·`description`·`canonical` 고유, 사건·출처 행 수, 모든 내부 링크 절대 경로).

## 구조

```
kult-archive/
├─ public/                 # 배포되는 정적 자산 (assets 디렉터리)
│  ├─ index.html
│  ├─ styles.css           # 다크 잉크 테마 · 반응형
│  ├─ core.js              # 검색·필터·레이아웃·투영·묶음·CSV·퀴즈 출제·시나리오 진행 등 순수 로직 (브라우저+Node 공용)
│  ├─ symbols.js           # 표식 구조 도식 28종 (직접 그린 SVG, 외부 의존 0)
│  ├─ app.js               # 렌더링·탭·다이얼로그·지도·퀴즈·시나리오 상호작용
│  ├─ data/
│  │  ├─ orgs.json         # 단체 42(기독교계 34·비기독교 8) + 부록 0
│  │  ├─ lineage.json      # 계보 노드·링크·흐름 정의
│  │  ├─ rulings.json      # 교단 매트릭스 정의·2026년 총회 결의·판결 타임라인·연표
│  │  ├─ tactics.json      # 포교 경로·체크리스트·출처
│  │  ├─ symbols.json      # 표식 구조·색·현장 표기·근거 등급 (42개 단체)
│  │  ├─ front-groups.json # 위장·유관·아류 기관 44곳 (모체·분야·관계 유형·출처)
│  │  ├─ tactics-by-group.json # 단체별 감별 신호 159건 + 공통 4건 (근거 등급·출처)
│  │  ├─ scenarios.json      # 포교 시나리오 7개 경로·25단계 (감별 신호 참조)
│  │  ├─ locations.geojson # 공식 거점 44곳 (GeoJSON 원본)
│  │  ├─ locations.csv     # 같은 내용의 CSV (스크립트로 생성)
│  │  └─ korea-map.json    # 시도 윤곽 SVG path + 지도 투영 변환
│  ├─ 404.html             # 없는 주소 — noindex·같은 테마·주요 화면 링크
│  ├─ org.css              # 단체 정적 페이지 레이아웃
│  ├─ org/<id>/index.html  # 단체 42곳 정적 페이지 (생성물 — npm run build)
│  ├─ sitemap.xml          # / + /org/<id>/ 42 URL (생성물)
│  ├─ manifest.webmanifest # PWA·홈화면 추가 (standalone, 아이콘 4종)
│  ├─ favicon.svg · favicon.ico · robots.txt
│  ├─ icon-192.png · icon-512.png · apple-touch-icon.png · og.png
├─ scripts/
│  ├─ build-pages.mjs      # 단체 정적 페이지 42 + sitemap + 첫 화면 목록 생성
│  ├─ build-jsonld.mjs     # JSON-LD 생성 — Organization·WebPage·BreadcrumbList·WebSite·ItemList·Dataset
│  ├─ validate.mjs         # 데이터 무결성 + GeoJSON + 표식 + 개인정보 + 외부 의존성 + 검색 기본기(canonical·manifest·404) + 정적 페이지 + JSON-LD 검사
│  └─ build-locations-csv.mjs
├─ tests/                  # Node 단위 테스트, Playwright E2E
├─ screenshots/            # 검증 스크린샷
├─ wrangler.jsonc          # name: kult-archive, assets: ./public, not_found_handling: 404-page
├─ eslint.config.mjs       # ESLint 9 flat config — recommended만, 브라우저(public)·Node(scripts/tests) 전역 분리
└─ package.json
```

## 명령

```bash
npm run build         # 데이터 → 단체 정적 페이지 42 + sitemap + 첫 화면 목록 + JSON-LD (데이터 수정 후 필수)
npm run validate      # 데이터·GeoJSON·표식·개인정보·의존성·정적 페이지·JSON-LD 검증
npm test              # 단위 테스트 (node --test)
npm run lint          # ESLint 9 (@eslint/js recommended) 정적 검사
npm run check         # validate + test + lint
npm run e2e           # Playwright (데스크톱 1280×800 / 모바일 390×844) — 스크린샷 포함
npm run locations:csv # locations.geojson → locations.csv
npm run dev           # wrangler dev
npm run deploy        # wrangler deploy
```

E2E는 파이썬 Playwright를 사용합니다(환경에 chromium이 필요). 스크린샷은 `screenshots/`에 저장됩니다.

## 검증 결과 (2026-12-10)

| 검사 | 결과 |
|---|---|
| `scripts/validate.mjs` | **238/238 통과** — **JSON-LD(첫 화면 4블록·WebSite·ItemList 42·Dataset 3종, 단체 168블록=4×42: Organization·WebPage·BreadcrumbList·FAQPage, name·aliases·foundingDate ISO·address·sameAs 42/42·고지 문장, dateModified·citation, @id 앵커, 금지 타입·SearchAction·실행 스크립트 0·FAQPage 화면 일치)**, **정적 페이지(단체 42곳 전건 존재·데이터 밖 페이지 0·title·description·canonical 고유·canonical 중복 0·본문이 데이터와 일치·내부 링크 절대 경로·스크립트 0·외부 리소스 0·같은 흐름으로 가는 링크), 첫 화면 목록 42링크·noscript 목록 42링크·sitemap 43 URL·robots Sitemap**, **검색 기본기(canonical 1개 = og:url, robots·og:site_name·og:locale·twitter 명시, description 75자(80 이내·고정 수치 없음), manifest 필드·아이콘 4종 실재·선언 크기 일치, 404.html 링크·noindex, wrangler `404-page`·소프트 404 없음)**, 단체 42·부록 0, 계보 노드 66·링크 37, 계보-단체 연결 42/42, **사건 open 필드(재판 단계 상태 누락 0·오래된 미확정 사건의 확인 시점)**, **법원 기록 1심 선고 단계·연대 표기(1910년대) 일치**, 천주교 교령 2건(개신교 결의와 분리), **2026년 교단 결의 13건(교단·회기·날짜·수위·상태·문구·출처·제외 매체·단체 카드 연결 4건)·계류·예고 5건·부수 결정 5건**, 거점 44건(41개 단체·orgId 유효·좌표 한국 범위·정밀도·출처), CSV 44행 = GeoJSON 44건, 표식 42개 단체 전수(art 29종 대조·등급 D 사유 검사)·모든 단체 표식 항목 42/42, 시도 윤곽 17개, 도감 44곳(아류·분파 7곳·모체 3곳·아류 설명 출처 4건), **감별 신호 40개 단체·퀴즈용 141건·공통 4건(orgId 유효·경로 참조·근거 등급·출처 URL·제외 매체 0)**, **커버리지 40/42(제외 2곳 사유 기재)**, **포교 시나리오 7개 경로·25단계(경로·단체·감별 신호 참조 32건, 마지막 단계 end·단계별 exit, 제외 매체 0·직접 URL 0, 모드 전환 버튼 2개)**, 내보내기 링크 6종, 개인정보 문자열 0, 외부 리소스 0, **AEO(`llms.txt` 첫 줄·절 4(FAQ 포함)·`data/` 링크 11개 실재, robots AI 크롤러 4종 `Allow: /`·이유 주석, 단체 42곳 상단 정의·고지 각 1회, 4문항 순서·빈 답 0, 기록 기준일·`dateModified` = `updated`, 첫 화면 날짜 마커 2곳, **첫 화면 수치 마커 6종=데이터 값·손으로 적은 단체·기관 수 0(index·404)·llms.txt 생성기 출력 동기**)** |
| `node --test` | **127/127 통과** — **JSON-LD 9건(foundingDate 정규화·고지·중립 문장, sameAs 42/42, 단체 168블록이 데이터와 일치, 금지 타입·실행 스크립트 0, 첫 화면 4블록·ItemList 42·Dataset, meta description 일치·디스크 동기, `<` 이스케이프)**, **정적 페이지 11건(제목·설명 42곳 고유·60~160자, 머리 메타, 본문=데이터, 스크립트·외부 리소스 0, 같은 흐름 링크, 디스크=생성기 출력 동기, 디렉터리 42개, sitemap 43·lastmod, 첫 화면 목록 블록, noscript 목록, 카드 앵커)**, **SEO 기본기 7건(head 메타·manifest 아이콘·404·wrangler)**, 초성·검색·필터·계보 좌표·계보 레이아웃 겹침 없음·매트릭스·투영·거점 좌표 검산·표식 도식(등급 D 14곳)·도감(아류·분파 계보 포함) + **감별 신호 무결성·커버리지 40/42(제외 사유)·퀴즈 10문제 구성(고유 신호 8 + 공통 2)·단체당 1문제·신규 17개 단체 출제 후보 포함·보기 4개 중복 0·시드 고정 배치·정답 위치 분산**, **시나리오 9건(경로·단체·신호 참조 정합, 상황≠신호 원문·직접 대사 0, 단계별 두 선택지 경로, 끝까지/단계별 정지 walk·신호 누적, 첫 단계 출구 = 안전)** + **사건 상태 회귀 5건(2000년 1심 선고·1990년 수사 건을 재판 중으로 세지 않음, open 필드로만 판정, 형사·수사 상태 7종 허용 목록, 1심 선고 필터) + **AEO 7건(`llms.txt` 문구·수치·디스크 동기, robots 4종, 상단 정의·고지 각 1회, 4문항 답이 데이터 그대로, 4문항은 스키마 아님·질문형 FAQ가 FAQPage와 일치, 첫 화면 날짜 마커, **count 마커=데이터 값·디스크 동기·모르는 키 거절**)** |
| Playwright 데스크톱 1280×800 | 7개 탭 가로 오버플로 0 · 콘솔/HTTP 오류 0 · 지도·표식(42)·도감(아류 필터 7곳·필터 칩 줄바꿈) + **퀴즈 문제→정답 공개(신호 원문·출처)→10문제 결과→다시 하기→키보드 1~4 응답** + **시나리오: 모드 전환·`#scenario` 해시·카드 7개(탭 role 7개 유지)·1단계 신호·출처·선택지 2개·키보드 1 → 2단계 신호 누적·선 긋기 종료(톤·쌓인 신호·경로 단체·버튼 5개)·목록 복귀·체험 완료 표시·체크리스트 연결·`#scenario` 직접 열기** + **정적 페이지 `/org/scj/`(200·제목·h1·canonical·OG·본문 문장·판결 10행·결의 5행·출처 15건·오버플로 0) → 같은 흐름 링크 → 홈 복귀, 첫 화면 목록 42링크·카드 앵커, sitemap·robots** + **JSON-LD: `/org/scj/` 4블록(Organization 이름·foundingDate·sameAs·주소·설명 / WebPage dateModified·citation 15 / Breadcrumb 3단계 / FAQPage 질문 3개가 화면 FAQ와 일치), 첫 화면 4블록(WebSite·ItemList 42·Dataset 3종), 원문 HTML 파싱, 금지 타입·실행 스크립트 0** + **AEO: `llms.txt` 200·`data/` 링크 전부 200, robots 4종 `Allow`, `/org/scj/` 정의·고지·4문항·질문형 FAQ 3문항·순서(정의→고지→핵심표→질문과 답), 질문형 FAQ만 FAQPage·4문항 스키마 0, 첫 화면 기록 기준일** |
| Playwright 모바일 390×844 | 7개 탭 가로 오버플로 0 · 콘솔/HTTP 오류 0 · 지도·표식(42)·도감(아류 필터·관계 칩 4줄 줄바꿈) + **퀴즈 보기가 화면 폭 안(4개 세로 배치)·정답 공개·결과 화면** + **시나리오 카드 7개 폭·선택지 2개 세로 배치·2단계 진행·종료 화면 오버플로 0** + **정적 페이지: 오버플로 0, 판결 표가 머리줄 없이 카드로 쌓이고 칸마다 항목 이름(날짜·법원…) 표시** + **정의·고지·4문항 보임·오버플로 0** |
| 스크립트 없이 | **noscript 목록 42링크 → `/org/maum/` 이동·본문 열람** |
| 검색·공유·404 (데스크톱·모바일) | **canonical 1개 = og:url, og:site_name·og:locale·robots, description 60~100자, manifest 200 `application/manifest+json`·아이콘 전건 200, 없는 주소 → 404 + 404.html 본문·noindex·오버플로 0, 404 링크 → 아카이브 이동** |
| 합계 | **E2E 440/440 통과** |

스크린샷(CKCZ-145 FAQ): `screenshots/desktop-1280x800-org-faq.png`, `screenshots/mobile-390x844-org-faq.png`.

스크린샷: `screenshots/desktop-1280x800-lineage.png`, `desktop-1280x800-archive.png`, `desktop-1280x800-map.png`, `desktop-1280x800-map-selected.png`, `desktop-1280x800-symbols.png`, `desktop-1280x800-rulings.png`, `desktop-1280x800-rulings-timeline.png`, `desktop-1280x800-tactics.png`, `desktop-1280x800-tactics-checklist.png`, `desktop-1280x800-fronts.png`, `desktop-1280x800-front-detail.png`, **`desktop-1280x800-quiz-nav.png`, `desktop-1280x800-quiz-question.png`, `desktop-1280x800-quiz-answer.png`, `desktop-1280x800-quiz-score.png`**, `mobile-390x844-lineage.png`, `mobile-390x844-archive.png`, `mobile-390x844-map.png`, `mobile-390x844-symbols.png`, `mobile-390x844-rulings.png`, `mobile-390x844-tactics.png`, `mobile-390x844-detail.png`, `mobile-390x844-fronts.png`, `mobile-390x844-front-detail.png`, **`desktop-1280x800-issue13-dolnara.png`, `desktop-1280x800-issue13-localchurch.png`, `mobile-390x844-issue13-dolnara.png`**, **`mobile-390x844-quiz-nav.png`, `mobile-390x844-quiz-question.png`, `mobile-390x844-quiz-answer.png`, `mobile-390x844-quiz-score.png`**.

이슈 #4(부록 승격·표식 완성) 확인용: `desktop-1280x800-issue4-promoted-{damission,choetaemin,pyeonggang,berea,bigfaith}.png`, `desktop-1280x800-issue4-symbol-{manmin,pyeonggang,berea,bigfaith,grace}.png`, `desktop-1280x800-issue4-detail-berea.png`, `desktop-1280x800-issue4-symbols-grid.png` 및 같은 이름의 `mobile-390x844-issue4-*`.

이슈 #15(2026 교단 결의 반영) 확인용: `desktop-1280x800-issue15-2026-rulings.png`(섹션 뷰포트), `desktop-1280x800-issue15-2026-rulings-full.png`(13건 전체), `desktop-1280x800-issue15-lovebaptist-detail.png`, `desktop-1280x800-issue15-lovebaptist-rulings.png`(교단 결의 5건), `desktop-1280x800-issue15-pending-jms.png`(‘재판 중’ 필터 8건), `mobile-390x844-issue15-2026-rulings.png`, `mobile-390x844-issue15-lovebaptist-detail.png`.

이슈 #23(사건 상태·연대 표기 정합성) 확인용: `desktop-1280x800-issue23-court-pending.png`(‘재판 중’ 필터 6곳 — 대순진리회·천부교 제외), `desktop-1280x800-issue23-court-first.png`(‘1심 선고’ 필터 5곳 — 아가동산·영생교·대순진리회·다미선교회·안산 Y교회).

이슈 #20(검색 기본기) 확인용: `desktop-1280x800-404.png`, `mobile-390x844-404.png`.

이슈 #22(AEO) 확인용: `aeo-org-desktop-1280x800.png`(`/org/scj/` 상단 정의·고지·4문항), `aeo-org-mobile-390x844.png`(같은 화면 390px), `aeo-index-desktop-1280x800.png`(첫 화면 — 머리 날짜 `갱신`).

이슈 #19(단체 정적 페이지) 확인용: `desktop-1280x800-org-scj.png`(`/org/scj/` 데스크톱 전체), `mobile-390x844-org-scj.png`(`/org/scj/` 모바일 — 판결 표가 카드로 쌓임), `desktop-1280x800-org-index.png`(첫 화면 '단체 전체 목록' 42곳).

## 데이터 규칙

- **교리 판단과 법적 판단을 분리**한다. `denomRulings[].level`은 교단의 신학적 판단(`이단`/`이단성`/`예의주시`/`참여자제`), `cases[].state`는 형사판결·수사의 단계(`수사`/`진행중`/`1심`/`항소심`/`확정`/`불기소`/`공소기각`)다. `rulings.criminalFinal`은 확정 판결만, `rulings.pending`은 1심·항소심 계류를 적는다.
- **`cases`에는 형사·수사 기록만 싣는다.** 교단 결의·기자회견·언론 보도·사과문은 `cases`에 넣지 않고 `denomRulings`/`churchRulings`/`experts`/`summary`/`timeline`에 적는다. 민사 소송 판결도 `cases`에 넣지 않고 `rulings.civil`(민사·헌법적 판결)과 `timeline`에 적는다. `cases`는 형사 판결(유죄·무죄·일부무죄)과 수사기관의 수사 기록만 담는다. 상태값은 위 7종 밖의 값을 쓰지 않으며 `validate`가 허용 목록으로 검사한다 — `민사`·`미규명`·`종결`·`무죄`·`해산확정`은 쓰지 않는다(무죄 확정은 `확정`).
- **사건 진행 여부는 `cases[].open`으로 판정한다.** `open: true`는 그 사건의 재판이 **현재 진행 중**(기소·1심·항소심, `진행중`)이라는 뜻이고, 수사 단계·종결된 사건은 `open: false`다. 화면은 `open`만 보고 '재판 중'을 세며, 상태 문자열로 추측하지 않는다. `1심`·`항소심` 선고 사건은 '1심 선고'·'항소심 선고' 단계로 따로 표시하고 항소·확정 여부를 `note`에 적는다(예: “항소 여부는 2026-12-05까지 확인되지 않음”). 검증은 수사·재판 단계 상태(`수사`·`진행중`·`1심`·`항소심`)에 `open`이 있는지, `진행중`은 `open: true`인지, `확정`·`불기소`·`공소기각`은 `open: true`가 아닌지, `open: true`인 사건이 1년 이상 지났는데 `note`에 확인 시점이 없는지를 확인한다.
- **계통(`tradition`)을 구분한다.** `기독교` 단체만 교단 결의·`이단` 배지를 쓴다. `비기독교` 신흥종교(한국SGI·천리교·대순진리회·증산도·단월드)는 `badges`(`신흥종교`/`사회적 논란`/`분열·내부 갈등`)로 표시하고 `denomRulings`는 비워 둔다. 예장합신이 단월드를 `사이비종교`로 규정한 것처럼 교계 판단이 있는 경우는 `churchRulings`에 따로 적어 `이단` 배지·매트릭스와 섞지 않는다.
- **천주교 사례는 `catholicRulings`로 따로 적는다.** 마리아의 구원방주·베이사이드처럼 천주교 신앙에서 갈라진 사례는 `tradition: "기독교"`, `stream: "catholic"`으로 두되 `denomRulings`에는 넣지 않고, 교구 교령·교구장 공지문·주교회의 공문·교황청 서신을 적는다.
- **거점은 공개된 곳만, 정밀도를 밝혀서.** `locations.geojson`에는 공식 본부·연수원·역사적 거점만 넣고, 개별 지부·사적 주소는 넣지 않는다. `precision`은 `건물`/`부지`/`부지(일대)`/`동`/`일대(추정)`, `basis`에는 좌표를 어떻게 정했는지(도로명주소 지오코딩·보도 기반 일대) 적는다. 터가 비정된 곳(`scj-jangmak`)은 `일대(추정)`으로 표시한다.
- **표식은 복제하지 않고 구조만 그린다.** 공식 로고·등록상표 이미지를 쓰지 않고, `symbols.json`의 `marks[].art`가 가리키는 기하 도식만 `symbols.js`에서 직접 그린다. 근거 등급과 공식 링크를 항상 함께 두고, 확인하지 못한 의미는 비워 둔다.
- **도감의 아류 항목과 단체 카드를 함께 둘 수 있다.** 천부교 아류로 도감에 오른 에덴성회처럼 교단 결의·공식 거점·교리가 따로 확인되는 단체는 `orgs.json`에 자체 카드를 두고, 도감 항목은 모체(천부교)와의 관계·식별 신호 설명으로 남긴다. 같은 이름의 항목을 두 곳에 두되, 한쪽은 계보 관계, 다른 쪽은 단체 기록이라는 역할을 나눈다.
- **확정되지 않은 사안은 확정처럼 쓰지 않는다.** 사건 상태는 문자열이 아니라 사건별 `open`(현재 재판이 진행 중인가)으로 판정한다. 재판 중 사건은 '공소사실·1심'으로 표기하고, 1심 선고는 항소·확정 여부를 사건 `note`에 적는다.
- **위장·유관 도감은 관계의 근거와 수준을 나눠 적는다.** `relation`은 `disclosed`(공식 산하·유관) / `alleged`(위장·전위 지적) / `corporate`(법인·기업) / `school`(학교법인·교육), `certainty`는 A(공식·1차 자료)~D(당사자·탈퇴자 주장)다. '위장' 지적은 법원 판결과 섞지 않고, 수사 중 사안은 항목 `caution`에 '수사 중·미확정'으로 둔다. 출처는 공식 사이트·백과·정론지·교계 연구기관으로 한정하고 제외 매체 7곳은 쓰지 않는다.
- **감별 신호가 없는 단체는 사유를 남긴다.** `tactics-by-group.json`의 `coverage.excluded`에 단체 id와 제외 사유를 적고, `validate`가 42곳 가운데 수록·제외가 빠짐없이 맞는지 검사한다(현재 40곳 수록, 오대양·안산 Y교회 2곳 제외). 제외는 자료가 없을 때만 쓰고, 억지로 신호를 만들지 않는다.
- **감별 신호는 그 단체에서만 확인된 것으로 쓴다.** 여러 단체가 나눠 쓰는 방식은 `shared`(공통 수법)로 빼서 퀴즈 정답이 될 수 없게 한다. 각 신호에는 근거 등급 A~D와 출처 URL을 붙이고, 하나의 신호가 최소 1건의 출처를 가진다. C·D에는 화면에서 '근거 낮음'을 표시하고, **D는 퀴즈에 쓰지 않는다**. 설득 문구·모집 스크립트는 데이터에 넣지 않고 인식 신호와 대응만 적는다.
- **시나리오는 감별 훈련으로만 만든다.** `scenarios.json`은 상황 설명·접근 신호·대응(계속/선 긋기)만 담고, 설득 문구·교리 유도 스크립트는 넣지 않는다. 단계의 신호는 `tactics-by-group.json`의 감별 신호를 id로 참조해 문구·근거 등급·출처가 자동으로 붙고(파일에 직접 URL을 쓰지 않는다), 단체는 그 경로에서 공적으로 확인된 한 곳으로 묶어 신호가 단계마다 일관되게 이어진다. 어느 단계에서 멈춰도 출구(exit)를 두고, 첫 단계 출구는 '안전'으로 둔다.
- **모든 단체·거점에 출처를 붙인다.** 출처가 확인되지 않은 결의는 `미규정`/`미확인`으로 남긴다.
- **2026년 총회 결의는 `rulings.denomRulings`에 회기·문구·출처와 함께 둔다.** 단체 카드가 있는 대상은 `orgId`로 카드의 `denomRulings`(같은 교단·연도·수위)와 연결하고, 카드가 없는 대상(성경총회·기쁨의교회·손원영·한기총 등)은 이 표에만 기록한다. 아직 결의가 아닌 조사·예고는 `rulings.upcoming`, 이단 해지·참여자제 해지처럼 별개 결정은 `rulings.otherDecisions`에 둔다.
- **당사자 반론이 있으면 함께 적는다** (`caution`).
- 개인정보(실명·핸들·이메일·전화번호·거주 지역)는 사이트에 넣지 않는다. `validate`가 `public/` 전체(GeoJSON·CSV·정적 페이지 포함)를 검사한다.
- **데이터를 고치면 `npm run build`.** 정적 페이지 42개와 `sitemap.xml`, 첫 화면 목록은 `orgs.json` 등에서 생성한 결과물을 커밋한다. `validate`·`npm test`가 페이지와 데이터가 어긋나면 실패한다.

## 배포
배포는 `main` 브랜치에 푸시될 때 자동으로 수행되며, 수동 배포는 GitHub Actions의 `workflow_dispatch` 기능을 통해 실행할 수 있습니다. 배포를 위해 저장소에 `CLOUDFLARE_API_TOKEN`과 `CLOUDFLARE_ACCOUNT_ID` 두 개의 GitHub Secrets이 필요합니다.

`wrangler.jsonc`:

```jsonc
{
  "name": "kult-archive",
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "./public", "not_found_handling": "404-page" }
}
```

`not_found_handling: "404-page"`는 없는 주소에 `public/404.html`을 **404 상태로** 돌려줍니다(본문 있는 하드 404). 모든 주소를 200으로 만드는 `single-page-application`은 소프트 404를 만들므로 쓰지 않습니다.

## 검색·공유 기본기

- `index.html` head: `canonical`(사이트 루트) = `og:url`, `og:site_name`·`og:locale`(ko_KR), `twitter:title`·`twitter:description`, `robots`(`index,follow,max-image-preview:large,max-snippet:-1`), `manifest` 링크
- `manifest.webmanifest`: `name`·`short_name`·`start_url: "/"`·`display: "standalone"`·배경/테마 `#0a0c10`·아이콘 4종(180·192·512 PNG + `favicon.svg` any). 512 아이콘은 `favicon.svg`(계시의 전시안)를 같은 도안으로 그대로 래스터화했습니다
- `404.html`: 같은 CSS·테마의 안내 화면, `noindex,follow`, `/`·`/#archive`·`/#lineage`·`/#rulings` 링크. 링크는 모두 절대 경로(어느 깊이에서 열려도 깨지지 않게)
- description은 75자 — 식별어(`국내 사이비·이단`)를 앞에 두고 `교단 판단과 법정 판단을 구분` 문장으로 닫습니다. 네이버 서치어드바이저 권장(80자 이내)에 맞추고, 수록 단체 수가 바뀌어도 틀리지 않게 고정 숫자(곳 수)는 넣지 않습니다

## 구조화 데이터 — JSON-LD

`scripts/build-jsonld.mjs`가 데이터에서 스키마를 만들고, `npm run build`가 단체 페이지 42장과 첫 화면에 넣는다(결과를 커밋). 스키마는 데이터와 어긋나면 `validate`·`npm test`가 실패한다.

| 위치 | 스키마 | 근거 필드 |
|---|---|---|
| `/org/<id>/` | `Organization` | `name`·`alternateName`(aliases)·`foundingDate`·`address`(hq)·`sameAs`(symbols.official)·`description` |
| `/org/<id>/` | `WebPage` | `name`(title)·`description`·`dateModified`(데이터 기준일)·`citation`(출처 URL)·`inLanguage: ko` |
| `/org/<id>/` | `BreadcrumbList` | 홈 › 단체 아카이브 › 단체명 |
| `/org/<id>/` | `FAQPage` | 화면 '자주 묻는 질문' 3문항 — 본문 텍스트와 글자 그대로 일치(`faqItemsOf()`) |
| `/` | `Organization`(발행자) · `WebSite` · `ItemList`(단체 42) | `name`·`alternateName`·`url`·`inLanguage`·`description`, 목록은 `/org/<id>/` |
| `/` | `Dataset` | `license`(CC BY 4.0)·`spatialCoverage: 대한민국`·`distribution`(locations.geojson·locations.csv·orgs.json) |

**쓰지 않는 타입과 이유** — `LocalBusiness`는 종교 단체 거점을 영업장으로 선언하는 셈이고 주소·영업시간 요건도 없습니다(거점은 지도 데이터의 `Place`로만). `Article`·`NewsArticle`은 뉴스 사이트가 아니고 저자·headline·이미지 요건을 채울 수 없으며, `HowTo`는 리치 결과가 종료됐습니다. `potentialAction: SearchAction`도 쓰지 않습니다 — 검색은 URL이 아니라 JS 내부에서 동작합니다.

**`FAQPage`는 단체 페이지에만 씁니다 (CKCZ-145).** 처음부터 쓰지 않던 이유는 "Q. 이 단체는 이단인가? A. 그렇다"처럼 기계가 읽는 단정만 남는 일이었습니다. 그래서 질문을 낙인이 아니라 공적 기록의 존재와 수위로 바꾸고("이단으로 결의된 기록이 있나요?" → 결의 건수와 수위 열거, 비기독교 신흥종교에는 이단 질문 자체를 만들지 않음, 천주교 교령 사례는 교령 질문), 답변은 본문 데이터만 재구성합니다. 화면 FAQ 블록과 FAQPage 본문은 `faqItemsOf()` 하나로 글자 그대로 일치합니다. Google FAQ 리치 결과는 정부·의료기관으로 제한돼 있지만, 검색 질의 매칭과 AI 인용을 위한 구조화 데이터로는 가치가 있어 남깁니다.

- **`foundingDate`는 ISO만.** `founded`가 `"1984. 3. 14"`·`"1980년대"`·`"1962 대구 → 1981. 11."`처럼 자유 서술이라 **선두 4자리 연도만** 읽습니다. 날짜 형태(`YYYY. M. D.`)면 `1984-03-14`, 아니면 `1984`. 월까지만 있는 값(`1964. 4.`)은 연도로 줄이고, 연도를 읽을 수 없으면(`"19세기 미국"`, 빈 값) **필드를 넣지 않습니다** — 추정하지 않습니다. 42곳 중 39곳에 값이 있고 인터콥·여호와의 증인·안산 Y교회는 없습니다.
- **민감 서술은 `Organization.description`에 넣지 않습니다.** 설명은 요약 첫 문장("무엇인가") + `교단의 신학적 판단이며 법적 유죄 판단이 아니다.`까지입니다. 첫 문장이 사건 서술이면(예: 은혜로교회) 흐름 이름으로 만든 중립 문장으로 바꿉니다. 교단 결의·판결·수사는 본문 표와 `citation`에 있습니다.
- **`sameAs`는 표식 자료(`symbols.json`)의 `official.url` 42/42**입니다. 그중 일부는 단체 자체 사이트가 아니라 백과·보도·디자인 자료 같은 참조 URL입니다(천부교·여호와의 증인·아가동산 등). `front-groups`의 `official`은 쓰지 않습니다 — 위장·유관 기관은 단체와 다른 대상입니다.
- **`Organization.url`은 이 아카이브의 단체 페이지**입니다. 단체 자체 사이트를 정본으로 단정하지 않고, 공식·참조 URL은 `sameAs`에 둡니다.
- 첫 화면 블록은 `public/index.html`의 `<!-- jsonld:start --> … <!-- jsonld:end -->` 사이에 생성됩니다. 단체 페이지는 머리의 `<script type="application/ld+json">` 4블록(Organization·WebPage·BreadcrumbList·FAQPage)이고, **실행 스크립트는 0**입니다(JSON-LD만 있음).

## AEO — 답변 엔진이 인용하게

ChatGPT·Perplexity·Claude·네이버 AI 브리핑 같은 답변 엔진이 이 아카이브를 **인용할 수 있게** 만드는 부분입니다. 스키마를 늘리는 대신, 이미 검수한 문장과 데이터를 밖에서 읽히게 하는 데 집중했습니다.

| 자산 | 내용 | 생성 |
|---|---|---|
| `public/llms.txt` | llmstxt.org 형식 — `# kult-archive`, 2줄 정의, `## 무엇이 있나`(단체·계보·도감·거점·감별 신호·포교 시나리오·결의/판결·출처·질문형 FAQ 수치), `## 데이터`(JSON 7종 링크 + 1줄 설명), `## FAQ`(질문형 FAQ 안내), `## 읽을 때`(고지·인용 문구) | `npm run build` — 수치는 전부 데이터에서 센다 |
| `public/robots.txt` | `GPTBot`·`ClaudeBot`·`PerplexityBot`·`Google-Extended` 에 `Allow: /` 를 **명시**하고 이유와 FAQ·llms.txt 안내를 주석으로 남긴다 | 손으로 쓴 파일(정책) |
| 단체 페이지 상단 | `summary` 첫 문장 그대로인 **한 문장 정의** + 바로 아래 고지 1문장(`교단의 신학적 판단이며 법적 유죄 판단이 아니다.`) — 문장 하나만 뽑혀도 맥락이 따라간다 | `scripts/build-pages.mjs` |
| 단체 페이지 4문항 | 무엇인가(`summary` 나머지) · 언제 시작됐나(`founded` 원문, 없으면 "확인된 설립 연도가 데이터에 없습니다.") · 어떤 공적 기록이 있나(결의·교령·교계 규정·사건 건수와 확정/재판 중) · 어떻게 구별하나(`symbols.field` + `tactics-by-group` 고유 신호) — **화면에 보이는 문장이며 스키마가 아니다** | 같은 스크립트 |
| 단체 페이지 질문형 FAQ | 이단 결의 기록이 있나요(수위 열거) · 판단 근거는 무엇인가요(`summary` 첫 문장·`doctrine`) · 어떤 판결·사건 기록이 있나요(확정/재판 중 구분) — **화면 텍스트와 FAQPage JSON-LD가 글자 그대로 일치**한다. 비기독교·천주교 교령 사례는 질문 자체가 다르다 | 같은 스크립트(`faqItemsOf()`) |
| 기록 기준일 | 첫 화면 머리·푸터의 `<!-- updated:start -->…<!-- updated:end -->` 를 데이터 `updated` 로 치환. 단체 페이지 `dateModified`·`기록 기준일`도 같은 값 | 같은 스크립트 |

- **`FAQPage` 는 단체 페이지에만 씁니다 (CKCZ-145)** — 화면에 실제로 보이는 질문형 FAQ와 글자 그대로 일치할 때만 넣고, 4문항은 여전히 스키마가 아닙니다(위 JSON-LD 절 참조). 문항이 2개 미만인 단체는 블록과 스키마를 함께 생략합니다.
- `llms.txt` 의 `data/` 링크는 `validate` 가 실제 파일과 대조하고, `npm test` 가 디스크 파일과 생성기 출력이 같은지 확인합니다. 수치는 `llmsStats()` 가 데이터에서 세므로 단체·신호가 늘면 자동으로 따라갑니다.
- 차단으로 정책을 바꾸려면 `robots.txt` 의 네 `Allow: /` 를 `Disallow: /` 로 바꾸면 됩니다(그 판단은 운영자 몫).

## 트래픽 · 참여 지표 (Umami)

쿠키와 개인정보(PII)를 수집하지 않는 Umami 분석 스크립트로 검색 실행·단체 진입(`search_execute`, `org_navigate`), FAQ·경로 펼침(`faq_expand`), 예방 콘텐츠 클릭(`prevention_click`), 데이터 다운로드(`data_download`) 4대 흐름을 계측합니다. 차단·오프라인 환경에서는 무해한 no-op으로 동작하며, 이벤트 명세·KPI 매핑·월간 점검 템플릿은 [`docs/metrics.md`](docs/metrics.md)에 정리했습니다.

## 고지

이 아카이브는 연구·예방 목적의 정리이며 특정 개인을 공격할 목적이 아닙니다. '이단' 표기는 해당 교단의 신학적 판단이고, 비기독교 신흥종교에는 쓰지 않았습니다. 천주교에서 갈라진 사례는 개신교 교단의 '이단' 결의가 아니라 교구 교령·주교회의 공문을 근거로 적었습니다. 형사 사건은 확정 판결과 재판 중인 사건을 구분했습니다. 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다. 법원은 종교·이단 비판을 표현의 자유로 폭넓게 보호하면서(대법원 2010. 9. 9. 선고 2008다84236), 개별 보도의 허위 부분에는 정정·반론·배상을 명했습니다(대법원 2017. 11. 23.).

표식 도식은 공식 로고가 아니라 구조를 설명하기 위해 새로 그린 그림이며, 단체 명칭과 표식은 각 단체의 상표일 수 있습니다. 이 사이트는 식별·비평 목적으로만 이름을 사용하며 어떤 단체와도 제휴·후원 관계가 없습니다. 거점 좌표는 공개 자료를 바탕으로 한 근사값으로, 방문·출입을 권하거나 안내하려는 목적이 아닙니다.
