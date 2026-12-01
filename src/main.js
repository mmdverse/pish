import { calculateInvoice } from './calculations/engine.js';
import { loadSettings, saveSettings, resetSettings, loadInvoices, saveInvoice, deleteInvoice } from './storage/invoiceStore.js';
import { exportInvoiceToExcel } from './excel/exporter.js';
import { generateInvoicePDF } from './pdf/generator.js';
import { initBackgroundLogoSweep } from './components/bgLogoSweep.js';
import { initFooterFlame } from './components/footerFlame.js';

let settings = loadSettings();
let uploadedFiles = {
  cabinImage: null,
  panelImage: null,
  planImage: null
};

let currentInputs = {
  customerName: 'حیدری',
  location: 'قم',
  year: 1405,
  month: 'آبان',
  usageType: 'مسکونی',
  floorToFloor: 3.6,
  tallRoofDiff: 0,
  stops: 4,
  railInstalledByClient: 'خیر',
  capacity: 6,
  elevatorType: 'گیربکس',
  motorBrand: Object.keys(settings.motors)[0],
  speed: 1,
  counterweightPos: 'پشت',
  cabinStyle: Object.keys(settings.cabins)[1] || 'Advance',
  cabinHeight: 'ارتفاع استاندارد',
  cabinSteelColor: 'استیل نقره ای',
  cabinLightLine: 'بدون لاین',
  landingDoorBrand: Object.keys(settings.landingDoors)[0],
  landingDoorFinish: 'رنگ کوره',
  cabinDoorType: Object.keys(settings.cabinDoors)[0],
  cabinDoorFinish: 'رنگ کوره',
  cabinDoorsCount: 1,
  cabinDoorLayout: 'تک درب',
  cabinPanelModel: Object.keys(settings.cabinPanels)[0],
  landingPanelType: Object.keys(settings.landingPanels)[0],
  photocellType: 'پرده ای',
  bufferType: 'پلی اورتان',
  travelCableBrand: 'گلشنی',
  controllerBrand: Object.keys(settings.controllers)[0],
  ups: 'ندارد',
  railBrand: Object.keys(settings.rails)[0],
  railSpec: 'T5T9',
  bracketType: 'براکت معمولی',
  compChain: 'ندارد',
  newStandardItems: 'اضافه نشود',
  workshopMode: 'ندارد',
  extraNotePage1: ''
};

function fmt(n) {
  return Number(n || 0).toLocaleString('fa-IR');
}

