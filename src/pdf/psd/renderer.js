/**
 * موتور رندر قالب‌های PSD با متن واقعی — نسخهٔ مشترک وب/CLI.
 *
 * ورودی: ساختار استخراج‌شده از PSD (assets/psd/templates/<id>.json)
 * خروجی: HTML با مختصات مطلق که در چاپ (Chromium) دقیقاً صفحهٔ PSD را بازمی‌سازد.
 *
 * اصول:
 *  • مختصات هر لایه مستقیماً از PSD می‌آید (پیکسل سند) و با ضریب ثابت
 *    `ptPerPx = 72 / dpi` به پوینت تبدیل می‌شود؛ هیچ مقیاس‌کردن ثانویه‌ای نیست.
 *  • گرافیک ثابت = همان رستر لایه‌های PSD (کیفیت اصلی، بدون بازسازی).
 *  • متن‌ها همیشه متن واقعی‌اند: یک div برای هر خط، با فونت/وزن/اندازه/رنگ/
 *    tracking از دادهٔ موتور متنی PSD.
 *  • جای‌گذاری بر پایهٔ «باند جوهر» اندازه‌گیری‌شده از رستر خودِ لایه است؛
 *    با متریک‌های واقعی فونت در مرورگر به baseline و لبهٔ جوهر تبدیل می‌شود.
 */

export const DEFAULT_DPI = 300;

/** ابعاد کاغذ نهایی (A4) به پوینت. همهٔ صفحات به این اندازه نرمال می‌شوند. */
export const PAGE_PT = { width: 595.276, height: 841.89 };

/**
 * کالیبراسیون خط پایه (نسبت به اندازهٔ فونت). از مقایسهٔ رستر PDF با رستر PSD
 * اندازه‌گیری شده است: جوهر Photoshop حدود ۰٫۰۶۷em بالاتر از خط پایهٔ محاسباتی
 * ما می‌افتد؛ این ضریب همان اختلاف را جبران می‌کند.
 */
export const BASELINE_BIAS_PX = 0.069;

/** فونت‌های طراحی و نگاشت وزن‌ها (به‌دلیل نبود فایل Medium/DemiBold/Black). */
export const FONT_STACK = 'IRANSansX';

/**
 * نگاشت نام فونت PSD به وزن CSS. نُه وزن رسمی IRANSansX در پروژه هست و
 * نام وزن در PSD مستقیماً به وزن عددی خودش می‌رود (بدون جانشینی).
 * تنها استثنا BunueloCleanPro-Thin است که فایلش در دست نیست و صریحاً به
 * نزدیک‌ترین وزن خودمان (Thin ۱۰۰) نگاشت می‌شود.
 */
export const WEIGHT_MAP = {
  'IRANSansX-Thin': { weight: 100, exact: true },
  'IRANSansX-UltraLight': { weight: 200, exact: true },
  'IRANSansX-Light': { weight: 300, exact: true },
  'IRANSansX-Regular': { weight: 400, exact: true },
  'IRANSansX-Medium': { weight: 500, exact: true },
  'IRANSansX-DemiBold': { weight: 600, exact: true },
  'IRANSansX-Bold': { weight: 700, exact: true },
  'IRANSansX-ExtraBold': { weight: 800, exact: true },
  'IRANSansX-Black': { weight: 900, exact: true },
  'BunueloCleanPro-Thin': { weight: 100, exact: false, fallback: 'IRANSansX-Thin' }
};

/** وزن‌ها → نام فایل فونت (منبع واحد؛ CLI و مرورگر از همین می‌سازند). */
export const WEIGHT_FILES = Object.entries(WEIGHT_MAP)
  .filter(([, def]) => def.exact)
  .map(([name, def]) => ({ weight: def.weight, name, file: `${name}.ttf` }))
  .sort((a, b) => a.weight - b.weight);

/* ───────────────────────── کمکی‌های ویرایش چیدمان ───────────────────────── */

/** نام رسمی فونت برای یک وزن CSS (برای ویرایش دستی ضخامت). */
export function fontForWeight(weight, fallback = 'IRANSansX-Regular') {
  const wanted = Number(weight);
  if (!Number.isFinite(wanted)) return fallback;
  const match = Object.entries(WEIGHT_MAP).find(([, def]) => def.exact && def.weight === wanted);
  return match ? match[0] : fallback;
}

/** CSS جابه‌جایی/مقیاس یک لایهٔ ویرایش‌شده (واحد: پوینت کاغذ). */
function editTransformCss(edit, k) {
  if (!edit) return '';
  const dx = Number(edit.dx) || 0;
  const dy = Number(edit.dy) || 0;
  const scale = Number(edit.scale) || 1;
  const parts = [];
  if (dx || dy) parts.push(`translate(${px(dx, k)}, ${px(dy, k)})`);
  if (scale !== 1) parts.push(`scale(${scale.toFixed(4)})`);
  return parts.length ? `transform:${parts.join(' ')};transform-origin:center center` : '';
}

/** استایل لایهٔ متنی پس از ویرایش دستی (اندازه/وزن/رنگ/tracking). */
function styleWithEdit(baseStyle, edit) {
  if (!edit) return baseStyle;
  const next = { ...baseStyle };
  if (edit.fontSize !== undefined) next.size = Number(edit.fontSize);
  if (edit.weight !== undefined) next.font = fontForWeight(edit.weight, baseStyle.font);
  if (edit.color !== undefined) {
    next.cssColor = edit.color;
    next.color = edit.color;
  }
  if (edit.tracking !== undefined) next.tracking = Number(edit.tracking);
  return next;
}

/**
 * گرهٔ متنی را با ویرایش دستی بازمی‌سازد.
 * اگر متن عوض شده باشد، لایه به یک خط جدید با همان باند (پوشای همهٔ خطوط) و
 * همان استایل تبدیل می‌شود؛ در غیر این صورت فقط استایل ران‌ها ویرایش می‌شود.
 */
export function nodeWithEdit(node, edit) {
  if (!edit || !node || !node.text || !node.text.lines || !node.text.lines.length) return node;
  const text = node.text;
  const lines = text.lines;

  if (typeof edit.text === 'string') {
    const firstRun = (lines[0].runs && lines[0].runs[0]) || null;
    const baseStyle = (firstRun && firstRun.style) || {};
    const style = styleWithEdit(baseStyle, edit);
    const left = Math.min(...lines.map((l) => l.left));
    const right = Math.max(...lines.map((l) => l.right));
    const top = Math.min(...lines.map((l) => l.top));
    const bottom = Math.max(...lines.map((l) => l.bottom));
    const line = {
      index: 0,
      text: edit.text,
      left,
      right,
      top,
      bottom,
      width: right - left,
      height: bottom - top,
      runs: [{ text: edit.text, style }]
    };
    return {
      ...node,
      editAlign: edit.align,
      text: { ...text, raw: edit.text, paragraphs: [edit.text], lines: [line] }
    };
  }

  return {
    ...node,
    editAlign: edit.align,
    text: {
      ...text,
      lines: lines.map((line) => ({
        ...line,
        runs: (line.runs && line.runs.length
          ? line.runs
          : [{ text: line.text, style: {} }]
        ).map((run) => ({ ...run, style: styleWithEdit(run.style || {}, edit) }))
      }))
    }
  };
}

const RTL_RE = /[\u0600-\u06FF\u0750-\u077F\u200c]/;

export function isRtlText(text) {
  return RTL_RE.test(text);
}

export function toFaDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

export function formatToman(value, suffix = ' تومان') {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return '—';
  return toFaDigits(Math.round(n).toLocaleString('en-US')) + suffix;
}

