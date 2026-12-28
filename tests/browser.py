from contextlib import contextmanager
import argparse
import json
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import parse_qs, urljoin, urlsplit
from xml.etree import ElementTree

from playwright.sync_api import TimeoutError as BrowserTimeout, expect, sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


CHART_RECTS = """() => [...document.querySelectorAll('[data-chart] canvas')].map(canvas => {
    const { top, width, height } = canvas.getBoundingClientRect();
    return { top: Math.round(top), width, height };
})"""


def expect_chart_panes(page, stage):
    # WebKit may finish the canvas resize one or more frames after making the chart visible.
    try:
        page.wait_for_function(f"""() => new Set(({CHART_RECTS})()
            .filter(rect => rect.width > 100 && rect.height > 55)
            .map(rect => rect.top)).size === 2""", timeout=5000)
    except BrowserTimeout as error:
        raise AssertionError(f"{stage} 가격·거래 건수 패널 확인 실패: {page.evaluate(CHART_RECTS)}") from error


def verify_insights(context, base, live):
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base)
    page.get_by_role("navigation", name="주 메뉴").get_by_role("link", name="거래 통계").click()
    expect(page.get_by_role("heading", name="서울 아파트 거래 흐름")).to_be_visible()
    chart = page.locator("#district-map")
    expect(chart.locator("[data-gu]")).to_have_count(25)
    page.wait_for_function("""() => !!document.querySelector('[data-gu="11710"]')?.onkeydown""")
    chart.locator('[data-gu="11710"]').press("Enter")
    expect(chart.locator("[data-title]")).to_contain_text("송파구 · 84㎡대")
    expect(chart.locator("[data-visit]")).to_have_attribute("href", urlsplit(base).path + "/seoul/11710/")
    price = chart.locator("[data-figure]").inner_text()
    assert price.endswith("원") or price == "자료 부족"
    if price != "자료 부족":
        parts = price.removesuffix("원").replace(",", "").replace("만", "").split("억")
        value = (int(parts[0]) * 10000 if len(parts) == 2 else 0) + float(parts[-1].strip() or 0)
        idx = sum(value >= cut for cut in [70000, 100000, 150000, 200000])
        expect(chart.locator('[data-gu="11710"] path')).to_have_attribute(
            "fill", ["#fff2bf", "#fed47c", "#ff9c53", "#de5032", "#9e2137"][idx]
        )
        expect(chart.locator("[data-place]")).to_contain_text("중위가 높은 순")
    chart.locator("[data-band]").select_option("59")
    chart.locator('[data-metric="change"]').click()
    expect(chart.locator("[data-title]")).to_contain_text("송파구 · 59㎡대 가격 변동률")
    comparison = page.locator('#band-59 tr').filter(has_text="송파구").locator("td").last
    pct = comparison.evaluate("el => el.firstChild.textContent")
    expect(chart.locator("[data-figure]")).to_have_text("자료 부족" if pct == "표본 부족" else pct)
    chart.locator("[data-visit]").click()
    page.go_back()
    expect(chart.locator("[data-title]")).to_have_text("송파구 · 59㎡대 가격 변동률", timeout=3000)
    expect(chart.locator("[data-choose]")).to_have_value("11710")
    expect(chart.locator("[data-band]")).to_have_value("59")
    expect(chart.locator('[data-gu="11710"]')).to_have_attribute("aria-pressed", "true")
    expect(chart.locator("[data-visit]")).to_have_attribute("href", urlsplit(base).path + "/seoul/11710/")
    chart.locator('[data-metric="count"]').click()
    expect(chart.locator("[data-band]")).to_be_hidden()
    chart.locator("[data-choose]").select_option("11680")
    expect(chart.locator('[data-gu="11680"]')).to_have_attribute("aria-pressed", "true")
    expect(chart.locator("[data-figure]")).to_contain_text("건")
    chart.locator('[data-metric="price"]').click()
    expect(chart.locator("[data-title]")).to_contain_text("강남구 · 59㎡대")
    assert chart.evaluate("el => el.scrollWidth <= el.clientWidth")
    expect(page.locator(".volume-bars li")).to_have_count(12)
    ranking = page.get_by_role("region", name="자치구 거래 순위")
    expect(ranking.locator(".ranking-chart")).to_have_count(4)
    activity = ranking.locator(".ranking-chart").first
    expect(activity.get_by_role("link").first).to_be_visible()
    expect(activity.locator(".ranking-place").first).to_have_text("1위")
    expect(activity.locator(".ranking-track")).to_have_count(10)
    activity.get_by_text("나머지 15개 구 순위").click()
    expect(activity.get_by_role("link")).to_have_count(25)
    ranking.get_by_text("계약 건수 변화율 순위", exact=True).click()
    expect(ranking.locator(".ranking-chart").nth(1).get_by_role("link").first).to_be_visible()
    ranking.get_by_text("84㎡대 가격 변화율 순위", exact=True).click()
    expect(ranking.locator(".ranking-chart").nth(2)).to_have_attribute("open", "")
    price_rank = ranking.locator(".ranking-chart").nth(2)
    if price_rank.get_by_role("link").count():
        expect(price_rank.locator(".ranking-place").first).to_have_text("1위")
    else:
        expect(price_rank).to_contain_text("비교할 수 있는 구가 아직 없습니다.")
    annual = page.get_by_role("region", name="연도별 서울 아파트 거래")
    expect(annual.get_by_role("heading")).to_be_visible()
    expect(annual).to_contain_text("올해 누계도 신고 기간이 지난 월까지 집계합니다.")
    expect(page.locator("#band-84 tbody tr")).to_have_count(25)
    expect(page.get_by_role("heading", name="일주일 사이 달라진 거래 건수")).to_be_visible()
    page.get_by_role("button", name="59㎡대").click()
    expect(page.locator("#band-84")).to_be_hidden()
    expect(page.locator("#band-59 tbody tr")).to_have_count(25)
    expect(page.get_by_role("button", name="59㎡대")).to_have_attribute("aria-pressed", "true")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")

    page.get_by_role("link", name="예산으로 단지 찾기").click()
    expect(page.get_by_role("heading", name="내 예산으로 거래된 단지")).to_be_visible()
    if live:
        assert page.locator("[data-budget-results] li").count() > 0
    page.get_by_label("예산 상한 (억원)").fill("0.01")
    page.get_by_role("button", name="조건 적용").click()
    expect(page.get_by_role("status")).to_contain_text("0개 단지")
    page.get_by_label("예산 상한 (억원)").fill("100")
    page.get_by_label("전용면적", exact=True).select_option("59")
    page.get_by_label("자치구", exact=True).select_option("11710")
    page.get_by_role("button", name="조건 적용").click()
    expect(page.get_by_role("status")).to_contain_text("송파구 · 59㎡대 · 100억원 이하")
    item = page.locator("[data-budget-results] a").first
    expect(item).to_be_visible()
    expect(item).to_contain_text("송파구")
    item.click()
    expect(page.locator("[data-apartment]")).to_be_visible()
    assert not errors, errors
    page.close()


