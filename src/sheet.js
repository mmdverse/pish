/* ===== ?v=237 — منطق «کپی شیت» =====
   هر شیت یک نمونهٔ کامل و مستقل از برنامهٔ پیش‌فاکتور است (iframe)، پس محاسبات،
   ورودی‌ها، اخطارها و آپلودهای هر شیت کاملاً جدا از بقیه است؛ فقط تنظیمات قیمت‌ها
   و بایگانی (localStorage) بین همه مشترک است.

   ارتباط با شیت‌ها:
   - شیت هر بار محاسبه عوض شد، {type:'camac-sheet-state', state} می‌فرستد (نام مشتری + جمع کل).
   - برای «کپی شیت» از یک شیت، {type:'camac-sheet-export'} می‌فرستیم و مقادیرش را می‌گیریم.
   - مقادیر را با {type:'camac-sheet-import', state} داخل شیت مقصد می‌ریزیم. */

const VW = 1400;
const VH = 920;
const MIN_SCALE = 0.08;
const MAX_SCALE = 2;
const STEP = 1.15;
const MAX_SHEETS = 4;

const grid = document.getElementById('sheet-grid');
const zoomLabel = document.getElementById('sheet-zoom-label');
const fitBtn = document.getElementById('sheet-fit');
const themeBtn = document.getElementById('sheet-theme');
const themeIcon = document.getElementById('sheet-theme-icon');
const totalEl = document.getElementById('sheet-total');
const addCloneBtn = document.getElementById('sheet-add-clone');
const addBlankBtn = document.getElementById('sheet-add-blank');
const reloadBtn = document.getElementById('sheet-reload');

const state = {
  mode: 'fit',
  scale: 0.5,
  maxId: null,
  activeId: null
};

const sheets = [];
let nextId = 1;
let seedState = null; // مقادیر فاکتور فعلی کاربر (از پنجرهٔ اصلی) برای کپی اولیه

const pendingExports = new Map();

const FA = (n) => Number(n).toLocaleString('fa-IR');

function sheetUrl(id) {
  return `./index.html?sheet=1&tab=invoice&sh=${id}`;
}

/* ── ساخت یک شیت ── */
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
        <button type="button" data-act="clear" title="خالی‌کردن این شیت"><i class="ri-eraser-line"></i></button>
        <button type="button" data-act="reload" title="بارگذاری مجدد این شیت"><i class="ri-refresh-line"></i></button>
        <button type="button" data-act="max" title="بزرگ‌نمایی این شیت"><i class="ri-fullscreen-line"></i></button>
        <button type="button" data-act="close" title="بستن این شیت"><i class="ri-close-line"></i></button>
      </span>
    </div>
    <div class="sheet-viewport">
      <div class="sheet-stage">
        <div class="sheet-canvas" style="width:${VW}px;height:${VH}px"></div>
      </div>
      <div class="sheet-loading"><i class="ri-loader-4-line"></i><span>در حال آماده‌سازی شیت…</span></div>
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
    loading: section.querySelector('.sheet-loading'),
    iframe: null,
    loaded: false,
    live: null,
    pendingImport: importState
  };

  sheets.push(sheet);
  mountIframe(sheet);
  bindSheetEvents(sheet);
  syncGrid();
  layout();
  return sheet;
}

function mountIframe(sheet) {
  const iframe = document.createElement('iframe');
  iframe.title = `شیت ${sheet.id}`;
  iframe.src = sheetUrl(sheet.id);
  iframe.addEventListener('load', () => {
    sheet.loaded = true;
    sheet.loading.style.display = 'none';
    sendThemeTo(iframe);
    tryImport(sheet);
  });
  sheet.canvas.appendChild(iframe);
  sheet.iframe = iframe;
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
    else if (action === 'close') removeSheet(sheet);
    else if (action === 'clear') clearSheet(sheet);
    else if (action === 'reload') reloadSheet(sheet);
  });
}

/* ── کپی/خالی‌کردن ── */
function tryImport(sheet) {
  const payload = sheet.pendingImport || seedState;
  if (!payload || !sheet.loaded) return;
  sheet.pendingImport = null;
  postToSheet(sheet, { type: 'camac-sheet-import', state: payload });
}

function postToSheet(sheet, message) {
  if (!sheet || !sheet.iframe || !sheet.iframe.contentWindow) return;
  sheet.iframe.contentWindow.postMessage(message, '*');
}

function clearSheet(sheet) {
  postToSheet(sheet, { type: 'camac-sheet-import', state: { inputs: {} } });
  sheet.pendingImport = null;
}

