"""کنترل کیفیت یک قالب: رندر PDF → مقایسه با مرجع PSD → گزارش انحراف هر خط متن.

استفاده:
    python3 qa_run.py 4
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image as PILImage

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camak_pdf import qa, render  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
REF_DIR = HERE / "qa" / "reference"


def main(template_id: str) -> int:
    data = json.loads((HERE / "data" / "sample_invoice.json").read_text(encoding="utf-8"))
    pdf_path = OUT / f"t{template_id}.pdf"
    info = render.render_pdf([template_id], data, pdf_path, screenshot_dir=OUT / f"shots{template_id}")
    template = render.load_template(template_id)

    report = (info.get("reports") or [{}])[0]
    visible_ids = set(report.get("visibleIds") or [])

    render_img = qa.rasterize(pdf_path, 0, dpi=300)
    reference = PILImage.open(REF_DIR / f"{template_id}.png").convert("RGB")
    visual = qa.compare(render_img, reference)
    bands = qa.band_shift_report(render_img, reference, template, visible_ids)
    fonts = qa.embedded_fonts(pdf_path)

    for i, region in enumerate(visual.regions[:4]):
        qa.side_by_side(render_img, reference, region.box, OUT / f"diff-{template_id}-{i}.png")

    bad = sorted(
        [l for l in bands["lines"] if l.get("ok") and l.get("visible")],
        key=lambda l: max(abs(l["dx_px"]), abs(l["dy_px"])),
        reverse=True,
    )[:10]

    payload = {
        "template": template_id,
        "visual": visual.to_dict(),
        "bands": {k: v for k, v in bands.items() if k != "lines"},
        "fonts": fonts,
        "pages": info["pages"],
        "pageErrors": info["page_errors"],
        "warnings": info["warnings"][:20],
        "worstLines": bad,
        "allLines": bands["lines"],
        "renderReport": {k: v for k, v in report.items() if k != "visibleIds"},
    }
    qa.save_json(OUT / f"qa-{template_id}.json", payload)

    print(json.dumps({k: payload[k] for k in ("template", "visual", "bands", "fonts", "pages", "pageErrors")}, ensure_ascii=False, indent=1))
    print("--- بدترین خطوط (پیکسل سند ۳۰۰dpi) ---")
    for line in bad:
        print(f"dx={line['dx_px']:>7} dy={line['dy_px']:>7} dw={line['dwidth_px']:>7}  {line['path'][:38]:40} {line['text'][:34]!r}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else "4"))