GUIDES = {
    "sales-price": "아파트 매매 실거래가 읽는 법",
    "rent": "전월세 실거래 자료 읽는 법",
    "public-auction": "온비드 아파트 공매 기초",
    "subscription": "청약 공고와 경쟁률 보는 법",
}


# 쉼표나 소수점이 든 숫자가 두 줄로 나뉜 경우를 찾는다. WebKit은 keep-all에서 '4,/488'처럼 끊는다.
SPLIT_NUMBERS = """selector => [...document.querySelectorAll(selector)].flatMap(el => {
  const found = [], walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    for (const m of node.data.matchAll(/\\d+(?:[.,]\\d+)+/g)) {
      const range = document.createRange();
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      if (new Set([...range.getClientRects()].map(r => Math.round(r.top))).size > 1) found.push(m[0]);
    }
  }
  return found;
})"""


def verify_guides(browser, base, viewport, live, site_url):
    """해설 글은 JavaScript 없이 읽히고, 홈과 관련 화면에서 연결되며, 월간 해설 수치는 같은 리포트 표와 맞아야 한다."""
    root = urlsplit(base).path
    context = browser.new_context(viewport=viewport, locale="ko-KR", java_script_enabled=False)
    context.set_default_timeout(8000)
    page = context.new_page()
    page.goto(base)
    home = page.get_by_role("region", name="부동산 자료 읽는 법")
    expect(home.get_by_role("link")).to_have_count(len(GUIDES))
    home.get_by_role("link", name=GUIDES["sales-price"]).click()
    expect(page.get_by_role("heading", level=1)).to_have_text(GUIDES["sales-price"])
    page.goto(f"{base}/guides/")
    expect(page.get_by_role("heading", level=1)).to_have_text("부동산 자료 읽는 법")
    expect(page.locator(".explainer-list a")).to_have_count(len(GUIDES))
    for slug, title in GUIDES.items():
        page.goto(f"{base}/guides/{slug}/")
        expect(page.get_by_role("heading", level=1)).to_have_text(title)
        assert title in page.title()
        expect(page.locator('link[rel="canonical"]')).to_have_attribute("href", f"{site_url}/guides/{slug}/")
        crumbs = json.loads(page.locator('script[type="application/ld+json"]').text_content())
        assert [c["name"] for c in crumbs["itemListElement"]][1:] == ["부동산 자료 읽는 법", title], crumbs
        sources = page.locator("section", has=page.get_by_role("heading", name="출처", exact=True)).locator("a")
        assert sources.count() >= 2 and all(h.startswith("https://") for h in sources.evaluate_all("a => a.map(x => x.href)"))
        expect(page.get_by_role("navigation", name="다른 해설").locator("a")).to_have_count(len(GUIDES) - 1)
        expect(page.locator("table").first).to_be_visible()
        assert page.locator("article tr").evaluate_all("rows => rows.every(r => getComputedStyle(r).display === 'table-row')"), slug
        assert not page.evaluate(SPLIT_NUMBERS, "article p, article li, article td"), slug
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        if live:
            # 예시로 든 단지, 공매, 청약 화면이 같은 빌드에 있어야 글의 링크가 끊기지 않는다.
            links = page.locator("article a").evaluate_all("a => a.map(x => x.getAttribute('href'))")
            for href in {h for h in links if h.startswith(root + "/")}:
                response = page.request.get(urljoin(base + "/", href))
                assert response.status == 200, href
                fragment = urlsplit(href).fragment
                assert not fragment or f'id="{fragment}"' in response.text(), href
    # 공매 해설의 집계는 공매 화면과 같은 자료로 계산하므로 다시 수집해도 두 화면의 숫자가 같아야 한다.
    page.goto(f"{base}/auctions/")
    rate = page.locator('a[href="#results"] strong').inner_text()
    sold, failed = re.search(r"낙찰 (\d+)건 · 유찰 (\d+)건", page.locator("#results").inner_text()).groups()
    page.goto(f"{base}/guides/public-auction/")
    text = page.locator("article").inner_text().replace(",", "")
    assert f"낙찰은 {sold}회 유찰은 {failed}회" in text and f"낙찰률은 {rate}입니다" in text, (sold, failed, rate)
    guide_link = lambda slug: page.locator(f'main a[href="{root}/guides/{slug}/"]')
    page.goto(f"{base}/insights/")
    page.locator('a[href*="/reports/"]').first.click()
    expect(guide_link("sales-price")).to_have_count(1)
    if not live:
        expect(page.locator(".report-note")).to_have_count(0)
    page.goto(f"{base}/auctions/")
    expect(guide_link("public-auction")).to_have_count(1)
    page.locator("#bid-list a").first.click()
    expect(guide_link("public-auction")).to_have_count(1)
    page.goto(f"{base}/subscriptions/")
    expect(guide_link("subscription")).to_have_count(1)
    page.locator("[data-phase]").first.click()
    expect(guide_link("subscription")).to_have_count(1)
    if live:
        checked = compared = 0
        page.goto(f"{base}/insights/")
        months = page.locator('a[href*="/reports/"]').evaluate_all("a => [...new Set(a.map(x => x.getAttribute('href')))]")
        for href in months:
            page.goto(urljoin(base + "/", href))
            if not page.locator(".report-note").count():
                continue
            checked += 1
            text = page.locator(".report-note").inner_text()
            assert not page.evaluate(SPLIT_NUMBERS, ".report-note p"), href
            for name, value in re.findall(r"([가-힣]+구) 거래는 \d+월 [\d,]+건에서 ([\d,]+)건으로", text):
                row = page.locator(".data-row", has=page.get_by_role("link", name=name, exact=True))
                expect(row.locator("span").first).to_have_text(value.replace(",", "") + "건")
                compared += 1
        assert checked and compared >= checked, (checked, compared)
    context.close()
    print(f"{browser.browser_type.name} {viewport['width']}px 해설 글 검사 통과", flush=True)