/* ─────────────────────────── اندازه‌گیری متن ─────────────────────────── */

let inkCanvas = null;

/**
 * جوهر متن را با رستر کردن واقعی روی canvas اندازه می‌گیرد (لبه‌های جوهر، نه
 * متریک‌های نظری). دلیل: Chromium برای متن راست‌به‌چپ `actualBoundingBoxRight`
 * را برابر انتهای پیشروی برمی‌گرداند و همین باعث چند پیکسل خطا می‌شد.
 * خروجی در «پیکسل طراحی».
 */
export function measureInk(text, style, sizePx, cssPerDesign) {
  const cssSize = sizePx * cssPerDesign;
  const scale = 2; // برای دقت زیرپیکسلی
  if (!inkCanvas) {
    inkCanvas = document.createElement('canvas');
  }
  const ctx = inkCanvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${style.weight} ${cssSize * scale}px "${FONT_STACK}"`;
  ctx.direction = style.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  const m = ctx.measureText(text);
  const advance = m.width;
  const padX = Math.ceil(cssSize * scale);
  const width = Math.ceil(advance + padX * 2);
  const height = Math.ceil(cssSize * scale * 2.2);
  const baseline = Math.ceil(cssSize * scale * 1.6);
  inkCanvas.width = width;
  inkCanvas.height = height;
  ctx.clearRect(0, 0, width, height);
  ctx.font = `${style.weight} ${cssSize * scale}px "${FONT_STACK}"`;
  ctx.direction = style.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#000';
  const originX = style.rtl ? padX + advance : padX;
  ctx.fillText(text, originX, baseline);
  const data = ctx.getImageData(0, 0, width, height).data;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const unit = scale * cssPerDesign;
  if (maxX < 0) {
    return { advance: advance / cssPerDesign, inkLeft: 0, inkRight: 0, inkAscent: 0, inkDescent: 0 };
  }
  return {
    advance: advance / cssPerDesign,
    inkLeft: (minX - padX) / unit,
    inkRight: (maxX - padX) / unit,
    inkAscent: (baseline - minY) / unit,
    inkDescent: (maxY - baseline) / unit
  };
}

let measureCanvas = null;

function ctxFor(weight, sizePx) {
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
    measureCanvas.width = 8;
    measureCanvas.height = 8;
  }
  const ctx = measureCanvas.getContext('2d');
  ctx.font = `${weight} ${sizePx}px "${FONT_STACK}"`;
  return ctx;
}

/**
 * متریک‌های یک رشته در فونت طراحی.
 * بر اساس آزمون واقعی در Chromium:  ink_left = x0 − abbLeft ، ink_right = x0 + abbRight
 * و baseline درون جعبهٔ خط = (lineHeight − (fbAsc+fbDesc))/2 + fbAsc
 */
export function measureRun(text, style, sizePx, cssPxPerDesignPx = 1) {
  // اندازه‌گیری در همان اندازهٔ نهایی (px کاغذ) انجام می‌شود تا hinting و
  // گِردکردن پیکسلیِ Chromium دقیقاً مثل چاپ باشد؛ سپس به پیکسل طراحی برمی‌گردد.
  const measureSize = sizePx * cssPxPerDesignPx;
  const ctx = ctxFor(style.weight, measureSize);
  ctx.direction = style.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  const m = ctx.measureText(text);
  const unit = cssPxPerDesignPx || 1;
  return {
    advance: m.width / unit,
    inkLeft: -m.actualBoundingBoxLeft / unit, // نسبت به مبدأ پیشروی
    inkRight: m.actualBoundingBoxRight / unit,
    inkAscent: m.actualBoundingBoxAscent / unit,
    inkDescent: m.actualBoundingBoxDescent / unit,
    fontAscent: m.fontBoundingBoxAscent / unit,
    fontDescent: m.fontBoundingBoxDescent / unit
  };
}

/**
 * چیدمان چند ران استایل روی یک خط را از خود مرورگر می‌پرسد.
 * دلیل: ترتیب بصری ران‌ها در متن دوجهته (فارسی + لاتین + عدد) فقط با الگوریتم
 * bidi مرورگر درست می‌شود؛ ما همان را اندازه می‌گیریم و سپس ران‌ها را به‌صورت
 * divهای مستقل می‌چینیم (چون span داخل یک div در چاپ Chromium گاهی فاصله‌گذاری
 * را خراب می‌کند).
 */
let probeHost = null;

export function measureRunsLayout(runs, style, sizePx) {
  if (!probeHost) {
    probeHost = document.createElement('div');
    probeHost.setAttribute('aria-hidden', 'true');
    probeHost.style.cssText =
      'position:absolute;left:-100000px;top:-100000px;visibility:hidden;pointer-events:none;white-space:nowrap';
    document.body.appendChild(probeHost);
  }
  const host = document.createElement('div');
  host.style.cssText = `position:absolute;left:0;top:0;white-space:nowrap;font-family:"${FONT_STACK}";font-size:${sizePx}px;font-weight:${style.weight};direction:${style.rtl ? 'rtl' : 'ltr'}`;
  const spans = runs.map((run) => {
    const el = document.createElement('span');
    el.textContent = run.text;
    const rs = styleForRun(run);
    el.style.fontWeight = String(rs.weight);
    el.style.color = rs.color;
    host.appendChild(el);
    return el;
  });
  probeHost.appendChild(host);
  const base = host.getBoundingClientRect();
  const offsets = spans.map((el) => el.getBoundingClientRect().left - base.left);
  const width = base.width;
  probeHost.removeChild(host);
  return { offsets, width };
}

/**
 * عرض پیشروی (advance) یک خط را با خود مرورگر و در اندازهٔ نهایی می‌سنجد.
 * چون همان DOM چاپ می‌شود، این عدد دقیقاً همان عرضی است که در PDF می‌نشیند.
 * خروجی: پیکسل طراحی.
 */
let advanceHost = null;

export function measureAdvanceDom(innerHtml, style, sizePx, k) {
  if (!advanceHost) {
    advanceHost = document.createElement('div');
    advanceHost.setAttribute('aria-hidden', 'true');
    advanceHost.style.cssText =
      'position:absolute;left:-100000px;top:-100000px;visibility:hidden;pointer-events:none';
    document.body.appendChild(advanceHost);
  }
  const ptSize = sizePx * k;
  const el = document.createElement('div');
  el.style.cssText =
    `position:absolute;left:0;top:0;white-space:pre;font-family:"${FONT_STACK}";font-size:${ptSize}pt;` +
    `font-weight:${style.weight};direction:${style.rtl ? 'rtl' : 'ltr'};` +
    'font-kerning:normal;font-variant-ligatures:normal;text-rendering:geometricPrecision';
  el.innerHTML = innerHtml;
  advanceHost.appendChild(el);
  const widthCss = el.getBoundingClientRect().width; // px کاغذ (96dpi)
  advanceHost.removeChild(el);
  const cssPerDesign = (k * 96) / 72;
  return widthCss / cssPerDesign;
}

/* ─────────────────────────── ساخت لایه‌ها ─────────────────────────── */

function traverse(nodes, visit, inheritedVisible = true, path = []) {
  for (const node of nodes) {
    const effective = inheritedVisible && node.visible !== false;
    const nodePath = [...path, node.name];
    visit(node, { path: nodePath, psdVisible: effective });
    if (node.children && node.children.length) traverse(node.children, visit, effective, nodePath);
  }
}

export function flatten(nodes) {
  const out = [];
  traverse(nodes, (node, ctx) => out.push({ node, ...ctx }));
  return out;
}

/* ─────────────────────────── رندر صفحه ─────────────────────────── */

function px(value, k) {
  return `${(value * k).toFixed(3)}pt`;
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function layerAssetUrl(base, templateId, asset) {
  return `${base.replace(/\/$/, '')}/${templateId}/${asset}`;
}

/** فونت‌هایی که فایل رسمی ندارند و نگاشت صریح دارند (برای گزارش، نه جانشینی خاموش). */
const SUBSTITUTIONS_SEEN = new Set();

export function substitutedFonts() {
  return [...SUBSTITUTIONS_SEEN];
}

function styleForRun(run) {
  // ران‌ها ممکن است به‌صورت {text, style} یا خودِ style بیایند؛ هر دو پشتیبانی می‌شوند.
  const source = run && run.style && typeof run.style === 'object' ? run.style : run;
  const mapped = WEIGHT_MAP[source.font] || WEIGHT_MAP['IRANSansX-Regular'];
  if (!WEIGHT_MAP[source.font]) {
    SUBSTITUTIONS_SEEN.add(`${source.font} → IRANSansX-Regular (نگاشت پیش‌فرض)`);
  } else if (!mapped.exact) {
    SUBSTITUTIONS_SEEN.add(`${source.font} → ${mapped.fallback || 'IRANSansX'} ${mapped.weight}`);
  }
  return {
    font: source.font,
    weight: mapped.weight,
    exact: mapped.exact,
    size: Number(source.size) || 0,
    color: source.cssColor || '#000000',
    tracking: Number(source.tracking) || 0,
    rtl: isRtlText((run && run.text) ?? '')
  };
}

/**
 * یک خط متن را به یک یا چند div (به‌ازای هر ران استایل) تبدیل می‌کند و
 * مختصات را طوری می‌چیند که جوهر متن روی باند PSD بیفتد.
 */
/**
 * فونت‌های سند را در همین صفحه بارگذاری می‌کند تا «اندازه‌گیری عرض متن» با
 * فونت جانشین انجام نشود.
 *
 * چرا لازم است؟ عرض هر خط با یک span نامرئی اندازه‌گیری می‌شود (measureAdvanceDom).
 * اگر فونت هنوز لود نشده باشد، مرورگر با فونت سیستم اندازه می‌گیرد؛ نتیجه در
 * پیش‌نمایش ویرایشگر کمی پهن‌تر از PDF می‌شود و متن با letter-spacing منفی
 * «چسبیده» به نظر می‌رسد. پس قبل از ساخت صفحات، فونت‌ها را لود می‌کنیم.
 */
let fontsPreloaded = null;
export async function preloadFonts(fontsCss = '') {
  if (fontsPreloaded) return fontsPreloaded;
  fontsPreloaded = (async () => {
    if (typeof document === 'undefined') return;
    if (fontsCss && !document.getElementById('pf-fonts-preload')) {
      const style = document.createElement('style');
      style.id = 'pf-fonts-preload';
      style.textContent = fontsCss;
      document.head.appendChild(style);
    }
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;white-space:pre';
    for (const item of WEIGHT_FILES) {
      const span = document.createElement('span');
      span.style.cssText = `font-family:"${FONT_STACK}";font-weight:${item.weight};font-size:20pt;`;
      span.textContent = 'آزمون فونت ۱۲۳ ABC';
      host.appendChild(span);
    }
    document.body.appendChild(host);
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
    } catch (error) {
      /* بی‌صدا */
    }
    host.remove();
  })();
  return fontsPreloaded;
}

/**
 * خطوطی که در PSD دو ستون‌اند با «فاصله‌های بلند» (سه فاصله یا بیشتر / tab)
 * از هم جدا شده‌اند. جدا کردنشان از هم لازم است، وگرنه با کشیدن فاصله‌ها
 * (word-spacing) هر خط به اندازهٔ خودش پهن می‌شود و ستون‌ها هم‌تراز نمی‌مانند.
 */
function splitColumnSegments(raw) {
  return String(raw || '')
    .split(/(?: {3,}|\t+)/)
    .map((part) => part.trim())
    .filter((part) => part.length);
}

const medianOf = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};


function textDivCss(leftPx, topPx, sizePx, lineHeight, style, k, wordSpacingPx, extraLetterPx = 0) {
  const letterSpacing = (style.tracking / 1000) * sizePx + extraLetterPx;
  return [
    `left:${px(leftPx, k)}`,
    `top:${px(topPx, k)}`,
    `font-size:${(sizePx * k).toFixed(3)}pt`,
    `line-height:${(lineHeight * k).toFixed(3)}pt`,
    `font-weight:${style.weight}`,
    `color:${style.color}`,
    letterSpacing ? `letter-spacing:${(letterSpacing * k).toFixed(3)}pt` : '',
    wordSpacingPx ? `word-spacing:${(wordSpacingPx * k).toFixed(3)}pt` : '',
    `direction:${style.rtl ? 'rtl' : 'ltr'}`
  ]
    .filter(Boolean)
    .join(';');
}

function layoutLine(line, k, warnings, path, layerInfo, extraCss = '', dataAttrs = '') {
  const runs = (line.runs && line.runs.length
    ? line.runs
    : [{ text: line.text, style: { font: 'IRANSansX-Regular', size: 45, cssColor: '#000000', tracking: 0 } }]
  ).filter((r) => (r.text ?? '').length);

  if (!runs.length) return '';

  // خطِ با باند جوهر تباهیده (عرض نزدیک صفر) در PSD اندازه‌گیری نشده و اگر
  // رندر شود روی متن‌های همسایه می‌افتد؛ رد می‌شود و در گزارش ثبت می‌گردد.
  const bandWidthPx = line.right - line.left;
  const bandSize = Number((runs[0].style && runs[0].style.size) || 45);
  if (bandWidthPx < bandSize * 0.4) {
    warnings.push({ path, message: 'خط با باند جوهر نامعتبر نادیده گرفته شد.', text: String(line.text || '').slice(0, 40) });
    return '';
  }

  const dominant = runs.reduce((a, b) => ((b.text || '').length > (a.text || '').length ? b : a), runs[0]);
  const style = styleForRun({ ...dominant.style, text: line.text });
  const sizePx = style.size || 45;
  const lineHeight = sizePx * 1.2;

  const cssPerDesign = (k * 96) / 72;
  const metrics = measureRun(line.text, style, sizePx, cssPerDesign);

  // ── عمودی: مرکز جوهر خط روی مرکز باند جوهر PSD + کالیبراسیون اندازه‌گیری‌شده ──
  // BASELINE_BIAS_PX نسبتِ «اختلاف سیستماتیک» است که از مقایسهٔ رستر خروجی با
  // رستر PSD اندازه‌گیری شده (نه حدس)؛ با اندازهٔ فونت مقیاس می‌گیرد.
  const targetCenter = (line.top + line.bottom) / 2;
  const baseline =
    targetCenter + (metrics.inkAscent - metrics.inkDescent) / 2 + BASELINE_BIAS_PX * sizePx;
  const fontMetrics = measureRun(line.text, style, sizePx, cssPerDesign);
  const baselineFromTop =
    (lineHeight - (fontMetrics.fontAscent + fontMetrics.fontDescent)) / 2 + fontMetrics.fontAscent;
  const topPx = baseline - baselineFromTop;

  // ── خط دو‌ستونی (فاصله‌های بلند در PSD): هر ستون با لنگر افقی خودش ──
  // ستون‌های سطرهای مختلف با کشیدن فاصله‌ها هم‌تراز نمی‌شوند؛ پس هر ستون جدا
  // رندر می‌شود: ستون راست روی لبهٔ راستِ PSD و ستون چپ روی لبهٔ راستِ خودش.
  const segments = splitColumnSegments(line.text || '');
  const columns = layerInfo && layerInfo.columns;
  if (segments.length >= 2 && columns) {
    const count = segments.length;
    return segments
      .map((segment, index) => {
        const chars = Math.max(1, [...segment].length - 1);
        let width = measureAdvanceDom(escapeHtml(segment), style, sizePx, k);
        // ستون راست باید پیش از «شکاف امن» تمام شود تا به ستون چپ نچسبد؛
        // ستون چپ هم نباید از لبهٔ چپ باند بیرون بزند. اختلاف عرض (فونت ما در
        // برابر فونت PSD) با letter-spacing خیلی کم جبران می‌شود.
        const gutter = 1.15 * sizePx;
        let extraLetter = 0;
        if (index === 0) {
          const maxWidth = columns.right - columns.left - gutter;
          if (width > maxWidth) {
            extraLetter = Math.max(-0.12 * sizePx, (maxWidth - width) / chars);
            width = maxWidth;
          }
        } else if (index === count - 1) {
          const minLeft = line.left - (count === 2 ? 0 : 0);
          if (columns.left - width < minLeft) {
            extraLetter = (width - (columns.left - minLeft)) / chars;
            width = columns.left - minLeft;
          }
        }
        // ستون اول روی لبهٔ راستِ PSD، ستون آخر روی لبهٔ راستِ خودش، و ستون‌های
        // میانی (به‌ندرت) به‌طور یکنواخت بین این دو تقسیم می‌شوند.
        const spanCols = columns.left - columns.right;
        const segLeft =
          index === 0
            ? columns.right - width
            : index === count - 1
              ? columns.left - width
              : columns.left + (index / count) * spanCols - width;
        const css = [textDivCss(segLeft, topPx, sizePx, lineHeight, style, k, 0, extraLetter), extraCss]
          .filter(Boolean)
          .join(';');
        return `<div class="psd-text"${dataAttrs} data-col="${index}" style="${css}">${escapeHtml(segment)}</div>`;
      })
      .join('');
  }

  // ── افقی: لنگَر افقی از PSD یا از باند جوهر ──
  const inner = runs
    .map((run) => {
      const rs = styleForRun(run);
      const css = [
        rs.weight !== style.weight ? `font-weight:${rs.weight}` : '',
        rs.color !== style.color ? `color:${rs.color}` : ''
      ]
        .filter(Boolean)
        .join(';');
      return css ? `<span style="${css}">${escapeHtml(run.text)}</span>` : escapeHtml(run.text);
    })
    .join('');

  // فاصله‌های ابتدا/انتهای متن نباید در لنگر افقی حساب شوند (در PSD هم نیستند)
  const trimmedRuns = runs.map((run, index) => ({
    ...run,
    text:
      (index === 0 ? String(run.text).replace(/^\s+/, '') : run.text).replace(
        index === runs.length - 1 ? /\s+$/ : /$^/,
        ''
      )
  }));
  const innerTrimmed = trimmedRuns
    .map((run) => {
      const rs = styleForRun(run);
      const css = [rs.weight !== style.weight ? `font-weight:${rs.weight}` : '', rs.color !== style.color ? `color:${rs.color}` : '']
        .filter(Boolean)
        .join(';');
      return css ? `<span style="${css}">${escapeHtml(run.text)}</span>` : escapeHtml(run.text);
    })
    .join('');
  const advancePx = measureAdvanceDom(innerTrimmed, style, sizePx, k);
  const anchor = (layerInfo && layerInfo.anchor) || {};
  // ── عرض فاصله‌ها: Photoshop فاصله‌های تایپی طرح را پهن‌تر از Chromium می‌چیند
  //    (خطوط دوستونی با فاصله‌های پرکننده). اختلاف را با word-spacing جبران
  //    می‌کنیم تا عرض خط دقیقاً روی باند جوهر خودِ PSD بیفتد.
  const bandWidth = line.right - line.left;
  const spaceCount = (line.text.match(/ /g) || []).length;
  const charGaps = Math.max(1, [...String(line.text).trim()].length - 1);
  const delta = bandWidth - advancePx;
  const alignOverride = (layerInfo && layerInfo.align) || null;
  // اختلاف عرض خطِ ما با باند جوهر PSD اول با فاصلهٔ بین کلمات (تا سقف
  // نصفِ اندازهٔ فونت) و بقیه‌اش با فاصلهٔ حروف جبران می‌شود؛ اگر همه‌اش روی
  // فاصلهٔ کلمات بریزد، جمله‌های دو‌کلمه‌ای مثل «درباره ما» شکافی زشت می‌گیرند.
  const noStretch = Boolean(layerInfo && layerInfo.noStretch);
  let wordSpacingPx = 0;
  let extraLetterPx = 0;
  if (!noStretch && !alignOverride && Math.abs(delta) > 0.5) {
    const maxWordTotal = 0.5 * sizePx * spaceCount;
    const minWordTotal = -0.25 * sizePx * spaceCount; // فاصلهٔ کلمات هرگز بیشتر از این جمع نمی‌شود
    const wordTotal = Math.max(minWordTotal, Math.min(maxWordTotal, delta));
    if (spaceCount) wordSpacingPx = wordTotal / spaceCount;
    const rest = delta - wordTotal;
    extraLetterPx = Math.max(-0.08 * sizePx, Math.min(0.9 * sizePx, rest / charGaps));
  }
  let leftPx;
  const anchorEdge = (layerInfo && layerInfo.anchorEdge) || null;
  if (noStretch && anchorEdge && anchorEdge.side === 'left' && Number.isFinite(anchorEdge.left)) {
    // ستونِ چپ‌چینِ طراحی: همهٔ مقدارها از همان لبهٔ چپ شروع می‌شوند.
    leftPx = anchorEdge.side === 'left' ? anchorEdge.left : line.left;
  } else if (noStretch && anchorEdge && anchorEdge.side === 'right' && Number.isFinite(anchorEdge.right)) {
    leftPx = style.rtl ? anchorEdge.right - advancePx : line.left;
  } else if (noStretch) {
    leftPx = style.rtl ? line.right - advancePx : line.left;
  } else if (alignOverride === 'center') {
    leftPx = (line.left + line.right) / 2 - advancePx / 2;
  } else if (alignOverride === 'right') {
    leftPx = line.right - advancePx;
  } else if (alignOverride === 'left') {
    leftPx = line.left;
  } else if (wordSpacingPx || extraLetterPx) {
    leftPx = line.left;
  } else if (anchor.mode === 'center') {
    // پاراگراف وسط‌چین: مرکز باند جوهر PSD
    leftPx = (line.left + line.right) / 2 - advancePx / 2;
  } else if (style.rtl) {
    // پاراگراف راست‌چین: لبهٔ راست پیشروی روی لبهٔ راست باند جوهر PSD
    leftPx = line.right - advancePx;
  } else {
    leftPx = line.left;
  }

  if (runs.length > 1) {
    const sizes = new Set(runs.map((r) => Number(r.style.size)));
    if (sizes.size > 1) {
      warnings.push({ path, message: 'اندازهٔ فونت ران‌های یک خط متفاوت است؛ اندازه‌گیری با ران غالب انجام شد.' });
    }
  }

  const css = [textDivCss(leftPx, topPx, sizePx, lineHeight, style, k, wordSpacingPx, extraLetterPx), extraCss]
    .filter(Boolean)
    .join(';');
  return `<div class="psd-text"${dataAttrs} style="${css}">${inner}</div>`;
}

function layerLayoutInfo(node) {
  const text = node.text;
  const transform = text.transform || [1, 0, 0, 1, 0, 0];
  const justification = (text.paragraphRuns && text.paragraphRuns[0] && text.paragraphRuns[0].justification) ?? 0;
  const firstLine = text.lines && text.lines[0];
  const rtl = isRtlText(firstLine ? firstLine.text : text.raw || '');
  let anchor = { mode: 'paragraph' };
  if (justification === 2) anchor = { mode: 'center', x: transform[4] };
  else if (justification === 0 || justification === 3 || justification === 4) anchor = { mode: 'point', x: transform[4] };
  return {
    baselineTy: transform[5],
    firstLineBottom: firstLine ? firstLine.bottom : null,
    anchor,
    rtl,
    justification
  };
}

function renderTextField(node, k, warnings, edit = null, replaceLines = null, replaceAnchor = null, forcedNoStretch = false) {
  const text = node.text;
  if (!text || !text.lines || !text.lines.length) return '';
  // ?v=276 — جای‌گذاری «سطر‌به‌سطر»: متن فرم روی همان باند‌های PSD می‌نشیند تا
  // ردیف‌های چندسطری (مثل «سیم بکسل» یا «تراول کابل») چیدمان خود را از دست ندهند.
  if (Array.isArray(replaceLines) && replaceLines.length) {
    const lines = text.lines.map((line, index) => {
      if (replaceLines[index] === undefined || replaceLines[index] === null) return line;
      const runs = (line.runs && line.runs.length ? line.runs : [{}]).map((run, runIndex) => ({
        ...run,
        text: runIndex === 0 ? String(replaceLines[index]) : ''
      }));
      return { ...line, text: String(replaceLines[index]), runs };
    });
    const changed =
      replaceLines.filter((value, index) => value !== undefined && String(value) !== String((text.lines[index] || {}).text || ''))
        .length > 0;
    return renderTextField({ ...node, text: { ...text, lines } }, k, warnings, edit, null, replaceAnchor, changed);
  }
  const info = layerLayoutInfo(node);
  // ?v=276 — خطی که متنش از فرم می‌آید نباید به عرض باند PSD «کشیده» شود
  // (وگرنه «سه درب» با شکاف زشت بین دو کلمه چاپ می‌شود). لبهٔ لنگر از خود طرح.
  const changedLines = forcedNoStretch;
  if (changedLines) {
    info.noStretch = true;
    info.anchorEdge = replaceAnchor || null;
  }

  // ── خطوط دو‌ستونی: لبهٔ راست هر ستون را از خودِ باندهای PSD دربیاور ──
  // ستون راست روی «راست‌ترین لبه» و ستون چپ روی «راست‌ترین لبهٔ متن چپ» می‌نشیند؛
  // میانهٔ این دو در همهٔ خطوط، ستون‌ها را کاملاً هم‌تراز می‌کند.
  const rights = [];
  const leftEdges = [];
  for (const line of text.lines) {
    const segments = splitColumnSegments(line.text || '');
    if (segments.length < 2) continue;
    const runStyle = (line.runs && line.runs[0] && line.runs[0].style) || {};
    const style = styleForRun({ ...runStyle, text: line.text });
    const size = style.size || 45;
    const lastWidth = measureAdvanceDom(escapeHtml(segments[segments.length - 1]), style, size, k);
    rights.push(line.right);
    leftEdges.push(line.left + lastWidth);
  }
  if (rights.length >= 2) {
    info.columns = { right: medianOf(rights), left: medianOf(leftEdges) };
  }
  if (node.editAlign) info.align = node.editAlign;
  const extraCss = editTransformCss(edit, k);
  const attrs = ` data-layer-id="${node.id || ''}" data-kind="text" data-path="${escapeHtml(node.path || '')}"`;
  return text.lines
    .map((line) => layoutLine(line, k, warnings, node.path, info, extraCss, attrs))
    .join('');
}

/**
 * رندر کامل یک صفحه.
 *
 * @param {object} template ساختار PSD (assets/psd/templates/<id>.json)
 * @param {object} options
 *   layersBase  آدرس پایهٔ دارایی‌های لایه
 *   dpi         تفکیک پذیری مبنا (پیش‌فرض ۳۰۰)
 *   decide      تابع (node, ctx) => boolean|undefined برای خاموش/روشن کردن لایه‌ها
 *   override    تابع (node) => string|undefined برای جایگزینی متن یک لایه
 *   pageClass   کلاس اضافی
 */
/**
 * ?v=270 — «لنگرِ متن» هر لایهٔ متنی را از خود طراحی PSD حدس می‌زند.
 *
 * چرا؟ در PSD هر لایه یک باند جوهر مطلق دارد؛ وقتی مقدار فرم جای متن طراحی
 * می‌نشیند و طولش فرق دارد، باید از یک سمت رشد کند. اگر همهٔ مقدارهای یک ستون
 * (نام، پروژه، تاریخ) در طرح لبهٔ چپشان روی هم افتاده باشد، یعنی طراح آن‌ها را
 * چپ‌چین گذاشته و مقدار جدید هم باید از چپ رشد کند — وگرنه هر مقدار به اندازهٔ
 * خودش از راست می‌نشیند و ستونِ عمودی به‌هم می‌ریزد.
 *
 * قاعده: لبه‌ای که با لبهٔ لایه‌های دیگر همان صفحه هم‌پوشان است، لنگر است.
 */
const ANCHOR_TOL = 14; // پیکسل سند

function inferTextAnchors(template) {
  const bands = [];
  for (const { node } of flatten(template.layers)) {
    if (node.kind !== 'type' || !node.id) continue;
    const line = node.text && node.text.lines && node.text.lines[0];
    if (!line) continue;
    bands.push({ id: node.id, left: Number(line.left) || 0, right: Number(line.right) || 0 });
  }
  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const anchors = new Map();
  for (const band of bands) {
    const leftCluster = bands.filter((o) => Math.abs(o.left - band.left) <= ANCHOR_TOL).map((o) => o.left);
    const rightCluster = bands.filter((o) => Math.abs(o.right - band.right) <= ANCHOR_TOL).map((o) => o.right);
    const leftNear = leftCluster.length - 1;
    const rightNear = rightCluster.length - 1;
    // لنگرِ انتخاب‌شده روی «میانهٔ خوشه» می‌نشیند تا همهٔ هم‌ستون‌ها یک خط شوند.
    if (leftNear > rightNear) {
      anchors.set(band.id, { side: 'left', left: median(leftCluster), right: band.right });
    } else if (rightNear > leftNear) {
      anchors.set(band.id, { side: 'right', left: band.left, right: median(rightCluster) });
    } else {
      anchors.set(band.id, { side: null, left: band.left, right: band.right });
    }
  }
  return anchors;
}

export function renderTemplatePage(template, options = {}) {
  const dpi = options.dpi || DEFAULT_DPI;
  const page = options.page || PAGE_PT;
  // مقیاس یکنواخت: طرح PSD بدون تغییر نسبت، در کاغذ نهایی جا می‌شود
  const k = Math.min(page.width / template.document.widthPx, page.height / template.document.heightPx);
  const canvasW = template.document.widthPx * k;
  const canvasH = template.document.heightPx * k;
  const offsetX = (page.width - canvasW) / 2;
  const offsetY = (page.height - canvasH) / 2;
  const widthPt = page.width.toFixed(3);
  const heightPt = page.height.toFixed(3);
  const warnings = options.warnings || [];
  const base = options.layersBase || '../assets/psd/layers';
  const decide = options.decide || (() => undefined);
  const override = options.override || (() => undefined);
  const hideIds = options.hideIds instanceof Set ? options.hideIds : new Set(options.hideIds || []);
  const overlays = Array.isArray(options.overlays) ? options.overlays : [];

  const graphics = [];
  const texts = [];

  // ویرایش‌های دستی این صفحه (پنل «ویرایش چیدمان»): روی شناسهٔ لایه می‌نشینند
  const edits = options.edits && options.edits.layers ? options.edits.layers : {};
  // لنگر متن (چپ/راست) از خود طراحی — تا ستون‌های عمودی به‌هم نریزند
  const anchors = inferTextAnchors(template);

  for (const item of flatten(template.layers)) {
    const { node } = item;
    if (node.kind === 'group') continue;
    const edit = (node.id && edits[node.id]) || null;
    // لایه‌ای که به‌خاطر «بی‌عکس بودن» پیش‌فرض پنهان شده، با «نمایش» یا با
    // گذاشتن عکس دستی برمی‌گردد؛ پنهان‌کردن دستیِ کاربر همیشه اولویت دارد.
    const forceShown = Boolean(edit && (edit.shown || edit.image));
    if (node.id && hideIds.has(node.id) && !forceShown) continue;
    if (edit && edit.hidden) continue;
    const decision = decide(node, item);
    const visible = decision === undefined ? item.psdVisible : Boolean(decision);
    if (!visible) continue;

    if (node.kind === 'type') {
      const edited = edit ? nodeWithEdit(node, edit) : node;
      // متن دستی کاربر بر مقدار فرم اولویت دارد (بازنشانی لایه آن را برمی‌گرداند)
      const manual = edit && typeof edit.text === 'string' ? edit.text : undefined;
      const replaced = manual !== undefined ? manual : override(edited, item);
      if (Array.isArray(replaced) && replaced.length) {
        // متن سطر‌به‌سطر (از قالب) — همان چیدمان چندسطری PSD حفظ می‌شود.
        texts.push(renderTextField(edited, k, warnings, edit, replaced, anchors.get(edited.id) || null));
      } else if (replaced !== undefined && replaced !== null) {
        texts.push(renderTextOverride(edited, replaced, k, warnings, edit, anchors.get(edited.id) || null));
      } else {
        texts.push(renderTextField(edited, k, warnings, edit));
      }
      continue;
    }

    const [x0, y0, x1, y1] = node.bbox;
    if (x1 <= x0 || y1 <= y0) continue;
    const asset = item.node.asset || null;
    const replacedSrc = edit && edit.image ? edit.image : null;
    const src = replacedSrc
      ? replacedSrc
      : asset
        ? `${base.replace(/\/$/, '')}/${template.id}/${asset}`
        : layerAssetUrl(base, template.id, `o${String(node.order || 0).padStart(3, '0')}.png`);
    const opacity = edit && edit.opacity !== undefined ? Number(edit.opacity) : node.opacity;
    const style = [
      `left:${px(x0, k)}`,
      `top:${px(y0, k)}`,
      `width:${px(x1 - x0, k)}`,
      `height:${px(y1 - y0, k)}`,
      opacity !== undefined && opacity < 1 ? `opacity:${opacity}` : '',
      node.blendMode === 'MULTIPLY' ? 'mix-blend-mode:multiply' : '',
      replacedSrc ? `object-fit:${(edit && edit.fit) || 'contain'};background:#fff` : '',
      editTransformCss(edit, k)
    ]
      .filter(Boolean)
      .join(';');
    graphics.push(
      `<img class="psd-layer" data-layer-id="${node.id || ''}" data-kind="image"` +
        ` data-path="${escapeHtml(node.path || '')}" src="${src}" style="${style}" alt="" />`
    );
  }

  return `<div class="psd-page" data-template="${template.id}" data-design-width="${template.document.widthPx}" style="width:${widthPt}pt;height:${heightPt}pt">
    <div class="psd-canvas" style="left:${offsetX.toFixed(3)}pt;top:${offsetY.toFixed(3)}pt;width:${canvasW.toFixed(3)}pt;height:${canvasH.toFixed(3)}pt">
    ${graphics.join('\n')}
    ${overlays.join('\n')}
    ${texts.join('\n')}
    </div>
  </div>`;
}