async function reloadSheet(sheet) {
  // اول مقادیر فعلی شیت را می‌گیریم تا با بارگذاری مجدد از بین نرود
  const snapshot = await requestSheetExport(sheet);
  sheet.loading.style.display = '';
  sheet.loaded = false;
  if (snapshot) sheet.pendingImport = snapshot;
  if (sheet.iframe) {
    sheet.iframe.src = `${sheetUrl(sheet.id)}&r=${Date.now()}`;
  } else {
    mountIframe(sheet);
  }
}

function removeSheet(sheet) {
  if (sheets.length <= 1) return;
  if (sheet.iframe) sheet.iframe.remove();
  sheet.section.remove();
  const index = sheets.indexOf(sheet);
  if (index >= 0) sheets.splice(index, 1);
  if (state.maxId === sheet.id) state.maxId = null;
  if (state.activeId === sheet.id) state.activeId = null;
  grid.classList.toggle('has-max', state.maxId !== null);
  syncGrid();
  layout();
  updateTotal();
}

/* ── بزرگ‌نمایی یک شیت ── */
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
function fitScale(sheet) {
  const w = sheet.viewport.clientWidth;
  const h = sheet.viewport.clientHeight;
  if (!w || !h) return 0.2;
  return Math.min(w / VW, h / VH);
}

function effectiveScale(sheet) {
  return state.mode === 'fit' ? fitScale(sheet) : state.scale;
}

function applyScale(sheet, value) {
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, value));
  sheet.stage.style.width = `${Math.round(VW * scale)}px`;
  sheet.stage.style.height = `${Math.round(VH * scale)}px`;
  sheet.canvas.style.transform = `scale(${scale})`;
  sheet.scale = scale;
}

