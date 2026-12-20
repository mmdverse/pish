/* ===== ?v=238 — «کپی شیت» (بازنویسی‌شده در ?v=250) =====
   یک نمای تمام‌صفحه که داخل خودِ برنامه (بدون تب جدید) یا در صفحهٔ مستقل
   copy-sheet.html سوار می‌شود. هر شیت یک نمونهٔ کامل و مستقل از برنامه است —
   از ?v=250 بدون iframe: پوستهٔ چهار تب + createInvoiceApp({ root }) داخل خودِ
   بوم همین سند. محاسبات، ورودی‌ها و آپلودهای هر شیت جداست و فقط تنظیمات
   قیمت‌ها (کلون) و بایگانی (localStorage) مشترک است.

   استفاده:
     const sheetView = mountCopySheet(rootElement, {
       createApp: (options) => createInvoiceApp(options),  // کارخانهٔ نمونهٔ فاکتور
       getSourceState: () => ({ inputs: {...} }),   // مقادیر فاکتور فعلی برای کپی اولیه
       onClose: () => { ... }
     });
     sheetView.open();  sheetView.close();  sheetView.isOpen();
*/

import { mountAppShell } from './app/appShell.js';

const VW = 1400;
const VH = 920;
const MIN_SCALE = 0.08;
const MAX_SCALE = 2;
const STEP = 1.15;
const MAX_SHEETS = 8;

const FA = (value) => Number(value).toLocaleString('fa-IR');