/**
 * جایگزینی متن یک لایهٔ متنی با مقدار واقعی.
 *
 * همان روشِ خطوط ثابت به کار می‌رود (اندازه‌گیری با عنصر پنهان، لنگر روی باند
 * جوهر PSD، خط پایه با همان کالیبراسیون) و علاوه بر آن اگر مقدار جدید از عرض
 * باند پهن‌تر باشد، فونت به‌قدر لازم کوچک می‌شود تا روی برچسب/گرافیک همسایه
 * نیفتد. کوچک‌شدن در warnings گزارش می‌شود.
 */
export function renderTextOverride(node, value, k, warnings, edit = null, anchor = null) {
  const text = node.text;
  const line = (text.lines && text.lines[0]) || null;
  if (!line) return '';
  const run = (line.runs && line.runs[0]) || {
    text: line.text,
    style: { font: 'IRANSansX-Regular', size: 45, cssColor: '#000000', tracking: 0 }
  };
  const style = styleForRun({ ...run.style, text: String(value) });
  const cssPerDesign = (k * 96) / 72;
  const content = escapeHtml(String(value));
  const bandWidth = Math.max(1, line.right - line.left);

  let sizePx = Number(run.style.size) || 45;
  let advance = measureAdvanceDom(content, style, sizePx, k);
  // ?v=268 — یک سطر، همیشه. (شکستن به دو سطر باعث می‌شد سطر دوم روی ردیف
  // بعدی بیفتد؛ خروجی چاپی باید بی‌هم‌پوشانی باشد.) اگر مقدار از ستون پهن‌تر
  // بود، فونت تا جایی که لازم است کوچک می‌شود.
  const MIN_SCALE = 0.42;
  const lines = 1;
  // اگر کاربر خودش اندازهٔ فونت را تعیین کرده، همان حاکم است و ما کوچکش نمی‌کنیم.
  const explicitSize = Boolean(edit && edit.fontSize !== undefined);
  if (!explicitSize && advance > bandWidth * 1.005) {
    const scale = Math.max(MIN_SCALE, bandWidth / advance);
    sizePx *= scale;
    advance = measureAdvanceDom(content, style, sizePx, k);
    warnings.push({
      path: node.path,
      message: `مقدار جایگزین از عرض طرح پهن‌تر بود؛ فونت تا ${(scale * 100).toFixed(0)}٪ کوچک شد.`,
      value: String(value).slice(0, 40)
    });
    if (advance > bandWidth * 1.02) {
      warnings.push({
        path: node.path,
        message: 'مقدار جایگزین حتی در کوچک‌ترین اندازهٔ مجاز هم از ستون پهن‌تر است.',
        value: String(value).slice(0, 40)
      });
    }
  }

  const metrics = measureRun(String(value), style, sizePx, cssPerDesign);
  const baseline =
    (line.top + line.bottom) / 2 +
    (metrics.inkAscent - metrics.inkDescent) / 2 +
    BASELINE_BIAS_PX * sizePx;
  const lineHeight = sizePx * 1.2;
  const baselineFromTop =
    (lineHeight - (metrics.fontAscent + metrics.fontDescent)) / 2 + metrics.fontAscent;
  const topPx =
    lines > 1
      ? (line.top + line.bottom) / 2 - (lines * lineHeight) / 2 + BASELINE_BIAS_PX * sizePx * 0.5
      : baseline - baselineFromTop;
  const alignOverride = node.editAlign || null;
  const anchorLeft = anchor && Number.isFinite(anchor.left) ? anchor.left : line.left;
  const anchorRight = anchor && Number.isFinite(anchor.right) ? anchor.right : line.right;
  let leftPx;
  if (lines > 1) leftPx = anchorRight - bandWidth;
  else if (style.rtl && anchor && anchor.side === 'left') leftPx = anchorLeft; // ستونِ چپ‌چینِ طراحی
  else leftPx = style.rtl ? anchorRight - advance : line.left;
  if (alignOverride === 'center') leftPx = (line.left + line.right) / 2 - (lines > 1 ? bandWidth / 2 : advance / 2);
  else if (alignOverride === 'left') leftPx = line.left;
  else if (alignOverride === 'right') leftPx = line.right - (lines > 1 ? bandWidth : advance);

  const letterSpacing = (style.tracking / 1000) * sizePx;
  const css = [
    `left:${px(leftPx, k)}`,
    `top:${px(topPx, k)}`,
    `font-size:${(sizePx * k).toFixed(3)}pt`,
    `line-height:${(lineHeight * k).toFixed(3)}pt`,
    `font-weight:${style.weight}`,
    `color:${style.color}`,
    letterSpacing ? `letter-spacing:${(letterSpacing * k).toFixed(3)}pt` : '',
    `direction:${style.rtl ? 'rtl' : 'ltr'}`,
    lines > 1 ? `width:${px(bandWidth, k)}` : '',
    lines > 1 ? 'white-space:normal' : '',
    lines > 1 ? `text-align:${style.rtl ? 'right' : 'left'}` : '',
    lines > 1 ? `max-height:${px(lines * lineHeight, k)}` : '',
    lines > 1 ? 'overflow:hidden' : '',
    editTransformCss(edit, k)
  ]
    .filter(Boolean)
    .join(';');
  const wrapAttrs = lines > 1 ? ` data-lines="${lines}" data-maxh="${px(lines * lineHeight, k)}"` : '';
  const attrs =
    `${wrapAttrs} data-layer-id="${node.id || ''}" data-kind="text" data-path="${escapeHtml(node.path || '')}"` +
    (edit && edit.fontSize !== undefined ? ' data-fixed-size="1"' : '');
  return `<div class="psd-text"${attrs} style="${css}">${content}</div>`;
}