function layout() {
  sheetList().forEach((sheet) => applyScale(sheet, effectiveScale(sheet)));
  const reference = referenceSheet();
  if (reference && zoomLabel) {
    zoomLabel.textContent = `٪${FA(Math.round(((reference.scale ?? 0.2)) * 100))}`;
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

// شیت‌های «در معرض دید»؛ چون شیت بزرگ‌شده position:fixed است و offsetParent ندارد،
// با state.maxId تصمیم می‌گیریم نه با offsetParent.
function sheetList() {
  if (state.maxId !== null) return sheets.filter((sheet) => sheet.id === state.maxId);
  return sheets.slice();
}

// شیتی که مبنای درصد بزرگ‌نمایی است: شیت بزرگ‌شده، وگرنه اولی
function referenceSheet() {
  return sheets.find((sheet) => sheet.id === state.maxId) || sheetList()[0] || sheets[0];
}

function syncGrid() {
  grid.dataset.count = String(sheets.length);
  sheets.forEach((sheet, index) => {
    sheet.badge.textContent = FA(index + 1);
    if (!sheet.live || !sheet.live.customerName) {
      sheet.sub.textContent = sheet.live && sheet.live.projectName ? sheet.live.projectName : 'شیت خالی';
    }
  });
  addCloneBtn.disabled = sheets.length >= MAX_SHEETS;
  addBlankBtn.disabled = sheets.length >= MAX_SHEETS;
}

/* ── سربرگ هر شیت ── */
function syncActive() {
  sheets.forEach((sheet) => sheet.section.classList.toggle('is-active', sheet.id === state.activeId));
}

function renderSheetHead(sheet) {
  const live = sheet.live;
  const name = live?.customerName || live?.projectName || 'شیت خالی';
  sheet.sub.textContent = name;
  if (live && typeof live.grandTotal === 'number' && live.ready) {
    sheet.amount.textContent = `${FA(live.grandTotal)} تومان`;
  } else {
    sheet.amount.textContent = '';
  }
}

function updateTotal() {
  if (!totalEl) return;
  const totals = sheets
    .map((sheet) => (sheet.live && sheet.live.ready ? sheet.live.grandTotal : null))
    .filter((value) => typeof value === 'number');
  if (!totals.length) {
    totalEl.textContent = '';
    return;
  }
  const sum = totals.reduce((acc, value) => acc + value, 0);
  totalEl.innerHTML = `<i class="ri-sum-machine-line"></i> جمع ${FA(totals.length)} شیت: ${FA(sum)} تومان`;
}

/* ── تم ── */
function currentThemeIsLight() {
  return localStorage.getItem('camac_theme') !== 'dark';
}

function sendThemeTo(iframe) {
  if (!iframe || !iframe.contentWindow) return;
  iframe.contentWindow.postMessage({ type: 'camac-theme', light: currentThemeIsLight() }, '*');
}

function applySheetTheme(isLight) {
  document.documentElement.classList.toggle('light-mode', isLight);
  document.body.classList.toggle('light-mode', isLight);
  document.body.classList.toggle('dark-sheet', !isLight);
  if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
  sheets.forEach((sheet) => sendThemeTo(sheet.iframe));
}

/* ── پیام‌ها ── */
window.addEventListener('message', (event) => {
  const data = event.data || {};
  const source = event.source;

  if (data.type === 'camac-sheet-state') {
    const sheet = sheets.find((item) => item.iframe && item.iframe.contentWindow === source);
    if (!sheet) return;
    sheet.live = data.state || null;
    state.activeId = sheet.id;
    renderSheetHead(sheet);
    syncActive();
    updateTotal();
    return;
  }

  if (data.type === 'camac-sheet-data') {
    const callback = pendingExports.get(data.requestId);
    if (callback) {
      pendingExports.delete(data.requestId);
      callback(data.state);
    }
    return;
  }

  if (data.type === 'camac-sheet-source') {
    seedState = data.state || null;
    sheets.forEach(tryImport);
  }
});

function requestSheetExport(sheet) {
  return new Promise((resolve) => {
    if (!sheet || !sheet.loaded) {
      resolve(null);
      return;
    }
    const requestId = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const timer = setTimeout(() => {
      pendingExports.delete(requestId);
      resolve(null);
    }, 2500);
    pendingExports.set(requestId, (payload) => {
      clearTimeout(timer);
      resolve(payload || null);
    });
    postToSheet(sheet, { type: 'camac-sheet-export', requestId });
  });
}

/* ── دکمه‌ها ── */
document.getElementById('sheet-back')?.addEventListener('click', () => {
  if (window.opener) {
    window.close();
    return;
  }
  location.href = './index.html';
});

addCloneBtn?.addEventListener('click', async () => {
  if (sheets.length >= MAX_SHEETS) return;
  const source =
    sheets.find((sheet) => sheet.id === state.maxId) ||
    sheets.find((sheet) => sheet.id === state.activeId) ||
    referenceSheet();
  addCloneBtn.disabled = true;
  const payload = await requestSheetExport(source);
  addCloneBtn.disabled = sheets.length >= MAX_SHEETS;
  createSheet({ importState: payload });
});

addBlankBtn?.addEventListener('click', () => {
  createSheet({ importState: { inputs: {} } });
});

document.getElementById('sheet-zoom-in')?.addEventListener('click', () => {
  const reference = referenceSheet();
  setManualScale(effectiveScale(reference) * STEP);
});

document.getElementById('sheet-zoom-out')?.addEventListener('click', () => {
  const reference = referenceSheet();
  setManualScale(effectiveScale(reference) / STEP);
});

zoomLabel?.addEventListener('click', () => setManualScale(1));

fitBtn?.addEventListener('click', () => {
  state.mode = 'fit';
  layout();
});

reloadBtn?.addEventListener('click', async () => {
  // مقادیر همهٔ شیت‌ها قبل از بارگذاری مجدد ذخیره می‌شود، پس چیزی از دست نمی‌رود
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
});

grid.addEventListener(
  'wheel',
  (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const reference = referenceSheet();
    setManualScale(effectiveScale(reference) * (event.deltaY < 0 ? STEP : 1 / STEP));
  },
  { passive: false }
);

window.addEventListener('keydown', (event) => {
  const reference = referenceSheet();
  if (event.key === '+' || event.key === '=') setManualScale(effectiveScale(reference) * STEP);
  else if (event.key === '-') setManualScale(effectiveScale(reference) / STEP);
  else if (event.key === '0') {
    state.mode = 'fit';
    layout();
  } else if (event.key === 'Escape' && state.maxId !== null) {
    const maxed = sheets.find((sheet) => sheet.id === state.maxId);
    if (maxed) toggleMax(maxed);
  }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, 120);
});

/* ── شروع: دو شیت کپی‌شده از فاکتور فعلی ── */
applySheetTheme(currentThemeIsLight());

if (window.opener) {
  // مقادیر فاکتور فعلی را از پنجرهٔ اصلی می‌گیریم تا هر دو شیت کپی آن باشند
  try {
    window.opener.postMessage({ type: 'camac-sheet-source-request' }, '*');
  } catch (error) {
    /* دسترسی به opener نبود؛ شیت‌ها خالی می‌مانند */
  }
}

createSheet();
createSheet();

requestAnimationFrame(() => layout());
window.addEventListener('load', () => layout());
