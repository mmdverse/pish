"""استخراج ساختار PSD به یک مدل دادهٔ استاندارد (JSON).

هدف: تمام اطلاعاتی که برای بازسازی صفحه لازم است، از خودِ فایل PSD خوانده شود و
هیچ عددی از روی تصویر حدس زده نشود.

منبع اطلاعات:
  * ابعاد سند، عمق، حالت رنگ، منابع تصویر (resolution_info)
  * درخت لایه‌ها/گروه‌ها: نام، مسیر، ترتیب، visible، opacity، blend، bbox
  * لایه‌های متنی: متن، استایل‌های واقعی (فونت، اندازه، رنگ، tracking، leading،
    justification، baseline shift، faux bold/italic)، ماتریس transform
  * «باندهای خط» متن: از رستر خودِ لایه (کانال آلفا) با تحلیل سطر/ستون به‌دست می‌آید؛
    این اعداد مرجعِ جای‌گذاری متن در موتور رندر هستند (اندازه‌گیری‌شده، نه حدسی).

خروجی: dict قابل سریال‌سازی به JSON با schema نسخه‌دار (SCHEMA_VERSION).
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Iterator

import numpy as np
from psd_tools import PSDImage
from psd_tools.api.layers import Layer, Group

SCHEMA_VERSION = 1

# آستانهٔ آلفا برای تشخیص «جوهر» متن در تحلیل رستر (۰..۲۵۵)
INK_ALPHA_THRESHOLD = 24
# حداقل نسبت پیکسل‌های جوهری یک سطر/ستون برای اینکه جزو باند حساب شود
INK_ROW_MIN_RATIO = 0.004
INK_COL_MIN_RATIO = 0.01


# ─────────────────────────── داده‌های پایه ───────────────────────────


@dataclass
class Color:
    """رنگ از FillColor/StrokeColor شیت متنی. Photoshop: [alpha, r, g, b]."""

    alpha: float
    r: float
    g: float
    b: float

    @classmethod
    def from_values(cls, values: list[float] | None) -> "Color | None":
        if not values or len(values) < 4:
            return None
        a, r, g, b = values[:4]
        return cls(float(a), float(r), float(g), float(b))

    def to_css(self) -> str:
        def ch(x: float) -> int:
            return max(0, min(255, round(x * 255)))

        if self.alpha >= 0.999:
            return "#%02x%02x%02x" % (ch(self.r), ch(self.g), ch(self.b))
        return "rgba(%d,%d,%d,%.4f)" % (ch(self.r), ch(self.g), ch(self.b), self.alpha)

    def as_tuple(self) -> tuple[float, float, float, float]:
        return (self.r, self.g, self.b, self.alpha)


@dataclass
class TextStyleRun:
    """یک «ران» استایل: از کاراکتر start به اندازهٔ length."""

    start: int
    length: int
    font_index: int
    font: str
    size: float
    color: Color | None
    tracking: float
    kerning: float
    auto_kerning: bool
    leading: float
    auto_leading: bool
    horizontal_scale: float
    vertical_scale: float
    baseline_shift: float
    faux_bold: bool
    faux_italic: bool
    underline: bool
    strikethrough: bool
    ligatures: bool
    font_caps: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "start": self.start,
            "length": self.length,
            "fontIndex": self.font_index,
            "font": self.font,
            "size": self.size,
            "color": list(self.color.as_tuple()) if self.color else None,
            "cssColor": self.color.to_css() if self.color else None,
            "tracking": self.tracking,
            "kerning": self.kerning,
            "autoKerning": self.auto_kerning,
            "leading": self.leading,
            "autoLeading": self.auto_leading,
            "horizontalScale": self.horizontal_scale,
            "verticalScale": self.vertical_scale,
            "baselineShift": self.baseline_shift,
            "fauxBold": self.faux_bold,
            "fauxItalic": self.faux_italic,
            "underline": self.underline,
            "strikethrough": self.strikethrough,
            "ligatures": self.ligatures,
            "fontCaps": self.font_caps,
        }


@dataclass
class ParagraphRun:
    start: int
    length: int
    justification: int  # 0=left, 1=right, 2=center, 3=justify(last=left), 4=justify
    first_line_indent: float
    start_indent: float
    end_indent: float
    space_before: float
    space_after: float
    auto_leading_ratio: float
    every_line_composer: bool

    JUSTIFY = {0: "left", 1: "right", 2: "center", 3: "justify", 4: "justify"}

    def to_dict(self) -> dict[str, Any]:
        return {
            "start": self.start,
            "length": self.length,
            "justification": self.justification,
            "align": self.JUSTIFY.get(self.justification, "left"),
            "firstLineIndent": self.first_line_indent,
            "startIndent": self.start_indent,
            "endIndent": self.end_indent,
            "spaceBefore": self.space_before,
            "spaceAfter": self.space_after,
            "autoLeadingRatio": self.auto_leading_ratio,
            "everyLineComposer": self.every_line_composer,
        }


@dataclass
class TextLine:
    """یک خط از لایهٔ متنی، اندازه‌گیری‌شده از رستر خود لایه.

    مختصات مطلق در فضای سند (پیکسل). left/right از جوهر متن، top/bottom از
    پروجکشن افقی آلفا. baseline تقریبی است (bottom - descent) و فقط برای
    گزارش/دیباگ استفاده می‌شود؛ موتور رندر با باند جوهر کار می‌کند.
    """

    index: int
    text: str
    left: float
    top: float
    right: float
    bottom: float
    ink_pixels: int
    runs: list[dict[str, Any]] = field(default_factory=list)

    @property
    def width(self) -> float:
        return self.right - self.left

    @property
    def height(self) -> float:
        return self.bottom - self.top

    def to_dict(self) -> dict[str, Any]:
        return {
            "index": self.index,
            "text": self.text,
            "left": round(self.left, 2),
            "top": round(self.top, 2),
            "right": round(self.right, 2),
            "bottom": round(self.bottom, 2),
            "width": round(self.width, 2),
            "height": round(self.height, 2),
            "runs": self.runs,
        }


@dataclass
class TextInfo:
    raw: str
    paragraphs: list[str]
    runs: list[TextStyleRun]
    paragraph_runs: list[ParagraphRun]
    transform: tuple[float, float, float, float, float, float]
    writing_direction: int
    fonts: list[str]
    lines: list[TextLine]
    ink_bbox: tuple[float, float, float, float] | None
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "raw": self.raw,
            "paragraphs": self.paragraphs,
            "runs": [r.to_dict() for r in self.runs],
            "paragraphRuns": [p.to_dict() for p in self.paragraph_runs],
            "transform": [round(v, 4) for v in self.transform],
            "writingDirection": self.writing_direction,
            "fonts": self.fonts,
            "lines": [l.to_dict() for l in self.lines],
            "inkBBox": [round(v, 2) for v in self.ink_bbox] if self.ink_bbox else None,
            "warnings": self.warnings,
        }


# ─────────────────────────── استخراج لایه ───────────────────────────


def _clean_name(value: Any) -> str:
    """نام‌های داخل engine data گاهی به شکل "'Name'" برمی‌گردند."""
    text = str(value)
    if len(text) >= 2 and text[0] == text[-1] and text[0] in "'\"":
        return text[1:-1]
    return text


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _alpha_lines(layer: Layer) -> tuple[list[TextLine], tuple[float, float, float, float] | None, list[str]]:
    """باندهای خط متن را از رستر خود لایه استخراج می‌کند."""
    warnings: list[str] = []
    try:
        img = layer.topil()
    except Exception as exc:  # pragma: no cover - پیکسل‌های خراب
        return [], None, [f"رستر لایهٔ متنی خوانده نشد: {exc}"]
    if img is None:
        return [], None, ["رستر لایهٔ متنی خالی است (bbox صفر)."]

    arr = np.array(img.convert("RGBA"))
    alpha = arr[..., 3].astype(np.float32)
    ink = alpha > INK_ALPHA_THRESHOLD
    if not ink.any():
        return [], None, ["لایهٔ متنی هیچ پیکسل جوهری ندارد (احتمالاً رنگ شفاف)."]

    row_ratio = ink.mean(axis=1)
    col_ratio = ink.mean(axis=0)
    row_on = row_ratio >= INK_ROW_MIN_RATIO
    col_on = col_ratio >= INK_COL_MIN_RATIO

    bands: list[tuple[int, int]] = []
    i = 0
    height = row_on.shape[0]
    while i < height:
        if row_on[i]:
            j = i
            while j + 1 < height and row_on[j + 1]:
                j += 1
            bands.append((i, j + 1))
            i = j + 1
        else:
            i += 1

    x0_layer, y0_layer = layer.left, layer.top
    splits = _split_text_lines(layer)

    # ── باندهای نویزی حذف می‌شوند ──
    # اگر تعداد باندهای جوهر از تعداد خطوط متن بیشتر باشد، یکی از «باندها» فقط
    # چند پیکسل پراکنده است (لکه/نقطه/دنبالهٔ یک حرف). اگر کنار گذاشته نشود،
    # شماره‌گذاری یک واحد جلو می‌رود و متن هر خط روی باند خط بعدی می‌نشیند
    # (همان به‌هم‌ریختگیِ صفحهٔ «درباره ما»).
    def _band_ink_stats(band: tuple[int, int]) -> tuple[int, int]:
        r0, r1 = band
        seg = ink[r0:r1]
        cols = np.where(seg.any(axis=0))[0]
        span = int(cols[-1] - cols[0] + 1) if cols.size else 0
        return int(seg.sum()), span

    extra_bands = len(bands) - len(splits)
    if extra_bands > 0 and bands:
        band_stats = [_band_ink_stats(b) for b in bands]
        inks_sorted = sorted(st[0] for st in band_stats)
        median_ink = inks_sorted[len(inks_sorted) // 2] if inks_sorted else 0
        dropped: set[int] = set()
        for idx_band in sorted(range(len(bands)), key=lambda i: band_stats[i][0]):
            if extra_bands - len(dropped) <= 0:
                break
            ink_count, _span = band_stats[idx_band]
            if ink_count <= max(1.0, 0.25 * median_ink):
                dropped.add(idx_band)
        if dropped:
            bands = [b for i, b in enumerate(bands) if i not in dropped]
            warnings.append(
                f"{len(dropped)} باند جوهری نویزی (جوهر ناچیز) کنار گذاشته شد تا خطوط هم‌شمار شوند."
            )

    lines: list[TextLine] = []
    if len(splits) != len(bands):
        warnings.append(
            f"تعداد خطوط متن ({len(splits)}) با تعداد باندهای جوهری ({len(bands)}) یکی نیست؛ "
            "جای‌گذاری خطوط بر پایهٔ leading انجام می‌شود."
        )

    for idx, (r0, r1) in enumerate(bands):
        band_ink = ink[r0:r1]
        cols = np.where(band_ink.any(axis=0))[0]
        if cols.size == 0:
            continue
        left = x0_layer + int(cols[0])
        right = x0_layer + int(cols[-1]) + 1
        text = splits[idx] if idx < len(splits) else ""
        lines.append(
            TextLine(
                index=idx,
                text=text,
                left=float(left),
                top=float(y0_layer + r0),
                right=float(right),
                bottom=float(y0_layer + r1),
                ink_pixels=int(band_ink.sum()),
            )
        )

    ys = np.where(row_on)[0]
    xs = np.where(col_on)[0]
    ink_bbox = None
    if ys.size and xs.size:
        ink_bbox = (
            float(x0_layer + xs[0]),
            float(y0_layer + ys[0]),
            float(x0_layer + xs[-1] + 1),
            float(y0_layer + ys[-1] + 1),
        )
    return lines, ink_bbox, warnings


def _split_text_lines(layer: Layer) -> list[str]:
    """خطوط متن؛ خطوط خالی (که جوهر ندارند) حذف می‌شوند تا با باندهای جوهر هم‌شمار شوند."""
    raw = layer.text or ""
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    return [line for line in raw.split("\n") if line.strip()]


def _style_runs(layer: Layer) -> tuple[list[TextStyleRun], list[str]]:
    warnings: list[str] = []
    engine = layer.engine_dict
    if engine is None:
        return [], ["engine_dict موجود نیست (لایهٔ متنی بدون دادهٔ موتور)."]
    resources = layer.resource_dict or {}
    font_set = list(resources.get("FontSet") or [])

    style_run = engine.get("StyleRun") or {}
    run_array = list(style_run.get("RunArray") or [])
    run_lengths = list(style_run.get("RunLengthArray") or [])
    if not run_array:
        return [], ["RunArray خالی است."]

    runs: list[TextStyleRun] = []
    pos = 0
    for i, run in enumerate(run_array):
        data = (run.get("StyleSheet") or {}).get("StyleSheetData") or {}
        length = int(run_lengths[i]) if i < len(run_lengths) else 0
        font_index = int(data.get("Font", 0) or 0)
        font = "?"
        if 0 <= font_index < len(font_set):
            font = _clean_name(font_set[font_index].get("Name", "?"))
        else:
            warnings.append(f"شاخص فونت {font_index} در FontSet نیست.")
        runs.append(
            TextStyleRun(
                start=pos,
                length=length,
                font_index=font_index,
                font=font,
                size=float(data.get("FontSize", 0) or 0),
                color=Color.from_values(data.get("FillColor", {}).get("Values")),
                tracking=float(data.get("Tracking", 0) or 0),
                kerning=float(data.get("Kerning", 0) or 0),
                auto_kerning=bool(data.get("AutoKerning", False)),
                leading=float(data.get("Leading", 0) or 0),
                auto_leading=bool(data.get("AutoLeading", True)),
                horizontal_scale=float(data.get("HorizontalScale", 1) or 1),
                vertical_scale=float(data.get("VerticalScale", 1) or 1),
                baseline_shift=float(data.get("BaselineShift", 0) or 0),
                faux_bold=bool(data.get("FauxBold", False)),
                faux_italic=bool(data.get("FauxItalic", False)),
                underline=bool(data.get("Underline", False)),
                strikethrough=bool(data.get("Strikethrough", False)),
                ligatures=bool(data.get("Ligatures", True)),
                font_caps=int(data.get("FontCaps", 0) or 0),
            )
        )
        pos += length
    return runs, warnings


def _paragraph_runs(layer: Layer) -> list[ParagraphRun]:
    engine = layer.engine_dict or {}
    pr = engine.get("ParagraphRun") or {}
    run_array = list(pr.get("RunArray") or [])
    run_lengths = list(pr.get("RunLengthArray") or [])
    out: list[ParagraphRun] = []
    pos = 0
    for i, run in enumerate(run_array):
        props = (run.get("ParagraphSheet") or {}).get("Properties") or {}
        length = int(run_lengths[i]) if i < len(run_lengths) else 0
        out.append(
            ParagraphRun(
                start=pos,
                length=length,
                justification=int(props.get("Justification", 0) or 0),
                first_line_indent=float(props.get("FirstLineIndent", 0) or 0),
                start_indent=float(props.get("StartIndent", 0) or 0),
                end_indent=float(props.get("EndIndent", 0) or 0),
                space_before=float(props.get("SpaceBefore", 0) or 0),
                space_after=float(props.get("SpaceAfter", 0) or 0),
                auto_leading_ratio=float(props.get("AutoLeading", 1.2) or 1.2),
                every_line_composer=bool(props.get("EveryLineComposer", False)),
            )
        )
        pos += length
    return out


def _writing_direction(layer: Layer) -> int:
    try:
        rendered = (layer.engine_dict or {}).get("Rendered") or {}
        shapes = rendered.get("Shapes") or {}
        return int(shapes.get("WritingDirection", 0) or 0)
    except Exception:
        return 0


def _line_run_slices(raw: str, runs: list[TextStyleRun]) -> dict[str, list[dict[str, Any]]]:
    """برای هر خطِ غیرخالی، ران‌های استایل همان خط را برمی‌گرداند (کلید = خودِ متن خط)."""
    out: dict[str, list[dict[str, Any]]] = {}
    cursor = 0
    for line in [ln for ln in raw.split("\n") if ln.strip()]:
        start = raw.find(line, cursor)
        if start < 0:
            start = cursor
        end = start + len(line)
        cursor = end
        slices: list[dict[str, Any]] = []
        for run in runs:
            r0, r1 = run.start, run.start + run.length
            if r1 <= start or r0 >= end:
                continue
            piece = line[max(r0, start) - start : min(r1, end) - start]
            if not piece:
                continue
            style = {
                "font": run.font,
                "size": run.size,
                "cssColor": run.color.to_css() if run.color else "#000000",
                "color": list(run.color.as_tuple()) if run.color else None,
                "tracking": run.tracking,
                "baselineShift": run.baseline_shift,
                "fauxBold": run.faux_bold,
                "fauxItalic": run.faux_italic,
            }
            if slices and slices[-1]["style"] == style:
                slices[-1]["text"] += piece
            else:
                slices.append({"text": piece, "style": style})
        out[line] = slices
    return out


def _text_info(layer: Layer) -> TextInfo:
    raw = (layer.text or "").replace("\r\n", "\n").replace("\r", "\n")
    runs, warnings = _style_runs(layer)
    slices = _line_run_slices(raw, runs)
    lines, ink_bbox, line_warnings = _alpha_lines(layer)
    for line in lines:
        line.runs = slices.get(line.text, [])
    warnings.extend(line_warnings)
    transforms = layer.transform if layer.transform else (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
    t = tuple(float(v) for v in transforms)
    if len(t) != 6:  # pragma: no cover - دفاعی
        t = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
    return TextInfo(
        raw=raw,
        paragraphs=raw.split("\n"),
        runs=runs,
        paragraph_runs=_paragraph_runs(layer),
        transform=t,  # type: ignore[arg-type]
        writing_direction=_writing_direction(layer),
        fonts=[r.font for r in runs],
        lines=lines,
        ink_bbox=ink_bbox,
        warnings=warnings,
    )


def _layer_node(layer: Layer, path: list[str], counter: "Counter", leaves: "Counter") -> dict[str, Any]:
    name = layer.name
    node: dict[str, Any] = {
        "id": f"L{counter.next()}",
        "name": name,
        "path": "/".join(path + [name]),
        "kind": layer.kind,
        "visible": bool(layer.visible),
        "opacity": round(float(layer.opacity) / 255.0, 4),
        "blendMode": layer.blend_mode.name if hasattr(layer.blend_mode, "name") else str(layer.blend_mode),
        "clipping": bool(getattr(layer, "clipping", False)),
        "bbox": [int(v) for v in layer.bbox],
    }
    if layer.has_mask():
        node["mask"] = {"disabled": bool(getattr(layer.mask, "disabled", False))}
    if isinstance(layer, Group):
        node["kind"] = "group"
        node["children"] = [_layer_node(child, path + [name], counter, leaves) for child in layer]
        return node

    # ترتیب برگ‌ها دقیقاً همان ترتیبی است که assets.py با آن فایل PNG می‌سازد
    node["order"] = leaves.next()
    if layer.kind == "type" and layer.engine_dict is not None:
        node["text"] = _text_info(layer).to_dict()
    else:
        node["asset"] = f"o{node['order']:03d}.png"
    return node


class Counter:
    def __init__(self) -> None:
        self._n = 0

    def next(self) -> int:
        self._n += 1
        return self._n


def _walk(nodes: list[dict[str, Any]]) -> Iterator[dict[str, Any]]:
    for n in nodes:
        yield n
        for c in n.get("children", []) or []:
            yield from _walk([c])


def _collect_warnings(nodes: list[dict[str, Any]]) -> list[str]:
    out: list[str] = []
    for n in _walk(nodes):
        text = n.get("text")
        if text:
            for w in text.get("warnings", []):
                out.append(f"{n['path']}: {w}")
    return out


def extract_template(psd_path: str | Path, template_id: str | None = None) -> dict[str, Any]:
    """PSD → dict استاندارد (قابل JSON)."""
    psd_path = Path(psd_path)
    psd = PSDImage.open(psd_path)
    width, height = psd.size

    resolution = None
    try:
        resolution = psd.image_resources.get_data("resolution_info")
    except Exception:  # pragma: no cover
        resolution = None

    counter = Counter()
    leaves = Counter()
    layers = [_layer_node(layer, [], counter, leaves) for layer in psd]

    fonts: list[str] = []
    for n in _walk(layers):
        for f in (n.get("text") or {}).get("fonts", []):
            if f not in fonts:
                fonts.append(f)

    node_count = sum(1 for _ in _walk(layers))
    text_count = sum(1 for n in _walk(layers) if n.get("text"))

    return {
        "schemaVersion": SCHEMA_VERSION,
        "id": template_id or psd_path.stem,
        "source": {
            "file": psd_path.name,
            "sha256": _sha256(psd_path),
            "bytes": psd_path.stat().st_size,
        },
        "document": {
            "widthPx": width,
            "heightPx": height,
            "depth": psd.depth,
            "channels": psd.channels,
            "colorMode": int(psd.color_mode),
            "resolution": list(resolution) if resolution else None,
            "planes": int(psd._record.layer_and_mask_information.layer_info.layer_count) if psd._record else None,
        },
        "stats": {"layers": node_count, "textLayers": text_count},
        "fonts": fonts,
        "layers": layers,
        "warnings": _collect_warnings(layers),
    }


def extract_all(psd_dir: str | Path, out_dir: str | Path) -> dict[str, Any]:
    """همهٔ PSDهای یک پوشه را استخراج و به JSON می‌نویسد."""
    psd_dir = Path(psd_dir)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    index: dict[str, Any] = {"templates": []}
    for psd_path in sorted(psd_dir.glob("*.psd"), key=lambda p: int(p.stem) if p.stem.isdigit() else 999):
        template = extract_template(psd_path)
        target = out_dir / f"{template['id']}.json"
        target.write_text(json.dumps(template, ensure_ascii=False, indent=1), encoding="utf-8")
        index["templates"].append(
            {
                "id": template["id"],
                "file": template["source"]["file"],
                "size": [template["document"]["widthPx"], template["document"]["heightPx"]],
                "layers": template["stats"]["layers"],
                "textLayers": template["stats"]["textLayers"],
                "fonts": template["fonts"],
                "warnings": len(template["warnings"]),
            }
        )
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return index


if __name__ == "__main__":  # pragma: no cover
    import argparse

    ap = argparse.ArgumentParser(description="استخراج ساختار PSD به JSON")
    ap.add_argument("psd_dir")
    ap.add_argument("out_dir")
    args = ap.parse_args()
    idx = extract_all(args.psd_dir, args.out_dir)
    print(json.dumps(idx, ensure_ascii=False, indent=1))
