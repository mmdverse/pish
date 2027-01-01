"""آزمون‌های موتور PDF از روی PSD.

اجرا:  python3 -m pytest engine/tests -q

هر آزمون یا مستقل از رندر است (استخراج، داده، اتصال) یا خروجی واقعی PDF را
بازمی‌کند و متن/فونت/مختصات را می‌سنجد. هیچ عددی برای «قبول شدن» نرم نشده است.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
ENGINE = ROOT / "engine"
TEMPLATES = ROOT / "assets" / "psd" / "templates"
FIXTURE_DATA = ENGINE / "data" / "sample_invoice.json"
TEMPLATE_IDS = ["0", "1", "2", "3", "4", "5", "6", "7", "10"]

sys.path.insert(0, str(ENGINE))


@pytest.fixture(scope="session")
def data() -> dict:
    return json.loads(FIXTURE_DATA.read_text(encoding="utf-8"))


def walk_leaves(nodes):
    for node in nodes:
        if node.get("children"):
            yield from walk_leaves(node["children"])
        else:
            yield node


# ─────────────────────────── ساختار استخراج‌شده ───────────────────────────


@pytest.mark.parametrize("template_id", TEMPLATE_IDS)
def test_template_structure(template_id: str):
    template = json.loads((TEMPLATES / f"{template_id}.json").read_text(encoding="utf-8"))
    doc_info = template["document"]
    assert doc_info["widthPx"] > 2000 and doc_info["heightPx"] > 2000
    # PSD خودش DPI ندارد (مستندشده در گزارش)؛ نسبت صفحه باید A4 باشد.
    ratio = doc_info["heightPx"] / doc_info["widthPx"]
    assert abs(ratio - (297 / 210)) < 0.02, ratio
    leaves = list(walk_leaves(template["layers"]))
    assert leaves, "قالب بدون لایه"
    for leaf in leaves:
        box = leaf.get("bbox")
        assert isinstance(box, list) and len(box) == 4, leaf.get("path")
        assert box[2] >= box[0] and box[3] >= box[1], leaf.get("path")


@pytest.mark.parametrize("template_id", TEMPLATE_IDS)
def test_text_layers_have_full_typography(template_id: str):
    template = json.loads((TEMPLATES / f"{template_id}.json").read_text(encoding="utf-8"))
    text_leaves = [leaf for leaf in walk_leaves(template["layers"]) if leaf.get("text")]
    assert text_leaves, "قالب بدون لایهٔ متنی"
    for leaf in text_leaves:
        text = leaf["text"]
        assert text["lines"], leaf["path"]
        non_empty = [line for line in text["lines"] if line["runs"]]
        assert non_empty, f"{leaf['path']}: هیچ خطی ران ندارد"
        for line in non_empty:
            for run in line["runs"]:
                style = run["style"]
                assert style["font"], leaf["path"]
                assert style["size"] > 0, leaf["path"]
                assert isinstance(style["cssColor"], str) and style["cssColor"].startswith("#")


def test_assets_exist_for_every_graphic():
    for template_id in TEMPLATE_IDS:
        template = json.loads((TEMPLATES / f"{template_id}.json").read_text(encoding="utf-8"))
        for leaf in walk_leaves(template["layers"]):
            if leaf.get("text"):
                continue
            asset = leaf.get("asset")
            if not asset:
                continue
            path = ROOT / "assets" / "psd" / "layers" / template_id / asset
            assert path.exists(), f"{leaf['path']} → {path}"


# ─────────────────────────── اتصال داده ───────────────────────────


def test_bindings_resolve_without_missing_fields():
    data = json.loads(FIXTURE_DATA.read_text(encoding="utf-8"))
    script = """
      const fs = require('node:fs');
      (async () => {
        const { buildPlan } = await import('./src/pdf/psd/plan.js');
        const { bindingFor } = await import('./src/pdf/psd/bindings.js');
        const data = JSON.parse(fs.readFileSync(process.env.DATA_PATH, 'utf8'));
        const ids = JSON.parse(process.env.IDS);
        const out = {};
        for (const id of ids) {
          const t = JSON.parse(fs.readFileSync(`assets/psd/templates/${id}.json`, 'utf8'));
          const p = buildPlan(t, bindingFor(id), data);
          out[id] = {
            fields: p.report.appliedFields.length,
            missing: p.report.missingFields,
            unresolved: p.report.unresolvedVariants,
            unmatched: p.report.unmatchedRules
          };
        }
        console.log(JSON.stringify(out));
      })();
    """
    env = {
        "DATA_PATH": str(FIXTURE_DATA),
        "IDS": json.dumps(TEMPLATE_IDS),
        "PATH": "/usr/local/bin:/usr/bin:/bin",
    }
    proc = subprocess.run(
        ["node", "-e", script], cwd=ROOT, capture_output=True, text=True, env=env, check=True
    )
    report = json.loads(proc.stdout.strip().splitlines()[-1])
    assert report["0"]["fields"] == 3, "صفحهٔ جلد: نام کارفرما/پروژه/تاریخ باید پر شوند"
    assert report["1"]["fields"] >= 1, "قیمت پیشنهادی صفحهٔ مشخصات باید پر شود"
    for template_id, item in report.items():
        assert item["missing"] == [], f"قالب {template_id}: فیلد پیدا نشد → {item['missing']}"
        assert item["unresolved"] == [], f"قالب {template_id}: واریانت حل‌نشده → {item['unresolved']}"


# ─────────────────────────── خروجی واقعی PDF ───────────────────────────


@pytest.fixture(scope="session")
def rendered_pdf(tmp_path_factory) -> Path:
    from camak_pdf import render

    out = tmp_path_factory.mktemp("pdf") / "invoice.pdf"
    data = json.loads(FIXTURE_DATA.read_text(encoding="utf-8"))
    info = render.render_pdf(TEMPLATE_IDS, data, out)
    assert info["page_errors"] == [], info["page_errors"]
    return out


def test_pdf_has_real_text(rendered_pdf: Path):
    import pymupdf

    doc = pymupdf.open(str(rendered_pdf))
    # ۸ قالب پیش‌فاکتور + درباره ما (۱۰) + صفحهٔ پایانی ثابت (END)
    assert doc.page_count == len(TEMPLATE_IDS) + 1
    total = sum(len(page.get_text().strip()) for page in doc)
    assert total > 2000, f"متن واقعی بسیار کم: {total} نویسه"
    # همهٔ صفحه‌ها به‌جز صفحهٔ پایانیِ ثابت باید متن واقعی داشته باشند
    for index, page in enumerate(doc[:-1]):
        assert len(page.get_text().strip()) > 20, f"صفحهٔ {index} متن ندارد"
    end_page = doc[-1]
    assert end_page.get_images(), "صفحهٔ پایانی تصویر ندارد"
    doc.close()


def test_pdf_fonts_are_embedded(rendered_pdf: Path):
    from camak_pdf import qa

    fonts = qa.embedded_fonts(rendered_pdf)
    assert fonts, "هیچ فونتی در PDF نیست"
    names = " ".join(f["basefont"] for f in fonts)
    assert "IRANSansX" in names, names
    assert all(f["embedded"] for f in fonts), fonts


def test_pdf_page_size_is_a4(rendered_pdf: Path):
    import pymupdf

    doc = pymupdf.open(str(rendered_pdf))
    for page in doc:
        width, height = page.rect.width, page.rect.height
        assert abs(width - 595.276) < 1.5, width
        assert abs(height - 841.89) < 1.5, height
    doc.close()


def test_invoice_values_reach_the_pdf(rendered_pdf: Path, data: dict):
    import pymupdf

    doc = pymupdf.open(str(rendered_pdf))
    page = doc[1]  # صفحهٔ مشخصات
    # ترتیب متن استخراج‌شده بصری/معکوس است؛ پس فقط حضور ارقام و کلمات را می‌سنجیم.
    text = page.get_text()
    for needle in ["کاربری", "ظرفیت", "توقف", "سرعت"]:
        assert needle in text, needle
    assert data["totalText"].split()[0].replace(",", "")[:3] in text.replace(",", "")
    doc.close()


def test_text_geometry_matches_psd(rendered_pdf: Path):
    """انحراف هر خط متن از باند جوهر PSD (در ۳۰۰dpi) باید زیر ۸ پیکسل باشد."""
    from camak_pdf import qa
    import pymupdf
    from PIL import Image

    template = json.loads((TEMPLATES / "4.json").read_text(encoding="utf-8"))
    doc = pymupdf.open(str(rendered_pdf))
    page_index = TEMPLATE_IDS.index("4")
    pix = doc[page_index].get_pixmap(matrix=pymupdf.Matrix(300 / 72, 300 / 72), alpha=False)
    render_img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    reference = Image.open(ENGINE / "qa" / "reference" / "4.png").convert("RGB")
    report = qa.band_shift_report(render_img, reference, template, visible_ids=None)
    checked = [line for line in report["lines"] if line.get("ok") and line.get("visible")]
    assert len(checked) >= 15, len(checked)
    worst = max(max(abs(l["dLeft"]), abs(l["dRight"])) for l in checked)
    worst_y = max(max(abs(l["dTop"]), abs(l["dBottom"])) for l in checked)
    assert worst <= 8, f"بیشترین انحراف افقی {worst}px"
    assert worst_y <= 8, f"بیشترین انحراف عمودی {worst_y}px"


def test_every_psd_font_is_mapped_and_available():
    """هر فونت داخل PSD یا فایل رسمی دارد یا نگاشت صریح (بدون جانشینی خاموش)."""
    script = """
      const fs = require('node:fs');
      (async () => {
        const { WEIGHT_MAP } = await import('./src/pdf/psd/renderer.js');
        const ids = JSON.parse(process.env.IDS);
        const fonts = new Set();
        for (const id of ids) {
          const t = JSON.parse(fs.readFileSync(`assets/psd/templates/${id}.json`, 'utf8'));
          (t.fonts || []).forEach((f) => fonts.add(f));
        }
        const out = [...fonts].map((name) => {
          const def = WEIGHT_MAP[name];
          return {
            name,
            mapped: Boolean(def),
            exact: def ? Boolean(def.exact) : false,
            weight: def ? def.weight : null,
            file: def && def.exact ? `assets/fonts/${name}.ttf` : null
          };
        });
        console.log(JSON.stringify(out));
      })();
    """
    env = {"IDS": json.dumps(TEMPLATE_IDS), "PATH": "/usr/local/bin:/usr/bin:/bin"}
    proc = subprocess.run(
        ["node", "-e", script], cwd=ROOT, capture_output=True, text=True, env=env, check=True
    )
    rows = json.loads(proc.stdout.strip().splitlines()[-1])
    assert rows, "فهرست فونت قالب‌ها خالی است"
    missing_files = []
    unmapped = []
    for row in rows:
        if not row["mapped"]:
            unmapped.append(row["name"])
        if row["file"] and not (ROOT / row["file"]).exists():
            missing_files.append(row["file"])
    assert not unmapped, f"فونت نگاشت‌نشده: {unmapped}"
    assert not missing_files, f"فایل فونت غایب: {missing_files}"


def test_pdf_embeds_every_weight_used(rendered_pdf: Path):
    """هر وزنی که در متن PDF دیده می‌شود، باید زیرمجموعهٔ خودش جاسازی شده باشد."""
    import pymupdf

    doc = pymupdf.open(str(rendered_pdf))
    used = set()
    for page in doc:
        for font in page.get_fonts(full=True):
            base = font[3]
            if "IRANSansX" in base:
                used.add(base.split("+")[-1])
    doc.close()
    expected = {
        "IRANSansX-Regular",
        "IRANSansX-Medium",
        "IRANSansX-DemiBold",
        "IRANSansX-Bold",
        "IRANSansX-Black",
    }
    assert expected.issubset(used), f"وزن‌های جاسازی‌نشده: {sorted(expected - used)}"



@pytest.fixture(scope="session")
def rendered_pdf_with_uploads(tmp_path_factory) -> Path:
    """همان سند، این بار با نقشه و «تصاویر آپلودی رنگی» تا حضورشان قابل‌سنجش باشد."""
    from camak_pdf import render
    import base64
    import io

    from PIL import Image

    tmp = tmp_path_factory.mktemp("uploads")
    magenta = io.BytesIO()
    Image.new("RGB", (240, 320), (255, 0, 255)).save(magenta, format="PNG")
    url = "data:image/png;base64," + base64.b64encode(magenta.getvalue()).decode()

    data = json.loads(FIXTURE_DATA.read_text(encoding="utf-8"))
    data.update(planImage=url, panelImage=url, cabinImage=url)
    out = tmp / "invoice-uploads.pdf"
    info = render.render_pdf(TEMPLATE_IDS, data, out)
    assert info["page_errors"] == [], info["page_errors"]
    return out


def test_pages_order_and_static_end_page(rendered_pdf: Path, rendered_pdf_with_uploads: Path):
    """۱۰ صفحه بدون نقشه، ۱۱ صفحه با نقشه؛ درباره ما (۱۰) پیش از END ثابت."""
    import pymupdf

    base = pymupdf.open(str(rendered_pdf))
    assert base.page_count == len(TEMPLATE_IDS) + 1, base.page_count  # ۰..۷ + ۱۰ + END
    assert base[-1].get_images(), "صفحهٔ پایانی (END) باید تصویر ثابت داشته باشد"
    base.close()

    full = pymupdf.open(str(rendered_pdf_with_uploads))
    assert full.page_count == len(TEMPLATE_IDS) + 2, full.page_count  # + نقشه
    # صفحهٔ نهم (index 8) = نقشه: صفحه‌ای که فقط یک تصویر تمام‌صفحه دارد و متن ندارد
    plan_page = full[8]
    assert plan_page.get_images(), "صفحهٔ نقشه تصویر ندارد"
    assert len(plan_page.get_text().strip()) < 5, "صفحهٔ نقشه نباید متن طرح داشته باشد"
    assert full[-2].get_text().strip(), "صفحهٔ درباره ما باید متن واقعی داشته باشد"
    assert full[-1].get_images(), "آخرین صفحه باید صفحهٔ ثابت END باشد"
    full.close()


def test_uploaded_images_land_in_the_document(rendered_pdf_with_uploads: Path):
    """تصویر آپلودی باید واقعاً در جای خودش (صفحهٔ ۵ و ۶) دیده شود."""
    import numpy as np
    import pymupdf
    from PIL import Image

    # کادر جای‌گاه تصاویر در مختصات طرح (هم‌ارز UPLOAD_SLOTS)
    # در سند، صفحات ۰..۷ به‌ترتیب قالب‌های ۰..۷ هستند ⇒ شاخص صفحه = شمارهٔ قالب
    slots = {5: (598, 467, 1160, 2424), 6: (612, 554, 1824, 2376)}
    doc = pymupdf.open(str(rendered_pdf_with_uploads))
    for page_index, box in slots.items():
        pix = doc[page_index].get_pixmap(matrix=pymupdf.Matrix(300 / 72, 300 / 72), alpha=False)
        image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        scale = image.width / 2480
        crop = np.asarray(
            image.crop(tuple(int(v * scale) for v in box)), dtype=np.int16
        )
        magenta = (crop[:, :, 0] > 200) & (crop[:, :, 1] < 60) & (crop[:, :, 2] > 200)
        share = float(magenta.mean())
        assert share > 0.10, f"صفحهٔ {page_index + 1}: تصویر آپلودی دیده نمی‌شود (سهم {share:.2f})"
    doc.close()


# ─────────────────── ویرایش دستی چیدمان (patch) ───────────────────


@pytest.fixture(scope="session")
def rendered_pdf_with_edits(tmp_path_factory, data: dict) -> Path:
    """همان دادهٔ نمونه، اما با یک patch دستی: جابه‌جایی نام مشتری و یک متن دستی."""
    from camak_pdf import render  # noqa: PLC0415

    out = tmp_path_factory.mktemp("edits") / "edits.pdf"
    edits = {
        "version": 1,
        "pages": {
            "0": {
                "layers": {
                    "L10": {"dy": 300, "fontSize": 120, "weight": 900},  # نام مشتری
                    "L9": {"text": "پروژهٔ دستی", "align": "left"},  # متن جایگزین دستی
                    "L6": {"hidden": True},  # برچسب «پروژه:» پنهان
                }
            }
        },
    }
    render.render_pdf(list(TEMPLATE_IDS), data, out, edits=edits)
    return out


@pytest.fixture(scope="module")
def rendered_pdf_with_duplicate(tmp_path_factory, data: dict) -> Path:
    """یک «کپی لایه» از مقدار تاریخ در صفحهٔ ۱ (با متن و جابه‌جایی مخصوص خودش)."""
    from camak_pdf import render  # noqa: PLC0415

    out = tmp_path_factory.mktemp("dup") / "dup.pdf"
    edits = {
        "version": 1,
        "pages": {
            "0": {
                "layers": {
                    "L8~1": {"src": "L8", "dy": 300, "text": "کپی دستی تاریخ", "weight": 900},
                }
            }
        },
    }
    render.render_pdf(list(TEMPLATE_IDS), data, out, edits=edits)
    return out


def test_layout_edits_duplicate_layer_appears_once_more(rendered_pdf: Path, rendered_pdf_with_duplicate: Path):
    """کپی لایه باید در PDF همان‌جا رندر شود که در ویرایشگر دیده می‌شود."""
    import pymupdf  # noqa: PLC0415

    with pymupdf.open(rendered_pdf) as a, pymupdf.open(rendered_pdf_with_duplicate) as b:
        assert b.page_count == a.page_count, "کپی لایه نباید صفحه اضافه کند"
        base, edited = a[0].get_text(), b[0].get_text()

    assert "کپی" in edited and "دستی" in edited, "متن کپی در PDF نیامد"
    assert "کپی" not in base, "کپی نباید در نسخهٔ بدون ویرایش باشد"
    # مقدار اصلی فرم هم سر جای خودش می‌ماند (کپی، جایگزین نیست)
    assert len(edited) > len(base), "کپی باید متن را اضافه کند، نه جایگزین آن شود"


def _slot_images(template_id: str, payload: dict) -> dict:
    """شمارش عکس‌های داخل «کادر عکس» همان صفحه در DOM واقعیِ رندر."""
    from playwright.sync_api import sync_playwright  # noqa: PLC0415

    from camak_pdf import render  # noqa: PLC0415

    server, port = render.serve(ROOT)
    try:
        staging = ENGINE / "out" / ".stage" / f"slot-{template_id}.html"
        render.build_html([template_id], payload, out_path=staging)
        url = f"http://127.0.0.1:{port}/engine/out/.stage/slot-{template_id}.html"
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1200, "height": 1600})
            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => window.__render !== undefined", timeout=120000)
            result = page.evaluate(
                """(tid) => {
                  const pg = document.querySelector(`.psd-page[data-template="${tid}"]`);
                  if (!pg) return null;
                  const slot = {5: [598, 467, 1753, 2424], 6: [612, 554, 1824, 2376]}[tid];
                  const pr = pg.getBoundingClientRect();
                  const k = pr.width / Number(pg.dataset.designWidth);
                  const [x0, y0, x1, y1] = [
                    pr.left + slot[0] * k, pr.top + slot[1] * k,
                    pr.left + slot[2] * k, pr.top + slot[3] * k
                  ];
                  const pageArea = pr.width * pr.height;
                  const slotArea = Math.max(1, (x1 - x0) * (y1 - y0));
                  // «داخل کادر» یعنی دست‌کم ۶۰٪ خودش (یا کادر) هم‌پوشان باشد —
                  // پس‌زمینه و گرافیک لبه، که فقط گوشه‌شان به کادر می‌خورد، حساب نمی‌شود
                  const inside = (el) => {
                    const r = el.getBoundingClientRect();
                    if (r.width * r.height > pageArea * 0.85) return false;
                    const ix = Math.max(0, Math.min(r.right, x1) - Math.max(r.left, x0));
                    const iy = Math.max(0, Math.min(r.bottom, y1) - Math.max(r.top, y0));
                    const inter = ix * iy;
                    return inter / Math.min(r.width * r.height, slotArea) >= 0.6;
                  };
                  return {
                    design: [...pg.querySelectorAll("img.psd-layer")].filter(inside).length,
                    uploads: [...pg.querySelectorAll("img.psd-upload")].filter(inside).length
                  };
                }""",
                template_id,
            )
            browser.close()
            return result or {"design": -1, "uploads": -1}
    finally:
        server.shutdown()


@pytest.mark.parametrize("template_id", ["5", "6"])
def test_photo_slot_is_empty_without_upload(template_id: str, data: dict):
    """بی‌عکس، عکس‌های طراحی داخل کادر نباید روی هم بریزند؛ کادر خالی می‌ماند."""
    counts = _slot_images(template_id, data)
    assert counts["design"] == 0, f"قالب {template_id}: بی‌عکس {counts['design']} عکس طراحی در کادر است"
    assert counts["uploads"] == 0

    with_photo = dict(data)
    with_photo["panelImage"] = "data:image/png;base64,AAA"
    with_photo["cabinImage"] = "data:image/png;base64,AAA"
    counts = _slot_images(template_id, with_photo)
    assert counts["design"] == 0, f"قالب {template_id}: عکس طراحی روی عکس آپلودی مانده"
    assert counts["uploads"] == 1, f"قالب {template_id}: عکس آپلودی در کادر نیامد"


def _span_box(pdf_path: Path, needle: str) -> list[float] | None:
    import pymupdf  # noqa: PLC0415

    with pymupdf.open(pdf_path) as doc:
        for block in doc[0].get_text("dict")["blocks"]:
            for line in block.get("lines", []):
                for span in line.get("spans", []):
                    if needle in span["text"]:
                        return list(span["bbox"])
    return None


def test_cover_values_start_on_one_vertical_line(rendered_pdf: Path):
    """نام مشتری، نام پروژه و تاریخ باید از یک خط عمودی شروع شوند (صفحهٔ مشخصات)."""
    name = _span_box(rendered_pdf, "شاکری")
    project = _span_box(rendered_pdf, "الغدیر")
    date = _span_box(rendered_pdf, "آذر")
    assert name and project and date, "مقدارهای صفحهٔ اول در PDF پیدا نشدند"

    lefts = [round(name[0], 1), round(project[0], 1), round(date[0], 1)]
    assert max(lefts) - min(lefts) <= 1.5, f"ستون عمودی صفحهٔ اول به‌هم است: {lefts}"

    # برچسب‌ها هم باید یک ستون جدا و هم‌راستا بسازند
    labels = [b for b in (_span_box(rendered_pdf, "تـــاریخ"), _span_box(rendered_pdf, "پــــروژه")) if b]
    assert labels and abs(labels[0][0] - labels[1][0]) <= 1.5, "برچسب‌های صفحهٔ اول هم‌تراز نیستند"


def _span_y(pdf_path: Path, needle: str) -> float | None:
    import pymupdf  # noqa: PLC0415

    with pymupdf.open(pdf_path) as doc:
        for page in doc:
            for block in page.get_text("dict")["blocks"]:
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        if needle in span["text"]:
                            return span["bbox"][1]
    return None


def test_layout_edits_move_text_and_keep_page_count(rendered_pdf: Path, rendered_pdf_with_edits: Path):
    import pymupdf  # noqa: PLC0415

    with pymupdf.open(rendered_pdf) as a, pymupdf.open(rendered_pdf_with_edits) as b:
        assert b.page_count == a.page_count, "ویرایش دستی نباید تعداد صفحات را عوض کند"
        assert (b[0].rect.width, b[0].rect.height) == (a[0].rect.width, a[0].rect.height)

    before = _span_y(rendered_pdf, "شاکری")
    after = _span_y(rendered_pdf_with_edits, "شاکری")
    assert before is not None and after is not None
    # ۳۰۰ پیکسل سند ≈ ۷۲ پوینت پایین‌تر
    assert after - before > 40, f"متن جابه‌جا نشد (before={before}, after={after})"


def test_layout_edits_manual_text_and_hidden_layer(rendered_pdf: Path, rendered_pdf_with_edits: Path):
    """متن استخراج‌شدهٔ PDF به ترتیب بصری (bidi) است؛ پس کلمه‌به‌کلمه سنجیده می‌شود."""
    import pymupdf  # noqa: PLC0415

    page_base = pymupdf.open(rendered_pdf)[0].get_text()
    page_edit = pymupdf.open(rendered_pdf_with_edits)[0].get_text()

    assert "دستی" in page_edit, "متن دستی در PDF نیامد"
    assert "الغدیر" in page_base and "الغدیر" not in page_edit, "مقدار فرم باید با متن دستی جایگزین شود"

    # لایهٔ پنهان‌شده: برچسب «پــــــروژه:» کشیده‌هایش (U+0640) باید کمتر شده باشد
    tatweel = "\u0640"
    assert page_base.count(tatweel) - page_edit.count(tatweel) >= 4, "لایهٔ پنهان‌شده هنوز در PDF هست"


def test_layout_edits_do_not_touch_other_pages(rendered_pdf: Path, rendered_pdf_with_edits: Path):
    import pymupdf  # noqa: PLC0415

    with pymupdf.open(rendered_pdf) as a, pymupdf.open(rendered_pdf_with_edits) as b:
        # صفحهٔ ۲ (اندیس ۱) ویرایش نشده است ⇒ متنش باید یکسان باشد
        assert a[1].get_text().strip() == b[1].get_text().strip()
        # صفحهٔ END ثابت است
        assert a[a.page_count - 1].get_text().strip() == b[b.page_count - 1].get_text().strip()
