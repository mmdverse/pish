"""آزمون مسیر مرورگری خروجی PDF (همان چیزی که دکمهٔ «خروجی PDF» برنامه اجرا می‌کند).

    python3 engine/test_browser_export.py

بررسی می‌کند: تعداد صفحات، متن واقعی بودن گره‌ها، بارگذاری فونت IRANSansX،
تصاویر لایه‌ها و بی‌خطا بودن اجرا.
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
    failures: list[str] = []
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1300, "height": 900})
            errors: list[str] = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.on(
                "console",
                lambda msg: errors.append(f"console:{msg.text}") if msg.type == "error" else None,
            )
            page.goto(f"http://127.0.0.1:{port}/.qa-harness.html", wait_until="networkidle")
            page.wait_for_function("() => window.__qaReady !== undefined", timeout=60000)
            result = page.evaluate("() => window.__qaReady.then(r => r)")
            browser.close()
    finally:
        server.shutdown()

    print(json.dumps({k: v for k, v in result.items() if k != "reports"}, ensure_ascii=False, indent=1))

    if errors:
        failures.append(f"خطای صفحه: {errors[:3]}")
    # ۹ صفحه: قالب‌های ۰..۷ + ۱۰ (صفحهٔ نقشه فقط وقتی تصویری آپلود شده باشد)
    if result["pages"] not in (9, 10):
        failures.append(f"تعداد صفحات نامنتظر: {result['pages']}")
    if result["textNodes"] < 40:
        failures.append(f"گرهٔ متنی слишком کم: {result['textNodes']}")
    if result["fontStatus"] != "loaded":
        failures.append(f"فونت بارگذاری نشد: {result['fontStatus']}")
    if result["fontFamily"] and "IRANSansX" not in result["fontFamily"]:
        failures.append(f"فونت متن IRANSansX نیست: {result['fontFamily']}")
    if not result["sample"]:
        failures.append("هیچ متنی رندر نشد")
    with_errors = [r for r in result["reports"] if r.get("missingFields") or r.get("unresolvedVariants")]
    if with_errors:
        failures.append(f"گزارش ناقص: {with_errors[:2]}")

    if failures:
        print("FAILED")
        for item in failures:
            print(" -", item)
        return 1
    print("OK — مسیر مرورگری سالم است")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
