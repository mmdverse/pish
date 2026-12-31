"""کنترل کیفیت موتور PDF: مقایسهٔ خروجی با طرح اصلی PSD و سنجش مختصات متن.

معیارها:
  * نسبت پیکسل‌های متفاوت و SSIM بین رندر PDF و تصویر مرجع PSD.
  * جدول انحراف مختصات هر خط متن نسبت به «باند جوهر» همان لایه در PSD.
  * بررسی جاسازی فونت و واقعی بودن متن در PDF.

هیچ عددی تخمینی نیست: مرجع از خود فایل PSD ساخته می‌شود و متن PDF با
`page.get_text("dict")` خوانده می‌شود.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import pymupdf
from PIL import Image


# ─────────────────────────── رستر کردن ───────────────────────────


def rasterize(pdf_path: str | Path, page_index: int, dpi: int = 300) -> Image.Image:
    doc = pymupdf.open(str(pdf_path))
    page = doc[page_index]
    zoom = dpi / 72.0
    pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
    image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    doc.close()
    return image


def ssim_score(a: Image.Image, b: Image.Image, *, width: int = 760) -> float:
    """SSIM روی نسخهٔ خاکستری و کوچک‌شده محاسبه می‌شود تا حافظه ثابت بماند."""
    try:
        from skimage.metrics import structural_similarity

        if a.size != b.size:
            b = b.resize(a.size, Image.LANCZOS)
        height = max(1, round(a.size[1] * width / a.size[0]))
        ga = np.asarray(a.convert("L").resize((width, height), Image.LANCZOS))
        gb = np.asarray(b.convert("L").resize((width, height), Image.LANCZOS))
        return float(structural_similarity(ga, gb, data_range=255))
    except Exception:  # pragma: no cover
        return float("nan")


@dataclass
class DiffRegion:
    box: tuple[int, int, int, int]
    ratio: float


@dataclass
class VisualReport:
    page: int
    size_render: tuple[int, int]
    size_reference: tuple[int, int]
    mean_abs_diff: float
    percent_pixels_over_32: float
    ssim: float
    regions: list[DiffRegion] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "page": self.page,
            "sizeRender": list(self.size_render),
            "sizeReference": list(self.size_reference),
            "meanAbsDiff": round(self.mean_abs_diff, 3),
            "percentPixelsOver32": round(self.percent_pixels_over_32, 3),
            "ssim": round(self.ssim, 4),
            "worstRegions": [
                {"box": list(r.box), "ratio": round(r.ratio, 3)} for r in self.regions
            ],
        }


def mask_boxes(image: Image.Image, boxes, pad: int = 8, fill: int = 255) -> Image.Image:
    """نواحی داده‌شده را یکدست می‌کند تا مقایسهٔ گرافیک، تحت‌تأثیر متن نباشد."""
    from PIL import ImageDraw

    out = image.convert("RGB").copy()
    draw = ImageDraw.Draw(out)
    for box in boxes:
        x0, y0, x1, y1 = box
        draw.rectangle((x0 - pad, y0 - pad, x1 + pad, y1 + pad), fill=(fill, fill, fill))
    return out


def compare(
    render: Image.Image,
    reference: Image.Image,
    *,
    page_index: int = 0,
    grid: tuple[int, int] = (24, 34),
    worst: int = 8,
) -> VisualReport:
    if render.size != reference.size:
        render = render.resize(reference.size, Image.LANCZOS)
    ssim = ssim_score(render, reference)
    a = np.asarray(render.convert("RGB"), dtype=np.int16)
    b = np.asarray(reference.convert("RGB"), dtype=np.int16)
    diff = np.abs(a - b).max(axis=2)
    del a, b
    h, w = diff.shape
    rows, cols = grid
    regions: list[DiffRegion] = []
    for r in range(rows):
        for c in range(cols):
            y0, y1 = int(h * r / rows), int(h * (r + 1) / rows)
            x0, x1 = int(w * c / cols), int(w * (c + 1) / cols)
            cell = diff[y0:y1, x0:x1]
            ratio = float((cell > 32).mean())
            regions.append(DiffRegion((x0, y0, x1, y1), ratio))
    regions.sort(key=lambda r: r.ratio, reverse=True)
    return VisualReport(
        page=page_index,
        size_render=(render.size[0], render.size[1]),
        size_reference=(reference.size[0], reference.size[1]),
        mean_abs_diff=float(diff.mean()),
        percent_pixels_over_32=float((diff > 32).mean() * 100),
        ssim=ssim,
        regions=regions[:worst],
    )


def side_by_side(render: Image.Image, reference: Image.Image, box, out_path: str | Path) -> None:
    a = render.crop(box)
    b = reference.crop(box)
    w, h = a.size
    canvas = Image.new("RGB", (w, h * 2 + 10), (255, 255, 255))
    canvas.paste(a, (0, 0))
    canvas.paste(b, (0, h + 10))
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


# ─────────────────────────── متن و فونت ───────────────────────────


def pdf_text_spans(pdf_path: str | Path, page_index: int) -> list[dict[str, Any]]:
    doc = pymupdf.open(str(pdf_path))
    page = doc[page_index]
    spans: list[dict[str, Any]] = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                text = span.get("text", "")
                if not text.strip():
                    continue
                spans.append(
                    {
                        "text": text,
                        "bbox": [round(v, 2) for v in span["bbox"]],
                        "font": span.get("font"),
                        "size": round(span.get("size", 0), 2),
                        "color": span.get("color"),
                    }
                )
    doc.close()
    return spans


def embedded_fonts(pdf_path: str | Path, page_index: int | None = None) -> list[dict[str, Any]]:
    """فهرست فونت‌های PDF؛ با `page_index=None` همهٔ صفحات یک‌تا می‌شوند."""
    doc = pymupdf.open(str(pdf_path))
    pages = range(doc.page_count) if page_index is None else [page_index]
    fonts = []
    seen = set()
    rows = []
    for index in pages:
        rows.extend(doc.get_page_fonts(index))
    for xref, ext, ftype, basefont, name, enc in rows:
        if basefont in seen:
            continue
        seen.add(basefont)
        fonts.append(
            {
                "basefont": basefont,
                "type": ftype,
                "ext": ext,
                "embedded": ext not in ("", "n/a"),
                "encoding": enc,
            }
        )
    doc.close()
    return fonts


# ─────────────────────────── انحراف مختصات ───────────────────────────


def _template_lines(template: dict[str, Any], plan_visibility: dict[str, bool] | None = None):
    """همهٔ خطوط متنِ قالب همراه با مسیر لایه و باند جوهر (پیکسل سند)."""
    out = []

    def walk(nodes, path):
        for node in nodes:
            node_path = path + [node["name"]]
            if node.get("children"):
                walk(node["children"], node_path)
                continue
            text = node.get("text")
            if not text:
                continue
            if plan_visibility is not None and not plan_visibility.get(node["id"], True):
                continue
            for line in text.get("lines", []):
                out.append(
                    {
                        "id": node.get("id"),
                        "path": " / ".join(node_path),
                        "text": line["text"],
                        "band": [line["left"], line["top"], line["right"], line["bottom"]],
                        "size": (text["runs"][0]["size"] if text.get("runs") else None),
                    }
                )

    walk(template["layers"], [])
    return out


def line_position_report(
    pdf_path: str | Path,
    template: dict[str, Any],
    *,
    page_index: int = 0,
    dpi: int = 300,
    page_pt: tuple[float, float] = (595.276, 841.89),
    visibility: dict[str, bool] | None = None,
) -> dict[str, Any]:
    """برای هر خط PSD، نزدیک‌ترین span در PDF را پیدا و انحراف را گزارش می‌کند."""
    doc = pymupdf.open(str(pdf_path))
    page = doc[page_index]
    page_w, page_h = page.rect.width, page.rect.height
    doc.close()

    width_px = template["document"]["widthPx"]
    height_px = template["document"]["heightPx"]
    k = min(page_w / width_px, page_h / height_px)
    off_x = (page_w - width_px * k) / 2
    off_y = (page_h - height_px * k) / 2

    spans = pdf_text_spans(pdf_path, page_index)
    rows = []
    for line in _template_lines(template, visibility):
        x0, y0, x1, y1 = line["band"]
        target = (x0 * k + off_x, y0 * k + off_y, x1 * k + off_x, y1 * k + off_y)
        best = None
        best_dist = 1e9
        for span in spans:
            sx0, sy0, sx1, sy1 = span["bbox"]
            cx, cy = (sx0 + sx1) / 2, (sy0 + sy1) / 2
            tx, ty = (target[0] + target[2]) / 2, (target[1] + target[3]) / 2
            dist = ((cx - tx) ** 2 + (cy - ty) ** 2) ** 0.5
            if dist < best_dist:
                best_dist = dist
                best = span
        if best is None:
            rows.append({"path": line["path"], "text": line["text"], "matched": False})
            continue
        rows.append(
            {
                "path": line["path"],
                "text": line["text"],
                "matched": True,
                "dx_pt": round(best["bbox"][0] - target[0], 2),
                "dy_pt": round(best["bbox"][1] - target[1], 2),
                "dwidth_pt": round((best["bbox"][2] - best["bbox"][0]) - (target[2] - target[0]), 2),
                "pdfText": best["text"],
                "pdfFont": best["font"],
            }
        )
    matched = [r for r in rows if r.get("matched")]
    return {
        "lines": rows,
        "matched": len(matched),
        "total": len(rows),
        "absDxMean": round(float(np.mean([abs(r["dx_pt"]) for r in matched])) if matched else 0.0, 2),
        "absDyMean": round(float(np.mean([abs(r["dy_pt"]) for r in matched])) if matched else 0.0, 2),
        "absDwMean": round(float(np.mean([abs(r["dwidth_pt"]) for r in matched])) if matched else 0.0, 2),
    }


def band_shift_report(
    render: Image.Image,
    reference: Image.Image,
    template: dict[str, Any],
    visible_ids: set[str] | None = None,
) -> dict[str, Any]:
    """انحراف واقعی هر خط متن روی رستر: مرکز جوهر خط در رندر در مقابل PSD.

    این سنجش مستقل از تفسیر bbox در PDF است و مستقیماً «جابه‌جایی بصری» را می‌دهد.
    """
    ref = reference.convert("L")
    ren = render.convert("L")
    if ren.size != ref.size:
        scale = ref.size[0] / ren.size[0]
        ren = ren.resize(ref.size, Image.LANCZOS)
    else:
        scale = 1.0
    ref_a = np.array(ref, dtype=np.uint8)
    ren_a = np.array(ren, dtype=np.uint8)

    rows = []
    for line in _template_lines(template, None):
        node_visible = True
        if visible_ids is not None:
            node_visible = line.get("id") in visible_ids
        x0, y0, x1, y1 = [int(round(v * scale)) for v in line["band"]]
        pad = 18
        X0, Y0 = max(0, x0 - pad), max(0, y0 - pad)
        X1, Y1 = min(ref_a.shape[1], x1 + pad), min(ref_a.shape[0], y1 + pad)
        ref_win = ref_a[Y0:Y1, X0:X1]
        ren_win = ren_a[Y0:Y1, X0:X1]
        ref_ink = ref_win < 140
        ren_ink = ren_win < 140
        if ref_ink.sum() < 20 or ren_ink.sum() < 20:
            rows.append({**line, "ok": False, "reason": "جوهر کافی یافت نشد", "visible": node_visible})
            continue
        ref_y, ref_x = np.nonzero(ref_ink)
        ren_y, ren_x = np.nonzero(ren_ink)
        dx = float(ren_x.mean() - ref_x.mean())
        dy = float(ren_y.mean() - ref_y.mean())
        dw = float((ren_x.max() - ren_x.min()) - (ref_x.max() - ref_x.min()))
        edges = {
            "dLeft": float((ren_x.min()) - (ref_x.min())),
            "dRight": float((ren_x.max()) - (ref_x.max())),
            "dTop": float((ren_y.min()) - (ref_y.min())),
            "dBottom": float((ren_y.max()) - (ref_y.max())),
        }
        rows.append(
            {
                **line,
                "ok": True,
                "visible": node_visible,
                "dx_px": round(dx, 1),
                "dy_px": round(dy, 1),
                "dwidth_px": round(dw, 1),
                "ink_render": int(ren_ink.sum()),
                "ink_reference": int(ref_ink.sum()),
                **{k: round(v, 1) for k, v in edges.items()},
            }
        )
    ok = [r for r in rows if r.get("ok") and r["visible"]]
    return {
        "lines": rows,
        "visibleLines": len(ok),
        "absDxMeanPx": round(float(np.mean([abs(r["dx_px"]) for r in ok])) if ok else 0.0, 1),
        "absDyMeanPx": round(float(np.mean([abs(r["dy_px"]) for r in ok])) if ok else 0.0, 1),
        "maxAbsDxPx": round(max([abs(r["dx_px"]) for r in ok]) if ok else 0.0, 1),
        "maxAbsDyPx": round(max([abs(r["dy_px"]) for r in ok]) if ok else 0.0, 1),
    }


def save_json(path: str | Path, payload: Any) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
