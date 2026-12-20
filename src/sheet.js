/* ===== ?v=235 — منطق صفحهٔ «کپی شیت» =====
   چهار تب برنامه هم‌زمان در چهار iframe مستقل؛ هر iframe نمونهٔ جداگانهٔ برنامه است،
   پس محاسبات و ورودی‌های هر صفحه کاملاً مستقل از بقیه است.
   بزرگ‌نمایی: هر صفحه روی یک «بوم» با عرض/ارتفاع مجازی رندر و با transform مقیاس می‌شود. */

const PANES = [
  { tab: 'invoice', title: 'پیش‌فاکتور', icon: 'ri-file-text-line' },
  { tab: 'bom', title: 'جدول قیمت‌ها', icon: 'ri-price-tag-3-line' },
  { tab: 'settings', title: 'تنظیمات و قیمت‌ها', icon: 'ri-settings-3-line' },
  { tab: 'archive', title: 'بایگانی', icon: 'ri-archive-line' }
];

// اندازهٔ مجازی هر «برگه»: در این عرض/ارتفاع رندر می‌شود و بعد مقیاس می‌خورد
const VW = 1400;
const VH = 920;
const MIN_SCALE = 0.08;
const MAX_SCALE = 2;
const STEP = 1.15;

const grid = document.getElementById('sheet-grid');
const zoomLabel = document.getElementById('sheet-zoom-label');
const fitBtn = document.getElementById('sheet-fit');
const themeBtn = document.getElementById('sheet-theme');
const themeIcon = document.getElementById('sheet-theme-icon');

const state = {
  mode: 'fit', // 'fit' | 'manual'
  scale: 0.5,
  maxIndex: null
};

const panes = [];

function buildPane(config, index) {
  const section = document.createElement('section');
  section.className = 'sheet-pane';
  section.dataset.tab = config.tab;

  const head = document.createElement('div');
  head.className = 'sheet-pane-head';
  head.title = 'برای بزرگ‌نمایی این صفحه کلیک کنید';
  head.innerHTML = `
    <span class="sheet-pane-title"><i class="${config.icon}"></i>${config.title}</span>
    <span class="sheet-pane-actions">
      <button type="button" data-act="reload" title="بارگذاری مجدد این صفحه"><i class="ri-refresh-line"></i></button>
      <button type="button" data-act="max" title="بزرگ‌نمایی این صفحه"><i class="ri-fullscreen-line"></i></button>
    </span>
  `;

  const viewport = document.createElement('div');
  viewport.className = 'sheet-viewport';

  const stage = document.createElement('div');
  stage.className = 'sheet-stage';

  const canvas = document.createElement('div');
  canvas.className = 'sheet-canvas';
  canvas.style.width = `${VW}px`;
  canvas.style.height = `${VH}px`;

  const loading = document.createElement('div');
  loading.className = 'sheet-loading';
  loading.innerHTML = '<i class="ri-loader-4-line"></i><span>در حال آماده‌سازی…</span>';

  viewport.appendChild(stage);
  stage.appendChild(canvas);
  viewport.appendChild(loading);
  section.append(head, viewport);
  grid.appendChild(section);

  const pane = { config, index, section, head, viewport, stage, canvas, loading, iframe: null };
  panes.push(pane);
  return pane;
}

function createIframe(pane) {
  if (pane.iframe) return;
  const iframe = document.createElement('iframe');
  iframe.title = pane.config.title;
  iframe.setAttribute('scrolling', 'yes');
  iframe.src = `./index.html?sheet=1&tab=${encodeURIComponent(pane.config.tab)}`;
  iframe.addEventListener('load', () => {
    pane.loading.style.display = 'none';
    sendThemeTo(iframe);
  });
  pane.canvas.appendChild(iframe);
  pane.iframe = iframe;
}

/* ── تم ── */
function currentThemeIsLight() {
  return localStorage.getItem('camac_theme') !== 'dark';
}

function applySheetTheme(isLight, { broadcast = true } = {}) {
  document.documentElement.classList.toggle('light-mode', isLight);
  document.body.classList.toggle('light-mode', isLight);
  document.body.classList.toggle('dark-sheet', !isLight);
  if (themeIcon) themeIcon.className = isLight ? 'ri-moon-line' : 'ri-sun-line';
  if (broadcast) {
    panes.forEach((pane) => sendThemeTo(pane.iframe));
  }
}

function sendThemeTo(iframe) {
  if (!iframe || !iframe.contentWindow) return;
  try {
    iframe.contentWindow.postMessage({ type: 'camac-theme', light: currentThemeIsLight() }, '*');
  } catch (err) {
    /* iframe هنوز آماده نیست؛ در رویداد load دوباره فرستاده می‌شود */
  }
}

/* ── مقیاس ── */
function fitScale(pane) {
  const w = pane.viewport.clientWidth;
  const h = pane.viewport.clientHeight;
  if (!w || !h) return 0.2;
  return Math.min(w / VW, h / VH);
}

function effectiveScale(pane) {
  if (state.mode === 'fit') return fitScale(pane);
  return state.scale;
}

function applyScale(pane, k) {
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, k));
  pane.stage.style.width = `${Math.round(VW * scale)}px`;
  pane.stage.style.height = `${Math.round(VH * scale)}px`;
  pane.canvas.style.transform = `scale(${scale})`;
  pane.scale = scale;
}

