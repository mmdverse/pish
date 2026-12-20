"""?v=249 — آماده‌سازی CSS برای چند نمونه در یک سند (بدون iframe).

قاعده‌های واکنش‌گرای برنامه (max-width) از @media به @container منتقل می‌شوند تا
هر «شیت» بر اساس عرض خودش چیده شود، نه عرض پنجره. قاعده‌هایی که به عناصر بیرونِ
ظرف برنامه مربوط‌اند (نوار بالا، فوتر، لایهٔ کمکی) و قاعدهٔ خودِ ظرف، در @media
می‌مانند تا رفتار صفحهٔ اصلی مو‌به‌مو همان قبلی بماند.

اجرا:  python3 tools/convert_to_container_queries.py styles.css
"""
import re
import sys

# عناصری که بیرون از ظرف برنامه (main.container) هستند یا خودشان ظرف‌اند
OUT_TOKENS = [
    r"\.topbar", r"\.nav-tabs", r"\.nav-btn", r"\.footer-icon-btn", r"\.theme-toggle-btn",
    r"#theme-toggle", r"#theme-icon", r"#copy-sheet-btn", r"\.copy-sheet-btn", r"\.copy-sheet-label",
    r"\.camac-footer", r"\.footer-", r"#footer-", r"#json-help-modal", r"\.sheet-",
    r"\.brand", r"\.icon-label", r"\.bom-fixed-head", r"\.container\b",
]
OUT_RE = re.compile("|".join(OUT_TOKENS))
THEME_RE = re.compile(r"^body(\.light-mode|:not\(\.light-mode\)|\.dark-mode)(?=[\s>+~:,{]|$)")


def split_selectors(sel):
    parts, buf, depth = [], "", 0
    for ch in sel:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(buf)
            buf = ""
        else:
            buf += ch
    parts.append(buf)
    return [p.strip() for p in parts if p.strip()]


def classify(sel):
    """(selector بازنویسی‌شده, inside|outside)"""
    # پیشوند body/html فقط «شرط تم» است؛ اگر بعد از آن عنصری داخل برنامه باشد،
    # همان سلکتور (بدون تغییر متن) به @container می‌رود تا شیت هم تم درست بگیرد.
    m = re.match(r"^(?:body|html|:root)(?![\w-])(.*)$", sel)
    if m and m.group(1).strip():
        rest = m.group(1).strip()
        return sel, "outside" if OUT_RE.search(rest) else "inside"
    if OUT_RE.search(sel) or sel in ("body", "html", ":root"):
        return sel, "outside"
    return sel, "inside"


def rewrite_theme_globals(css):
    """تم بین صفحه و شیت‌ها مشترک است و کلاسش روی body می‌نشیند؛ پس قاعده‌های
    تم (body.light-mode / body:not(.light-mode)) دست‌نخورده می‌مانند: اگر پیشوند
    body حذف شود یک پله از ویژگی کم می‌شود و رنگ خانه‌های جدول عوض می‌شود."""
    return css


def media_blocks(css):
    out = []
    for m in re.finditer(r"@media\s*([^{]+)\{", css):
        cond = m.group(1).strip()
        if "width" not in cond:
            continue
        start_open = m.end() - 1
        depth = 0
        for j in range(start_open, len(css)):
            if css[j] == "{":
                depth += 1
            elif css[j] == "}":
                depth -= 1
                if depth == 0:
                    out.append((m.start(), j + 1, start_open, j, cond))
                    break
    return out


def top_rules(body):
    rules, buf, depth = [], "", 0
    for ch in body:
        buf += ch
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                rules.append(buf)
                buf = ""
    if buf.strip():
        rules.append(buf)
    return rules


CONTAINER_OLD = """.container {
  max-width: 1360px;
  margin: 1.5rem auto;
  padding: 0 1.25rem;
}
"""

CONTAINER_NEW = """/* ?v=249 — ظرف برنامه: پدینگ به لایهٔ داخلی منتقل شد تا «عرض ظرف» که
   @container اندازه می‌گیرد دقیقاً همان عرضی باشد که قبلاً @media می‌دید.
   خودِ ظرف هم container-type می‌گیرد تا شیت‌ها هم بتوانند از همین قاعده‌ها
   استفاده کنند (هر شیت یک ظرف با عرض خودش). */
.container {
  max-width: 1360px;
  margin: 1.5rem auto;
  padding: 0;
  container-type: inline-size;
}

.container-pad {
  padding: 0 1.25rem;
}
"""

MOBILE_OLD = """  .container {
    padding: 0 0.75rem;
    margin: 1rem auto;
  }"""

MOBILE_NEW = """  .container {
    margin: 1rem auto;
  }

  .container-pad {
    padding: 0 0.75rem;
  }"""


def apply_container_layout(css):
    assert CONTAINER_OLD in css, "بلوک .container پیدا نشد"
    css = css.replace(CONTAINER_OLD, CONTAINER_NEW, 1)
    assert MOBILE_OLD in css, "بلوک موبایل .container پیدا نشد"
    return css.replace(MOBILE_OLD, MOBILE_NEW, 1)


def main(path):
    css = rewrite_theme_globals(open(path).read())
    css = apply_container_layout(css)
    stats = {"in": 0, "out": 0, "converted": 0, "kept": 0}
    chunks = []
    for start, end, open_idx, close_idx, cond in reversed(media_blocks(css)):
        body = css[open_idx + 1:close_idx]
        inside, outside = [], []
        for rule in top_rules(body):
            if "{" not in rule:
                continue
            sel, _, decl = rule.partition("{")
            decl = decl.rstrip().rstrip("}")
            ins, outs = [], []
            for s in split_selectors(sel):
                s2, where = classify(s)
                (ins if where == "inside" else outs).append(s2)
            if ins:
                inside.append((ins, decl))
            if outs:
                outside.append((outs, decl))
        if not inside:
            stats["kept"] += 1
            continue
        stats["converted"] += 1
        stats["in"] += sum(len(a) for a, _ in inside)
        stats["out"] += sum(len(a) for a, _ in outside)

        def render(pairs):
            return "\n".join(f"  {', '.join(sels)} {{{decl}}}" for sels, decl in pairs)

        chunk = ""
        if outside:
            chunk += f"@media {cond} {{\n{render(outside)}\n}}\n\n"
        chunk += f"@container {cond} {{\n{render(inside)}\n}}\n"
        chunks.append((start, end, chunk))
    for start, end, chunk in chunks:
        css = css[:start] + chunk + css[end:]
    open(path, "w").write(css)
    print(stats)
    print("leftover width media blocks:", len(media_blocks(css)))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "styles.css")
