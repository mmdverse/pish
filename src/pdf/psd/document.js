/**
 * ساخت سند کامل (چند صفحه‌ای) از قالب‌های PSD + دادهٔ واقعی.
 * همین ماژول هم در مرورگر (چاپ) و هم در موتور CLI (Chromium + PDF) استفاده می‌شود.
 *
 * ترتیب صفحات (مثل نسخهٔ قبلی برنامه):
 *   ۰..۷  قالب‌های PSD پیش‌فاکتور
 *   ۹     نقشهٔ آپلودشده (اگر بارگذاری شده باشد)
 *   ۱۰    درباره ما (قالب PSD ۱۰ — ثابت)
 *   ۱۱    صفحهٔ پایانی/تماس (END — ثابت، منبع PSD ندارد)
 */

import { buildPlan } from './plan.js';
import { bindingFor } from './bindings.js';
import { renderTemplatePage, baseStyles, DEFAULT_DPI, FONT_STACK } from './renderer.js';
import { editsForPage } from './edits.js';

/** ترتیب صفحات پیش‌فاکتور کاماک (عددی = شمارهٔ قالب PSD). */
export const PAGE_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', 'plan', '10', 'end'];

/** صفحهٔ پایانی ثابت (PSD آن در دست نیست؛ همان تصویر تأییدشدهٔ نسخهٔ قبلی). */
/* مسیرها بر پایهٔ خودِ ماژول تا مستقل از آدرس صفحه باشند (برنامه، ویرایشگر، iframe چاپ). */
const ASSETS_ROOT = new URL('../../../assets/', import.meta.url).pathname.replace(/\/$/, '');
export const STATIC_END_PAGE = `${ASSETS_ROOT}/templates/page_end.png`;

/**
 * جای‌گاه تصاویر آپلودی در قالب‌ها (مختصات طرح PSD).
 * لایه‌های تصویریِ زیر این کادرها پنهان می‌شوند تا عکس آپلودی جای طرح بنشیند.
 */
export const UPLOAD_SLOTS = {
  // کادر پوشای همهٔ عکس‌های شستی/پنل در واریانت‌های قالب ۵
  5: { slot: [598, 467, 1753, 2424], label: 'تصویر شستی / پنل' },
  6: { slot: [612, 554, 1824, 2376], label: 'تصویر مدل کابین' }
};

function imagePage(image, template, dataTemplate) {
  const k = 72 / (template ? template.dpi || DEFAULT_DPI : DEFAULT_DPI);
  const width = template ? template.document.widthPx * k : 595.2;
  const height = template ? template.document.heightPx * k : 841.68;
  return `<div class="psd-page" data-template="${dataTemplate}" style="width:${width.toFixed(3)}pt;height:${height.toFixed(3)}pt">
    <img class="psd-layer" src="${image}" style="left:0;top:0;width:100%;height:100%;object-fit:contain;background:#fff" alt="" />
  </div>`;
}

function leaves(node) {
  if (!node.children || !node.children.length) return [node];
  return node.children.flatMap(leaves);
}

function overlapRatio(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const area = (a[2] - a[0]) * (a[3] - a[1]);
  return area > 0 ? (w * h) / area : 0;
}

/**
 * لایه‌های تصویری‌ای که زیر کادر آپلود می‌افتند (تا جای عکس آپلودی خالی شود).
 */
export function hiddenByUpload(template, slot) {
  const hidden = new Set();
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.children) {
        walk(node.children);
        continue;
      }
      if (node.text || !node.bbox) continue;
      const [x0, y0, x1, y1] = node.bbox;
      // پس‌زمینهٔ تمام‌صفحه هرگز پنهان نمی‌شود
      const isBackground = x1 - x0 > template.document.widthPx * 0.9 && y1 - y0 > template.document.heightPx * 0.9;
      if (isBackground) continue;
      if (overlapRatio(node.bbox, slot) > 0.35) hidden.add(node.id);
    }
  };
  walk(template.layers);
  return hidden;
}

