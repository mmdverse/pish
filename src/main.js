import { calculateInvoice, DEFAULT_INPUTS } from './calculations/engine.js';
import { loadSettings, saveSettings, resetSettings, loadInvoices, saveInvoice, deleteInvoice } from './storage/invoiceStore.js';
import { exportInvoiceToExcel } from './excel/exporter.js';
import { generateInvoicePDF } from './pdf/generator.js';
import { initBackgroundLogoSweep } from './components/bgLogoSweep.js';
import { initFooterFlame } from './components/footerFlame.js';
import { LAYOUTS, MONTHS } from './core/options.js';
import { PRICE_LABELS, FORM_OPTION_GROUPS } from './core/defaults.js';

let settings = loadSettings();
let lastResult = null;
let activeSection = null;
let currentLayout = settings.defaults?.layout || 'grid3';
let warehouseTab = 'invoice';

let uploadedFiles = {
  cabinImage: null,
  panelImage: null,
  planImage: null
};

function buildInitialInputs() {
  const base = { ...DEFAULT_INPUTS, ...(settings.defaults || {}) };
  Object.keys(settings.defaults || {}).forEach((k) => {
    if (k in DEFAULT_INPUTS) base[k] = settings.defaults[k];
  });
  base.priceMode = { ...DEFAULT_INPUTS.priceMode };
  return base;
}

let currentInputs = buildInitialInputs();

function fmt(n) {
  return Number(n || 0).toLocaleString('fa-IR');
}

