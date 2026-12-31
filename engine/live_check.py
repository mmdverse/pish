"""آزمون مسیر منتشرشده (Netlify): همان ماژول‌های واقعی سایت، بدون شبیه‌سازی.

    python3 engine/live_check.py [--url https://pishfactor.netlify.app]

بررسی می‌کند:
  ۱) نسخهٔ سرو‌شده `?v=<نسخهٔ index.html>` باشد،
  ۲) `buildDocument` سایت با دادهٔ نمونه ۱۱ صفحه بسازد (۸ قالب + نقشه + ۱۰ + END)،
  ۳) تصویر آپلودی در قالب ۵/۶ واقعاً به‌صورت `<img class="psd-upload">` در سند باشد،
  ۴) صفحهٔ END ثابت و در جای خود باشد و `.psd-page` همه A4 باشند.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from pathlib import Path

BASE = "https://pishfactor.netlify.app"


def fetch(url: str) -> str:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read().decode("utf-8", "replace")


def main(argv: list[str]) -> int:
    base = BASE
    if "--url" in argv:
        base = argv[argv.index("--url") + 1]
    base = base.rstrip("/")

    failures: list[str] = []
    index_html = fetch(f"{base}/index.html")
    versions = set(re.findall(r"\?v=(\d+)", index_html))
    print(f"نسخهٔ سرو‌شده: {sorted(versions)}")
    if not versions:
        failures.append("هیچ ?v= در index.html نیست (کش‌شکنی از کار افتاده).")

    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 900})
        errors: list[str] = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on(
            "console",
            lambda msg: errors.append(f"console:{msg.text}") if msg.type == "error" else None,
        )

        # ویرایشگر چیدمان روی نسخهٔ منتشرشده (دکمهٔ واقعی برنامه)
        page.goto(f"{base}/index.html", wait_until="networkidle")
        page.wait_for_selector("#btn-edit-layout", timeout=60000)
        page.click("#btn-edit-layout")
        page.wait_for_selector("#pf-editor", timeout=120000)
        page.wait_for_timeout(5000)
        editor = page.evaluate(
            """() => {
              const f = document.querySelector('#pf-editor iframe');
              const d = f.contentDocument;
              return {
                pages: d.querySelectorAll('.psd-page').length,
                rows: document.querySelectorAll('#pf-editor .pf-layer').length,
                boxes: d.querySelectorAll('[data-layer-id]').length
              };
            }"""
        )
        print(f"ویرایشگر چیدمان: {editor}")
        if editor["pages"] < 10:
            failures.append(f"ویرایشگر {editor['pages']} صفحه نشان داد.")
        if editor["rows"] < 5:
            failures.append("فهرست لایه‌های ویرایشگر خالی است.")
        page.close()

        page = browser.new_page(viewport={"width": 1200, "height": 900})
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on(
            "console",
            lambda msg: errors.append(f"console:{msg.text}") if msg.type == "error" else None,
        )
        page.goto(f"{base}/index.html", wait_until="networkidle")

        result = page.evaluate(
            """async (v) => {
              const q = v ? `?v=${v}` : '';
              const [{ buildDocument }, { fitWrappedText }, { fontFacesFromBase }] = await Promise.all([
                import(`/src/pdf/psd/document.js${q}`),
                import(`/src/pdf/psd/renderer.js${q}`),
                import(`/src/pdf/psd/renderer.js${q}`)
              ]);
              const ids = ['0','1','2','3','4','5','6','7','10'];
              const templates = {};
              for (const id of ids) {
                templates[id] = await (await fetch(`/assets/psd/templates/${id}.json`)).json();
              }
              const data = await (await fetch('/engine/data/sample_invoice.json')).json();
              data.planImage = '/assets/templates/page_9.png';
              data.panelImage = '/assets/psd/layers/5/o001.png';
              data.cabinImage = '/assets/psd/layers/6/o001.png';

              const fontsCss = await fontFacesFromBase('/assets/fonts');
              document.open();
              document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>${fontsCss}</style></head><body></body></html>`);
              document.close();
              await document.fonts.ready;

              const doc = buildDocument({
                templates, data, layersBase: '/assets/psd/layers', fontsCss,
                include: [...ids, 'plan', 'end'], staticEndPage: '/assets/templates/page_end.png'
              });
              document.open();
              document.write(doc.html);
              document.close();
              await document.fonts.ready;
              await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; }))));
              fitWrappedText(document, doc.warnings);

              const pages = [...document.querySelectorAll('.psd-page')];
              const sizes = pages.map((p) => Math.round(p.getBoundingClientRect().width / (96 / 25.4)) + 'x' + Math.round(p.getBoundingClientRect().height / (96 / 25.4)));
              return {
                pages: pages.length,
                sizes: [...new Set(sizes)],
                texts: document.querySelectorAll('.psd-text').length,
                images: document.querySelectorAll('.psd-layer').length,
                uploads: document.querySelectorAll('.psd-upload').length,
                uploadParents: [...new Set([...document.querySelectorAll('.psd-upload')].map((el) => el.closest('.psd-page').dataset.template))],
                lastPage: (() => {
                  const last = pages[pages.length - 1];
                  return { src: last.querySelector('img')?.getAttribute('src') || '', texts: last.querySelectorAll('.psd-text').length };
                })(),
                planPage: (() => {
                  const p = pages[pages.length - 2];
                  return { src: p.querySelector('img')?.getAttribute('src') || '', texts: p.querySelectorAll('.psd-text').length };
                })(),
                warnings: doc.warnings.filter((w) => typeof w === 'string' || w.message).length,
                fonts: [...document.fonts].map((f) => `${f.weight}`).slice(0, 12)
              };
            }""",
            max(versions) if versions else "",
        )
        browser.close()

    print(json.dumps({**result, "errors": errors[:5]}, ensure_ascii=False, indent=1))

    if result["pages"] != 11:
        failures.append(f"تعداد صفحات {result['pages']} است، باید ۱۱ باشد.")
    if result["sizes"] != ["210x297"]:
        failures.append(f"اندازهٔ صفحات A4 نیست: {result['sizes']}")
    if sorted(result["uploadParents"]) != ["5", "6"]:
        failures.append(f"تصویر آپلودی در قالب‌های {result['uploadParents']} است.")
    if "/page_end.png" not in result["lastPage"]["src"]:
        failures.append("صفحهٔ آخر END ثابت نیست.")
    if result["lastPage"]["texts"]:
        failures.append("صفحهٔ END متن متنی دارد (باید تصویر ثابت باشد).")
    if "/page_9.png" not in result["planPage"]["src"]:
        failures.append("صفحهٔ نقشه، تصویر آپلودی نیست.")
    if errors:
        failures.append(f"خطای اجرا: {errors[:3]}")

    if failures:
        print("\n".join(f"✗ {f}" for f in failures))
        return 1
    print("OK — نسخهٔ منتشرشده سالم است: ۱۱ صفحه، A4، آپلودها و END در جای خود.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
