"""رندر قالب‌های PSD به PDF واقعی (متن واقعی + فونت جاسازی‌شده).

مسیر کار:
  ۱) ساخت HTML با همان ماژول‌های JS که برنامهٔ وب استفاده می‌کند (منبع واحد).
  ۲) باز کردن HTML در Chromium (Playwright) با اندازهٔ دقیق صفحهٔ PSD.
  ۳) چاپ به PDF؛ Chromium فونت را زیرمجموعه‌سازی و در PDF جاسازی می‌کند و
     متن‌ها به‌صورت متن واقعی (قابل انتخاب/جست‌وجو) باقی می‌مانند.

هیچ وابستگی به Photoshop یا فونت نصب‌شده روی سیستم مقصد وجود ندارد.
"""

from __future__ import annotations

import functools
import http.server
import json
import socket
import threading
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]  # ریشهٔ مخزن برنامه
TEMPLATES_DIR = ROOT / "assets" / "psd" / "templates"
FONTS_DIR = ROOT / "assets" / "fonts"

DEFAULT_DPI = 300


# ─────────────────────────── سرور محلی ───────────────────────────


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args, **kwargs):  # noqa: D401 - ساکت نگه‌داشتن لاگ
        pass


def serve(root: Path) -> tuple[http.server.ThreadingHTTPServer, int]:
    """یک سرور ایستا برای بارگذاری ماژول‌های ES در Chromium."""
    handler = functools.partial(_QuietHandler, directory=str(root))
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


# ─────────────────────────── ساخت HTML ───────────────────────────


def load_template(template_id: str) -> dict[str, Any]:
    path = TEMPLATES_DIR / f"{template_id}.json"
    return json.loads(path.read_text(encoding="utf-8"))


A4_PT = (595.276, 841.89)


def page_size(template: dict[str, Any], dpi: int = DEFAULT_DPI) -> tuple[float, float]:
    """صفحهٔ خروجی همیشه A4 است (طرح PSD بدون تغییر نسبت داخل آن جا می‌شود)."""
    return A4_PT


PAGE_JS = r"""
import {{ buildDocument }} from '/src/pdf/psd/document.js';
import {{ fitWrappedText, avoidCollisions, applyLayerDuplicates }} from '/src/pdf/psd/renderer.js';
import {{ fontFacesFromBase, WEIGHT_FILES }} from '/src/pdf/psd/renderer.js';

const fontsCss = await fontFacesFromBase('/assets/fonts');

/* مرحلهٔ ۱ — فونت‌ها باید قبل از اندازه‌گیری متن بارگذاری شوند، وگرنه متریک‌ها
   از فونت جانشین می‌آید و جای‌گذاری متن با طراحی فرق می‌کند. */
document.open();
document.write(`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><style>${{fontsCss}}</style></head><body></body></html>`);
document.close();
await Promise.all(
  WEIGHT_FILES.map((def) => document.fonts.load(`${{def.weight}} 45px IRANSansX`))
);

await document.fonts.ready;

const templateIds = {template_ids};
const templates = {{}};
for (const id of templateIds) {{
  const res = await fetch(`/assets/psd/templates/${{id}}.json`);
  templates[id] = await res.json();
}}

/* مرحلهٔ ۲ — ساخت واقعی سند با متریک‌های درست */
const doc = buildDocument({{
  templates,
  data: {data_json},
  layersBase: '/assets/psd/layers',
  fontsCss,
  dpi: {dpi},
  designState: {design_state},
  staticEndPage: {static_end_page},
  edits: {edits_json}
}});

document.open();
document.write(doc.html);
document.close();

await document.fonts.ready;
await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => {{ img.onload = r; img.onerror = r; }}))));

fitWrappedText(document, doc.warnings);
applyLayerDuplicates(document, {edits_json});
avoidCollisions(document, doc.warnings);

window.__render = {{
  warnings: doc.warnings,
  reports: doc.reports,
  pages: doc.pages.length,
  size: {{ width: {width}, height: {height} }}
}};
"""


def build_html(
    template_ids: list[str],
    data: dict[str, Any],
    dpi: int = DEFAULT_DPI,
    out_path: Path | None = None,
    *,
    design_state: bool = False,
    edits: dict[str, Any] | None = None,
) -> dict[str, Any]:
    templates = {tid: load_template(tid) for tid in template_ids}
    primary = templates[template_ids[0]]
    width, height = page_size(primary, dpi)
    html = f"""<!doctype html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8" /><title>render</title></head>
<body>
<script type="module">
{PAGE_JS.format(
    template_ids=json.dumps(template_ids),
    data_json=json.dumps(data, ensure_ascii=False),
    dpi=dpi,
    width=width,
    height=height,
    design_state=json.dumps(bool(design_state)),
    static_end_page=json.dumps('/assets/templates/page_end.png'),
    edits_json=json.dumps(edits or None, ensure_ascii=False),
)}
</script>
</body>
</html>"""
    if out_path:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(html, encoding="utf-8")
    return {"html": html, "size": (width, height), "templates": list(templates)}


# ─────────────────────────── چاپ PDF ───────────────────────────


def render_pdf(
    template_ids: list[str],
    data: dict[str, Any],
    out_pdf: Path,
    *,
    dpi: int = DEFAULT_DPI,
    root: Path = ROOT,
    screenshot_dir: Path | None = None,
    html_out: Path | None = None,
    design_state: bool = False,
    edits: dict[str, Any] | None = None,
) -> dict[str, Any]:
    from playwright.sync_api import sync_playwright

    out_pdf = Path(out_pdf)
    out_pdf.parent.mkdir(parents=True, exist_ok=True)
    server, port = serve(root)
    try:
        staging_dir = Path(root) / "engine" / "out" / ".stage"
        staging_dir.mkdir(parents=True, exist_ok=True)
        staging = staging_dir / f"{out_pdf.stem}.html"
        info = build_html(template_ids, data, dpi, staging, design_state=design_state, edits=edits)
        width, height = info["size"]
        url = f"http://127.0.0.1:{port}/{staging.relative_to(root).as_posix()}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1200, "height": 1600}, device_scale_factor=1)
            errors: list[str] = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.on("console", lambda msg: errors.append(f"console:{msg.type}:{msg.text}") if msg.type == "error" else None)
            page.goto(url, wait_until="networkidle")
            page.wait_for_function("() => window.__render !== undefined", timeout=120000)
            page.emulate_media(media="print")
            page.wait_for_timeout(400)
            page.pdf(
                path=str(out_pdf),
                margin={"top": "0", "bottom": "0", "left": "0", "right": "0"},
                print_background=True,
                prefer_css_page_size=True,
            )
            meta = page.evaluate("() => window.__render")
            if screenshot_dir:
                screenshot_dir.mkdir(parents=True, exist_ok=True)
                pages = page.query_selector_all(".psd-page")
                for i, el in enumerate(pages):
                    el.screenshot(path=str(screenshot_dir / f"page-{i:02d}.png"))
            browser.close()
    finally:
        server.shutdown()

    staging.unlink(missing_ok=True)
    if html_out:
        html_out.parent.mkdir(parents=True, exist_ok=True)
        html_out.write_text(build_html(template_ids, data, dpi, design_state=design_state)["html"], encoding="utf-8")

    return {
        "pdf": str(out_pdf),
        "bytes": out_pdf.stat().st_size,
        "size_pt": [width, height],
        "pages": meta.get("pages") if meta else None,
        "warnings": (meta or {}).get("warnings", []),
        "reports": (meta or {}).get("reports", []),
        "page_errors": errors,
    }