/**
 * تصحیح پس از چیدمان برای متن‌های دو‌سطری.
 *
 * تخمین تعداد سطر با اندازه‌گیری پیشروی است؛ اگر Chromium سطر بیشتری شکست،
 * فونت را پله‌پله کوچک می‌کنیم تا دقیقاً در همان تعداد سطرِ پیش‌بینی‌شده جا شود
 * (وگرنه متنِ اضافه بریده می‌شود).
 */
export function fitWrappedText(root = document, warnings = null) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('.psd-text[data-lines]').forEach((el) => {
    // data-maxh بر حسب pt است؛ scrollHeight بر حسب px CSS (۹۶dpi) ⇒ تبدیل لازم است
    const maxH = parseFloat(el.dataset.maxh || '0') * (96 / 72);
    if (!maxH) return;
    let size = parseFloat(el.style.fontSize) || 12;
    for (let i = 0; i < 8 && el.scrollHeight > maxH + 0.5; i += 1) {
      const ratio = Math.max(0.7, maxH / el.scrollHeight);
      size *= Math.min(0.96, ratio);
      el.style.fontSize = `${size.toFixed(3)}pt`;
    }
    if (el.scrollHeight > maxH + 0.5 && warnings) {
      warnings.push({
        path: el.closest('.psd-page')?.dataset.template || '',
        message: 'متن دو‌سطری در کادر خود جا نشد و بریده شد.',
        value: el.textContent.slice(0, 40)
      });
    }
  });
}

