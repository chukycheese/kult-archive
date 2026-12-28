#!/usr/bin/env python3
"""kult-archive E2E — 데스크톱 1280x800 / 모바일 390x844
- 4개 탭: 가로 오버플로 0, 콘솔/네트워크 오류 0
- 계보도 노드 클릭 · 검색(초성) · 필터 · 카드 상세 · 체크리스트
- 대표 스크린샷 저장
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import threading
import functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)

# 이 환경의 chromium 공유 라이브러리 경로 (없으면 무시)
LIBS = [Path("/workspace/.libs/root/usr/lib/x86_64-linux-gnu"), Path("/workspace/.libs/root/lib/x86_64-linux-gnu")]
_extra = [str(p) for p in LIBS if p.exists()]
if _extra:
    os.environ["LD_LIBRARY_PATH"] = ":".join(_extra + [os.environ.get("LD_LIBRARY_PATH", "")])

from playwright.sync_api import Error as PlaywrightError, sync_playwright

PORT = 4187
BASE = f"http://127.0.0.1:{PORT}/"
UMAMI_SEND_URL = "https://umami-gray-mu.vercel.app/api/send"

results = []
def check(name, cond, detail=""):
    results.append({"name": name, "pass": bool(cond), "detail": detail})
    print(("  ✓ " if cond else "  ✗ ") + name + (f"  — {detail}" if detail and not cond else ""))

class Quiet(SimpleHTTPRequestHandler):
    # Cloudflare Workers Static Assets(not_found_handling: "404-page")와 같은 동작을 흉내낸다
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json"}

    def log_message(self, *args):
        pass

    def send_error(self, code, message=None, explain=None):
        if code == 404:
            body = (PUBLIC / "404.html").read_bytes()
            self.send_response(404)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        super().send_error(code, message, explain)

def start_server():
    handler = functools.partial(Quiet, directory=str(PUBLIC))
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd

OVERFLOW_JS = """() => {
  const de = document.documentElement;
  return {
    scrollWidth: de.scrollWidth,
    clientWidth: de.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth
  };
}"""

WIDE_JS = """() => {
  const allowed = (el) => el.closest('.map-scroll, .matrix-scroll, .tabs, dialog, .table-scroll');
  const bad = [];
  document.querySelectorAll('body *').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    if (r.right > window.innerWidth + 1 && !allowed(el)) {
      bad.push(el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0] + ' right=' + Math.round(r.right));
    }
  });
  return bad.slice(0, 8);
}"""

VIEWS = ["lineage", "archive", "fronts", "map", "rulings", "tactics", "quiz"]
LD_JS = """() => [...document.querySelectorAll('script[type="application/ld+json"]')]
  .map((s) => { try { return JSON.parse(s.textContent); } catch (e) { return { error: String(e) }; } })"""

VIEW_LABEL = {"lineage": "계보도", "archive": "단체 아카이브", "fronts": "위장·유관 도감", "map": "거점 지도", "rulings": "교단 규정·판결", "tactics": "포교 수법", "quiz": "감별 퀴즈"}


def open_view(page, view):
    page.eval_on_selector(f'#tab-{view}', "e => e.click()")
    page.wait_for_timeout(220)
    visible = page.eval_on_selector(f'#view-{view}', "e => !e.hidden && e.getBoundingClientRect().height > 0")
    check(f"[{page.viewport_size['width']}] 탭 '{VIEW_LABEL[view]}' 표시", visible)


def check_overflow(page, view):
    m = page.evaluate(OVERFLOW_JS)
    ok = m["scrollWidth"] <= m["clientWidth"] + 1 and m["bodyScrollWidth"] <= m["clientWidth"] + 1
    check(f"[{page.viewport_size['width']}] {VIEW_LABEL[view]} 가로 오버플로 0", ok, json.dumps(m))
    bad = page.evaluate(WIDE_JS)
    check(f"[{page.viewport_size['width']}] {VIEW_LABEL[view]} 뷰포트 밖 요소 0", len(bad) == 0, ", ".join(bad))


def scroll_to(page, sel, offset=70):
    page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
    y = page.evaluate(f"document.querySelector('{sel}').getBoundingClientRect().top + window.scrollY - {offset}")
    page.evaluate(f"window.scrollTo(0, {y})")
    page.wait_for_timeout(200)


def _handle_umami_send(route):
    req = route.request
    headers = {"Access-Control-Allow-Origin": "*"}
    try:
        if req.method == "OPTIONS":
            req_headers = req.headers.get("access-control-request-headers", "Content-Type")
            route.fulfill(
                status=204,
                headers={
                    **headers,
                    "Access-Control-Allow-Methods": "POST, OPTIONS",
                    "Access-Control-Allow-Headers": req_headers,
                    "Access-Control-Max-Age": "86400",
                },
            )
            return
        route.fulfill(status=200, content_type="application/json", body="{}", headers=headers)
    except PlaywrightError:
        pass


def new_context(browser, **kwargs):
    """컨텍스트를 생성하고 Umami 전송 요청(/api/send)을 스텁해 실서버 오염과 이동 중 취소를 막는다."""
    ctx = browser.new_context(**kwargs)
    ctx.route(UMAMI_SEND_URL, _handle_umami_send)
    return ctx


def _on_request_failed(req, errors):
    # 페이지 이동·종료 직전에 진행 중이던 Umami 비콘 취소가 간헐적 네트워크 오류로 잡히지 않게 제외한다.
    if req.url == UMAMI_SEND_URL and req.failure == "net::ERR_ABORTED":
        return
    errors.append(f"requestfailed {req.url} {req.failure}")


def run_desktop(browser, errors):
    ctx = new_context(browser, viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page = ctx.new_page()
    console = []
    bad_resp = []
    page.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: console.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: _on_request_failed(r, errors))
    page.on("response", lambda r: bad_resp.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    check("데스크톱 부팅", True)

    for view in VIEWS:
        open_view(page, view)
        check_overflow(page, view)

    # ---- 계보도 ----
    open_view(page, "lineage")
    nodes = page.eval_on_selector_all("#lineage-map .node", "els => els.length")
    links = page.eval_on_selector_all("#lineage-map path.link", "els => els.length")
    check("계보 노드 렌더", nodes >= 25, str(nodes))
    check("계보 링크 렌더", links >= 20, str(links))
    page.eval_on_selector('[data-node="scj"]', "e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    page.wait_for_timeout(250)
    dlg = page.eval_on_selector("#detail", "e => e.open")
    title = page.inner_text("#detail-title") if dlg else ""
    body = page.inner_text("#detail-body") if dlg else ""
    check("계보 노드 클릭 → 상세 열림", dlg and "신천지" in title, title)
    check("노드 상세에 단체 연결", "단체 상세 기록 열기" in body, body[:60])
    page.eval_on_selector('[data-org="scj"]', "e => e.click()") if dlg else None
    page.wait_for_timeout(200)
    check("노드 → 단체 상세 전환", "교단 결의" in page.inner_text("#detail-body"))
    page.click("#detail-close")
    page.wait_for_timeout(150)
    check("상세 닫기", not page.eval_on_selector("#detail", "e => e.open"))

    page.eval_on_selector('[data-node-chip="kimbangmoon"]', "e => e.click()")
    page.wait_for_timeout(200)
    check("흐름 카드 칩 → 상세", "김백문" in page.inner_text("#detail-title"))
    page.click("#detail-close")
    page.wait_for_timeout(120)

    scroll_to(page, "#view-lineage .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-lineage.png"))
    check("스크린샷 desktop-lineage", (SHOTS / "desktop-1280x800-lineage.png").exists())

    # 노드 하이라이트
    page.hover('[data-node="scj"]')
    page.wait_for_timeout(120)
    hi = page.eval_on_selector_all("#lineage-map .node.hi", "els => els.length")
    check("노드 hover 시 연결 강조", hi >= 2, str(hi))

    # ---- 단체 아카이브 ----
    open_view(page, "archive")
    total = page.inner_text("#result-count")
    check("전체 단체 카드 42", total.strip() == "42", total)

    page.fill("#q", "신천지")
    page.wait_for_timeout(300)
    n = page.inner_text("#result-count").strip()
    ids = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("검색 '신천지' → 결과에 신천지 포함", "scj" in ids and int(n) >= 1, f"{n} {ids}")
    check("검색 결과 카드 수 = 결과 건수", len(ids) == int(n), str(len(ids)))

    page.fill("#q", "ㅅㅊㅈ")
    page.wait_for_timeout(300)
    n2 = page.inner_text("#result-count").strip()
    check("초성 검색 'ㅅㅊㅈ'", int(n2) >= 1, n2)

    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)
    check("검색 지우기 → 42건", page.inner_text("#result-count").strip() == "42")

    # 신앙촌 — 천부교의 별칭·초성 검색
    page.fill("#q", "신앙촌")
    page.wait_for_timeout(300)
    sx = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    sx_text = page.inner_text("#org-grid")
    check("검색 '신앙촌' → 천부교", "cheonbu" in sx and "신앙촌" in sx_text, f"{sx}")
    check("검색 '신앙촌' → 천부교가 첫 카드", sx[0] == "cheonbu", str(sx))
    page.fill("#q", "ㅅㅇㅊ")
    page.wait_for_timeout(300)
    sx2 = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("초성 검색 'ㅅㅇㅊ' → 천부교", "cheonbu" in sx2, str(sx2))

    # 지리산 영체마을 — 신규 비기독교 카드
    page.fill("#q", "영체")
    page.wait_for_timeout(300)
    yc = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("검색 '영체' → 영체마을이 첫 카드", yc[:1] == ["yeongche"], str(yc))
    yc_badges = page.eval_on_selector('#org-grid .card[data-org="yeongche"] .badge-set', "e => e.textContent")
    check("영체마을 배지: 이단 없음 · 사회적 논란", "이단" not in yc_badges and "사회적 논란" in yc_badges, yc_badges)
    page.fill("#q", "ㅇㅊㅁㅇ")
    page.wait_for_timeout(300)
    yc2 = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("초성 검색 'ㅇㅊㅁㅇ' → 영체마을", "yeongche" in yc2, str(yc2))
    page.fill("#q", "영체마을")
    page.wait_for_timeout(300)
    page.eval_on_selector('#org-grid .card[data-org="yeongche"]', "e => e.click()")
    page.wait_for_timeout(250)
    ybody = page.inner_text("#detail-body")
    check("영체마을 상세: 교리·주장·사건·판결", "교리·주장" in ybody and "사건·판결" in ybody, ybody[:80])
    check("영체마을 상세: 미확정 주의 문구", "미확정" in ybody and "의혹" in ybody)
    check("영체마을 상세: 전신 자운선가·스트레이트 보도", "자운선가" in ybody and "스트레이트" in ybody)
    check("영체마을 상세: 개신교 교단 결의 없음", "기독교 교단 결의 없음" in ybody)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-yeongche-detail.png"))
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)

    # 가톨릭 파생 — 천주교 교령으로 표기
    page.fill("#q", "나주")
    page.wait_for_timeout(300)
    nj = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("검색 '나주' → 마리아의 구원방주", "naju" in nj, str(nj))
    check("검색 '나주' → 마리아의 구원방주가 첫 카드", nj[0] == "naju", str(nj))
    nj_badge = page.eval_on_selector('#org-grid .card[data-org="naju"] .badge', "e => e.textContent.trim()")
    check("천주교 사례 카드에 '천주교 교령' 배지", nj_badge == "천주교 교령", str(nj_badge))
    page.eval_on_selector('#org-grid .card[data-org="naju"]', "e => e.click()")
    page.wait_for_timeout(250)
    nbody = page.inner_text("#detail-body")
    check("나주 상세: 천주교 교령·공문 절", "천주교 교령" in nbody and "주교회의" in nbody, nbody[:80])
    check("나주 상세: 개신교 '교단 결의' 판단 절 없음", "신학적 판단" not in nbody)
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.fill("#q", "미카엘회")
    page.wait_for_timeout(300)
    bs = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("검색 '미카엘회' → 베이사이드", "bayside" in bs, str(bs))
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)

    page.select_option("#f-stream", "guwonpa")
    page.wait_for_timeout(200)
    check("흐름 필터 구원파 → 3건", page.inner_text("#result-count").strip() == "3", page.inner_text("#result-count"))
    check("아카이브 흐름 필터가 지도 select에 반영", page.eval_on_selector("#map-stream", "e => e.value") == "guwonpa",
          page.eval_on_selector("#map-stream", "e => e.value"))
    page.select_option("#f-stream", "foreign")
    page.wait_for_timeout(200)
    fg = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("흐름 필터 외국계 → 7건", sorted(fg) == sorted(["jeonneung", "jw", "localchurch", "mormon", "sda", "sgi", "tenrikyo"]), str(fg))
    page.select_option("#f-stream", "all")
    page.select_option("#f-tradition", "비기독교")
    page.wait_for_timeout(200)
    nc = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("계통 필터 비기독교 → 8건", sorted(nc) == sorted(["daesoon", "danworld", "haneulgung", "jeungsando", "maum", "sgi", "tenrikyo", "yeongche"]), str(nc))
    badges = page.eval_on_selector_all("#org-grid .badge", "els => els.map(e => e.textContent.trim())")
    check("비기독교 카드에 이단 배지 없음", "이단" not in badges, str(badges))
    check("비기독교 카드에 신흥종교 배지", "신흥종교" in badges, str(badges))
    page.eval_on_selector('#org-grid .card[data-org="sgi"]', "e => e.click()")
    page.wait_for_timeout(250)
    sbody = page.inner_text("#detail-body")
    check("비기독교 상세: 교리·주장 제목", "교리·주장" in sbody, sbody[:80])
    check("비기독교 상세: 교단 규정 없음 표기", "기독교 교단 결의 없음" in sbody)
    check("비기독교 상세: '교단 결의' 판단 절 없음", "신학적 판단" not in sbody)
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.select_option("#f-tradition", "all")
    page.wait_for_timeout(150)
    page.select_option("#f-tradition", "비기독교")
    page.wait_for_timeout(200)
    page.eval_on_selector('#org-grid .card[data-org="danworld"]', "e => e.click()")
    page.wait_for_timeout(250)
    dbody2 = page.inner_text("#detail-body")
    check("교계 규정 있는 단체: 교계 규정 절", "교계 규정" in dbody2 and "사이비종교" in dbody2, dbody2[:80])
    check("교계 규정 있는 단체도 이단 배지 없음", page.eval_on_selector_all("#org-grid .badge", "els => els.map(e => e.textContent.trim())").count("이단") == 0)
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.select_option("#f-tradition", "all")
    page.wait_for_timeout(150)
    page.select_option("#f-level", "이단")
    page.wait_for_timeout(200)
    n3 = int(page.inner_text("#result-count").strip())
    check("교단 규정 '이단' 필터", n3 >= 8, str(n3))
    page.select_option("#f-level", "all")
    page.select_option("#f-court", "pending")
    page.wait_for_timeout(200)
    pend_ids = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("법원 기록 '재판 중' 필터", all(x in pend_ids for x in ["scj", "intercop"]), str(pend_ids))
    check("법원 기록 '재판 중' — 2000년 1심·1990년 수사 제외", "daesoon" not in pend_ids and "cheonbu" not in pend_ids, str(pend_ids))
    print("    재판 중 목록:", ", ".join(pend_ids))
    scroll_to(page, "#org-grid", 120)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-issue23-court-pending.png"))
    page.select_option("#f-court", "first")
    page.wait_for_timeout(200)
    first_ids = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("법원 기록 '1심 선고' 필터", all(x in first_ids for x in ["agadongsan", "yeongsaeng"]), str(first_ids))
    check("법원 기록 '1심 선고' — 2000년 대순진리회 포함", "daesoon" in first_ids, str(first_ids))
    print("    1심 선고 목록:", ", ".join(first_ids))
    page.screenshot(path=str(SHOTS / "desktop-1280x800-issue23-court-first.png"))
    page.select_option("#f-court", "all")
    page.wait_for_timeout(150)
    page.fill("#q", "대순진리회")
    page.wait_for_timeout(300)
    page.eval_on_selector('#org-grid .card[data-org="daesoon"]', "e => e.click()")
    page.wait_for_timeout(250)
    ds_body = page.inner_text("#detail-body")
    check("대순진리회 상세: 법원 기록 = 1심 선고", "1심 선고" in ds_body, ds_body[:120])
    check("대순진리회 상세: 항소·확정 여부 미확인 표기", "항소·확정 여부 미확인" in ds_body, "")
    page.evaluate("""() => {
      const b = document.querySelector('#detail-body');
      const h = [...b.querySelectorAll('h3')].find((x) => x.textContent.includes('사건·판결'));
      if (h) b.scrollTop = h.offsetTop - b.offsetTop - 8;
    }""")
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-issue23-daesoon-detail.png"))
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.fill("#q", "")
    page.wait_for_timeout(200)
    page.eval_on_selector("#reset-filters", "e => e.click()")
    page.wait_for_timeout(200)

    page.eval_on_selector('#org-grid .card[data-org="jms"]', "e => e.click()")
    page.wait_for_timeout(250)
    dbody = page.inner_text("#detail-body")
    check("카드 클릭 → 상세(교리·판결·출처)", "교리 문제" in dbody and "사건·판결" in dbody and "출처" in dbody)
    check("상세에 경고(주의) 표시", "주의" in dbody)
    page.click("#detail-close")
    page.wait_for_timeout(150)

    page.eval_on_selector('#org-grid .card[data-org="scj"]', "e => e.click()")
    page.wait_for_timeout(250)
    scj_body = page.inner_text("#detail-body")
    check("신천지 상세: 합수본 수사 단계 표시", "수사 중" in scj_body and "압수수색" in scj_body, scj_body[:80])
    check("신천지 상세: 2026 보석 허가(불구속) 반영", "보석" in scj_body and "불구속" in scj_body, "")
    check("신천지 상세: 미확정 주의 문구", "1심 재판이 진행 중인 미확정" in scj_body, "")
    page.click("#detail-close")
    page.wait_for_timeout(150)

    # 이슈 #13 신규 단체 — 돌나라 상세
    page.fill("#q", "돌나라")
    page.wait_for_timeout(300)
    dn = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("검색 '돌나라' → 돌나라가 첫 카드", dn[:1] == ["dolnara"], str(dn))
    page.eval_on_selector('#org-grid .card[data-org="dolnara"]', "e => e.click()")
    page.wait_for_timeout(250)
    dnbody = page.inner_text("#detail-body")
    check("돌나라 상세: 교리·교단 결의·주의", "교리 문제" in dnbody and "교단 결의" in dnbody and "주의" in dnbody, dnbody[:80])
    page.screenshot(path=str(SHOTS / "desktop-1280x800-issue13-dolnara.png"))
    check("스크린샷 desktop-issue13-dolnara", (SHOTS / "desktop-1280x800-issue13-dolnara.png").exists())
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)

    scroll_to(page, "#view-archive .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-archive.png"))


    # ---- 위장·유관 도감 ----
    open_view(page, "fronts")
    check_overflow(page, "fronts")
    check("도감 기관 44", page.inner_text("#front-count").strip() == "44", page.inner_text("#front-count"))
    check("도감 카드 44", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 44)
    check("도감 안내문", "관계 유형" in page.inner_text("#front-notice") and "근거" in page.inner_text("#front-notice"))
    check("도감 아류 설명", "아류" in page.eval_on_selector("#front-notice", "e => e.textContent") and "추정" in page.eval_on_selector("#front-notice", "e => e.textContent"))
    check("도감 아류 설명 출처 링크 4", page.eval_on_selector_all("#front-notice-body .front-offshoot-src a", "els => els.length") == 4)
    check("도감 범례 5종", page.eval_on_selector_all("#front-legend .front-lg", "els => els.length") == 5)
    check("도감 읽는 법", "이 도감을 읽는 법" in page.inner_text("#front-notes"))
    page.fill("#fq", "신천지")
    page.wait_for_timeout(320)
    fids = page.eval_on_selector_all("#front-grid .front-card", "els => els.map(e => e.dataset.front)")
    check("도감 검색 '신천지' → 12곳", len(fids) == 12 and "hwpl" in fids, str(fids))
    page.fill("#fq", "ㅅㅊㅈ")
    page.wait_for_timeout(320)
    fids2 = page.eval_on_selector_all("#front-grid .front-card", "els => els.map(e => e.dataset.front)")
    check("도감 초성 검색 'ㅅㅊㅈ'", len(fids2) == 12, str(fids2))
    check("도감 결과 건수 = 카드 수", page.inner_text("#front-count").strip() == str(len(fids2)))
    page.eval_on_selector("#fq-clear", "e => e.click()")
    page.wait_for_timeout(250)

    page.select_option("#ff-org", "scj")
    page.wait_for_timeout(200)
    org_ids = page.eval_on_selector_all("#front-grid .front-card .front-org", "els => els.map(e => e.dataset.org)")
    check("도감 모체 필터 신천지 → 12곳", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 12 and set(org_ids) == {"scj"}, str(org_ids))
    page.select_option("#ff-org", "all")
    page.wait_for_timeout(200)
    page.eval_on_selector('#ff-field [data-ff-field="education"]', "e => e.click()")
    page.wait_for_timeout(200)
    check("도감 분야 필터 교육·연구 → 13곳", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 13,
          page.inner_text("#front-count"))
    page.eval_on_selector('#ff-field [data-ff-field="all"]', "e => e.click()")
    page.eval_on_selector('#ff-link [data-ff-link="alleged"]', "e => e.click()")
    page.wait_for_timeout(200)
    check("도감 관계 필터 위장·전위 지적 → 7곳", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 7,
          page.inner_text("#front-count"))
    page.eval_on_selector('#ff-link [data-ff-link="all"]', "e => e.click()")
    page.wait_for_timeout(200)
    page.eval_on_selector('#ff-link [data-ff-link="offshoot"]', "e => e.click()")
    page.wait_for_timeout(250)
    off_ids = page.eval_on_selector_all("#front-grid .front-card", "els => els.map(e => e.dataset.front)")
    off_cls = page.eval_on_selector_all("#front-grid .front-card", "els => els.every(e => e.classList.contains('lt-offshoot'))")
    check("도감 관계 필터 아류·분파 → 7곳", len(off_ids) == 7 and off_cls, str(off_ids))
    chip_rows = page.eval_on_selector_all("#ff-link button", "els => new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size")
    check("도감 관계 칩 5종 + 전체", page.eval_on_selector_all("#ff-link button", "els => els.length") == 6)
    check("도감 관계 칩 줄바꿈 정상", chip_rows >= 1, str(chip_rows))
    page.eval_on_selector('#ff-link [data-ff-link="all"]', "e => e.click()")
    page.wait_for_timeout(200)
    chan_opts = page.eval_on_selector_all("#ff-channel option", "els => els.map(e => e.value)")
    check("접근 창구 필터 8종 + 전체", len(chan_opts) == 9 and chan_opts[0] == "all", str(chan_opts))
    page.select_option("#ff-channel", "campus")
    page.wait_for_timeout(260)
    n_campus = page.eval_on_selector_all("#front-grid .front-card", "els => els.length")
    c_chips = page.eval_on_selector_all("#front-grid .front-card .chip-chan", "els => els.length")
    check("접근 창구 필터 캠퍼스 → 13곳", n_campus == 13, page.inner_text("#front-count"))
    check("도감 카드에 접근 창구 칩", c_chips == 13, str(c_chips))
    page.select_option("#ff-channel", "all")
    page.wait_for_timeout(200)
    check("접근 창구 필터 초기화 → 44곳", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 44)
    page.eval_on_selector("#front-notice", "e => { e.open = true; }")
    page.wait_for_timeout(200)
    scroll_to(page, "#ff-field", 96)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-fronts-offshoot.png"))
    check("스크린샷 desktop-fronts-offshoot", (SHOTS / "desktop-1280x800-fronts-offshoot.png").exists())
    page.eval_on_selector("#front-notice", "e => { e.open = false; }")
    page.eval_on_selector('#ff-link [data-ff-link="all"]', "e => e.click()")
    page.wait_for_timeout(200)
    page.eval_on_selector('#front-grid .front-card[data-front="hwpl"]', "e => e.click()")
    page.wait_for_timeout(280)
    fbody = page.inner_text("#detail-body")
    check("도감 카드 클릭 → 상세", page.eval_on_selector("#detail", "e => e.open") and "하늘문화세계평화광복" in page.inner_text("#detail-title"))
    check("도감 상세: 실제 연관성·식별 신호", "실제 연관성" in fbody and "식별 신호" in fbody and "주의" in fbody, fbody[:80])
    check("도감 상세: 출처 링크", "출처" in fbody and "연합뉴스" in fbody)
    check("도감 상세: 포교·접근 수법 절", "포교·접근 수법" in fbody and "창구" in fbody and "근거 A" in fbody, fbody[:120])
    check("도감 상세: 수법 본문과 근거 등급", "평화 걷기" in fbody and "근거 A" in fbody, fbody[:160])
    check("도감 상세: 모체 수법으로 가는 링크", page.eval_on_selector_all('#detail-body [data-goto-view="tactics"]', "els => els.length") == 1)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-front-tactics.png"))
    check("스크린샷 desktop-front-tactics", (SHOTS / "desktop-1280x800-front-tactics.png").exists())
    page.eval_on_selector('#detail-body [data-org="scj"]', "e => e.click()")
    page.wait_for_timeout(280)
    check("도감 → 모체 단체 상세", "신천지" in page.inner_text("#detail-title"))
    sbody = page.inner_text("#detail-body")
    check("단체 상세에 위장·유관·아류 기관 절", "위장·유관·아류 기관" in sbody and "HWPL" in sbody, sbody[:100])
    page.eval_on_selector('#detail-body [data-front="iwpg"]', "e => e.click()")
    page.wait_for_timeout(280)
    check("단체 상세 → 유관 기관 도감", "세계여성평화그룹" in page.inner_text("#detail-title"))
    page.click("#detail-close")
    page.wait_for_timeout(150)
    scroll_to(page, "#view-fronts .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-fronts.png"))
    check("스크린샷 desktop-fronts", (SHOTS / "desktop-1280x800-fronts.png").exists())

    page.eval_on_selector('#front-grid .front-card[data-front="asez"]', "e => e.click()")
    page.wait_for_timeout(260)
    page.eval_on_selector('#detail-body [data-goto-view="tactics"]', "e => e.click()")
    page.wait_for_timeout(280)
    check("도감 상세 수법 링크 → 수법 탭 + 다이얼로그 닫힘",
          page.eval_on_selector("#detail", "e => e.open") is False
          and page.eval_on_selector('#tab-tactics', "e => e.getAttribute('aria-selected')") == "true")

    open_view(page, "archive")
    page.eval_on_selector(".front-callout", "e => e.click()")
    page.wait_for_timeout(250)
    check("아카이브 진입 버튼 → 도감", page.eval_on_selector("#view-fronts", "e => !e.hidden"))

    # ---- 거점 지도 ----
    open_view(page, "map")
    check_overflow(page, "map")
    pins0 = page.eval_on_selector_all("#kmap .kpin", "els => els.length")
    clust0 = page.eval_on_selector_all("#kmap .kcluster", "els => els.length")
    check("지도 핀 렌더", pins0 + clust0 > 0, f"pins {pins0} clusters {clust0}")
    check("지도 목록 44행", page.eval_on_selector_all("#kmap-list .kloc", "els => els.length") == 44,
          str(page.eval_on_selector_all("#kmap-list .kloc", "els => els.length")))
    check("지도 요약 '공식 거점 44곳'", "공식 거점 44곳" in page.inner_text("#kmap-info"), page.inner_text("#kmap-info")[:60])
    check("지도 목록에 영체마을", "영체마을" in page.inner_text("#kmap-list"))

    page.eval_on_selector("#kmap-seoul", "e => e.click()")
    page.wait_for_timeout(350)
    pins1 = page.eval_on_selector_all("#kmap .kpin", "els => els.length")
    check("수도권 확대 → 묶음 풀림(핀 34)", pins1 == 34, str(pins1))
    check("지도에 넣지 않은 단체 안내", "안산 Y교회" in page.inner_text("#kmap-info"))
    check("확대 후 viewBox 축소", page.eval_on_selector("#kmap", "e => parseFloat(e.getAttribute('viewBox').split(' ')[2])") < 620)

    page.eval_on_selector('#kmap [data-loc="scj-hq"]', "e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    page.wait_for_timeout(250)
    info = page.inner_text("#kmap-info")
    check("핀 클릭 → 거점 요약", "신천지예수교 증거장막성전 총회" in info and "과천" in info, info[:60])
    check("거점 요약에 좌표 정밀도", "건물" in info, info[:80])
    hrefs = page.eval_on_selector_all("#kmap-info .kacts a", "els => els.map(e => e.href)")
    check("외부 지도 링크 3종", any("map.naver.com" in h for h in hrefs) and any("map.kakao.com" in h for h in hrefs)
          and any("google.com/maps" in h for h in hrefs), " | ".join(hrefs)[:120])
    check("핀 선택 시 목록 하이라이트", page.eval_on_selector('#kmap-list .kloc[data-loc="scj-hq"]', "e => e.getAttribute('aria-current')") == "true")
    page.screenshot(path=str(SHOTS / "desktop-1280x800-map-selected.png"))

    page.eval_on_selector('#kmap-info [data-org="scj"]', "e => e.click()")
    page.wait_for_timeout(300)
    check("거점 → 단체 상세 열기", page.eval_on_selector("#detail", "e => e.open") and "신천지" in page.inner_text("#detail-title"))
    dbody = page.inner_text("#detail-body")
    check("단체 상세에 표식 도식 절", "표식 · 식별 도식" in dbody and "구조 도식" in dbody, dbody[:80])
    check("단체 상세에 상표 고지", "특허청" in dbody and "등록 표장" in dbody, dbody[:120])
    page.click("#detail-close")
    page.wait_for_timeout(150)

    page.eval_on_selector('#map-kind [data-kind="역사적 거점"]', "e => e.click()")
    page.wait_for_timeout(250)
    hist = page.eval_on_selector_all("#kmap-list .kloc", "els => els.map(e => e.dataset.loc).sort()")
    check("종류 필터 '역사적 거점' → 6곳", hist == ["agadongsan", "choetaemin-daesa", "choetaemin-seonhwa", "damission-hq", "odaeyang-namsa", "scj-jangmak"], str(hist))
    check("종류 필터 핀 4개", page.eval_on_selector_all("#kmap .kpin", "els => els.length") == 4,
          str(page.eval_on_selector_all("#kmap .kpin", "els => els.length")))
    page.eval_on_selector('#map-kind [data-kind="all"]', "e => e.click()")
    page.wait_for_timeout(200)

    page.select_option("#map-stream", "guwonpa")
    page.wait_for_timeout(250)
    check("지도 흐름 필터 구원파 → 3곳", page.eval_on_selector_all("#kmap-list .kloc", "els => els.length") == 3,
          str(page.eval_on_selector_all("#kmap-list .kloc", "els => els.length")))
    check("흐름 필터가 아카이브와 연동", page.inner_text("#result-count").strip() == "3", page.inner_text("#result-count"))
    page.select_option("#map-stream", "all")
    page.wait_for_timeout(200)
    page.select_option("#map-tradition", "비기독교")
    page.wait_for_timeout(250)
    nc = page.eval_on_selector_all("#kmap-list .kloc", "els => els.length")
    check("계통 필터(지도) 비기독교 8곳", nc == 8, str(nc))
    check("지도 계통 필터가 아카이브와 연동", page.inner_text("#result-count").strip() == "8", page.inner_text("#result-count"))
    page.select_option("#map-tradition", "all")
    page.wait_for_timeout(200)

    exports = page.eval_on_selector_all(".export-card", "els => els.map(e => e.getAttribute('href'))")
    check("내보내기 카드 4종", all(x in exports for x in ["data/locations.geojson", "data/locations.csv", "data/orgs.json", "data/symbols.json"]), str(exports))
    r = page.request.get(BASE + "data/locations.geojson")
    check("locations.geojson HTTP 200", r.status == 200, str(r.status))
    geo = r.json()
    check("GeoJSON features 44", len(geo.get("features", [])) == 44, str(len(geo.get("features", []))))
    r2 = page.request.get(BASE + "data/locations.csv")
    check("locations.csv HTTP 200", r2.status == 200, str(r2.status))
    check("라이브 URL 표시", "locations.geojson" in page.inner_text("#live-url"), page.inner_text("#live-url"))

    page.eval_on_selector("#kmap-reset", "e => e.click()")
    page.wait_for_timeout(300)
    scroll_to(page, "#view-map .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-map.png"))
    check("스크린샷 desktop-map", (SHOTS / "desktop-1280x800-map.png").exists())

    # ---- 표식 도식 ----
    open_view(page, "archive")
    check("표식 도식 기본 접힘(details)", page.eval_on_selector("#symbol-section", "e => e.tagName === 'DETAILS' && !e.open"))
    check("표식 도식 제목·설명은 접힘 상태에서도 보임", page.is_visible("#symbol-section summary h2") and "구조 도식" in page.inner_text("#symbol-section summary"))
    page.eval_on_selector("#symbol-section", "e => { if (e.tagName === 'DETAILS') e.open = true; e.scrollIntoView({block: 'start'}); }")
    page.wait_for_timeout(250)
    syms = page.eval_on_selector_all(".sym-card", "els => els.length")
    check("표식 카드 42개", syms == 42, str(syms))
    arts = page.eval_on_selector_all(".sym-card svg.sym-art", "els => els.length")
    check("표식 도식 SVG 렌더", arts >= 20, str(arts))
    check("표식 도식 viewBox", page.eval_on_selector(".sym-card svg.sym-art", "e => e.getAttribute('viewBox')") == "0 0 100 100")
    check("도식 alt(aria-label)", page.eval_on_selector(".sym-card svg.sym-art", "e => (e.getAttribute('aria-label') || '').length") > 10)
    check("표식 상표 고지", "상표권" in page.inner_text("#sym-notice") and "복제" in page.inner_text("#sym-notice"))
    offs = page.eval_on_selector_all(".sym-card .sym-foot a", "els => els.map(e => e.getAttribute('href'))")
    check("공식 링크 42개", len(offs) == 42, str(len(offs))[:40])
    page.eval_on_selector('.sym-card [data-org="naju"]', "e => e.click()")
    page.wait_for_timeout(300)
    body = page.inner_text("#detail-body")
    check("표식 카드 → 단체 상세(나주)", "표식 · 식별 도식" in body and "마리아의 구원방주 로고" in body, body[:80])
    check("표식 상세에 공식 색상", "PANTONE 297C" in body, body[:120])
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-symbols.png"))
    check("스크린샷 desktop-symbols", (SHOTS / "desktop-1280x800-symbols.png").exists())

    # ---- 교단 규정·판결 ----

    open_view(page, "rulings")
    rows = page.eval_on_selector_all("#matrix tbody tr", "els => els.length")
    check("매트릭스 행 렌더", rows >= 20, str(rows))
    cells = page.eval_on_selector_all("#matrix td.cell", "els => els.length")
    check("매트릭스 셀 렌더", cells >= 100, str(cells))
    note = page.inner_text("#matrix-note")
    check("매트릭스 제외 안내", "비기독교 신흥종교" in note and "한국SGI" in note, note[:80])
    check("매트릭스 천주교 교령 제외 안내", "천주교" in note, note[:120])
    groups = page.eval_on_selector_all(".ruling-group", "els => els.length")
    check("판결 그룹 3", groups == 3, str(groups))
    page.eval_on_selector('[data-court="pending"]', "e => e.click()")
    page.wait_for_timeout(200)
    groups2 = page.eval_on_selector_all(".ruling-group", "els => els.map(e => e.dataset.group)")
    check("판결 필터 '재판 중'", groups2 == ["pending"], str(groups2))

    # 최근 동향 타임라인
    tl = page.eval_on_selector_all("#timeline .tl-item", "els => els.length")
    check("최근 동향 타임라인 35건", tl == 35, str(tl))
    tchips = page.eval_on_selector_all("#timeline-chips button", "els => els.length")
    check("타임라인 구분 칩 5개", tchips == 5, str(tchips))
    tdates = page.eval_on_selector_all("#timeline .tl-date", "els => els.map(e => e.getAttribute('datetime'))")
    check("타임라인 날짜 내림차순", tdates == sorted(tdates, reverse=True), str(tdates[:3]))
    check("타임라인 첫 항목 = 최신", tdates[0] == "2026-12-10", str(tdates[0]))
    tlinks = page.eval_on_selector_all("#timeline .tl-org a[href^='/org/']", "els => els.length")
    check("타임라인 단체 링크 20개 이상", tlinks >= 20, str(tlinks))
    tsrc = page.eval_on_selector_all("#timeline .tl-src a[target='_blank']", "els => els.length")
    check("타임라인 항목마다 출처 링크", tsrc >= 30, str(tsrc))
    tpending = page.eval_on_selector_all("#timeline .state.pending", "els => els.length")
    check("타임라인 미확정 표기 10건 이상", tpending >= 10, str(tpending))
    scroll_to(page, "#timeline", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-rulings-recent.png"))
    check("스크린샷 desktop-rulings-recent", (SHOTS / "desktop-1280x800-rulings-recent.png").exists())
    page.eval_on_selector('#timeline-chips [data-tl-kind="denom"]', "e => e.click()")
    page.wait_for_timeout(160)
    dk = page.eval_on_selector_all("#timeline .tl-item", "els => els.map(e => e.dataset.kind)")
    check("타임라인 '교단 결의' 필터", len(dk) == 6 and set(dk) == {"denom"}, str(dk))
    check("타임라인 필터 aria-pressed", page.eval_on_selector('#timeline-chips [data-tl-kind="denom"]', "e => e.getAttribute('aria-pressed')") == "true")
    page.eval_on_selector('#timeline-chips [data-tl-kind="court"]', "e => e.click()")
    page.wait_for_timeout(140)
    ck = page.eval_on_selector_all("#timeline .tl-item", "els => els.length")
    check("타임라인 '판결·수사' 필터", ck == 22, str(ck))
    page.eval_on_selector('#timeline-chips [data-tl-kind="all"]', "e => e.click()")
    page.wait_for_timeout(140)
    check("타임라인 '전체' 복귀", page.eval_on_selector_all("#timeline .tl-item", "els => els.length") == 35)
    page.eval_on_selector("#timeline .tl-org a", "e => e.click()")
    page.wait_for_timeout(260)
    check("타임라인 단체 링크 → 상세 열림", page.eval_on_selector("#detail", "e => e.open === true"))
    page.eval_on_selector("#detail-close", "e => e.click()")
    page.wait_for_timeout(140)

    check_overflow(page, "rulings")
    scroll_to(page, "#view-rulings .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-rulings.png"))
    page.eval_on_selector('[data-court="all"]', "e => e.click()")
    scroll_to(page, ".ruling-lists", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-rulings-timeline.png"))
    check("스크린샷 desktop-rulings-timeline", (SHOTS / "desktop-1280x800-rulings-timeline.png").exists())

    # ---- 포교 수법 ----
    open_view(page, "tactics")
    routes = page.eval_on_selector_all("#route-grid .route", "els => els.length")
    check("포교 경로 카드 11종", routes == 11, str(routes))
    check("포교 경로에 힐링·명상 추가", "힐링·명상" in page.inner_text("#route-grid"))
    page.eval_on_selector("#route-grid .route summary", "e => e.click()")
    page.wait_for_timeout(200)
    check("경로 카드 펼침", page.eval_on_selector_all("#route-grid .route[open]", "els => els.length") >= 1)
    fch = page.eval_on_selector_all("#front-channels .fchan", "els => els.length")
    check("포교 수법: 부록 기관 접근 창구 8종", fch == 8, str(fch))
    fch_sum = page.eval_on_selector_all("#front-channels .fchan .n", "els => els.reduce((n, e) => n + parseInt(e.textContent, 10), 0)")
    check("포교 수법: 창구별 기관 수 합 64", fch_sum == 64, str(fch_sum))
    check("포교 수법: 창구 예시 기관명 노출", "시온기독교선교센터" in page.inner_text("#front-channels"))
    scroll_to(page, "#front-channels", 74)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-tactics-front-channels.png"))
    check("스크린샷 desktop-tactics-front-channels", (SHOTS / "desktop-1280x800-tactics-front-channels.png").exists())
    page.eval_on_selector('#front-channels [data-front-channel="doctrine"]', "e => e.click()")
    page.wait_for_timeout(300)
    check("창구 클릭 → 도감 탭 + 창구 필터",
          page.eval_on_selector('#tab-fronts', "e => e.getAttribute('aria-selected')") == "true"
          and page.eval_on_selector("#ff-channel", "e => e.value") == "doctrine")
    check("창구 필터 결과 7곳", page.inner_text("#front-count").strip() == "7", page.inner_text("#front-count"))
    page.eval_on_selector("#ff-channel", "e => { e.value = 'all'; e.dispatchEvent(new Event('change', {bubbles: true})); }")
    page.wait_for_timeout(200)
    open_view(page, "tactics")
    page.wait_for_timeout(150)
    page.eval_on_selector('[data-check="0"]', "e => e.click()")
    page.wait_for_timeout(150)
    check("체크리스트 진행 카운트", page.inner_text("#check-count").strip() == "1", page.inner_text("#check-count"))
    scroll_to(page, "#view-tactics .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-tactics.png"))
    scroll_to(page, ".checklist-wrap", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-tactics-checklist.png"))
    check("스크린샷 desktop-tactics-checklist", (SHOTS / "desktop-1280x800-tactics-checklist.png").exists())


    # ---- 감별 퀴즈 ----
    open_view(page, "quiz")
    qcards = page.eval_on_selector_all("#quiz-body .quiz-card", "els => els.length")
    opts = page.eval_on_selector_all("#quiz-body .quiz-opt", "els => els.length")
    check("퀴즈 문제 카드 1장", qcards == 1, str(qcards))
    check("퀴즈 보기 4개", opts == 4, str(opts))
    check("퀴즈 진행 1/10", page.inner_text("#quiz-n").strip() == "1" and page.inner_text("#quiz-total").strip() == "10",
          page.inner_text("#quiz-n") + "/" + page.inner_text("#quiz-total"))
    qtext = page.inner_text("#quiz-body .quiz-q")
    check("퀴즈 상황 문장", len(qtext) >= 20, qtext[:40])
    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(120)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-quiz-nav.png"))
    scroll_to(page, ".quiz-shell", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-quiz-question.png"))
    check("스크린샷 desktop-quiz-question", (SHOTS / "desktop-1280x800-quiz-question.png").exists())

    page.eval_on_selector("#quiz-body .quiz-opt", "e => e.click()")
    page.wait_for_timeout(200)
    check("퀴즈 정답 공개 패널", page.eval_on_selector_all("#quiz-body .quiz-result", "els => els.length") == 1)
    check("퀴즈 정답 표시", page.eval_on_selector_all("#quiz-body .quiz-opt.right", "els => els.length") == 1)
    check("퀴즈 신호 원문", len(page.inner_text("#quiz-body .qr-text").strip()) >= 30, page.inner_text("#quiz-body .qr-text")[:40])
    check("퀴즈 출처 링크", page.eval_on_selector_all("#quiz-body .qr-src a", "els => els.length") >= 1)
    check("퀴즈 다음 버튼", page.eval_on_selector_all('#quiz-actions [data-act="next"], #quiz-actions [data-act="finish"]', "els => els.length") == 1)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-quiz-answer.png"))
    check("스크린샷 desktop-quiz-answer", (SHOTS / "desktop-1280x800-quiz-answer.png").exists())

    # 남은 9문제를 풀고 결과 화면까지
    for i in range(9):
        page.eval_on_selector("#quiz-actions [data-act='next'], #quiz-actions [data-act='finish']", "e => e.click()")
        page.wait_for_timeout(120)
        page.eval_on_selector("#quiz-body .quiz-opt", "e => e.click()")
        page.wait_for_timeout(120)
    page.eval_on_selector("#quiz-actions [data-act='finish']", "e => e.click()")
    page.wait_for_timeout(220)
    check("퀴즈 결과 화면", page.eval_on_selector_all("#quiz-body .quiz-score-card", "els => els.length") == 1)
    result_txt = page.inner_text("#quiz-body")
    check("퀴즈 점수 표기", "/ 10" in result_txt, result_txt[:40])
    check("퀴즈 결과 버튼 4개", page.eval_on_selector_all("#quiz-actions [data-act]", "els => els.length") == 4)
    check_overflow(page, "quiz")
    scroll_to(page, ".quiz-shell", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-quiz-score.png"))
    check("스크린샷 desktop-quiz-score", (SHOTS / "desktop-1280x800-quiz-score.png").exists())

    # 다시 하기
    page.eval_on_selector('#quiz-actions [data-act="restart"]', "e => e.click()")
    page.wait_for_timeout(200)
    check("퀴즈 다시 하기 → 1번 문제", page.inner_text("#quiz-n").strip() == "1" and page.eval_on_selector_all("#quiz-body .quiz-card", "els => els.length") == 1)
    check("퀴즈 점수 초기화", page.inner_text("#quiz-score").strip() == "정답 0", page.inner_text("#quiz-score"))
    # 키보드 1~4
    page.eval_on_selector("#quiz-body .quiz-opt", "e => e.focus()")
    page.keyboard.press("2")
    page.wait_for_timeout(180)
    check("키보드 2번으로 응답", page.eval_on_selector_all("#quiz-body .quiz-result", "els => els.length") == 1)

    # ---- 포교 시나리오 체험 ----
    page.eval_on_selector("#mode-scenario", "e => e.click()")
    page.wait_for_timeout(220)
    check("시나리오 모드 전환", page.eval_on_selector("#panel-scenario", "e => !e.hidden")
          and page.eval_on_selector("#panel-quiz", "e => e.hidden")
          and page.eval_on_selector("#mode-scenario", "e => e.getAttribute('aria-pressed') === 'true'"))
    check("시나리오 모드 해시 #scenario", page.evaluate("location.hash") == "#scenario", page.evaluate("location.hash"))
    scards = page.eval_on_selector_all("#scenario-grid .sc-card", "els => els.length")
    check("시나리오 카드 7개", scards == 7, str(scards))
    check("탭 role은 7개 그대로", page.eval_on_selector_all('.tabs [role="tab"]', "els => els.length") == 7)
    check("시나리오 카드 단계·단체 표기", "4단계" in page.inner_text("#scenario-grid") and "신천지" in page.inner_text("#scenario-grid"), page.inner_text("#scenario-grid .sc-card")[:80])
    check_overflow(page, "quiz")
    scroll_to(page, ".mode-switch", 62)
    page.wait_for_timeout(140)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-scenario-list.png"))
    check("스크린샷 desktop-scenario-list", (SHOTS / "desktop-1280x800-scenario-list.png").exists())

    page.eval_on_selector('[data-start="campus-club"]', "e => e.click()")
    page.wait_for_timeout(260)
    check("시나리오 시작 → 1단계", page.eval_on_selector_all("#scenario-body .scenario-card", "els => els.length") == 1
          and page.inner_text("#scenario-step").strip() == "1" and page.inner_text("#scenario-total").strip() == "4",
          page.inner_text("#scenario-step") + "/" + page.inner_text("#scenario-total"))
    check("시나리오 목록 숨김", page.eval_on_selector("#scenario-pick", "e => e.hidden"))
    sig_n = page.eval_on_selector_all("#scenario-body .sc-sig-list > .sc-sig", "els => els.length")
    check("1단계 빨간 신호 표시", sig_n >= 1, str(sig_n))
    check("1단계 신호 출처 링크", page.eval_on_selector_all("#scenario-body .sc-sig .qr-src a", "els => els.length") >= 1)
    check("1단계 단체 기록 링크", page.eval_on_selector_all("#scenario-body .sc-sig [data-org-link]", "els => els.length") >= 1)
    choice_labels = page.eval_on_selector_all("#scenario-body .sc-choice", "els => els.map(e => e.getAttribute('data-sc-choice'))")
    check("선택지 2개 — 계속/선 긋기", choice_labels == ["stay", "leave"], str(choice_labels))
    check("1단계 신호 카운터", page.inner_text("#scenario-flags").strip() == f"빨간 신호 {sig_n}", page.inner_text("#scenario-flags"))
    check_overflow(page, "quiz")
    scroll_to(page, ".scenario-shell", 62)
    page.wait_for_timeout(140)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-scenario-step1.png"))
    check("스크린샷 desktop-scenario-step1", (SHOTS / "desktop-1280x800-scenario-step1.png").exists())

    # 키보드 1 = 계속 대화
    page.eval_on_selector("#scenario-body .sc-choice", "e => e.focus()")
    page.keyboard.press("1")
    page.wait_for_timeout(240)
    check("키보드 1 → 2단계", page.inner_text("#scenario-step").strip() == "2", page.inner_text("#scenario-step"))
    n2_flags = int(page.inner_text("#scenario-flags").strip().split(" ")[-1])
    check("2단계에서 신호 누적", n2_flags > sig_n, f"{sig_n} → {n2_flags}")
    check("2단계 상황 문장", len(page.inner_text("#scenario-body .sc-situation")) >= 40)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-scenario-step2.png"))

    # 선을 긋고 자리를 뜨기
    page.eval_on_selector('#scenario-body [data-sc-choice="leave"]', "e => e.click()")
    page.wait_for_timeout(260)
    check("선 긋기 → 종료 화면", page.eval_on_selector_all("#scenario-body .sc-ending", "els => els.length") == 1)
    check("종료 톤 표시", page.inner_text("#scenario-body .se-tone").strip() != "", page.inner_text("#scenario-body .se-tone"))
    check("종료 화면 제목·설명", len(page.inner_text("#scenario-body .se-title")) >= 4 and len(page.inner_text("#scenario-body .se-text")) >= 40)
    flag_rows = page.eval_on_selector_all("#scenario-body .sc-flag-list > .sc-sig", "els => els.length")
    check("쌓인 신호 목록 = 누적 수", flag_rows == n2_flags, f"{flag_rows} vs {n2_flags}")
    check("기억할 것 문장", len(page.inner_text("#scenario-body .se-lesson")) >= 20)
    check("이 경로를 쓰는 단체 링크", page.eval_on_selector_all("#scenario-body .se-groups [data-org]", "els => els.length") >= 1)
    check("종료 화면 버튼 5개", page.eval_on_selector_all("#scenario-body [data-sc-act]", "els => els.length") == 5)
    check("진행 바 100%", page.eval_on_selector("#scenario-bar", "e => e.style.width") == "100%", page.eval_on_selector("#scenario-bar", "e => e.style.width"))
    check_overflow(page, "quiz")
    scroll_to(page, ".scenario-shell", 62)
    page.wait_for_timeout(140)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-scenario-ending.png"))
    check("스크린샷 desktop-scenario-ending", (SHOTS / "desktop-1280x800-scenario-ending.png").exists())

    # 종료 화면 → 단체 기록
    page.eval_on_selector("#scenario-body .se-groups [data-org]", "e => e.click()")
    page.wait_for_timeout(220)
    check("종료 화면 → 단체 상세", page.eval_on_selector("#detail", "e => e.open") and "교단 결의" in page.inner_text("#detail-body"))
    page.click("#detail-close")
    page.wait_for_timeout(140)

    # 다른 시나리오로 돌아가기
    page.eval_on_selector('#scenario-body [data-sc-act="pick"]', "e => e.click()")
    page.wait_for_timeout(220)
    check("다른 시나리오 → 목록 복귀", page.eval_on_selector("#scenario-pick", "e => !e.hidden") and page.eval_on_selector_all("#scenario-grid .sc-card", "els => els.length") == 7)
    check("체험 완료 표시", "체험 완료" in page.inner_text("#scenario-grid"))

    # 예방 체크리스트로 연결
    page.eval_on_selector('[data-start="healing"]', "e => e.click()")
    page.wait_for_timeout(220)
    page.eval_on_selector('#scenario-body [data-sc-choice="leave"]', "e => e.click()")
    page.wait_for_timeout(220)
    page.eval_on_selector('#scenario-body [data-sc-act="checklist"]', "e => e.click()")
    page.wait_for_timeout(320)
    check("시나리오 → 예방 체크리스트", page.eval_on_selector("#view-tactics", "e => !e.hidden")
          and page.eval_on_selector_all("#checklist li", "els => els.length") >= 10)

    # 해시로 바로 열기 (#scenario)
    page.goto(BASE + "#scenario", wait_until="networkidle")
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    check("해시 #scenario 직접 열기", page.eval_on_selector("#panel-scenario", "e => !e.hidden")
          and page.eval_on_selector("#tab-quiz", "e => e.getAttribute('aria-selected') === 'true'"))
    page.eval_on_selector("#mode-quiz", "e => e.click()")
    page.wait_for_timeout(180)
    check("감별 퀴즈 모드로 복귀", page.eval_on_selector("#panel-quiz", "e => !e.hidden") and page.evaluate("location.hash") == "#quiz")

    check("콘솔 오류·경고 0", len(console) == 0, " | ".join(console[:5]))
    check("HTTP 4xx/5xx 0", len(bad_resp) == 0, " | ".join(bad_resp[:5]))
    return ctx


def run_mobile(browser, errors):
    ctx = new_context(
        browser,
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    )
    page = ctx.new_page()
    console = []
    bad_resp = []
    page.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: console.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: _on_request_failed(r, errors))
    page.on("response", lambda r: bad_resp.append(f"{r.status} {r.url}") if r.status >= 400 else None)

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    check("모바일 부팅", True)

    for view in VIEWS:
        open_view(page, view)
        check_overflow(page, view)

    open_view(page, "lineage")
    scroll_to(page, "#view-lineage .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-lineage.png"))

    page.eval_on_selector('[data-node="scj"]', "e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    page.wait_for_timeout(250)
    check("모바일 계보 노드 상세", page.eval_on_selector("#detail", "e => e.open") and "신천지" in page.inner_text("#detail-title"))
    page.click("#detail-close")
    page.wait_for_timeout(150)

    # 탭 가로 스크롤 동작
    sw = page.eval_on_selector(".tabs", "e => ({sw: e.scrollWidth, cw: e.clientWidth})")
    check("모바일 탭 스크롤 가능", sw["sw"] >= sw["cw"], json.dumps(sw))

    open_view(page, "archive")
    mc_default = page.eval_on_selector_all("#org-grid .card", "els => els.length")
    check("모바일 기본 카드 12개", mc_default == 12, str(mc_default))
    check("모바일 더 보기 버튼 = 남은 30곳", page.is_visible("#org-more") and page.inner_text("#org-more").strip() == "남은 30곳 더 보기", page.inner_text("#org-more"))
    check("모바일 전체 목록 기본 접힘", page.eval_on_selector("#org-index details", "e => e.tagName === 'DETAILS' && !e.open"))
    check("모바일 전체 목록 링크는 접혀서 안 보임", not page.is_visible('#org-index a[href="/org/scj/"]'))
    page.fill("#q", "구원파")
    page.wait_for_timeout(320)
    n = page.inner_text("#result-count").strip()
    check("모바일 검색 '구원파'", int(n) >= 3, n)
    check("모바일 검색 중에는 12개 제한 없이 더 보기 숨김", page.eval_on_selector("#org-more-row", "e => e.hidden") and page.eval_on_selector_all("#org-grid .card", "els => els.length") == int(n))
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)
    check("모바일 검색 지우면 다시 12개", page.eval_on_selector_all("#org-grid .card", "els => els.length") == 12)

    page.eval_on_selector('#org-grid .card[data-org="scj"]', "e => e.click()")
    page.wait_for_timeout(250)
    opened = page.eval_on_selector("#detail", "e => e.open")
    dbox = page.eval_on_selector("#detail", "e => { const r = e.getBoundingClientRect(); return {w: r.width, h: r.height, vw: innerWidth, vh: innerHeight}; }")
    check("모바일 상세 다이얼로그", opened and dbox["w"] <= dbox["vw"], json.dumps(dbox))
    page.screenshot(path=str(SHOTS / "mobile-390x844-detail.png"))
    page.click("#detail-close")
    page.wait_for_timeout(150)

    page.eval_on_selector("#org-more", "e => e.click()")
    page.wait_for_timeout(250)
    check("모바일 더 보기 → 42개 전체 표시·버튼 숨김", page.eval_on_selector_all("#org-grid .card", "els => els.length") == 42 and page.eval_on_selector("#org-more-row", "e => e.hidden"))
    check("모바일 더 보기 후 13번째 카드로 포커스", page.evaluate("document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.org : null") == "cheonbu")

    page.fill("#q", "돌나라")
    page.wait_for_timeout(320)
    page.eval_on_selector('#org-grid .card[data-org="dolnara"]', "e => e.click()")
    page.wait_for_timeout(250)
    mdn = page.inner_text("#detail-body")
    check("모바일 돌나라 상세: 교리·교단 결의", "교리 문제" in mdn and "교단 결의" in mdn, mdn[:80])
    page.screenshot(path=str(SHOTS / "mobile-390x844-issue13-dolnara.png"))
    check("스크린샷 mobile-issue13-dolnara", (SHOTS / "mobile-390x844-issue13-dolnara.png").exists())
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)

    scroll_to(page, "#view-archive .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-archive.png"))

    open_view(page, "map")
    mp = page.eval_on_selector_all("#kmap .kpin", "els => els.length")
    mc = page.eval_on_selector_all("#kmap .kcluster", "els => els.length")
    check("모바일 지도 핀", mp + mc > 0, f"{mp}+{mc}")
    check("모바일 지도 목록 44", page.eval_on_selector_all("#kmap-list .kloc", "els => els.length") == 44)
    page.eval_on_selector('#kmap [data-loc="naju-mary"]', "e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    page.wait_for_timeout(300)
    check("모바일 핀 탭 → 요약", "신광로" in page.inner_text("#kmap-info"), page.inner_text("#kmap-info")[:60])
    page.eval_on_selector('#kmap-list [data-loc="scj-hq"]', "e => e.dispatchEvent(new MouseEvent('click', {bubbles: true}))")
    page.wait_for_timeout(250)
    check("모바일 목록 탭 → 요약", "과천" in page.inner_text("#kmap-info"), page.inner_text("#kmap-info")[:60])
    info_box = page.eval_on_selector("#kmap-info", "e => { const r = e.getBoundingClientRect(); return {l: r.left, r: r.right, vw: innerWidth}; }")
    check("모바일 요약 패널 뷰포트 내", info_box["l"] >= -1 and info_box["r"] <= info_box["vw"] + 1, json.dumps(info_box))
    scroll_to(page, "#view-map .kmap-wrap", 58)
    page.screenshot(path=str(SHOTS / "mobile-390x844-map.png"))

    open_view(page, "fronts")
    check("모바일 도감 카드 44", page.eval_on_selector_all("#front-grid .front-card", "els => els.length") == 44)
    page.fill("#fq", "기쁜소식")
    page.wait_for_timeout(320)
    mf = page.eval_on_selector_all("#front-grid .front-card", "els => els.map(e => e.dataset.front)")
    check("모바일 도감 검색 '기쁜소식' → 6곳", len(mf) == 6 and "iyf" in mf, str(mf))
    page.eval_on_selector("#fq-clear", "e => e.click()")
    page.wait_for_timeout(250)
    page.eval_on_selector('#front-grid .front-card[data-front="asez"]', "e => e.click()")
    page.wait_for_timeout(280)
    check("모바일 도감 상세", page.eval_on_selector("#detail", "e => e.open") and "ASEZ" in page.inner_text("#detail-title"))
    mbox2 = page.eval_on_selector("#detail", "e => { const r = e.getBoundingClientRect(); return {w: r.width, vw: innerWidth}; }")
    check("모바일 도감 다이얼로그 폭", mbox2["w"] <= mbox2["vw"], json.dumps(mbox2))
    page.click("#detail-close")
    page.wait_for_timeout(150)
    scroll_to(page, "#view-fronts .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-fronts.png"))
    page.eval_on_selector('#ff-link [data-ff-link="offshoot"]', "e => e.click()")
    page.wait_for_timeout(250)
    moff = page.eval_on_selector_all("#front-grid .front-card", "els => els.map(e => e.dataset.front)")
    check("모바일 도감 아류 필터 → 7곳", len(moff) == 7, str(moff))
    mchip_rows = page.eval_on_selector_all("#ff-link button", "els => new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size")
    check("모바일 관계 칩 줄바꿈", mchip_rows >= 2, str(mchip_rows))
    scroll_to(page, "#ff-field", 58)
    page.screenshot(path=str(SHOTS / "mobile-390x844-fronts-offshoot.png"))
    check("스크린샷 mobile-fronts-offshoot", (SHOTS / "mobile-390x844-fronts-offshoot.png").exists())
    page.eval_on_selector('#ff-link [data-ff-link="all"]', "e => e.click()")
    page.wait_for_timeout(200)
    check("스크린샷 mobile-fronts", (SHOTS / "mobile-390x844-fronts.png").exists())

    mob_chan = page.eval_on_selector_all("#ff-channel option", "els => els.length")
    check("모바일 접근 창구 셀렉트 9개 항목", mob_chan == 9, str(mob_chan))
    page.select_option("#ff-channel", "course")
    page.wait_for_timeout(240)
    check("모바일 창구 필터 → 9곳", page.inner_text("#front-count").strip() == "9", page.inner_text("#front-count"))
    mchips = page.eval_on_selector_all("#front-grid .front-card .chip-chan", "els => els.length")
    check("모바일 카드 접근 창구 칩 9", mchips == 9, str(mchips))
    page.eval_on_selector('#front-grid .front-card[data-front="zion-center"]', "e => e.click()")
    page.wait_for_timeout(300)
    mob_txt = page.inner_text("#detail-body")
    check("모바일 도감 상세 수법 절", "포교·접근 수법" in mob_txt, mob_txt[:100])
    mob_w = page.eval_on_selector_all("#detail-body .ft-chips .chip", "els => els.map(e => e.getBoundingClientRect().right)")
    check("모바일 수법 칩이 화면 안", len(mob_w) >= 1 and all(w <= 392 for w in mob_w), str(mob_w))
    page.screenshot(path=str(SHOTS / "mobile-390x844-front-tactics.png"))
    check("스크린샷 mobile-front-tactics", (SHOTS / "mobile-390x844-front-tactics.png").exists())
    page.click("#detail-close")
    page.wait_for_timeout(150)
    page.select_option("#ff-channel", "all")
    page.wait_for_timeout(180)

    open_view(page, "archive")
    check("모바일 표식 도식 기본 접힘", page.eval_on_selector("#symbol-section", "e => e.tagName === 'DETAILS' && !e.open"))
    page.eval_on_selector("#symbol-section", "e => { if (e.tagName === 'DETAILS') e.open = true; e.scrollIntoView({block: 'start'}); }")
    page.wait_for_timeout(280)
    check("모바일 표식 카드 42", page.eval_on_selector_all(".sym-card", "els => els.length") == 42)
    check_overflow(page, "archive")
    page.screenshot(path=str(SHOTS / "mobile-390x844-symbols.png"))

    open_view(page, "rulings")
    mtl = page.eval_on_selector_all("#timeline .tl-item", "els => els.length")
    check("모바일 타임라인 35건", mtl == 35, str(mtl))
    tw = page.eval_on_selector_all("#timeline .tl-item", "els => els.map(e => Math.round(e.getBoundingClientRect().right))")
    check("모바일 타임라인 카드가 화면 안", all(w <= 390 for w in tw), str(sorted(tw)[-3:]))
    scroll_to(page, "#timeline", 60)
    page.screenshot(path=str(SHOTS / "mobile-390x844-rulings-recent.png"))
    check("스크린샷 mobile-rulings-recent", (SHOTS / "mobile-390x844-rulings-recent.png").exists())
    mbox = page.eval_on_selector(".matrix-scroll", "e => ({sw: e.scrollWidth, cw: e.clientWidth})")
    check("모바일 매트릭스 스크롤", mbox["sw"] > mbox["cw"], json.dumps(mbox))
    scroll_to(page, ".matrix-scroll", 60)
    page.screenshot(path=str(SHOTS / "mobile-390x844-rulings.png"))

    open_view(page, "tactics")
    scroll_to(page, "#view-tactics .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-tactics.png"))


    open_view(page, "quiz")
    check("모바일 퀴즈 카드", page.eval_on_selector_all("#quiz-body .quiz-card", "els => els.length") == 1)
    mq = page.eval_on_selector_all("#quiz-body .quiz-opt", "els => els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.width); })")
    check("모바일 보기 폭이 화면 안", all(w <= 390 for w in mq), str(mq))
    page.evaluate("window.scrollTo(0, 0)")
    page.wait_for_timeout(120)
    page.screenshot(path=str(SHOTS / "mobile-390x844-quiz-nav.png"))
    scroll_to(page, ".quiz-shell", 58)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "mobile-390x844-quiz-question.png"))
    page.eval_on_selector("#quiz-body .quiz-opt", "e => e.click()")
    page.wait_for_timeout(220)
    check("모바일 정답 공개", page.eval_on_selector_all("#quiz-body .quiz-result", "els => els.length") == 1)
    check_overflow(page, "quiz")
    page.screenshot(path=str(SHOTS / "mobile-390x844-quiz-answer.png"))
    check("스크린샷 mobile-quiz-answer", (SHOTS / "mobile-390x844-quiz-answer.png").exists())

    for i in range(9):
        page.eval_on_selector("#quiz-actions [data-act='next'], #quiz-actions [data-act='finish']", "e => e.click()")
        page.wait_for_timeout(110)
        page.eval_on_selector("#quiz-body .quiz-opt", "e => e.click()")
        page.wait_for_timeout(110)
    page.eval_on_selector("#quiz-actions [data-act='finish']", "e => e.click()")
    page.wait_for_timeout(220)
    check("모바일 결과 화면", page.eval_on_selector_all("#quiz-body .quiz-score-card", "els => els.length") == 1)
    check_overflow(page, "quiz")
    scroll_to(page, ".quiz-shell", 58)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "mobile-390x844-quiz-score.png"))
    check("스크린샷 mobile-quiz-score", (SHOTS / "mobile-390x844-quiz-score.png").exists())

    # ---- 모바일 포교 시나리오 체험 ----
    page.eval_on_selector("#mode-scenario", "e => e.click()")
    page.wait_for_timeout(240)
    check("모바일 시나리오 모드", page.eval_on_selector("#panel-scenario", "e => !e.hidden"))
    mcards = page.eval_on_selector_all("#scenario-grid .sc-card", "els => els.length")
    check("모바일 시나리오 카드 7", mcards == 7, str(mcards))
    mw = page.eval_on_selector_all("#scenario-grid .sc-card", "els => els.map(e => Math.round(e.getBoundingClientRect().width))")
    check("모바일 시나리오 카드 폭이 화면 안", all(w <= 390 for w in mw), str(mw))
    check_overflow(page, "quiz")
    scroll_to(page, ".mode-switch", 56)
    page.wait_for_timeout(160)
    page.screenshot(path=str(SHOTS / "mobile-390x844-scenario-list.png"))
    check("스크린샷 mobile-scenario-list", (SHOTS / "mobile-390x844-scenario-list.png").exists())

    page.eval_on_selector('[data-start="game"]', "e => e.click()")
    page.wait_for_timeout(260)
    check("모바일 시나리오 1단계", page.eval_on_selector_all("#scenario-body .scenario-card", "els => els.length") == 1)
    mchoice = page.eval_on_selector_all("#scenario-body .sc-choice", "els => els.map(e => Math.round(e.getBoundingClientRect().width))")
    check("모바일 선택지 폭이 화면 안", len(mchoice) == 2 and all(w <= 390 for w in mchoice), str(mchoice))
    check("모바일 선택지 세로 배치", len(set(page.eval_on_selector_all("#scenario-body .sc-choice", "els => els.map(e => Math.round(e.getBoundingClientRect().top))"))) == 2)
    check_overflow(page, "quiz")
    scroll_to(page, ".scenario-shell", 58)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "mobile-390x844-scenario-step1.png"))
    check("스크린샷 mobile-scenario-step1", (SHOTS / "mobile-390x844-scenario-step1.png").exists())

    # 계속 → 다음 단계 → 선 긋기
    page.eval_on_selector('#scenario-body [data-sc-choice="stay"]', "e => e.click()")
    page.wait_for_timeout(240)
    check("모바일 시나리오 2단계", page.inner_text("#scenario-step").strip() == "2")
    scroll_to(page, ".scenario-shell", 58)
    page.wait_for_timeout(140)
    page.screenshot(path=str(SHOTS / "mobile-390x844-scenario-step2.png"))
    page.eval_on_selector('#scenario-body [data-sc-choice="leave"]', "e => e.click()")
    page.wait_for_timeout(260)
    check("모바일 종료 화면", page.eval_on_selector_all("#scenario-body .sc-ending", "els => els.length") == 1)
    check_overflow(page, "quiz")
    scroll_to(page, ".scenario-shell", 58)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "mobile-390x844-scenario-ending.png"))
    check("스크린샷 mobile-scenario-ending", (SHOTS / "mobile-390x844-scenario-ending.png").exists())

    check("모바일 콘솔 오류 0", len(console) == 0, " | ".join(console[:5]))
    check("모바일 HTTP 오류 0", len(bad_resp) == 0, " | ".join(bad_resp[:5]))
    return ctx


META_JS = """() => {
  const attr = (sel, name = "content") => {
    const el = document.querySelector(sel);
    return el ? el.getAttribute(name) : null;
  };
  return {
    canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((e) => e.href),
    ogUrl: attr('meta[property="og:url"]'),
    ogSiteName: attr('meta[property="og:site_name"]'),
    ogLocale: attr('meta[property="og:locale"]'),
    robots: attr('meta[name="robots"]'),
    twTitle: attr('meta[name="twitter:title"]'),
    twDesc: attr('meta[name="twitter:description"]'),
    desc: attr('meta[name="description"]'),
    manifest: [...document.querySelectorAll('link[rel="manifest"]')].map((e) => e.href),
    title: document.title,
  };
}"""


def run_meta(browser, errors):
    """검색·공유 기본기 — head 메타, manifest, 404 페이지"""
    ctx = new_context(browser, viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page = ctx.new_page()
    console = []
    page.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: console.append("pageerror: " + str(e)))

    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    m = page.evaluate(META_JS)

    check("canonical 1개", len(m["canonical"]) == 1, json.dumps(m["canonical"]))
    check("canonical = 사이트 루트", m["canonical"] and m["canonical"][0] == "https://kult.chukycheese.dev/", str(m["canonical"]))
    check("og:url == canonical", m["ogUrl"] == (m["canonical"][0] if m["canonical"] else None), str(m["ogUrl"]))
    check("og:site_name", m["ogSiteName"] == "kult-archive", str(m["ogSiteName"]))
    check("og:locale", m["ogLocale"] == "ko_KR", str(m["ogLocale"]))
    check("robots max-image-preview:large", bool(m["robots"]) and "max-image-preview:large" in m["robots"], str(m["robots"]))
    check("twitter:title", bool(m["twTitle"]) and len(m["twTitle"]) >= 10, str(m["twTitle"]))
    check("twitter:description", bool(m["twDesc"]) and len(m["twDesc"]) >= 10, str(m["twDesc"]))
    dl = len(m["desc"] or "")
    check("description 60~80자", 60 <= dl <= 80, f"{dl}자")
    check("manifest 링크", len(m["manifest"]) == 1 and m["manifest"][0].endswith("/manifest.webmanifest"), str(m["manifest"]))

    # ---------- 첫 화면 JSON-LD (이슈 #21) ----------
    ld_home = page.evaluate(LD_JS)
    types_home = [n.get("@type", n.get("error")) for n in ld_home]
    check("첫 화면 JSON-LD 4블록 파싱", len(ld_home) == 4 and all("@context" in n and "@type" in n for n in ld_home), str(types_home))
    home_by_type = {n.get("@type"): n for n in ld_home}
    site_ld = home_by_type.get("WebSite", {})
    check("JSON-LD WebSite — name·url·inLanguage·description = meta",
          site_ld.get("name") == "kult-archive" and site_ld.get("url") == "https://kult.chukycheese.dev/"
          and site_ld.get("inLanguage") == "ko" and site_ld.get("description") == m["desc"],
          f"{site_ld.get('name')} · {site_ld.get('inLanguage')}")
    list_ld = home_by_type.get("ItemList", {})
    list_urls = [i.get("url") for i in (list_ld.get("itemListElement") or [])]
    check("JSON-LD ItemList — 단체 42곳 URL",
          list_ld.get("numberOfItems") == 42 and len(list_urls) == 42 and len(set(list_urls)) == 42
          and "https://kult.chukycheese.dev/org/scj/" in list_urls,
          str(len(list_urls)))
    ds_ld = home_by_type.get("Dataset", {})
    dist = ds_ld.get("distribution") or []
    check("JSON-LD Dataset — CC BY 4.0·distribution 3종·대한민국",
          ds_ld.get("license") == "https://creativecommons.org/licenses/by/4.0/" and ds_ld.get("spatialCoverage") == "대한민국"
          and [d.get("name") for d in dist] == ["locations.geojson", "locations.csv", "orgs.json"],
          json.dumps(ds_ld.get("license"), ensure_ascii=False))
    check("첫 화면 금지 타입·SearchAction 0 (FAQPage는 단체 페이지만)",
          not any(t in page.content() for t in ('"@type": "FAQPage"', '"@type": "LocalBusiness"', '"@type": "Article"', '"@type": "NewsArticle"', '"@type": "HowTo"'))
          and "SearchAction" not in page.content())
    raw_home = ctx.request.get(BASE).text()
    try:
        raw_home_nodes = [json.loads(b) for b in re.findall(r'<script type="application/ld\+json">(.*?)</script>', raw_home, re.S)]
        check("원문 HTML 첫 화면 JSON-LD 4블록", len(raw_home_nodes) == 4 and all("@type" in n for n in raw_home_nodes), str(len(raw_home_nodes)))
        check("원문 HTML ItemList 42개", len(raw_home_nodes[2].get("itemListElement") or []) == 42, str(len(raw_home_nodes[2].get("itemListElement") or [])))
    except Exception as e:  # noqa: BLE001
        check("원문 HTML 첫 화면 JSON-LD 파싱", False, str(e))

    # manifest — 파일·content-type·아이콘 응답
    r = ctx.request.get(BASE + "manifest.webmanifest")
    ctype = r.headers.get("content-type", "")
    check("manifest HTTP 200", r.status == 200, str(r.status))
    check("manifest content-type", "manifest+json" in ctype, ctype)
    man = {}
    try:
        man = r.json()
        check("manifest JSON 파싱", True)
    except Exception as e:  # noqa: BLE001
        check("manifest JSON 파싱", False, str(e))
    check("manifest start_url=/ · standalone", man.get("start_url") == "/" and man.get("display") == "standalone", json.dumps({k: man.get(k) for k in ("start_url", "display")}))
    check("manifest theme/background #0a0c10", man.get("theme_color") == "#0a0c10" and man.get("background_color") == "#0a0c10")
    bad_icons = []
    sizes = []
    for icon in man.get("icons", []):
        ir = ctx.request.get(BASE + icon["src"])
        if ir.status != 200:
            bad_icons.append(f"{icon['src']}={ir.status}")
        elif icon.get("type") == "image/png":
            sizes.append(icon.get("sizes"))
    check("manifest 아이콘 모두 200", len(man.get("icons", [])) >= 3 and not bad_icons, ", ".join(bad_icons))
    check("manifest PNG 아이콘 180·192·512", {"180x180", "192x192", "512x512"}.issubset(set(sizes)), str(sizes))
    check("manifest에 og.png 없음", all(i["src"] != "og.png" for i in man.get("icons", [])))

    # 404 페이지
    resp = page.goto(BASE + "nonexistent-xyz", wait_until="networkidle")
    check("404 상태 코드", resp is not None and resp.status == 404, str(resp.status if resp else None))
    check("404 제목", "페이지를 찾을 수 없습니다" in page.title(), page.title())
    nf = page.evaluate("""() => ({
      robots: (document.querySelector('meta[name="robots"]') || {}).content || "",
      h1: (document.querySelector('h1') || {}).innerText || "",
      links: [...document.querySelectorAll('main a')].map((a) => a.getAttribute('href')),
      hasScript: document.querySelectorAll('script').length,
      css: getComputedStyle(document.body).backgroundColor,
    })""")
    check("404 noindex", "noindex" in nf["robots"], nf["robots"])
    check("404 링크 / · #archive · #lineage", all(x in nf["links"] for x in ["/", "/#archive", "/#lineage"]), str(nf["links"]))
    check("404 공용 CSS 적용", nf["css"] not in ("", "rgba(0, 0, 0, 0)"), nf["css"])
    check("404 스크립트 0 (Umami 제외)", nf["hasScript"] <= 1, str(nf["hasScript"]))
    m404 = page.evaluate(OVERFLOW_JS)
    check("[1280] 404 가로 오버플로 0", m404["scrollWidth"] <= m404["clientWidth"] + 1, json.dumps(m404))
    page.screenshot(path=str(SHOTS / "desktop-1280x800-404.png"))
    check("스크린샷 desktop-404", (SHOTS / "desktop-1280x800-404.png").exists())

    page.click('main a[href="/#archive"]')
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    page.wait_for_timeout(300)
    check("404 링크 → 단체 아카이브", page.eval_on_selector("#view-archive", "e => !e.hidden") and "#archive" in page.url, page.url)
    # 문서 자체가 404라서 브라우저가 남기는 "Failed to load resource: 404" 한 줄은 정상
    nf_console = [c for c in console if "Failed to load resource" not in c or "404" not in c]
    check("404 페이지 콘솔 오류 0 (문서 404 로그 제외)", len(nf_console) == 0, " | ".join(nf_console[:3]))
    ctx.close()

    # 모바일 404
    ctx2 = new_context(browser, viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
    p2 = ctx2.new_page()
    resp2 = p2.goto(BASE + "nonexistent-xyz", wait_until="networkidle")
    check("[390] 404 상태 코드", resp2 is not None and resp2.status == 404)
    o = p2.evaluate(OVERFLOW_JS)
    check("[390] 404 가로 오버플로 0", o["scrollWidth"] <= o["clientWidth"] + 1, json.dumps(o))
    wide = p2.evaluate(WIDE_JS)
    check("[390] 404 뷰포트 밖 요소 0", len(wide) == 0, ", ".join(wide))
    rows = p2.eval_on_selector_all(".nf-links a", "els => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size")
    check("[390] 404 링크 세로 배치", rows == 4, str(rows))
    p2.screenshot(path=str(SHOTS / "mobile-390x844-404.png"))
    check("스크린샷 mobile-404", (SHOTS / "mobile-390x844-404.png").exists())
    ctx2.close()


def run_static_pages(browser, errors):
    """이슈 #19 — 단체 전체 정적 페이지(/org/<id>/), 첫 화면 목록, sitemap"""
    site = "https://kult.chukycheese.dev"

    # ---------- 데스크톱: /org/scj/ ----------
    ctx = new_context(browser, viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page = ctx.new_page()
    console = []
    page.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: console.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: _on_request_failed(r, errors))

    resp = page.goto(BASE + "org/scj/", wait_until="networkidle")
    check("정적 페이지 /org/scj/ 200", resp is not None and resp.status == 200, str(resp.status if resp else None))
    check("정적 페이지 제목", page.title() == "신천지 — 국내 사이비·이단 계보 아카이브", page.title())
    h1 = page.inner_text("h1")
    check("정적 페이지 h1 = 정식명", h1 == "신천지예수교증거장막성전", h1)
    n_exec0 = page.eval_on_selector_all('script:not([type="application/ld+json"])', "els => els.length")
    check("정적 페이지 실행 스크립트 0 (JSON-LD·Umami만 있음)", n_exec0 <= 1, str(n_exec0))

    m = page.evaluate("""() => {
      const meta = (sel) => (document.querySelector(sel) || {}).content || "";
      return {
        canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((e) => e.href),
        ogUrl: meta('meta[property="og:url"]'),
        ogType: meta('meta[property="og:type"]'),
        ogImage: meta('meta[property="og:image"]'),
        robots: meta('meta[name="robots"]'),
        desc: meta('meta[name="description"]'),
        lang: document.documentElement.lang,
      };
    }""")
    check("정적 페이지 canonical 1개 = /org/scj/", m["canonical"] == [site + "/org/scj/"], json.dumps(m["canonical"]))
    check("정적 페이지 og:url == canonical", m["ogUrl"] == site + "/org/scj/", m["ogUrl"])
    check("정적 페이지 og:type=article · og:image", m["ogType"] == "article" and m["ogImage"].endswith("/og.png"), m["ogType"])
    check("정적 페이지 robots index", "index" in m["robots"] and "follow" in m["robots"], m["robots"])
    dl = len(m["desc"])
    check("정적 페이지 description 60~160자", 60 <= dl <= 160, f"{dl}자")
    check("정적 페이지 description 고지 문장", "교단의 신학적 판단이며 법적 유죄 판단이 아니다." in m["desc"], m["desc"][-40:])
    check("정적 페이지 lang=ko", m["lang"] == "ko", m["lang"])

    # ---------- JSON-LD 구조화 데이터 (이슈 #21) ----------
    ld = page.evaluate(LD_JS)
    check("정적 페이지 JSON-LD 4블록 파싱", len(ld) == 4 and all("@context" in n and "@type" in n for n in ld),
          str([n.get("@type", n.get("error")) for n in ld]))
    by_type = {n.get("@type"): n for n in ld}
    o_ld = by_type.get("Organization", {})
    check("JSON-LD Organization — 이름·foundingDate ISO·sameAs",
          o_ld.get("name") == "신천지예수교증거장막성전" and o_ld.get("foundingDate") == "1984-03-14"
          and o_ld.get("sameAs") == ["https://www.shincheonji.org/ko/introduce/church"],
          json.dumps({k: o_ld.get(k) for k in ("name", "foundingDate", "sameAs")}, ensure_ascii=False))
    check("JSON-LD Organization — PostalAddress = hq",
          o_ld.get("address", {}).get("@type") == "PostalAddress" and o_ld.get("address", {}).get("addressLocality") == "경기 과천",
          json.dumps(o_ld.get("address"), ensure_ascii=False))
    check("JSON-LD Organization — alternateName = 다른 이름",
          "무료성경신학원" in (o_ld.get("alternateName") or []), str(o_ld.get("alternateName")))
    desc_ld = o_ld.get("description", "")
    check("JSON-LD Organization description — 고지 포함, 사건·판결 어휘 없음",
          desc_ld.endswith("교단의 신학적 판단이며 법적 유죄 판단이 아니다.") and "판결" not in desc_ld and "사건" not in desc_ld,
          desc_ld)
    wp_ld = by_type.get("WebPage", {})
    check("JSON-LD WebPage — dateModified·citation 15건",
          wp_ld.get("dateModified") == "2026-12-13" and len(wp_ld.get("citation") or []) == 15,
          f"{wp_ld.get('dateModified')} · {len(wp_ld.get('citation') or [])}건")
    check("JSON-LD WebPage — isPartOf #website·mainEntity #organization",
          str(wp_ld.get("isPartOf", {}).get("@id", "")).endswith("/#website")
          and str(wp_ld.get("mainEntity", {}).get("@id", "")).endswith("/org/scj/#organization"),
          json.dumps(wp_ld.get("isPartOf"), ensure_ascii=False))
    bc_ld = by_type.get("BreadcrumbList", {})
    crumbs = bc_ld.get("itemListElement") or []
    check("JSON-LD BreadcrumbList — 홈 › 단체 아카이브 › 단체명",
          [c.get("position") for c in crumbs] == [1, 2, 3]
          and crumbs[0].get("item") == "https://kult.chukycheese.dev/"
          and crumbs[1].get("item") == "https://kult.chukycheese.dev/#archive"
          and crumbs[2].get("item") == "https://kult.chukycheese.dev/org/scj/"
          and crumbs[2].get("name") == "신천지",
          json.dumps(crumbs, ensure_ascii=False)[:200])
    # ---------- FAQPage (CKCZ-145) ----------
    faq_ld = by_type.get("FAQPage", {})
    faq_entities = faq_ld.get("mainEntity") or []
    faq_vis = page.evaluate("""() => [...document.querySelectorAll('.org-faq-item')].map((el) => [
      el.querySelector('dt').textContent.trim(), el.querySelector('dd').textContent.trim()])""")
    faq_ld_pairs = [[e.get("name"), (e.get("acceptedAnswer") or {}).get("text")] for e in faq_entities]
    check("JSON-LD FAQPage — #faq·ko·질문 3개",
          str(faq_ld.get("@id", "")).endswith("/org/scj/#faq") and faq_ld.get("inLanguage") == "ko" and len(faq_entities) == 3,
          str(faq_ld.get("@id")))
    check("FAQPage 질문이 화면 FAQ와 일치",
          faq_ld_pairs == faq_vis and all(e.get("@type") == "Question" and (e.get("acceptedAnswer") or {}).get("@type") == "Answer" for e in faq_entities),
          json.dumps(faq_ld_pairs, ensure_ascii=False)[:160])
    check("FAQ 질문 — 이단 결의·판단 근거·판결 기록",
          bool(faq_entities) and "이단으로 결의된 기록이 있나요" in faq_entities[0].get("name", "")
          and "판단 근거" in faq_entities[1].get("name", "") and "판결·사건 기록" in faq_entities[2].get("name", ""),
          json.dumps([e.get("name") for e in faq_entities], ensure_ascii=False))
    check("정적 페이지 금지 타입 0 (FAQPage만 허용)",
          not any(t in page.content() for t in ('"@type": "LocalBusiness"', '"@type": "NewsArticle"', '"@type": "HowTo"', '"@type": "Article"')),
          "LocalBusiness/Article/NewsArticle/HowTo")
    n_exec = page.eval_on_selector_all('script:not([type="application/ld+json"])', "els => els.length")
    check("정적 페이지 실행 스크립트 0 (JSON-LD·Umami 제외)", n_exec <= 1, str(n_exec))

    # 원문 HTML에서도 파싱된다 — JavaScript 없이 읽는 크롤러 기준
    raw = ctx.request.get(BASE + "org/scj/").text()
    raw_blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', raw, re.S)
    try:
        raw_nodes = [json.loads(b) for b in raw_blocks]
        check("원문 HTML JSON-LD 파싱 4블록", len(raw_nodes) == 4 and all("@type" in n for n in raw_nodes), str(len(raw_nodes)))
        check("원문 HTML Organization.name", raw_nodes[0].get("name") == "신천지예수교증거장막성전", str(raw_nodes[0].get("name")))
    except Exception as e:  # noqa: BLE001
        check("원문 HTML JSON-LD 파싱", False, str(e))

    body = page.inner_text("body")
    check("본문에 요약 첫 문장", "이만희를 요한계시록의" in body and "신격화하는 단체" in body)
    check("본문에 교리 목록", "14만 4천 명 구원 수 제한" in body)
    check("본문에 판결 제목·결과", "정당법 위반·업무방해 — 구속기소" in body and "사자 명예훼손 인정" in body)
    check("본문에 전문가 진단", "탁지일" in body)
    check("본문에 표식 도식 SVG", page.eval_on_selector_all(".org-mark svg", "els => els.length") >= 1)
    check("본문에 출처", page.eval_on_selector_all(".org-sources li", "els => els.length") == 15)
    check("판결 표 행 수 = 사건 8건", page.eval_on_selector_all("#cases tbody tr", "els => els.length") == 8)
    check("교단 결의 표 행 수 = 5건", page.eval_on_selector_all("#denom tbody tr", "els => els.length") == 5)
    check("기록 기준일 표시", "기록 기준일" in body)
    check("정적 페이지 콘솔 오류 0", len(console) == 0, " | ".join(console[:3]))
    o = page.evaluate(OVERFLOW_JS)
    check("[1280] 정적 페이지 가로 오버플로 0", o["scrollWidth"] <= o["clientWidth"] + 1, json.dumps(o))
    wide = page.evaluate(WIDE_JS)
    check("[1280] 정적 페이지 뷰포트 밖 요소 0", len(wide) == 0, ", ".join(wide))
    page.screenshot(path=str(SHOTS / "desktop-1280x800-org-scj.png"))
    check("스크린샷 desktop-org-scj", (SHOTS / "desktop-1280x800-org-scj.png").exists())
    scroll_to(page, "#faq", 62)
    page.wait_for_timeout(250)
    check("[1280] FAQ 블록 보임", page.is_visible(".org-faq-item dt") and page.eval_on_selector_all(".org-faq-item", "els => els.length") == 3)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-org-faq.png"))
    check("스크린샷 desktop-org-faq (CKCZ-145)", (SHOTS / "desktop-1280x800-org-faq.png").exists())

    # 내부 링크 — 같은 흐름 단체로 이동
    page.click('.org-related a[href="/org/yeongsaeng/"]')
    page.wait_for_url("**/org/yeongsaeng/", timeout=10000)
    page.wait_for_load_state("networkidle")
    check("같은 흐름 링크 → /org/yeongsaeng/", page.url.rstrip("/").endswith("/org/yeongsaeng"), page.url)
    check("이동한 페이지 h1", "영생교" in page.inner_text("h1"), page.inner_text("h1"))
    check("이동한 페이지도 JSON-LD 4블록", len(page.evaluate(LD_JS)) == 4)

    # 홈으로 돌아가기
    page.click('.org-breadcrumb a[href="/"]')
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    check("정적 페이지 → 홈 복귀(SPA 부팅) · 기본 카드 12개", page.eval_on_selector_all("#org-grid .card", "els => els.length") == 12)
    check("홈 기본 더 보기 = 남은 30곳", page.is_visible("#org-more") and page.inner_text("#org-more").strip() == "남은 30곳 더 보기", page.inner_text("#org-more"))
    page.eval_on_selector("#org-more", "e => e.click()")
    page.wait_for_timeout(250)
    check("더 보기 → 42개 전체 표시·버튼 숨김", page.eval_on_selector_all("#org-grid .card", "els => els.length") == 42 and page.eval_on_selector("#org-more-row", "e => e.hidden"))

    # 후행 슬래시 없는 주소
    page.goto(BASE + "org/scj", wait_until="networkidle")
    check("/org/scj (슬래시 없음) → /org/scj/", page.url.rstrip("/").endswith("/org/scj"), page.url)

    # ---------- 첫 화면: 단체 전체 목록·카드 앵커 ----------
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_selector('body[data-ready="1"]', timeout=8000)
    page.eval_on_selector("#tab-archive", "e => e.click()")
    page.wait_for_timeout(250)
    n_links = page.eval_on_selector_all('#org-index a[href^="/org/"]', "els => els.length")
    check("첫 화면 단체 전체 목록 42개 링크", n_links == 42, str(n_links))
    check("단체 전체 목록 기본 접힘(details)", page.eval_on_selector("#org-index details.org-index-details", "e => e.tagName === 'DETAILS' && !e.open"))
    check("단체 전체 목록 요약·설명 보임", page.is_visible("#org-index summary h2") and "단체 전체 목록" in page.inner_text("#org-index summary"))
    check("접힌 목록 링크는 화면에 안 보임", not page.is_visible('#org-index a[href="/org/scj/"]'))
    page.eval_on_selector("#org-index summary", "e => e.click()")
    page.wait_for_timeout(200)
    check("전체 목록 펼침 → 링크 보임", page.eval_on_selector("#org-index details.org-index-details", "e => e.open") and page.is_visible('#org-index a[href="/org/scj/"]'))
    card = page.eval_on_selector("#org-grid .card", "e => e.tagName + ' ' + e.getAttribute('href')")
    check("카드는 /org/<id>/ 앵커", card.startswith("A /org/"), card)
    page.evaluate("document.documentElement.style.scrollBehavior = 'auto'")
    page.eval_on_selector("#org-index", "e => e.scrollIntoView({block: 'start'})")
    page.wait_for_timeout(350)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-org-index.png"))
    check("스크린샷 desktop-org-index", (SHOTS / "desktop-1280x800-org-index.png").exists())

    # sitemap · robots
    r = ctx.request.get(BASE + "sitemap.xml")
    check("sitemap.xml 200", r.status == 200, str(r.status))
    try:
        root = ET.fromstring(r.text())
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        locs = [e.text for e in root.iter(ns + "loc")]
        check("sitemap URL 43개 (홈 + 단체 42)", len(locs) == 43, str(len(locs)))
        check("sitemap에 /org/scj/ 포함", site + "/org/scj/" in locs)
        check("sitemap에 해시 뷰 없음", not any("#" in (u or "") for u in locs))
    except Exception as e:  # noqa: BLE001
        check("sitemap XML 파싱", False, str(e))
    rr = ctx.request.get(BASE + "robots.txt")
    check("robots.txt Sitemap 줄", rr.status == 200 and "Sitemap: " + site + "/sitemap.xml" in rr.text(), rr.text()[:80])
    ctx.close()

    # ---------- 모바일: 표가 카드처럼 쌓이고 오버플로 0 ----------
    ctx2 = new_context(browser, viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
    p2 = ctx2.new_page()
    resp2 = p2.goto(BASE + "org/scj/", wait_until="networkidle")
    check("[390] 정적 페이지 200", resp2 is not None and resp2.status == 200)
    o2 = p2.evaluate(OVERFLOW_JS)
    check("[390] 정적 페이지 가로 오버플로 0", o2["scrollWidth"] <= o2["clientWidth"] + 1, json.dumps(o2))
    wide2 = p2.evaluate(WIDE_JS)
    check("[390] 정적 페이지 뷰포트 밖 요소 0", len(wide2) == 0, ", ".join(wide2))
    thead = p2.eval_on_selector("#cases thead", "e => getComputedStyle(e).display")
    check("[390] 판결 표는 머리줄을 감추고 카드로 쌓임", thead == "none", thead)
    label = p2.eval_on_selector("#cases tbody td", "e => getComputedStyle(e, '::before').content")
    check("[390] 표 칸에 항목 이름 표시", "날짜" in label, label)
    p2.screenshot(path=str(SHOTS / "mobile-390x844-org-scj.png"))
    check("스크린샷 mobile-org-scj", (SHOTS / "mobile-390x844-org-scj.png").exists())
    scroll_to(p2, "#faq", 58)
    p2.wait_for_timeout(250)
    check("[390] FAQ 블록 보임", p2.is_visible(".org-faq-item dt") and p2.eval_on_selector_all(".org-faq-item", "els => els.length") == 3)
    o3 = p2.evaluate(OVERFLOW_JS)
    check("[390] FAQ 위치 가로 오버플로 0", o3["scrollWidth"] <= o3["clientWidth"] + 1, json.dumps(o3))
    p2.screenshot(path=str(SHOTS / "mobile-390x844-org-faq.png"))
    check("스크린샷 mobile-org-faq (CKCZ-145)", (SHOTS / "mobile-390x844-org-faq.png").exists())
    ctx2.close()

    # ---------- 스크립트 없이: noscript 목록 → 단체 페이지 ----------
    ctx3 = new_context(browser, viewport={"width": 1280, "height": 800}, java_script_enabled=False)
    p3 = ctx3.new_page()
    p3.goto(BASE, wait_until="load")
    check("noscript 목록 42개 링크", p3.eval_on_selector_all('.noscript-list a[href^="/org/"]', "els => els.length") == 42)
    p3.click('.noscript-list a[href="/org/maum/"]')
    p3.wait_for_load_state("load")
    check("스크립트 없이 단체 페이지 이동", p3.url.rstrip("/").endswith("/org/maum"), p3.url)
    check("스크립트 없이 본문 읽힘", "마음수련" in p3.inner_text("body"))
    ctx3.close()


def run_aeo(browser, errors):
    """이슈 #22 — llms.txt·AI 크롤러 정책·상단 정의/고지·4문항"""
    site = "https://kult.chukycheese.dev"
    orgs = json.loads((PUBLIC / "data" / "orgs.json").read_text(encoding="utf-8"))
    updated = orgs["updated"]
    y, mo, d = updated.split("-")
    label = f"{y}. {int(mo)}. {int(d)}."
    scj = next(o for o in orgs["orgs"] if o["id"] == "scj")
    first = re.match(r"^[\s\S]*?[.!?](?=\s|$)", scj["summary"].strip()).group(0).strip()

    ctx = new_context(browser, viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page = ctx.new_page()

    # ---------- llms.txt ----------
    r = ctx.request.get(BASE + "llms.txt")
    txt = r.text()
    check("llms.txt 200", r.status == 200, str(r.status))
    check("llms.txt 첫 줄 # kult-archive", txt.split("\n")[0] == "# kult-archive", txt.split("\n")[0][:40])
    check("llms.txt 절 4개 (FAQ 포함)", all(h in txt for h in ("## 무엇이 있나", "## 데이터", "## FAQ", "## 읽을 때")))
    check("llms.txt FAQ 절 — 질문형 FAQ 안내", "질문형 FAQ" in txt and "FAQPage" in txt)
    check("llms.txt 읽을 때 고지", "'이단'은 해당 교단의 신학적 판단이며 법적 유죄 판단이 아니다." in txt)
    data_links = re.findall(r"\]\((https?://[^)\s]+/data/[^)\s]+)\)", txt)
    check("llms.txt data/ 링크 6개 이상", len(data_links) >= 6, str(len(data_links)))
    check("llms.txt 링크 = 정본 도메인", all(u.startswith(site + "/") for u in data_links))
    bad = []
    for u in data_links:
        rr = ctx.request.get(BASE + u[len(site) + 1:])
        if rr.status != 200:
            bad.append(f"{u} → {rr.status}")
    check("llms.txt data/ 링크 전부 200", not bad, ", ".join(bad))

    # ---------- robots.txt AI 크롤러 정책 ----------
    rt = ctx.request.get(BASE + "robots.txt").text()
    rl = [l.strip() for l in rt.split("\n")]
    for bot in ("GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"):
        i = rl.index(f"User-agent: {bot}") if f"User-agent: {bot}" in rl else -1
        nxt = next((l for l in rl[i + 1:] if l and not l.startswith("#")), "") if i >= 0 else ""
        check(f"robots.txt {bot} Allow: /", nxt == "Allow: /", nxt)

    # ---------- 단체 페이지 상단: 정의·고지·4문항 ----------
    page.goto(BASE + "org/scj/", wait_until="networkidle")
    check("/org/scj/ 정의 = 요약 첫 문장", page.inner_text(".org-def") == first, page.inner_text(".org-def"))
    check("/org/scj/ 고지 문장이 정의 바로 아래",
          page.inner_text(".org-def-note").endswith("교단의 신학적 판단이며 법적 유죄 판단이 아니다."),
          page.inner_text(".org-def-note"))
    qs = page.eval_on_selector_all(".org-qa-item dt", "els => els.map(e => e.textContent.trim())")
    check("/org/scj/ 질문과 답 4문항", qs == ["무엇인가", "언제 시작됐나", "어떤 공적 기록이 있나", "어떻게 구별하나"], json.dumps(qs, ensure_ascii=False))
    ans = page.eval_on_selector_all(".org-qa-item dd", "els => els.map(e => e.textContent.trim())")
    check("/org/scj/ 4문항 모두 답이 보임", len(ans) == 4 and all(a for a in ans), str([len(a) for a in ans]))
    check("/org/scj/ '무엇인가' 답 = 요약 나머지", ans[0] == scj["summary"].strip()[len(first):].strip(), ans[0][:40])
    shown = page.evaluate("""() => ['org-def','org-def-note','org-facts','qa'].map(id => {
      const el = document.getElementById(id) || document.querySelector('.' + id);
      return [id, el ? el.getBoundingClientRect().top : null];
    })""")
    tops = dict(shown)
    check("/org/scj/ 순서: 정의 → 고지 → 핵심표 → 질문과 답",
          tops["org-def"] < tops["org-def-note"] < tops["org-facts"] < tops["qa"],
          json.dumps(tops))
    ld_js = re.findall(r'<script type="application/ld\+json">(.*?)</script>', page.content(), re.S)
    faq_blocks = [json.loads(t) for t in ld_js if '"@type": "FAQPage"' in t]
    faq_names = [e.get("name") for e in (faq_blocks[0].get("mainEntity") if faq_blocks else [])]
    check("/org/scj/ 질문형 FAQ만 FAQPage (4문항은 스키마 아님)",
          len(faq_blocks) == 1 and len(faq_names) == 3
          and not any(q in faq_names for q in ("무엇인가", "언제 시작됐나", "어떤 공적 기록이 있나", "어떻게 구별하나")),
          json.dumps(faq_names, ensure_ascii=False))
    page.screenshot(path=str(SHOTS / "aeo-org-desktop-1280x800.png"))
    check("스크린샷 aeo-org-desktop", (SHOTS / "aeo-org-desktop-1280x800.png").exists())

    # ---------- 첫 화면: 기록 기준일 ----------
    page.goto(BASE, wait_until="networkidle")
    eyebrow = page.inner_text(".eyebrow")
    colophon = page.inner_text(".colophon")
    check("첫 화면 머리 날짜 = 데이터 updated", f"{label} 갱신" in eyebrow, eyebrow)
    check("첫 화면 푸터 기록 기준일 = 데이터 updated", f"기록 기준일 {label}" in colophon, colophon)
    page.screenshot(path=str(SHOTS / "aeo-index-desktop-1280x800.png"))
    ctx.close()

    # ---------- 모바일: 정의·고지·4문항이 접히지 않고 읽힌다 ----------
    ctx2 = new_context(browser, viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True)
    p2 = ctx2.new_page()
    p2.goto(BASE + "org/scj/", wait_until="networkidle")
    check("[390] 정의·고지 보임", p2.is_visible(".org-def") and p2.is_visible(".org-def-note"))
    check("[390] 질문과 답 4문항 보임", p2.eval_on_selector_all(".org-qa-item", "els => els.filter(e => e.offsetHeight > 0).length") == 4)
    check("[390] 질문형 FAQ 3문항 보임", p2.eval_on_selector_all(".org-faq-item", "els => els.filter(e => e.offsetHeight > 0).length") == 3)
    o = p2.evaluate("() => ({s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth})")
    check("[390] AEO 블록 가로 오버플로 0", o["s"] <= o["c"] + 1, json.dumps(o))
    p2.screenshot(path=str(SHOTS / "aeo-org-mobile-390x844.png"))
    check("스크린샷 aeo-org-mobile", (SHOTS / "aeo-org-mobile-390x844.png").exists())
    ctx2.close()


def main():
    httpd = start_server()
    errors = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            c1 = run_desktop(browser, errors)
            c1.close()
            c2 = run_mobile(browser, errors)
            c2.close()
            run_meta(browser, errors)
            run_static_pages(browser, errors)
            run_aeo(browser, errors)
            browser.close()
    finally:
        httpd.shutdown()

    passed = sum(1 for r in results if r["pass"])
    print("\n" + "─" * 60)
    print(f"  E2E: {passed}/{len(results)} 통과")
    if errors:
        print("  네트워크 실패:")
        for e in errors:
            print("   -", e)
    failed = [r for r in results if not r["pass"]]
    if failed:
        print("  실패:")
        for r in failed:
            print("   -", r["name"], r.get("detail", ""))
    print("─" * 60)
    sys.exit(0 if passed == len(results) and not errors else 1)


if __name__ == "__main__":
    main()
