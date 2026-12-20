/* ===== ?v=248 — فاز ۲ (گام ۳): پوستهٔ برنامه به‌صورت قالب =====
   همهٔ چهار تبِ برنامه (پیش‌فاکتور، جدول قیمت‌ها، تنظیمات، بایگانی) به یک «پوسته»
   تبدیل شدند که می‌تواند در هر ریشه‌ای سوار شود:
     * در صفحهٔ اصلی:  mountAppShell(document)  → همان چیزی که بود (با id)
     * در هر شیت کپی‌شیت (فاز ۲):  mountAppShell(host, { withIds: false })
   مارک‌آپ فقط data-role دارد؛ شناسه‌ها هنگام سوار شدن و فقط در حالت پیش‌فرض
   برگردانده می‌شوند تا هیچ‌وقت در یک صفحه دو id تکراری نداشته باشیم.
*/

import { invoiceCardMarkup } from './invoiceCard.js';

const PRICES_SECTION = `
<section data-role="tab-bom" class="tab-panel hidden">
  <div data-role="bom-panel-prices">
    <div class="card">
      <div data-role="price-tables"></div>
      <div class="price-toolbar">
        <button data-role="btn-save-prices" class="btn" style="background:var(--camac-yellow);color:var(--camac-black);padding:0.4rem 0.8rem;font-size:0.8rem;">ذخیره قیمت‌ها</button>
        <button data-role="btn-clear-door-prices" class="btn hidden" style="background:#ffffff;color:#101418;border:2px solid #101418;padding:0.4rem 0.8rem;font-size:0.8rem;">پاک‌کردن قیمت‌های دستی درب‌ها</button>
      </div>
    </div>
  </div>
</section>
`;

const SETTINGS_SECTION = `
<section data-role="tab-settings" class="tab-panel hidden">
  <div class="card">
    <div class="card-title">
      <span>مدیریت قیمت تجهیزات و پارامترهای محاسباتی</span>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
        <button data-role="btn-export-settings" class="btn" style="background:#3f3f46;color:#fff;padding:0.4rem 0.8rem;font-size:0.8rem;">خروجی JSON</button>
        <label class="btn" style="background:#3f3f46;color:#fff;cursor:pointer;padding:0.4rem 0.8rem;font-size:0.8rem;">وارد کردن JSON<input type="file" data-role="btn-import-settings" accept="application/json" style="display:none;" /></label>
        <button data-role="btn-json-help" class="btn" style="background:rgba(250,204,21,0.18);color:#facc15;border:1px solid #facc15;padding:0.4rem 0.8rem;font-size:0.8rem;">راهنما</button>
      </div>
    </div>
    <div data-role="settings-container"></div>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:1.5rem;padding-top:1rem;border-top:1px solid rgba(255,255,255,0.14);">
      <button data-role="btn-save-settings" class="btn" style="background:var(--camac-yellow);color:var(--camac-black);">ذخیره تنظیمات</button>
      <button data-role="btn-reset-settings" class="btn btn-outline">بازگشت به پیش‌فرض</button>
    </div>
  </div>
</section>
`;

const ARCHIVE_SECTION = `
<section data-role="tab-archive" class="tab-panel hidden">
  <div class="card">
    <div class="card-title">پیش‌فاکتورهای صادرشده (با Snapshot قیمت زمان صدور)</div>
    <div data-role="archive-list"></div>
  </div>
</section>
`;

export function appShellMarkup({ withIds = true } = {}) {
  const markup = [
    '<section class="tab-panel" data-role="tab-invoice">',
    invoiceCardMarkup({ withIds: false }),
    '</section>',
    PRICES_SECTION,
    SETTINGS_SECTION,
    ARCHIVE_SECTION
  ].join('\n');
  return withIds ? addIds(markup) : markup;
}

/* شناسهٔ هر عنصر را از data-role آن می‌سازد */
export function addIds(markup) {
  return markup.replace(/data-role="([^"]+)"/g, (m, role) => `id="${role}" data-role="${role}"`);
}

export function mountAppShell(host = document, options = {}) {
  /* ?v=250 — میزبان می‌تواند خودِ عنصر [data-app-shell] باشد (شیت‌ها) یا سندی که
     باید داخلش main.container پیدا شود (صفحهٔ اصلی). */
  const main = !host
    ? null
    : host.matches && host.matches('main.container, [data-app-shell]')
      ? host
      : host.querySelector
        ? host.querySelector('main.container, [data-app-shell]')
        : null;
  if (!main) return null;
  if (main.dataset.shellMounted === '1') return main;
  /* ?v=249 — پدینگ ظرف برنامه به این لایهٔ داخلی منتقل شده است تا خودِ ظرف
     (main.container) بدون پدینگ بماند و @container دقیقاً عرض پنجره را ببیند. */
  const markup = appShellMarkup(options);
  main.innerHTML = options.pad === false ? markup : `<div class="container-pad">${markup}</div>`;
  main.dataset.shellMounted = '1';
  return main;
}