/**
 * ?v=268 — نگهبان نهایی هم‌پوشانی متن.
 *
 * چرا لازم است؟ هر خط روی «باند جوهر» خودش در PSD می‌نشیند، ولی اگر دادهٔ کاربر
 * متنی بلندتر از ستون بدهد، همان خط می‌تواند روی خط همسایه بیفتد. این تابع پس از
 * چیدمان واقعی (فونت و تصاویر آماده) همهٔ جفت‌های متن را می‌سنجد و متنی را که
 * روی بقیه افتاده، پله‌پله کوچک می‌کند تا کادرها از هم جدا شوند — بدون تغییر
 * مکان عمدی کاربر (لایه‌هایی که اندازه‌شان دستی تعیین شده، دست‌نخورده می‌مانند و
 * فقط گزارش می‌شوند).
 *
 * خروجی: تعداد اصلاح‌ها (برای گزارش/آزمون).
 */
export function avoidCollisions(root = document, warnings = null) {
  const scope = root && root.querySelectorAll ? root : document;
  const PAGES = [...scope.querySelectorAll('.psd-page')];
  const RATIO = 0.22; // بیش از این نسبت از کادر کوچک‌تر، هم‌پوشانی حساب می‌شود
  const MIN_FACTOR = 0.55;
  const MAX_ROUNDS = 10;
  let fixes = 0;

  for (const page of PAGES) {
    const items = [...page.querySelectorAll('.psd-text')]
      .filter((el) => (el.textContent || '').trim().length > 0)
      .map((el) => {
        const size = parseFloat(el.style.fontSize) || parseFloat(getComputedStyle(el).fontSize) || 12;
        return { el, size, base: size, fixed: el.dataset.fixedSize === '1', warned: false };
      });
    if (items.length < 2) continue;

    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      let changed = false;
      for (let i = 0; i < items.length; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i];
          const b = items[j];
          const ra = a.el.getBoundingClientRect();
          const rb = b.el.getBoundingClientRect();
          const ix = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const iy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ix <= 1 || iy <= 1) continue;
          const minArea = Math.min(ra.width * ra.height, rb.width * rb.height) || 1;
          if ((ix * iy) / minArea < RATIO) continue;

          // قربانی: آن که بعدتر رسم شده (رویِ دیگری) و اندازه‌اش دستی نیست
          const victim = b.fixed && !a.fixed ? a : !b.fixed && a.fixed ? b : b;
          if (victim.fixed) {
            if (!victim.warned && warnings) {
              victim.warned = true;
              warnings.push({
                path: page.dataset.template,
                message: 'این لایه با اندازهٔ دستی روی لایهٔ دیگری افتاده است؛ چیدمان را در ویرایشگر بررسی کنید.',
                text: (victim.el.textContent || '').slice(0, 40)
              });
            }
            continue;
          }
          const next = victim.size * 0.92;
          if (next < victim.base * MIN_FACTOR) continue;
          const widthBefore = victim.el.getBoundingClientRect().width;
          const dir = getComputedStyle(victim.el).direction;
          victim.size = next;
          victim.el.style.fontSize = `${next.toFixed(3)}pt`;
          victim.el.style.lineHeight = `${(next * 1.2).toFixed(3)}pt`;
          const widthAfter = victim.el.getBoundingClientRect().width;
          if (dir === 'rtl' && widthAfter < widthBefore) {
            // راست‌چین بماند: لبهٔ راست سر جایش، از سمت چپ جمع شود
            const shift = (victim.el.style.marginLeft ? parseFloat(victim.el.style.marginLeft) : 0) + (widthBefore - widthAfter);
            victim.el.style.marginLeft = `${shift.toFixed(2)}px`;
          }
          changed = true;
          fixes += 1;
          if (!victim.warned && warnings) {
            victim.warned = true;
            warnings.push({
              path: page.dataset.template,
              message: 'برای جلوگیری از هم‌پوشانی، اندازهٔ این متن کمی کوچک شد.',
              text: (victim.el.textContent || '').slice(0, 40)
            });
          }
        }
      }
      if (!changed) break;
    }
  }
  return fixes;
}

