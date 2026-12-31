"""پروب تشخیصی: جعبهٔ واقعی هر .psd-text در Chromium را با باند PSD مقایسه می‌کند."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camak_pdf import render  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent

data = json.loads((HERE / "data" / "sample_invoice.json").read_text(encoding="utf-8"))
server, port = render.serve(ROOT)
try:
    staging = ROOT / "engine" / "out" / ".stage" / "probe.html"
    staging.parent.mkdir(parents=True, exist_ok=True)
    info = render.build_html(["4"], data, 300, staging)
    url = f"http://127.0.0.1:{port}/engine/out/.stage/probe.html"

    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1200, "height": 1600})
        page.goto(url, wait_until="networkidle")
        page.wait_for_function("() => window.__render !== undefined")
        rows = page.evaluate(
            """() => {
              const canvas = document.querySelector('.psd-canvas');
              const cbox = canvas.getBoundingClientRect();
              const scale = canvas.getBoundingClientRect().width / 2480; // pt→px در نمایش
              const out = [];
              document.querySelectorAll('.psd-text').forEach((el) => {
                const r = el.getBoundingClientRect();
                const cs = getComputedStyle(el);
                const ctx = document.createElement('canvas').getContext('2d');
                ctx.font = `${cs.fontWeight} ${parseFloat(cs.fontSize)}px "IRANSansX"`;
                ctx.direction = cs.direction; ctx.textAlign = 'left';
                const m = ctx.measureText(el.textContent);
                out.push({
                  text: el.textContent.slice(0, 20),
                  dir: cs.direction,
                  fontSizePt: parseFloat(cs.fontSize),
                  boxPxInCanvas: {
                    left: (r.left - cbox.left) / scale,
                    top: (r.top - cbox.top) / scale,
                    width: r.width / scale,
                    height: r.height / scale
                  },
                  advancePx: m.width / scale,
                  abbL: m.actualBoundingBoxLeft / scale,
                  abbR: m.actualBoundingBoxRight / scale
                });
              });
              return out;
            }"""
        )
        browser.close()
finally:
    server.shutdown()

for row in rows[:8]:
    b = row["boxPxInCanvas"]
    ink_left = b["left"] - row["abbL"]
    ink_right = b["left"] + row["abbR"]
    print(
        f"{row['text']!r:22} dir={row['dir']} size={row['fontSizePt']:.2f}pt "
        f"box=[{b['left']:.1f}..{b['left'] + b['width']:.1f}] adv={row['advancePx']:.1f} "
        f"ink=[{ink_left:.1f}..{ink_right:.1f}]"
    )

# مقایسه با باند PSD
template = render.load_template("4")
bands = []
for node in template["layers"]:
    if node.get("text"):
        for line in node["text"]["lines"]:
            bands.append((node["name"], line["left"], line["right"]))
    for child in node.get("children", []):
        if child.get("text"):
            for line in child["text"]["lines"]:
                bands.append((child["name"], line["left"], line["right"]))
print("\nباندهای PSD (نام، چپ، راست):")
for band in bands[:10]:
    print(f"  {band[0][:20]!r:24} {band[1]:.0f} .. {band[2]:.0f}")
