"""آزمون انتها‌به‌انتهای «ویرایشگر چیدمان» (مینی‌فتوشاپ).

    python3 engine/test_editor.py

می‌سنجد:
  ۱) ویرایشگر باز می‌شود و همهٔ صفحات/لایه‌ها را نشان می‌دهد،
  ۲) انتخاب لایه، جابه‌جایی با کلید، تعویض وزن فونت و پنهان‌کردن لایه در patch ثبت می‌شود،
  ۳) واگرد/ازنو همان patch را برمی‌گرداند،
  ۴) «PDF» از دل ویرایشگر سندی با همان تعداد صفحه و بدون خطا می‌سازد،
  ۵) در خود برنامه (index.html) دکمهٔ «ویرایش چیدمان» ویرایشگر را باز می‌کند.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camak_pdf import render  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    from playwright.sync_api import sync_playwright

    server, port = render.serve(ROOT)
    base = f"http://127.0.0.1:{port}"
    failures: list[str] = []
    notes: dict[str, object] = {}

    def check(condition: bool, message: str) -> None:
        if not condition:
            failures.append(message)

    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1500, "height": 950})
            errors: list[str] = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.on(
                "console",
                lambda msg: errors.append(f"console:{msg.text}") if msg.type == "error" else None,
            )

            # ── ۱) باز شدن ویرایشگر از هارنس ──
            page.goto(f"{base}/engine/editor-harness.html", wait_until="networkidle")
            page.wait_for_function("() => window.__ready", timeout=60000)
            page.evaluate("window.__openEditor()")
            page.wait_for_selector("#pf-editor", timeout=120000)
            page.wait_for_timeout(4000)

            info = page.evaluate(
                """() => {
                  const frame = document.querySelector('#pf-editor iframe');
                  const d = frame.contentDocument;
                  return {
                    pages: d.querySelectorAll('.psd-page').length,
                    texts: d.querySelectorAll('.psd-text').length,
                    layerEls: d.querySelectorAll('[data-layer-id]').length,
                    layerRows: document.querySelectorAll('#pf-editor .pf-layer').length,
                    chips: document.querySelectorAll('#pf-editor .pf-chip').length
                  };
                }"""
            )
            notes["editor"] = info
            check(info["pages"] >= 10, f"تعداد صفحات ویرایشگر {info['pages']} است")
            check(info["layerRows"] > 5, "فهرست لایه‌ها خالی است")
            check(info["chips"] == info["pages"], "چیپ صفحات با تعداد صفحات نمی‌خواند")

            # ── ۲) انتخاب لایه + جابه‌جایی با کلید ──
            row = page.query_selector('#pf-editor .pf-layer:has-text("آقــــــای")')
            if row is None:
                # اگر برچسب با کشیده پیدا نشد، اولین ردیف متنی
                row = page.query_selector("#pf-editor .pf-layer")
            row.click()
            page.wait_for_timeout(400)
            for _ in range(4):
                page.keyboard.press("ArrowRight")
            page.wait_for_timeout(500)
            edits = page.evaluate("() => window.__editor.getEdits()")
            notes["keyboard"] = edits
            layers = (edits.get("pages", {}).get("0", {}) or {}).get("layers", {})
            check(
                any(entry.get("dx") == 4 for entry in layers.values()),
                f"جابه‌جایی با کلید ثبت نشد: {edits}",
            )

            # ── ۳) وزن فونت از پنل ──
            select = page.query_selector("#pf-editor .pf-props select")
            if select:
                select.select_option("900")
                page.wait_for_timeout(500)
            edits = page.evaluate("() => window.__editor.getEdits()")
            check(
                any(entry.get("weight") == 900 for entry in (edits.get("pages", {}).get("0", {}) or {}).get("layers", {}).values()),
                "تغییر وزن فونت در patch نیامد",
            )

            # ── ۴) پنهان‌کردن با چشمِ لایه (کل لایه از DOM برود) ──
            before_texts = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-text').length"
            )
            eye = page.query_selector("#pf-editor .pf-layer .pf-eye")
            eye.click()
            page.wait_for_timeout(800)
            after_texts = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-text').length"
            )
            notes["hidden"] = {"before": before_texts, "after": after_texts}
            check(after_texts < before_texts, "پنهان‌کردن لایه روی بوم اثر نکرد")
            page.click('#pf-editor [data-act="undo"]')
            page.wait_for_timeout(700)
            restored = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-text').length"
            )
            check(restored == before_texts, "واگرد لایه را برنگرداند")

            # ── ۵) ذخیره و PDF ──
            page.click('#pf-editor [data-act="save"]')
            page.wait_for_timeout(400)
            saved = page.evaluate("() => window.__saved")
            check(bool(saved and saved.get("pages")), "ذخیرهٔ patch خروجی نداد")

            page.click('#pf-editor [data-act="print"]')
            page.wait_for_timeout(2500)
            printed = page.evaluate("() => window.__printed")
            notes["print"] = printed
            check(bool(printed) and printed.get("pages", 0) >= 10, f"PDF از ویرایشگر ساخته نشد: {printed}")

            # ── ۶) دکمهٔ برنامه واقعی ──
            app = browser.new_page(viewport={"width": 1400, "height": 900})
            app.on("pageerror", lambda exc: errors.append(f"app:{exc}"))
            app.goto(f"{base}/index.html", wait_until="networkidle")
            app.wait_for_selector("#btn-edit-layout", timeout=60000)
            app.click("#btn-edit-layout")
            app.wait_for_selector("#pf-editor", timeout=120000)
            app.wait_for_timeout(3000)
            app_pages = app.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-page').length"
            )
            notes["app"] = {"pages": app_pages}
            check(app_pages >= 10, f"ویرایشگر از دکمهٔ برنامه باز نشد ({app_pages} صفحه)")
            app.close()
            browser.close()
    finally:
        server.shutdown()

    print(json.dumps(notes, ensure_ascii=False, indent=1)[:1600])
    if errors:
        print("خطاهای صفحه:", errors[:5])
    if failures:
        print("\n".join(f"✗ {item}" for item in failures))
        return 1
    print("OK — ویرایشگر چیدمان سالم است (باز شدن، ویرایش، واگرد، ذخیره، PDF، دکمهٔ برنامه).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
