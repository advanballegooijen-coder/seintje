"""Verkenner: haalt openbare aanbiedingenpagina's op (zoals een bezoeker ze ziet) en bewaart ze,
zodat de ophalers op de echte opbouw van de pagina's kunnen worden geschreven.

Gebruik: python ingest/promotions/snapshot.py <uitvoermap>
"""
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

UA = "Mozilla/5.0 (compatible; SeintjeBot/0.1; +https://seintje-xi.vercel.app)"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "snapshots")
OUT.mkdir(parents=True, exist_ok=True)

PAGES = {
    "jumbo-overzicht": "https://www.jumbo.com/aanbiedingen/nu",
    "kruidvat-overzicht": "https://www.kruidvat.nl/aanbiedingen",
}


def save(name: str, page) -> str:
    html = page.content()
    (OUT / f"{name}.html").write_text(html, encoding="utf-8")
    # Ingebedde data (JSON-LD, Nuxt/Next-state) apart bewaren
    scripts = page.eval_on_selector_all(
        "script",
        "els => els.map(e => ({type: e.type, id: e.id, len: e.textContent.length, start: e.textContent.slice(0, 300)}))",
    )
    (OUT / f"{name}.scripts.json").write_text(json.dumps(scripts, indent=1, ensure_ascii=False), encoding="utf-8")
    links = page.eval_on_selector_all("a[href]", "els => els.map(e => e.getAttribute('href'))")
    (OUT / f"{name}.links.json").write_text(json.dumps(sorted(set(links)), indent=1), encoding="utf-8")
    return html


def main():
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(user_agent=UA, locale="nl-NL")
        page = ctx.new_page()
        for name, url in PAGES.items():
            try:
                resp = page.goto(url, wait_until="networkidle", timeout=60000)
                # cookiebanner wegklikken als die er is
                for label in ["Accepteren", "Alles accepteren", "Akkoord", "Accepteer"]:
                    btn = page.get_by_role("button", name=label)
                    if btn.count():
                        btn.first.click()
                        page.wait_for_timeout(1500)
                        break
                page.mouse.wheel(0, 20000)
                page.wait_for_timeout(3000)
                html = save(name, page)
                report[name] = {"status": resp.status if resp else None, "bytes": len(html), "title": page.title()}
            except Exception as e:  # noqa: BLE001
                report[name] = {"error": str(e)[:500]}
            time.sleep(3)

        # Drie Jumbo-detailpagina's
        links = []
        f = OUT / "jumbo-overzicht.links.json"
        if f.exists():
            links = [l for l in json.loads(f.read_text()) if re.match(r"^(https://www\.jumbo\.com)?/aanbiedingen/[^/]+/[^/]+$", l or "")]
        for i, href in enumerate(links[:3]):
            url = href if href.startswith("http") else "https://www.jumbo.com" + href
            try:
                resp = page.goto(url, wait_until="networkidle", timeout=60000)
                page.wait_for_timeout(2000)
                html = save(f"jumbo-detail-{i}", page)
                report[f"jumbo-detail-{i}"] = {"url": url, "status": resp.status if resp else None, "bytes": len(html)}
            except Exception as e:  # noqa: BLE001
                report[f"jumbo-detail-{i}"] = {"url": url, "error": str(e)[:500]}
            time.sleep(3)
        report["jumbo_offer_links"] = len(links)
        browser.close()
    (OUT / "report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