export function mountCopySheet(root, options = {}) {
  if (!root) throw new Error('mountCopySheet: root لازم است');
  const {
    getSourceState = null,
    getSharedSettings = null,
    onClose = null,
    /* ?v=250 — کارخانهٔ نمونهٔ فاکتور. عمداً به‌صورت ورودی گرفته می‌شود تا
       sheet.js به invoiceApp.js وابستگی دور (circular) نداشته باشد. */
    createApp = null
  } = options;
  if (typeof createApp !== 'function') throw new Error('mountCopySheet: createApp لازم است');

  root.classList.add('sheet-shell');
  root.innerHTML = `
    <header class="sheet-toolbar">
      <div class="sheet-toolbar-side">
        <button type="button" class="sheet-btn sheet-btn-close" data-role="close" title="بستن کپی شیت و برگشت به برنامه">
          <i class="ri-close-line"></i>
          <span class="sheet-btn-label">بستن</span>
        </button>
        <div class="sheet-title-wrap">
          <span class="sheet-title"><i class="ri-layout-grid-line"></i> کپی شیت</span>
          <span class="sheet-sub">هر شیت یک فاکتور مستقل با محاسبهٔ جدا</span>
        </div>
      </div>

      <div class="sheet-toolbar-side sheet-tools">
        <button type="button" class="sheet-btn sheet-btn-primary" data-role="add-clone" title="افزودن شیت با همان مقادیر شیت فعال">
          <i class="ri-file-copy-line"></i>
          <span class="sheet-btn-label">کپی شیت</span>
        </button>
        <button type="button" class="sheet-btn" data-role="add-blank" title="افزودن شیت خالی">
          <i class="ri-add-line"></i>
          <span class="sheet-btn-label">شیت خالی</span>
        </button>
        <div class="sheet-zoom">
          <button type="button" class="sheet-btn" data-role="zoom-out" title="کوچک‌نمایی"><i class="ri-subtract-line"></i></button>
          <button type="button" class="sheet-btn sheet-zoom-label" data-role="zoom-label" title="بازگشت به ۱۰۰٪">—</button>
          <button type="button" class="sheet-btn" data-role="zoom-in" title="بزرگ‌نمایی"><i class="ri-add-line"></i></button>
        </div>
        <button type="button" class="sheet-btn" data-role="fit" title="دیدن همهٔ شیت‌ها در یک صفحه">
          <i class="ri-aspect-ratio-line"></i>
          <span class="sheet-btn-label">همه در یک صفحه</span>
        </button>
        <button type="button" class="sheet-btn" data-role="reload" title="بارگذاری مجدد همهٔ شیت‌ها">
          <i class="ri-refresh-line"></i>
        </button>
        <button type="button" class="sheet-btn" data-role="theme" title="حالت شب و روز">
          <i class="ri-sun-line" data-role="theme-icon"></i>
        </button>
      </div>
    </header>

    <main class="sheet-grid" data-role="grid" data-count="2"></main>
  `;

  const el = (role) => root.querySelector(`[data-role="${role}"]`);
  const grid = el('grid');
  const zoomLabel = el('zoom-label');
  const fitBtn = el('fit');
  const themeBtn = el('theme');
  const themeIcon = el('theme-icon');
  const addCloneBtn = el('add-clone');
  const addBlankBtn = el('add-blank');
  const reloadBtn = el('reload');
  const closeBtn = el('close');

  const state = { mode: 'fit', scale: 0.5, maxId: null, activeId: null };
  const sheets = [];
  let nextId = 1;
  let seedState = null;
  let opened = false;

  /* ?v=241 — وقتی عرض پنل عوض می‌شود (چیدمان موبایل/دسکتاپ یا تغییر تعداد شیت‌ها)
     مقیاس همان شیت دوباره حساب می‌شود؛ وگرنه شیت با مقیاس قبلی بریده یا کوچک می‌ماند. */
  const viewportObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver((entries) => {
          if (!opened) return;
          entries.forEach((entry) => {
            const sheet = sheets.find((s) => s.viewport === entry.target);
            if (!sheet) return;
            const width = Math.round(sheet.viewport.clientWidth);
            if (width === sheet.lastWidth) return;
            sheet.lastWidth = width;
            applyScale(sheet, effectiveScale(sheet));
          });
        })
      : null;

  /* ── ساخت شیت ── */
  function createSheet({ importState = null } = {}) {
    if (sheets.length >= MAX_SHEETS) return null;
    const id = nextId++;

    const section = document.createElement('section');
    section.className = 'sheet-pane';
    section.dataset.sheetId = String(id);
    section.innerHTML = `
      <div class="sheet-pane-head" title="کلیک = بزرگ‌نمایی این شیت">
        <span class="sheet-pane-title">
          <span class="sheet-pane-badge">—</span>
          <span class="sheet-pane-sub">شیت تازه</span>
        </span>
        <span class="sheet-pane-actions">
          <span class="sheet-pane-amount"></span>
          <button type="button" class="sheet-pane-max" data-act="max" title="بزرگ‌نمایی این شیت"><i class="ri-fullscreen-line"></i></button>
          <button type="button" data-act="tab" title="جدول قیمت‌ها — قیمت‌های مخصوص همین شیت"><i class="ri-price-tag-3-line"></i></button>
          <button type="button" data-act="clear" title="خالی‌کردن این شیت"><i class="ri-eraser-line"></i></button>
          <button type="button" data-act="reload" title="بارگذاری مجدد این شیت"><i class="ri-refresh-line"></i></button>
          <button type="button" data-act="close" title="بستن این شیت"><i class="ri-close-line"></i></button>
        </span>
      </div>
      <div class="sheet-viewport">
        <div class="sheet-stage">
          <div class="sheet-canvas" style="width:${VW}px;height:${VH}px">
            <div class="app-pane" data-app-shell></div>
          </div>
        </div>
      </div>
    `;
    grid.appendChild(section);

    const sheet = {
      id,
      section,
      head: section.querySelector('.sheet-pane-head'),
      badge: section.querySelector('.sheet-pane-badge'),
      sub: section.querySelector('.sheet-pane-sub'),
      amount: section.querySelector('.sheet-pane-amount'),
      viewport: section.querySelector('.sheet-viewport'),
      stage: section.querySelector('.sheet-stage'),
      canvas: section.querySelector('.sheet-canvas'),
      host: section.querySelector('.app-pane'),
      app: null,
      tab: 'invoice',
      loaded: false,
      live: null,
      pendingImport: importState
    };

    sheets.push(sheet);
    viewportObserver?.observe(sheet.viewport);
    bindSheetEvents(sheet);
    syncGrid();
    /* ?v=252 — هیچ اندازه‌گیری‌ای در مسیر کلیک انجام نمی‌شود: شیت تا فریم بعد پنهان
       است، آن‌جا مقیاس می‌گیرد و با اسکلتش دیده می‌شود. (قبلاً همین layout کلیک را
       ۳۰–۴۰ms بلاک می‌کرد.) */
    sheet.section.style.visibility = 'hidden';
    scheduleLayout();
    /* ?v=252 — شیت همین حالا سر جایش می‌نشیند و اسکلتش دیده می‌شود؛ نمونهٔ برنامه
       در فریم بعد (به‌ترتیب، یکی‌یکی) ساخته می‌شود تا کلیک هیچ‌وقت بلاک نشود. */
    sheet.section.classList.add('is-loading');
    queueMount(sheet);
    return sheet;
  }

  /* ?v=250 — فاز ۲ (گام ۳): هر شیت دیگر iframe نیست؛ پوستهٔ چهار تب + یک نمونهٔ
     واقعی برنامه داخل خودِ بوم سوار می‌شود. نتیجه: بدون تأخیر بارگذاری، بدون سند
     دوم، و ارتباط با «API نمونه» انجام می‌شود (نه postMessage). */
  function mountSheetApp(sheet) {
    const host = sheet.host;
    host.innerHTML = '';
    delete host.dataset.shellMounted;
    mountAppShell(host, { withIds: false, pad: false });
    /* ?v=252 — تنظیمات و ورودی‌ها همین‌جا به نمونه داده می‌شوند تا اولین رندر با
       دادهٔ واقعی باشد. قبلاً بعد از سوارشدن، applySettings + setInputs +
       sendTabTo هرکدام یک رندر کامل دیگر می‌ساختند (۳ رندر برای هر شیت). */
    const payload = sheet.pendingImport || seedState;
    sheet.pendingImport = null;
    const initialInputs = payload ? payload.inputs || payload : null;
    const shared = sharedSettings();
    sheet.app = createApp({
      root: host,
      persistSettings: false, // قیمت‌های هر شیت فقط در حافظهٔ خودش
      sheetMode: true,
      settings: shared || undefined,
      initialInputs,
      onStateChange: (live) => {
        sheet.live = live || null;
        if (sheet.live && sheet.live.ready) state.activeId = sheet.id;
        renderSheetHead(sheet);
        sheets.forEach((item) => item.section.classList.toggle('is-active', item.id === state.activeId));
      }
    });
    sheet.loaded = true;
    sheet.section.classList.remove('is-loading');
    if (sheet.tab !== 'invoice') sendTabTo(sheet);
    renderSheetHead(sheet);
    layout();
  }

  /* ?v=252 — «سوارکردن با تأخیر»: کلیک، فقط قالب شیت (سربرگ + بوم + اسکلت) را
     می‌سازد و برمی‌گردد (چند میلی‌ثانیه)؛ ساخت واقعی نمونه در فریم بعد انجام
     می‌شود. این‌طوری حتی با ۸ شیت هم کلیک هیچ لگی ندارد. */
  const mountQueue = [];
  let mountScheduled = false;
  function flushMountQueue() {
    const sheet = mountQueue.shift();
    if (sheet && opened && sheet.section.isConnected) mountSheetApp(sheet);
    scheduleMountFlush();
  }
  /* rAF تا قالب/اسکلت در همین فریم چیده شود، و setTimeout(0) تا همان اسکلت یک‌بار
     رنگ بگیرد؛ بعد نمونهٔ واقعی ساخته می‌شود (یکی‌یکی، بدون بلاک‌کردن کلیک بعدی). */
  function scheduleMountFlush() {
    if (mountScheduled || !mountQueue.length) return;
    mountScheduled = true;
    requestAnimationFrame(() => {
      setTimeout(() => {
        mountScheduled = false;
        flushMountQueue();
      }, 0);
    });
  }
  let layoutFrame = 0;
  function scheduleLayout() {
    if (layoutFrame) return;
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      if (opened) layout();
    });
  }

  function queueMount(sheet) {
    mountQueue.push(sheet);
    scheduleMountFlush();
  }
  function unmountQueue(sheet) {
    const index = mountQueue.indexOf(sheet);
    if (index >= 0) mountQueue.splice(index, 1);
  }

  function bindSheetEvents(sheet) {
    sheet.head.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-act]');
      if (!btn) {
        toggleMax(sheet);
        return;
      }
      const action = btn.dataset.act;
      if (action === 'max') toggleMax(sheet);
      else if (action === 'tab') {
        sheet.tab = sheet.tab === 'bom' ? 'invoice' : 'bom';
        const icon = btn.querySelector('i');
        if (icon) icon.className = sheet.tab === 'bom' ? 'ri-file-text-line' : 'ri-price-tag-3-line';
        btn.title = sheet.tab === 'bom' ? 'برگشت به پیش‌فاکتور همین شیت' : 'جدول قیمت‌ها — قیمت‌های مخصوص همین شیت';
        btn.classList.toggle('is-on', sheet.tab === 'bom');
        sheet.section.classList.toggle('is-price-tab', sheet.tab === 'bom');
        sendTabTo(sheet);
      } else if (action === 'close') removeSheet(sheet);
      else if (action === 'clear') clearSheet(sheet);
      else if (action === 'reload') reloadSheet(sheet);
    });
  }

  /* ── کپی/خالی ── */
  function tryImport(sheet) {
    if (!sheet || !sheet.app) return;
    const payload = sheet.pendingImport || seedState;
    if (!payload) return;
    sheet.pendingImport = null;
    /* ?v=250 — خروجی نمونه (getInputs) خودِ ورودی‌هاست؛ مقدار اولیهٔ برنامه هم
       به‌صورت { inputs } می‌آید. هر دو شکل پذیرفته می‌شود. */
    applyInputs(sheet, payload.inputs || payload);
  }

  function applyInputs(sheet, inputs) {
    if (!sheet || !sheet.app) return;
    /* ?v=251 — setInputs خودش فرم/جدول‌ها/محاسبه را از نو می‌سازد؛ صدا زدن renderAll
       بعد از آن همان رندر سنگین را دو بار انجام می‌داد. */
    sheet.app.setInputs(inputs);
  }

  function currentInputsOf(sheet) {
    if (!sheet || !sheet.app) return null;
    try {
      return sheet.app.getInputs();
    } catch (error) {
      return null;
    }
  }

  function clearSheet(sheet) {
    sheet.pendingImport = null;
    if (!sheet.app) {
      /* هنوز سوار نشده: فقط «خالی» را به‌عنوان ورودی اولیه ثبت می‌کنیم */
      if (sheet.loaded === false) sheet.pendingImport = { inputs: {} };
      return;
    }
    applyInputs(sheet, {});
  }

  /* «بارگذاری مجدد» دیگر یعنی ساختن یک نمونهٔ تازه، نه عوض‌کردن src سند دوم.
     مقادیر فعلی شیت برداشته می‌شود و بعد از سوار شدن نمونهٔ نو برگردانده می‌شود. */
  function reloadSheet(sheet) {
    const snapshot = sheet.app ? currentInputsOf(sheet) : null;
    if (!sheet.app) {
      sheet.pendingImport = snapshot || sheet.pendingImport || null;
      return;
    }
    sheet.live = null;
    mountSheetApp(sheet);
    applyInputs(sheet, snapshot || {});
  }

  function removeSheet(sheet) {
    if (sheets.length <= 1) return;
    unmountQueue(sheet);
    sheet.app = null;
    sheet.section.remove();
    const index = sheets.indexOf(sheet);
    if (index >= 0) sheets.splice(index, 1);
    if (state.maxId === sheet.id) state.maxId = null;
    if (state.activeId === sheet.id) state.activeId = null;
    grid.classList.toggle('has-max', state.maxId !== null);
    syncGrid();
    layout();
  }

  /* ── بزرگ‌نمایی شیت ── */
  function toggleMax(sheet) {
    const isMax = state.maxId === sheet.id;
    state.maxId = isMax ? null : sheet.id;
    sheets.forEach((item) => {
      item.section.classList.toggle('is-max', !isMax && item.id === sheet.id);
      const icon = item.section.querySelector('[data-act="max"] i');
      if (icon) icon.className = !isMax && item.id === sheet.id ? 'ri-fullscreen-exit-line' : 'ri-fullscreen-line';
    });
    grid.classList.toggle('has-max', !isMax);
    requestAnimationFrame(() => {
      layout();
      sheet.viewport.scrollTop = 0;
      sheet.viewport.scrollLeft = 0;
    });
  }

  /* ── مقیاس ── */
  /* ?v=241 — روی موبایل: حالت تقسیم = تصویر کوچک‌شدهٔ کامل (فیت)، ولی شیتِ
     تمام‌صفحه بدون مقیاس و با چیدمان موبایلی خودِ برنامه نمایش داده می‌شود
     تا خواندن و ویرایش ممکن باشد. */
  function isNarrow() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches;
  }

  function fitScale(sheet) {
    const width = sheet.viewport.clientWidth;
    const height = sheet.viewport.clientHeight;
    if (!width) return 0.2;
    /* ?v=241 — روی گوشی فقط عرض ملاک است تا همهٔ شیت‌های یک ردیف دقیقاً هم‌اندازه و
       بدون فضای خالی باشند (شیت باریک است، پس ارتفاع خودش از عرض درمی‌آید).
       ارتفاع صفر (وقتی ردیف هنوز چیده نشده) دیگر باعث پرش مقیاس نمی‌شود. */
    if (isNarrow()) return width / VW;
    if (!height) return 0.2;
    return Math.min(width / VW, height / VH);
  }

  function effectiveScale(sheet) {
    return state.mode === 'fit' ? fitScale(sheet) : state.scale;
  }

  function applyScale(sheet, value) {
    if (sheet.section.style.visibility) sheet.section.style.visibility = '';
    /* ?v=241 — روی موبایل هم همان مقیاس فیت؛ شیت در پنل باریک کوچک می‌شود
       (مالک: «مهم نیست خیلی ریز بشه») و برای جزئیات، سربرگ = تمام‌صفحه. */
    if (isNarrow() && state.maxId === sheet.id) {
      sheet.stage.style.width = '100%';
      sheet.stage.style.height = '100%';
      sheet.canvas.style.width = '100%';
      sheet.canvas.style.height = '100%';
      sheet.canvas.style.transform = 'none';
      sheet.scale = null;
      return;
    }
    sheet.canvas.style.width = `${VW}px`;
    sheet.canvas.style.height = `${VH}px`;
    const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
    sheet.lastWidth = Math.round(sheet.viewport.clientWidth);
    sheet.stage.style.width = `${Math.round(VW * scale)}px`;
    sheet.stage.style.height = `${Math.round(VH * scale)}px`;
    sheet.canvas.style.transform = `scale(${scale})`;
    sheet.scale = scale;
    /* ?v=250 — نوار سرستون شناور با مقیاس جدید هم‌تراز شود */
    sheet.app?.refreshSticky?.();
  }

  function sheetList() {
    if (state.maxId !== null) return sheets.filter((sheet) => sheet.id === state.maxId);
    return sheets.slice();
  }

  function referenceSheet() {
    return sheets.find((sheet) => sheet.id === state.maxId) || sheetList()[0] || sheets[0];
  }

  function layout() {
    sheetList().forEach((sheet) => applyScale(sheet, effectiveScale(sheet)));
    const reference = referenceSheet();
    if (reference && zoomLabel) {
      zoomLabel.textContent = reference.scale === null ? 'تمام‌صفحه' : `٪${FA(Math.round((reference.scale ?? 0.2) * 100))}`;
    }
    fitBtn?.classList.toggle('is-active', state.mode === 'fit');
  }

  function setManualScale(next) {
    const reference = referenceSheet();
    const base = state.mode === 'fit' ? fitScale(reference) : state.scale;
    state.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next ?? base));
    state.mode = 'manual';
    layout();
  }

  function syncGrid() {
    grid.dataset.count = String(sheets.length);
    sheets.forEach((sheet, index) => {
      sheet.badge.textContent = FA(index + 1);
      if (!sheet.live) sheet.sub.textContent = 'شیت خالی';
    });
    addCloneBtn.disabled = sheets.length >= MAX_SHEETS;
    addBlankBtn.disabled = sheets.length >= MAX_SHEETS;
  }

  function renderSheetHead(sheet) {
    const live = sheet.live;
    sheet.sub.textContent = live?.customerName || live?.projectName || 'شیت خالی';
    sheet.amount.textContent =
      live && live.ready && typeof live.grandTotal === 'number' ? `${FA(live.grandTotal)} تومان` : '';
  }

  /* ── تم ── */
  const currentThemeIsLight = () => localStorage.getItem('camac_theme') !== 'dark';

  /* ?v=240 — تنظیمات/قیمت‌ها به‌صورت کلون به هر شیت می‌رود؛ شیت هر تغییری بدهد
     فقط در حافظهٔ خودش می‌ماند (ذخیره نمی‌شود) و روی بقیهٔ شیت‌ها اثری ندارد. */
  function sharedSettings() {
    if (typeof getSharedSettings !== 'function') return null;
    try {
      return getSharedSettings() || null;
    } catch (error) {
      return null;
    }
  }

  /* ?v=250 — تنظیمات و تب با API نمونه فرستاده می‌شود (سازگار با هر دو شکل) */
  function sendSettingsTo(sheet) {
    const settings = sharedSettings();
    if (!settings || !sheet || !sheet.app) return;
    sheet.app.applySettings(settings);
  }

  function sendTabTo(sheet) {
    if (!sheet || !sheet.app) return;
    sheet.app.setTab(`tab-${sheet.tab === 'bom' ? 'bom' : 'invoice'}`);
  }

  /* تم بین صفحه و شیت‌ها مشترک است (کلاس روی body)؛ فقط ظاهر خودِ لایهٔ شیت
     عوض می‌شود و نمونه‌ها با رویداد camac-theme-change هم‌زمان می‌شوند. */
  function applySheetTheme(isLight) {
    root.classList.toggle('dark-sheet', !isLight);
    if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
  }

  function requestSheetExport(sheet) {
    return Promise.resolve(currentInputsOf(sheet));
  }

  /* ── دکمه‌ها ── */
  closeBtn?.addEventListener('click', () => {
    const hasData = sheets.some((sheet) => sheet.live && sheet.live.ready);
    if (hasData && !window.confirm('کپی شیت بسته شود؟ مقادیر داخل شیت‌ها ذخیره نمی‌شوند؛ اگر لازم‌اند، داخل همان شیت «ذخیره پیش‌فاکتور در بایگانی» را بزنید.')) {
      return;
    }
    close();
  });

  addCloneBtn?.addEventListener('click', async () => {
    if (sheets.length >= MAX_SHEETS) return;
    const source =
      sheets.find((sheet) => sheet.id === state.maxId) ||
      sheets.find((sheet) => sheet.id === state.activeId) ||
      referenceSheet();
    addCloneBtn.disabled = true;
    const sourceHasData = !!(source && source.live && source.live.ready);
    const payload = sourceHasData ? await requestSheetExport(source) : null;
    addCloneBtn.disabled = sheets.length >= MAX_SHEETS;
    createSheet({ importState: payload || seedState || { inputs: {} } });
  });

  addBlankBtn?.addEventListener('click', () => createSheet({ importState: { inputs: {} } }));

  el('zoom-in')?.addEventListener('click', () => setManualScale(effectiveScale(referenceSheet()) * STEP));
  el('zoom-out')?.addEventListener('click', () => setManualScale(effectiveScale(referenceSheet()) / STEP));
  zoomLabel?.addEventListener('click', () => setManualScale(1));

  fitBtn?.addEventListener('click', () => {
    state.mode = 'fit';
    layout();
  });

  reloadBtn?.addEventListener('click', async () => {
    const snapshots = await Promise.all(sheets.map((sheet) => requestSheetExport(sheet)));
    sheets.forEach((sheet, index) => {
      if (snapshots[index]) sheet.pendingImport = snapshots[index];
      reloadSheet(sheet);
    });
  });

  themeBtn?.addEventListener('click', () => {
    const nextLight = !currentThemeIsLight();
    localStorage.setItem('camac_theme', nextLight ? 'light' : 'dark');
    applySheetTheme(nextLight);
    // تم خود برنامهٔ پشت لایه هم عوض شود
    root.ownerDocument.defaultView?.dispatchEvent(new CustomEvent('camac-theme-change', { detail: { light: nextLight } }));
  });

  grid.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setManualScale(effectiveScale(referenceSheet()) * (event.deltaY < 0 ? STEP : 1 / STEP));
    },
    { passive: false }
  );

  function onKeydown(event) {
    if (!opened) return;
    if (event.key === '+' || event.key === '=') setManualScale(effectiveScale(referenceSheet()) * STEP);
    else if (event.key === '-') setManualScale(effectiveScale(referenceSheet()) / STEP);
    else if (event.key === '0') {
      state.mode = 'fit';
      layout();
    } else if (event.key === 'Escape') {
      if (state.maxId !== null) {
        const maxed = sheets.find((sheet) => sheet.id === state.maxId);
        if (maxed) toggleMax(maxed);
      } else {
        closeBtn?.click();
      }
    }
  }
  window.addEventListener('keydown', onKeydown);

  let resizeTimer = null;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (opened) layout();
    }, 120);
  };
  window.addEventListener('resize', onResize);

  /* ── باز/بسته ── */
  function open() {
    if (opened && sheets.length) {
      layout();
      return;
    }
    opened = true;
    root.hidden = false;
    root.classList.remove('hidden');

    if (typeof getSourceState === 'function') {
      try {
        seedState = getSourceState() || null;
      } catch (error) {
        seedState = null;
      }
    }

    if (!sheets.length) {
      /* ?v=252 — ساخت شیت حالا چند میلی‌ثانیه است (قالب + اسکلت) و نمونهٔ هر شیت
         در صفِ فریم بعد سوار می‌شود؛ پس هر دو شیت همان لحظه کنار هم ظاهر می‌شوند. */
      createSheet({ importState: seedState });
      createSheet({ importState: seedState });
    }

    /* ?v=252 — اگر پیش‌تر لایه بسته شده و شیتی نیمه‌سوار مانده، دوباره در صف برود */
    queueOrphans();

    applySheetTheme(currentThemeIsLight());
    requestAnimationFrame(() => layout());
  }

  /* شیت‌هایی که قالبشان هست ولی نمونه‌شان ساخته نشده (مثلاً بستن لایه وسط کار) */
  function queueOrphans() {
    sheets.forEach((sheet) => {
      if (sheet.app || !sheet.section.isConnected) return;
      sheet.section.classList.add('is-loading');
      if (mountQueue.indexOf(sheet) < 0) queueMount(sheet);
    });
  }

  function close() {
    opened = false;
    mountQueue.length = 0; /* ?v=252 — سوارکردن‌های در صف لغو می‌شوند */
    root.hidden = true;
    root.classList.add('hidden');
    if (state.maxId !== null) {
      const maxed = sheets.find((sheet) => sheet.id === state.maxId);
      if (maxed) toggleMax(maxed);
    }
    if (typeof onClose === 'function') onClose();
  }

  const isOpen = () => opened;

  return { open, close, isOpen, layout, sheets };
}

/* صفحهٔ مستقل copy-sheet.html: اگر کسی مستقیم بازش کرد، همان نمای شیت‌ها را
   با مقادیر خالی نشان می‌دهد (برنامهٔ اصلی نیست که مقادیرش کپی شود). */
export function mountStandaloneCopySheet(root, options = {}) {
  const view = mountCopySheet(root, {
    createApp: options.createApp,
    getSourceState: () => null,
    onClose: () => {
      if (window.opener) window.close();
      else location.href = './index.html';
    }
  });
  view.open();
  return view;
}
