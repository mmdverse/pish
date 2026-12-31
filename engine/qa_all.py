"""کنترل کیفیت همهٔ قالب‌ها: رندر تک‌تک + مقایسه با مرجع PSD.

    python3 qa_all.py [4 0 1 ...]
"""

from __future__ import annotations

import json
import subprocess
import sys
import traceback
from pathlib import Path

from PIL import Image as PILImage

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camak_pdf import qa, render  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
REF_DIR = HERE / "qa" / "reference"
# تصویر مرجع هم‌وضعیت: از خود PSD با رعایت پنهان‌بودنِ گروه‌ها ساخته می‌شود.
REFSTATE_DIR = HERE / "qa" / "refstate"
ALL = ["0", "1", "2", "3", "4", "5", "6", "7", "10"]
# مقایسهٔ هندسی باید با «وضعیت ذخیره‌شدهٔ خود PSD» انجام شود، نه با دادهٔ نمونه؛
# وگرنه واریانت‌های انتخاب‌شده با تصویر مرجع یکی نیستند و عدد مقایسه بی‌معناست.
DESIGN_STATE = True


def run_one(template_id: str, data: dict) -> dict:
    pdf_path = OUT / f"t{template_id}.pdf"
    info = render.render_pdf(
        [template_id],
        data,
        pdf_path,
        screenshot_dir=OUT / f"shots{template_id}",
        design_state=DESIGN_STATE,
    )
    template = render.load_template(template_id)
    report = (info.get("reports") or [{}])[0]
    visible_ids = set(report.get("visibleIds") or [])

    render_img = qa.rasterize(pdf_path, 0, dpi=300)
    bands = qa.band_shift_report(render_img, PILImage.open(REF_DIR / f"{template_id}.png").convert("RGB"), template, visible_ids)
    fonts = qa.embedded_fonts(pdf_path)

    # ── گرافیک: مقایسه با تصویر هم‌وضعیت PSD، با ماسک‌کردن نواحی متن ──
    refstate_path = REFSTATE_DIR / f"{template_id}.png"
    reference = PILImage.open(refstate_path if refstate_path.exists() else REF_DIR / f"{template_id}.png").convert("RGB")
    text_boxes = [
        tuple(int(v) for v in l["band"])
        for l in bands["lines"]
        if l.get("visible")
    ]
    visual = qa.compare(qa.mask_boxes(render_img, text_boxes), qa.mask_boxes(reference, text_boxes))
    # مقایسهٔ کل‌نگر با خروجی طراح (فقط اطلاعی؛ وضعیت واریانت‌ها می‌تواند متفاوت باشد)
    designer = qa.compare(render_img, PILImage.open(REF_DIR / f"{template_id}.png").convert("RGB"))

    for i, region in enumerate(visual.regions[:4]):
        qa.side_by_side(render_img, reference, region.box, OUT / f"diff-{template_id}-{i}.png")

    result = {
        "template": template_id,
        "visual": visual.to_dict(),
        "designerVisual": {
            k: v for k, v in designer.to_dict().items() if k in ("ssim", "percentPixelsOver32", "meanAbsDiff")
        },
        "bands": {k: v for k, v in bands.items() if k != "lines"},
        "fonts": fonts,
        "pages": info["pages"],
        "pageErrors": info["page_errors"],
        "warnings": info["warnings"][:10],
        "worstLines": sorted(
            [l for l in bands["lines"] if l.get("ok") and l.get("visible")],
            key=lambda l: max(abs(l["dLeft"]), abs(l["dRight"]), abs(l["dTop"]), abs(l["dBottom"])),
            reverse=True,
        )[:8],
        "renderReport": {k: v for k, v in report.items() if k != "visibleIds"},
        "allLines": bands["lines"],
    }
    qa.save_json(OUT / f"qa-{template_id}.json", result)
    return result


def main(ids: list[str]) -> int:
    data = json.loads((HERE / "data" / "sample_invoice.json").read_text(encoding="utf-8"))
    if len(ids) == 1:
        res = run_one(ids[0], data)
        v = res["visual"]
        b = res["bands"]
        r = res["renderReport"]
        print(
            f"[{ids[0]:>2}] ssim={v['ssim']:.4f} diff>32={v['percentPixelsOver32']:.2f}% "
            f"mae={v['meanAbsDiff']:.2f} | dLeft={b['absDxMeanPx']:.1f}px dTop={b['absDyMeanPx']:.1f}px "
            f"| lines={b['visibleLines']} | texts={len(r.get('appliedFields', []))} "
            f"variants={len(r.get('appliedRules', []))} "
            f"unresolved={len(r.get('unresolvedVariants', []))} "
            f"errors={len(res['pageErrors'])}"
        )
        return 0

    summary = []
    for template_id in ids:
        proc = subprocess.run([sys.executable, __file__, template_id], capture_output=True, text=True)
        line = (proc.stdout or proc.stderr).strip().splitlines()[-1:] or ["?"]
        print(f"[{template_id:>2}] {line[0]}")
        path = OUT / f"qa-{template_id}.json"
        if path.exists():
            payload = json.loads(path.read_text(encoding="utf-8"))
            payload.pop("allLines", None)
            summary.append(payload)
    qa.save_json(OUT / "qa-summary.json", summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:] or ALL))