function renderForm() {
  const container = document.getElementById('invoice-form-container');
  const selectOpts = (obj) => Object.keys(obj).map(k => `<option value="${k}">${k}</option>`).join('');

  container.innerHTML = `
    <div class="card">
      <div class="card-title">۱. مشخصات مشتری و پروژه</div>
      <div class="form-grid">
        <div class="form-group"><label>نام مشتری</label><input data-field="customerName" value="${currentInputs.customerName}"></div>
        <div class="form-group"><label>پروژه / موقعیت</label><input data-field="location" value="${currentInputs.location}"></div>
        <div class="form-group"><label>نوع کاربری</label>
          <select data-field="usageType"><option value="مسکونی">مسکونی</option><option value="تجاری">تجاری</option><option value="اداری">اداری</option></select>
        </div>
        <div class="form-group"><label>سال</label><input type="number" data-field="year" value="${currentInputs.year}"></div>
        <div class="form-group"><label>ماه</label><input data-field="month" value="${currentInputs.month}"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">۲. مشخصات فنی چاه، ظرفیت و توقف</div>
      <div class="form-grid">
        <div class="form-group"><label>نوع آسانسور</label>
          <select data-field="elevatorType"><option value="گیربکس">گیربکس</option><option value="گیرلس">گیرلس</option><option value="گیرلس 1:1">گیرلس 1:1</option><option value="روملس">روملس</option></select>
        </div>
        <div class="form-group"><label>ظرفیت (نفر)</label>
          <select data-field="capacity"><option value="4">4 نفر</option><option value="6" selected>6 نفر</option><option value="8">8 نفر</option><option value="10">10 نفر</option><option value="13">13 نفر</option></select>
        </div>
        <div class="form-group"><label>تعداد توقف</label><input type="number" min="2" max="25" data-field="stops" value="${currentInputs.stops}"></div>
        <div class="form-group"><label>کف تا کف (متر)</label><input type="number" step="0.1" data-field="floorToFloor" value="${currentInputs.floorToFloor}"></div>
        <div class="form-group"><label>تفاوت سقف بلند (متر)</label><input type="number" step="0.1" data-field="tallRoofDiff" value="${currentInputs.tallRoofDiff}"></div>
        <div class="form-group"><label>سرعت نامی (m/s)</label>
          <select data-field="speed"><option value="1">1 m/s</option><option value="1.6">1.6 m/s</option></select>
        </div>
        <div class="form-group"><label>جانمایی کادر وزنه</label>
          <select data-field="counterweightPos"><option value="پشت">پشت</option><option value="بغل">بغل</option></select>
        </div>
        <div class="form-group"><label>نصب ریل توسط کارفرما؟</label>
          <select data-field="railInstalledByClient"><option value="خیر">خیر</option><option value="بله">بله</option></select>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">۳. موتور، تابلو فرمان، ریل و کابین</div>
      <div class="form-grid">
        <div class="form-group"><label>برند موتور</label><select data-field="motorBrand">${selectOpts(settings.motors)}</select></div>
        <div class="form-group"><label>تابلو فرمان</label><select data-field="controllerBrand">${selectOpts(settings.controllers)}</select></div>
        <div class="form-group"><label>سبک کابین</label><select data-field="cabinStyle">${selectOpts(settings.cabins)}</select></div>
        <div class="form-group"><label>رنگ استیل کابین</label>
          <select data-field="cabinSteelColor"><option value="استیل نقره ای">استیل نقره‌ای</option><option value="طلایی">طلایی</option><option value="دودی">دودی</option><option value="مسی">مسی</option></select>
        </div>
        <div class="form-group"><label>لاین نوری کابین</label>
          <select data-field="cabinLightLine"><option value="بدون لاین">بدون لاین</option><option value="با لاین نوری">با لاین نوری</option></select>
        </div>
        <div class="form-group"><label>برند ریل</label><select data-field="railBrand">${selectOpts(settings.rails)}</select></div>
        <div class="form-group"><label>مشخصات ریل</label>
          <select data-field="railSpec"><option value="T5T9">T5T9</option><option value="T5T16">T5T16</option><option value="T9T16">T9T16</option></select>
        </div>
        <div class="form-group"><label>نوع براکت</label>
          <select data-field="bracketType"><option value="براکت معمولی">براکت معمولی</option><option value="براکت خاص">براکت خاص</option></select>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">۴. درب‌ها، شستی و تجهیزات جانبی</div>
      <div class="form-grid">
        <div class="form-group"><label>درب طبقه</label><select data-field="landingDoorBrand">${selectOpts(settings.landingDoors)}</select></div>
        <div class="form-group"><label>درب کابین</label><select data-field="cabinDoorType">${selectOpts(settings.cabinDoors)}</select></div>
        <div class="form-group"><label>تعداد درب کابین</label><input type="number" min="1" max="3" data-field="cabinDoorsCount" value="${currentInputs.cabinDoorsCount}"></div>
        <div class="form-group"><label>شاسی کابین</label><select data-field="cabinPanelModel">${selectOpts(settings.cabinPanels)}</select></div>
        <div class="form-group"><label>شاسی طبقه</label><select data-field="landingPanelType">${selectOpts(settings.landingPanels)}</select></div>
        <div class="form-group"><label>فتوسل</label><select data-field="photocellType"><option value="پرده ای">پرده ای</option><option value="نقطه ای">نقطه ای</option></select></div>
        <div class="form-group"><label>بافر</label><select data-field="bufferType"><option value="پلی اورتان">پلی اورتان</option><option value="هیدرولیک">هیدرولیک</option></select></div>
        <div class="form-group"><label>UPS با باتری</label><select data-field="ups"><option value="ندارد">ندارد</option><option value="دارد">دارد</option></select></div>
        <div class="form-group"><label>موارد استاندارد جدید</label><select data-field="newStandardItems"><option value="اضافه نشود">اضافه نشود</option><option value="اضافه شود">اضافه شود</option></select></div>
        <div class="form-group"><label>تجهیزات کارگاهی</label><select data-field="workshopMode"><option value="ندارد">ندارد</option><option value="دارد">دارد</option></select></div>
        <div id="extra-note-group" class="form-group ${currentInputs.newStandardItems === 'اضافه شود' ? '' : 'hidden'}" style="grid-column:1 / -1;"><label>توضیحات تکمیلی استاندارد جدید / صفحه ۱ PDF (اختیاری)</label><input data-field="extraNotePage1" placeholder="مثلاً: آسانسور با مشخصات فوق ۱۶ توقف ۱۴ نفره مبلغ ... تومان خواهد شد." value="${currentInputs.extraNotePage1 || ''}"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-title">۵. بارگذاری تصاویر و نقشه اختصاصی پروژه</div>
      <div class="form-grid">
        <div class="upload-box">
          <label style="font-weight:700;display:block;margin-bottom:0.5rem;">تصویر مدل کابین (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="cabinImage" />
          <img id="preview-cabinImage" class="upload-preview hidden" />
        </div>
        <div class="upload-box">
          <label style="font-weight:700;display:block;margin-bottom:0.5rem;">تصویر شستی / پنل (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="panelImage" />
          <img id="preview-panelImage" class="upload-preview hidden" />
        </div>
        <div class="upload-box">
          <label style="font-weight:700;display:block;margin-bottom:0.5rem;">نقشه فنی آسانسور (تصویر یا PDF)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-upload="planImage" />
          <img id="preview-planImage" class="upload-preview hidden" />
        </div>
      </div>
    </div>
  `;

  // Sync select values & bind events
  container.querySelectorAll('[data-field]').forEach(el => {
    const field = el.dataset.field;
    if (el.tagName === 'SELECT') el.value = currentInputs[field];
    el.addEventListener('input', () => {
      currentInputs[field] = el.type === 'number' ? Number(el.value) : el.value;
      if (field === 'newStandardItems') {
        const noteGrp = document.getElementById('extra-note-group');
        if (noteGrp) noteGrp.classList.toggle('hidden', el.value !== 'اضافه شود');
      }
      updateCalculation();
    });
  });

  container.querySelectorAll('[data-upload]').forEach(el => {
    el.addEventListener('change', async (e) => {
      const key = el.dataset.upload;
      const file = e.target.files[0];
      if (!file) return;
      const img = document.getElementById(`preview-${key}`);
      if (file.type === 'application/pdf') {
        try {
          if (!window.pdfjsLib) {
            await new Promise((res, rej) => {
              const s = document.createElement('script');
              s.src = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
              s.onload = res;
              s.onerror = rej;
              document.head.appendChild(s);
            });
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
          }
          const buf = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
          const page = await pdf.getPage(1);
          const vp = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          uploadedFiles[key] = dataUrl;
          img.src = dataUrl;
          img.classList.remove('hidden');
        } catch (err) {
          alert('خطا در پردازش فایل PDF: ' + err.message);
        }
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        uploadedFiles[key] = reader.result;
        img.src = reader.result;
        img.classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });
  });
}

let lastResult = null;

function updateCalculation() {
  lastResult = calculateInvoice(currentInputs, settings);
  const s = lastResult.summary;

  document.getElementById('live-summary').innerHTML = `
    <div class="summary-row"><span>طول مسیر / ریل:</span><span>${lastResult.meta.railLength} متر</span></div>
    <div class="summary-row"><span>جمع کل قطعات:</span><span>${fmt(s.partsSubtotal)} تومان</span></div>
    <div class="summary-row"><span>سود قطعات (${Math.round(settings.parameters.partsProfitRate * 100)}%):</span><span>${fmt(s.partsProfit)} تومان</span></div>
    <div class="summary-row"><span>جمع اجرت نصب:</span><span>${fmt(s.installSubtotal)} تومان</span></div>
    <div class="summary-row"><span>سود نصب (${Math.round(settings.parameters.installProfitRate * 100)}%):</span><span>${fmt(s.installProfit)} تومان</span></div>
    <div class="summary-row"><span>حمل و استاندارد:</span><span>${fmt(s.transportCost + s.stdCost)} تومان</span></div>
    <div class="summary-total">
      <span style="font-size:0.85rem;font-weight:700;">قیمت پیشنهادی نهایی کاماک</span>
      <span class="amount">${fmt(s.grandTotal)} تومان</span>
    </div>
  `;

  // Update BOM table
  const tbody = document.querySelector('#bom-table tbody');
  const allRows = [...lastResult.items, ...lastResult.installItems];
  tbody.innerHTML = allRows.map((it, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${it.category}</td>
      <td>${it.name}</td>
      <td>${it.qty}</td>
      <td>${it.unit}</td>
      <td>${fmt(it.unitPrice)}</td>
      <td style="font-weight:700;">${fmt(it.total)}</td>
    </tr>
  `).join('');
}

function renderSettings() {
  const container = document.getElementById('settings-container');
  container.innerHTML = `
    <h4 style="margin:1rem 0 0.5rem;">پارامترهای مالی و ضرایب</h4>
    <div class="form-grid">
      <div class="form-group"><label>ضریب سود قطعات (مثلاً 0.15)</label><input type="number" step="0.01" id="set-partsProfit" value="${settings.parameters.partsProfitRate}"></div>
      <div class="form-group"><label>ضریب سود نصب (مثلاً 0.15)</label><input type="number" step="0.01" id="set-installProfit" value="${settings.parameters.installProfitRate}"></div>
      <div class="form-group"><label>هزینه استاندارد و بیمه (تومان)</label><input type="number" id="set-stdCost" value="${settings.parameters.standardAndInsurance}"></div>
      <div class="form-group"><label>هزینه حمل پایه (تومان)</label><input type="number" id="set-transport" value="${settings.parameters.transportBase}"></div>
    </div>
    <h4 style="margin:1.5rem 0 0.5rem;">قیمت موتورها (تومان)</h4>
    <div class="form-grid">
      ${Object.entries(settings.motors).map(([k, v]) => `
        <div class="form-group"><label>${k}</label><input type="number" data-motor-price="${k}" value="${v.price}"></div>
      `).join('')}
    </div>
    <h4 style="margin:1.5rem 0 0.5rem;">قیمت پایه کابین‌ها (تومان)</h4>
    <div class="form-grid">
      ${Object.entries(settings.cabins).map(([k, v]) => `
        <div class="form-group"><label>${v.label}</label><input type="number" data-cabin-price="${k}" value="${v.basePrice}"></div>
      `).join('')}
    </div>
  `;
}

function renderArchive() {
  const list = loadInvoices();
  const container = document.getElementById('archive-list');
  if (!list.length) {
    container.innerHTML = '<p style="color:#6b7280;">هنوز پیش‌فاکتوری ذخیره نشده است.</p>';
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>شماره</th><th>مشتری</th><th>پروژه</th><th>توقف / ظرفیت</th><th>مبلغ کل (تومان)</th><th>تاریخ</th><th>عملیات</th></tr></thead>
      <tbody>
        ${list.map(inv => `
          <tr>
            <td>${inv.id}</td>
            <td>${inv.inputs.customerName}</td>
            <td>${inv.inputs.location}</td>
            <td>${inv.inputs.stops} توقف / ${inv.inputs.capacity} نفر</td>
            <td style="font-weight:700;">${fmt(inv.result.summary.grandTotal)}</td>
            <td>${new Date(inv.createdAt).toLocaleDateString('fa-IR')}</td>
            <td style="display:flex;gap:0.4rem;">
              <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;" data-pdf-id="${inv.id}">PDF</button>
              <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;" data-xls-id="${inv.id}">Excel</button>
              <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;color:#dc2626;" data-del-id="${inv.id}">حذف</button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  container.querySelectorAll('[data-pdf-id]').forEach(btn => {
    btn.onclick = () => {
      const inv = loadInvoices().find(x => x.id === btn.dataset.pdfId);
      if (inv) generateInvoicePDF(inv);
    };
  });
  container.querySelectorAll('[data-xls-id]').forEach(btn => {
    btn.onclick = () => {
      const inv = loadInvoices().find(x => x.id === btn.dataset.xlsId);
      if (inv) exportInvoiceToExcel(inv);
    };
  });
  container.querySelectorAll('[data-del-id]').forEach(btn => {
    btn.onclick = () => {
      deleteInvoice(btn.dataset.delId);
      renderArchive();
    };
  });
}

// Tab navigation (header + footer icon buttons)
function switchTab(tabId) {
  document.querySelectorAll('.nav-btn, .footer-icon-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(tabId).classList.remove('hidden');
  if (tabId === 'tab-archive') renderArchive();
}

document.querySelectorAll('.nav-btn, .footer-icon-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Actions
document.getElementById('btn-save-invoice').onclick = () => {
  const id = 'CMC-' + Date.now().toString().slice(-6);
  const record = {
    id,
    createdAt: new Date().toISOString(),
    inputs: structuredClone(currentInputs),
    settingsSnapshot: structuredClone(settings),
    result: structuredClone(lastResult),
    files: structuredClone(uploadedFiles)
  };
  saveInvoice(record);
  alert(`پیش‌فاکتور با شماره ${id} با موفقیت ذخیره شد.`);
};

document.getElementById('btn-export-excel').onclick = () => {
  exportInvoiceToExcel({
    id: 'LIVE',
    createdAt: new Date().toISOString(),
    inputs: currentInputs,
    result: lastResult
  });
};

document.getElementById('btn-export-pdf').onclick = async () => {
  const prog = document.getElementById('pdf-progress');
  prog.textContent = 'در حال تولید PDF چندصفحه‌ای...';
  await generateInvoicePDF({
    id: 'LIVE',
    createdAt: new Date().toISOString(),
    inputs: currentInputs,
    result: lastResult,
    files: uploadedFiles
  }, (pct) => { prog.textContent = `در حال رندر صفحات: ${pct}%`; });
  prog.textContent = 'PDF با موفقیت آماده و دانلود شد.';
};

document.getElementById('btn-save-settings').onclick = () => {
  if (!confirm('آیا از ذخیره تنظیمات و قیمت‌های جدید مطمئن هستید؟')) return;
  settings.parameters.partsProfitRate = Number(document.getElementById('set-partsProfit').value);
  settings.parameters.installProfitRate = Number(document.getElementById('set-installProfit').value);
  settings.parameters.standardAndInsurance = Number(document.getElementById('set-stdCost').value);
  settings.parameters.transportBase = Number(document.getElementById('set-transport').value);
  document.querySelectorAll('[data-motor-price]').forEach(el => {
    settings.motors[el.dataset.motorPrice].price = Number(el.value);
  });
  document.querySelectorAll('[data-cabin-price]').forEach(el => {
    settings.cabins[el.dataset.cabinPrice].basePrice = Number(el.value);
  });
  saveSettings(settings);
  updateCalculation();
  alert('تنظیمات جدید ذخیره شد و روی محاسبات جدید اعمال گردید.');
};

document.getElementById('btn-json-help').onclick = () => {
  document.getElementById('json-help-modal').classList.remove('hidden');
};
document.getElementById('btn-close-json-help').onclick = () => {
  document.getElementById('json-help-modal').classList.add('hidden');
};
document.getElementById('json-help-modal').onclick = (e) => {
  if (e.target.id === 'json-help-modal') e.target.classList.add('hidden');
};

document.getElementById('btn-export-settings').onclick = () => {
  const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'camac_settings.json';
  a.click();
};

document.getElementById('btn-import-settings').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    settings = { ...settings, ...parsed };
    saveSettings(settings);
    renderSettings();
    renderForm();
    updateCalculation();
    alert('تنظیمات با موفقیت از فایل وارد و ذخیره شد.');
  } catch {
    alert('فایل تنظیمات نامعتبر است.');
  }
};

document.getElementById('btn-reset-settings').onclick = () => {
  if (!confirm('آیا از بازگشت تمام قیمت‌ها و پارامترها به حالت پیش‌فرض کارخانه مطمئن هستید؟')) return;
  settings = resetSettings();
  renderSettings();
  renderForm();
  updateCalculation();
  alert('تنظیمات به حالت پیش‌فرض کارخانه بازگشت.');
};

// Init
renderForm();
renderSettings();
updateCalculation();
initBackgroundLogoSweep();
initFooterFlame();

const themeBtn = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');
function applyTheme(isLight) {
  document.documentElement.classList.toggle('light-mode', isLight);
  document.body.classList.toggle('light-mode', isLight);
  if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
}
applyTheme(localStorage.getItem('camac_theme') === 'light');
if (themeBtn) {
  themeBtn.onclick = () => {
    const nextLight = !document.body.classList.contains('light-mode');
    localStorage.setItem('camac_theme', nextLight ? 'light' : 'dark');
    themeBtn.classList.remove('spin');
    void themeBtn.offsetWidth;
    themeBtn.classList.add('spin');
    applyTheme(nextLight);
  };
}
