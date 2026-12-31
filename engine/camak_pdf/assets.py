"""خروجی‌گیری دارایی‌های موتور رندر از خود فایل PSD.

سه کار انجام می‌دهد:

1) `export_layers`: هر لایهٔ برگ (غیرگروه) — چه پیکسلی، چه اسمارت‌آبجکت، چه متن —
   را به‌صورت یک PNG بریده‌شده با ابعاد اصلی ذخیره می‌کند؛ همراه با متادیتای دقیق
   (bbox، ترتیب، شفافیت، حالت ترکیب، مسیر گروه‌ها). موتور رندر این تصاویر را با
   مختصات واقعی می‌چیند؛ بنابراین هیچ فلَت‌سازی و هیچ جابه‌جایی مختصات رخ نمی‌دهد و
   لایه‌های وابسته به انتخاب کاربر (مدل درب، مدل کابین، شستی و ...) قابل خاموش/روشن
   شدن می‌مانند.

2) `build_reference`: تصویر مرجع «طرح اصلی» از خود PSD (همان چیزی که فتوشاپ
   نشان می‌دهد) برای کنترل کیفیت بصری. این تصویر هیچ نقشی در خروجی PDF ندارد.

3) ترکیب لایه‌ها به‌صورت جریانی انجام می‌شود (نه با psd.composite روی کل سند) تا برای
   قالب‌های سنگین (۱۵۷ لایه) حافظه سرریز نکند.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterator

from PIL import Image, ImageChops
from psd_tools import PSDImage
from psd_tools.api.layers import Group, Layer


def iter_leaves(layers) -> Iterator[tuple[Layer, list[str], int]]:
    """پیمایش برگ‌ها به ترتیب سند (پایین → بالا) با مسیر گروه و عمق."""
    for layer in layers:
        if isinstance(layer, Group):
            yield from _walk_group(layer, [layer.name], 1, layer.visible)
        else:
            yield layer, [], 0, bool(layer.visible)


def _walk_group(group: Group, path: list[str], depth: int, visible: bool):
    """`visible` وضعیت مؤثر است: گروه پنهان، همهٔ فرزندانش را پنهان می‌کند."""
    for child in group:
        child_visible = visible and bool(child.visible)
        if isinstance(child, Group):
            yield from _walk_group(child, path + [child.name], depth + 1, child_visible)
        else:
            yield child, path, depth, child_visible


def _blend_name(layer: Layer) -> str:
    return str(getattr(layer.blend_mode, "name", "NORMAL"))


def _alpha_composite_base(layer: Layer, canvas: Image.Image) -> None:
    """یک لایه را با حالت ترکیب درست روی بوم می‌نشاند."""
    image = layer.topil()
    if image is None:
        return
    image = image.convert("RGBA")
    x, y = layer.left, layer.top
    mode = _blend_name(layer)
    if mode == "MULTIPLY":
        w, h = image.size
        box = (x, y, x + w, y + h)
        region = canvas.crop(box)
        blended = ImageChops.multiply(region.convert("RGB"), image.convert("RGB")).convert("RGBA")
        blended.putalpha(ImageChops.multiply(region.split()[-1], image.split()[-1]))
        canvas.paste(blended, (x, y))
    else:
        canvas.alpha_composite(image, (x, y))


def build_reference(psd_path: str | Path, out_path: str | Path, *, include_text: bool = True) -> dict[str, Any]:
    """تصویر مرجع طرح اصلی از PSD (جریانی، بدون سرریز حافظه)."""
    psd_path = Path(psd_path)
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    psd = PSDImage.open(psd_path)

    canvas = Image.new("RGBA", psd.size, (0, 0, 0, 0))
    used = 0
    for layer, _path, _depth, group_visible in iter_leaves(psd):
        if not (group_visible and layer.visible):
            continue
        if not include_text and layer.kind == "type":
            continue
        _alpha_composite_base(layer, canvas)
        used += 1

    background = Image.new("RGB", psd.size, (255, 255, 255))
    rgba = canvas.convert("RGBA")
    background.paste(rgba, mask=rgba.split()[-1])
    background.save(out_path, optimize=True)
    return {
        "file": out_path.name,
        "size": list(background.size),
        "bytes": out_path.stat().st_size,
        "layersUsed": used,
        "includeText": include_text,
    }


def export_layers(psd_path: str | Path, out_dir: str | Path) -> dict[str, Any]:
    """همهٔ لایه‌های برگ (پیکسل/اسمارت‌آبجکت) را به PNG می‌نویسد.

    لایه‌های متنی تصویر نمی‌شوند؛ متن با فونت واقعی در PDF رندر می‌شود.
    """
    psd_path = Path(psd_path)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    psd = PSDImage.open(psd_path)

    exported: list[dict[str, Any]] = []
    order = 0
    for layer, path, depth, _group_visible in iter_leaves(psd):
        order += 1
        if layer.kind == "type":
            continue
        bbox = layer.bbox
        if bbox[2] <= bbox[0] or bbox[3] <= bbox[1]:
            continue
        try:
            image = layer.topil()
        except Exception as exc:  # pragma: no cover
            exported.append({"error": str(exc), "name": layer.name, "order": order})
            continue
        if image is None:
            continue
        image = image.convert("RGBA")
        target = out_dir / f"o{order:03d}.png"
        image.save(target, optimize=True)
        exported.append(
            {
                "order": order,
                "asset": target.name,
                "name": layer.name,
                "path": "/".join(path + [layer.name]),
                "groupPath": path,
                "depth": depth,
                "visible": bool(layer.visible),
                "opacity": round(float(layer.opacity) / 255.0, 4),
                "blendMode": _blend_name(layer),
                "bbox": [int(v) for v in bbox],
                "width": image.size[0],
                "height": image.size[1],
                "bytes": target.stat().st_size,
            }
        )

    return {
        "id": psd_path.stem,
        "canvas": list(psd.size),
        "layers": exported,
        "bytes": sum(item.get("bytes", 0) for item in exported),
    }


def build_all(psd_dir: str | Path, layers_dir: str | Path, reference_dir: str | Path) -> dict[str, Any]:
    psd_dir = Path(psd_dir)
    layers_dir = Path(layers_dir)
    reference_dir = Path(reference_dir)
    manifest: dict[str, Any] = {"templates": []}
    for psd_path in sorted(psd_dir.glob("*.psd"), key=lambda p: int(p.stem) if p.stem.isdigit() else 999):
        info = export_layers(psd_path, layers_dir / psd_path.stem)
        ref = build_reference(psd_path, reference_dir / f"{psd_path.stem}.png")
        info["reference"] = ref
        manifest["templates"].append(info)
        print(f"{psd_path.name}: layers={len(info['layers'])} assets={round(info['bytes']/1e6,2)}MB ref={round(ref['bytes']/1e6,2)}MB")
    (layers_dir / "index.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    return manifest


if __name__ == "__main__":  # pragma: no cover
    import argparse

    ap = argparse.ArgumentParser(description="خروجی دارایی‌های رندر از PSD")
    ap.add_argument("psd_dir")
    ap.add_argument("layers_dir")
    ap.add_argument("reference_dir")
    args = ap.parse_args()
    build_all(args.psd_dir, args.layers_dir, args.reference_dir)
