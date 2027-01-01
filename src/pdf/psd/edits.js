/**
 * مدل «ویرایش چیدمان» (patch) — نسخهٔ ۱
 *
 * چرا patch و نه خروجی تصویری؟ چون PDF باید متن واقعی و وکتور بماند و
 * ویرایش‌های کاربر نباید به طراحی قالب گره بخورند. هر ویرایش روی **شناسهٔ
 * لایه** می‌نشیند، نه روی مختصات؛ پس اگر فردا قالب از PSD دوباره ساخته شد،
 * ویرایش‌های قدیمی همچنان معتبر می‌مانند (تا جایی که لایه با همان id وجود دارد).
 *
 * ساختار:
 * {
 *   version: 1,
 *   pages: {
 *     "5": {
 *       layers: {
 *         "L31": {
 *           dx: 12, dy: -4,        // جابه‌جایی بر حسب پیکسل سند PSD
 *           hidden: true,          // پنهان‌کردن لایه (مثل چشمِ فوتوشاپ)
 *           text: "متن جدید",       // متن جایگزین (روی مقدار فرم اولویت دارد)
 *           fontSize: 54,          // پیکسل سند
 *           weight: 700,           // ۱۰۰..۹۰۰
 *           color: "#111111",
 *           align: "right" | "center" | "left",
 *           tracking: 25,          // در هزارم em (قرارداد PSD)
 *           lineHeight: 1.35,
 *           scale: 1.2,            // برای لایه‌های تصویری
 *           image: "data:image/…", // تصویر جایگزین لایه
 *           fit: "contain" | "cover",
 *           src: "L10",            // «کپی از لایهٔ L10» (نسخهٔ اضافه‌شده)
 *           shown: true            // نمایش اجباری (لایه‌ای که بی‌عکس پیش‌فرض پنهان است)
 *         }
 *       }
 *     }
 *   }
 * }
 *
 * این فایل هیچ وابستگی‌ای به DOM ندارد تا هم در مرورگر و هم در CLI و هم در
 * آزمون‌های node قابل استفاده باشد.
 */

export const EDIT_VERSION = 1;

/** کلیدهایی که در یک ویرایش لایه مجازند (بقیه نادیده گرفته می‌شوند). */
export const LAYER_KEYS = [
  'src',
  'shown',
  'dx',
  'dy',
  'hidden',
  'text',
  'fontSize',
  'weight',
  'color',
  'align',
  'tracking',
  'lineHeight',
  'scale',
  'image',
  'fit',
  'opacity'
];

const NUMERIC = new Set(['dx', 'dy', 'fontSize', 'weight', 'tracking', 'lineHeight', 'scale', 'opacity']);
const ALIGNMENTS = new Set(['right', 'center', 'left', 'justify']);
const FITS = new Set(['contain', 'cover', 'fill']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** پاک‌سازی یک ویرایش لایه: نوع‌ها درست، مقادیر بی‌معنی حذف. */
export function normalizeLayerEdit(raw) {
  if (!isPlainObject(raw)) return null;
  const out = {};
  for (const key of LAYER_KEYS) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === null || value === undefined) continue;
    if (key === 'hidden') {
      if (value) out.hidden = true;
      continue;
    }
    if (key === 'shown') {
      if (value) out.shown = true;
      continue;
    }
    if (key === 'text') {
      out.text = String(value);
      continue;
    }
    if (key === 'src') {
      // «کپی لایه»: شناسهٔ لایهٔ مبدأ که این نسخه از آن ساخته شده است
      const src = String(value).trim();
      if (/^[A-Za-z0-9_~.-]{1,40}$/.test(src)) out.src = src;
      continue;
    }
    if (key === 'color') {
      const color = String(value).trim();
      if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) out.color = color.toLowerCase();
      continue;
    }
    if (key === 'align') {
      const align = String(value);
      if (ALIGNMENTS.has(align)) out.align = align;
      continue;
    }
    if (key === 'fit') {
      const fit = String(value);
      if (FITS.has(fit)) out.fit = fit;
      continue;
    }
    if (key === 'image') {
      const src = String(value);
      if (/^(data:image\/|https?:\/\/|\.?\/|assets\/)/i.test(src)) out.image = src;
      continue;
    }
    if (NUMERIC.has(key)) {
      const num = Number(value);
      if (!Number.isFinite(num)) continue;
      if (key === 'weight') out.weight = clamp(Math.round(num / 100) * 100, 100, 900);
      else if (key === 'opacity') out.opacity = clamp(num, 0, 1);
      else if (key === 'scale') out.scale = clamp(num, 0.05, 20);
      else if (key === 'fontSize') out.fontSize = clamp(num, 1, 2000);
      else if (key === 'lineHeight') out.lineHeight = clamp(num, 0.5, 4);
      else if (key === 'tracking') out.tracking = clamp(num, -500, 2000);
      else out[key] = clamp(num, -10000, 10000);
    }
  }
  return Object.keys(out).length ? out : null;
}