function layout() {
  const visible = panes.filter((pane) => pane.section.offsetParent !== null);
  visible.forEach((pane) => applyScale(pane, effectiveScale(pane)));

  const reference = visible[0] || panes[0];
  if (reference && zoomLabel) {
    const percent = Math.round(((reference.scale ?? effectiveScale(reference)) || 0) * 100);
    zoomLabel.textContent = `٪${percent.toLocaleString('fa-IR')}`;
  }
  fitBtn?.classList.toggle('is-active', state.mode === 'fit');
}

function setManualScale(next) {
  const reference = panes.find((pane) => pane.section.offsetParent !== null) || panes[0];
  const base = state.mode === 'fit' ? fitScale(reference) : state.scale;
  state.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, next ?? base));
  state.mode = 'manual';
  layout();
}

/* ── بزرگ‌نمایی یک صفحه ── */
function toggleMax(pane) {
  const isMax = state.maxIndex === pane.index;
  state.maxIndex = isMax ? null : pane.index;
  panes.forEach((p) => p.section.classList.toggle('is-max', !isMax && p.index === pane.index));
  grid.classList.toggle('has-max', !isMax);
  pane.section.querySelector('[data-act="max"] i').className = !isMax
    ? 'ri-fullscreen-exit-line'
    : 'ri-fullscreen-line';
  panes.forEach((p) => {
    if (p !== pane) p.section.querySelector('[data-act="max"] i').className = 'ri-fullscreen-line';
  });
  requestAnimationFrame(() => {
    layout();
    pane.viewport.scrollTop = 0;
    pane.viewport.scrollLeft = 0;
  });
}

/* ── ساخت اولیه ── */
PANES.forEach((config, index) => buildPane(config, index));

// iframeها با فاصله ساخته می‌شوند تا صفحه سریع باز شود
panes.forEach((pane, index) => {
  setTimeout(() => createIframe(pane), index * 160);
});

applySheetTheme(currentThemeIsLight(), { broadcast: false });

/* ── رویدادها ── */
document.getElementById('sheet-back')?.addEventListener('click', () => {
  // اگر از برنامه در تب جدید باز شده، همان تب بسته می‌شود؛ وگرنه به برنامه برمی‌گردیم
  if (window.opener) {
    window.close();
    return;
  }
  location.href = './index.html';
});

document.getElementById('sheet-zoom-in')?.addEventListener('click', () => {
  const reference = panes.find((pane) => pane.section.offsetParent !== null) || panes[0];
  setManualScale(effectiveScale(reference) * STEP);
});

document.getElementById('sheet-zoom-out')?.addEventListener('click', () => {
  const reference = panes.find((pane) => pane.section.offsetParent !== null) || panes[0];
  setManualScale(effectiveScale(reference) / STEP);
});

zoomLabel?.addEventListener('click', () => setManualScale(1));

fitBtn?.addEventListener('click', () => {
  state.mode = 'fit';
  layout();
});

document.getElementById('sheet-reload')?.addEventListener('click', () => {
  const ok = window.confirm('همهٔ چهار صفحه دوباره بارگذاری شوند؟ محاسباتِ نیمه‌کارهٔ داخل آن‌ها پاک می‌شود.');
  if (!ok) return;
  panes.forEach((pane) => {
    pane.loading.style.display = '';
    if (pane.iframe) {
      pane.iframe.src = `./index.html?sheet=1&tab=${encodeURIComponent(pane.config.tab)}&r=${Date.now()}`;
    } else {
      createIframe(pane);
    }
  });
});

themeBtn?.addEventListener('click', () => {
  const nextLight = !currentThemeIsLight();
  localStorage.setItem('camac_theme', nextLight ? 'light' : 'dark');
  applySheetTheme(nextLight);
});

panes.forEach((pane) => {
  pane.head.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-act]');
    if (!btn) return;
    if (btn.dataset.act === 'max') {
      toggleMax(pane);
      return;
    }
    if (btn.dataset.act === 'reload') {
      pane.loading.style.display = '';
      if (pane.iframe) {
        pane.iframe.src = `./index.html?sheet=1&tab=${encodeURIComponent(pane.config.tab)}&r=${Date.now()}`;
      } else {
        createIframe(pane);
      }
    }
  });

  // کلیک روی سربرگ هر صفحه (غیر از دکمه‌ها) = بزرگ/کوچک کردن همان صفحه
  pane.head.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    toggleMax(pane);
  });

  // دوبار کلیک روی بدنهٔ هر صفحه = بزرگ/کوچک کردن همان صفحه
  pane.viewport.addEventListener('dblclick', (event) => {
    if (event.target.closest('iframe')) return; // کلیک داخل iframe به این‌جا نمی‌رسد
    toggleMax(pane);
  });
});

// Ctrl + چرخ ماوس = بزرگ‌نمایی
grid.addEventListener(
  'wheel',
  (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const reference = panes.find((pane) => pane.section.offsetParent !== null) || panes[0];
    setManualScale(effectiveScale(reference) * (event.deltaY < 0 ? STEP : 1 / STEP));
  },
  { passive: false }
);

window.addEventListener('keydown', (event) => {
  const reference = panes.find((pane) => pane.section.offsetParent !== null) || panes[0];
  if (event.key === '+' || event.key === '=') {
    setManualScale(effectiveScale(reference) * STEP);
  } else if (event.key === '-') {
    setManualScale(effectiveScale(reference) / STEP);
  } else if (event.key === '0') {
    state.mode = 'fit';
    layout();
  } else if (event.key === 'Escape' && state.maxIndex !== null) {
    toggleMax(panes[state.maxIndex]);
  }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, 120);
});

// بعد از چیده‌شدن اینترنت‌ها، فیت اولیه انجام شود
requestAnimationFrame(() => layout());
window.addEventListener('load', () => layout());
