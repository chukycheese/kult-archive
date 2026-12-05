# kult-archive · 국내 사이비·이단 · 신흥종교 계보 아카이브

국내 사이비종교·이단 단체, 비기독교 신흥종교, 천주교에서 갈라진 사례를 **계보와 공적 기록**으로 한 화면에서 읽는 정적 웹 아카이브입니다.
외부 스크립트·폰트·CDN·지도 라이브러리 없이 HTML/CSS/JS + JSON만으로 동작하며, Cloudflare Workers Static Assets로 그대로 배포할 수 있습니다.

- 저장소: `chukycheese/kult-archive`
- 배포 주소(Cloudflare 연결 후): https://kult-archive.inkstone.workers.dev/
- 기록 기준일: 2026-12-05

## 보기 6개

| 탭 | 내용 |
|---|---|
| 🌳 계보도 | **11개 흐름 · 59개 노드 · 36개 링크**. 1917년 이순화·정도교와 남방여왕·한에녹에서 김성도·유명화·백남주·김백문·황국주·정득은을 거쳐 문선명·박태선(전도관·신앙촌)까지, 다시 유재열·백만봉·홍종효·이만희·조희성·김풍일·구인회, 구원파 3파, 안상홍→장길자까지 인터랙티브 SVG 관계도. 한쪽 사료에만 있는 연결은 '주장'(점선+점)으로 구분하고, '해외 기원'·'비기독교 신흥종교'·'가톨릭 파생' 사례는 연결선 없이 연대 위치만 표시. 노드 클릭 시 상세. 출처와 판단 근거는 `docs/lineage-sources.md`. |
| 🗂️ 단체 아카이브 | **33개 단체(기독교계 27 · 비기독교 6)**. 2026-12-05에 부록 4건(다미선교회·최태민 영세교·평강제일교회·베뢰아·큰믿음교회)을 본편으로 승격해 부록 섹션을 없앴다. 흐름·계통·교단 규정·법원 기록 필터, 키워드·초성(ㅅㅊㅈ) 검색(직접 일치 우선 정렬), 카드 클릭 시 교리·판결·교단 결의·전문가 진단·**표식 도식**·출처. 아래에 **표식·식별 도식 33개 단체 전수** 갤러리. |
| 🎭 위장·유관 도감 | **기관 34곳 · 모체 단체 8곳**. 이름만 봐서는 모체가 드러나지 않는 평화·청년·봉사·교육·언론·기업·학교 기관을 기관명·모체·초성 검색과 분야·모체·관계 유형 필터로 찾는다. 관계 유형(공식 산하·유관 / 위장·전위 지적 / 법인·기업 / 학교법인)과 근거 수준(A~D)을 분리하고, 카드에서 실제 연관성·식별 신호·출처·주의를 연다. |
| 📍 거점 지도 | **순수 SVG 대한민국 지도**(시도 윤곽 17개 + 서해·동해·남해) 위에 **공식 본부·연수원·역사적 거점 30곳**(28개 단체 — 2026-12-04 다락방 237센터·만민중앙교회·단월드·몰몬교 서울 성전·은혜로교회·평강제일교회·성락교회·다미선교회 터 추가). 지도에 넣지 않은 단체는 사유와 함께 지도 옆에 적었습니다. 흐름·계통·거점 종류 필터가 아카이브와 연동되고, 핀/묶음 클릭 → 거점 요약 · 단체 상세 · 네이버지도/카카오맵/Google 지도. GeoJSON·CSV 내려받기. |
| ⚖️ 교단 규정 · 판결 | 예장합동·통합·고신·합신·기성·기감·한기총 7개 교단 매트릭스(비기독교·천주교 파생 제외), 형사 확정 / 재판 중 / 민사·헌법 판결 타임라인, 연표. |
| 🛡️ 포교 수법 · 예방 | 2025~2026 보도 기반 포교 4단계, 통제 3요소, 접근 경로 11종(힐링·명상 프로그램 포함), 자가 점검 체크리스트, 탈퇴 이후, 도움받을 곳. |

## 거점 지도 · 데이터 내보내기

거점은 **언론·백과·공식 사이트에 공개된 공식 본부·연수원·역사적 거점만** 담았습니다. 개별 지부·소규모 모임 장소·사적 주소는 넣지 않았습니다.
좌표는 공개된 도로명주소를 바탕으로 한 근사값이고, 항목마다 `precision`(건물 · 부지 · 부지(일대) · 동 · 일대(추정))으로 정밀도를 밝혔습니다.

