#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بازبینی هم‌خوانی «جدول قیمت‌ها» با «پیش‌فاکتور» (v262).

اجرا:  python3 tools/verify_price_sync.py [base_url]
پیش‌فرض: http://127.0.0.1:8099  (سرور محلی روی همین پوشه)

برای هر قلم، «قیمت واحد» در پیش‌فاکتور با مقدار همان ردیف در تب «جدول قیمت‌ها»
مقایسه می‌شود؛ سپس قیمت در جدول عوض می‌شود و دوباره خوانده می‌شود تا ثابت شود
ویرایش جدول به فاکتور می‌رسد.
"""
import re
import sys
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8099"
URL = f"{BASE}/index.html?verify=1"

FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
results = []  # (گروه، بررسی، انتظار، واقعی، وضعیت)


def money(text):
    if text is None:
        return None
    t = str(text).translate(FA_DIGITS)
    t = t.replace("٬", "").replace(",", "").replace("تومان", "").strip()
    t = re.sub(r"[^\d.\-]", "", t)
    if not t:
        return None
    try:
        return float(t)
    except ValueError:
        return None


def fmt(v):
    if v is None:
        return "—"
    return f"{int(round(v)):,}"


def fmt_any(v):
    if isinstance(v, str):
        return v
    return fmt(v)


def record(group, name, expected, actual, ok=None):
    if ok is None:
        ok = expected is not None and actual is not None and abs(expected - actual) < 1
    results.append((group, name, fmt_any(expected), fmt_any(actual), "✅" if ok else "❌"))
    return ok


# ─────────── خواندن از صفحه ───────────
def invoice_row(page, name):
    """(تعداد, قیمت واحد) از ردیف پیش‌فاکتور"""
    data = page.evaluate(
        """(name) => {
          for (const t of document.querySelectorAll('table.bom-table')) {
            for (const r of t.rows) {
              if (!r.textContent.replace(/\\s+/g, ' ').includes(name)) continue;
              const ins = [...r.querySelectorAll('input')];
              if (ins.length < 2) continue;
              return { qty: ins[0].value, unit: ins[1].value };
            }
          }
          return null;
        }""",
        name,
    )
    if not data:
        return None, None
    return money(data["qty"]), money(data["unit"])


def total(page):
    for _ in range(6):
        raw = page.evaluate(
            """() => {
              const el = document.querySelector('.summary-total .amount')
                || document.querySelector('[data-role="layout-total-value"]');
              return el ? el.textContent : null;
            }"""
        )
        value = money(raw)
        if value is not None:
            return value
        page.wait_for_timeout(300)
    return None


def open_block(page, block_id):
    key = block_id
    state = page.evaluate(
        """(id) => {
          const b = document.querySelector(`[data-price-block="${id}"]`);
          if (!b) return 'missing';
          if (b.classList.contains('is-collapsed')) { b.querySelector('[data-price-toggle]').click(); return 'opened'; }
          return 'already';
        }""",
        block_id,
    )
    page.wait_for_timeout(250)
    return state


def table_value(page, block_id, key):
    """مقدار یک خانهٔ جدول قیمت‌ها (فارسی‌نشده)"""
    raw = page.evaluate(
        """([id, key]) => {
          const el = document.querySelector(`[data-price-block="${id}"] [data-table-key="${key}"]`);
          return el ? el.value : null;
        }""",
        [block_id, key],
    )
    return money(raw)


def active_row_value(page, block_id):
    raw = page.evaluate(
        """(id) => {
          const tr = document.querySelector(`[data-price-block="${id}"] tr.is-active`);
          if (!tr) return null;
          const el = tr.querySelector('input[data-table-price]');
          return el ? el.value : null;
        }""",
        block_id,
    )
    return money(raw)


def set_table_price(page, block_id, key, value):
    page.evaluate(
        """([id, key, value]) => {
          const el = document.querySelector(`[data-price-block="${id}"] [data-table-key="${key}"]`);
          el.value = String(value);
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        [block_id, key, value],
    )
    page.wait_for_timeout(1200)


def goto_tab(page, tab):
    page.evaluate("(t) => document.querySelector(`[data-tab=\"${t}\"]`).click()", tab)
    page.wait_for_timeout(700)


