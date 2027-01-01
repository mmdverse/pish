/* ===== ?v=247 — فاز ۲ مهاجرت: کارت فاکتور به‌صورت «قالب» =====
   مارک‌آپ کارت پیش‌فاکتور (فرم، ریز قیمت‌ها، مراحل، بارگذاری و ستون خلاصه) از
   index.html به این‌جا منتقل شد تا در فاز ۲ هر شیت بتواند یک نمونهٔ تازه از همین
   كارته را در ریشهٔ خودش بسازد (بدون iframe و بدون تکرار دستی مارک‌آپ).

   استفاده در برنامهٔ فعلی:
     mountInvoiceCard();            // تزریق در #tab-invoice صفحهٔ اصلی
   در فاز ۲:
     mountInvoiceCard(host, { withIds: false })  →  createInvoiceApp({ root: host })
*/

export const INVOICE_CARD_TEMPLATE = `
<div data-role="archive-view-banner" class="archive-view-banner hidden">
  <span data-role="archive-view-text"></span>
  <div class="archive-view-actions">
    <button data-role="btn-view-close" class="btn">بستن حالت مشاهده</button>
  </div>
</div>
<div class="layout-bar" data-role="layout-bar"></div>
<!-- ?v=192 — کارت اخطارها: بین انتخاب چیدمان و فرم (با دکمهٔ «چک شد» برای اخطار شاسی) -->
<div data-role="warnings-card" class="warnings-card hidden" aria-live="polite"></div>
<div class="grid-layout">
  <div class="form-col">
    <div data-role="invoice-form-container"></div>
    <div class="card rates-card">
      <div class="rates-box rates-inline">
        <div class="rate-field">
          <span class="rate-label">درصد فروش</span>
          <span class="rate-input"><input data-role="ui-parts-profit" inputmode="decimal" value="15"><span class="rate-unit">٪</span></span>
        </div>
        <div class="rate-field">
          <span class="rate-label">درصد نصب</span>
          <span class="rate-input"><input data-role="ui-install-profit" inputmode="decimal" value="15"><span class="rate-unit">٪</span></span>
        </div>
        <button data-role="btn-save-rates" class="btn rate-save" title="ذخیره به‌عنوان پیش‌فرض">
          <i class="ri-save-3-line"></i><span class="rate-save-label">ذخیره</span>
        </button>
      </div>
    </div>

    <!-- ریز قیمت‌ها (از تب «ریز محاسبات» به صفحهٔ پیش‌فاکتور منتقل شده) -->
    <div class="bom-panel-calc">
      <div class="card">
        <div class="bom-section-title">محاسبهٔ کامل</div>
        <div class="bom-items"></div>

        <div class="bom-section-title stages-heading">جمع مبالغ هر قسمت به تفکیک مراحل</div>
        <div class="bom-stages"></div>
      </div>
    </div>
    <div class="card upload-card">
      <div class="card-title">بارگذاری تصاویر و نقشه اختصاصی پروژه</div>
      <div class="form-grid upload-grid">
        <div class="upload-box">
          <label>تصویر مدل کابین (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="cabinImage" />
          <img data-role="preview-cabinImage" class="upload-preview hidden" />
        </div>
        <div class="upload-box">
          <label>تصویر شستی / پنل (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="panelImage" />
          <img data-role="preview-panelImage" class="upload-preview hidden" />
        </div>
        <div class="upload-box">
          <label>نقشه فنی آسانسور (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="planImage" />
          <img data-role="preview-planImage" class="upload-preview hidden" />
        </div>
      </div>
    </div>
  </div>
  <aside class="summary-box">
    <h3 style="margin-bottom:1rem;color:var(--camac-yellow);">خلاصه محاسبات پروژه</h3>
    <div data-role="live-summary"></div>
    <button data-role="btn-save-invoice" class="btn btn-primary">ذخیره پیش‌فاکتور در بایگانی</button>
    <button data-role="btn-export-pdf" class="btn btn-secondary">دریافت PDF (با ویرایش چیدمان)</button>
    <button data-role="btn-edit-layout" class="btn btn-outline">ویرایش چیدمان بدون چاپ</button>
    <button data-role="btn-export-excel" class="btn btn-secondary">دانلود اکسل پیش‌فاکتور</button>
    <div data-role="pdf-progress" style="font-size:0.8rem;color:#facc15;margin-top:0.5rem;text-align:center;"></div>
  </aside>
</div>
`;

/* شناسه‌های صفحهٔ اصلی؛ در فاز ۲ نسخهٔ بدون id استفاده می‌شود تا تکرار نشوند. */
export function invoiceCardMarkup({ withIds = true } = {}) {
  if (!withIds) return INVOICE_CARD_TEMPLATE;
  return INVOICE_CARD_TEMPLATE.replace(/data-role="([^"]+)"/g, (m, role) => `id="${role}" data-role="${role}"`);
}

export function mountInvoiceCard(host = document, options = {}) {
  const section = host.querySelector ? host.querySelector('#tab-invoice') : null;
  if (!section) return null;
  if (section.dataset.cardMounted === '1') return section;
  section.innerHTML = invoiceCardMarkup(options);
  section.dataset.cardMounted = '1';
  return section;
}
