import { calculateInvoice, DEFAULT_INPUTS, PRICE_ANALYSIS_RAIL } from '../calculations/engine.js';
import { loadSettings, saveSettings, resetSettings, loadInvoices, saveInvoice, deleteInvoice } from '../storage/invoiceStore.js';
import { exportInvoiceToExcel } from '../excel/exporter.js';
import { generateInvoicePDF } from '../pdf/generator.js';
import { printInvoicePdf } from '../pdf/psd/exportPdf.js';
import { normalizeEdits, hasEdits } from '../pdf/psd/edits.js';

/* ?v=263 — PDF از موتور PSD (متن واقعی + فونت جاسازی‌شده).
   مسیر قدیمی (رستر روی PNG) به‌عنوان پشتیبان باقی می‌ماند تا اگر قالب/فونت
   بارگذاری نشد، خروجی PDF کاربر هرگز از کار نیفتد. */
async function exportInvoicePDF(invoice, onProgress = () => {}) {
  try {
    return await printInvoicePdf(invoice, { onProgress });
  } catch (error) {
    console.warn('موتور PSD ناموفق بود؛ خروجی پشتیبان:', error);
    onProgress(0, 'تولید نسخهٔ پشتیبان');
    return generateInvoicePDF(invoice, (pct) => onProgress(pct, 'تولید نسخهٔ پشتیبان'));
  }
}
import { initFooterFlame } from '../components/footerFlame.js';
import { LAYOUTS, MONTHS, REMOVED_OPTIONS } from '../core/options.js';
import { modelPriceValue } from '../core/modelPrices.js';
import { workshopValue } from '../core/workshopMirror.js';
import sheetGraph from '../calculations/sheetGraph.js';
import { DOOR_PRICE_LIST, DOOR_PRICE_HEIGHTS } from '../calculations/doorPriceList.js';
import { doorPriceKey } from '../calculations/doorPriceOverrides.js';
import { PRICE_TABLE_BLOCKS } from '../data/priceTables.js';
import {
  RAIL_CELLS,
  STEEL_CELLS,
  STEEL_CELL_DEFAULTS,
  STEEL_PRICE_KEYS,
  railCellFor,
  railRowKey,
  controllerKey,
  doorRowPrice,
  DOOR_HEIGHT_EXCEL_ADDON,
  defaultPriceTables
} from '../calculations/priceTableWiring.js';
import { mountCopySheet } from '../sheet.js';

/* ===== ?v=239 — فاز ۱ مهاجرت «راه اصولی» =====
   تمام برنامهٔ فاکتور از یک ماژول با متغیرهای سراسری به یک «کارخانهٔ نمونه»
   تبدیل شد: هر بار صدا زدن createInvoiceApp({ root }) یک کارت فاکتور مستقل با
   حالت، ریشهٔ DOM و محاسبات خودش می‌سازد. در این فاز فقط یک نمونه و روی
   document سوار می‌شود، پس خروجی دقیقاً مثل ?v=238 است؛ ولی دیگر هیچ حالت
   سراسری‌ای بیرون از نمونه وجود ندارد و فاز ۲ (چند کارت در یک سند، بدون iframe)
   فقط با چند بار صدا زدن همین تابع با ریشه‌های مختلف انجام می‌شود.

   قاعدهٔ کار: هر جست‌وجوی DOM باید با byId / root.querySelector(All) انجام شود
   (نه document.*)، و هر تغییر حالت باید در همین closure بماند. */