| 파일 | 내용 |
|---|---|
| `public/data/locations.geojson` | 표준 `FeatureCollection`(Point). `id` · `name` · `orgId` · `kind` · `status` · `region` · `address` · `precision` · `basis` · `note` · `sources[]` · `updated` |
| `public/data/locations.csv` | 위 GeoJSON에서 생성한 표(엑셀용). `npm run locations:csv`로 다시 만든다 |
| `public/data/orgs.json` | 단체 33 (부록 0 — 전건 본편 승격, 교리·판결·교단 결의·출처) |
| `public/data/symbols.json` | 표식 도식 33개 단체 전수 — 구조·색·현장 표기·근거 등급 |
| `public/data/front-groups.json` | 위장·유관 기관 34곳 — 모체 `orgId`·분야·관계 유형·근거 수준·식별 신호·출처 |

사이트 안의 **📍 거점 지도 → 데이터 내보내기**에서 파일로 받거나, 배포 후 아래 URL로 바로 가져다 쓸 수 있습니다.

```
https://kult-archive.inkstone.workers.dev/data/locations.geojson
https://kult-archive.inkstone.workers.dev/data/locations.csv
https://kult-archive.inkstone.workers.dev/data/orgs.json
https://kult-archive.inkstone.workers.dev/data/symbols.json
https://kult-archive.inkstone.workers.dev/data/front-groups.json
```

GeoJSON 머리말에 `license`(CC BY 4.0) · `attribution` · `scope` · `disclaimer`를 넣었습니다. 인용할 때 `출처: kult-archive`를 밝혀 주세요.
QGIS·Kepler.gl·Leaflet 등에 그대로 올릴 수 있고, `[lon, lat]` 순서의 WGS84 좌표입니다.

## 표식 · 식별 도식

`research/kult-symbols.md`(2026-11-23 조사, 20개 단체)를 바탕으로 **공식 로고·등록상표를 복제하지 않고** 표식의 기하 구조(원·선·꽃잎의 개수와 배치)만 새로 그린 SVG 도식입니다. 2026-12-05에 수록 33개 단체 전수로 넓혔습니다 — 새로 확인한 만민중앙교회(성전 실루엣)·평강제일교회(방패 문장)·베뢰아 성락교회(붉은 봉·11권의 책)·사랑하는교회(하트·십자)는 등급 A, 표식이 확인되지 않은 6곳(은혜로교회·아가동산·오대양·다미선교회·최태민 영세교·지리산 영체마을)은 등급 D로 사유를 적었습니다.

- 등급 **A**(공식 홈페이지·디자인 가이드) · **B**(백과·논문·교구 공문·상표 공보) · **C**(형태는 확인, 의미 설명은 미확인) · **D**(자체 표식 확인 실패)
- 색은 화면에서 본 근사값(`≈`)이고, 공식 색 규정이 확인된 곳(마리아의 구원방주 PANTONE 297C·285C·281C)만 정확한 값을 적었습니다.
- 상표가 확인된 표식(신천지 제42-0001873호, 여호와의 증인 미국 제6006447호, 안식교)은 상표 사실을 카드에 명시하고, 도식은 구조 설명임을 라벨로 붙였습니다.
- 카드마다 "공식 로고가 아닌 구조 도식" 문구와 **공식 로고 링크**를 함께 둡니다.

## 구조

```
kult-archive/
├─ public/                 # 배포되는 정적 자산 (assets 디렉터리)
│  ├─ index.html
│  ├─ styles.css           # 다크 잉크 테마 · 반응형
│  ├─ core.js              # 검색·필터·레이아웃·투영·묶음·CSV 등 순수 로직 (브라우저+Node 공용)
│  ├─ symbols.js           # 표식 구조 도식 28종 (직접 그린 SVG, 외부 의존 0)
│  ├─ app.js               # 렌더링·탭·다이얼로그·지도 상호작용
│  ├─ data/
│  │  ├─ orgs.json         # 단체 33(기독교계 27·비기독교 6) + 부록 0
│  │  ├─ lineage.json      # 계보 노드·링크·흐름 정의
│  │  ├─ rulings.json      # 교단 매트릭스 정의·판결 타임라인·연표
│  │  ├─ tactics.json      # 포교 경로·체크리스트·출처
│  │  ├─ symbols.json      # 표식 구조·색·현장 표기·근거 등급 (33개 단체)
│  │  ├─ front-groups.json # 위장·유관 기관 34곳 (모체·분야·관계 유형·출처)
│  │  ├─ locations.geojson # 공식 거점 30곳 (GeoJSON 원본)
│  │  ├─ locations.csv     # 같은 내용의 CSV (스크립트로 생성)
│  │  └─ korea-map.json    # 시도 윤곽 SVG path + 지도 투영 변환
│  ├─ favicon.svg · robots.txt
├─ scripts/
│  ├─ validate.mjs         # 데이터 무결성 + GeoJSON + 표식 + 개인정보 + 외부 의존성 검사
│  └─ build-locations-csv.mjs
├─ tests/                  # Node 단위 테스트, Playwright E2E
├─ screenshots/            # 검증 스크린샷
├─ wrangler.jsonc          # name: kult-archive, assets: ./public
└─ package.json
```