/**
 * ?v=269 — «کپی لایه» (Duplicate).
 *
 * یک نسخهٔ اضافه از یک لایهٔ موجود، به‌صورت نمایشی (DOM) ساخته می‌شود نه با تغییر
 * قالب: کارت لایه در patch با کلید `src` (شناسهٔ لایهٔ مبدأ) ذخیره می‌شود و
 * ویرایش‌های بعدی همان کپی هم روی همان کلید می‌نشیند. این تابع در هر سه مسیر
 * (ویرایشگر، چاپ مرورگر و موتور CLI) صدا زده می‌شود، پس خروجی PDF هم دقیقاً
 * همان چیزی است که در ویرایشگر دیده می‌شود.
 *
 * @param {Document|Element} root
 * @param {object} edits patch
 * @returns {number} تعداد کپی‌های ساخته‌شده
 */
export function applyLayerDuplicates(root, edits) {
  const scope = root && root.querySelectorAll ? root : (typeof document !== "undefined" ? document : null);
  if (!scope || !edits || !edits.pages) return 0;
  const pages = edits.pages || {};
  let made = 0;

  // ریشه می‌تواند خودِ یک صفحه باشد (ویرایشگر هر صفحه را جدا دوباره می‌سازد)
  const pageList = [...scope.querySelectorAll(".psd-page[data-template]")];
  if (scope.matches && scope.matches(".psd-page[data-template]")) pageList.unshift(scope);

  for (const pageEl of pageList) {
    const pageId = pageEl.dataset.template;
    const entry = pages[pageId];
    const layers = entry && entry.layers ? entry.layers : null;
    if (!layers) continue;
    const widthPt = parseFloat(pageEl.style.width) || 0;
    const designWidth = Number(pageEl.dataset.designWidth) || 0;
    const k = widthPt && designWidth ? widthPt / designWidth : 72 / DEFAULT_DPI;

    for (const [id, edit] of Object.entries(layers)) {
      if (!edit || !edit.src) continue;
      if (pageEl.querySelector(`[data-layer-id="${String(id).replace(/"/g, "")}"]`)) continue;
      const sources = [...pageEl.querySelectorAll(`[data-layer-id="${String(edit.src).replace(/"/g, "")}"]`)];
      if (!sources.length) continue;

      const keep = edit.text === undefined ? sources.length : 1;
      sources.slice(0, keep).forEach((source, index) => {
        const clone = source.cloneNode(true);
        clone.dataset.layerId = id;
        clone.dataset.dupOf = edit.src;
        clone.removeAttribute("id");
        if (edit.hidden) {
          source.after(clone);
          clone.remove();
          return;
        }
        if (index === 0 && typeof edit.text === "string") {
          clone.textContent = edit.text;
          if (edit.fontSize !== undefined) clone.dataset.fixedSize = "1";
        }
        applyEditToElement(clone, edit, k);
        source.after(clone);
        made += 1;
      });
    }
  }
  return made;
}