def verify_unindexed(page, live):
    """색인에서 뺀 페이지도 링크를 따라가게 하고 쿠키 선택 안내를 유지한다."""
    expect(page.locator('meta[name="robots"]')).to_have_attribute("content", "noindex" if live else "noindex, nofollow")
    if live:
        expect(page.locator("[data-analytics-notice]")).to_have_count(1)
        assert page.locator('main a[href*="/apt/"], main a[href*="/auctions/"]').count()


def comparison_url(page, base):
    """노원구의 동 페이지에서 단지 비교로 가는 첫 링크를 찾는다."""
    page.goto(f"{base}/seoul/11350/")
    for town in page.locator(".neighborhood .guide-link").evaluate_all("(links) => links.map((link) => link.href)"):
        page.goto(town)
        links = page.locator('.guide-links a[href*="/compare/"]')
        if links.count():
            return links.first.evaluate("(link) => link.href")
    raise AssertionError("단지 비교 링크가 있는 동 페이지가 없습니다.")


def lease_only_path(page, base, live):
    """매매 기록 없이 전월세만 있고 첫 표의 계약이 20건을 넘는 단지 하나를 찾는다."""
    if not live:
        return "/apt/11710-rental/"
    urls = re.findall(r"<loc>[^<]*?(/apt/[^<]+)</loc>", page.request.get(f"{base}/sitemap-apt.xml").text())
    for path in urls[:1000]:
        html = page.request.get(base + path).text()
        count = re.search(r"data-summary[^>]*>([\d,]+)건", html)
        if "data-sales" not in html and count and int(count[1].replace(",", "")) > 20:
            return path
    raise AssertionError("매매 기록이 없고 계약이 20건을 넘는 단지를 찾지 못했습니다.")