## 명령

```bash
npm run validate      # 데이터·GeoJSON·표식·개인정보·의존성 검증
npm test              # 단위 테스트 (node --test)
npm run check         # validate + test
npm run e2e           # Playwright (데스크톱 1280×800 / 모바일 390×844) — 스크린샷 포함
npm run locations:csv # locations.geojson → locations.csv
npm run dev           # wrangler dev
npm run deploy        # wrangler deploy
```

E2E는 파이썬 Playwright를 사용합니다(환경에 chromium이 필요). 스크린샷은 `screenshots/`에 저장됩니다.

## 검증 결과 (2026-12-05)

| 검사 | 결과 |
|---|---|
| `scripts/validate.mjs` | **72/72 통과** — 단체 33·부록 0, 계보 노드 50·링크 25, 계보-단체 연결 33/33, 천주교 교령 2건(개신교 결의와 분리), **거점 30건(orgId 유효·좌표 한국 범위·정밀도·출처)**, **CSV 30행 = GeoJSON 30건**, **표식 33개 단체 전수(art 함수 28종 대조·등급 D 사유 검사)**, **시도 윤곽 17개**, **도감 34곳(orgId 유효·관계 유형·근거 수준·분야·식별 신호·출처 URL)**, 내보내기 링크 5종, 개인정보 문자열 0, 외부 리소스 0 |
| `node --test` | **47/47 통과** — 초성·검색·필터·계보 좌표·매트릭스 + **투영·거점 좌표 검산(과천·금산·여주·나주)·거점 필터·미수록 단체 5곳 불변식·핀 묶음·CSV 동일성·표식 도식 SVG 유효성·신규 도식 4종·등급 D 6곳** + **도감 검색·필터·모체 연결·제외 매체 0** |
| Playwright 데스크톱 1280×800 | 6개 탭 가로 오버플로 0 · 콘솔/HTTP 오류 0 · **수도권 확대 → 핀 24개 분리 · 핀→요약→단체 상세 · 외부 지도 링크 3종 · 종류/흐름 필터 연동 · GeoJSON 200 · 단체 카드 33 · 표식 카드 33 · 도감 34곳·검색·필터·상세·모체 이동** |
| Playwright 모바일 390×844 | 6개 탭 가로 오버플로 0 · 콘솔/HTTP 오류 0 · 지도 핀·목록 30 → 요약(패널 뷰포트 내) · 단체 카드 33 · 표식 카드 33 · 도감 34곳·검색·상세 |
| 합계 | **E2E 195/195 통과** |

스크린샷: `screenshots/desktop-1280x800-lineage.png`, `desktop-1280x800-archive.png`, `desktop-1280x800-map.png`, `desktop-1280x800-map-selected.png`, `desktop-1280x800-symbols.png`, `desktop-1280x800-rulings.png`, `desktop-1280x800-rulings-timeline.png`, `desktop-1280x800-tactics.png`, `desktop-1280x800-tactics-checklist.png`, `desktop-1280x800-fronts.png`, `desktop-1280x800-front-detail.png`, `mobile-390x844-lineage.png`, `mobile-390x844-archive.png`, `mobile-390x844-map.png`, `mobile-390x844-symbols.png`, `mobile-390x844-rulings.png`, `mobile-390x844-tactics.png`, `mobile-390x844-detail.png`, `mobile-390x844-fronts.png`, `mobile-390x844-front-detail.png`.

이슈 #4(부록 승격·표식 완성) 확인용: `desktop-1280x800-issue4-promoted-{damission,choetaemin,pyeonggang,berea,bigfaith}.png`, `desktop-1280x800-issue4-symbol-{manmin,pyeonggang,berea,bigfaith,grace}.png`, `desktop-1280x800-issue4-detail-berea.png`, `desktop-1280x800-issue4-symbols-grid.png` 및 같은 이름의 `mobile-390x844-issue4-*`.

## 데이터 규칙

