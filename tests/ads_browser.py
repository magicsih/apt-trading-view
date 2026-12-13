"""Exercise the public build locally without sending traffic to advertisers."""
import os
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from browser import StaticFiles, expect, sync_playwright


def paths():
    samples = {}
    for path in Path("dist/apt").glob("*/index.html"):
        samples["APARTMENT" if "data-ad-template" in path.read_text() else "small"] = "/" + str(path.parent.relative_to("dist")) + "/"
        if len(samples) == 2:
            break
    report = max(Path("dist/reports").glob("*/index.html")).parent.name
    return {"HOME": "/", "RANKING": "/insights/apartments/", "REPORT": f"/reports/{report}/",
            "APARTMENT": samples["APARTMENT"]}, samples["small"]


def verify(browser, base, width, pages, small):
    context = browser.new_context(viewport={"width": width, "height": 844})
    calls = []
    mode = "filled"

    def intercept(route):
        url = route.request.url
        if url.startswith(base + "/"):
            return route.continue_()
        if url.startswith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client="):
            calls.append(url)
            if mode != "blocked":
                return route.fulfill(content_type="application/javascript", body="""
                    window.adsbygoogle = { push() {
                        const unit = document.querySelector('ins.adsbygoogle');
                        unit.style.height = '90px';
                        unit.dataset.adStatus = '%s';
                    }};
                """ % mode)
        route.abort()

    context.route("**/*", intercept)
    page = context.new_page()
    page.goto(base + "/")
    assert not calls
    page.locator('[data-answer="deny"]').click()
    page.reload()
    expect(page.locator("[data-analytics-notice]")).to_be_hidden()
    assert not calls
    page.evaluate("localStorage.removeItem('apt.ads.v1')")
    page.reload()
    page.locator('[name=ads]').check()
    page.locator('[data-answer=selected]').click()
    for i, (name, path) in enumerate(pages.items(), 1):
        if i > 1:
            page.goto(base + path)
        unit = page.locator("ins.adsbygoogle")
        expect(unit).to_have_attribute("data-ad-status", "filled")
        expect(unit).to_have_attribute("data-ad-slot", os.environ["APT_AD_SLOT_" + name])
        expect(page.locator(".manual-ad span")).to_be_visible()
        assert len(calls) == i and calls[-1].endswith(unit.get_attribute("data-ad-client"))
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert page.evaluate("localStorage.getItem('apt.analytics.v1') === 'deny'")
        assert not page.locator('script[src*="googletagmanager"]').count()
    settings = context.new_page()
    for excluded in (small, "/about/", "/privacy/"):
        settings.goto(base + excluded)
        expect(settings.locator("template[data-ad-template], .manual-ad")).to_have_count(0)
    assert len(calls) == len(pages)
    settings.locator("[name=ads]").uncheck()
    with page.expect_navigation():
        settings.locator("[type=submit]").click()
    expect(page.locator(".manual-ad")).to_have_count(0)
    assert len(calls) == len(pages)
    settings.close()
    mode = "unfilled"
    page.evaluate("localStorage.setItem('apt.ads.v1', 'allow')")
    page.goto(base + "/")
    expect(page.locator("ins.adsbygoogle")).to_have_attribute("data-ad-status", mode)
    assert page.locator(".manual-ad").evaluate("e=>e.offsetHeight") == 0
    mode = "blocked"
    page.reload()
    expect(page.locator(".manual-ad")).to_have_count(0)
    assert len(calls) == len(pages) + 2
    context.close()


if __name__ == "__main__":
    if os.getenv("APT_ADS_ENABLED") != "1":
        assert "data-ad-template" not in Path("dist/index.html").read_text()
        assert 'name="ads"' not in Path("dist/privacy/index.html").read_text()
    else:
        pages, small = paths()
        with ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticFiles, directory="dist")) as server, sync_playwright() as pw:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                for kind, width in [(pw.chromium, 1440), (pw.webkit, 390)]:
                    with kind.launch() as browser:
                        verify(browser, f"http://127.0.0.1:{server.server_port}", width, pages, small)
            finally:
                server.shutdown()