def verify_leases(browser, base, viewport, live, screenshots):
    """전월세 계약은 HTML에 들어 있고, JavaScript가 실행되거나 자료 요청이 실패해도 같은 내용이 이어져야 한다."""
    def contracts(page):
        panel = page.locator("[data-panel]:visible")
        expect(panel).to_have_count(1)
        rows = panel.locator("tbody tr").evaluate_all("rows => rows.map(r => [...r.cells].map(c => c.textContent.trim()))")
        return panel, panel.locator("[data-summary]").inner_text(), rows

    static = browser.new_context(viewport=viewport, locale="ko-KR", java_script_enabled=False)
    page = static.new_page()
    path = lease_only_path(page, base, live)
    page.goto(base + path)
    panel, summary, rows = contracts(page)
    monthly = panel.get_attribute("data-panel") == "월세"
    assert re.match(r"[\d,]+건 · 보증금 중위값 .+원" + (" · 월세 중위값 [\\d,]+만원" if monthly else ""), summary), summary
    total = int(summary.split("건")[0].replace(",", ""))
    assert len(rows) == min(20, total), (summary, len(rows))
    cut = panel.locator("noscript p")  # JavaScript가 꺼진 화면에서만 요소로 존재한다.
    expect(cut).to_have_count(1 if total > 20 else 0)
    if total > 20:
        expect(cut).to_have_text("최근 계약 20건을 표시했습니다.")
        expect(cut).to_be_visible()
    assert all(len(row) == (5 if monthly else 4) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", row[0]) for row in rows), rows
    assert [row[0] for row in rows] == sorted((row[0] for row in rows), reverse=True)
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    # 사이트맵 수정일 계산은 이 형식의 수집 시각만 본문에서 제외한다.
    for checked_path in [path, "/auctions/", "/subscriptions/"]:
        html = page.request.get(base + checked_path).text()
        assert re.search(r"<time data-checked datetime=\"[^\"]+\">[^<]+</time>", html), checked_path
    static.close()

    context = browser.new_context(viewport=viewport, locale="ko-KR")
    context.set_default_timeout(8000)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/rent-data/**", lambda route: route.abort())
    page.goto(base + path)
    expect(page.locator("[data-panel]:visible [data-readout]")).to_contain_text("불러오지 못했습니다")
    assert contracts(page)[1:] == (summary, rows), "자료 요청이 실패하면 미리 넣은 계약이 남아야 합니다."
    page.unroute("**/rent-data/**")
    page.goto(base + path)
    expect(page.locator("[data-panel]:visible [data-legend]")).to_contain_text("월별")
    assert contracts(page)[1:] == (summary, rows), contracts(page)[1:]
    panel = page.locator("[data-panel]:visible")
    if total > 20:
        panel.locator("[data-next]").click()
        expect(panel.locator("tbody tr")).to_have_count(min(40, total))
    else:
        expect(panel.locator("[data-next]")).to_be_hidden()
    sizes = panel.locator("[data-size] option").evaluate_all("o => o.map(x => x.value)")
    other = next((size for size in sizes if size != panel.locator("[data-size]").input_value()), None)
    if other:
        panel.locator("[data-size]").select_option(other)
        expect(panel.locator("[data-summary]")).to_contain_text("보증금 중위값")
        assert panel.locator("tbody tr").count() >= 1
    if page.locator('[data-tab="월세"]').count():
        page.locator('[data-tab="월세"]').click()
        monthly_panel = page.locator('[data-panel="월세"]')
        expect(monthly_panel.locator("[data-summary]")).to_contain_text("월세 중위값")
        band = monthly_panel.locator("[data-deposit]")
        band.select_option("3")
        expect(monthly_panel.locator("[data-summary]")).to_have_text(re.compile("조건에 맞는 계약이 없습니다|보증금 중위값"))
        band.select_option("")
        expect(monthly_panel.locator("tbody tr").first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    if screenshots:
        page.goto(base + path)
        expect(page.locator("[data-panel]:visible [data-legend]")).to_contain_text("월별")
        page.screenshot(path=screenshots / f"leases-{viewport['width']}.png", full_page=True)
    assert not errors, errors
    context.close()
    print(f"{browser.browser_type.name} {viewport['width']}px 전월세 계약 검사 통과", flush=True)


def verify(browser, base, viewport, live, screenshots, site_url, comments):
    touch = viewport["width"] < 640
    context = browser.new_context(viewport=viewport, locale="ko-KR", has_touch=touch, is_mobile=touch)
    context.set_default_timeout(8000)
    analytics_requests = []
    def track(route):
        analytics_requests.append(route.request.url)
        route.fulfill(content_type="application/javascript", body="")
    context.route("https://www.googletagmanager.com/**", track)
    ads = []
    def block_ads(route):
        ads.append(route.request.url)
        route.abort()
    context.route("https://pagead2.googlesyndication.com/**", block_ads)
    comment_requests = []
    def mock_comments(route):
        url = urlsplit(route.request.url)
        if url.path == "/jread":
            comment_requests.append(parse_qs(url.query))
            if len(comment_requests) == 1:
                route.abort()
                return
            route.fulfill(content_type="application/javascript", body="document.querySelector('#HCB_comment_box').textContent = '댓글 양식 준비';")
        else:
            route.fulfill(content_type="text/css", body="")
    context.route("https://www.htmlcommentbox.com/**", mock_comments)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base)
    assert not comment_requests and not analytics_requests and not ads
    site = json.loads(page.locator('script[type="application/ld+json"]').text_content())
    assert site == {
        "@context": "https://schema.org",
        "@type": "WebSite",
        "name": "서울 아파트 차트",
        "alternateName": [urlsplit(site_url).hostname],
        "url": f"{site_url}/",
    }, site
    expect(page.locator('meta[property="og:site_name"]')).to_have_attribute("content", "서울 아파트 차트")
    expect(page.locator('meta[name="google-adsense-account"]')).to_have_count(1 if live else 0)
    expect(page.locator(".manual-ad,ins.adsbygoogle")).to_have_count(0)
    if live:
        seller = page.request.get(f"{base}/ads.txt").text().split(", ")[1]
        assert page.locator('meta[name="google-adsense-account"]').get_attribute("content")=="ca-"+seller
        assert page.evaluate("window.dataLayer[0][1] === 'default' && Object.values(window.dataLayer[0][2]).every(v=>v==='denied')")
        page.locator('[data-answer="deny"]').click()
        page.reload()
        expect(page.locator('[data-analytics-notice]')).to_be_hidden()
        assert not analytics_requests
    for section in ["서비스 소개", "출처와 계산 방법", "부동산 자료 읽는 법", "문의와 정정 요청", "개인정보처리방침 및 쿠키 설정"]:
        page.get_by_role("navigation",name="사이트 안내").get_by_role("link",name=section).click()
        expect(page.locator("main h1")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert not analytics_requests and not ads
    form = page.locator("[data-preferences]")
    form.locator("input[name=analytics]").check()
    form.get_by_role("button",name="설정 저장").click()
    expect(form.locator("output")).to_contain_text("저장했습니다")
    if live:
        expect(page.locator('script[src*="googletagmanager.com/gtm.js"]')).to_have_count(1)
        form.locator("input[name=analytics]").uncheck()
        with page.expect_navigation():
            form.get_by_role("button",name="설정 저장").click()
        assert len(analytics_requests)==1
        expect(page.locator('script[src*="googletagmanager.com/gtm.js"]')).to_have_count(0)
        page.evaluate("localStorage.removeItem('apt.analytics.v1')")
    page.goto(base)
    if live:
        if page.locator('[data-answer="selected"]').count():
            page.locator('[data-analytics-notice] [name=analytics]').check()
            page.locator('[data-answer="selected"]').click()
        else:
            page.locator('[data-answer="allow"]').click()
    expect(page.get_by_role("heading", level=1)).to_contain_text("서울 아파트")
    expect(page.locator("#districts li")).to_have_count(25)
    home_market = page.get_by_role("region", name="서울 아파트 시장 한눈에 보기")
    expect(home_market.locator(".home-activity li")).to_have_count(12)
    expect(home_market.get_by_role("link", name="단지별 3.3㎡당 가격과 거래량 순위 보기")).to_have_attribute(
        "href", urlsplit(base).path + "/insights/apartments/"
    )
    expect(home_market.get_by_role("link", name="서울 매매 지도")).to_have_attribute("href", urlsplit(base).path + "/insights/#district-map")
    expect(home_market.get_by_role("link", name="자치구 순위 보기")).to_have_attribute("href", urlsplit(base).path + "/insights/#district-ranking")
    expect(page.locator('script[src="https://www.googletagmanager.com/gtm.js?id=GTM-NRT3QJ8Z"]')).to_have_count(1 if live else 0)
    if live:
        assert page.evaluate("window.dataLayer.some(entry => entry.event === 'gtm.js')")
        assert page.evaluate("window.dataLayer[1][2]") == {"analytics_storage": "granted"}
        assert page.evaluate("window.dataLayer[0][2]") == {
            "analytics_storage": "denied", "ad_storage": "denied",
            "ad_user_data": "denied", "ad_personalization": "denied",
        }
    expect(page.locator(".demo")).to_have_count(0 if live else 1)
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), "홈에 가로 넘침"
    if screenshots:
        page.screenshot(path=screenshots / f"home-{viewport['width']}.png", full_page=True)

    search = page.get_by_role("searchbox", name="단지명, 법정동 또는 지번")
    search.fill("서울 아파트 실거래가")
    expect(page.get_by_role("status")).to_have_text("단지명이나 동 이름, 지번을 입력해 주세요.")
    search.fill("완전히없는단지")
    expect(page.get_by_role("status")).to_have_text("일치하는 단지나 공고가 없습니다.")
    search.fill("서울 송파구 헬리오 시티 아파트 실거래가" if live else "서울 예시 송파구 아파트 실거래가")
    result = page.locator("#search-results a").first
    expect(result).to_contain_text("송파구")
    if live:
        expect(result).to_contain_text("헬리오시티")
        search.fill("송파구 가락동 913")
        expect(result).to_contain_text("헬리오시티")
        expect(page.locator("#search-results")).not_to_contain_text("주성파크빌")
    search.press("ArrowDown")
    expect(result).to_be_focused()
    result.press("Enter")
    expect(page.locator("[data-chart] canvas").first).to_be_visible()
    expect_chart_panes(page, "초기 렌더링")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), "단지 페이지에 가로 넘침"
    trade_table = page.get_by_role("table", name="선택한 전용면적의 개별 거래")
    expect(trade_table).to_be_visible()
    canonical = page.locator('link[rel="canonical"]').get_attribute("href")
    assert canonical == urlsplit(site_url)._replace(path=urlsplit(page.url).path).geturl()
    comment_box = page.get_by_role("region", name="단지 댓글")
    expect(comment_box).to_have_count(1 if comments else 0)
    if comments:
        expect(comment_box.get_by_role("status")).to_have_count(1)
        if comment_box.evaluate("(panel) => panel.getBoundingClientRect().top > innerHeight + 256"):
            assert not comment_requests
        comment_box.scroll_into_view_if_needed()
        expect(comment_box.get_by_role("status")).to_contain_text("댓글을 불러오지 못했습니다.")
        retry = comment_box.get_by_role("button", name="다시 시도")
        retry.click()
        expect(comment_box.get_by_text("댓글 양식 준비")).to_be_visible()
        expect(retry).to_be_hidden()
        assert len(comment_requests) == 2 and comment_requests[0]["page"] == comment_requests[1]["page"]
        thread = comment_requests[1]["page"][0]
        apartment_path = urlsplit(page.url).path.split("/apt/")[-1]
        assert thread == f"https://apt.seorilabs.com/apt/{apartment_path}", thread
        options = int(comment_requests[0]["opts"][0])
        assert options & 256, "댓글 양식의 한국어 입력 안내가 꺼져 있습니다."
        assert options & (512 | 4096) == 0
        assert page.evaluate(
            """() => {
                const { name_label, content_label, add_image, submit } = window.hcb_user;
                return [name_label, content_label, add_image, submit];
            }"""
        ) == ["닉네임 (선택)", "이 단지에 대한 의견을 남겨 주세요", "사진 추가", "등록"]
    details = json.loads(page.locator("[data-apartment-data]").text_content())
    icon = page.locator('link[rel="icon"]')
    expect(icon).to_have_attribute("href", urlsplit(base).path + "/favicon.png")
    expect(icon).to_have_attribute("sizes", "48x48")
    icon_url = urljoin(page.url, icon.get_attribute("href"))
    icon_response = context.request.get(icon_url)
    assert icon_response.ok and icon_response.headers["content-type"] == "image/png"
    assert page.evaluate(
        """async (url) => {
            const icon = new Image();
            icon.src = url;
            await icon.decode();
            return [icon.naturalWidth, icon.naturalHeight];
        }""",
        icon_url,
    ) == [48, 48]
    default_area = details["defaultArea"]
    expect(page.get_by_label("전용면적", exact=True)).to_have_value(default_area)
    if screenshots:
        page.screenshot(path=screenshots / f"apartment-{viewport['width']}.png", full_page=True)

    page.get_by_role("button", name="5년").click()
    expect_chart_panes(page, "기간 전환")
    alternative = next(item for item in details["areas"] if item["area"] != default_area)
    page.get_by_label("전용면적", exact=True).select_option(alternative["area"])
    expect_chart_panes(page, "면적 전환")
    expect(page.locator("[data-area-metric]")).to_have_text(f"{alternative['area']}㎡")
    expect(page.locator("[data-period-count]")).to_have_text(f"{len(alternative['trades']):,}건")
    chosen = alternative["trades"][0]["date"][:7]
    page.get_by_label("계약월", exact=True).select_option(chosen)
    dates = trade_table.locator("tbody tr td:first-child").all_text_contents()
    expected_dates = [trade["date"] for trade in alternative["trades"] if trade["date"].startswith(chosen)]
    assert dates == expected_dates[:20]
    expect(page.locator("[data-chart-readout]")).to_contain_text(f"{len(expected_dates)}건")

    if len(alternative["trades"]) > 20:
        page.get_by_label("계약월", exact=True).select_option("")
        page.get_by_role("button", name="계약 내역 더 보기").click()
        expect(trade_table.locator("tbody tr")).to_have_count(min(40, len(alternative["trades"])))

    page.get_by_label("계약월", exact=True).select_option("")
    chart_canvas = page.locator("[data-chart] canvas").first
    chart_canvas.scroll_into_view_if_needed()
    box = chart_canvas.bounding_box()
    assert box and box["width"] > 120 and box["height"] > 70
    point = (box["x"] + box["width"] * .5, box["y"] + box["height"] * .4)
    if touch:
        page.touchscreen.tap(*point)
    else:
        page.mouse.click(*point)
    expect(page.get_by_label("계약월", exact=True)).not_to_have_value("")

    page.get_by_role("button", name="링크 복사").click()
    expect(page.locator("[data-share-status]")).to_contain_text("복사")
    assert parse_qs(urlsplit(page.url).fragment) == {"area": [alternative["area"]], "range": ["5y"]}
    other = context.new_page()
    other.goto(page.url)
    expect(other.get_by_label("전용면적", exact=True)).to_have_value(alternative["area"])
    expect(other.get_by_role("button", name="5년")).to_have_attribute("aria-pressed", "true")
    other.goto(f"{page.url.split('#')[0]}#area=unknown&range=unknown")
    expect(other.get_by_label("전용면적", exact=True)).to_have_value(default_area)
    expect(other.get_by_role("button", name="3년")).to_have_attribute("aria-pressed", "true")

    nojs = browser.new_context(java_script_enabled=False, viewport=viewport).new_page()
    nojs.goto(page.url.split("#")[0])
    expect(nojs.locator("[data-trades] tr").first).to_be_visible()
    expect(nojs.get_by_role("heading", name="매매 계약 내역")).to_be_visible()
    expect(nojs.get_by_role("table", name="면적별 최근 실거래가")).to_contain_text("3.3㎡당")
    assert nojs.evaluate("document.documentElement.scrollWidth === innerWidth")
    crumbs = json.loads(nojs.locator('script[type="application/ld+json"]').text_content())
    assert crumbs["@type"] == "BreadcrumbList"
    expect(nojs.locator('meta[property="og:site_name"]')).to_have_attribute("content", "서울 아파트 차트")
    assert [crumb["position"] for crumb in crumbs["itemListElement"]] == [1, 2, 3, 4]
    assert crumbs["itemListElement"][-1]["item"] == canonical
    assert crumbs["itemListElement"][-2]["name"] in nojs.title()
    if live:
        expect(nojs.locator('meta[name="robots"]')).to_have_count(0)
    else:
        expect(nojs.locator('meta[name="robots"]')).to_have_attribute("content", "noindex, nofollow")
    page.get_by_role("navigation", name="현재 위치").get_by_role("link", name="송파구").click()
    expect(page.get_by_role("heading", name="송파구 아파트 실거래가")).to_be_visible()
    assert page.request.get(f"{base}/apt/unknown/").status == 404
    robots = page.request.get(f"{base}/robots.txt").text()
    sitemap = ElementTree.fromstring(page.request.get(f"{base}/sitemap.xml").text())
    assert len(sitemap) >= 9 if live else len(sitemap) == 0
    assert (f"Sitemap: {site_url}/sitemap.xml" if live else "Disallow: /") in robots
    if live:
        ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
        sitemap_urls = set()
        for url in sitemap.iter(ns+"loc"):
            assert url.text.startswith(site_url+"/sitemap-")
            group = ElementTree.fromstring(page.request.get(url.text.replace(site_url, base)).text())
            for row in group:
                link = row.findtext(ns+"loc")
                assert row.findtext(ns+"lastmod") and link not in sitemap_urls
                sitemap_urls.add(link)
        assert len(sitemap_urls)>9000
        # 전용면적 상세, 단지 비교와 끝난 공매는 색인에서 빼고, 단지와 진행 중인 공매, 공매 목록은 남긴다.
        assert not [url for url in sitemap_urls if re.search(r"/apt/[^/]+/[^/]+/$", url)]
        assert not [url for url in sitemap_urls if "/compare/" in url]
        bids = re.findall(r'"href":"([^"]+)"[^}]*?"closed":(true|false)', page.request.get(f"{base}/auctions/").text().replace("&quot;", '"'))
        origin = site_url.removesuffix(urlsplit(site_url).path)
        closed = {origin + href for href, state in bids if state == "true"}
        opened = {origin + href for href, state in bids if state == "false"}
        assert len(closed) > 1000 and not closed & sitemap_urls and opened <= sitemap_urls, (len(closed), len(opened))
        assert f"{site_url}/auctions/" in sitemap_urls and any("/auctions/archive/" in url for url in sitemap_urls)
        apartments = [url for url in sitemap_urls if re.search(r"/apt/[^/]+/$", url)]
        assert len(apartments) > 9000, len(apartments)
        for url in [*list(opened)[:1], apartments[0]]:
            nojs.goto(url.replace(site_url, base))
            expect(nojs.locator('meta[name="robots"]')).to_have_count(0)
        assert {f"{site_url}/insights/", f"{site_url}/insights/apartments/", canonical} <= sitemap_urls
        assert {f"{site_url}/guides/"} | {f"{site_url}/guides/{slug}/" for slug in GUIDES} <= sitemap_urls
    nojs.goto(f"{base}/insights/apartments/")
    expect(nojs.get_by_role("heading", level=1)).to_have_text("서울 아파트 단지 순위")
    expect(nojs.locator(".apartment-ranking")).to_have_count(7)
    expect(nojs.locator("#volume .ranking-place").first).to_have_text("1위")
    if live:
        expect(nojs.locator("#unit-price .ranking-value strong").first).to_contain_text("만원")
    price_band = nojs.get_by_text("59㎡대 가격 순위", exact=True)
    price_band.click()
    expect(nojs.locator("#unit-price .apartment-ranking").nth(1)).to_have_attribute("open", "")
    assert nojs.evaluate("document.documentElement.scrollWidth === innerWidth")
    nojs.locator("#volume .ranking-rows a").first.click()
    expect(nojs.locator("[data-apartment]")).to_be_visible()
    nojs.goto(f"{base}/auctions/")
    nojs.locator("#archive a").last.click()
    nojs.locator(".discover .data-row a").first.click()
    expect(nojs.locator("[data-original]")).to_be_visible()
    verify_unindexed(nojs, live)
    nojs.goto(f"{base}/seoul/11110/")
    nojs.locator(".neighborhood .guide-link").first.click()
    expect(nojs.locator(".discover h1")).to_contain_text("실거래가")
    assert nojs.evaluate("document.documentElement.scrollWidth === innerWidth")
    nojs.locator('a[href*="/rankings/"]').first.click()
    expect(nojs.locator(".discover h1")).to_contain_text("가격 순위")
    assert nojs.evaluate("document.documentElement.scrollWidth === innerWidth")
    nojs.goto(comparison_url(nojs, base))
    expect(nojs.locator(".discover h1")).to_contain_text(" vs ")
    verify_unindexed(nojs, live)
    nojs.goto(f"{base}/insights/")
    nojs.locator('a[href*="/reports/"]').first.click()
    expect(nojs.locator(".discover .data-row")).to_have_count(25)
    nojs.goto(canonical.replace(site_url, base))
    expect(nojs.get_by_role("link", name="직거래와 해제 거래를 읽는 법")).to_have_attribute("href", urlsplit(base).path + "/guides/sales-price/")
    nojs.locator(".area-trade-summary a").first.click()
    expect(nojs.locator(".discover h1")).to_contain_text("㎡ 실거래가")
    verify_unindexed(nojs, live)
    assert nojs.evaluate("document.documentElement.scrollWidth === innerWidth")
    share = nojs.locator('meta[property="og:image"]').get_attribute("content")
    assert share.startswith(site_url+"/apt/") and page.request.get(share.replace(site_url,base)).status==200
    assert not ads
    if comments:
        settings = context.new_page()
        settings.goto(f"{base}/privacy/")
        settings.locator("input[name=comments]").uncheck()
        settings.get_by_role("button",name="설정 저장").click()
        expect(settings.locator("output")).to_contain_text("저장했습니다")
        before = len(comment_requests)
        settings.goto(canonical.replace(site_url, base))
        expect(settings.locator("[data-apartment-comments]")).to_contain_text("자동 불러오기가 꺼져")
        settings.locator("[data-apartment-comments]").scroll_into_view_if_needed()
        assert not settings.locator('script[src*="htmlcommentbox"]').count() and len(comment_requests)==before
        settings.close()
    verify_insights(context, base, live)
    page.goto(base)
    page.get_by_role("link", name="공매 지도와 낙찰 결과 보기").click()
    expect(page.locator("[data-area]")).to_have_count(25)
    expect(page.locator(".bid-bar")).to_have_count(12)
    page.wait_for_function("""() => !!document.querySelector('[data-area="11710"]')?.onkeydown""")
    page.locator('[data-area="11710"]').press("Enter")
    expect(page.locator("#bid-area")).to_have_value("11710")
    page.locator("#bid-reset").click()
    page.locator("#bid-stage").select_option("past")
    page.locator("#bid-query").fill("해당없음0000")
    expect(page.locator("#bid-count")).to_contain_text("없습니다")
    page.locator("#bid-query").fill("")
    first = page.locator("#bid-list a").first
    expect(first).to_be_visible()
    href = first.get_attribute("href")
    assert href.startswith(urlsplit(base).path + "/auctions/")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    first.click()
    expect(page.locator("[data-original]")).to_be_visible()
    assert page.locator("[data-original]").get_attribute("href").startswith("https://www.onbid.co.kr/")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.go_back()
    expect(page.locator("#bid-stage")).to_have_value("past")
    page.goto(base)
    page.locator("#apt-search").fill("공매 " + href.split("/")[-2])
    expect(page.locator("#search-results a").first).to_have_attribute("href", href)
    page.goto(f"{base}/subscriptions/")
    expect(page.locator("[data-phase]").first).to_be_visible()
    page.locator("#find-notice").fill("해당없음0000")
    expect(page.locator("#found")).to_contain_text("없습니다")
    page.locator("#find-notice").fill("")
    page.locator("[data-phase]").first.click()
    expect(page.locator("[data-official]")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.goto(f"{base}/insights/housing/")
    expect(page.get_by_role("heading", level=1)).to_contain_text("공용관리비")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.goto(canonical.replace(site_url, base) if live else f"{base}/apt/11710-rental/")
    page.get_by_role("button", name="링크 복사").click()
    expect(page.locator("[data-share-status]")).to_contain_text("복사")
    for kind in ["전세", "월세"]:
        page.locator(f'[data-tab="{kind}"]').click()
        expect(page.locator(f'[data-panel="{kind}"] tbody tr').first).to_be_visible()
        name, href = ("월세를 보증금과 함께 읽는 법", "/guides/rent/#monthly-rent") if kind == "월세" else ("신규 계약과 갱신 계약을 나눠 보는 법", "/guides/rent/")
        expect(page.locator(f'[data-panel="{kind}"]').get_by_role("link", name=name)).to_have_attribute("href", urlsplit(base).path + href)
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.locator('[data-tab="관리비"]').click()
    expect(page.get_by_role("heading", name="월별 공용관리비")).to_be_visible()
    assert not errors, errors
    nojs.context.close()
    context.close()
    print(f"{browser.browser_type.name} {viewport['width']}px 검색·차트·통계·예산·공유·색인 검사 통과", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--dir", type=Path, default=Path("dist"))
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--site-url", default="https://apt.seorilabs.com")
    parser.add_argument("--comments", action="store_true")
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    site_url = args.site_url.rstrip("/")
    site_path = urlsplit(site_url).path
    with mounted_files(args.dir, site_path) as directory:
        serve(directory, site_path, site_url, args)


@contextmanager
def mounted_files(dist, site_path):
    with TemporaryDirectory() as temp:
        directory = dist
        if site_path:
            directory = Path(temp)
            mount = directory / site_path.lstrip("/")
            mount.parent.mkdir(parents=True, exist_ok=True)
            mount.symlink_to(dist.resolve(), target_is_directory=True)
        yield directory


def serve(directory, site_path, site_url, args):
    handler = partial(StaticFiles, directory=directory)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as playwright:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}{site_path}"
        try:
            for kind, width, height in [("chromium", 1440, 950), ("webkit", 390, 844)]:
                with getattr(playwright, kind).launch() as browser:
                    verify(browser, base, {"width": width, "height": height}, args.live, args.screenshots, site_url, args.comments)
                    verify_guides(browser, base, {"width": width, "height": height}, args.live, site_url)
                    verify_leases(browser, base, {"width": width, "height": height}, args.live, args.screenshots)
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