function toFa(str) {
  return String(str ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

function optionsOf(key) {
  const list = (settings.options && settings.options[key]) || DEFAULT_INPUTS[key] || [];
  return Array.isArray(list) ? list : [];
}

function fieldOptions(key) {
  const list = optionsOf(key);
  const current = currentInputs[key];
  const normalized = list.map(String);
  if (current !== undefined && current !== null && current !== '' && !normalized.includes(String(current))) {
    return [String(current), ...normalized];
  }
  return normalized;
}

function selectField(key, label, source = key, extraClass = '') {
  const value = currentInputs[key];
  const options = fieldOptions(source)
    .map((opt) => `<option value="${opt}" ${String(opt) === String(value) ? 'selected' : ''}>${opt}</option>`)
    .join('');
  return `
    <div class="cell ${extraClass}">
      <span class="cell-label">${label}</span>
      <select class="cell-input" data-field="${key}" data-type="select">${options}</select>
    </div>`;
}

function textField(key, label, placeholder = '', extraClass = '') {
  return `
    <div class="cell ${extraClass}">
      <span class="cell-label">${label}</span>
      <input class="cell-input" data-field="${key}" data-type="text" placeholder="${placeholder}" value="${currentInputs[key] ?? ''}">
    </div>`;
}

function numberField(key, label, step = '1', extraClass = '') {
  const value = currentInputs[key] === null || currentInputs[key] === undefined ? '' : currentInputs[key];
  return `
    <div class="cell ${extraClass}">
      <span class="cell-label">${label}</span>
      <input class="cell-input" data-field="${key}" data-type="number" inputmode="decimal" step="${step}" value="${value}">
    </div>`;
}

function readonlyField(id, label, extraClass = '') {
  return `
    <div class="cell cell-readonly ${extraClass}">
      <span class="cell-label">${label}</span>
      <span class="cell-value" id="${id}">—</span>
    </div>`;
}

function priceField(key, label, cell, extraClass = '') {
  const mode = currentInputs.priceMode?.[key] || 'manual';
  return `
    <div class="cell cell-price ${extraClass}">
      <span class="cell-label">${label}</span>
      <input class="cell-input" data-field="${key}Price" data-type="price" inputmode="numeric" value="${currentInputs[`${key}Price`] ?? ''}" data-price-cell="${cell}">
      <button type="button" class="cell-chip ${mode === 'auto' ? 'active' : ''}" data-price-mode="${key}" title="محاسبه خودکار از جدول مرجع">خودکار</button>
    </div>`;
}

function fixedPriceField(key, label, cell, extraClass = '') {
  return `
    <div class="cell cell-price ${extraClass}">
      <span class="cell-label">${label}</span>
      <input class="cell-input" data-field="${key}Price" data-type="price" inputmode="numeric" value="${currentInputs[`${key}Price`] ?? ''}" data-price-cell="${cell}">
    </div>`;
}

function noteField(key, label, placeholder, extraClass = 'span-2') {
  return `
    <div class="cell ${extraClass}">
      <span class="cell-label">${label}</span>
      <input class="cell-input" data-field="${key}" data-type="text" placeholder="${placeholder}" value="${currentInputs[key] ?? ''}">
    </div>`;
}

const SECTIONS = [
  {
    id: 's1',
    icon: 'ri-user-3-line',
    title: '۱. مشخصات مشتری و پروژه',
    summary: () => `${currentInputs.customerName || 'بدون نام'} • ${currentInputs.location}`,
    body: () => `
      ${textField('customerName', 'نام مشتری', 'مثلاً حیدری')}
      ${textField('projectName', 'پروژه', 'نام یا آدرس پروژه')}
      ${selectField('location', 'موقعیت', 'location')}
      ${numberField('year', 'سال')}
      ${selectField('month', 'ماه', 'month')}
      ${selectField('usageType', 'نوع کاربری', 'usageType')}`
  },
  {
    id: 's2',
    icon: 'ri-ruler-2-line',
    title: '۲. مشخصات پروژه',
    summary: () => `${toFa(currentInputs.capacity)} نفر • ${toFa(currentInputs.stops)} توقف`,
    body: () => `
      ${selectField('capacity', 'ظرفیت (نفر)', 'capacity')}
      ${numberField('stops', 'تعداد توقف')}
      ${numberField('floorToFloor', 'کف تا کف (متر)', '0.1')}
      ${numberField('tallRoofDiff', 'تفاوت سقف بلندتر (متر)', '0.1')}
      ${readonlyField('ro-railLength', 'طول مسیر (متر)')}`
  },
  {
    id: 's3',
    icon: 'ri-route-line',
    title: '۳. آهنکشی و ریل',
    summary: () => `${currentInputs.railSpec} • ${currentInputs.railBrand}`,
    body: () => `
      ${selectField('railInstalledByClient', 'نصب ریل توسط کارفرما انجام شده', 'yesNo')}
      ${selectField('anchorType', 'آهنکشی', 'anchorType')}
      ${readonlyField('ro-effectiveRail', 'طول محاسبه ریل (متر)')}
      ${selectField('railSpec', 'نوع ریل', 'railSpec')}
      ${selectField('railBrand', 'برند ریل', 'railBrand')}
      ${selectField('bracketType', 'نوع براکت', 'bracketType')}`
  },
  {
    id: 's4',
    icon: 'ri-door-open-line',
    title: '۴. درب',
    summary: () => `${currentInputs.landingDoorBrand} • ${currentInputs.doorType} ${toFa(currentInputs.doorWidth)}`,
    body: () => `
      ${priceField('landingDoor', 'قیمت درب طبقه (تومان)', 'E20')}
      ${priceField('cabinDoor', 'قیمت درب کابین (تومان)', 'E21')}
      ${selectField('landingDoorBrand', 'برند درب', 'landingDoorBrand')}
      ${selectField('doorType', 'نوع درب', 'doorType')}
      ${selectField('doorWidth', 'عرض درب (cm)', 'doorWidth')}
      ${selectField('doorHeight', 'ارتفاع درب (cm)', 'doorHeight')}
      ${selectField('doorLeaves', 'تعداد لته', 'doorLeaves')}
      ${selectField('landingDoorSteel', 'استیل درب طبقه', 'steelFinish')}
      ${selectField('cabinDoorSteel', 'استیل درب کابین', 'steelFinish')}
      ${selectField('doorStatus', 'وضعیت درب‌ها', 'doorStatus')}
      ${selectField('doorColorType', 'نوع رنگ درب', 'doorColorType')}
      ${selectField('cabinDoorsCount', 'تعداد درب کابین', 'cabinDoorsCount')}
      ${selectField('cabinDoorPosition', 'موقعیت درب کابین', 'cabinDoorPosition')}`
  },
  {
    id: 's5',
    icon: 'ri-layout-top-2-line',
    title: '۵. کابین و کادروزنه',
    summary: () => `${currentInputs.cabinStyle} • ${currentInputs.cabinHeight}`,
    body: () => `
      ${priceField('cabin', 'قیمت کابین (تومان)', 'E19')}
      ${selectField('cabinSteelColor', 'تزئینات کابین', 'cabinSteelColor')}
      ${selectField('cabinHeight', 'ارتفاع کابین', 'cabinHeight')}
      ${selectField('cabinStyle', 'نوع کابین', 'cabinStyle')}
      ${selectField('cabinBody', 'جنس بدنه', 'cabinBody')}
      ${selectField('cabinLightLine', 'لاین', 'cabinLightLine')}
      ${selectField('photocellType', 'فتوسل', 'photocellType')}
      ${selectField('counterweightPos', 'جانمایی کادروزنه', 'counterweightPos')}
      ${selectField('counterweightOpening', 'دهنه ریل وزنه', 'counterweightOpening')}
      ${readonlyField('ro-counterweightDims', 'ابعاد وزنه')}`
  },
  {
    id: 's6',
    icon: 'ri-layout-masonry-line',
    title: '۶. شاسی',
    summary: () => currentInputs.landingPanelStatus,
    body: () => `
      ${fixedPriceField('cabinPanel', 'قیمت شاسی کابین (تومان)', 'E23')}
      ${fixedPriceField('landingPanel', 'قیمت شاسی طبقه (تومان)', 'E24')}
      ${selectField('cabinPanelModel', 'مدل شاسی کابین', 'cabinPanelModel')}
      ${selectField('landingPanelStatus', 'وضعیت شاسی طبقه', 'landingPanelStatus')}`
  },
  {
    id: 's7',
    icon: 'ri-settings-5-line',
    title: '۷. موتور',
    summary: () => `${currentInputs.motorBrand} • ${toFa(currentInputs.speed)} m/s`,
    body: () => `
      ${selectField('elevatorType', 'نوع آسانسور', 'elevatorType')}
      ${selectField('motorBrand', 'نام موتور', 'motorBrand')}
      ${priceField('motor', 'قیمت موتور (تومان)', 'E14')}
      ${selectField('speed', 'سرعت موتور (m/s)', 'speed')}
      ${readonlyField('ro-grooves', 'تعداد شیار فلکه')}
      ${readonlyField('ro-rope', 'قطر سیم بکسل')}
      ${readonlyField('ro-motorSpec', 'توان و آمپر موتور', 'span-2')}`
  },
  {
    id: 's8',
    icon: 'ri-cpu-line',
    title: '۸. تابلو فرمان',
    summary: () => `${currentInputs.drive} • ${currentInputs.panelPower}`,
    body: () => `
      ${selectField('controllerBrand', 'برند تابلو', 'controllerBrand')}
      ${priceField('controller', 'قیمت تابلو (تومان)', 'E27')}
      ${selectField('drive', 'درایو', 'drive')}
      ${selectField('panelPower', 'توان', 'panelPower')}
      ${selectField('ups', 'UPS با باتری', 'ups')}`
  },
  {
    id: 's9',
    icon: 'ri-list-check-2',
    title: '۹. سایر موارد',
    summary: () => `${currentInputs.travelCableBrand} • ${currentInputs.bufferType}`,
    body: () => `
      ${selectField('travelCableBrand', 'تراول کابل', 'travelCableBrand')}
      ${selectField('bufferType', 'بافر', 'bufferType')}
      ${selectField('compChain', 'زنجیر جبران', 'compChain')}
      ${selectField('newStandardItems', 'موارد استاندارد جدید', 'newStandardItems')}
      ${selectField('workshopMode', 'کارگاهی', 'workshopMode')}
      <div class="cell span-2 std-note ${currentInputs.newStandardItems === 'اضافه شود' ? '' : 'hidden'}" data-std-note>
        <span class="cell-label">توضیحات استانداردسازی</span>
        <input class="cell-input" data-field="standardNote" data-type="text" placeholder="شرح موارد استاندارد در نظر گرفته‌شده" value="${currentInputs.standardNote ?? ''}">
      </div>
      <div class="cell span-2 std-note ${currentInputs.newStandardItems === 'اضافه شود' ? '' : 'hidden'}" data-std-note>
        <span class="cell-label">توضیحات تکمیلی</span>
        <input class="cell-input" data-field="extraNote" data-type="text" placeholder="توضیح تکمیلی که در صفحه اول پیش‌فاکتور چاپ می‌شود" value="${currentInputs.extraNote ?? ''}">
      </div>`
  }
];

function renderLayoutBar() {
  const bar = document.getElementById('layout-bar');
  if (!bar) return;
  bar.innerHTML = LAYOUTS.map((l) => `
    <button type="button" class="layout-btn ${currentLayout === l.id ? 'active' : ''}" data-layout="${l.id}" title="${l.label}">
      <i class="${l.icon}"></i><span>${l.label}</span>
    </button>
  `).join('');
  bar.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.onclick = () => {
      currentLayout = btn.dataset.layout;
      if (currentLayout === 'open') activeSection = null;
      document.getElementById('invoice-form-container').dataset.layout = currentLayout;
      settings.defaults.layout = currentLayout;
      saveSettings(settings);
      renderLayoutBar();
      renderForm();
      updateCalculation();
    };
  });
}