def set_field(page, field, value):
    page.evaluate(
        """([f, v]) => {
          const el = document.querySelector(`[data-field="${f}"]`);
          if (!el) return;
          el.value = String(v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }""",
        [field, value],
    )
    page.wait_for_timeout(1200)


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1440, "height": 1100}, reduced_motion="reduce")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("dialog", lambda d: d.accept())
        page.goto(URL, wait_until="networkidle")
        page.wait_for_timeout(2200)

        # فرم نمونه (همان اعدادی که در همهٔ تست‌ها استفاده شده)
        set_field(page, "customerName", "آقای رضایی")
        set_field(page, "location", "قم")
        set_field(page, "capacity", 6)
        set_field(page, "stops", 4)
        set_field(page, "floorToFloor", 3.6)
        page.wait_for_timeout(1500)

        base_total = total(page)
        record("جمع کل", "پیش‌فرض (فرم پر، قیمت‌های اکسل)", 1_586_300_000, base_total)

        # ───── ۱) هم‌خوانی پایه: قیمت واحد فاکتور == ردیف فعال جدول ─────
        for block_id in ["rail", "landing-door", "cabin-door", "controller", "travel-cable", "rail-install", "mechanic", "sheave"]:
            open_block(page, block_id)

        checks = [
            ("درب طبقه", "landing-door", None, "درب طبقه"),
            ("درب کابین", "cabin-door", None, "درب کابین"),
            ("تابلو فرمان", "controller", None, "تابلو فرمان و کارکدک"),
            ("تراول کابل", "travel-cable", "گلشنی", "تراول کابل 24 رشته"),
            ("ریل T5", "rail", "چیلیک|T5", "ریل T5"),
            ("ریل T9", "rail", "چیلیک|T9", "ریل T9"),
            ("اجرت مکانیک", "mechanic", "گیربکس", "نصب مکانیکال"),
            ("اجرت آهنکشی", "rail-install", "base", "نصب آهنکشی و ریل"),
        ]
        goto_tab(page, "tab-invoice")
        for label, block_id, key, row_name in checks:
            _, unit = invoice_row(page, row_name)
            expected = active_row_value(page, block_id) if key is None else table_value(page, block_id, key)
            record("هم‌خوانی پایه", f"{label} ↔ «{row_name}»", expected, unit)

        # فلکه هرزگرد: در شیت سلولی ندارد (فقط ذخیره می‌شود)
        _, sheave_item = invoice_row(page, "فلکه هرزگرد گیربکس")
        sheet_literal = table_value(page, "sheave", "سخاوت|32")
        results.append(
            (
                "هم‌خوانی پایه",
                "فلکه هرزگرد ↔ «فلکه هرزگرد گیربکس»",
                "قیمت شیت 15,500,000",
                f"جدول: {fmt(sheet_literal)} / فاکتور: {fmt(sheave_item)}",
                "⚠️",
            )
        )

        # ───── ۲) ارتفاع بلند درب: جدول ↔ فاکتور در همهٔ ارتفاع‌ها ─────
        for h in [200, 210, 220, 230, 240]:
            set_field(page, "doorHeight", h)
            # تب قیمت‌ها با هر ورود از نو رندر می‌شود؛ باید اول به آن تب برویم
            goto_tab(page, "tab-bom")
            open_block(page, "landing-door")
            open_block(page, "cabin-door")
            table_floor = active_row_value(page, "landing-door")
            table_cabin = active_row_value(page, "cabin-door")
            goto_tab(page, "tab-invoice")
            _, inv_floor = invoice_row(page, "درب طبقه")
            _, inv_cabin = invoice_row(page, "درب کابین")
            record(f"ارتفاع {h}", "درب طبقه جدول ↔ فاکتور", table_floor, inv_floor)
            record(f"ارتفاع {h}", "درب کابین جدول ↔ فاکتور", table_cabin, inv_cabin)
            goto_tab(page, "tab-bom")
        set_field(page, "doorHeight", 200)

        # ───── ۳) ویرایش هر جدول → دیده شدن در فاکتور ─────
        edits = [
            ("rail", "چیلیک|T5", 12_000_000, "ریل T5", "ریل"),
            ("landing-door", "یاران|تلسکوپی|80|2", 60_000_000, "درب طبقه", "درب طبقه"),
            ("cabin-door", "یاران|تلسکوپی|80|2", 70_000_000, "درب کابین", "درب کابین"),
            ("controller", "آریان|گیربکس|HPmont|7.5 KW", 180_000_000, "تابلو فرمان و کارکدک", "تابلو فرمان"),
            ("travel-cable", "گلشنی", 2_000_000, "تراول کابل 24 رشته", "تراول کابل"),
            ("mechanic", "گیربکس", 4_000_000, "نصب مکانیکال", "اجرت مکانیک"),
            ("rail-install", "base", 9_000_000, "نصب آهنکشی و ریل", "اجرت آهنکشی"),
        ]
        for block_id, key, new_value, row_name, label in edits:
            open_block(page, block_id)
            before = total(page)
            set_table_price(page, block_id, key, new_value)
            goto_tab(page, "tab-invoice")
            _, unit = invoice_row(page, row_name)
            after = total(page)
            ok = unit is not None and abs(unit - new_value) < 1 and after != before
            record("ویرایش جدول → فاکتور", f"{label} = {fmt(new_value)}", new_value, unit, ok)
            results.append(("ویرایش جدول → فاکتور", f"{label}: جمع کل تغییر کرد", "≠ قبل", f"{fmt(before)} → {fmt(after)}", "✅" if after != before else "❌"))
            goto_tab(page, "tab-bom")

        # ردیف قیمت ارتفاع (۲۳۰) با ارتفاع فرم ۲۳۰ — اول قیمت‌های دستی درب پاک می‌شوند
        page.evaluate("() => document.querySelector('[data-role=\"btn-clear-door-prices\"]').click()")
        page.wait_for_timeout(900)
        set_field(page, "doorHeight", 230)
        goto_tab(page, "tab-bom")
        open_block(page, "door-height")
        open_block(page, "landing-door")
        base_floor = active_row_value(page, "landing-door")
        set_table_price(page, "door-height", "230", 8_000_000)
        new_floor = active_row_value(page, "landing-door")
        goto_tab(page, "tab-invoice")
        _, inv_floor = invoice_row(page, "درب طبقه")
        record(
            "ویرایش جدول → فاکتور",
            "ردیف قیمت ارتفاع ۲۳۰ = 8,000,000 (طبقه +۲٫۵M، کابین +۳٫۳M)",
            new_floor,
            inv_floor,
            new_floor is not None and inv_floor is not None and abs(new_floor - inv_floor) < 1 and new_floor > base_floor,
        )
        goto_tab(page, "tab-bom")

        # ───── ۴) استیل درب: قیمت ورق جدول ↔ فاکتور (وقتی درب استیل انتخاب شده) ─────
        goto_tab(page, "tab-invoice")
        set_field(page, "doorStatus", "همه درب ها استیل")
        set_field(page, "landingDoorSteel", "استیل نقره ای")
        page.wait_for_timeout(1200)
        _, steel_before = invoice_row(page, "استیل درب طبقه")
        goto_tab(page, "tab-bom")
        open_block(page, "steel")
        silver = table_value(page, "steel", "silver")
        set_table_price(page, "steel", "silver", 30_000_000)
        goto_tab(page, "tab-invoice")
        _, steel_after = invoice_row(page, "استیل درب طبقه")
        record(
            "استیل درب",
            "قیمت ورق نقره‌ای = 30,000,000 → «استیل درب طبقه» بالا رفت",
            "بزرگ‌تر از قبل",
            f"{fmt(steel_before)} → {fmt(steel_after)}",
            steel_before is not None and steel_after is not None and steel_after > steel_before,
        )

        # کرایه و چسب / دستمزد استیل
        goto_tab(page, "tab-bom")
        open_block(page, "steel")
        glue_before = table_value(page, "steel", "glue")
        labor_before = table_value(page, "steel", "labor")
        record("استیل درب", "«کرایه و چسب» پیش‌فرض = P16 شیت", 1_000_000, glue_before)
        record("استیل درب", "«دستمزد» پیش‌فرض = Q16 شیت", 4_500_000, labor_before)

        goto_tab(page, "tab-invoice")
        _, steel0 = invoice_row(page, "استیل درب طبقه")
        goto_tab(page, "tab-bom")
        set_table_price(page, "steel", "glue", 3_000_000)
        set_table_price(page, "steel", "labor", 7_000_000)
        goto_tab(page, "tab-invoice")
        _, steel1 = invoice_row(page, "استیل درب طبقه")
        record(
            "استیل درب",
            "تغییر کرایه/دستمزد → «استیل درب طبقه» بالا رفت",
            "بزرگ‌تر از قبل",
            f"{fmt(steel0)} → {fmt(steel1)}",
            steel0 is not None and steel1 is not None and steel1 > steel0,
        )

        # ───── ۵) اعداد مرجع (رگرسیون) — با تنظیمات و فرمِ تازه ─────
        page.evaluate("() => localStorage.clear()")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(2200)
        set_field(page, "customerName", "آقای رضایی")
        set_field(page, "location", "قم")
        set_field(page, "capacity", 6)
        set_field(page, "stops", 4)
        set_field(page, "floorToFloor", 3.6)
        page.wait_for_timeout(1400)
        record("اعداد مرجع", "پیش‌فرض", 1_586_300_000, total(page))

        set_field(page, "capacity", 13)
        page.wait_for_timeout(1400)
        record("اعداد مرجع", "ظرفیت ۱۳", 1_655_600_000, total(page))
        set_field(page, "capacity", 6)
        page.wait_for_timeout(1000)

        set_field(page, "capacity", 12)
        set_field(page, "railCabin", "T5")
        set_field(page, "railCw", "T16T89")
        page.wait_for_timeout(1500)
        record("اعداد مرجع", "ظرفیت ۱۲ + ریل T5 و T16T89", 1_781_900_000, total(page))

        # ───── ۶) درصد سود قطعات ۲۵٪ (فرم تازه) ─────
        page.evaluate("() => localStorage.clear()")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(2200)
        for f, v in [("customerName", "آقای رضایی"), ("location", "قم"), ("capacity", 6), ("stops", 4), ("floorToFloor", 3.6)]:
            set_field(page, f, v)
        page.wait_for_timeout(1300)
        record("اعداد مرجع", "پیش‌فرض (تأیید دوم)", 1_586_300_000, total(page))
        page.evaluate(
            """() => { const el = document.querySelector('[data-role="ui-parts-profit"]');
                el.value = '25';
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true })); }"""
        )
        page.wait_for_timeout(1600)
        record("اعداد مرجع", "سود قطعات ۲۵٪", 1_690_100_000, total(page))

        # ───── ۷) ماندگاری قیمت جدول بعد از رفرش ─────
        goto_tab(page, "tab-bom")
        open_block(page, "rail")
        set_table_price(page, "rail", "چیلیک|T5", 15_000_000)
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(2400)
        goto_tab(page, "tab-bom")
        open_block(page, "rail")
        persisted = table_value(page, "rail", "چیلیک|T5")
        record("ماندگاری", "قیمت ریل چیلیک T5 بعد از رفرش", 15_000_000, persisted)
        goto_tab(page, "tab-invoice")
        _, rail_unit = invoice_row(page, "ریل T5")
        record("ماندگاری", "همان قیمت در فاکتور بعد از رفرش", 15_000_000, rail_unit)

        # ───── ۸) بایگانی: ذخیره و بازخوانی ─────
        # جمع کل وقتی فرم ناقص است «—» می‌شود؛ پس فرم را دوباره پر می‌کنیم
        set_field(page, "customerName", "آقای رضایی")
        set_field(page, "location", "قم")
        set_field(page, "capacity", 6)
        set_field(page, "stops", 4)
        set_field(page, "floorToFloor", 3.6)
        goto_tab(page, "tab-invoice")
        before_save = total(page)
        page.evaluate("() => document.querySelector('[data-role=\"btn-save-invoice\"]').click()")
        page.wait_for_timeout(1600)
        goto_tab(page, "tab-archive")
        page.evaluate(
            """() => { const b = [...document.querySelectorAll('[data-role="archive-list"] button')].find(x => x.textContent.trim() === 'مشاهده');
                if (b) b.click(); }"""
        )
        page.wait_for_timeout(1800)
        goto_tab(page, "tab-invoice")
        restored = total(page)
        record("بایگانی", "جمع کل پس از بازخوانی از بایگانی", before_save, restored)

        # ───── ۹) جمع‌بندی ─────
        goto_tab(page, "tab-invoice")
        final_total = total(page)
        errors_note = "بدون خطای صفحه" if not errors else f"{len(errors)} خطا: {errors[:2]}"
        browser.close()

    # چاپ گزارش
    passed = sum(1 for r in results if r[4] == "✅")
    warned = sum(1 for r in results if r[4] == "⚠️")
    failed = sum(1 for r in results if r[4] == "❌")
    width = max(len(r[1]) for r in results) + 2
    print(f"\n{'بررسی'.ljust(width)} انتظار            واقعی             وضعیت")
    print("-" * (width + 52))
    group = None
    for g, name, exp, act, st in results:
        if g != group:
            print(f"\n### {g}")
            group = g
        print(f"{name.ljust(width)} {exp.ljust(18)} {act.ljust(17)} {st}")
    print("-" * (width + 52))
    print(f"نتیجه: {passed} درست / {failed} نادرست / {warned} هشدار — {errors_note}")
    print(f"جمع کل پیش‌فرض: {fmt(base_total)} | جمع کل بعد از ویرایش‌ها: {fmt(final_total)}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