/** استایل‌های ویرایش را روی یک عنصر رندرشده اعمال می‌کند (برای کپی‌ها). */
function applyEditToElement(el, edit, k) {
  if (!el || !edit) return;
  if (edit.color) el.style.color = edit.color;
  if (edit.weight !== undefined) el.style.fontFamily = `"${fontForWeight(edit.weight, FONT_STACK)}", sans-serif`;
  if (edit.fontSize !== undefined) el.style.fontSize = `${(Number(edit.fontSize) * k).toFixed(3)}pt`;
  if (edit.tracking !== undefined) el.style.letterSpacing = `${(Number(edit.tracking) / 1000).toFixed(4)}em`;
  if (edit.align) el.style.textAlign = edit.align;
  if (edit.opacity !== undefined) el.style.opacity = String(edit.opacity);
  const dx = Number(edit.dx) || 0;
  const dy = Number(edit.dy) || 0;
  const scale = Number(edit.scale) || 1;
  const parts = [];
  if (dx || dy) parts.push(`translate(${(dx * k).toFixed(3)}pt, ${(dy * k).toFixed(3)}pt)`);
  if (scale !== 1) parts.push(`scale(${scale.toFixed(4)})`);
  if (parts.length) {
    el.style.transform = parts.join(" ");
    el.style.transformOrigin = "center center";
  }
  if (edit.image) {
    el.setAttribute("src", edit.image);
    if (edit.fit) el.style.objectFit = edit.fit;
  }
}