function renderForm() {
  const container = document.getElementById('invoice-form-container');
  container.dataset.layout = currentLayout;
  container.innerHTML = `
    <div class="sections-grid">
      ${SECTIONS.map((section) => {
        const isOpen = currentLayout === 'open' || activeSection === section.id;
        return `
          <section class="section-cell ${isOpen ? 'is-open' : ''}" data-section="${section.id}">
            <header class="section-head" data-toggle="${section.id}">
              <span class="section-title"><i class="${section.icon} section-icon"></i>${section.title}</span>
              <span class="section-sum" data-sum="${section.id}">${section.summary()}</span>
              <i class="ri-arrow-down-s-line section-chevron"></i>
            </header>
            <div class="section-body">
              <div class="cell-grid">${section.body()}</div>
            </div>
          </section>`;
      }).join('')}
    </div>

  `;

  container.querySelectorAll('[data-toggle]').forEach((head) => {
    head.onclick = () => {
      const id = head.dataset.toggle;
      if (currentLayout === 'open') return;
      activeSection = activeSection === id ? null : id;
      container.querySelectorAll('.section-cell').forEach((cell) => {
        cell.classList.toggle('is-open', cell.dataset.section === activeSection);
      });
    };
  });

  container.querySelectorAll('[data-field]').forEach((el) => {
    const field = el.dataset.field;
    const type = el.dataset.type;
    if (el.tagName === 'SELECT') el.value = currentInputs[field] ?? '';
    el.addEventListener('input', () => {
      if (type === 'number' || type === 'price') {
        currentInputs[field] = el.value === '' ? null : Number(el.value);
      } else if (el.tagName === 'SELECT' && optionsOf(field).some((o) => typeof o === 'number')) {
        currentInputs[field] = el.value === '' ? null : Number(el.value);
      } else {
        currentInputs[field] = el.value;
      }
      if (field === 'newStandardItems') {
        container.querySelectorAll('[data-std-note]').forEach((n) => n.classList.toggle('hidden', el.value !== 'اضافه شود'));
      }
      updateCalculation();
    });
  });

  container.querySelectorAll('[data-price-mode]').forEach((btn) => {
    btn.onclick = () => {
      const key = btn.dataset.priceMode;
      const isAuto = currentInputs.priceMode[key] === 'auto';
      currentInputs.priceMode[key] = isAuto ? 'manual' : 'auto';
      btn.classList.toggle('active', !isAuto);
      updateCalculation();
    };
  });
}