- **교리 판단과 법적 판단을 분리**한다. `denomRulings[].level`은 교단의 신학적 판단(`이단`/`이단성`/`예의주시`/`참여자제`), `cases[].state`는 사법 상태(`확정`/`1심`/`진행중`/`무죄`/`불기소`/`민사`/`미규명`/`수사`/`해산확정`)이고, 항소심에서 끝나 상고·확정 기록을 확인하지 못한 사건은 `종결`, 피고인 사망으로 형이 확정되지 않은 사건은 `공소기각`으로 적는다.
- **계통(`tradition`)을 구분한다.** `기독교` 단체만 교단 결의·`이단` 배지를 쓴다. `비기독교` 신흥종교(한국SGI·천리교·대순진리회·증산도·단월드)는 `badges`(`신흥종교`/`사회적 논란`/`분열·내부 갈등`)로 표시하고 `denomRulings`는 비워 둔다. 예장합신이 단월드를 `사이비종교`로 규정한 것처럼 교계 판단이 있는 경우는 `churchRulings`에 따로 적어 `이단` 배지·매트릭스와 섞지 않는다.
- **천주교 사례는 `catholicRulings`로 따로 적는다.** 마리아의 구원방주·베이사이드처럼 천주교 신앙에서 갈라진 사례는 `tradition: "기독교"`, `stream: "catholic"`으로 두되 `denomRulings`에는 넣지 않고, 교구 교령·교구장 공지문·주교회의 공문·교황청 서신을 적는다.
- **거점은 공개된 곳만, 정밀도를 밝혀서.** `locations.geojson`에는 공식 본부·연수원·역사적 거점만 넣고, 개별 지부·사적 주소는 넣지 않는다. `precision`은 `건물`/`부지`/`부지(일대)`/`동`/`일대(추정)`, `basis`에는 좌표를 어떻게 정했는지(도로명주소 지오코딩·보도 기반 일대) 적는다. 터가 비정된 곳(`scj-jangmak`)은 `일대(추정)`으로 표시한다.
- **표식은 복제하지 않고 구조만 그린다.** 공식 로고·등록상표 이미지를 쓰지 않고, `symbols.json`의 `marks[].art`가 가리키는 기하 도식만 `symbols.js`에서 직접 그린다. 근거 등급과 공식 링크를 항상 함께 두고, 확인하지 못한 의미는 비워 둔다.
- **확정되지 않은 사안은 확정처럼 쓰지 않는다.** 재판 중 사건은 '공소사실·1심'으로 표기한다.
- **위장·유관 도감은 관계의 근거와 수준을 나눠 적는다.** `relation`은 `disclosed`(공식 산하·유관) / `alleged`(위장·전위 지적) / `corporate`(법인·기업) / `school`(학교법인·교육), `certainty`는 A(공식·1차 자료)~D(당사자·탈퇴자 주장)다. '위장' 지적은 법원 판결과 섞지 않고, 수사 중 사안은 항목 `caution`에 '수사 중·미확정'으로 둔다. 출처는 공식 사이트·백과·정론지·교계 연구기관으로 한정하고 제외 매체 7곳은 쓰지 않는다.
- **모든 단체·거점에 출처를 붙인다.** 출처가 확인되지 않은 결의는 `미규정`/`미확인`으로 남긴다.
- **당사자 반론이 있으면 함께 적는다** (`caution`).
- 개인정보(실명·핸들·이메일·전화번호·거주 지역)는 사이트에 넣지 않는다. `validate`가 `public/` 전체(GeoJSON·CSV 포함)를 검사한다.

## 배포

```bash
npx wrangler deploy
```

`wrangler.jsonc`:

```jsonc
{
  "name": "kult-archive",
  "compatibility_date": "2026-10-01",
  "assets": { "directory": "./public" }
}
```

## 고지

이 아카이브는 연구·예방 목적의 정리이며 특정 개인을 공격할 목적이 아닙니다. '이단' 표기는 해당 교단의 신학적 판단이고, 비기독교 신흥종교에는 쓰지 않았습니다. 천주교에서 갈라진 사례는 개신교 교단의 '이단' 결의가 아니라 교구 교령·주교회의 공문을 근거로 적었습니다. 형사 사건은 확정 판결과 재판 중인 사건을 구분했습니다. 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다. 법원은 종교·이단 비판을 표현의 자유로 폭넓게 보호하면서(대법원 2010. 9. 9. 선고 2008다84236), 개별 보도의 허위 부분에는 정정·반론·배상을 명했습니다(대법원 2017. 11. 23.).

표식 도식은 공식 로고가 아니라 구조를 설명하기 위해 새로 그린 그림이며, 단체 명칭과 표식은 각 단체의 상표일 수 있습니다. 이 사이트는 식별·비평 목적으로만 이름을 사용하며 어떤 단체와도 제휴·후원 관계가 없습니다. 거점 좌표는 공개 자료를 바탕으로 한 근사값으로, 방문·출입을 권하거나 안내하려는 목적이 아닙니다.
