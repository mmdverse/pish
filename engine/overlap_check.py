"""شناساگر هم‌پوشانی متن‌ها در رندر واقعی (برای هر قالب).

    python3 engine/overlap_check.py            # همهٔ قالب‌ها
    python3 engine/overlap_check.py 5 6        # فقط چند قالب

خروجی: فهرست جفت‌هایی که کادر متن‌شان بیشتر از آستانه روی هم می‌افتد، همراه با
متن کوتاه‌شده و میزان هم‌پوشانی. ابزار فقط گزارش می‌دهد؛ حذف/اصلاح در plan.js و
renderer.js انجام می‌شود.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from camak_pdf import render  # noqa: E402

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
IDS = ["0", "1", "2", "3", "4", "5", "6", "7", "10"]

PROBE = """
() => {
  const canvas = document.querySelector('.psd-canvas');
  if (!canvas) return { error: 'no canvas' };
  const cb = canvas.getBoundingClientRect();
  const k = 595.276 / 2480; const cpd = (k * 96) / 72;
  const boxes = [...document.querySelectorAll('.psd-text')].map((e) => {
    const r = e.getBoundingClientRect();
    return { t: e.textContent.trim().slice(0, 34),
             x0: (r.left - cb.left) / cpd, x1: (r.right - cb.left) / cpd,
             y0: (r.top - cb.top) / cpd, y1: (r.bottom - cb.top) / cpd };
  });
  const hits = [];
  for (let a = 0; a < boxes.length; a += 1) {
    for (let b = a + 1; b < boxes.length; b += 1) {
      const A = boxes[a], B = boxes[b];
      const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
      const h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
      if (w > 12 && h > 12) {
        const areaA = (A.x1 - A.x0) * (A.y1 - A.y0);
        const areaB = (B.x1 - B.x0) * (B.y1 - B.y0);
        const ratio = (w * h) / Math.min(areaA, areaB);
        hits.push({ a: A.t, b: B.t, w: Math.round(w), h: Math.round(h), ratio: Number(ratio.toFixed(2)) });
      }
    }
  }
  return { count: boxes.length, hits };
}
"""


def check(template_id: str, data: dict) -> dict:
    from playwright.sync_api import sync_playwright

    server, port = render.serve(ROOT)
    try:
        staging = ROOT / "engine" / "out" / ".stage" / f"overlap-{template_id}.html"
        render.build_html([template_id], data, 300, staging)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={"width": 1200, "height": 1600})
            page.goto(f"http://127.0.0.1:{port}/engine/out/.stage/overlap-{template_id}.html", wait_until="networkidle")
            page.wait_for_function("() => window.__render !== undefined", timeout=60000)
            result = page.evaluate(PROBE)
            browser.close()
        return result
    finally:
        server.shutdown()


def main(args: list[str]) -> int:
    """آرگومان‌ها: شناسهٔ قالب‌ها و/یا `--data path/to/invoice.json`."""
    ids: list[str] = []
    data_path = HERE / "data" / "sample_invoice.json"
    it = iter(args)
    for arg in it:
        if arg == "--data":
            data_path = Path(next(it)).expanduser()
        else:
            ids.append(arg)
    if not ids:
        ids = IDS
    data = json.loads(data_path.read_text(encoding="utf-8"))
    print(f"دادهٔ آزمون: {data_path.name}")
    total = 0
    for template_id in ids:
        result = check(template_id, data)
        hits = result.get("hits", [])
        total += len(hits)
        print(f"[{template_id:>2}] {result.get('count', 0)} گرهٔ متنی، {len(hits)} هم‌پوشانی")
        for hit in hits:
            print(f"     {hit['ratio']:.2f} {hit['w']}x{hit['h']}  «{hit['a']}»  ×  «{hit['b']}»")
    print("جمع هم‌پوشانی‌ها:", total)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