/** CSS مشترک صفحه‌ها + فونت‌ها. */
export function baseStyles(fontFacesCss = '') {
  return `${fontFacesCss}
  @page { size: A4 portrait; margin: 0 }
  html, body {
    margin: 0;
    padding: 0;
    background: #fff;
    /* رنگ‌های طراحی (زرد/خاکستری) در چاپ حذف نشوند */
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .psd-page {
    position: relative;
    overflow: hidden;
    background: #fff;
    page-break-after: always;
    break-after: page;
    /* اندازهٔ قطعی صفحه تا در هر کاغذی (A4/Letter) بدون کشیدگی چاپ شود */
    width: 210mm;
    height: 297mm;
    break-inside: avoid;
  }
  .psd-page:last-child { page-break-after: auto; break-after: auto }
  .psd-canvas { position: absolute; overflow: hidden }
  .psd-layer { position: absolute; display: block; }
  .psd-upload { position: absolute; object-fit: contain; background: #fff; }
  .psd-text {
    position: absolute;
    /* فاصله‌های تکراری طرح باید حفظ شوند؛ Photoshop آن‌ها را برای هم‌ترازی
       تایپ می‌کند و حذف‌شان عرض خط را کوتاه می‌کند. */
    white-space: pre;
    font-family: "${FONT_STACK}", sans-serif;
    font-kerning: normal;
    font-variant-ligatures: normal;
    text-rendering: geometricPrecision;
    margin: 0;
    padding: 0;
  }
  @media print {
    .psd-page { box-shadow: none }
    html, body { width: 210mm }
  }`;
}

/** فونت‌ها را به‌صورت base64 برای چاپ/PDF آماده می‌کند (بدون وابستگی به فونت نصب‌شده). */
export async function fontFacesFromUrls(urls) {
  // urls: نگاشت وزن→آدرس ({100: '...', 700: '...'}) یا شکل قدیمی {regular, bold}
  const weightUrl = (weight) => {
    if (urls && typeof urls === 'object' && urls[weight]) return urls[weight];
    if (urls && typeof urls === 'object' && urls.regular && weight <= 500) return urls.regular;
    if (urls && typeof urls === 'object' && urls.bold && weight > 500) return urls.bold;
    return undefined;
  };
  return fontFaces(weightUrl);
}

/** همان کار، ولی از یک مسیر پایه (پیش‌فرض: پوشهٔ فونت‌های پروژه). */
export async function fontFacesFromBase(basePath) {
  const base = String(basePath || './assets/fonts').replace(/\/$/, '');
  return fontFaces((weight) => {
    const def = WEIGHT_FILES.find((item) => item.weight === weight);
    return def ? `${base}/${def.file}` : undefined;
  });
}

function fontFaces(urlFor) {
  const faces = [];
  for (const def of WEIGHT_FILES) {
    const url = urlFor(def.weight);
    if (!url) continue;
    faces.push(
      `@font-face{font-family:"${FONT_STACK}";src:url("${url}") format("truetype");` +
        `font-weight:${def.weight};font-style:normal;font-display:block}`
    );
  }
  return faces.join('\n');
}