export function createInvoiceApp(options = {}) {
  const root = options.root || document;

  /* ?v=240 — هر نمونه تنظیمات (قیمت‌ها، درصدها، پارامترها) خودش را دارد.
     در شیت‌های «کپی شیت» این تنظیمات یک کلون از تنظیمات برنامه است و هیچ‌وقت در
     localStorage ذخیره نمی‌شود؛ یعنی قیمت هر شیت جدا تنظیم می‌شود و روی بقیه اثر ندارد. */
  /* ?v=250 — «شیت داخل همین سند»: نه بدنهٔ صفحه را تغییر می‌دهد، نه postMessage
     می‌فرستد؛ وضعیت را با onStateChange به لایهٔ کپی شیت می‌دهد. */
  const sheetMode = options.sheetMode === true;
  const onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : null;
  const persist = options.persistSettings !== false;
  /* همهٔ جست‌وجوهای DOM نسبت به ریشهٔ همین نمونه انجام می‌شود (فاز ۱: document) */
  const byId = (id) => root.querySelector(`#${id}`);
  /* ?v=248 — عناصر داخل «پوستهٔ برنامه» با data-role پیدا می‌شوند تا چند نمونه
     از برنامه در یک صفحه (شیت‌های کپی‌شیت) با هم تداخل نکنند. */
  const roleEl = (role) => root.querySelector(`[data-role="${role}"]`);
  /* ریشهٔ سوارکردن عناصر شناور: در صفحهٔ اصلی body، در شیت خودِ ریشه */
  const shellRoot = root === document ? document.body : root;

  // ستون‌های «توضیحات» (C) و «کارگاهی» (B) شیت اکسل، برای ردیف‌های ۳۵ تا ۱۷۹
  const SHEET_NOTES = {};
  const SHEET_WORKSHOP = {};
  // مقادیر پیش‌فرض اکسل برای «توضیحات» و «کارگاهی» عمداً بارگذاری نمی‌شوند؛
  // این دو ستون باید خالی و آمادهٔ ورود دستی باشند.
  const TAX_NOTE_CELLS = {};

  let settings = options.settings ? structuredClone(options.settings) : loadSettings();
  /* ?v=250 — با var تعریف می‌شود چون updateCalculation پیش از رسیدن اجرا به بخش
     «کپی شیت» صدا زده می‌شود و scheduleSheetBroadcast به آن دست می‌زند (خطای TDZ). */
  var sheetBroadcastTimer = 0;
  let lastResult = null;
  // ?v=203 — تایمر کوتاه برای به‌روزرسانی جمع‌ها هنگام تایپ در جدول (بدون منتظر ماندن برای blur)
  let totalsRefreshTimer = 0;
  let currentLayout = settings.defaults?.layout || 'grid3';
  let warehouseTab = 'invoice';
  let sectionNodes = [];

  const pct = (value, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 10000) / 100 : Math.round(fallback * 10000) / 100;
  };

  let uiRates = {
    partsProfit: pct(settings.rates?.partsProfit, 0.15),
    installProfit: pct(settings.rates?.installProfit, 0.15),
    performanceTax: pct(settings.rates?.performanceTax, 0),
    vat: pct(settings.rates?.vat, 0),
    socialInsurance: pct(settings.rates?.socialInsurance, 0)
  };

  function effectiveSettings() {
    return {
      ...settings,
      rates: {
        ...settings.rates,
        partsProfit: uiRates.partsProfit / 100,
        installProfit: uiRates.installProfit / 100,
        performanceTax: uiRates.performanceTax / 100,
        vat: uiRates.vat / 100,
        socialInsurance: uiRates.socialInsurance / 100
      }
    };
  }

  let uploadedFiles = {
    cabinImage: null,
    panelImage: null,
    planImage: null
  };

  /* ?v=267 — ویرایش چیدمان: patch کوچکی که روی قالب‌ها می‌نشیند و همراه خودِ
     پیش‌فاکتور ذخیره می‌شود. برای پیش‌فاکتور ذخیره‌شده در بایگانی، همین مقدار
     در رکورد `layoutEdits` نگه داشته می‌شود. */
  let layoutEdits = normalizeEdits({});

  const REQUIRED_FIELDS = ['location', 'capacity', 'stops', 'floorToFloor'];

  function formDefaultsOf() {
    const fd = settings.formDefaults || {};
    return { fields: fd.fields || {}, overrides: fd.overrides || {} };
  }

  function buildInitialInputs() {
    const base = { ...DEFAULT_INPUTS };
    Object.keys(base).forEach((key) => {
      if (key === 'manualOverrides') return;
      base[key] = '';
    });
    const fd = formDefaultsOf();
    const applyDefaults = settings.applyDefaults !== false;
    if (applyDefaults) {
      Object.entries(fd.fields).forEach(([key, value]) => {
        if (!(key in DEFAULT_INPUTS) || key === 'manualOverrides') return;
        if (value === undefined || value === null || value === '') return;
        base[key] = value;
      });
    }
    Object.entries(REMOVED_OPTIONS).forEach(([key, removed]) => {
      if (removed.map(String).includes(String(base[key]))) base[key] = '';
    });
    base.manualOverrides = {};
    base.notes = {};
    base.workshopQty = {};
    base.extraItems = {};
    if (applyDefaults) {
      Object.entries(fd.overrides).forEach(([cell, value]) => {
        if (value === undefined || value === null || value === '') return;
        base.manualOverrides[cell] = value;
      });
    }
    return base;
  }

  // ?v=200 — فاکتورهای بایگانی‌شدهٔ نسخهٔ قبل یک «نوع ریل» ترکیبی دارند (T5T9/T5T16/T9T16)؛
  // هنگام بازگردانی به دو فیلد کابین/کادر وزنه تبدیل می‌شود.
  const LEGACY_RAIL_SPEC = {
    T5T9: ['T5', 'T9'],
    T5T16: ['T5', 'T16T90'],
    T9T16: ['T9', 'T16T90']
  };

  function withLegacyRail(inputs) {
    if (!inputs) return inputs;
    const hasNew = (inputs.railCabin !== undefined && inputs.railCabin !== '') || (inputs.railCw !== undefined && inputs.railCw !== '');
    if (hasNew || !inputs.railSpec) return inputs;
    const pair = LEGACY_RAIL_SPEC[String(inputs.railSpec).replace(/\s+/g, '').toUpperCase()] || LEGACY_RAIL_SPEC.T5T9;
    return { ...inputs, railCabin: pair[0], railCw: pair[1] };
  }

  function formReady() {
    return REQUIRED_FIELDS.every((key) => {
      const value = currentInputs[key];
      return value !== '' && value !== null && value !== undefined;
    });
  }

  /* ?v=252 — اگر میزبان ورودی‌های اولیه را بدهد (شیت‌های کپی‌شیت)، نمونه از همان
     لحظهٔ تولد با داده‌های واقعی ساخته می‌شود؛ قبلاً اول با فرم خالی رندر می‌شد و
     بعد setInputs همه‌چیز را دوباره می‌ساخت (دو رندر کامل برای هر شیت). */
  let currentInputs = options.initialInputs
    ? { ...buildInitialInputs(), ...withLegacyRail(structuredClone(options.initialInputs)) }
    : buildInitialInputs();

  // مبالغ (قیمت واحد، قیمت کل، جمع‌ها) به‌درخواست کارفرما با ارقام انگلیسی نمایش داده می‌شوند
  function fmt(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function roundDisplay(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return value;
    const rounded = Math.round(value * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function toFa(str) {
    return String(str ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }

  function optionsOf(key) {
    const list = (settings.options && settings.options[key]) || DEFAULT_INPUTS[key] || [];
    const removed = (REMOVED_OPTIONS[key] || []).map(String);
    return (Array.isArray(list) ? list : []).filter((item) => !removed.includes(String(item)));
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
    const isEmpty = value === '' || value === null || value === undefined;
    const options = [`<option value="" ${isEmpty ? 'selected' : ''}>—</option>`]
      .concat(fieldOptions(source).map((opt) => `<option value="${opt}" ${String(opt) === String(value) ? 'selected' : ''}>${opt}</option>`))
      .join('');
    return `
      <div class="cell ${extraClass}">
        <span class="cell-label">${label}</span>
        <span class="select-shell">
          <select class="cell-input" data-field="${key}" data-type="select">${options}</select>
          <span class="select-display" aria-hidden="true"></span>
        </span>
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

  function formatMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || value === '' || value === null) return '';
    return n.toLocaleString('en-US');
  }

  function parseMoney(text) {
    const raw = String(text ?? '').replace(/[^\d.-]/g, '');
    if (raw === '' || raw === '-' || raw === '.') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function readonlyField(id, label, extraClass = '') {
    return `
      <div class="cell cell-readonly ${extraClass}">
        <span class="cell-label">${label}</span>
        <span class="cell-value" data-role="${id}">—</span>
      </div>`;
  }

  function overrideField(cell, label, extraClass = '', type = 'number') {
    const override = (currentInputs.manualOverrides || {})[cell];
    const active = override !== undefined && override !== null && override !== '' ? ' is-override' : '';
    const tip = 'این مقدار خودکار از فرمول‌های فایل اکسل محاسبه می‌شود. برای مقدار دستی عدد را جای آن بنویسید؛ اگر کادر را پاک کنید، محاسبه خودکار برمی‌گردد.';
    return `
      <div class="cell cell-override${active} ${extraClass}">
        <span class="cell-label">${label}</span>
        <input class="cell-input" data-override-cell="${cell}" data-override-type="${type}" title="${tip}" placeholder="—"
          inputmode="${type === 'number' ? 'decimal' : 'text'}" value="${override ?? ''}">
      </div>`;
  }

  function priceField(key, label, extraClass = '') {
    const mesh = currentInputs[`${key}Price`];
    const manualClass = mesh ? ' is-manual' : '';
    return `
      <div class="cell cell-price${manualClass}">
        <span class="cell-label">${label}</span>
        <input class="cell-input" data-field="${key}Price" data-type="price" data-price-key="${key}" inputmode="numeric" value="${mesh === null || mesh === undefined ? '' : formatMoney(mesh)}">
      </div>`;
  }

  function noteField(key, label, placeholder, extraClass = 'span-2') {
    return `
      <div class="cell ${extraClass}">
        <span class="cell-label">${label}</span>
        <input class="cell-input" data-field="${key}" data-type="text" placeholder="${placeholder}" value="${currentInputs[key] ?? ''}">
      </div>`;
  }

  const PRICE_FIELD_ROWS = {
    motorPrice: ['F59'],
    cabinPrice: ['F63'],
    landingDoorPrice: ['F54'],
    cabinDoorPrice: ['F55'],
    controllerPrice: ['F84'],
    cabinPanelPrice: ['F86'],
    landingPanelPrice: ['F87']
  };


  // ?v=217 — هر فیلدی که فرمول قیمت اکسل (N7/N12/Q12) به آن وابسته است: با تغییرش
  // قیمت دستیِ قبلی پاک می‌شود تا عدد تازهٔ فرمول بنشیند (مثل کپی‌کردن مجدد در اکسل).
  const PRICE_DEPENDENCIES = {
    motorBrand: ['motor'],
    cabinStyle: ['cabin'],
    cabinCapacity: ['cabin'],
    capacity: ['cabin'],
    elevatorType: ['cabin'],
    cabinLightLine: ['cabin'],
    cabinHeight: ['cabin'],
    cabinSteelColor: ['cabin'],
    landingDoorBrand: ['landingDoor', 'cabinDoor'],
    doorType: ['landingDoor', 'cabinDoor'],
    doorWidth: ['landingDoor', 'cabinDoor'],
    doorLeaves: ['landingDoor', 'cabinDoor'],
    landingDoorHeight: ['landingDoor', 'cabinDoor'],
    cabinDoorType: ['cabinDoor'],
    controllerBrand: ['controller'],
    drive: ['controller'],
    panelPower: ['controller']
  };

  const PICKED_VALUES = {
    railInstalledByClient: ['بله'],
    anchorType: ['آهنکشی با دور بسته', 'فقط آهنکشی شده'],
    railCabin: ['T9', 'T16T90', 'T16T89'],
    railCw: ['T16T90', 'T16T89'],
    railBrand: ['سوپر ساورا چین'],
    bracketType: ['براکت دوبل'],
    landingDoorBrand: ['سماتیک', 'سلکوم یاران'],
    doorType: ['سانترال'],
    doorWidth: [70, 90, 100, 110, 120, 130],
    doorHeight: [210, 220, 230, 240],
    doorLeaves: [3],
    landingDoorSteel: ['استیل نقره ای', 'استیل طلایی', 'استیل مسی', 'استیل دودی'],
    cabinDoorSteel: ['استیل نقره ای', 'استیل طلایی', 'استیل مسی', 'استیل دودی'],
    doorStatus: ['درب پیلوت استیل', 'همه درب ها استیل'],
    doorColorType: ['مشکی چرمی'],
    cabinDoorsCount: [2, 3],
    cabinDoorPosition: ['تونلی', 'مجاور'],
    cabinSteelColor: ['استیل طلایی', 'استیل دودی', 'استیل مسی'],
    cabinHeight: ['ارتفاع بلند'],
    cabinStyle: ['Economy'],
    cabinBody: ['ورق فولاد'],
    cabinLightLine: ['لاین نوری'],
    photocellType: ['پرده ای'],
    counterweightPos: ['بغل'],
    counterweightOpening: [54, 64, 74, 84, 94, 104, 114, 124, 134, 144, 154, 164, 174, 184],
    landingPanelStatus: ['شاسی پیلوت ارتفاع بلند 170cm', 'شاسی همه طبقات ارتفاع بلند 170cm'],
    speed: [1.6],
    panelPower: ['5.5 KW', '7.5 KW', '11 KW', '15 KW'],
    ups: ['دارد'],
    travelCableBrand: ['دت وایلر', 'زر کابل', 'ردکاوی', 'MKS'],
    bufferType: ['هیدرولیک'],
    compChain: ['دارد'],
    newStandardItems: ['اضافه شود'],
    workshopMode: ['دارد']
  };

  const PICKED_EXCLUDE = {
    counterweightOpening: [104],
    panelPower: ['7.5 KW']
  };

  function selectDisplayEl(select) {
    const shell = select.parentElement;
    if (!shell || !shell.classList.contains('select-shell')) return null;
    return shell.querySelector('.select-display');
  }

  function syncSelectDisplay(select) {
    const disp = selectDisplayEl(select);
    if (!disp) return;
    const opt = select.options[select.selectedIndex];
    const text = opt && String(opt.value) !== '' ? opt.textContent : '—';
    disp.dataset.full = text;
    disp.textContent = text;
    select.title = text === '—' ? '' : text;
  }

  const MOTOR_NEEDS = ['motorBrand', 'capacity', 'speed'];

  const OVERRIDE_META = {
    E11: { needs: ['stops', 'floorToFloor'], read: (m) => m.railLengthValue },
    F11: { needs: ['stops', 'floorToFloor'], read: (m) => m.effectiveRailLengthValue },
    F30: { needs: ['counterweightOpening'], read: (m) => m.counterweightDimsValue },
    E16: { needs: MOTOR_NEEDS, read: (m) => m.motorGroovesValue },
    E17: { needs: MOTOR_NEEDS, read: (m) => m.motorRopeValue },
    T26: { needs: MOTOR_NEEDS, read: (m) => m.motorPowerValue },
    S26: { needs: MOTOR_NEEDS, read: (m) => m.motorAmpsValue }
  };

  function inputsReady(needs) {
    return needs.every((key) => {
      const value = currentInputs[key];
      return value !== '' && value !== null && value !== undefined;
    });
  }

  function syncPicked(el) {
    const field = el.dataset.field;
    const list = PICKED_VALUES[field];
    if (!list) return;
    const excluded = PICKED_EXCLUDE[field] || [];
    const value = String(el.value);
    const on =
      value !== '' &&
      list.some((v) => String(v) === value) &&
      !excluded.some((v) => String(v) === value);
    const cell = el.closest('.cell');
    if (cell) cell.classList.toggle('is-picked', on);
  }

  function syncAllPicked() {
    root.querySelectorAll('.sections-grid select.cell-input[data-field]').forEach(syncPicked);
  }

  function updateOverrideFields(meta) {
    const manual = currentInputs.manualOverrides || {};
    Object.entries(OVERRIDE_META).forEach(([cell, spec]) => {
      const input = root.querySelector(`[data-override-cell="${cell}"]`);
      if (!input) return;
      const hasOverride = manual[cell] !== undefined && manual[cell] !== null && manual[cell] !== '';
      const cellEl = input.closest('.cell');
      cellEl?.classList.toggle('is-override', hasOverride);
      cellEl?.classList.toggle('is-auto-value', !hasOverride && inputsReady(spec.needs));
      if (document.activeElement === input) return;
      const computed = inputsReady(spec.needs) ? roundDisplay(spec.read(meta)) : '';
      input.value = hasOverride ? manual[cell] : (computed === null || computed === undefined ? '' : computed);
    });
  }

  const measureContext = document.createElement('canvas').getContext('2d');
  const measureCache = new Map();

  function measureTextWidth(text, font) {
    const key = `${font}||${text}`;
    if (measureCache.has(key)) return measureCache.get(key);
    measureContext.font = font;
    const width = measureContext.measureText(text).width;
    if (measureCache.size > 2000) measureCache.clear();
    measureCache.set(key, width);
    return width;
  }

  /* ?v=252 — getComputedStyle در هر اندازه‌گیری هزاران بار صدا زده می‌شد
     (هر خانهٔ جدول یک بار، در هر نوبت). استایل محاسبه‌شده فقط به کلاس خودِ خانه و
     ظرفش و به عرض/تم نمونه بسته است؛ پس با همان کلید کش می‌شود و تنها وقتی عرض
     نمونه یا تم عوض شود کش دور ریخته می‌شود. */
  let csScopeKey = '';
  const csCache = new Map();
  function computedOf(el) {
    const width = (root === document ? document.documentElement : root).clientWidth;
    const scope = `${width}|${shellRoot.classList.contains('light-mode') || document.body.classList.contains('light-mode') ? 1 : 0}`;
    if (scope !== csScopeKey) {
      csCache.clear();
      csScopeKey = scope;
    }
    const key = `${el.className}|${el.parentElement ? el.parentElement.className : ''}`;
    let entry = csCache.get(key);
    if (!entry) {
      const cs = getComputedStyle(el);
      entry = {
        fontSize: parseFloat(cs.fontSize) || 12,
        fontWeight: cs.fontWeight,
        fontFamily: cs.fontFamily,
        paddingLeft: parseFloat(cs.paddingLeft) || 0,
        paddingRight: parseFloat(cs.paddingRight) || 0
      };
      csCache.set(key, entry);
    }
    return entry;
  }

  function fitSelectDisplay(select) {
    const disp = selectDisplayEl(select);
    if (!disp) return;
    const selCs = getComputedStyle(select);
    const base = parseFloat(selCs.fontSize) || 12;
    const full = disp.dataset.full || disp.textContent;
    if (!full) return;
    const padFull = parseFloat(selCs.paddingInlineStart) || 4;
    const fontOf = (px) => `600 ${px}px ${selCs.fontFamily}`;
    disp.style.fontSize = `${base}px`;
    disp.textContent = full;

    const fitAt = (pad) => {
      disp.style.paddingInline = `${pad}px ${pad}px`;
      const avail = disp.clientWidth - pad * 2 - 2;
      if (avail < 6) return base;
      let size = base;
      while (size > 4 && measureTextWidth(full, fontOf(size)) > avail) size -= 0.25;
      return size;
    };

    let size = fitAt(padFull);
    if (size < base - 0.01) {
      const tighter = fitAt(Math.min(padFull, 1.5));
      if (tighter > size) size = tighter;
      else fitAt(padFull);
    }
    disp.style.fontSize = `${Math.round(size * 100) / 100}px`;
  }

  function fitCellText(el) {
    if (el.tagName === 'SELECT' && selectDisplayEl(el)) {
      fitSelectDisplay(el);
      return;
    }
    const cs = getComputedStyle(el);
    el.style.fontSize = '';
    const base = parseFloat(getComputedStyle(el).fontSize) || 12;
    // ?v=191 — خانه‌های «توضیحات» باریک‌اند؛ برای آن‌ها فونت تا وقتی کل جمله جا شود کوچک می‌شود
    const isNoteField =
      el.classList.contains('bom-note') ||
      el.classList.contains('bom-note-part') ||
      el.classList.contains('bom-work');
    // ?v=198 — خانه‌های عددی باریک (۳۲۰px) قبلاً با آستانهٔ ۲۴px کلاً رد می‌شدند و متن بریده می‌ماند
    const isMoneyEarly = !!el.closest('.c-price, .c-total, .c-qty');
    const pad = el.tagName === 'SELECT' ? 18 : isNoteField || isMoneyEarly ? 6 : 10;
    const avail = el.clientWidth - pad;
    if (avail < (isNoteField || isMoneyEarly ? 8 : 24)) return;
    let text = '';
    if (el.tagName === 'SELECT') {
      const opt = el.options[el.selectedIndex];
      text = opt ? opt.textContent : '';
    } else {
      text = el.value;
    }
    if (!text) return;
    if (el.tagName === 'SELECT') el.title = text;
    const fontOf = (px) => `${cs.fontWeight} ${px}px ${cs.fontFamily}`;
    // ?v=198 — اعداد بلند «قیمت واحد/قیمت کل» در موبایل‌های باریک (۳۲۰/۳۶۰) نباید بریده شوند،
    // پس کف کوچک‌شدن فونت برای خانه‌های عددی از ۷ به ۵٫۵ کم شد (مقدارها تغییری نمی‌کنند).
    const isMoneyField = !!el.closest('.c-price, .c-total, .c-qty');
    const minSize = isNoteField ? 4 : isMoneyField ? 5.5 : 7;
    let size = base;
    while (size > minSize && measureTextWidth(text, fontOf(size)) > avail) {
      size -= 0.3;
    }
    if (size < base - 0.01) {
      el.style.fontSize = `${size}px`;
      if (el.tagName === 'SELECT') el.style.paddingInline = '1px';
    }
    // ?v=191 — تصحیح نهایی با اندازه‌گیری واقعی مرورگر (اندازه‌گیری متنی کمی دست‌کم می‌گیرد)
    if (el.tagName !== 'SELECT' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
      const ratio = el.clientWidth / el.scrollWidth;
      const fitted = Math.max(minSize, size * ratio * 0.97);
      if (fitted < size - 0.05) el.style.fontSize = `${fitted}px`;
    }
  }

  function fitBomInputs() {
    root.querySelectorAll('.bom-table .bom-input').forEach(fitCellText);
    queueRingPaint();
  }

  function fitAllCellText() {
    root.querySelectorAll('.sections-grid select.cell-input, .sections-grid input.cell-input').forEach(fitCellText);
  }

  const SECTIONS = [
    {
      id: 's1',
      icon: 'ri-user-3-line',
      title: '۱. مشخصات مشتری و پروژه',
      summary: () => `${currentInputs.customerName || '—'} • ${currentInputs.location || '—'}`,
      body: () => `
        ${textField('customerName', 'نام مشتری')}
        ${textField('projectName', 'پروژه')}
        ${selectField('location', 'موقعیت', 'location')}
        ${numberField('year', 'سال')}
        ${selectField('month', 'ماه', 'month')}
        ${selectField('usageType', 'نوع کاربری', 'usageType')}`
    },
    {
      id: 's2',
      icon: 'ri-ruler-2-line',
      title: '۲. مشخصات پروژه',
      summary: () => `${currentInputs.capacity === '' ? '—' : toFa(currentInputs.capacity)} نفر • ${currentInputs.stops === '' ? '—' : toFa(currentInputs.stops)} توقف`,
      body: () => `
        ${numberField('capacity', 'ظرفیت (نفر)')}
        ${numberField('stops', 'تعداد توقف')}
        ${numberField('floorToFloor', 'کف تا کف (متر)', '0.1')}
        ${numberField('tallRoofDiff', 'تفاوت سقف بلندتر (متر)', '0.1')}
        ${overrideField('E11', 'طول مسیر (متر)')}`
    },
    {
      id: 's3',
      icon: 'ri-route-line',
      title: '۳. آهنکشی و ریل',
      summary: () => `${currentInputs.railCabin || '—'} / ${currentInputs.railCw || '—'} • ${currentInputs.railBrand || '—'}`,
      body: () => `
        ${selectField('railInstalledByClient', 'نصب ریل توسط کارفرما انجام شده', 'yesNo')}
        ${selectField('anchorType', 'آهنکشی', 'anchorType')}
        ${overrideField('F11', 'طول محاسبه ریل (متر)')}
        ${selectField('railCabin', 'نوع ریل کابین', 'railCabin')}
        ${selectField('railCw', 'نوع ریل کادر وزنه', 'railCw')}
        ${selectField('railBrand', 'برند ریل', 'railBrand')}
        ${selectField('bracketType', 'نوع براکت', 'bracketType')}`
    },
    {
      id: 's4',
      icon: 'ri-door-open-line',
      title: '۴. درب',
      summary: () => `${currentInputs.landingDoorBrand || '—'} • ${currentInputs.doorType || '—'} ${currentInputs.doorWidth === '' ? '' : toFa(currentInputs.doorWidth)}`,
      body: () => `
        ${priceField('landingDoor', 'قیمت درب طبقه (تومان)')}
        ${priceField('cabinDoor', 'قیمت درب کابین (تومان)')}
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
      summary: () => `${currentInputs.cabinStyle || '—'} • ${currentInputs.cabinHeight || '—'}`,
      body: () => `
        ${priceField('cabin', 'قیمت کابین (تومان)')}
        ${selectField('cabinSteelColor', 'تزئینات کابین', 'cabinSteelColor')}
        ${selectField('cabinHeight', 'ارتفاع کابین', 'cabinHeight')}
        ${selectField('cabinStyle', 'نوع کابین', 'cabinStyle')}
        ${selectField('cabinBody', 'جنس بدنه', 'cabinBody')}
        ${selectField('cabinLightLine', 'لاین', 'cabinLightLine')}
        ${selectField('photocellType', 'فتوسل', 'photocellType')}
        ${selectField('counterweightPos', 'جانمایی کادروزنه', 'counterweightPos')}
        ${selectField('counterweightOpening', 'دهنه ریل وزنه', 'counterweightOpening')}
        ${overrideField('F30', 'ابعاد وزنه (cm)')}`
    },
    {
      id: 's6',
      icon: 'ri-layout-masonry-line',
      title: '۶. شاسی',
      summary: () => currentInputs.landingPanelStatus || '—',
      body: () => `
        ${priceField('cabinPanel', 'قیمت شاسی کابین (تومان)')}
        ${priceField('landingPanel', 'قیمت شاسی طبقه (تومان)')}
        ${selectField('landingPanelStatus', 'وضعیت شاسی طبقه', 'landingPanelStatus')}`
    },
    {
      id: 's7',
      icon: 'ri-settings-5-line',
      title: '۷. موتور',
      summary: () => {
        const spec = lastResult?.spec || {};
        if (!inputsReady(MOTOR_NEEDS)) return '—';
        const power = spec.T26 !== undefined && spec.T26 !== null && spec.T26 !== '' ? `${toFa(roundDisplay(spec.T26))} KW` : '—';
        const amps = spec.S26 !== undefined && spec.S26 !== null && spec.S26 !== '' ? `${toFa(roundDisplay(spec.S26))} A` : '—';
        return `${power} • ${amps}`;
      },
      body: () => `
        ${selectField('elevatorType', 'نوع آسانسور', 'elevatorType')}
        ${selectField('motorBrand', 'نام موتور', 'motorBrand')}
        ${priceField('motor', 'قیمت موتور (تومان)')}
        ${selectField('speed', 'سرعت موتور (m/s)', 'speed')}
        ${overrideField('E16', 'تعداد شیار فلکه', '', 'text')}
        ${overrideField('E17', 'قطر سیم بکسل (mm)', '', 'text')}
        ${overrideField('T26', 'توان موتور (KW)', '', 'text')}
        ${overrideField('S26', 'آمپر موتور (A)', '', 'text')}`
    },
    {
      id: 's8',
      icon: 'ri-cpu-line',
      title: '۸. تابلو فرمان',
      summary: () => `${currentInputs.drive || '—'} • ${currentInputs.panelPower || '—'}`,
      body: () => `
        ${selectField('controllerBrand', 'برند تابلو', 'controllerBrand')}
        ${priceField('controller', 'قیمت تابلو (تومان)')}
        ${selectField('drive', 'درایو', 'drive')}
        ${selectField('panelPower', 'توان', 'panelPower')}
        ${selectField('ups', 'UPS با باتری', 'ups')}`
    },
    {
      id: 's9',
      icon: 'ri-list-check-2',
      title: '۹. سایر موارد',
      summary: () => `${currentInputs.travelCableBrand || '—'} • ${currentInputs.bufferType || '—'}`,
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
    const bar = roleEl('layout-bar');
    if (!bar) return;
    // ?v=184 — قیمت کل همیشه در نوار بالا (سمت چپ نوار چیدمان) دیده می‌شود
    bar.innerHTML = LAYOUTS.map((l) => `
      <button type="button" class="layout-btn ${currentLayout === l.id ? 'active' : ''}" data-layout="${l.id}" title="${l.label}">
        <i class="${l.icon}"></i><span>${l.label}</span>
      </button>
    `).join('') + `
      <span class="layout-total" data-role="layout-total" title="قیمت پیشنهادی نهایی کاماک">
        <span class="lt-label">قیمت کل:</span><b class="lt-value" data-role="layout-total-value">—</b><span class="lt-unit">تومان</span>
      </span>
    `;
    bar.querySelectorAll('[data-layout]').forEach((btn) => {
      btn.onclick = () => {
        const anchorY = window.scrollY;
        currentLayout = btn.dataset.layout;
        roleEl('invoice-form-container').dataset.layout = currentLayout;
        settings.defaults.layout = currentLayout;
        if (persist) saveSettings(settings);
        renderLayoutBar();
        renderForm();
        updateCalculation();
        window.scrollTo(0, anchorY);
      };
    });
  }

  function renderForm() {
    const container = roleEl('invoice-form-container');
    container.dataset.layout = currentLayout;
    container.innerHTML = `
      <div class="sections-grid" data-layout="${currentLayout}">
        ${SECTIONS.map((section) => `
            <section class="section-cell" data-section="${section.id}">
              <header class="section-head">
                <span class="section-title">${section.title}</span>
                <span class="section-sum" data-sum="${section.id}">${section.summary()}</span>
              </header>
              <div class="section-body">
                <div class="cell-grid">${section.body()}</div>
              </div>
            </section>`).join('')}
      </div>

    `;

    sectionNodes = Array.from(container.querySelectorAll('.section-cell'));

    container.querySelectorAll('[data-field]').forEach((el) => {
      const field = el.dataset.field;
      const type = el.dataset.type;
      if (el.tagName === 'SELECT') {
        el.value = currentInputs[field] ?? '';
        syncSelectDisplay(el);
      }
      el.addEventListener('input', () => {
        if (type === 'number' || type === 'price') {
          const parsed = parseMoney(el.value);
          currentInputs[field] = parsed;
        } else if (el.tagName === 'SELECT' && optionsOf(field).some((o) => typeof o === 'number')) {
          currentInputs[field] = el.value === '' ? null : Number(el.value);
        } else {
          currentInputs[field] = el.value;
        }
        if (el.tagName === 'SELECT') {
          syncPicked(el);
          syncSelectDisplay(el);
          fitCellText(el);
        }
        if (type === 'price' && document.activeElement === el) {
          const caretFromEnd = el.value.length - (el.selectionStart ?? el.value.length);
          el.value = formatMoney(parseMoney(el.value) ?? '');
          const pos = Math.max(0, el.value.length - caretFromEnd);
          el.setSelectionRange(pos, pos);
        }
        if (PRICE_FIELD_ROWS[field] && settings.priceOverrides) {
          PRICE_FIELD_ROWS[field].forEach((cell) => {
            delete settings.priceOverrides[cell];
          });
          renderPriceTables();
        }
        const priceKeys = PRICE_DEPENDENCIES[field];
        if (priceKeys) {
          (Array.isArray(priceKeys) ? priceKeys : [priceKeys]).forEach((priceKey) => {
            currentInputs[`${priceKey}Price`] = null;
            const priceInput = container.querySelector(`[data-field="${priceKey}Price"]`);
            if (priceInput) {
              priceInput.value = '';
              priceInput.closest('.cell')?.classList.remove('is-manual');
            }
          });
        }
        if (field === 'newStandardItems') {
          container.querySelectorAll('[data-std-note]').forEach((n) => n.classList.toggle('hidden', el.value !== 'اضافه شود'));
        }
        updateCalculation();
        // ?v=177 — اندازه‌گیری متن را به فریم بعد می‌بریم؛ وگرنه همین‌جا layout اجباری
        // روی کل صفحه (جدول ۱۴۳ ردیفی) اجرا می‌شد و تایپ را قفل می‌کرد.
        requestAnimationFrame(() => fitCellText(el));
      });
      if (el.tagName === 'SELECT') syncPicked(el);
    });

    container.querySelectorAll('[data-override-cell]').forEach((el) => {
      el.addEventListener('input', () => {
        const cell = el.dataset.overrideCell;
        currentInputs.manualOverrides = currentInputs.manualOverrides || {};
        const raw = el.value.trim();
        if (raw === '') {
          delete currentInputs.manualOverrides[cell];
        } else if (el.dataset.overrideType === 'text') {
          currentInputs.manualOverrides[cell] = raw;
        } else {
          const parsed = parseMoney(raw);
          if (parsed === null) delete currentInputs.manualOverrides[cell];
          else currentInputs.manualOverrides[cell] = parsed;
        }
        el.closest('.cell')?.classList.toggle('is-override', raw !== '');
        updateCalculation();
      });
      el.addEventListener('blur', () => {
        if (lastResult) updateOverrideFields(lastResult.meta);
        fitCellText(el);
      });
    });

    layoutSections();
    requestAnimationFrame(fitAllCellText);
    // ?v=182 — نشانگر اخطارها روی فیلدهای مربوطه پس از هر رندر فرم دوباره ساخته می‌شود
    renderWarnings();
  }

  const MASONRY_MIN_COL = 320;

  function masonryColumnCount(layout, width) {
    if (layout === 'list') return 1;
    if (layout === 'grid3') return 3;
    if (layout === 'grid2') return 2;
    const fit = Math.floor((width + 9) / (MASONRY_MIN_COL + 9));
    return Math.max(1, Math.min(4, fit || 1));
  }

  function masonryGap(grid) {
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    return Number.isFinite(gap) ? gap : 9;
  }

  function markFillerCells() {
    const grid = root.querySelector('.sections-grid');
    if (!grid) return;
    grid.querySelectorAll('.cell.span-fill').forEach((el) => el.classList.remove('span-fill'));
    grid.querySelectorAll('.cell-grid.is-sparse').forEach((el) => el.classList.remove('is-sparse'));
    if (!grid.classList.contains('is-table')) return;
    grid.querySelectorAll('.section-cell .cell-grid').forEach((cellGrid) => {
      const visible = Array.from(cellGrid.children).filter((el) => getComputedStyle(el).display !== 'none');
      if (!visible.length) return;
      if (visible.length <= 3) cellGrid.classList.add('is-sparse');
      if (visible.length % 2 === 0) return;
      visible[visible.length - 1].classList.add('span-fill');
    });
  }

  function layoutSections() {
    const grid = root.querySelector('.sections-grid');
    if (!grid || !sectionNodes.length) return;

    const cells = sectionNodes.filter((el) => el && el.isConnected !== false);
    if (!cells.length) return;

    grid.querySelectorAll('.masonry-probe').forEach((el) => el.remove());
    grid.querySelectorAll('.masonry-col').forEach((el) => el.remove());

    const cols = masonryColumnCount(currentLayout, grid.clientWidth || window.innerWidth);

    grid.dataset.cols = String(cols);
    lastGridWidth = grid.clientWidth;

    const isTable = currentLayout === 'grid3' || currentLayout === 'grid2';
    grid.classList.toggle('is-table', isTable);

    if (cols <= 1 || isTable) {
      grid.classList.remove('is-masonry');
      cells.forEach((cell) => grid.appendChild(cell));
      markFillerCells();
      return;
    }

    grid.classList.add('is-masonry');

    const columnEls = [];
    for (let i = 0; i < cols; i += 1) {
      const col = document.createElement('div');
      col.className = 'masonry-col';
      grid.appendChild(col);
      columnEls.push(col);
    }

    cells.forEach((cell, index) => {
      columnEls[index % cols].appendChild(cell);
    });

    const gap = masonryGap(grid);
    const measured = new Map();
    cells.forEach((cell) => {
      measured.set(cell, cell.getBoundingClientRect().height);
    });

    cells.forEach((cell) => {
      cell.remove();
    });

    const heights = cells.map((cell) => measured.get(cell) || 0);
    const totalHeight = heights.reduce((sum, h) => sum + h, 0) + gap * cells.length;
    const targetHeight = totalHeight / cols;
    const totals = new Array(cols).fill(0);
    let activeCol = 0;

    cells.forEach((cell, index) => {
      const blockHeight = heights[index] + gap;
      const remaining = cells.length - index;
      const columnsLeft = cols - activeCol - 1;
      const canBreak = remaining - 1 >= columnsLeft;
      const reachedTarget = totals[activeCol] + blockHeight / 2 > targetHeight;
      if (activeCol < cols - 1 && totals[activeCol] > 0 && canBreak && reachedTarget) {
        activeCol += 1;
      }
      columnEls[activeCol].appendChild(cell);
      totals[activeCol] += blockHeight;
    });

    markFillerCells();
  }

  let masonryResizeTimer = null;
  let lastGridWidth = 0;

  window.addEventListener('resize', () => {
    clearTimeout(masonryResizeTimer);
    masonryResizeTimer = setTimeout(() => {
      const grid = root.querySelector('.sections-grid');
      if (!grid) return;
      const width = grid.clientWidth;
      if (Math.abs(width - lastGridWidth) < 8) return;
      if (grid.contains(document.activeElement)) return;
      const anchorY = window.scrollY;
      layoutSections();
      fitAllCellText();
      window.scrollTo(0, anchorY);
    }, 200);
  });

  function bindUploads(container) {
    container.querySelectorAll('[data-upload]').forEach((el) => {
      el.addEventListener('change', async (e) => {
        const key = el.dataset.upload;
        const file = e.target.files[0];
        if (!file) return;
        const img = roleEl(`preview-${key}`);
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
    const el = byId(id);
    if (el) el.textContent = value;
  }

  function updateSectionSummaries() {
    SECTIONS.forEach((section) => {
      const el = root.querySelector(`[data-sum="${section.id}"]`);
      if (!el) return;
      const text = section.summary();
      if (el.textContent !== text) el.textContent = text;
    });
  }

  function syncPriceFields() {
    if (!lastResult) return;
    Object.entries(lastResult.priceInfo).forEach(([key, info]) => {
      const input = root.querySelector(`[data-field="${key}Price"]`);
      if (!input) return;
      if (info.manual) {
        if (document.activeElement !== input) input.value = formatMoney(info.value);
        input.closest('.cell')?.classList.add('is-manual');
      } else {
        if (document.activeElement !== input) input.value = formatMoney(info.value);
        input.closest('.cell')?.classList.remove('is-manual');
      }
    });
  }

  const bomCompactQuery = window.matchMedia('(max-width: 560px)');
  function compactBom() {
    return bomCompactQuery.matches;
  }

  if (bomCompactQuery.addEventListener) {
    bomCompactQuery.addEventListener('change', () => updateCalculation());
  }

  // ?v=176 — ریز قیمت‌ها به صفحهٔ پیش‌فاکتور منتقل شده‌اند؛ پس شرط رندر، دیده‌شدن تب پیش‌فاکتور است.
  let bomRenderTimer = 0;
  let bomRenderSignature = '';
  let lastSummaryHtml = '';

  // امضای دادهٔ مؤثر در جدول‌ها؛ اگر عوض نشده باشد رندر لازم نیست.
  function bomSignature() {
    const res = lastResult;
    if (!res) return '';
    const pack = (list) =>
      (list || []).map((it) => [it.qty, it.unitPrice, it.total, it.name, it.unit].join('~')).join(',');
    return [
      pack(res.items),
      pack(res.installItems),
      (res.stages || []).map((st) => st.total).join(','),
      formReady() ? 1 : 0,
      uiRates.partsProfit,
      uiRates.installProfit,
      JSON.stringify(currentInputs.notes || {}),
      JSON.stringify(currentInputs.extraItems || {}),
      JSON.stringify(currentInputs.workshopQty || {})
    ].join('|');
  }

  function scheduleBomRender(delay = 220) {
    if (bomRenderTimer) clearTimeout(bomRenderTimer);
    bomRenderTimer = setTimeout(() => {
      bomRenderTimer = 0;
      const sig = bomSignature();
      if (sig === bomRenderSignature && root.querySelector('.bom-items tbody tr')) return;
      bomRenderSignature = sig;
      renderBomItems();
      renderBomStages();
    }, delay);
  }

  function bomTabVisible() {
    const panel = roleEl('tab-invoice');
    const calc = root.querySelector('.bom-panel-calc');
    if (!panel || panel.classList.contains('hidden')) return false;
    return !calc || !calc.classList.contains('hidden');
  }

  function blankCalcNumbers() {
    // فرم پیش‌فاکتور کامل نیست: ساختار همهٔ بخش‌ها می‌ماند ولی هیچ عددی نشان داده نمی‌شود
    const ready = formReady();
    const hosts = [root.querySelector('.bom-items'), root.querySelector('.bom-stages')].filter(Boolean);
    hosts.forEach((host) => {
      host.querySelectorAll('.c-qty, .c-price, .c-total').forEach((cell) => {
        const input = cell.querySelector('input');
        if (input) {
          // ?v=179 — قیمت واحد به ظرفیت/موقعیت وابسته نیست؛ از ابتدا نمایش داده می‌شود و
          // قابل ویرایش است. فقط تعداد و قیمت کل تا کامل‌شدن فرم خالی/قفل می‌مانند.
          const keepPrice = cell.classList.contains('c-price') && input.hasAttribute('data-override-cell');
          if (ready || keepPrice) {
            input.disabled = false;
            input.removeAttribute('placeholder');
          } else {
            input.value = '';
            input.placeholder = '—';
            input.disabled = true;
          }
          return;
        }
        if (!ready && !cell.classList.contains('c-price')) cell.textContent = '—';
      });
      if (!ready) {
        host.querySelectorAll('.bom-row-sub').forEach((el) => {
          el.textContent = 'جمع: —';
        });
        host.querySelectorAll('.bom-stage-total').forEach((el) => {
          el.textContent = el.textContent.includes('جمع نهایی') ? 'جمع نهایی: — تومان' : 'جمع بخش: — تومان';
        });
        host.querySelectorAll('.cost-value').forEach((td) => {
          td.textContent = '—';
        });
        host.querySelectorAll('.stages-grand-value').forEach((el) => {
          el.textContent = '—';
        });
      }
    });
  }

  // ?v=197 — کادر هر بخش: یک مستطیل دقیقاً روی جعبهٔ خودِ جدول (نه بیرون‌تر، نه تو‌رتر)
  // تا هر چهار لبه هم‌ضخامت باشند و گوشه‌ها مو‌به‌مو هم‌تراز در بیایند.
  const ringScrollHooked = new WeakSet();
  let ringFrame = 0;

  function queueRingPaint() {
    if (typeof requestAnimationFrame !== 'function' || ringFrame) return;
    ringFrame = requestAnimationFrame(() => {
      ringFrame = 0;
      paintBomRings();
    });
  }

  function paintBomRings() {
    const host = root.querySelector('.bom-items');
    if (!host) return;
    const layer = host.querySelector('.bom-rings');
    if (layer) layer.textContent = '';
    // ?v=229 — هر دسته دیگر جدول مستقل با قاب CSS خودش است؛ کادرهای اضافی لازم نیستند
    return;
    /* eslint-disable no-unreachable */
    const scroller = host.querySelector('.bom-ring-host');
    const table = scroller && scroller.querySelector('.bom-table');
    if (!layer || !table || !table.tBodies || !table.tBodies[0]) return;
    const hr = host.getBoundingClientRect();
    const tr = table.getBoundingClientRect();
    if (!tr.width || !tr.height) return; // تب پنهان است
    const left = tr.left - hr.left + scroller.scrollLeft;
    const width = tr.width;
    const groups = [];
    let current = [];
    Array.from(table.tBodies[0].rows).forEach((row) => {
      if (row.classList.contains('bom-spacer')) {
        if (current.length) groups.push(current);
        current = [];
        return;
      }
      current.push(row);
    });
    if (current.length) groups.push(current);
    const frag = document.createDocumentFragment();
    groups.forEach((rows, index) => {
      const first = rows[0].getBoundingClientRect();
      const last = rows[rows.length - 1].getBoundingClientRect();
      const height = last.bottom - first.top;
      if (!first.height || height < 6) return;
      const ring = document.createElement('span');
      ring.className = 'bom-ring';
      ring.style.top = `${Math.round(first.top - hr.top)}px`;
      ring.style.left = `${Math.round(left)}px`;
      ring.style.width = `${Math.round(width)}px`;
      ring.style.height = `${Math.round(height)}px`;
      frag.appendChild(ring);
    });
    layer.appendChild(frag);
    if (!ringScrollHooked.has(scroller)) {
      ringScrollHooked.add(scroller);
      scroller.addEventListener('scroll', queueRingPaint, { passive: true });
    }
  }

  function renderBomItems() {
    const host = root.querySelector('.bom-items');
    if (!host || !bomTabVisible()) return;
    const editing =
      document.activeElement && document.activeElement.closest && document.activeElement.closest('.bom-items');
    if (editing) return;
    const result = lastResult;
    if (!result || !Array.isArray(result.items)) {
      host.innerHTML = '';
      return;
    }
    const s = result.summary;
    const p = uiRates.partsProfit;
    const ip = uiRates.installProfit;
    const ceil100k = (v) => Math.ceil(Math.round(v) / 100000) * 100000;

    // هر ردیف: { band: نام نوار عمودی، cls: کلاس ردیف، cells: سلول‌ها (بدون ستون نوار) }
    const rows = [];
    let no = 0;
    const overridden = currentInputs.manualOverrides || {};
    const mark = (cell) => (overridden[cell] !== undefined ? ' is-override' : '');
    // ?v=188 — «توضیحات» مثل اکسل: یادداشت‌های ثابت و فرمولی ستون C به‌صورت خودکار (محو و قابل ویرایش)
    // ?v=190 — ردیف‌های وزنه: داخل ستون توضیحات دو سلول مثل اکسل (عنوان | مقدار) که هر دو دستی قابل تغییرند
    // ?v=201 — ردیف‌های وزن (بر اساس شماره‌گذاری فایل ۱۲۴: ۸۱ و ۸۲)
    const SPLIT_NOTE_ROWS = new Set([81, 82]);
    const noteCell = (cell) => {
      const userValue = currentInputs.notes && currentInputs.notes[cell];
      const hasUser = userValue !== undefined && userValue !== null && userValue !== '';
      const row = cell ? Number(String(cell).slice(1)) : null;
      const auto = (row && lastResult && lastResult.sheetNotes && lastResult.sheetNotes[row]) || SHEET_NOTES[cell] || '';
      const shown = String(hasUser ? userValue : auto || '');
      if (row && SPLIT_NOTE_ROWS.has(row)) {
        const userLabel = currentInputs.noteLabels && currentInputs.noteLabels[cell];
        const autoLabel = (lastResult && lastResult.noteLabels && lastResult.noteLabels[row]) || '';
        const labelText = String(userLabel !== undefined && userLabel !== null ? userLabel : autoLabel);
        return `<td class="c-note"><div class="c-note-split">
          <input class="bom-input bom-note-part bom-note-part-label" data-note-label-cell="${cell}" value="${escapeHtml(labelText)}" title="${escapeHtml(labelText)}" aria-label="عنوان توضیحات">
          <input class="bom-input bom-note-part bom-note-part-value" data-note-cell="${cell}" value="${escapeHtml(shown)}" title="${escapeHtml(shown)}" aria-label="مقدار توضیحات">
        </div></td>`;
      }
      // ?v=189 — مقدار خودکار (مثل سلول‌های ستون C اکسل) به‌صورت متن ثابت نمایش داده می‌شود،
      // نه کادر ورودی؛ با دکمهٔ ✎ هر وقت لازم شد می‌توان دستی جایگزینش کرد.
      const valueHtml = !hasUser && shown
        ? `<span class="bom-note-static" title="${escapeHtml(shown)}">${escapeHtml(shown)}</span>`
        : `<input class="bom-input bom-note" data-note-cell="${cell}" value="${escapeHtml(shown)}" title="${escapeHtml(shown)}">`;
      return `<td class="c-note">${valueHtml}<button type="button" class="note-btn${shown ? ' has-note' : ''}" data-note-edit="${cell}" aria-label="ویرایش توضیحات">${shown ? '✎' : '+'}</button></td>`;
    };
    // ?v=183 — «کارگاهی»: پیش‌فرض آینهٔ فایل کارفرما (ردیف‌های برقی = تعداد، چند ردیف عدد ثابت)
    // و در هر حال قابل ویرایش دستی؛ مقدار دستیِ کاربر بر پیش‌فرض اولویت دارد.
    const workshopCell = (cell, qty) => {
      const userMap = currentInputs.workshopQty || {};
      const hasUser = userMap[cell] !== undefined && userMap[cell] !== null && userMap[cell] !== '';
      const value = hasUser ? userMap[cell] : workshopValue(Number(cell.slice(1)), qty, userMap);
      const mirror = !hasUser && value !== '';
      return `<td class="c-work"><input class="bom-input bom-work${mirror ? ' is-mirror' : ''}" data-work-cell="${cell}" inputmode="decimal" value="${value}"${mirror ? ' title="پیش‌فرض از اکسل کارفرما (قابل ویرایش)"' : ''}></td>`;
    };
    const emptyExtra = '<td class="c-note"></td><td class="c-work"></td>';
    const itemCells = (n, it) => {
      const qtyCell =
        it.row === undefined || it.row === null
          ? `<td class="c-qty">${toFa(it.qty)}</td>`
          : `<td class="c-qty"><input class="bom-input${mark(`H${it.row}`)}" data-override-cell="H${it.row}" data-override-type="number" inputmode="decimal" value="${it.qty}"></td>`;
      const priceCell =
        it.row === undefined || it.row === null
          ? `<td class="c-price">${fmt(it.unitPrice)}</td>`
          : `<td class="c-price"><input class="bom-input${mark(`F${it.row}`)}" data-override-cell="F${it.row}" data-override-type="number" inputmode="numeric" value="${formatMoney(it.unitPrice)}"></td>`;
      const note =
        it.row === undefined || it.row === null ? emptyExtra : noteCell(`C${it.row}`) + workshopCell(`B${it.row}`, it.qty);
      return `<td class="c-gap"></td><td class="c-no">${toFa(n)}</td><td class="c-name">${it.name}</td>${qtyCell}<td class="c-unit">${it.unit}</td>${priceCell}<td class="c-total">${fmt(it.total)}</td>${note}`;
    };
    const profitCells = (label, base, rate, amount) => `<td class="c-gap"></td><td class="c-no">—</td><td class="c-name">${label}<span class="bom-row-sub">جمع: ${fmt(ceil100k(base + amount))}</span></td><td class="c-qty">${toFa(Math.round(rate * 10000) / 100)}٪</td><td class="c-unit">درصد</td><td class="c-price">${fmt(Math.round(base))}</td><td class="c-total">${fmt(Math.round(amount))}</td>${emptyExtra}`;

    // ردیف‌های خالی آمادهٔ ورود («اجناس اضافی» ۱۴۶–۱۴۸ و «اجرت اضافی» ۱۶۹–۱۷۱):
    // شرح/واحد دستی، تعداد/قیمت واحد قابل ویرایش، قیمت کل = تعداد × قیمت واحد (فرمول اکسل).
    const blankCells = (n, it) => {
      const extra = (currentInputs.extraItems && currentInputs.extraItems[it.row]) || {};
      return `<td class="c-gap"></td><td class="c-no">${toFa(n)}</td>
        <td class="c-name"><input class="bom-input bom-extra-name" data-extra-name="${it.row}" value="${escapeHtml(extra.name || '')}" placeholder="شرح…"></td>
        <td class="c-qty"><input class="bom-input${mark(`H${it.row}`)}" data-override-cell="H${it.row}" data-override-type="number" inputmode="decimal" value="${it.qty || ''}"></td>
        <td class="c-unit"><input class="bom-input bom-extra-unit" data-extra-unit="${it.row}" value="${escapeHtml(extra.unit || '')}" placeholder="واحد…"></td>
        <td class="c-price"><input class="bom-input${mark(`F${it.row}`)}" data-override-cell="F${it.row}" data-override-type="number" inputmode="numeric" value="${it.unitPrice ? formatMoney(it.unitPrice) : ''}"></td>
        <td class="c-total" data-extra-total="${it.row}">${fmt(it.total)}</td>
        ${noteCell(`C${it.row}`)}${workshopCell(`B${it.row}`, it.qty)}`;
    };
    const pushItemRow = (it) => {
      no += 1;
      if (it.blank) {
        rows.push({ band: it.category, cls: 'bom-row-blank bom-row-extra', cells: blankCells(no, it) });
        return;
      }
      rows.push({ band: it.category, cls: '', cells: itemCells(no, it) });
    };

    result.items.forEach(pushItemRow);
    rows.push({
      band: 'سود',
      cls: 'bom-row-note',
      cells: profitCells('سود شرکت از قطعات', s.partsSubtotal, p / 100, s.partsProfit)
    });
    result.installItems.forEach(pushItemRow);
    rows.push({
      band: 'سود',
      cls: 'bom-row-note',
      cells: profitCells('سود شرکت از نصب', s.installSubtotal, ip / 100, s.installProfit)
    });
    // مثل اکسل: «حمل و نقل» و «استاندارد و بیمه مسئولیت» هر دو زیر نوار «استاندارد» (L166:L167)
    rows.push({
      band: 'استاندارد',
      cls: '',
      cells: `<td class="c-gap"></td><td class="c-no">—</td><td class="c-name">حمل و نقل</td><td class="c-qty">—</td><td class="c-unit">—</td><td class="c-price">—</td><td class="c-total">${fmt(s.transportCost)}</td>${emptyExtra}`
    });
    rows.push({
      band: 'استاندارد',
      cls: '',
      cells: `<td class="c-gap"></td><td class="c-no">—</td><td class="c-name">استاندارد و بیمه مسئولیت</td><td class="c-qty">—</td><td class="c-unit">—</td><td class="c-price">—</td><td class="c-total">${fmt(s.stdCost)}</td>${emptyExtra}`
    });

    const taxRows = [
      ["performanceTax", "مالیات بر عملکرد", s.performanceTaxBase, s.performanceTax, "مالیات"],
      ["vat", "مالیات بر ارزش افزوده", s.vatBase, s.vat, "مالیات"],
      ["socialInsurance", "بیمه تأمین اجتماعی", s.socialInsuranceBase, s.socialInsurance, "بیمه"]
    ];
    taxRows.forEach(([key, label, base, amount, band]) => {
      rows.push({
        band,
        cls: 'bom-row-tax',
        cells: `<td class="c-gap"></td><td class="c-no">—</td>
          <td class="c-name">${label}</td>
          <td class="c-qty"><span class="bom-tax-cell"><input class="bom-input bom-tax-input" data-tax-rate="${key}" inputmode="decimal" value="${uiRates[key]}"><span class="bom-tax-sign">٪</span></span></td>
          <td class="c-unit">درصد</td>
          <td class="c-price">${fmt(Math.round(base))}</td>
          <td class="c-total">${fmt(Math.round(amount))}</td>
          ${noteCell(TAX_NOTE_CELLS[key] || '')}<td class="c-work"></td>`
      });
    });

    // یک ردیف جمع، مثل اکسل (L179 = «جمع کل» و B179 = CEILING(SUM(...),100000))
    rows.push({
      band: 'جمع کل',
      cls: 'bom-row-total bom-row-final',
      cells: `<td class="c-gap"></td><td class="c-no"></td><td class="c-name">جمع کل</td><td class="c-qty"></td><td class="c-unit"></td><td class="c-price"></td><td class="c-total" colspan="3"><span class="bar-value">${fmt(
        s.flatGrandTotal
      )}</span><span class="bar-unit">تومان</span></td>`
    });

    // ?v=229 — هر دسته (ریل و متعلقات، درب، موتور، …) یک «جدول جدا» با قاب، گوشه‌های منحنی و
    // نوار زرد مستقل خودش است؛ نه یک جدول واحد با ردیف خالی بین بخش‌ها.
    const groups = [];
    for (let i = 0; i < rows.length; ) {
      let j = i;
      while (j < rows.length && rows[j].band === rows[i].band) j += 1;
      groups.push({ band: rows[i].band, rows: rows.slice(i, j) });
      i = j;
    }

    const colgroupHTML = `<colgroup>
              <col class="col-band"><col class="col-gap"><col class="col-no"><col class="col-name"><col class="col-qty">
              <col class="col-unit"><col class="col-price"><col class="col-total"><col class="col-note"><col class="col-work">
            </colgroup>`;
    const headHTML = `<thead>
              <tr><th class="c-band" aria-label="دسته‌بندی"></th><th class="c-gap"></th><th class="c-no">ردیف</th><th class="c-name">شرح</th><th class="c-qty">تعداد</th><th class="c-unit">واحد</th><th class="c-price">قیمت واحد</th><th class="c-total">قیمت کل</th><th class="c-note">توضیحات</th><th class="c-work">کارگاهی</th></tr>
            </thead>`;
    const groupTables = groups
      .map((group) => {
        const body = group.rows
          .map((row, k) => {
            const bandCell =
              k === 0 ? `<td class="c-band" rowspan="${group.rows.length}"><span>${group.band || '—'}</span></td>` : '';
            return `<tr class="${row.cls}">${bandCell}${row.cells}</tr>`;
          })
          .join('');
        // سرستون فقط برای دسته‌های اصلی تکرار می‌شود؛ کارت‌های کوچک (سود/مالیات/جمع) بدون سرستون می‌مانند
        const head = group.rows.length >= 4 ? headHTML : '';
        return `<table class="bom-table">${colgroupHTML}${head}<tbody>${body}</tbody></table>`;
      })
      .join('');

    const costGroups = [
      ["بدون استاندارد", [["نصب هر توقف", s.perStop], ["نصب کل", s.installCostProject]]],
      ["با استاندارد", [["نصب هر توقف", s.perStopWithStandard], ["نصب کل", s.installCostWithStandard]]]
    ];
    const costCard = `
      <div class="bom-stage bom-cost">
        ${costGroups
          .map(
            ([title, rows]) => `
          <section class="cost-card">
            <header class="cost-card-head">${title}</header>
            ${rows
              .map(
                ([label, value]) =>
                  `<div class="cost-card-row"><span class="cost-label">${label}</span><span class="cost-value">${fmt(
                    Math.round(value)
                  )}</span></div>`
              )
              .join("")}
          </section>`
          )
          .join("")}
      </div>`;

    host.innerHTML = `
      <div class="bom-stage">
        <div class="bom-scroll bom-ring-host">
          ${groupTables}
        </div>
      </div>
      <div class="bom-rings" aria-hidden="true"></div>
      ${costCard}
      <div class="bom-save-price-row">
        <button data-role="btn-save-unit-prices" class="btn rate-save" title="قیمت واحدهایی که در جدول عوض کرده‌اید را به‌عنوان پیش‌فرض ذخیره کن">
          <i class="ri-save-3-line"></i><span class="rate-save-label">ذخیره قیمت واحد</span>
        </button>
      </div>`;

    const paintLiveTotals = () => {
      // while the user types in a tax box the whole table is not re-rendered,
      // so refresh the live numbers of those rows by hand.
      if (!lastResult || !lastResult.summary) return;
      const live = lastResult.summary;
      const amounts = {
        performanceTax: live.performanceTax,
        vat: live.vat,
        socialInsurance: live.socialInsurance
      };
      host.querySelectorAll('.bom-row-tax').forEach((tr) => {
        const input = tr.querySelector('[data-tax-rate]');
        if (!input) return;
        const amountCell = tr.querySelector('.c-total');
        if (amountCell) amountCell.textContent = fmt(Math.round(amounts[input.dataset.taxRate] || 0));
      });
      host.querySelectorAll('.bom-row-total').forEach((tr) => {
        const cell = tr.querySelector('.c-total');
        if (!cell) return;
        const bar = cell.querySelector('.bar-value');
        if (bar) bar.textContent = fmt(live.flatGrandTotal);
        else cell.textContent = fmt(live.flatGrandTotal);
      });
    };

    host.querySelectorAll('[data-tax-rate]').forEach((el) => {
      const apply = () => {
        const value = Number(String(el.value).replace(/[^\d.-]/g, ''));
        uiRates[el.dataset.taxRate] = Number.isFinite(value) ? value : 0;
        updateCalculation();
        paintLiveTotals();
      };
      el.addEventListener('input', apply);
      el.addEventListener('blur', () => {
        renderBomItems();
        renderBomStages();
      });
    });

    blankCalcNumbers();
    renderBomStages();
    syncStickyHeaderOffset();
    bomRenderSignature = bomSignature();
    // ?v=191 — اندازه‌گیری/کوچک‌کردن فونت ستون‌های «توضیحات» و «کارگاهی» بعد از هر رندر
    requestAnimationFrame(() => {
      fitBomInputs();
      paintBomRings();
    });
    // ?v=197 — بعد از جاافتادن فونت‌ها/ارتفاع ردیف‌ها کادرها دوباره اندازه‌گیری شوند
    setTimeout(queueRingPaint, 260);
    setTimeout(queueRingPaint, 900);
    fitMoneyCells();
    fitUnitText();
    fitNameText();
    fitBandLabels();
    scheduleFitMoneyCells();
  }

  // اعداد (قیمت واحد/قیمت کل/مبالغ نصب) تا جای ممکن بزرگ بمانند، ولی هرگز از خانه بیرون نزنند
  function measureFitSize(cell, range) {
    cell.style.fontSize = '';
    const cs = getComputedStyle(cell);
    const padding = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const available = cell.clientWidth - padding - 2;
    const base = parseFloat(cs.fontSize) || 12;
    if (available <= 0) return base;
    range.selectNodeContents(cell);
    const textWidth = range.getBoundingClientRect().width;
    if (!textWidth) return base;
    return Math.min(base, Math.max(5, (base * available * 0.99) / textWidth));
  }

  // هر ستون یک اندازهٔ یکسان می‌گیرد: بزرگ‌ترین اندازه‌ای که همهٔ خانه‌های همان ستون در آن جا شوند
  // (سطرهای معمولی و سطرهای ویژهٔ مالیات/جمع به‌صورت جدا اندازه‌گیری می‌شوند)
  function fitMoneyCells() {
    const SPECIAL = 'tr.bom-row-tax, tr.bom-row-total, tr.bom-row-note, tr.bom-row-final';
    const cells = [];
    /* ?v=251 — با چند شیت در یک سند، اندازه‌گیری باید فقط خانه‌های همین نمونه را
       ببیند؛ وگرنه هر شیت کار همهٔ شیت‌ها را هم تکرار می‌کرد (۸ برابر کار). */
    root
      .querySelectorAll(
        '.bom-items td.c-total, .bom-items td.c-price, .stage-table td.c-total, .stage-table td.c-price, .bom-cost .cost-value'
      )
      .forEach((cell) => {
        if (cell.querySelector('input')) return;
        const text = cell.textContent.trim();
        if (!text) return;
        const group = cell.classList.contains('c-total')
          ? 'total'
          : cell.classList.contains('c-price')
            ? 'price'
            : 'cost';
        const row = cell.closest('tr');
        const special = row && row.matches(SPECIAL) ? 's' : 'n';
        cells.push({ cell, text, key: `${group}|${special}` });
      });
    // ?v=203 — قبلاً «پایهٔ» اندازه‌گیری از getComputedStyle خوانده می‌شد که خودِ اندازهٔ کوچک‌شدهٔ
    // پاس قبلی را برمی‌گرداند؛ نتیجه این بود که با هر رندر/اسکرول فونت اعداد یک پله کوچک‌تر می‌شد.
    // حالا اول استایل درون‌خطی پاک می‌شود تا اندازه‌گیری همیشه روی اندازهٔ طبیعی CSS انجام شود
    // (پس فونت می‌تواند در عرض بزرگ‌تر دوباره بزرگ شود و هرگز آبشاری کوچک نمی‌شود).
    cells.forEach((c) => {
      c.cell.style.fontSize = '';
    });
    cells.forEach((c) => {
      const cs = computedOf(c.cell);
      c.avail = c.cell.clientWidth - (cs.paddingLeft + cs.paddingRight);
      c.base = cs.fontSize;
      c.weight = cs.fontWeight;
      c.family = cs.fontFamily;
    });
    // ?v=177 — اندازه‌گیری با canvas (بدون layout) و یک پاس نوشتن
    const buckets = new Map();
    cells.forEach((c) => {
      const w = measureTextWidth(c.text, `${c.weight} ${c.base}px ${c.family}`);
      c.fit = w && c.avail > 0 ? Math.min(c.base, (c.base * c.avail) / w * 0.985) : c.base;
      if (!buckets.has(c.key)) buckets.set(c.key, []);
      buckets.get(c.key).push(c);
    });
    const uniform = new Map();
    buckets.forEach((list, key) => {
      uniform.set(key, Math.max(5, Math.min.apply(null, list.map((c) => c.fit))));
    });
    cells.forEach((c) => {
      const size = Math.max(5, Math.min(uniform.get(c.key), c.fit));
      c.cell.style.fontSize = `${Math.floor(size * 100) / 100}px`;
    });
  }

  // «شرح» اقلام: همیشه یک‌خطی — تا جای ممکن بزرگ و بولد، و اگر بلند بود فقط فونت همان
  // خانه کوچک می‌شود تا کامل توی سلول جا شود (نه پنهان، نه چندخطی).
  function fitNameText() {
    if (typeof document === 'undefined') return;
    const list = root.querySelectorAll('.bom-items tbody td.c-name, .stage-table tbody td.c-name');
    if (!list.length) return;
    // ?v=177 — اول همهٔ اندازه‌ها خوانده می‌شود (یک layout) و بعد فقط font-size نوشته می‌شود.
    // قبلاً برای هر خانه «نوشتن → خواندن → اندازه‌گیری Range» تکرار می‌شد و در موبایل
    // صدها layout اجباری می‌ساخت (۴۰۰ms+). عرض خانه در table-layout:fixed به فونت وابسته نیست.
    const items = [];
    list.forEach((td) => {
      if (td.querySelector('input')) return;
      const subEl = td.querySelector('.bom-row-sub');
      const text = subEl
        ? (td.childNodes[0] && td.childNodes[0].textContent ? td.childNodes[0].textContent : '').trim()
        : td.textContent.trim();
      if (!text) return;
      items.push({ td, text, sub: !!subEl });
    });
    // ?v=203 — پایهٔ اندازه‌گیری = اندازهٔ طبیعی CSS (نه اندازهٔ کوچک‌شدهٔ پاس قبلی)
    items.forEach((it) => {
      it.td.style.fontSize = '';
    });
    items.forEach((it) => {
      const cs = computedOf(it.td);
      it.avail = it.td.clientWidth - (cs.paddingLeft + cs.paddingRight) - 2;
      it.base = cs.fontSize;
      it.weight = cs.fontWeight;
      it.family = cs.fontFamily;
    });
    items.forEach((it) => {
      if (!it.sub) it.td.style.whiteSpace = 'nowrap';
      if (it.avail < 8) return;
      const w = measureTextWidth(it.text, `${it.weight} ${it.base}px ${it.family}`);
      if (!w || w <= it.avail) return;
      const factor = it.sub ? 0.97 : 0.98;
      const size = Math.max(it.sub ? 5.5 : 5, Math.floor(it.base * (it.avail / w) * factor * 100) / 100);
      it.td.style.fontSize = `${size}px`;
    });
  }

  // ارتفاع نوار بالای صفحه را به‌عنوان فاصلهٔ سرستون چسبان تنظیم می‌کند
  function syncStickyHeaderOffset() {
    if (typeof document === 'undefined') return;
    const bar = root.querySelector('.topbar');
    if (!bar) return;
    const h = Math.round(bar.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--bom-sticky-top', `${h}px`);
    buildHeaderBars();
  }

  // ?v=174 — «سرستون شناور»: در کروم لایه‌های ترکیبیِ ردیف‌ها روی خانه‌های چسبانِ
  // thead رنگ می‌شدند و متن ردیف روی سرستون دیده می‌شد. برای همین یک کپی سبک از
  // سرستون ساخته می‌شود و به‌صورت fixed، دقیقاً روی همان سرستونِ چسبان می‌نشیند.
  let headerBars = [];
  let headerBarFrame = 0;
  let headerBarsBuilding = false;

  function topbarBottom() {
    const bar = root.querySelector('.topbar');
    return bar ? Math.round(bar.getBoundingClientRect().bottom) : 0;
  }

  function buildHeaderBars() {
    /* ?v=250 — محافظ بازگشت: syncHeaderBars اگر نوار ندید بازسازی می‌خواهد و
       buildHeaderBars هم در پایان syncHeaderBars را صدا می‌زند؛ بدون این پرچم
       بازگشت بی‌نهایت می‌شد. */
    if (headerBarsBuilding) return;
    headerBarsBuilding = true;
    try {
      buildHeaderBarsInner();
    } finally {
      headerBarsBuilding = false;
    }
  }

  function buildHeaderBarsInner() {
    if (typeof document === 'undefined' || !document.body) return;
    headerBars.forEach((state) => state.bar.remove());
    headerBars = [];
    root.querySelectorAll('table.bom-table').forEach((table) => {
      const thead = table.querySelector('thead');
      if (!thead) return;
      const ths = Array.from(thead.querySelectorAll('th'));
      if (!ths.length) return;
      if (!ths[0].getBoundingClientRect().width) return; // تب هنوز دیده نمی‌شود
      const bar = document.createElement('div');
      bar.className = 'bom-fixed-head';
      bar.setAttribute('aria-hidden', 'true');
      const row = document.createElement('div');
      row.className = 'bom-fixed-head-row';
      const cells = ths.map((th) => {
        const cs = getComputedStyle(th);
        const cell = document.createElement('div');
        cell.className = 'bom-fixed-head-cell';
        cell.style.background = cs.backgroundColor;
        cell.style.color = cs.color;
        cell.style.fontSize = cs.fontSize;
        cell.style.fontWeight = cs.fontWeight;
        cell.style.fontFamily = cs.fontFamily;
        cell.style.textAlign = cs.textAlign;
        cell.style.letterSpacing = cs.letterSpacing;
        cell.style.padding = '0 1px';
        cell.textContent = th.textContent.trim();
        row.appendChild(cell);
        return cell;
      });
      bar.appendChild(row);
      shellRoot.appendChild(bar);
      headerBars.push({ table, bar, row, ths, cells, widthKey: 0 });
    });
    syncHeaderBars();
  }

  function syncHeaderBars() {
    /* ?v=250 — در شیت، topbar وجود ندارد و syncStickyHeaderOffset اجرا نمی‌شود؛
       پس نوارها همان‌جا که لازم شد ساخته می‌شوند. */
    if (!headerBars.length) {
      if (root !== document) buildHeaderBars();
      return;
    }
    // جدول‌ها با هر بار محاسبه از نو ساخته می‌شوند؛ اگر ارجاع‌ها کهنه شده‌اند، نوارها را بازسازی کن
    if (headerBars.some((state) => !state.table.isConnected)) {
      buildHeaderBars();
      return;
    }
    if (root !== document) {
      syncPaneHeaderBars();
      return;
    }
    const top = topbarBottom();
    const viewH = window.innerHeight || 0;
    const direction = getComputedStyle(document.body).direction;
    headerBars.forEach((state) => {
      const tableRect = state.table.getBoundingClientRect();
      const headRect = state.ths[0].getBoundingClientRect();
      const visible =
        headRect.height > 0 &&
        headRect.top <= top + 0.5 &&
        tableRect.top < viewH &&
        tableRect.bottom > top + headRect.height;
      if (!visible) {
        state.bar.style.display = 'none';
        return;
      }
      state.bar.style.display = 'block';
      state.bar.style.top = `${top}px`;
      // ?v=233 — نوار شناور دقیقاً روی سرستون واقعی می‌نشیند (قاب ۳px + خودِ ردیف سرستون)
      const frame = 3;
      state.bar.style.left = `${Math.round(tableRect.left)}px`;
      state.bar.style.width = `${Math.round(tableRect.width)}px`;
      state.bar.style.height = `${Math.round(headRect.height + frame * 2)}px`;
      state.bar.style.direction = direction;
      const key = Math.round(tableRect.width);
      if (state.widthKey !== key) {
        state.widthKey = key;
        // ?v=233 — عرض هر خانه از «اختلاف موقعیت» خانه‌های واقعی حساب می‌شود تا خطوط
        // سرستون شناور دقیقاً روی خطوط جدول بیفتد (گرد‌کردن عرض‌ها خطا را جمع می‌کرد).
        const rects = state.ths.map((th) => th.getBoundingClientRect());
        const rowLeft = state.row.getBoundingClientRect().left;
        state.cells.forEach((cell, i) => {
          cell.style.left = `${rects[i].left - rowLeft}px`;
          cell.style.width = `${rects[i].width}px`;
        });
      }
    });
  }

  /* ?v=250 — سرستون شناور داخل شیت: بوم، هم ظرف اسکرول است و هم (با transform)
     مرجع مختصات؛ پس نوار «مطلق» داخل همان بوم گذاشته می‌شود و با اسکرول بوم
     جابه‌جا نمی‌شود. مقیاس دلخواه شیت هم لحاظ می‌شود. */
  function paneCanvas() {
    return root !== document && root.closest ? root.closest('.sheet-canvas') : null;
  }

  function syncPaneHeaderBars() {
    const canvas = paneCanvas();
    if (!canvas) return;
    const cr = canvas.getBoundingClientRect();
    const scale = canvas.offsetWidth ? cr.width / canvas.offsetWidth : 1;
    if (!scale) return;
    const viewTop = canvas.scrollTop;
    const direction = getComputedStyle(shellRoot).direction;
    headerBars.forEach((state) => {
      const tableRect = state.table.getBoundingClientRect();
      const headRect = state.ths[0].getBoundingClientRect();
      const tableTop = (tableRect.top - cr.top) / scale + viewTop;
      const tableBottom = (tableRect.bottom - cr.top) / scale + viewTop;
      const headH = headRect.height / scale;
      const visible =
        headRect.height > 0 &&
        tableTop < viewTop + 0.5 &&
        tableBottom > viewTop + headH &&
        (headRect.top - cr.top) / scale < canvas.clientHeight;
      state.bar.style.position = 'absolute';
      if (!visible) {
        state.bar.style.display = 'none';
        return;
      }
      state.bar.style.display = 'block';
      state.bar.style.top = `${Math.round(Math.max(tableTop, viewTop))}px`;
      const frame = 3;
      const left = (tableRect.left - cr.left) / scale + canvas.scrollLeft;
      const width = tableRect.width / scale;
      state.bar.style.left = `${Math.round(left)}px`;
      state.bar.style.width = `${Math.round(width)}px`;
      state.bar.style.height = `${Math.round(headH + frame * 2)}px`;
      state.bar.style.direction = direction;
      const key = Math.round(width);
      if (state.widthKey !== key) {
        state.widthKey = key;
        const rects = state.ths.map((th) => th.getBoundingClientRect());
        const rowLeft = state.row.getBoundingClientRect().left;
        state.cells.forEach((cell, i) => {
          cell.style.left = `${(rects[i].left - rowLeft) / scale}px`;
          cell.style.width = `${rects[i].width / scale}px`;
        });
      }
    });
  }

  function scheduleHeaderBars() {
    if (headerBarFrame) return;
    headerBarFrame = requestAnimationFrame(() => {
      headerBarFrame = 0;
      syncHeaderBars();
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', scheduleHeaderBars, { passive: true });
    window.addEventListener('resize', scheduleHeaderBars);
    /* ?v=250 — در شیت، اسکرول روی خود بوم است نه پنجره */
    const canvas = paneCanvas();
    if (canvas) {
      canvas.addEventListener('scroll', scheduleHeaderBars, { passive: true });
      if (typeof ResizeObserver === 'function') {
        new ResizeObserver(() => scheduleHeaderBars()).observe(canvas);
      }
    }
  }

  // برچسب نوار عمودی: اگر گروه فقط یک ردیف دارد، متن بلندتر از ارتفاع ردیف می‌شود و
  // ردیف را بلند می‌کند؛ این‌جا فونت همان برچسب تا جا شدن در ارتفاع طبیعی ردیف کوچک می‌شود.
  /* ?v=252 — نسخهٔ فازی: قبلاً برای هر خانه «نوشتن استایل → خواندن clientHeight»
     تکرار می‌شد؛ هر خواندن یک layout اجباری می‌ساخت (صدها layout برای هر شیت در هر
     نوبت اندازه‌گیری). حالا همه پنهان، بعد همه خوانده، بعد همه نوشته می‌شوند. */
  function fitBandLabels() {
    if (typeof document === 'undefined') return;
    const list = root.querySelectorAll(
      '.bom-items .bom-table tbody td.c-band, .stage-table tbody td.c-band'
    );
    if (!list.length) return;
    const items = [];
    list.forEach((td) => {
      const sp = td.querySelector('span');
      if (!sp) return;
      const text = sp.textContent.trim();
      if (!text) return;
      items.push({ td, sp, text });
    });
    if (!items.length) return;
    items.forEach((it) => {
      it.sp.style.fontSize = '';
      it.sp.style.paddingTop = '';
      it.sp.style.paddingBottom = '';
      it.sp.style.display = 'none';
    });
    items.forEach((it) => {
      it.natural = it.td.clientHeight;
    });
    items.forEach((it) => {
      it.sp.style.display = '';
    });
    items.forEach((it) => {
      const natural = it.natural;
      if (!natural) return;
      const cs = computedOf(it.sp);
      const base = cs.fontSize || 12;
      const avail = natural - 2;
      if (avail <= 8) return;
      const w = measureTextWidth(it.text, `${cs.fontWeight} ${base}px ${cs.fontFamily}`);
      if (!w || w <= avail) return;
      it.sp.style.paddingTop = '0';
      it.sp.style.paddingBottom = '0';
      const size = Math.max(5, Math.floor(base * (avail / w) * 100) / 100);
      it.sp.style.fontSize = `${size}px`;
    });
  }

  // واحد/تعداد متنی (مثل «کیلوگرم» یا «درصد») هرگز در دو خط نشکند و از خانه بیرون نزند
  function fitUnitText() {
    if (typeof document === 'undefined') return;
    const cells = [];
    root
      .querySelectorAll(
        '.bom-items tbody td.c-unit, .stage-table tbody td.c-unit, .bom-items tbody td.c-qty, .stage-table tbody td.c-qty, .bom-items tbody td.c-no, .stage-table tbody td.c-no'
      )
      .forEach((cell) => {
        if (cell.querySelector('input, select, button')) return;
        const text = cell.textContent.trim();
        if (!text) return;
        cells.push({ cell, text });
      });
    // ?v=203 — مثل fitMoneyCells: اول اندازهٔ درون‌خطی پاک، بعد اندازهٔ طبیعی خوانده می‌شود
    cells.forEach((c) => {
      c.cell.style.fontSize = '';
    });
    cells.forEach((c) => {
      const cs = computedOf(c.cell);
      const padding = cs.paddingLeft + cs.paddingRight;
      c.avail = c.cell.clientWidth - Math.min(padding, c.cell.clientWidth * 0.25) - 1;
      c.base = cs.fontSize || 10;
      c.weight = cs.fontWeight;
      c.family = cs.fontFamily;
    });
    cells.forEach((c) => {
      if (c.avail < 5) return;
      const w = measureTextWidth(c.text, `${c.weight} ${c.base}px ${c.family}`);
      if (!w || w <= c.avail) return;
      const size = Math.max(4.6, Math.floor(c.base * (c.avail / w) * 0.93 * 100) / 100);
      c.cell.style.fontSize = `${size}px`;
    });
  }

  // چند بار پس از رندر دوباره اندازه‌گیری شود تا اعداد همیشه دقیقاً جا شوند
  /* ?v=251 — قبلاً این اندازه‌گیری ۵ بار (rAF + ۱۲۰ + ۴۲۰ + ۱۱۰۰ + ۲۰۰۰ms) تکرار
     می‌شد و با چند شیت باز بیشترِ زمان سوار شدن هر شیت را همین می‌گرفت. حالا یک پاس
     فوری، یک پاس بعد از آماده‌شدن فونت (که دلیل اصلی تکرارها بود) و یک پاس احتیاطی
     کافی است — و هر پاس فقط خانه‌های همین نمونه را اندازه می‌گیرد. */
  let fitPassTimer = 0;
  function scheduleFitMoneyCells(delay = 600) {
    if (typeof requestAnimationFrame !== 'function') return;
    const refit = () => {
      fitMoneyCells();
      fitUnitText();
      fitNameText();
      fitBandLabels();
    };
    requestAnimationFrame(refit);
    clearTimeout(fitPassTimer);
    fitPassTimer = setTimeout(refit, delay);
  }

  // پس از بارگذاری فونت و تغییر اندازهٔ پنجره دوباره اندازه‌گیری شود
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      fitMoneyCells();
      fitUnitText();
      fitBomInputs();
      queueRingPaint();
    }).catch(() => {});
    if (typeof document.fonts.addEventListener === 'function') {
      document.fonts.addEventListener('loadingdone', () => { fitMoneyCells(); fitUnitText(); });
    }
    window.addEventListener('load', () => setTimeout(() => { fitMoneyCells(); fitUnitText(); }, 250));
  }
  if (typeof window !== 'undefined') {
    let fitTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(() => {
        fitMoneyCells();
        fitUnitText();
        fitBomInputs();
        queueRingPaint();
      }, 150);
    });
  }

  // بلوک‌های تکراری بالای «محاسبهٔ کامل» حذف شده‌اند؛ بدون .bom-stages این تابع کاری نمی‌کند.
  function renderBomStages() {
    const host = root.querySelector('.bom-stages');
    if (!host || !bomTabVisible()) return;
    const editing =
      document.activeElement && document.activeElement.closest && document.activeElement.closest('.bom-stages');
    if (editing) return;
    const result = lastResult;
    if (!result || !Array.isArray(result.stages)) {
      host.innerHTML = '';
      return;
    }

    const colgroup = `<colgroup>
        <col class="col-band"><col class="col-gap"><col class="col-no"><col class="col-name">
        <col class="col-qty"><col class="col-unit"><col class="col-price"><col class="col-total"><col class="col-note">
      </colgroup>`;
    const thead = `<thead>
        <tr>
          <th class="c-band" aria-label="دسته‌بندی"></th>
          <th class="c-gap"></th>
          <th class="c-no">ردیف</th>
          <th class="c-name">شرح</th>
          <th class="c-qty">تعداد</th>
          <th class="c-unit">واحد</th>
          <th class="c-price">قیمت واحد</th>
          <th class="c-total">قیمت کل</th>
          <th class="c-note">توضیحات</th>
        </tr>
      </thead>`;

    // ستون «توضیحات» این بخش فقط‌خواندنی و آینهٔ همان خانهٔ جدول اصلی است (مثل =C37 در اکسل)
    const noteFor = (row) => {
      if (!row) return '<td class="c-note"></td>';
      const cell = `C${row}`;
      const shown = String((currentInputs.notes && currentInputs.notes[cell]) ?? SHEET_NOTES[cell] ?? '');
      return `<td class="c-note" title="${escapeHtml(shown)}">${escapeHtml(shown)}</td>`;
    };

    // مثل اکسل فقط پنج مرحلهٔ اصلی (ریل، درب، مکانیک، الکتریکال، استاندارد)؛
    // «موارد خاص» و مرحله‌های خالی در این بخش نمایش داده نمی‌شوند.
    const stageList = result.stages.filter(
      (stage) => stage.key !== 'special' && (stage.items.length || stage.installs.length || stage.profit)
    );

    const blocks = stageList.map((stage, index) => {
      let counter = 0;
      const dash = '—';

      const rowCells = (label, qty, unit, unitPrice, total, note, sub) => {
        counter += 1;
        const subLine = sub ? `<span class="bom-row-sub">جمع: ${sub}</span>` : '';
        return `<td class="c-gap"></td><td class="c-no">${toFa(counter)}</td>
          <td class="c-name">${escapeHtml(label)}${subLine}</td>
          <td class="c-qty">${qty === null || qty === undefined || qty === '' ? dash : qty}</td>
          <td class="c-unit">${unit || dash}</td>
          <td class="c-price">${unitPrice === null || unitPrice === undefined || unitPrice === '' ? dash : unitPrice}</td>
          <td class="c-total">${total === null || total === undefined || total === '' ? dash : total}</td>
          ${note || '<td class="c-note"></td>'}`;
      };

      // هر گروه یک نوار عمودی جدا دارد (مثل اکسل: ریل و متعلقات / سود / اجرت / سود / حمل / جمع کل)
      const groups = [];
      const addGroup = (label, rows, cls = '') => {
        if (!rows.length) return;
        groups.push({ label, cls, rows });
      };

      const bandLabel = (stage.items[0] && stage.items[0].category) || stage.title;
      addGroup(
        bandLabel,
        stage.items.map((it) =>
          rowCells(it.name, toFa(it.qty), it.unit, fmt(it.unitPrice), fmt(it.total), noteFor(it.row))
        )
      );

      if (stage.profit) {
        addGroup(
          'سود',
          [
            rowCells(
              'سود شرکت از قطعات',
              `${toFa(Math.round((stage.profit.rate || 0) * 10000) / 100)}٪`,
              'درصد',
              fmt(Math.round(stage.profit.base || 0)),
              fmt(Math.round(stage.profit.amount || 0)),
              noteFor(null),
              fmt(Math.round(stage.profit.total || 0))
            )
          ],
          'bom-row-note'
        );
      }

      addGroup(
        'اجرت',
        stage.installs.map((it) =>
          rowCells(it.name, toFa(it.qty), it.unit, fmt(it.unitPrice), fmt(it.total), noteFor(it.row))
        )
      );

      if (stage.installProfit) {
        addGroup(
          'سود',
          [
            rowCells(
              'سود شرکت از نصب',
              `${toFa(Math.round((stage.installProfit.rate || 0) * 10000) / 100)}٪`,
              'درصد',
              fmt(Math.round(stage.installProfit.base || 0)),
              fmt(Math.round(stage.installProfit.amount || 0)),
              noteFor(null),
              fmt(Math.round(stage.installProfit.total || 0))
            )
          ],
          'bom-row-note'
        );
      }

      if (stage.transport) {
        addGroup('حمل', [
          rowCells(
            'حمل و نقل',
            toFa(stage.transport.qty),
            'عدد',
            fmt(Math.round(stage.transport.base || 0)),
            fmt(Math.round(stage.transport.amount || 0)),
            noteFor(null)
          )
        ]);
      }

      // نوار جمع هر مرحله («جمع کل» راست، مبلغ چپ) — جدا از جدول، مثل اکسل
      addGroup('', [
        `<td class="c-gap"></td><td class="c-no"></td><td class="c-name">جمع کل</td>
          <td class="c-qty"></td><td class="c-unit"></td><td class="c-price"></td>
          <td class="c-total" colspan="2"><span class="bar-value">${fmt(Math.round(stage.total || 0))}</span><span class="bar-unit">تومان</span></td>`
      ], 'bom-row-total bom-row-final');

      // ?v=230 — مثل قبل: همهٔ گروه‌های یک مرحله داخل «یک جدول واحد» می‌مانند
      // (کارفرما: جدا شدن ریل/سود/اجرت/حمل در تفکیکی لازم نیست) و فقط با نوار و فاصله از هم جدا می‌شوند.
      const tableHtml = `<table class="bom-table stage-table">${colgroup}${thead}<tbody>${groups
        .map((group, groupIndex) => {
          const rows = group.rows
            .map(
              (cells, i) =>
                `<tr class="${group.cls}">${
                  i === 0
                    ? `<td class="c-band" rowspan="${group.rows.length}">${
                        group.label ? `<span>${escapeHtml(group.label)}</span>` : ''
                      }</td>`
                    : ''
                }${cells}</tr>`
            )
            .join('');
          const spacer = groupIndex < groups.length - 1 ? '<tr class="bom-spacer"><td colspan="9"></td></tr>' : '';
          return rows + spacer;
        })
        .join('')}</tbody></table>`;

      // ?v=208 — کارت زرد انگلیسی بالای هر بخش تفکیکی؛ عنوان‌ها همان سرتیترهای برگهٔ اکسل‌اند
      const enCard = stage.titleEn
        ? `<div class="stage-en-card" style="--en-delay: -${(index * 0.9).toFixed(1)}s">
            <span class="stage-en-title">${escapeHtml(stage.titleEn)}</span>
          </div>`
        : '';

      return `<section class="stage-block" data-stage="${stage.key}">
          ${enCard}
          <div class="stage-table-wrap">
            ${tableHtml}
          </div>
        </section>`;
    });

    // نوار پایانی «جمع مبالغ تفکیک‌شده» = جمع پنج مرحلهٔ نمایش‌داده‌شده (B351 در اکسل)
    const stagesSum = stageList.reduce((sum, stage) => sum + (stage.total || 0), 0);
    const grandBar = `<div class="stages-grand">
        <span>جمع مبالغ تفکیک‌شده:</span>
        <span class="stages-grand-value">${fmt(Math.round(stagesSum))} تومان</span>
      </div>`;

    host.innerHTML = blocks.join('') + grandBar;
    blankCalcNumbers();
    scheduleFitMoneyCells();
  }

  // ?v=187 — اخطارها: فهرست سادهٔ بدون کارت (بین انتخاب چیدمان و فرم) + چشمک‌زدن فیلد مربوطه
  let lastWarningsKey = '';

  // بدون پرش و اسکرول: فقط فیلد مربوطه چند بار چشمک می‌زند
  function blinkField(fieldKey) {
    const el = root.querySelector(`.sections-grid [data-field="${fieldKey}"]`);
    if (!el) return;
    const cell = el.closest('.cell') || el;
    cell.classList.remove('warn-flash');
    void cell.offsetWidth;
    cell.classList.add('warn-flash');
    setTimeout(() => cell.classList.remove('warn-flash'), 1900);
  }

  function markWarningFields(items) {
    const existing = root.querySelectorAll('.warn-field-dot').length;
    if (!items.length && !existing) {
      root.querySelectorAll('.cell.warn-field').forEach((c) => c.classList.remove('warn-field'));
      return;
    }
    root.querySelectorAll('.warn-field-dot').forEach((d) => d.remove());
    root.querySelectorAll('.cell.warn-field').forEach((c) => c.classList.remove('warn-field'));
    items.forEach((w) => {
      const el = root.querySelector(`.sections-grid [data-field="${w.target}"]`);
      const cell = el && el.closest('.cell');
      if (!cell) return;
      cell.classList.add('warn-field');
      const labelEl = cell.querySelector('.cell-label');
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'warn-field-dot';
      dot.textContent = '!';
      dot.title = `${w.label}: ${w.text}`;
      dot.setAttribute('aria-label', `اخطار ${w.label}: ${w.text}`);
      dot.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        blinkField(w.target);
      });
      (labelEl || cell).appendChild(dot);
    });
  }

  // ?v=192 — دکمهٔ سبز «چک شد» کنار اخطار شاسی (B28): با کلیک، اخطار از فهرست محو می‌شود
  // و تا وقتی مقدار همان فیلد تغییر نکند برنمی‌گردد (تغییر مقدار = بررسی دوباره).
  const ACKABLE_WARNINGS = new Set(['B28']);
  const ackedWarnings = new Map(); // cell -> امضای مقدار فیلد در لحظهٔ «چک شد»

  function warnSignature(w) {
    const value = currentInputs ? currentInputs[w.target] : null;
    return `${w.cell}|${String(value === null || value === undefined ? '' : value)}|${w.text}`;
  }

  // «چک شد»های منقضی (فیلدشان عوض شده) پاک می‌شوند و بقیه از فهرست حذف می‌شوند
  function visibleWarnings(items) {
    const sigByCell = new Map(items.map((w) => [w.cell, warnSignature(w)]));
    [...ackedWarnings.keys()].forEach((cell) => {
      if (sigByCell.get(cell) !== ackedWarnings.get(cell)) ackedWarnings.delete(cell);
    });
    return items.filter((w) => !ackedWarnings.has(w.cell));
  }

  function acknowledgeWarning(cell) {
    const items = (lastResult && lastResult.warningItems) || [];
    const found = items.find((w) => w.cell === cell);
    if (!found) return;
    ackedWarnings.set(cell, warnSignature(found));
    lastWarningsKey = '';
    renderWarnings();
  }

  function renderWarnings() {
    const card = roleEl('warnings-card');
    if (!card) return;
    const items = visibleWarnings((lastResult && lastResult.warningItems) || []);
    const key = items.map((w) => `${w.cell}|${w.text}`).join('~') + '#' + ackedWarnings.size;
    if (key === lastWarningsKey) {
      markWarningFields(items);
      return;
    }
    lastWarningsKey = key;
    if (!items.length) {
      card.classList.add('hidden');
      card.innerHTML = '';
      markWarningFields([]);
      return;
    }
    card.classList.remove('hidden');
    card.innerHTML = `
      <div class="warn-head">
        <i class="ri-alert-line" aria-hidden="true"></i>
        <span class="warn-title">اخطارها</span>
        <span class="warn-count">${toFa(items.length)}</span>
      </div>
      <ul class="warn-list">
        ${items.map((w) => `<li class="warn-row">
          ${ACKABLE_WARNINGS.has(w.cell) ? `<button type="button" class="warn-ack" data-warn-ack="${escapeHtml(w.cell)}" title="این اخطار بررسی شد">چک شد</button>` : ''}
          <button type="button" class="warn-item" data-warn-target="${escapeHtml(w.target)}" data-warn-cell="${escapeHtml(w.cell)}">
            <span class="warn-text"><b>${escapeHtml(w.label)}:</b> ${escapeHtml(w.text)}</span>
          </button>
        </li>`).join('')}
      </ul>`;
    card.querySelectorAll('.warn-item').forEach((btn) => {
      btn.addEventListener('click', () => blinkField(btn.dataset.warnTarget));
    });
    card.querySelectorAll('.warn-ack').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        acknowledgeWarning(btn.dataset.warnAck);
      });
    });
    markWarningFields(items);
  }

  function updateCalculation() {
    lastResult = calculateInvoice(currentInputs, effectiveSettings());
    const s = lastResult.summary;
    const m = lastResult.meta;

    updateOverrideFields(m);
    syncPriceFields();

    const summaryEl = roleEl('live-summary');
    let summaryHtml = '';
    if (!formReady()) {
      summaryHtml = `
        <div class="summary-row"><span>طول مسیر / ریل:</span><span>—</span></div>
        <div class="summary-row"><span>جمع کل قطعات:</span><span>—</span></div>
        <div class="summary-row"><span>سود قطعات:</span><span>—</span></div>
        <div class="summary-row"><span>جمع اجرت نصب:</span><span>—</span></div>
        <div class="summary-row"><span>سود نصب:</span><span>—</span></div>
        <div class="summary-row"><span>حمل و استاندارد:</span><span>—</span></div>
        <div class="summary-total">
          <span style="font-size:0.85rem;font-weight:700;">قیمت پیشنهادی نهایی کاماک</span>
          <span class="amount">—</span>
        </div>
        <div class="summary-hint">برای محاسبه، «موقعیت»، «ظرفیت»، «تعداد توقف» و «کف تا کف» را وارد کنید.</div>
      `;
    } else {
      summaryHtml = `
        <div class="summary-row"><span>طول مسیر / ریل:</span><span>${toFa(roundDisplay(m.railLength))} متر</span></div>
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
    const layoutTotalEl = roleEl('layout-total-value');
    if (layoutTotalEl) layoutTotalEl.textContent = formReady() ? fmt(s.grandTotal) : '—';

    // ?v=177 — اگر خلاصه عوض نشده، دست به DOM نمی‌زنیم؛ وگرنه تایپ نام مشتری کل صفحهٔ
    // ۹۰۰۰ پیکسلی (جدول ۱۴۳ ردیفی) را بی‌دلیل دوباره layout می‌کرد.
    if (summaryEl && summaryHtml !== lastSummaryHtml) {
      summaryEl.innerHTML = summaryHtml;
      lastSummaryHtml = summaryHtml;
    }

    // ?v=177 — رندر جدول‌های ریز قیمت‌ها دیگر با هر کلید انجام نمی‌شود (تایپ نام مشتری کل
    // جدول ۱۴۳ ردیفی را از نو می‌ساخت و صفحه هنگ می‌کرد). حالا با تأخیر کوتاه و فقط وقتی
    // دادهٔ جدول واقعاً عوض شده باشد.
    scheduleBomRender();

    updateSectionSummaries();
    syncAllPicked();
    scheduleFormFit();
    renderWarnings();
    scheduleHeaderBars();
    scheduleSheetBroadcast();
  }

  // ?v=177 — اندازه‌گیری متن همهٔ خانه‌های فرم و بازچینش «خانهٔ آخر» در هر کلید لازم نیست
  // (getComputedStyle و اندازه‌گیری Range روی کل فرم، تایپ را کند می‌کرد).
  let formFitTimer = 0;
  function scheduleFormFit(delay = 160) {
    if (formFitTimer) clearTimeout(formFitTimer);
    formFitTimer = setTimeout(() => {
      formFitTimer = 0;
      requestAnimationFrame(() => {
        markFillerCells();
        fitAllCellText();
      });
    }, delay);
  }

  function renderSettings() {
    const container = roleEl('settings-container');
    if (!container) return;

    const paramField = (id, label, value, step, money = false) => `
        <div class="cell">
          <span class="cell-label">${label}</span>
          <input class="cell-input" ${money ? 'type="text" inputmode="numeric" data-money="1"' : `type="number" step="${step}"`} data-role="${id}" value="${money ? (value === undefined || value === null ? '' : formatMoney(value)) : (value ?? '')}">
        </div>`;

    container.innerHTML = `
      <h4>پارامترهای مالی و هزینه‌های پایه</h4>
      <div class="cell-grid">
        ${paramField('set-stdCost', 'هزینه استاندارد و بیمه (تومان)', settings.parameters.standardAndInsurance, '1000000', true)}
        ${paramField('set-transport', 'هزینه حمل پایه (تومان)', settings.parameters.transportBase, '1000000', true)}
      </div>

      ${formDefaultsBlock()}
    `;
    syncFormDefaultSelects();
  }

  function syncFormDefaultSelects() {
    root.querySelectorAll('[data-role="form-defaults"] select[data-default-key]').forEach(syncSelectDisplay);
  }

  function collectFormDefaultRows() {
    const rows = [];
    root.querySelectorAll('[data-role="invoice-form-container"] .section-cell').forEach((section) => {
      const title = section.querySelector('.section-title')?.textContent?.trim() || '';
      const items = [];
      section.querySelectorAll('.cell').forEach((cell) => {
        const label = cell.querySelector('.cell-label')?.textContent?.trim() || '';
        const select = cell.querySelector('select[data-field]');
        const input = cell.querySelector('input[data-field]');
        const override = cell.querySelector('input[data-override-cell]');
        if (select) {
          const options = Array.from(select.options)
            .map((opt) => opt.value)
            .filter((value) => value !== '');
          items.push({ kind: 'select', key: select.dataset.field, label, options });
        } else if (input && input.dataset.type !== 'price') {
          items.push({ kind: input.dataset.type === 'number' ? 'number' : 'text', key: input.dataset.field, label });
        } else if (override) {
          items.push({ kind: 'override', key: override.dataset.overrideCell, label });
        }
      });
      if (items.length) rows.push({ title, items });
    });
    return rows;
  }

  function formDefaultValue(item) {
    const fd = formDefaultsOf();
    const source = item.kind === 'override' ? fd.overrides : fd.fields;
    const value = source[item.key];
    return value === undefined || value === null ? '' : value;
  }

  function formDefaultsBlock() {
    const rows = collectFormDefaultRows();
    const groups = rows.map((group) => `
      <div class="defaults-group">
        <h5>${group.title}</h5>
        <div class="cell-grid">
          ${group.items.map((item) => {
            const value = formDefaultValue(item);
            if (item.kind === 'select') {
              const options = item.options.slice();
              if (value !== '' && !options.map(String).includes(String(value))) options.unshift(String(value));
              const opts = ['<option value="">—</option>']
                .concat(options.map((opt) => `<option value="${opt}" ${String(opt) === String(value) ? 'selected' : ''}>${opt}</option>`))
                .join('');
              return `
                <div class="cell">
                  <span class="cell-label">${item.label}</span>
                  <span class="select-shell">
                    <select class="cell-input" data-default-key="${item.key}" data-default-kind="select">${opts}</select>
                    <span class="select-display" aria-hidden="true"></span>
                  </span>
                </div>`;
            }
            const hint = item.kind === 'override'
              ? ' title="خالی بماند تا این مقدار مثل اکسل خودکار محاسبه شود؛ عدد بگذارید تا همیشه با همان عدد شروع شود."'
              : '';
            return `
              <div class="cell">
                <span class="cell-label">${item.label}</span>
                <input class="cell-input" data-default-key="${item.key}" data-default-kind="${item.kind}"${hint}
                  inputmode="${item.kind === 'number' ? 'decimal' : 'text'}" value="${value}">
              </div>`;
          }).join('')}
        </div>
      </div>`).join('');

    return `
      <h4>پیش‌فرض‌های فرم پیش‌فاکتور</h4>
      <div class="defaults-toolbar">
        <label class="defaults-switch">
          <input type="checkbox" data-role="set-apply-defaults" ${settings.applyDefaults !== false ? 'checked' : ''}>
          <span>اعمال این پیش‌فرض‌ها روی پیش‌فاکتور جدید</span>
        </label>
        <button type="button" data-role="btn-apply-defaults-to-form" class="btn">اعمال روی فرم فعلی</button>
      </div>
      <div data-role="form-defaults" class="defaults-list">${groups}</div>`;
  }

  // ?v=222 — ثبت/حذف قیمت دستی یک ردیف از لیست قیمت درب‌ها
  function setDoorPriceOverride(key, which, value) {
    if (!settings.doorPriceOverrides) settings.doorPriceOverrides = {};
    const entry = { ...(settings.doorPriceOverrides[key] || {}) };
    const num = Number(value);
    if (value === null || value === undefined || !Number.isFinite(num) || num <= 0) {
      delete entry[which];
    } else {
      entry[which] = Math.round(num);
    }
    if (Object.keys(entry).length) settings.doorPriceOverrides[key] = entry;
    else delete settings.doorPriceOverrides[key];
    if (persist) saveSettings(settings);
    updateCalculation();
    renderPriceTables();
  }

  // ?v=224 — دکمهٔ «پاک‌کردن قیمت‌های دستی درب‌ها» در نوار پایین تب قیمت‌ها (نوار بالای لیست حذف شد)
  /* ?v=250 — شنوندهٔ کلیک به ریشهٔ همین نمونه محدود شد؛ وگرنه با چند شیت، یک کلیک
     در یک شیت برای همهٔ نمونه‌ها اجرا می‌شد (چند بار confirm). */
  const clickScope = root === document ? document : root;
  clickScope.addEventListener('click', (event) => {
    if (!event.target || !event.target.closest) return;
    if (!event.target.closest('[data-role="btn-clear-door-prices"]')) return;
    if (!confirm('همهٔ قیمت‌های دستی لیست درب‌ها پاک شود و قیمت‌های اکسل برگردند؟')) return;
    clearDoorPriceOverrides();
  });

  function clearDoorPriceOverrides() {
    if (!settings.doorPriceOverrides || !Object.keys(settings.doorPriceOverrides).length) return;
    settings.doorPriceOverrides = {};
    if (persist) saveSettings(settings);
    updateCalculation();
    renderPriceTables();
  }

  // ?v=221 — با کلیک روی هر ردیف لیست قیمت، همان درب روی پیش‌فاکتور انتخاب می‌شود
  function applyDoorSelection(brand, type, width, leaves) {
    const setField = (field, value) => {
      currentInputs[field] = value;
      const el = root.querySelector(`[data-field="${field}"]`);
      if (!el) return;
      el.value = String(value);
      if (el.tagName === 'SELECT') {
        syncPicked(el);
        syncSelectDisplay(el);
      }
    };
    // قیمت دستی قبلی درب‌ها پاک شود تا قیمت همین ردیف لیست اعمال شود
    currentInputs.landingDoorPrice = null;
    currentInputs.cabinDoorPrice = null;
    setField('landingDoorBrand', brand);
    setField('doorType', type);
    setField('doorWidth', width);
    setField('doorLeaves', leaves);
    updateCalculation();
    renderPriceTables();
  }

  /* ?v=253 — «جدول قیمت‌ها» دقیقاً از فایل اکسل کارفرما (جدول.xlsx) ساخته می‌شود:
     همان ۱۰ بلوک، همان ستون‌ها و همان ترتیب. دادهٔ ساختاری در src/data/priceTables.js
     است و با tools/extract_price_tables.py از خودِ اکسل تولید می‌شود. */
  let priceDoorHeight = null;
  /* ?v=255 — بلوک‌های «جدول قیمت‌ها» کشویی‌اند؛ وضعیت باز بودن اینجا نگه داشته می‌شود
     تا با هر بار رندر شدن (ویرایش قیمت/تغییر ارتفاع) از دست نرود. */
  const priceOpenBlocks = new Set();

  /* ?v=253 — مقدار «مؤثر» فیلد: اگر فرم خالی باشد، پیش‌فرض موتور حساب می‌شود
     (همان کاری که calculateInvoice می‌کند) تا هایلایت/قیمت‌های جدول با محاسبه یکی باشند. */
  function effectiveInput(field) {
    const value = currentInputs[field];
    if (value === '' || value === undefined || value === null) return DEFAULT_INPUTS[field];
    return value;
  }

  function priceHeight() {
    if (priceDoorHeight && DOOR_PRICE_HEIGHTS.includes(priceDoorHeight)) return priceDoorHeight;
    const fromForm = Number(currentInputs.doorHeight);
    return DOOR_PRICE_HEIGHTS.includes(fromForm) ? fromForm : 200;
  }

  function moneyInput(blockId, key, value, title, extra = '', placeholder = '—') {
    const n = Number(value);
    const shown = Number.isFinite(n) && n > 0 ? formatMoney(n) : '';
    return `<input class="ex-input ex-table-input${extra}" type="text" inputmode="numeric" data-money="1"
      data-table-price="${blockId}" data-table-key="${escapeHtml(String(key))}"
      value="${shown}" placeholder="${escapeHtml(placeholder)}" title="${escapeHtml(title || '')}">`;
  }

  function priceBlock(block, body) {
    const open = priceOpenBlocks.has(block.id);
    return `<section class="price-block ${open ? 'is-open' : 'is-collapsed'}" data-price-block="${block.id}">
      <h4 class="price-block-title" data-price-toggle="1" role="button" tabindex="0" aria-expanded="${open ? 'true' : 'false'}">
        <span class="price-block-name">${escapeHtml(block.title)}</span>
        <span class="price-block-caret" aria-hidden="true">▾</span>
      </h4>
      <div class="price-block-body">${body}</div>
    </section>`;
  }

  function blockTable(columns, headRow, rows, extraClass = '') {
    return `<div class="price-table-wrap"><table class="price-grid ${extraClass}">
      <thead><tr>${columns.map((c) => `<th class="ex-head-sub">${escapeHtml(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  }

  /* ?v=259 — جدول تک‌ردیفی برای بلوک‌های پارامتری: سرتیتر مثل اکسل + یک ردیف ورودی قیمت
     (ارتفاع بلند درب، ستون‌های استیل، آهنکشی و ریل، مکانیک) */
  function paramTable(blockId, labels, keys, valueOf, hintOf, placeholderOf) {
    const heads = labels.map((label) => `<th class="ex-head-sub">${escapeHtml(String(label))}</th>`).join('');
    const cells = keys
      .map((key, index) => {
        const label = labels[index] !== undefined ? String(labels[index]) : String(key);
        const hint = hintOf ? hintOf(key, label) : label;
        const placeholder = placeholderOf ? String(placeholderOf(key, label)) : '—';
        return `<td class="ex-price">${moneyInput(blockId, key, valueOf(key), hint, '', placeholder)}</td>`;
      })
      .join('');
    return `<div class="price-table-wrap"><table class="price-grid price-grid-param">
      <thead><tr>${heads}</tr></thead>
      <tbody><tr class="price-row">${cells}</tr></tbody>
    </table></div>`;
  }

  function renderRailBlock(block) {
    const rows = block.rows
      .map((row, index) => {
        /* ?v=258 — خط جداکنندهٔ بین سازنده‌ها (M.F / چیلیک / سوپرساورا چین) */
        const groupStart = index > 0 && String(block.rows[index - 1].cells[0]) !== String(row.cells[0]);
        const cell = railCellFor(row.cells);
        const value = cell ? Number(settings.unitPrices?.[cell]) : null;
        const hint = cell
          ? `قیمت ${row.cells[1]} ${row.cells[0]} — روی محاسبه اثر دارد`
          : 'برای این ترکیب، سلول قیمتی در شیت نیست';
        return `<tr class="price-row${groupStart ? ' is-group-start' : ''}">
          <th class="ex-model">${escapeHtml(row.cells[0])}</th>
          <td class="ex-model">${escapeHtml(row.cells[1])}</td>
          <td class="ex-price">${moneyInput('rail', railRowKey(row.cells), value, hint)}</td>
        </tr>`;
      })
      .join('');
    return priceBlock(block, blockTable(block.columns, null, rows, 'price-grid-rail'));
  }

  function renderDoorBlock(block, which) {
    const height = priceHeight();
    const rows = block.rows
      .map((row, index) => {
        const [brand, type, w, l] = row.cells;
        /* ?v=257 — خط جداکنندهٔ نازک بین هر سازنده (یاران / سلکوم یاران / سماتیک) */
        const groupStart = index > 0 && String(block.rows[index - 1].cells[0]) !== String(brand);
        const { value, manual } = doorRowPrice(settings, height, row.cells, which);
        const active =
          String(effectiveInput('landingDoorBrand')) === String(brand) &&
          String(effectiveInput('doorType')) === String(type) &&
          Number(effectiveInput('doorWidth')) === Number(w) &&
          Number(effectiveInput('doorLeaves')) === Number(l);
        /* ?v=260 — «هشدار دستی» نمایش داده نمی‌شود؛ چه قیمت اکسل باشد چه ویرایش‌شده */
        const hint = `قیمت درب برای ارتفاع ${toFa(height)}`;
        return `<tr class="price-row ex-doorlist-row${groupStart ? ' is-group-start' : ''}${active ? ' is-active' : ''}"
            data-door-brand="${escapeHtml(brand)}" data-door-type="${escapeHtml(type)}"
            data-door-w="${Number(w)}" data-door-l="${Number(l)}"
            title="کلیک = انتخاب همین درب برای پیش‌فاکتور">
          <th class="ex-model">${escapeHtml(brand)}</th>
          <td class="ex-model">${escapeHtml(type)}</td>
          <td class="ex-model">${toFa(Number(w))}</td>
          <td class="ex-model">${toFa(Number(l))}</td>
          <td class="ex-price">${moneyInput(block.id, row.cells.join('|'), value, hint)}</td>
        </tr>`;
      })
      .join('');
    return priceBlock(
      block,
      blockTable(block.columns, null, rows, 'price-grid-door'),
      `قیمت‌ها برای ارتفاع <b>${toFa(priceHeight())}</b> سانتی‌متر است؛ ارتفاع را از بلوک «ارتفاع بلند درب» عوض کن.`
    );
  }

  function renderHeightsBlock(block) {
    /* ?v=259 — چیپ‌های انتخاب ارتفاع حذف شدند؛ این بلوک فقط همان ردیف قیمتِ اکسل است.
       ارتفاع فعالِ جدول‌های درب از فیلد «ارتفاع درب» در پیش‌فاکتور می‌آید. */
    const addons = (settings.priceTables || {}).heightAddon || {};
    const keys = block.values.map((h) => String(Number(h)));
    const labels = block.values.map((h) => toFa(Number(h)));
    return priceBlock(
      block,
      paramTable(
        'door-height',
        labels,
        keys,
        (key) => Number(addons[key]),
        (key) => {
          const n = Number(key);
          return `مبلغ اضافهٔ ارتفاع ${n} — خالی بمانَد یعنی مقدار اکسل (طبقه ${formatMoney(
            DOOR_HEIGHT_EXCEL_ADDON.floor[n] || 0
          )} / کابین ${formatMoney(DOOR_HEIGHT_EXCEL_ADDON.cabin[n] || 0)})`;
        },
        (key) =>
          `${formatMoney(DOOR_HEIGHT_EXCEL_ADDON.floor[Number(key)] || 0)} / ${formatMoney(
            DOOR_HEIGHT_EXCEL_ADDON.cabin[Number(key)] || 0
          )}`
      )
    );
  }

  function renderSteelBlock(block) {
    const stored = (settings.priceTables || {}).steelExtra || {};
    /* ?v=259 — پنج ستون قیمت استیل مثل اکسل در یک ردیف جدول (نه پنج کادر جدا) */
    const priceKeys = block.prices.map((label, index) => STEEL_PRICE_KEYS[index] || `p${index}`);
    const priceFields = paramTable(
      'steel-price',
      block.prices,
      priceKeys,
      (key) => {
        const cell = STEEL_CELLS[key];
        /* ?v=262 — همهٔ ستون‌های قیمت سلول شیت دارند (P16/Q16 کرایه و دستمزد، T19/R19/P19 رنگ‌ها) */
        if (!cell) return Number(stored[key]);
        const value = Number(settings.unitPrices?.[cell]);
        return Number.isFinite(value) ? value : STEEL_CELL_DEFAULTS[cell];
      },
      (key) => {
        if (key === 'glue') return 'کرایه و چسب هر درب استیل — روی قیمت درب استیل اثر دارد';
        if (key === 'labor') return 'دستمزد هر درب استیل — روی قیمت درب استیل اثر دارد';
        return STEEL_CELLS[key]
          ? 'قیمت ورق استیل (متر مربع) — روی محاسبه اثر دارد'
          : 'این عدد فعلاً ذخیره می‌شود؛ در فرمول‌های شیت جایی ندارد';
      }
    );
    const rows = block.rows
      .map((row) => {
        const key = row.cells.join('|');
        const saved = ((settings.priceTables || {}).steelRows || {})[key] || {};
        const coef = Number.isFinite(Number(saved.coef)) ? Number(saved.coef) : Number(row.coef);
        const price = saved.price !== undefined && saved.price !== null ? saved.price : row.price;
        return `<tr class="price-row">
          <th class="ex-model">${escapeHtml(row.cells[0])}</th>
          <td class="ex-model">${toFa(Number(row.cells[1]))}</td>
          <td class="ex-model">${toFa(Number(row.cells[2]))}</td>
          <td class="ex-price">${moneyInput('steel-row', `${key}|coef`, coef, 'ضریب مصرف')}</td>
          <td class="ex-price">${moneyInput('steel-row', `${key}|price`, price, 'قیمت این ردیف')}</td>
        </tr>`;
      })
      .join('');
    const table = `<div class="price-table-wrap"><table class="price-grid price-grid-steel">
      <thead><tr>${block.columns.map((c) => `<th class="ex-head-sub">${escapeHtml(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows}</tbody></table></div>`;
    return priceBlock(block, `${priceFields}${table}`);
  }

  function renderControllerBlock(block) {
    const activeBrand = effectiveInput('controllerBrand');
    const activeKey = controllerKey({
      brand: activeBrand,
      elevatorType: effectiveInput('elevatorType'),
      drive: effectiveInput('drive'),
      power: effectiveInput('panelPower')
    });
    const table = (settings.priceTables || {}).controller || {};
    const brandFallback =
      Number((settings.controllerPrices || {})[activeBrand]) || Number(settings.unitPrices?.E27) || null;
    const rows = block.rows
      .map((row, index) => {
        const [brand, elevatorType, drive, power] = row.cells;
        /* ?v=258 — خط جداکنندهٔ بین درایوها (HPmont EM / HPmont / بلولایت / Advance آریس / …) */
        const groupStart = index > 0 && String(block.rows[index - 1].cells[2]) !== String(drive);
        const key = [brand, elevatorType, drive, power].join('|');
        const saved = Number(table[key]);
        const isActive = key === activeKey;
        const value = Number.isFinite(saved) && saved > 0 ? saved : isActive ? brandFallback : null;
        const hint = isActive
          ? 'همین ترکیب الان روی پیش‌فاکتور انتخاب شده — قیمتش روی محاسبه اثر دارد'
          : 'قیمت این ترکیب — وقتی روی پیش‌فاکتور انتخاب شود اثر می‌گذارد';
        return `<tr class="price-row${groupStart ? ' is-group-start' : ''}${isActive ? ' is-active' : ''}">
          <th class="ex-model">${escapeHtml(brand)}</th>
          <td class="ex-model">${escapeHtml(elevatorType)}</td>
          <td class="ex-model">${escapeHtml(drive)}</td>
          <td class="ex-model">${escapeHtml(power)}</td>
          <td class="ex-price">${moneyInput('controller', key, value, hint)}</td>
        </tr>`;
      })
      .join('');
    return priceBlock(
      block,
      blockTable(block.columns, null, rows, 'price-grid-controller'),
      'قیمت تابلو فرمان به‌تفکیک نوع آسانسور، درایو و توان. ردیف فعال (زرد) همان انتخابی است که روی پیش‌فاکتور اثر دارد.'
    );
  }

  function renderSimpleBlock(block, blockId, storeOf, hintOf) {
    const rows = block.rows
      .map((row) => {
        const key = row.cells.join('|');
        const value = storeOf(key);
        return `<tr class="price-row">
          ${row.cells.map((c) => `<th class="ex-model">${escapeHtml(String(c))}</th>`).join('')}
          <td class="ex-price">${moneyInput(blockId, key, value, hintOf(key))}</td>
        </tr>`;
      })
      .join('');
    return priceBlock(block, blockTable(block.columns, null, rows));
  }

  function renderParamsBlock(block, keys, storeOf, hintOf) {
    const list = keys || block.columns;
    const labels = block.columns;
    return priceBlock(
      block,
      paramTable(block.id, labels, list, storeOf, (key) => hintOf(key))
    );
  }

  function renderPriceTables() {
    const container = roleEl('price-tables');
    if (!container) return;
    const focused = document.activeElement;
    /* ?v=262 — فقط وقتی کاربر داخل یک ورودیِ همین جدول‌ها تایپ می‌کند رندر را عقب بینداز
       (تا فوکوس پرش نکند). قبلاً فوکوس روی سرتیتر کشویی هم باعث می‌شد جدول‌ها با تغییر
       ارتفاع درب از فرم به‌روز نشوند و یک پله عقب بمانند. */
    if (
      focused &&
      focused.closest &&
      focused.closest('[data-role="price-tables"]') &&
      focused.matches('input, textarea, select')
    ) {
      return;
    }

    const tables = settings.priceTables || (settings.priceTables = defaultPriceTables());
    const blocks = PRICE_TABLE_BLOCKS.map((block) => {
      switch (block.id) {
        case 'rail':
          return renderRailBlock(block);
        case 'landing-door':
          return renderDoorBlock(block, 'floor');
        case 'cabin-door':
          return renderDoorBlock(block, 'cabin');
        case 'door-height':
          return renderHeightsBlock(block);
        case 'steel':
          return renderSteelBlock(block);
        case 'controller':
          return renderControllerBlock(block);
        case 'travel-cable':
          return renderSimpleBlock(
            block,
            'travel-cable',
            (key) => Number((settings.travelCablePrices || {})[key]),
            () => 'قیمت تراول کابل این برند (متر) — روی محاسبه اثر دارد'
          );
        case 'sheave':
          return renderSimpleBlock(
            block,
            'sheave',
            (key) => Number((tables.sheave || {})[key]),
            () => 'قیمت فلکه هرزگرد — فعلاً ذخیره می‌شود (سلول معادلی در شیت نیست)'
          );
        case 'rail-install':
          return renderParamsBlock(
            block,
            ['base', 'angle', 't5', 't9', 'above240'],
            (key) => Number((tables.railInstall || {})[key]),
            (key) =>
              key === 'base'
                ? 'قیمت پایهٔ نصب آهنکشی و ریل — در فرمول محاسبه نشسته است'
                : 'ذخیره می‌شود؛ فرمول اکسل برای این عدد تعریف نشده'
          );
        case 'mechanic':
          return renderParamsBlock(
            block,
            null,
            (key) => Number((tables.mechanic || {})[key]),
            () => 'اجرت نصب مکانیکال برای این نوع آسانسور — روی محاسبه اثر دارد'
          );
        default:
          return '';
      }
    }).join('');

    container.innerHTML = `
      <div class="stage-en-card price-en-card">
        <span class="stage-en-title">Price Analysis Of Important Parts</span>
      </div>
      ${blocks}
    `;
    bindPriceRowInputs();
    const clearBtn = roleEl('btn-clear-door-prices');
    if (clearBtn) {
      const hasManual = Object.keys(settings.doorPriceOverrides || {}).length > 0;
      clearBtn.classList.toggle('hidden', !hasManual);
    }
  }

  /* ?v=253 — ثبت قیمت هر خانهٔ جدول در مقصد درستش */
  function setTablePrice(blockId, key, value) {
    const n = Number(value);
    const clean = Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    if (!settings.priceTables) settings.priceTables = defaultPriceTables();
    const tables = settings.priceTables;
    const put = (obj, objKey) => {
      if (clean === null) delete obj[objKey];
      else obj[objKey] = clean;
    };

    if (blockId === 'landing-door' || blockId === 'cabin-door') {
      const which = blockId === 'landing-door' ? 'floor' : 'cabin';
      setDoorPriceOverride(doorPriceKey(priceHeight(), ...key.split('|')), which, clean);
      return;
    }
    if (blockId === 'rail') {
      const cell = RAIL_CELLS[key];
      if (!cell) return;
      if (!settings.unitPrices) settings.unitPrices = {};
      put(settings.unitPrices, cell);
    } else if (blockId === 'travel-cable') {
      if (!settings.travelCablePrices) settings.travelCablePrices = {};
      put(settings.travelCablePrices, key);
    } else if (blockId === 'sheave') {
      if (!tables.sheave) tables.sheave = {};
      put(tables.sheave, key);
    } else if (blockId === 'controller') {
      if (!tables.controller) tables.controller = {};
      put(tables.controller, key);
    } else if (blockId === 'steel-price') {
      const cell = STEEL_CELLS[key];
      if (cell) {
        if (!settings.unitPrices) settings.unitPrices = {};
        put(settings.unitPrices, cell);
      } else {
        if (!tables.steelExtra) tables.steelExtra = {};
        if (clean === null) delete tables.steelExtra[key];
        else tables.steelExtra[key] = clean;
      }
    } else if (blockId === 'steel-row') {
      const parts = key.split('|');
      const field = parts.pop();
      const rowKey = parts.join('|');
      if (!tables.steelRows) tables.steelRows = {};
      const entry = { ...(tables.steelRows[rowKey] || {}) };
      if (clean === null) delete entry[field];
      else entry[field] = clean;
      if (Object.keys(entry).length) tables.steelRows[rowKey] = entry;
      else delete tables.steelRows[rowKey];
    } else if (blockId === 'rail-install') {
      if (!tables.railInstall) tables.railInstall = {};
      put(tables.railInstall, key);
    } else if (blockId === 'mechanic') {
      if (!tables.mechanic) tables.mechanic = {};
      put(tables.mechanic, key);
    } else if (blockId === 'door-height') {
      if (!tables.heightAddon) tables.heightAddon = {};
      put(tables.heightAddon, key);
    } else {
      return;
    }

    if (persist) saveSettings(settings);
    updateCalculation();
    renderPriceTables();
  }

  function bindPriceRowInputs() {
    const container = roleEl('price-tables');
    if (!container || container.dataset.rowsBound) return;
    container.dataset.rowsBound = '1';

    const toggleBlock = (head) => {
      const section = head.closest('[data-price-block]');
      if (!section) return;
      const id = section.dataset.priceBlock;
      const open = !section.classList.contains('is-open');
      section.classList.toggle('is-open', open);
      section.classList.toggle('is-collapsed', !open);
      head.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) priceOpenBlocks.add(id);
      else priceOpenBlocks.delete(id);
    };

    container.addEventListener('click', (event) => {
      const head = event.target.closest('[data-price-toggle]');
      if (head) {
        toggleBlock(head);
        return;
      }
      if (event.target.closest('input,button')) return;
      const row = event.target.closest('[data-door-brand]');
      if (!row) return;
      applyDoorSelection(row.dataset.doorBrand, row.dataset.doorType, Number(row.dataset.doorW), Number(row.dataset.doorL));
    });

    /* ?v=253 — انتخاب ارتفاعِ قیمت درب‌ها */
    const onHeight = (event) => {
      const chip = event.target.closest('[data-price-height]');
      if (!chip) return;
      priceDoorHeight = Number(chip.dataset.priceHeight);
      renderPriceTables();
    };
    container.addEventListener('click', onHeight);

    container.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const head = event.target.closest('[data-price-toggle]');
      if (!head) return;
      event.preventDefault();
      toggleBlock(head);
    });

    container.addEventListener('change', (event) => {
      const el = event.target.closest('[data-table-price]');
      if (!el) return;
      const value = parseMoney(el.value);
      el.blur();
      setTablePrice(el.dataset.tablePrice, el.dataset.tableKey, value);
    });
  }

  function bindSettingsMoneyFormatting() {
    ['settings-container', 'price-tables'].forEach(bindMoneyFormattingFor);
  }

  function bindMoneyFormattingFor(role) {
    /* ?v=250 — این دو ظرف بخشی از پوسته‌اند و در شیت‌ها id ندارند */
    const container = roleEl(role) || byId(role);
    if (!container || container.dataset.moneyBound) return;
    container.dataset.moneyBound = '1';
    container.addEventListener('input', (event) => {
      const el = event.target.closest('[data-money]');
      if (!el || document.activeElement !== el) return;
      const caretFromEnd = el.value.length - (el.selectionStart ?? el.value.length);
      el.value = formatMoney(parseMoney(el.value) ?? '');
      const pos = Math.max(0, el.value.length - caretFromEnd);
      el.setSelectionRange(pos, pos);
    });
    container.addEventListener('focusout', (event) => {
      const el = event.target.closest('[data-money]');
      if (!el) return;
      el.value = formatMoney(parseMoney(el.value) ?? '');
    });
  }

  function collectSettings() {
    const next = structuredClone(settings);
    const numOf = (id, fallback) => {
      const el = roleEl(id) || byId(id);
      return el && el.value !== '' ? Number(el.value) : fallback;
    };
    // درصد سود فروش و نصب فقط از نوار صفحهٔ پیش‌فاکتور می‌آید (در تنظیمات فیلد ندارند)
    next.rates.partsProfit = uiRates.partsProfit / 100;
    next.rates.installProfit = uiRates.installProfit / 100;
    next.rates.performanceTax = numOf('set-performanceTax', next.rates.performanceTax);
    next.rates.vat = numOf('set-vat', next.rates.vat);
    next.rates.socialInsurance = numOf('set-socialInsurance', next.rates.socialInsurance);
    next.parameters.advancePaymentRatio = numOf('set-advance', next.parameters.advancePaymentRatio);
    const moneyOf = (id, fallback) => {
      const el = roleEl(id) || byId(id);
      const parsed = el ? parseMoney(el.value) : null;
      return parsed === null ? fallback : parsed;
    };
    next.parameters.standardAndInsurance = moneyOf('set-stdCost', next.parameters.standardAndInsurance);
    next.parameters.transportBase = moneyOf('set-transport', next.parameters.transportBase);

    root.querySelectorAll('[data-price-setting]').forEach((el) => {
      const parsed = parseMoney(el.value);
      next.unitPrices[el.dataset.priceSetting] = parsed === null ? 0 : parsed;
    });
    root.querySelectorAll('[data-catalog]').forEach((el) => {
      const key = el.dataset.catalog;
      if (!next[key]) next[key] = {};
      const parsed = parseMoney(el.value);
      next[key][el.dataset.catalogKey] = parsed === null ? 0 : parsed;
    });
    next.defaults.layout = currentLayout;

    const fields = {};
    const overrides = {};
    root.querySelectorAll('[data-role="form-defaults"] [data-default-key]').forEach((el) => {
      const key = el.dataset.defaultKey;
      const kind = el.dataset.defaultKind;
      const raw = String(el.value ?? '').trim();
      if (raw === '') return;
      if (kind === 'override') {
        overrides[key] = kind === 'number' ? raw : raw;
        return;
      }
      if (kind === 'number') {
        const num = Number(raw.replace(/[^\d.-]/g, ''));
        if (!Number.isFinite(num)) return;
        fields[key] = num;
        return;
      }
      fields[key] = raw;
    });
    next.formDefaults = { fields, overrides };
    const applyToggle = roleEl('set-apply-defaults');
    next.applyDefaults = applyToggle ? applyToggle.checked : settings.applyDefaults !== false;
    return next;
  }

  function bindFormDefaultsControls() {
    const container = roleEl('settings-container');
    if (!container || container.dataset.defaultsBound) return;
    container.dataset.defaultsBound = '1';
    container.addEventListener('change', (event) => {
      const picked = event.target.closest('[data-role="form-defaults"] select[data-default-key]');
      if (picked) syncSelectDisplay(picked);
      const toggle = event.target.closest('[data-role="set-apply-defaults"]');
      if (!toggle) return;
      settings.applyDefaults = toggle.checked;
      if (persist) saveSettings(settings);
    });
    container.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-role="btn-apply-defaults-to-form"]');
      if (!btn) return;
      const draft = collectSettings();
      settings = draft;
      if (persist) saveSettings(settings);
      currentInputs = buildInitialInputs();
      renderForm();
      renderSettings();
      updateCalculation();
      alert('پیش‌فرض‌ها روی فرم فعلی اعمال شد.');
    });
  }

  let archivedInvoiceId = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // نام پیش‌فاکتور در بایگانی: مشتری — موقعیت
  function invoiceTitle(inputs = {}) {
    const clean = (v) => String(v ?? '').trim();
    const parts = [clean(inputs.customerName), clean(inputs.location)].filter(Boolean);
    if (!parts.length) return clean(inputs.projectName) || 'بدون نام';
    return parts.join(' — ');
  }

  function showArchiveBanner(inv) {
    const banner = roleEl('archive-view-banner');
    const text = roleEl('archive-view-text');
    if (!banner || !text) return;
    archivedInvoiceId = inv.id;
    const date = new Date(inv.createdAt).toLocaleDateString('fa-IR');
    const name = inv.title || invoiceTitle(inv.inputs);
    text.textContent = `در حال مشاهدهٔ پیش‌فاکتور ${name} (${inv.id} — ${date})؛ قیمت‌ها با همان قیمت زمان صدور محاسبه می‌شوند.`;
    banner.classList.remove('hidden');
  }

  function hideArchiveBanner() {
    archivedInvoiceId = null;
    const banner = roleEl('archive-view-banner');
    if (banner) banner.classList.add('hidden');
  }

  // مشاهدهٔ پیش‌فاکتور بایگانی: اطلاعات ذخیره‌شده دوباره داخل صفحات می‌آید
  function viewArchivedInvoice(id) {
    const inv = loadInvoices().find((x) => x.id === id);
    if (!inv) return;
    currentInputs = { ...buildInitialInputs(), ...withLegacyRail(structuredClone(inv.inputs)) };
    // ویرایش چیدمانِ همان پیش‌فاکتور همراه آن بارگذاری می‌شود
    layoutEdits = normalizeEdits(inv.layoutEdits || {});
    if (inv.settingsSnapshot) settings = structuredClone(inv.settingsSnapshot);
    syncUiRatesFromSettings();
    renderForm();
    renderSettings();
    updateCalculation();
    showArchiveBanner(inv);
    switchTab('tab-invoice');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderArchive() {
    const list = loadInvoices();
    const container = roleEl('archive-list');
    if (!container) return;
    if (!list.length) {
      container.innerHTML = '<p style="color:#6b7280;">هنوز پیش‌فاکتوری ذخیره نشده است.</p>';
      return;
    }
    container.innerHTML = `
      <div class="archive-scroll">
      <table>
        <thead><tr><th>مشتری و موقعیت</th><th>عملیات</th><th>شماره</th><th>پروژه</th><th>توقف / ظرفیت</th><th>مبلغ کل (تومان)</th><th>تاریخ</th></tr></thead>
        <tbody>
          ${list.map((inv) => `
            <tr>
              <td style="font-weight:800;">${escapeHtml(inv.title || invoiceTitle(inv.inputs))}</td>
              <td style="display:flex;gap:0.4rem;flex-wrap:nowrap;">              <button class="btn" style="padding:0.25rem 0.6rem;font-size:0.8rem;background:var(--camac-yellow);color:#191400;font-weight:800;" data-view-id="${inv.id}">مشاهده</button>
                <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;" data-pdf-id="${inv.id}">PDF</button>
                <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;" data-xls-id="${inv.id}">Excel</button>
                <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;" data-layout-id="${inv.id}" title="ویرایش چیدمان همین پیش‌فاکتور">چیدمان</button>
                <button class="btn btn-outline" style="padding:0.25rem 0.6rem;font-size:0.8rem;color:#dc2626;" data-del-id="${inv.id}">حذف</button></td>
              <td style="font-size:0.78rem;">${inv.id}</td>
              <td>${escapeHtml(inv.inputs.projectName || '-')}</td>
              <td>${toFa(inv.inputs.stops)} توقف / ${toFa(inv.inputs.capacity)} نفر</td>
              <td style="font-weight:700;">${fmt(inv.result.summary.grandTotal)}</td>
              <td>${new Date(inv.createdAt).toLocaleDateString('fa-IR')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      </div>
    `;

    container.querySelectorAll('[data-view-id]').forEach((btn) => {
      btn.onclick = () => viewArchivedInvoice(btn.dataset.viewId);
    });
    container.querySelectorAll('[data-pdf-id]').forEach((btn) => {
      btn.onclick = () => {
        const inv = loadInvoices().find((x) => x.id === btn.dataset.pdfId);
        if (inv) exportInvoicePDF(inv);
      };
    });
    container.querySelectorAll('[data-layout-id]').forEach((btn) => {
      btn.onclick = () => {
        const inv = loadInvoices().find((x) => x.id === btn.dataset.layoutId);
        if (!inv) return;
        openLayoutEditor(inv, (next) => {
          const list = loadInvoices();
          const index = list.findIndex((x) => x.id === inv.id);
          if (index >= 0) {
            list[index].layoutEdits = next;
            saveInvoice(list[index]);
          }
        });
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

  function switchBomTab(name) {
    root.querySelectorAll('.bom-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.bomTab === name);
    });
    const calcPanel = root.querySelector('.bom-panel-calc');
    const pricesPanel = roleEl('bom-panel-prices');
    if (calcPanel) calcPanel.classList.toggle('hidden', name !== 'calc');
    if (pricesPanel) pricesPanel.classList.toggle('hidden', name !== 'prices');
    if (name === 'prices') renderPriceTables();
    if (name === 'calc') {
      renderBomItems();
      renderBomStages();
      requestAnimationFrame(fitBomInputs);
    }
  }

  root.querySelectorAll('.bom-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchBomTab(btn.dataset.bomTab));
  });

  function switchTab(tabId) {
    root.querySelectorAll('.nav-btn, .footer-icon-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabId);
    });
    root.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    roleEl(tabId).classList.remove('hidden');
    if (tabId === 'tab-archive') renderArchive();
    if (tabId === 'tab-invoice') {
      renderBomItems();
      renderBomStages();
      requestAnimationFrame(fitBomInputs);
      requestAnimationFrame(syncStickyHeaderOffset);
    }
    if (tabId === 'tab-bom') {
      renderBomItems();
      renderBomStages();
      renderPriceTables();
      syncStickyHeaderOffset();
      requestAnimationFrame(fitBomInputs);
      setTimeout(fitBomInputs, 150);
    }
  }

  root.querySelectorAll('.nav-btn, .footer-icon-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });


  const archiveViewClose = roleEl('btn-view-close');
  if (archiveViewClose) archiveViewClose.onclick = () => hideArchiveBanner();

  const bomTable = root.querySelector('.bom-items');
  if (bomTable) {
    bomTable.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-note-edit]');
      if (!btn) return;
      const cell = btn.dataset.noteEdit;
      const current = (currentInputs.notes && currentInputs.notes[cell]) ?? SHEET_NOTES[cell] ?? '';
      const next = window.prompt('توضیحات این ردیف:', current);
      if (next === null) return;
      currentInputs.notes = currentInputs.notes || {};
      if (next.trim() === '') delete currentInputs.notes[cell];
      else currentInputs.notes[cell] = next;
      renderBomItems();
    });
    bomTable.addEventListener('input', (event) => {
      const nameEl = event.target.closest('[data-extra-name]');
      if (nameEl) {
        const key = nameEl.dataset.extraName;
        currentInputs.extraItems = currentInputs.extraItems || {};
        currentInputs.extraItems[key] = { ...(currentInputs.extraItems[key] || {}), name: nameEl.value };
        return;
      }
      const unitEl = event.target.closest('[data-extra-unit]');
      if (unitEl) {
        const key = unitEl.dataset.extraUnit;
        currentInputs.extraItems = currentInputs.extraItems || {};
        currentInputs.extraItems[key] = { ...(currentInputs.extraItems[key] || {}), unit: unitEl.value };
        return;
      }
      const noteLabelEl = event.target.closest('[data-note-label-cell]');
      if (noteLabelEl) {
        const key = noteLabelEl.dataset.noteLabelCell;
        currentInputs.noteLabels = currentInputs.noteLabels || {};
        if (noteLabelEl.value.trim() === '') delete currentInputs.noteLabels[key];
        else currentInputs.noteLabels[key] = noteLabelEl.value;
        requestAnimationFrame(() => fitCellText(noteLabelEl));
        return;
      }
      const noteEl = event.target.closest('[data-note-cell]');
      if (noteEl) {
        const key = noteEl.dataset.noteCell;
        currentInputs.notes = currentInputs.notes || {};
        if (noteEl.value.trim() === '') {
          delete currentInputs.notes[key];
          // ?v=188 — با خالی‌کردن، توضیح خودکار همان ردیف برمی‌گردد
          const row = key ? Number(String(key).slice(1)) : null;
          const auto = (row && lastResult && lastResult.sheetNotes && lastResult.sheetNotes[row]) || '';
          noteEl.value = auto;
          noteEl.classList.toggle('is-auto', auto !== '');
        } else {
          currentInputs.notes[key] = noteEl.value;
          noteEl.classList.remove('is-auto');
        }
        requestAnimationFrame(() => fitCellText(noteEl));
        return;
      }
      const workEl = event.target.closest('[data-work-cell]');
      if (workEl) {
        const key = workEl.dataset.workCell;
        currentInputs.workshopQty = currentInputs.workshopQty || {};
        const raw = workEl.value.trim();
        if (raw === '') {
          delete currentInputs.workshopQty[key];
          // ?v=183 — با خالی‌کردن خانه، مقدار پیش‌فرض اکسل (آینه/ثابت) برمی‌گردد
          const qtyEl = workEl.closest('tr')?.querySelector('[data-override-cell^="H"]');
          const qty = qtyEl ? parseMoney(qtyEl.value) : undefined;
          const fallback = workshopValue(Number(key.slice(1)), qty, {});
          workEl.value = fallback === '' ? '' : fallback;
          workEl.classList.toggle('is-mirror', fallback !== '');
        } else {
          currentInputs.workshopQty[key] = parseMoney(raw) ?? raw;
          workEl.classList.remove('is-mirror');
        }
        return;
      }
      const el = event.target.closest('[data-override-cell]');
      if (!el) return;
      const cell = el.dataset.overrideCell;
      currentInputs.manualOverrides = currentInputs.manualOverrides || {};
      const raw = el.value.trim();
      if (raw === '') {
        delete currentInputs.manualOverrides[cell];
        el.classList.remove('is-override');
      } else {
        const parsed = parseMoney(raw);
        if (parsed === null) delete currentInputs.manualOverrides[cell];
        else currentInputs.manualOverrides[cell] = parsed;
        el.classList.add('is-override');
      }
      // قیمت کل همان ردیف زنده به‌روز شود (تعداد × قیمت واحد) تا کاربر بلافاصله نتیجه را ببیند
      const row = el.closest('tr');
      if (row) {
        const qtyEl = row.querySelector('[data-override-cell^="H"]');
        const priceEl = row.querySelector('[data-override-cell^="F"]');
        const totalCell = row.querySelector('td.c-total');
        if (formReady() && qtyEl && priceEl && totalCell && !totalCell.querySelector('input')) {
          const q = parseMoney(qtyEl.value) || 0;
          const pr = parseMoney(priceEl.value) || 0;
          totalCell.textContent = fmt(Math.round(q * pr));
          // ?v=203 — تا حالا این‌جا مستقیم return می‌شد و جمع کل/سودها تا خارج شدن از جدول
          // به‌روز نمی‌شدند (مشکل «اجناس اضافی در جمع کل اضافه نمی‌شود»). حالا با ۴۰۰ms تأخیر
          // محاسبه دوباره اجرا می‌شود؛ چون فوکوس داخل جدول است، ردیف‌ها بازسازی نمی‌شوند.
          if (totalsRefreshTimer) clearTimeout(totalsRefreshTimer);
          totalsRefreshTimer = setTimeout(() => {
            totalsRefreshTimer = 0;
            updateCalculation();
          }, 400);
          return;
        }
      }
      updateCalculation();
    });
    bomTable.addEventListener('focusout', (event) => {
      if (
        !event.target.closest(
          '[data-override-cell], [data-extra-name], [data-extra-unit], [data-note-cell], [data-work-cell]'
        )
      ) {
        return;
      }
      // تا فوکوس روی خانهٔ بعدی ننشسته، جدول دوباره ساخته نمی‌شود؛ وگرنه کلیک بعدی
      // روی عنصر حذف‌شده می‌افتد و کاربر مجبور می‌شود دو بار کلیک کند.
      setTimeout(() => {
        const active = document.activeElement;
        if (active && active.closest && active.closest('.bom-items')) return;
        updateCalculation();
        renderBomItems();
        renderBomStages();
      }, 0);
    });
  }

  roleEl('btn-save-invoice').onclick = () => {
    const id = 'CMC-' + Date.now().toString().slice(-6);
    const record = {
      id,
      title: invoiceTitle(currentInputs),
      createdAt: new Date().toISOString(),
      inputs: structuredClone(currentInputs),
      settingsSnapshot: structuredClone(settings),
      result: structuredClone(lastResult),
      files: structuredClone(uploadedFiles),
      layoutEdits: structuredClone(layoutEdits)
    };
    saveInvoice(record);
    alert(`پیش‌فاکتور با شماره ${id} با موفقیت ذخیره شد.`);
  };

  roleEl('btn-export-excel').onclick = () => {
    exportInvoiceToExcel({
      id: 'LIVE',
      createdAt: new Date().toISOString(),
      inputs: buildPdfInputs(),
      result: lastResult
    });
  };

  /* ?v=267 — بازکردن «ویرایشگر چیدمان» (مینی‌فتوشاپ روی همان سند چاپی). */
  async function openLayoutEditor(invoiceOverride = null, persist = null, { intent = 'edit' } = {}) {
    const prog = roleEl('pdf-progress');
    const invoice =
      invoiceOverride || {
        id: 'LIVE',
        createdAt: new Date().toISOString(),
        inputs: buildPdfInputs(),
        result: lastResult,
        files: uploadedFiles,
        layoutEdits
      };
    if (prog) prog.textContent = 'در حال بازکردن ویرایشگر چیدمان…';
    try {
      const { openDesignEditor } = await import('./designEditor.js');
      const save = (next) => {
        if (persist) persist(next);
        else layoutEdits = next;
        invoice.layoutEdits = next;
      };
      await openDesignEditor({
        invoice,
        intent,
        edits: invoice.layoutEdits || normalizeEdits({}),
        onSave: save,
        onClose: save,
        onPrint: async (next) => {
          save(next);
          await exportInvoicePDF({ ...invoice, layoutEdits: next });
        },
        onChange: (next) => {
          save(next);
        }
      });
      if (prog) prog.textContent = hasEdits(invoice.layoutEdits) ? 'ویرایش چیدمان ذخیره شد.' : 'ویرایشگر بسته شد.';
    } catch (error) {
      console.error(error);
      if (prog) prog.textContent = `بازکردن ویرایشگر ناموفق بود: ${error.message}`;
      alert(`بازکردن ویرایشگر چیدمان ناموفق بود:\n${error.message}`);
    }
  }

  const editLayoutBtn = roleEl('btn-edit-layout');
  if (editLayoutBtn) editLayoutBtn.onclick = () => openLayoutEditor();

  /* ?v=268 — «دانلود PDF» اول ویرایش چیدمان را باز می‌کند (خواستهٔ کارفرما):
     در همان صفحه چیدمان را می‌بیند/اصلاح می‌کند و بعد PDF را می‌گیرد.
     اگر ویرایشگر به هر دلیلی باز نشود، همان مسیر قبلی (چاپ مستقیم) اجرا می‌شود. */
  roleEl('btn-export-pdf').onclick = async () => {
    try {
      await openLayoutEditor(null, null, { intent: 'print' });
      return;
    } catch (error) {
      console.warn('ویرایشگر باز نشد؛ چاپ مستقیم:', error);
    }
    await directPrint();
  };

  async function directPrint() {
    const prog = roleEl('pdf-progress');
    prog.textContent = 'در حال ساخت صفحات از قالب‌های PSD...';
    await exportInvoicePDF({
      id: 'LIVE',
      createdAt: new Date().toISOString(),
      inputs: buildPdfInputs(),
      result: lastResult,
      files: uploadedFiles,
      layoutEdits
    }, (pct, label) => {
      prog.textContent = `${label || 'در حال آماده‌سازی'}${pct ? ` — ${pct}%` : ''}`;
    });
    prog.textContent = 'پنجرهٔ چاپ باز شد: «Save as PDF» را بزنید (متن قابل انتخاب و فونت جاسازی‌شده).';
  }

  function syncUiRatesFromSettings() {
    const rates = settings.rates || {};
    uiRates.partsProfit = Math.round((rates.partsProfit ?? 0.15) * 10000) / 100;
    uiRates.installProfit = Math.round((rates.installProfit ?? 0.15) * 10000) / 100;
    uiRates.performanceTax = Math.round((rates.performanceTax || 0) * 10000) / 100;
    uiRates.vat = Math.round((rates.vat || 0) * 10000) / 100;
    uiRates.socialInsurance = Math.round((rates.socialInsurance || 0) * 10000) / 100;
  }

  function persistSettings(message) {
    settings = collectSettings();
    syncUiRatesFromSettings();
    if (persist) saveSettings(settings);
    syncRateBox();
    renderSettings();
    renderForm();
    updateCalculation();
    // ?v=218 — اول محاسبه، بعد رندر جدول‌های قیمت؛ وگرنه جدول با نتیجهٔ قبلی
    // دوباره ساخته می‌شد و قیمت تازه‌ذخیره‌شده تا سوییچ تب دیده نمی‌شد.
    renderPriceTables();
    bindMoneyFormattingFor('price-tables');
    alert(persist ? message : `${message}\n(این قیمت‌ها فقط برای همین شیت است و ذخیره نمی‌شود.)`);
  }

  roleEl('btn-save-settings').onclick = () => {
    if (!confirm('آیا از ذخیره تنظیمات و قیمت‌های جدید مطمئن هستید؟')) return;
    persistSettings('تنظیمات جدید ذخیره شد و روی محاسبات جدید اعمال گردید.');
  };

  roleEl('btn-save-prices').onclick = () => {
    if (!confirm('آیا از ذخیره قیمت‌های جدید مطمئن هستید؟')) return;
    persistSettings('قیمت‌ها ذخیره شد و از همین حالا روی محاسبات اعمال می‌شود.');
  };

  // ?v=205 — «ذخیره قیمت واحد»: قیمت‌هایی که در ستون «قیمت واحد» جدول محاسبهٔ کامل دستی عوض شده‌اند
  // به‌عنوان پیش‌فرض ذخیره می‌شوند (settings.priceOverrides) تا با رفرش برگردند به قبل.
  // ?v=206 — دکمه به انتهای «محاسبهٔ کامل» (زیر کادر «با استاندارد») منتقل شد و همراه جدول دوباره
  // ساخته می‌شود؛ برای همین به‌جای onclick مستقیم، رویداد کلیک به‌صورت delegation گرفته می‌شود.
  function saveUnitPrices() {
    const overrides = currentInputs.manualOverrides || {};
    const cells = Object.keys(overrides).filter(
      (cell) => /^F\d+$/.test(cell) && overrides[cell] !== null && overrides[cell] !== ''
    );
    if (!cells.length) {
      alert('قیمت واحدی تغییر نکرده است. اول در ستون «قیمت واحد» عدد دلخواه را وارد کنید.');
      return;
    }
    if (!settings.priceOverrides) settings.priceOverrides = {};
    cells.forEach((cell) => {
      settings.priceOverrides[cell] = overrides[cell];
    });
    if (persist) saveSettings(settings);
    // حالا که پیش‌فرض شد، حالت «ویرایش دستی» همان خانه‌ها برداشته می‌شود تا نشانگر نمانَد
    cells.forEach((cell) => {
      delete currentInputs.manualOverrides[cell];
    });
    updateCalculation();
    renderBomItems();
    alert(`${toFa(cells.length)} قیمت واحد به‌عنوان پیش‌فرض ذخیره شد.`);
  }

  clickScope.addEventListener('click', (event) => {
    if (!event.target || !event.target.closest) return;
    if (!event.target.closest('[data-role="btn-save-unit-prices"]')) return;
    saveUnitPrices();
  });

  function syncRateBox() {
    const partsEl = roleEl('ui-parts-profit');
    const instEl = roleEl('ui-install-profit');
    if (partsEl) partsEl.value = uiRates.partsProfit;
    if (instEl) instEl.value = uiRates.installProfit;
  }

  function bindRateBox() {
    const partsEl = roleEl('ui-parts-profit');
    const instEl = roleEl('ui-install-profit');
    const saveBtn = roleEl('btn-save-rates');
    const readPercent = (value, fallback) => {
      const n = Number(String(value).replace(/[^\d.-]/g, ''));
      return Number.isFinite(n) ? n : fallback;
    };
    const onInput = () => {
      uiRates.partsProfit = readPercent(partsEl.value, uiRates.partsProfit);
      uiRates.installProfit = readPercent(instEl.value, uiRates.installProfit);
      updateCalculation();
    };
    if (partsEl) partsEl.addEventListener('input', onInput);
    if (instEl) instEl.addEventListener('input', onInput);
    if (saveBtn) {
      saveBtn.onclick = () => {
        settings.rates.partsProfit = uiRates.partsProfit / 100;
        settings.rates.installProfit = uiRates.installProfit / 100;
        settings.rates.performanceTax = uiRates.performanceTax / 100;
        settings.rates.vat = uiRates.vat / 100;
        settings.rates.socialInsurance = uiRates.socialInsurance / 100;
        if (persist) saveSettings(settings);
        renderSettings();
        alert('درصدها به‌عنوان پیش‌فرض ذخیره شد.');
      };
    }
    syncRateBox();
  }

  /* ?v=250 — پنجرهٔ راهنمای JSON بیرون از پوسته است؛ در شیت‌های داخل سند وجود
     ندارد، پس همهٔ ارجاع‌ها امن شدند (وگرنه ساخت نمونهٔ شیت خطا می‌داد). */
  const jsonHelpModal = byId('json-help-modal');
  const jsonHelpBtn = roleEl('btn-json-help');
  if (jsonHelpBtn && jsonHelpModal) {
    jsonHelpBtn.onclick = () => jsonHelpModal.classList.remove('hidden');
  }
  byId('btn-close-json-help')?.addEventListener('click', () => jsonHelpModal?.classList.add('hidden'));
  if (jsonHelpModal) {
    jsonHelpModal.addEventListener('click', (e) => {
      if (e.target === jsonHelpModal) jsonHelpModal.classList.add('hidden');
    });
  }

  roleEl('btn-export-settings').onclick = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'camac_settings.json';
    a.click();
  };

  roleEl('btn-import-settings').onchange = async (e) => {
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
        doorPriceOverrides: { ...(settings.doorPriceOverrides || {}), ...(parsed.doorPriceOverrides || {}) },
        formDefaults: {
          fields: { ...formDefaultsOf().fields, ...((parsed.formDefaults || {}).fields || {}) },
          overrides: { ...formDefaultsOf().overrides, ...((parsed.formDefaults || {}).overrides || {}) }
        },
        travelCablePrices: { ...settings.travelCablePrices, ...(parsed.travelCablePrices || {}) },
        motorPrices: { ...settings.motorPrices, ...(parsed.motorPrices || {}) },
        cabinPrices: { ...settings.cabinPrices, ...(parsed.cabinPrices || {}) },
        landingDoorPrices: { ...settings.landingDoorPrices, ...(parsed.landingDoorPrices || {}) },
        cabinDoorPrices: { ...settings.cabinDoorPrices, ...(parsed.cabinDoorPrices || {}) },
        controllerPrices: { ...settings.controllerPrices, ...(parsed.controllerPrices || {}) }
      };
      if (persist) saveSettings(settings);
      renderSettings();
      renderForm();
      updateCalculation();
      alert('تنظیمات با موفقیت از فایل وارد و ذخیره شد.');
    } catch {
      alert('فایل تنظیمات نامعتبر است.');
    }
  };

  roleEl('btn-reset-settings').onclick = () => {
    if (!confirm('آیا از بازگشت تمام قیمت‌ها و پارامترها به حالت پیش‌فرض کارخانه مطمئن هستید؟')) return;
    settings = resetSettings();
    syncUiRatesFromSettings();
    syncRateBox();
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
  /* ?v=252 — در شیت‌ها جدول قیمت‌ها (تب پنهان) هنگام باز شدن همان تب ساخته می‌شود
     (switchTab/switchBomTab خودشان renderPriceTables را صدا می‌زنند). */
  if (!sheetMode) renderPriceTables();
  bindSettingsMoneyFormatting();
  bindFormDefaultsControls();
  bindRateBox();
  updateCalculation();
  if (root === document) initFooterFlame();

  const themeBtn = byId('theme-toggle');
  const themeIcon = byId('theme-icon');
  function applyTheme(isLight) {
    /* ?v=248 — نمونهٔ داخل شیت تم را از صفحهٔ اصلی ارث می‌برد و به body دست نمی‌زند */
    if (root !== document) {
      root.classList.toggle('light-mode', isLight);
      if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
      buildHeaderBars();
      return;
    }
    document.documentElement.classList.toggle('light-mode', isLight);
    document.body.classList.toggle('light-mode', isLight);
    if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
    buildHeaderBars(); // رنگ‌های نوار سرستون از تم گرفته می‌شوند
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

  /* ===== ?v=237 — «کپی شیت»: چند فاکتور هم‌زمان =====
     دکمهٔ کنار شب/روز، صفحهٔ copy-sheet.html را در تب جدید باز می‌کند (فرم فعلی از دست نمی‌رود).
     در آن صفحه هر شیت یک نمونهٔ کامل از همین برنامه در iframe است، پس محاسبات کاملاً جداست.
     این‌جا فقط سه کار انجام می‌شود:
     ۱) پاسخ به درخواست «مقادیر فاکتور فعلی» از پنجرهٔ کپی شیت (برای کپی اولیه)،
     ۲) صدور/دریافت مقادیر یک شیت (کپی شیت از یک شیت به شیت دیگر)،
     ۳) فرستادن نام مشتری و جمع کل هر شیت به نوار بالای کپی شیت. */

  // دکمهٔ «کپی شیت»: لایهٔ تمام‌صفحه داخل همین صفحه باز می‌شود (بدون تب جدید)
  const copySheetBtn = byId('copy-sheet-btn');
  const sheetOverlay = byId('sheet-overlay');
  let copySheetView = null;

  function openCopySheet() {
    if (!sheetOverlay) return;
    document.body.classList.add('sheet-open');
    sheetOverlay.classList.remove('hidden');
    sheetOverlay.hidden = false;
    copySheetBtn?.classList.add('is-on');
    if (!copySheetView) {
      copySheetView = mountCopySheet(sheetOverlay, {
        createApp: (options) => createInvoiceApp(options),
        getSourceState: () => ({ inputs: structuredClone(currentInputs) }),
        /* ?v=240 — قیمت‌ها/درصدهای فعلی برنامه به‌عنوان کلون به هر شیت می‌رود؛ تغییر قیمت
           داخل یک شیت فقط روی همان شیت اثر دارد و در localStorage ذخیره نمی‌شود. */
        getSharedSettings: () => structuredClone(settings),
        onClose: () => {
          document.body.classList.remove('sheet-open');
          sheetOverlay.classList.add('hidden');
          sheetOverlay.hidden = true;
          copySheetBtn?.classList.remove('is-on');
          // بعد از بسته‌شدن، اندازه‌گیری‌های برنامه دوباره درست انجام شوند
          requestAnimationFrame(() => {
            fitBomInputs();
          });
        }
      });
    }
    copySheetView.open();
  }

  if (copySheetBtn) copySheetBtn.onclick = () => openCopySheet();

  function sheetInputsSnapshot() {
    return { inputs: structuredClone(currentInputs) };
  }

  function applySheetInputs(payload) {
    const inputs = payload && payload.inputs ? payload.inputs : {};
    currentInputs = { ...buildInitialInputs(), ...withLegacyRail(structuredClone(inputs)) };
    renderForm();
    renderBomItems();
    renderBomStages();
    updateCalculation();
    requestAnimationFrame(fitBomInputs);
  }

  /* ?v=250 — وضعیت شیت با callback به لایهٔ «کپی شیت» می‌رود.
     ?v=251 — مسیر قدیمی postMessage (سند مستقل ?sheet=1) کامل حذف شد. */
  function scheduleSheetBroadcast() {
    if (!onStateChange) return;
    if (sheetBroadcastTimer) clearTimeout(sheetBroadcastTimer);
    sheetBroadcastTimer = setTimeout(() => {
      sheetBroadcastTimer = 0;
      const ready = formReady();
      const state = {
        customerName: (currentInputs.customerName || '').trim(),
        projectName: (currentInputs.projectName || '').trim(),
        ready,
        grandTotal: ready && lastResult ? lastResult.summary.grandTotal : null
      };
      onStateChange(state);
    }, 180);
  }

  window.addEventListener('camac-theme-change', (event) => {
    const light = event.detail && typeof event.detail.light === 'boolean' ? event.detail.light : null;
    if (light !== null) applyTheme(light);
  });



  /* ── سطح عمومی نمونه (برای فاز ۲ و دیباگ) ── */
  function getInputs() {
    return structuredClone(currentInputs);
  }

  function setInputs(inputs) {
    applySheetInputs({ inputs });
  }

  function getResult() {
    return lastResult;
  }

  /* ?v=240 — تنظیمات مستقل هر نمونه (قیمت‌های هر شیت) */
  function getSettingsSnapshot() {
    return structuredClone(settings);
  }

  function applySettingsSnapshot(next) {
    if (!next) return;
    settings = structuredClone(next);
    syncUiRatesFromSettings();
    syncRateBox();
    syncPriceFields();
    renderPriceTables();
    updateCalculation();
  }

  function renderAll() {
    renderForm();
    renderBomItems();
    renderBomStages();
    updateCalculation();
    requestAnimationFrame(fitBomInputs);
  }

  return {
    root,
    getInputs,
    setInputs,
    getResult,
    getSettings: getSettingsSnapshot,
    applySettings: applySettingsSnapshot,
    setTab: switchTab,
    renderAll,
    updateCalculation,
    /* ?v=250 — بازچینش سرستون شناور بعد از تغییر مقیاس/چیدمان شیت */
    refreshSticky: scheduleHeaderBars
  };
}
