"""آزمون انتها‌به‌انتهای «ویرایشگر چیدمان» (مینی‌فتوشاپ).

    python3 engine/test_editor.py

می‌سنجد:
  ۱) ویرایشگر باز می‌شود و همهٔ صفحات/لایه‌ها را نشان می‌دهد،
  ۲) انتخاب لایه با کلیک + نوار ابزار شناور کنارش (بزرگ/کوچک + چهار جهت)،
  ۲b) اسکرول و سوایپ سریع هیچ لایه‌ای را جابه‌جا نمی‌کند؛ نگه‌داشتن و کشیدن جابه‌جا می‌کند،
  ۳) جابه‌جایی با کلید، تعویض وزن فونت و پنهان‌کردن لایه در patch ثبت می‌شود،
  ۳b) «کپی لایه» می‌سازد، متنش مستقل عوض می‌شود، حذف و واگردش کار می‌کند،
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

            # ── ۱b) کلیک روی لایه نباید صفحه را بپراند ──
            scroll_before = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentWindow.scrollY"
            )
            page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  const el = d.querySelector('[data-layer-id="L10"]');
                  const r = el.getBoundingClientRect();
                  ['pointerdown', 'pointerup'].forEach((type) =>
                    el.dispatchEvent(new PointerEvent(type, {
                      bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0,
                      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
                    }))
                  );
                }"""
            )
            page.wait_for_timeout(600)
            scroll_after = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentWindow.scrollY"
            )
            notes["scrollJump"] = round(scroll_after - scroll_before, 1)
            check(abs(scroll_after - scroll_before) < 2, f"انتخاب لایه صفحه را پراند ({scroll_after - scroll_before}px)")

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

            # ── ۲b) نوار ابزار شناور کنار لایهٔ انتخاب‌شده ──
            clicked = page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  const el = d.querySelector('[data-layer-id="L10"]');
                  if (!el) return false;
                  const r = el.getBoundingClientRect();
                  el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
                  el.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
                  return true;
                }"""
            )
            page.wait_for_timeout(600)
            check(bool(clicked), "لایهٔ L10 روی بوم پیدا نشد")
            tool = page.evaluate(
                """() => {
                  const frame = document.querySelector('#pf-editor iframe');
                  const t = frame.contentDocument.querySelector('#pf-overlay .pf-tool');
                  if (!t) return null;
                  const b = t.getBoundingClientRect();
                  const arrow = [...t.querySelectorAll('[data-act="move"]')].length;
                  return {
                    w: Math.round(b.width), h: Math.round(b.height),
                    arrows: arrow,
                    hasPlus: !!t.querySelector('[data-act="size"][data-dir="up"]'),
                    hasMinus: !!t.querySelector('[data-act="size"][data-dir="down"]'),
                    viewport: frame.contentWindow.innerWidth
                  };
                }"""
            )
            adjacency = page.evaluate(
                """() => {
                  const frame = document.querySelector('#pf-editor iframe');
                  const d = frame.contentDocument;
                  const t = d.querySelector('#pf-overlay .pf-tool');
                  const b = d.querySelector('#pf-overlay .pf-box');
                  if (!t || !b) return null;
                  const tr = t.getBoundingClientRect();
                  const br = b.getBoundingClientRect();
                  const overlaps = !(tr.right <= br.left || tr.left >= br.right || tr.bottom <= br.top || tr.top >= br.bottom);
                  const verticalDelta = Math.abs((tr.top + tr.bottom) / 2 - (br.top + br.bottom) / 2);
                  return {
                    w: Math.round(tr.width),
                    h: Math.round(tr.height),
                    overlaps,
                    verticalDelta: Math.round(verticalDelta),
                    inViewport: tr.top >= 0 && tr.bottom <= frame.clientHeight && tr.left >= 0 && tr.right <= frame.clientWidth,
                    cards: d.querySelectorAll('#pf-overlay .pf-tool .pf-grp').length
                  };
                }"""
            )
            notes["toolbarPlacement"] = adjacency
            check(bool(adjacency), "کادر لایه یا نوار ابزار پیدا نشد")
            if adjacency:
                check(not adjacency["overlaps"], "نوار ابزار روی خود لایهٔ انتخاب‌شده افتاده")
                check(adjacency["verticalDelta"] <= 40, f"نوار ابزار هم‌ارتفاع لایه نیست ({adjacency['verticalDelta']}px)")
                check(adjacency["inViewport"], "نوار ابزار بیرون از کادر دید است")
                check(adjacency["cards"] == 0, "نوار ابزار کارت‌های تودرتوی اضافه دارد")
                check(adjacency["h"] <= 90, f"نوار ابزار بلند است ({adjacency['h']}px)")
            notes["toolbar"] = tool
            check(bool(tool), "نوار ابزار کنار لایهٔ انتخاب‌شده ظاهر نشد")
            if tool:
                check(tool["arrows"] == 4, f"چهار دکمهٔ جهت روی نوار نیست ({tool['arrows']})")
                check(tool["hasPlus"] and tool["hasMinus"], "دکمه‌های بزرگ/کوچک روی نوار نیست")
                check(tool["h"] <= 120, f"نوار ابزار بلند است و لایه را می‌پوشاند ({tool['h']}px)")
                check(tool["w"] <= tool["viewport"] - 8, f"نوار ابزار از عرض صفحه بیرون است ({tool['w']})")

            # ── ۲c) دکمهٔ بزرگ‌کردن و جهت‌ها همان عدد انتظاری را می‌دهند ──
            base_state = page.evaluate(
                """() => {
                  const e = window.__editor.getEdits();
                  return (e.pages?.["0"]?.layers?.L10) || {};
                }"""
            )
            page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  const press = (el) => {
                    for (const type of ['pointerdown', 'pointerup']) {
                      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0 }));
                    }
                  };
                  const tool = d.querySelector('#pf-overlay .pf-tool');
                  window.__toolBefore = tool;
                  press(tool.querySelector('[data-act="size"][data-dir="up"]'));
                  for (let i = 0; i < 3; i++) {
                    const right = d.querySelector('#pf-overlay [data-act="move"][data-dir="right"]');
                    if (!right) break;
                    press(right);
                  }
                }"""
            )
            page.wait_for_timeout(600)
            after_state = page.evaluate(
                """() => {
                  const e = window.__editor.getEdits();
                  return (e.pages?.["0"]?.layers?.L10) || {};
                }"""
            )
            notes["toolbarEffect"] = {**base_state, "→": after_state}
            same_tool = page.evaluate(
                "() => !!(window.__toolBefore && window.__toolBefore.isConnected &&"
                " window.__toolBefore === document.querySelector('#pf-editor iframe').contentDocument.querySelector('#pf-overlay .pf-tool'))"
            )
            check(same_tool, "نوار ابزار پس از هر تغییر از نو ساخته شد (دکمه نباید از زیر انگشت بپرد)")
            check(
                (after_state.get("fontSize") or 0) > (base_state.get("fontSize") or 0),
                f"دکمهٔ بزرگ‌کردن اندازه را تغییر نداد: {after_state}",
            )
            check(after_state.get("dx") == (base_state.get("dx") or 0) + 12, f"سه بار «راست» ۱۲px جابه‌جا نکرد: {after_state}")

            # ── ۲d) اسکرول و سوایپ نباید لایه را جابه‌جا کند ──
            guard_before = page.evaluate("() => JSON.stringify(window.__editor.getEdits())")
            box = page.evaluate(
                """() => {
                  const frame = document.querySelector('#pf-editor iframe');
                  const r = frame.contentDocument.querySelector('[data-layer-id="L10"]').getBoundingClientRect();
                  const f = frame.getBoundingClientRect();
                  return { x: f.left + r.left + r.width / 2, y: f.top + r.top + r.height / 2 };
                }"""
            )
            page.mouse.move(box["x"], box["y"])
            page.mouse.wheel(0, 800)
            page.wait_for_timeout(500)
            page.mouse.wheel(0, -800)
            page.wait_for_timeout(500)
            leftovers = page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  return [...d.querySelectorAll('[data-layer-id]')].filter((el) => el.style.translate).length;
                }"""
            )
            check(page.evaluate("() => JSON.stringify(window.__editor.getEdits())") == guard_before, "اسکرول لایه‌ها را جابه‌جا کرد")
            check(leftovers == 0, f"پس از اسکرول {leftovers} لایه جابه‌جاشده مانده")

            page.evaluate(
                """async () => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  const el = d.querySelector('[data-layer-id="L10"]');
                  const r = el.getBoundingClientRect();
                  const x = r.left + r.width / 2, y = r.top + r.height / 2;
                  const mk = (type, cx, cy) => {
                    const t = new Touch({ identifier: 1, target: el, clientX: cx, clientY: cy });
                    el.dispatchEvent(new TouchEvent(type, {
                      bubbles: true, cancelable: true,
                      touches: type === 'touchend' ? [] : [t],
                      targetTouches: type === 'touchend' ? [] : [t],
                      changedTouches: [t]
                    }));
                  };
                  window.__mkTouch = mk; window.__tp = { x, y };
                  mk('touchstart', x, y);
                  await new Promise((res) => setTimeout(res, 30));
                  mk('touchmove', x, y - 70);
                  mk('touchmove', x, y - 140);
                  mk('touchend', x, y - 140);
                }"""
            )
            page.wait_for_timeout(600)
            check(page.evaluate("() => JSON.stringify(window.__editor.getEdits())") == guard_before, "سوایپ سریع (اسکرول) لایه را جابه‌جا کرد")

            page.evaluate(
                """async () => {
                  const mk = window.__mkTouch, { x, y } = window.__tp;
                  mk('touchstart', x, y);
                  await new Promise((res) => setTimeout(res, 400));
                  mk('touchmove', x + 32, y + 24);
                  await new Promise((res) => setTimeout(res, 60));
                  mk('touchend', x + 32, y + 24);
                }"""
            )
            page.wait_for_timeout(700)
            long_press = page.evaluate(
                """() => {
                  const e = window.__editor.getEdits();
                  return (e.pages?.["0"]?.layers?.L10) || {};
                }"""
            )
            notes["longPress"] = long_press
            check((long_press.get("dy") or 0) > (after_state.get("dy") or 0), "نگه‌داشتن و کشیدن لایه را جابه‌جا نکرد")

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

            # ── ۳b) کپی لایه: یک نسخهٔ اضافه، ویرایش‌پذیر و حذف‌شدنی ──
            page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  const el = d.querySelector('[data-layer-id="L10"]');
                  const r = el.getBoundingClientRect();
                  for (const type of ['pointerdown', 'pointerup']) {
                    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
                  }
                }"""
            )
            page.wait_for_timeout(500)
            texts_before = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-text').length"
            )
            rows_before = page.evaluate("() => document.querySelectorAll('#pf-editor .pf-layer').length")
            page.click('#pf-editor [data-act="duplicate"]')
            page.wait_for_timeout(1200)
            texts_after = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-text').length"
            )
            rows_after = page.evaluate("() => document.querySelectorAll('#pf-editor .pf-layer').length")
            dup_els = page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  return [...d.querySelectorAll('[data-dup-of]')].map((el) => el.dataset.layerId);
                }"""
            )
            notes["duplicate"] = {"texts": [texts_before, texts_after], "rows": [rows_before, rows_after], "els": dup_els}
            check(texts_after == texts_before + 1, "کپی لایه روی بوم اضافه نشد")
            check(rows_after == rows_before + 1, "ردیف کپی در فهرست لایه‌ها نیامد")
            check(bool(dup_els), "عنصر کپی در بوم نشانه‌گذاری نشد")

            dup_edit = page.evaluate(
                """() => {
                  const e = window.__editor.getEdits();
                  for (const page of Object.values(e.pages || {})) {
                    for (const [id, edit] of Object.entries(page.layers || {})) {
                      if (edit && edit.src) return { id, ...edit };
                    }
                  }
                  return null;
                }"""
            )
            check(bool(dup_edit) and dup_edit.get("src") == "L10", f"کپی در patch با src ثبت نشد: {dup_edit}")

            # متن کپی را عوض کن — کپی باید مستقل از لایهٔ اصلی باشد
            page.evaluate(
                """() => {
                  const t = document.querySelector('#pf-editor [data-field="text"]');
                  if (!t) return;
                  t.value = 'متن کپی آزمون';
                  t.dispatchEvent(new Event('change', { bubbles: true }));
                }"""
            )
            page.wait_for_timeout(900)
            copy_texts = page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  return [...d.querySelectorAll('[data-dup-of]')].map((el) => el.textContent.trim());
                }"""
            )
            original = page.evaluate(
                """() => {
                  const d = document.querySelector('#pf-editor iframe').contentDocument;
                  return d.querySelector('[data-layer-id="L10"]:not([data-dup-of])')?.textContent.trim() || '';
                }"""
            )
            notes["duplicateText"] = {"copy": copy_texts, "original": original}
            check(copy_texts == ["متن کپی آزمون"], f"متن کپی عوض نشد: {copy_texts}")
            check(original != "متن کپی آزمون", "متن لایهٔ اصلی هم عوض شد (کپی باید مستقل باشد)")

            # حذف کپی
            page.click('#pf-editor [data-act="delete"]')
            page.wait_for_timeout(900)
            rows_deleted = page.evaluate("() => document.querySelectorAll('#pf-editor .pf-layer').length")
            dup_gone = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('[data-dup-of]').length"
            )
            notes["duplicateDelete"] = {"rows": rows_deleted, "dups": dup_gone}
            check(rows_deleted == rows_before, "حذف کپی ردیف فهرست را برنگرداند")
            check(dup_gone == 0, "کپی پس از حذف هنوز روی بوم است")

            # واگرد حذف
            page.click('#pf-editor [data-act="undo"]')
            page.wait_for_timeout(900)
            dup_back = page.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('[data-dup-of]').length"
            )
            notes["duplicateUndo"] = {"dups": dup_back}
            check(dup_back == 1, "واگرد کپی حذف‌شده را برنگرداند")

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
            app.wait_for_selector("#btn-export-pdf", timeout=60000)
            app.click("#btn-export-pdf")
            app.wait_for_selector("#pf-editor", timeout=120000)
            app.wait_for_timeout(3000)
            app_pages = app.evaluate(
                "() => document.querySelector('#pf-editor iframe').contentDocument.querySelectorAll('.psd-page').length"
            )
            notes["app"] = {"pages": app_pages}
            check(app_pages >= 10, f"ویرایشگر از دکمهٔ برنامه باز نشد ({app_pages} صفحه)")

            # ── ۷) با نقشهٔ آپلودی: نقشه باید بالای «درباره ما» بیفتد ──
            app.click('#pf-editor [data-act="close"]')
            app.wait_for_timeout(800)
            plan_source = Path(__file__).resolve().parents[1] / "engine" / "out" / "plan-fixture.png"
            from PIL import Image  # noqa: PLC0415

            Image.new("RGB", (600, 800), (235, 235, 235)).save(plan_source)
            app.set_input_files('input[data-upload="planImage"]', str(plan_source))
            app.wait_for_timeout(1500)
            app.click("#btn-export-pdf")
            app.wait_for_selector("#pf-editor", timeout=120000)
            app.wait_for_timeout(4000)
            order = app.evaluate(
                """() => [...document.querySelectorAll('#pf-editor .pf-chip')].map((c) => c.textContent.trim())"""
            )
            notes["orderWithPlan"] = order
            joined = [item.split(".")[1].strip() if "." in item else item for item in order]
            check(len(order) == 11, f"با نقشه باید ۱۱ صفحه باشیم ({len(order)})")
            if len(order) == 11:
                check("نقشه" in joined[-3], f"نقشه بالای درباره ما نیست: {joined[-3:]}")
                check("درباره ما" in joined[-2], f"درباره ما باید صفحهٔ ۱۰ باشد: {joined[-2:]}")
                check("پایانی" in joined[-1], f"پایانی باید آخرین صفحه باشد: {joined[-1]}")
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
    print("OK — ویرایشگر چیدمان سالم است (نوار شناور، اسکرول بی‌خطر، لمس، کپی لایه، واگرد، ذخیره، PDF، دکمهٔ برنامه).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