function bindUploads(container) {
  container.querySelectorAll('[data-upload]').forEach((el) => {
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

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function updateSectionSummaries() {
  SECTIONS.forEach((section) => {
    const el = document.querySelector(`[data-sum="${section.id}"]`);
    if (el) el.textContent = section.summary();
  });
}

function applyPriceFields() {
  if (!lastResult) return;
  Object.entries(lastResult.priceInfo).forEach(([key, info]) => {
    const input = document.querySelector(`[data-field="${key}Price"]`);
    if (!input) return;
    if (info.mode === 'auto') {
      input.readOnly = true;
      input.value = info.suggestion > 0 ? info.suggestion : '';
      input.classList.add('is-auto');
      if (info.suggestionText) input.placeholder = info.suggestionText;
      currentInputs[`${key}Price`] = info.suggestion > 0 ? info.suggestion : null;
    } else {
      input.readOnly = false;
      input.classList.remove('is-auto');
      if (!input.value && info.value) input.value = info.value;
    }
  });
}

function updateCalculation() {
  lastResult = calculateInvoice(currentInputs, settings);
  const s = lastResult.summary;
  const m = lastResult.meta;

  setText('ro-railLength', `${toFa(m.railLength)} متر`);
  setText('ro-effectiveRail', `${toFa(m.effectiveRailLength)} متر`);
  setText('ro-counterweightDims', `${toFa(m.counterweightDims)} (${m.counterweightStatus || '—'})`);
  setText('ro-grooves', toFa(m.motorGrooves ?? '—'));
  setText('ro-rope', `${toFa(m.ropeDiameter)} میلی‌متر`);
  setText('ro-motorSpec', m.motorSummary || '—');

  applyPriceFields();

  const summaryEl = document.getElementById('live-summary');
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="summary-row"><span>طول مسیر / ریل:</span><span>${toFa(m.railLength)} متر</span></div>
      <div class="summary-row"><span>جمع کل قطعات:</span><span>${fmt(s.partsSubtotal)} تومان</span></div>
      <div class="summary-row"><span>سود قطعات (${Math.round((settings.rates?.partsProfit ?? 0.15) * 100)}%):</span><span>${fmt(s.partsProfit)} تومان</span></div>
      <div class="summary-row"><span>جمع اجرت نصب:</span><span>${fmt(s.installSubtotal)} تومان</span></div>
      <div class="summary-row"><span>سود نصب (${Math.round((settings.rates?.installProfit ?? 0.15) * 100)}%):</span><span>${fmt(s.installProfit)} تومان</span></div>
      <div class="summary-row"><span>حمل و استاندارد:</span><span>${fmt(s.transportCost + s.stdCost)} تومان</span></div>
      <div class="summary-total">
        <span style="font-size:0.85rem;font-weight:700;">قیمت پیشنهادی نهایی کاماک</span>
        <span class="amount">${fmt(s.grandTotal)} تومان</span>
      </div>
    `;
  }

  const tbody = document.querySelector('#bom-table tbody');
  if (tbody) {
    const allRows = [...lastResult.items, ...lastResult.installItems];
    tbody.innerHTML = allRows.map((it, idx) => `
      <tr>
        <td>${toFa(idx + 1)}</td>
        <td>${it.category}</td>
        <td>${it.name}</td>
        <td>${toFa(it.qty)}</td>
        <td>${it.unit}</td>
        <td>${fmt(it.unitPrice)}</td>
        <td style="font-weight:700;">${fmt(it.total)}</td>
      </tr>
    `).join('');
  }

  updateSectionSummaries();
}

function renderSettings() {
  const container = document.getElementById('settings-container');
  if (!container) return;

  const rateRows = `
    <div class="cell-grid">
      <div class="cell"><span class="cell-label">ضریب سود قطعات</span><input class="cell-input" type="number" step="0.01" id="set-partsProfit" value="${settings.rates.partsProfit}"></div>
      <div class="cell"><span class="cell-label">ضریب سود نصب</span><input class="cell-input" type="number" step="0.01" id="set-installProfit" value="${settings.rates.installProfit}"></div>
      <div class="cell"><span class="cell-label">مالیات بر عملکرد</span><input class="cell-input" type="number" step="0.01" id="set-performanceTax" value="${settings.rates.performanceTax}"></div>
      <div class="cell"><span class="cell-label">مالیات بر ارزش افزوده</span><input class="cell-input" type="number" step="0.01" id="set-vat" value="${settings.rates.vat}"></div>
      <div class="cell"><span class="cell-label">بیمه تامین اجتماعی</span><input class="cell-input" type="number" step="0.01" id="set-socialInsurance" value="${settings.rates.socialInsurance}"></div>
      <div class="cell"><span class="cell-label">نسبت پیش‌پرداخت</span><input class="cell-input" type="number" step="0.05" id="set-advance" value="${settings.parameters.advancePaymentRatio}"></div>
    </div>`;

  const mainPrices = [
    { cell: 'E14', label: 'قیمت موتور' },
    { cell: 'E19', label: 'قیمت کابین' },
    { cell: 'E20', label: 'قیمت درب طبقه' },
    { cell: 'E21', label: 'قیمت درب کابین' },
    { cell: 'E23', label: 'قیمت شاسی کابین' },
    { cell: 'E24', label: 'قیمت شاسی طبقه' },
    { cell: 'E27', label: 'قیمت تابلو فرمان' }
  ].map((item) => `
      <div class="cell">
        <span class="cell-label">${item.label}</span>
        <input class="cell-input" type="number" data-price-setting="${item.cell}" value="${settings.unitPrices[item.cell] ?? 0}">
      </div>`).join('');

  const travelPrices = Object.entries(settings.travelCablePrices || {}).map(([brand, price]) => `
      <div class="cell">
        <span class="cell-label">${brand}</span>
        <input class="cell-input" type="number" data-travel-price="${brand}" value="${price}">
      </div>`).join('');

  const categories = [...new Set(PRICE_LABELS.map((p) => p.category))];
  const priceTables = categories.map((cat) => {
    const rows = PRICE_LABELS.filter((p) => p.category === cat).map((p) => `
      <div class="cell">
        <span class="cell-label">${p.name}${p.unit ? ` (${p.unit})` : ''}</span>
        <input class="cell-input" type="number" data-price-setting="${p.cell}" value="${settings.unitPrices[p.cell] ?? 0}">
      </div>`).join('');
    return `
      <details class="settings-group">
        <summary>${cat || 'سایر'} <span class="muted">${PRICE_LABELS.filter((p) => p.category === cat).length} قلم</span></summary>
        <div class="cell-grid">${rows}</div>
      </details>`;
  }).join('');

  const optionGroups = FORM_OPTION_GROUPS.map((group) => {
    const list = optionsOf(group.key);
    return `
      <details class="settings-group">
        <summary>${group.label}</summary>
        <textarea class="option-textarea" data-option-key="${group.key}" rows="3">${list.join('\n')}</textarea>
      </details>`;
  }).join('');

  container.innerHTML = `
    <h4>نرخ‌ها و ضرایب مالی</h4>
    ${rateRows}

    <h4>قیمت‌های پیش‌فرض تجهیزات اصلی</h4>
    <div class="cell-grid">${mainPrices}</div>

    <h4>قیمت تراول کابل بر اساس برند</h4>
    <div class="cell-grid">${travelPrices}</div>

    <h4>لیست کامل قیمت اقلام (بر اساس فایل مرجع)</h4>
    ${priceTables}

    <h4>گزینه‌های فرم</h4>
    <p class="settings-note" style="font-size:0.85rem;">هر گزینه را در یک خط جداگانه بنویسید. این فهرست‌ها به‌صورت خودکار در فرم صدور پیش‌فاکتور نمایش داده می‌شوند.</p>
    ${optionGroups}
  `;
}

function collectSettings() {
  const next = structuredClone(settings);
  const numOf = (id, fallback) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? Number(el.value) : fallback;
  };
  next.rates.partsProfit = numOf('set-partsProfit', next.rates.partsProfit);
  next.rates.installProfit = numOf('set-installProfit', next.rates.installProfit);
  next.rates.performanceTax = numOf('set-performanceTax', next.rates.performanceTax);
  next.rates.vat = numOf('set-vat', next.rates.vat);
  next.rates.socialInsurance = numOf('set-socialInsurance', next.rates.socialInsurance);
  next.parameters.advancePaymentRatio = numOf('set-advance', next.parameters.advancePaymentRatio);

  document.querySelectorAll('[data-price-setting]').forEach((el) => {
    next.unitPrices[el.dataset.priceSetting] = el.value === '' ? 0 : Number(el.value);
  });
  document.querySelectorAll('[data-travel-price]').forEach((el) => {
    next.travelCablePrices[el.dataset.travelPrice] = el.value === '' ? 0 : Number(el.value);
  });
  document.querySelectorAll('[data-option-key]').forEach((el) => {
    const key = el.dataset.optionKey;
    const isNumeric = optionsOf(key).length > 0 && typeof optionsOf(key)[0] === 'number';
    const items = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    next.options[key] = isNumeric ? items.map(Number).filter((n) => Number.isFinite(n)) : items;
  });
  next.defaults.layout = currentLayout;
  return next;
}

function renderArchive() {
  const list = loadInvoices();
  const container = document.getElementById('archive-list');
  if (!container) return;
  if (!list.length) {
    container.innerHTML = '<p style="color:#6b7280;">هنوز پیش‌فاکتوری ذخیره نشده است.</p>';
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>شماره</th><th>مشتری</th><th>پروژه</th><th>توقف / ظرفیت</th><th>مبلغ کل (تومان)</th><th>تاریخ</th><th>عملیات</th></tr></thead>
      <tbody>
        ${list.map((inv) => `
          <tr>
            <td>${inv.id}</td>
            <td>${inv.inputs.customerName || '-'}</td>
            <td>${inv.inputs.projectName || inv.inputs.location}</td>
            <td>${toFa(inv.inputs.stops)} توقف / ${toFa(inv.inputs.capacity)} نفر</td>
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

  container.querySelectorAll('[data-pdf-id]').forEach((btn) => {
    btn.onclick = () => {
      const inv = loadInvoices().find((x) => x.id === btn.dataset.pdfId);
      if (inv) generateInvoicePDF(inv);
    };
  });
  container.querySelectorAll('[data-xls-id]').forEach((btn) => {
    btn.onclick = () => {
      const inv = loadInvoices().find((x) => x.id === btn.dataset.xlsId);
      if (inv) exportInvoiceToExcel(inv);
    };
  });
  container.querySelectorAll('[data-del-id]').forEach((btn) => {
    btn.onclick = () => {
      deleteInvoice(btn.dataset.delId);
      renderArchive();
    };
  });
}

function buildPdfInputs() {
  return {
    ...currentInputs,
    landingDoorFinish: currentInputs.landingDoorSteel,
    cabinDoorFinish: currentInputs.cabinDoorSteel,
    cabinDoorLayout: currentInputs.cabinDoorPosition,
    landingPanelType: currentInputs.landingPanelStatus,
    extraNotePage1: currentInputs.extraNote,
    projectName: currentInputs.projectName
  };
}

function switchTab(tabId) {
  document.querySelectorAll('.nav-btn, .footer-icon-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabId);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById(tabId).classList.remove('hidden');
  if (tabId === 'tab-archive') renderArchive();
}

document.querySelectorAll('.nav-btn, .footer-icon-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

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
    inputs: buildPdfInputs(),
    result: lastResult
  });
};

document.getElementById('btn-export-pdf').onclick = async () => {
  const prog = document.getElementById('pdf-progress');
  prog.textContent = 'در حال تولید PDF چندصفحه‌ای...';
  await generateInvoicePDF({
    id: 'LIVE',
    createdAt: new Date().toISOString(),
    inputs: buildPdfInputs(),
    result: lastResult,
    files: uploadedFiles
  }, (pct) => { prog.textContent = `در حال رندر صفحات: ${pct}%`; });
  prog.textContent = 'PDF با موفقیت آماده و دانلود شد.';
};

document.getElementById('btn-save-settings').onclick = () => {
  if (!confirm('آیا از ذخیره تنظیمات و قیمت‌های جدید مطمئن هستید؟')) return;
  settings = collectSettings();
  saveSettings(settings);
  renderForm();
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
    settings = {
      ...settings,
      ...parsed,
      rates: { ...settings.rates, ...(parsed.rates || {}) },
      parameters: { ...settings.parameters, ...(parsed.parameters || {}) },
      unitPrices: { ...settings.unitPrices, ...(parsed.unitPrices || {}) },
      options: { ...settings.options, ...(parsed.options || {}) },
      defaults: { ...settings.defaults, ...(parsed.defaults || {}) },
      travelCablePrices: { ...settings.travelCablePrices, ...(parsed.travelCablePrices || {}) }
    };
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
  currentInputs = buildInitialInputs();
  currentLayout = settings.defaults?.layout || 'grid3';
  renderSettings();
  renderLayoutBar();
  renderForm();
  updateCalculation();
  alert('تنظیمات به حالت پیش‌فرض کارخانه بازگشت.');
};

bindUploads(document);
renderLayoutBar();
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
applyTheme(localStorage.getItem('camac_theme') !== 'dark');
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