/**
 * @param {object} opts
 *  opts.templates  جدول قالب‌ها: { '0': templateJson, ... }
 *  opts.data       دادهٔ واقعی پیش‌فاکتور
 *  opts.layersBase آدرس پایهٔ لایه‌ها
 *  opts.fontsCss   CSS فونت‌ها (base64 یا URL)
 *  opts.dpi        تفکیک (پیش‌فرض ۳۰۰)
 *  opts.include    فهرست قالب‌های موردنیاز (پیش‌فرض PAGE_ORDER)
 *  opts.warnOnly   در صورت نبود قالب، خطا ندهد
 *  opts.designState مقایسهٔ هندسی با حالت ذخیره‌شدهٔ خود PSD (بدون دادهٔ واقعی)
 *  opts.staticEndPage آدرس صفحهٔ پایانی ثابت
 *  opts.uploads    { 5: url, 6: url } تصاویر آپلودی (شستی/کابین)
 */
export function buildDocument(opts) {
  const templates = opts.templates || {};
  const data = opts.data || {};
  const dpi = opts.dpi || DEFAULT_DPI;
  const include = opts.include || PAGE_ORDER;
  const layersBase = opts.layersBase || `${ASSETS_ROOT}/psd/layers`;
  const warnings = [];
  const reports = [];
  const pages = [];
  const staticEndPage = opts.staticEndPage || data.endPageImage || STATIC_END_PAGE;
  // ویرایش‌های دستی چیدمان (از «ویرایشگر طرح») — شکل: {version, pages:{id:{layers:{...}}}}
  const layoutEdits = opts.edits || null;

  const uploads = opts.uploads || {
    ...(data.panelImage ? { 5: data.panelImage } : {}),
    ...(data.cabinImage ? { 6: data.cabinImage } : {})
  };

  const slotHidden = {};

  for (const key of include) {
    if (key === 'plan') {
      if (data.planImage) pages.push(imagePage(data.planImage, templates['6'], 'plan'));
      continue;
    }
    if (key === 'end') {
      pages.push(imagePage(staticEndPage, templates['6'], 'end'));
      continue;
    }
    const template = templates[key];
    if (!template) {
      if (!opts.warnOnly) warnings.push(`قالب ${key} بارگذاری نشده است.`);
      continue;
    }
    // designState: مقایسهٔ هندسی با طرح PSD (همان وضعیت ذخیره‌شدهٔ خودِ فایل، بدون دادهٔ واقعی)
    const plan = buildPlan(template, opts.designState ? {} : bindingFor(key), data);
    reports.push({ ...plan.report, templateId: String(template.id) });

    const overlays = [];
    let hideIds = null;
    const slotConfig = UPLOAD_SLOTS[template.id];
    const upload = !opts.designState ? uploads[template.id] : null;
    if (slotConfig && !opts.designState) {
      const [x0, y0, x1, y1] = slotConfig.slot;
      // کادر عکس همیشه خالی است تا وقتی عکسی گذاشته شود:
      // بی‌عکس ⇒ عکس‌های طراحیِ داخل کادر نمایش داده نمی‌شوند و کادر خالی می‌ماند
      hideIds = hiddenByUpload(template, slotConfig.slot);
      slotHidden[template.id] = [...hideIds];
    }
    if (slotConfig && upload) {
      const [x0, y0, x1, y1] = slotConfig.slot;
      overlays.push(
        `<img class="psd-upload" src="${upload}" alt="" style="left:${(x0 * (72 / dpi)).toFixed(3)}pt;` +
          `top:${(y0 * (72 / dpi)).toFixed(3)}pt;width:${((x1 - x0) * (72 / dpi)).toFixed(3)}pt;` +
          `height:${((y1 - y0) * (72 / dpi)).toFixed(3)}pt" />`
      );
    }

    pages.push(
      renderTemplatePage(template, {
        dpi,
        layersBase,
        warnings,
        decide: plan.decide,
        override: plan.override,
        hideIds: hideIds || undefined,
        overlays,
        // ویرایش دستی چیدمان (پنل ویرایشگر) — اگر نباشد خروجی خودکار است
        edits: layoutEdits ? editsForPage(layoutEdits, template.id) : undefined
      })
    );
  }

  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${opts.title || 'پیش‌فاکتور کاماک'}</title>
<style>
${baseStyles(opts.fontsCss || '')}
  .psd-page { margin: 0 auto }
</style>
</head>
<body>
${pages.join('\n')}
</body>
</html>`;

  return { html, warnings, reports, pages, slotHidden };
}

export { FONT_STACK };
