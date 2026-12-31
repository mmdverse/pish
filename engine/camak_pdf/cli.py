"""خط فرمان موتور PDF کاماک.

نمونه‌ها:
    # استخراج کامل ساختار PSD به JSON
    python3 -m camak_pdf.cli extract --psd-dir <dir> --out assets/psd/templates

    # ساخت دارایی لایه‌ها + تصویر مرجع
    python3 -m camak_pdf.cli assets --psd-dir <dir>

    # رندر PDF واقعی برای یک یا چند قالب
    python3 -m camak_pdf.cli pdf --templates 0 1 2 3 4 5 6 7 10 \
        --data engine/data/sample_invoice.json --out engine/out/invoice.pdf
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from camak_pdf import assets as assets_mod  # noqa: E402
from camak_pdf import psd_extract  # noqa: E402
from camak_pdf import render as render_mod  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]


def cmd_extract(args) -> int:
    index = psd_extract.extract_all(args.psd_dir, args.out)
    print(json.dumps(index, ensure_ascii=False, indent=1))
    return 0


def cmd_assets(args) -> int:
    manifest = assets_mod.build_all(
        args.psd_dir,
        args.layers_dir or (ROOT / "assets" / "psd" / "layers"),
        args.reference_dir or (ROOT / "engine" / "qa" / "reference"),
    )
    print(json.dumps({t["id"]: {"layers": len(t["layers"]), "bytes": t["bytes"]} for t in manifest["templates"]}, ensure_ascii=False, indent=1))
    return 0


def cmd_pdf(args) -> int:
    data = json.loads(Path(args.data).read_text(encoding="utf-8"))
    out = Path(args.out)
    info = render_mod.render_pdf(
        args.templates,
        data,
        out,
        dpi=args.dpi,
        screenshot_dir=Path(args.shots) if args.shots else None,
        html_out=Path(args.html) if args.html else None,
    )
    print(json.dumps({k: v for k, v in info.items() if k != "reports"}, ensure_ascii=False, indent=1))
    if args.report:
        Path(args.report).parent.mkdir(parents=True, exist_ok=True)
        Path(args.report).write_text(json.dumps(info["reports"], ensure_ascii=False, indent=1), encoding="utf-8")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="camak_pdf", description="موتور رندر قالب‌های PSD کاماک")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("extract", help="استخراج ساختار PSD به JSON")
    p1.add_argument("--psd-dir", required=True)
    p1.add_argument("--out", required=True)
    p1.set_defaults(func=cmd_extract)

    p2 = sub.add_parser("assets", help="ساخت دارایی لایه‌ها و تصویر مرجع")
    p2.add_argument("--psd-dir", required=True)
    p2.add_argument("--layers-dir")
    p2.add_argument("--reference-dir")
    p2.set_defaults(func=cmd_assets)

    p3 = sub.add_parser("pdf", help="رندر PDF واقعی")
    p3.add_argument("--templates", nargs="+", required=True)
    p3.add_argument("--data", required=True)
    p3.add_argument("--out", required=True)
    p3.add_argument("--dpi", type=int, default=render_mod.DEFAULT_DPI)
    p3.add_argument("--shots")
    p3.add_argument("--html")
    p3.add_argument("--report")
    p3.set_defaults(func=cmd_pdf)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
