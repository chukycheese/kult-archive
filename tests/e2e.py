#!/usr/bin/env python3
"""kult-archive E2E — 데스크톱 1280x800 / 모바일 390x844
- 4개 탭: 가로 오버플로 0, 콘솔/네트워크 오류 0
- 계보도 노드 클릭 · 검색(초성) · 필터 · 카드 상세 · 체크리스트
- 대표 스크린샷 저장
"""
import json
import os
import sys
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

from playwright.sync_api import sync_playwright

PORT = 4187
BASE = f"http://127.0.0.1:{PORT}/"

results = []
def check(name, cond, detail=""):
    results.append({"name": name, "pass": bool(cond), "detail": detail})
    print(("  ✓ " if cond else "  ✗ ") + name + (f"  — {detail}" if detail and not cond else ""))

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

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
  const allowed = (el) => el.closest('.map-scroll, .matrix-scroll, .tabs, dialog');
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

VIEWS = ["lineage", "archive", "rulings", "tactics"]
VIEW_LABEL = {"lineage": "계보도", "archive": "단체 아카이브", "rulings": "교단 규정·판결", "tactics": "포교 수법"}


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


def run_desktop(browser, errors):
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
    page = ctx.new_page()
    console = []
    bad_resp = []
    page.on("console", lambda m: console.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: console.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: errors.append(f"requestfailed {r.url} {r.failure}"))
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
    check("전체 단체 카드 27", total.strip() == "27", total)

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
    check("검색 지우기 → 27건", page.inner_text("#result-count").strip() == "27")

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
    page.select_option("#f-stream", "foreign")
    page.wait_for_timeout(200)
    fg = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("흐름 필터 외국계 → 6건", sorted(fg) == sorted(["jeonneung", "jw", "mormon", "sda", "sgi", "tenrikyo"]), str(fg))
    page.select_option("#f-stream", "all")
    page.select_option("#f-tradition", "비기독교")
    page.wait_for_timeout(200)
    nc = page.eval_on_selector_all("#org-grid .card", "els => els.map(e => e.dataset.org)")
    check("계통 필터 비기독교 → 5건", sorted(nc) == sorted(["daesoon", "danworld", "jeungsando", "sgi", "tenrikyo"]), str(nc))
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
    page.eval_on_selector("#reset-filters", "e => e.click()")
    page.wait_for_timeout(200)

    page.eval_on_selector('#org-grid .card[data-org="jms"]', "e => e.click()")
    page.wait_for_timeout(250)
    dbody = page.inner_text("#detail-body")
    check("카드 클릭 → 상세(교리·판결·출처)", "교리 문제" in dbody and "사건·판결" in dbody and "출처" in dbody)
    check("상세에 경고(주의) 표시", "주의" in dbody)
    page.click("#detail-close")
    page.wait_for_timeout(150)

    scroll_to(page, "#view-archive .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-archive.png"))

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
    check("포교 경로 카드", routes >= 8, str(routes))
    page.eval_on_selector("#route-grid .route summary", "e => e.click()")
    page.wait_for_timeout(200)
    check("경로 카드 펼침", page.eval_on_selector_all("#route-grid .route[open]", "els => els.length") >= 1)
    page.eval_on_selector('[data-check="0"]', "e => e.click()")
    page.wait_for_timeout(150)
    check("체크리스트 진행 카운트", page.inner_text("#check-count").strip() == "1", page.inner_text("#check-count"))
    scroll_to(page, "#view-tactics .section-head", 62)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-tactics.png"))
    scroll_to(page, ".checklist-wrap", 62)
    page.wait_for_timeout(150)
    page.screenshot(path=str(SHOTS / "desktop-1280x800-tactics-checklist.png"))
    check("스크린샷 desktop-tactics-checklist", (SHOTS / "desktop-1280x800-tactics-checklist.png").exists())

    check("콘솔 오류·경고 0", len(console) == 0, " | ".join(console[:5]))
    check("HTTP 4xx/5xx 0", len(bad_resp) == 0, " | ".join(bad_resp[:5]))
    return ctx


def run_mobile(browser, errors):
    ctx = browser.new_context(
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
    page.on("requestfailed", lambda r: errors.append(f"requestfailed {r.url} {r.failure}"))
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
    page.fill("#q", "구원파")
    page.wait_for_timeout(320)
    n = page.inner_text("#result-count").strip()
    check("모바일 검색 '구원파'", int(n) >= 3, n)
    page.eval_on_selector("#q-clear", "e => e.click()")
    page.wait_for_timeout(250)

    page.eval_on_selector('#org-grid .card[data-org="scj"]', "e => e.click()")
    page.wait_for_timeout(250)
    opened = page.eval_on_selector("#detail", "e => e.open")
    dbox = page.eval_on_selector("#detail", "e => { const r = e.getBoundingClientRect(); return {w: r.width, h: r.height, vw: innerWidth, vh: innerHeight}; }")
    check("모바일 상세 다이얼로그", opened and dbox["w"] <= dbox["vw"], json.dumps(dbox))
    page.screenshot(path=str(SHOTS / "mobile-390x844-detail.png"))
    page.click("#detail-close")
    page.wait_for_timeout(150)

    scroll_to(page, "#view-archive .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-archive.png"))

    open_view(page, "rulings")
    mbox = page.eval_on_selector(".matrix-scroll", "e => ({sw: e.scrollWidth, cw: e.clientWidth})")
    check("모바일 매트릭스 스크롤", mbox["sw"] > mbox["cw"], json.dumps(mbox))
    scroll_to(page, ".matrix-scroll", 60)
    page.screenshot(path=str(SHOTS / "mobile-390x844-rulings.png"))

    open_view(page, "tactics")
    scroll_to(page, "#view-tactics .section-head", 62)
    page.screenshot(path=str(SHOTS / "mobile-390x844-tactics.png"))

    check("모바일 콘솔 오류 0", len(console) == 0, " | ".join(console[:5]))
    check("모바일 HTTP 오류 0", len(bad_resp) == 0, " | ".join(bad_resp[:5]))
    return ctx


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