/** ویرایش‌های خام (از localStorage یا نسخهٔ قدیمی) → ساختار معتبر. */
export function normalizeEdits(raw) {
  if (!isPlainObject(raw)) return { version: EDIT_VERSION, pages: {} };
  const pages = {};
  const source = isPlainObject(raw.pages) ? raw.pages : {};
  for (const [pageId, pageValue] of Object.entries(source)) {
    if (!isPlainObject(pageValue)) continue;
    const layers = {};
    const rawLayers = isPlainObject(pageValue.layers) ? pageValue.layers : {};
    for (const [layerId, layerValue] of Object.entries(rawLayers)) {
      const edit = normalizeLayerEdit(layerValue);
      if (edit) layers[layerId] = edit;
    }
    if (Object.keys(layers).length) pages[String(pageId)] = { layers };
  }
  return { version: EDIT_VERSION, pages };
}

export function emptyEdits() {
  return { version: EDIT_VERSION, pages: {} };
}

/** ویرایش‌های یک صفحه (همان شکل مورد انتظار رندرر). */
export function editsForPage(edits, pageId) {
  const pages = (edits && edits.pages) || {};
  const page = pages[String(pageId)];
  return page && isPlainObject(page.layers) ? { layers: page.layers } : { layers: {} };
}

export function layerEdit(edits, pageId, layerId) {
  const { layers } = editsForPage(edits, pageId);
  return layers[String(layerId)] || null;
}

/** کلون عمیق امن (بدون وابستگی به structuredClone). */
export function cloneEdits(edits) {
  return JSON.parse(JSON.stringify(edits || emptyEdits()));
}

/**
 * ادغام یک ویرایش لایه به‌شکل تغییرناپذیر (immutable).
 * مقدار `null` یا `{}` برای یک کلید یعنی «این کلید را بردار».
 */
export function withLayerEdit(edits, pageId, layerId, patch, { merge = true } = {}) {
  const next = cloneEdits(edits);
  next.version = EDIT_VERSION;
  const pageKey = String(pageId);
  const layerKey = String(layerId);
  next.pages[pageKey] = next.pages[pageKey] || { layers: {} };
  const layers = next.pages[pageKey].layers;

  let base = {};
  if (merge && isPlainObject(layers[layerKey])) base = { ...layers[layerKey] };
  const merged = { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (value === null || value === undefined) delete merged[key];
    else merged[key] = value;
  }

  const clean = normalizeLayerEdit(merged);
  if (clean) layers[layerKey] = clean;
  else delete layers[layerKey];
  if (!Object.keys(layers).length) delete next.pages[pageKey];
  return next;
}

/** حذف کامل یک «کپی لایه» از patch (لایهٔ اصلی با reset سر جایش می‌آید). */
export function withLayerDelete(edits, pageId, layerId) {
  return withLayerReset(edits, pageId, layerId);
}

export function withLayerReset(edits, pageId, layerId) {
  return withLayerEdit(edits, pageId, layerId, null, { merge: false });
}

export function withPageReset(edits, pageId) {
  const next = cloneEdits(edits);
  delete next.pages[String(pageId)];
  return next;
}

export function withAllReset() {
  return emptyEdits();
}

export function pageEditCount(edits, pageId) {
  const { layers } = editsForPage(edits, pageId);
  return Object.keys(layers).length;
}

export function editCount(edits) {
  const pages = (edits && edits.pages) || {};
  return Object.values(pages).reduce(
    (sum, page) => sum + Object.keys((page && page.layers) || {}).length,
    0
  );
}

export function hasEdits(edits) {
  return editCount(edits) > 0;
}

/** آیا این لایه ویرایش دستی دارد؟ (برای نشان‌دادن نقطه در پنل لایه‌ها) */
export function layerIsEdited(edits, pageId, layerId) {
  return Boolean(layerEdit(edits, pageId, layerId));
}

/** آیا مقدار این لایه دستی جایگزین شده است؟ (متن آزاد) */
export function hasTextOverride(edits, pageId, layerId) {
  const edit = layerEdit(edits, pageId, layerId);
  return Boolean(edit && typeof edit.text === 'string');
}

/** ادغام دو patch (برای «اعمال روی نسخهٔ دیگر» یا آزمون‌ها). */
export function mergeEdits(base, extra) {
  let next = cloneEdits(normalizeEdits(base));
  const pages = (normalizeEdits(extra).pages || {});
  for (const [pageId, page] of Object.entries(pages)) {
    for (const [layerId, layer] of Object.entries(page.layers)) {
      next = withLayerEdit(next, pageId, layerId, layer, { merge: true });
    }
  }
  return next;
}

/** متن کوتاه برای نمایش در پنل لایه‌ها. */
export function describeLayerEdit(edit) {
  if (!edit) return '';
  const parts = [];
  if (edit.text !== undefined) parts.push('متن دستی');
  if (edit.hidden) parts.push('پنهان');
  if (edit.fontSize !== undefined || edit.weight !== undefined || edit.color !== undefined) parts.push('استایل');
  if (edit.image !== undefined) parts.push('تصویر');
  if (edit.dx || edit.dy) parts.push('جابه‌جا');
  if (edit.scale !== undefined && edit.scale !== 1) parts.push('مقیاس');
  return parts.join(' · ');
}
