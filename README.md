# kult-archive · 국내 사이비·이단 · 신흥종교 계보 아카이브

국내 사이비종교·이단 단체와 비기독교 신흥종교의 **계보와 공적 기록**을 한 화면에서 읽는 정적 웹 아카이브입니다.
외부 스크립트·폰트·CDN 없이 HTML/CSS/JS + JSON만으로 동작하며, Cloudflare Workers Static Assets로 그대로 배포할 수 있습니다.

- 저장소: `chukycheese/kult-archive`
- 배포 주소(예정): https://kult-archive.inkstone.workers.dev/
- 기록 기준일: 2026-11-23

## 보기 4개

| 탭 | 내용 |
|---|---|
| 🌳 계보도 | 1930년대 신비주의(김성도·백남주·황국주) → 김백문 → 문선명·박태선 → 유재열·이만희·조희성, 구원파 3파, 안상홍→장길자까지 인터랙티브 SVG 관계도. '해외 기원'·'비기독교 신흥종교' 열은 연결선 없이 연대 위치만 표시. 노드 클릭 시 상세. |
| 🗂️ 단체 아카이브 | 25개 단체(기독교계 20 · 비기독교 5) + 부록 4건. 흐름·계통·교단 규정·법원 기록 필터, 키워드·초성(ㅅㅊㅈ) 검색, 카드 클릭 시 교리·판결·교단 결의·전문가 진단·출처. |
| ⚖️ 교단 규정 · 판결 | 예장합동·통합·고신·합신·기성·기감·한기총 7개 교단 매트릭스(비기독교 단체 제외), 형사 확정 / 재판 중 / 민사·헌법 판결 타임라인, 연표. |
| 🛡️ 포교 수법 · 예방 | 2025~2026 보도 기반 포교 4단계, 통제 3요소, 접근 경로 10종, 자가 점검 체크리스트, 탈퇴 이후, 도움받을 곳. |

## 구조

```
kult-archive/
├─ public/                 # 배포되는 정적 자산 (assets 디렉터리)
│  ├─ index.html
│  ├─ styles.css           # 다크 잉크 테마 · 반응형
│  ├─ core.js              # 검색·필터·레이아웃 등 순수 로직 (브라우저+Node 공용)
│  ├─ app.js               # 렌더링·탭·다이얼로그
│  ├─ data/
│  │  ├─ orgs.json         # 단체 25(기독교계 20·비기독교 5) + 부록 4
│  │  ├─ lineage.json      # 계보 노드·링크·흐름 정의
│  │  ├─ rulings.json      # 교단 매트릭스 정의·판결 타임라인·연표
│  │  └─ tactics.json      # 포교 경로·체크리스트·출처
│  ├─ favicon.svg · robots.txt
├─ scripts/validate.mjs    # 데이터 무결성 + 개인정보 + 외부 의존성 검사
├─ tests/                  # Node 단위 테스트, Playwright E2E
├─ screenshots/            # 검증 스크린샷
├─ wrangler.jsonc          # name: kult-archive, assets: ./public
└─ package.json
```

## 명령

```bash
npm run validate     # 데이터·개인정보·의존성 검증
npm test             # 단위 테스트 (node --test)
npm run check        # validate + test
npm run e2e          # Playwright (데스크톱 1280×800 / 모바일 390×844) — 스크린샷 포함
npm run dev          # wrangler dev
npm run deploy       # wrangler deploy
```

E2E는 파이썬 Playwright를 사용합니다(환경에 chromium이 필요). 스크린샷은 `screenshots/`에 저장됩니다.

## 검증 결과 (2026-11-23)

| 검사 | 결과 |
|---|---|
| `scripts/validate.mjs` | **24/24 통과** — 단체 25·부록 4, id 중복 0, 계보 노드 44·링크 25, 계통·배지 값, 비기독교 단체 교단 결의 0, 외국계 라벨, 출처 URL 형식, 개인정보 문자열 0, 외부 리소스 0 |
| `node --test` | **21/21 통과** — 초성 검색(ㅅㅊㅈ)·다중어 AND, 흐름/계통/교단/법원 필터, 최고 규정 수위, 판결 타임라인, 계보 좌표·겹침, 매트릭스 |
| Playwright 데스크톱 1280×800 | 4개 탭 가로 오버플로 0 · 뷰포트 밖 요소 0 · 콘솔 오류 0 · HTTP 오류 0 · 노드 클릭/검색/필터/상세/체크리스트 동작 |
| Playwright 모바일 390×844 | 4개 탭 가로 오버플로 0 · 콘솔/HTTP 오류 0 · 탭·매트릭스 가로 스크롤 · 다이얼로그 뷰포트 내 |
| 합계 | **E2E 83/83 통과** |

스크린샷: `screenshots/desktop-1280x800-lineage.png`, `desktop-1280x800-archive.png`, `desktop-1280x800-rulings.png`, `desktop-1280x800-rulings-timeline.png`, `desktop-1280x800-tactics.png`, `desktop-1280x800-tactics-checklist.png`, `mobile-390x844-lineage.png`, `mobile-390x844-archive.png`, `mobile-390x844-rulings.png`, `mobile-390x844-tactics.png`, `mobile-390x844-detail.png`.

## 데이터 규칙

- **교리 판단과 법적 판단을 분리**한다. `denomRulings[].level`은 교단의 신학적 판단(`이단`/`이단성`/`예의주시`/`참여자제`), `cases[].state`는 사법 상태(`확정`/`1심`/`진행중`/`무죄`/`불기소`/`민사`/`미규명`/`수사`/`해산확정`)다.
- **계통(`tradition`)을 구분한다.** `기독교` 단체만 교단 결의·`이단` 배지를 쓴다. `비기독교` 신흥종교(한국SGI·천리교·대순진리회·증산도·단월드)는 `badges`(`신흥종교`/`사회적 논란`/`분열·내부 갈등`)로 표시하고 `denomRulings`는 비워 둔다. 예장합신이 단월드를 `사이비종교`로 규정한 것처럼 교계 판단이 있는 경우는 `churchRulings`에 따로 적어 `이단` 배지·매트릭스와 섞지 않는다. 원불교·천도교처럼 제도권 종단으로 공인된 종교는 넣지 않는다.
- **확정되지 않은 사안은 확정처럼 쓰지 않는다.** 재판 중 사건은 '공소사실·1심'으로 표기한다.
- **모든 단체에 출처를 붙인다.** 출처가 확인되지 않은 결의는 `미규정`/`미확인`으로 남긴다.
- **당사자 반론이 있으면 함께 적는다** (`caution`).
- 개인정보(실명·핸들·이메일·전화번호·거주 지역)는 사이트에 넣지 않는다. `validate`가 `public/` 전체를 검사한다.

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

이 아카이브는 연구·예방 목적의 정리이며 특정 개인을 공격할 목적이 아닙니다. '이단' 표기는 해당 교단의 신학적 판단이고, 비기독교 신흥종교에는 쓰지 않았습니다. 형사 사건은 확정 판결과 재판 중인 사건을 구분했습니다. 재판 중인 사건의 피고인은 유죄가 확정되지 않았습니다. 법원은 종교·이단 비판을 표현의 자유로 폭넓게 보호하면서(대법원 2010. 9. 9. 선고 2008다84236), 개별 보도의 허위 부분에는 정정·반론·배상을 명했습니다(대법원 2017. 11. 23.).
