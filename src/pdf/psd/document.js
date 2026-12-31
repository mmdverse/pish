/**
 * ساخت سند کامل (چند صفحه‌ای) از قالب‌های PSD + دادهٔ واقعی.
 * همین ماژول هم در مرورگر (چاپ) و هم در موتور CLI (Chromium + PDF) استفاده می‌شود.
 */

import { buildPlan } from './plan.js';
import { bindingFor } from './bindings.js';
import { renderTemplatePage, baseStyles, DEFAULT_DPI, FONT_STACK, substitutedFonts } from './renderer.js';

/** ترتیب صفحات پیش‌فاکتور کاماک (عددی = شمارهٔ قالب PSD). */
export const PAGE_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', 'plan', '10'];

function planPage(image, template) {
  const k = 72 / (template ? template.dpi || DEFAULT_DPI : DEFAULT_DPI);
  const width = template ? template.document.widthPx * k : 595.2;
  const height = template ? template.document.heightPx * k : 841.68;
  return `<div class="psd-page" data-template="plan" style="width:${width.toFixed(3)}pt;height:${height.toFixed(3)}pt">
    <img class="psd-layer" src="${image}" style="left:0;top:0;width:100%;height:100%;object-fit:contain" alt="" />
  </div>`;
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
 */
export function buildDocument(opts) {
  const templates = opts.templates || {};
  const data = opts.data || {};
  const dpi = opts.dpi || DEFAULT_DPI;
  const include = opts.include || PAGE_ORDER;
  const layersBase = opts.layersBase || '../assets/psd/layers';
  const warnings = [];
  const reports = [];
  const pages = [];

  for (const key of include) {
    if (key === 'plan') {
      if (data.planImage) pages.push(planPage(data.planImage, templates['6']));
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
    pages.push(
      renderTemplatePage(template, {
        dpi,
        layersBase,
        warnings,
        decide: plan.decide,
        override: plan.override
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

  // هر فونتی که فایل رسمی نداشته و با نگاشت صریح رندر شده، گزارش می‌شود.
  for (const item of substitutedFonts()) {
    if (!warnings.includes(`فونت جانشین: ${item}`)) warnings.push(`فونت جانشین: ${item}`);
  }

  return { html, warnings, reports, pages };
}

export { FONT_STACK };
