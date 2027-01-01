/**
 * خروجی PDF پیش‌فاکتور در مرورگر، بر پایهٔ همان موتور PSD که در CLI استفاده می‌شود.
 *
 * چرا چاپ مرورگر؟ تنها راهی که متن «واقعی» و فونت جاسازی‌شده در PDF می‌دهد،
 * موتور چاپ خودِ Chromium است؛ jsPDF متن فارسی را شکل نمی‌دهد و ناچار متن را
 * رستر می‌کند (همان مشکل نسخهٔ قبلی). بنابراین همان HTMLِ سند —که در CLI با
 * Playwright به PDF تبدیل می‌شود— در یک iframe پنهان چاپ می‌شود و کاربر
 * «Save as PDF» را می‌زند. خروجی: متن قابل انتخاب، فونت جاسازی‌شده، ابعاد A4.
 */

import { buildDocument } from './document.js';
import { fitWrappedText, avoidCollisions, applyLayerDuplicates } from './renderer.js';
import { fontFacesFromBase, preloadFonts } from './renderer.js';

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** ارقام فارسی بدون تغییر ساختار عدد. */
export function toFaDigits(value) {
  return String(value ?? '').replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/**
 * دادهٔ تخت موردنیاز قالب‌ها از شیء پیش‌فاکتور برنامه.
 * هیچ محاسبه‌ای انجام نمی‌شود؛ فقط شکل داده یکی می‌شود تا bindings.js
 * بتواند مقدار هر فیلد را از همان خروجی محاسبات موجود بخواند.
 */
export function invoiceToPsdData(invoice) {
  const { inputs = {}, result = {}, files = {} } = invoice || {};
  const total = Number(result?.summary?.grandTotal ?? 0);
  return {
    ...inputs,
    railLength: result?.meta?.railLength ?? null,
    ropeDiameter: result?.meta?.ropeDiameter ?? null,
    totalText: total ? `${toFaDigits(Math.round(total).toLocaleString('en-US'))} تومان` : null,
    grandTotal: total,
    meta: result?.meta ?? null,
    planImage: files.planImage || null,
    panelImage: files.panelImage || null,
    cabinImage: files.cabinImage || null
  };
}

/* مسیر دارایی‌ها بر پایهٔ خودِ ماژول (نه آدرس صفحه) تا از هر مسیری کار کند —
   هم در برنامه، هم در ویرایشگر و هم در iframe چاپ. */
export const ASSET_ROOT = new URL('../../../assets/', import.meta.url).pathname.replace(/\/$/, '');
export const LAYERS_BASE = `${ASSET_ROOT}/psd/layers`;
export const FONTS_BASE = `${ASSET_ROOT}/fonts`;
export const TEMPLATES_BASE = `${ASSET_ROOT}/psd/templates`;

async function loadTemplates(ids) {
  const templates = {};
  for (const id of ids) {
    const res = await fetch(`${TEMPLATES_BASE}/${id}.json`);
    if (!res.ok) throw new Error(`قالب ${id} بارگذاری نشد (${res.status})`);
    templates[id] = await res.json();
  }
  return templates;
}

/**
 * ترتیب صفحه‌های سند.
 *
 * قالب‌های PSD به ترتیب طراحی، بعد «نقشه» و بعد «درباره ما» و در آخر «پایانی» —
 * یعنی نقشه بلافاصله **بالای درباره ما** می‌نشیند (نمونهٔ تأییدشدهٔ کارفرما:
 * نقشه صفحهٔ ۹، درباره ما ۱۰، پایانی ۱۱).
 */
export const DOC_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', 'plan', '10', 'end'];

export function pageOrder(include) {
  const requested = include && include.length ? [...include] : ['0', '1', '2', '3', '4', '5', '6', '7', '10'];
  const rank = (key) => {
    const index = DOC_ORDER.indexOf(String(key));
    return index === -1 ? DOC_ORDER.length : index;
  };
  const list = requested.filter((key) => key !== 'plan' && key !== 'end').sort((a, b) => rank(a) - rank(b));
  const aboutIndex = list.indexOf('10');
  list.splice(aboutIndex === -1 ? list.length : aboutIndex, 0, 'plan');
  list.push('end');
  return list;
}

/**
 * HTML کامل سند (هم‌شکل با خروجی CLI). فونت‌ها به‌صورت base64 تزریق می‌شوند تا
 * سند به فونت نصب‌شده روی سیستم کاربر وابسته نباشد.
 */
export async function buildInvoiceHtml(invoice, { include, edits, onProgress = () => {} } = {}) {
  onProgress(10, 'بارگذاری قالب‌های PSD');
  const data = invoiceToPsdData(invoice);
  // ویرایش دستی چیدمان: پارامتر صریح > ذخیره‌شده در خودِ پیش‌فاکتور
  const layoutEdits = edits !== undefined ? edits : invoice?.layoutEdits || null;
  const templateIds = include && include.length ? include : ['0', '1', '2', '3', '4', '5', '6', '7', '10'];
  const pageList = pageOrder(templateIds);

  const templates = await loadTemplates(templateIds);
  onProgress(45, 'آماده‌سازی فونت و لایه‌ها');
  const fontsCss = await fontFacesFromBase(FONTS_BASE);
  // فونت‌ها باید پیش از اندازه‌گیری عرض خطوط لود شوند، وگرنه چیدمان پیش‌نمایش
  // با فونت جانشین محاسبه می‌شود (و در PDF درست است).
  try {
    await preloadFonts(fontsCss);
  } catch (error) {
    /* بی‌صدا */
  }

  onProgress(65, 'ساخت صفحات');
  const doc = buildDocument({
    templates,
    data,
    layersBase: LAYERS_BASE,
    fontsCss,
    include: pageList,
    title: 'پیش‌فاکتور کاماک',
    edits: layoutEdits
  });
  onProgress(90, 'چیدمان متن و لایه‌ها');
  return { html: doc.html, reports: doc.reports, warnings: doc.warnings };
}

/** چاپ سند در iframe پنهان (بدون تب جدید، بدون کتابخانهٔ اضافه). */
export async function printInvoicePdf(invoice, { onProgress = () => {}, edits } = {}) {
  const { html, reports, warnings } = await buildInvoiceHtml(invoice, { onProgress, edits });
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(frame);

  const frameDoc = frame.contentDocument || frame.contentWindow.document;
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  // فونت‌ها و تصاویر باید کامل بارگذاری شوند، وگرنه چاپ با فونت جانشین انجام می‌شود.
  await new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      const f = frame.contentDocument;
      const fontsReady = f.fonts ? f.fonts.status === 'loaded' : true;
      const imagesReady = [...f.images].every((img) => img.complete);
      if ((fontsReady && imagesReady) || Date.now() - start > 15000) resolve();
      else setTimeout(check, 100);
    };
    check();
  });

  // متن‌های دو‌سطری پس از چیدمان واقعی دوباره تنظیم می‌شوند (بدون بریدگی).
  try {
    const frameDoc = frame.contentDocument || frame.contentWindow.document;
    fitWrappedText(frameDoc, warnings);
    applyLayerDuplicates(frameDoc, edits);
    avoidCollisions(frameDoc, warnings);
  } catch (err) {
    console.warn('چیدمان نهایی متن ناموفق بود:', err);
  }

  onProgress(100, 'آمادهٔ چاپ');
  const win = frame.contentWindow;
  win.focus();
  win.print();

  // iframe پس از بسته‌شدن دیالوگ چاپ حذف می‌شود (چاپ همگام است).
  setTimeout(() => frame.remove(), 60000);

  return { reports, warnings };
}
