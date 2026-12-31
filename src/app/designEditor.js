/**
 * ویرایشگر چیدمان پیش‌فاکتور — «مینی‌فوتوشاپ» برای قالب‌های PSD
 *
 * چرا این ماژول؟ کارفرما قبلاً پیش‌فاکتورها را در فتوشاپ می‌زد: لایه‌ها را
 * می‌دید، متن را جابه‌جا می‌کرد، اندازه و فونت عوض می‌کرد. اینجا همان حس با
 * سه تفاوت مهم ساخته می‌شود:
 *   ۱) پایه‌اش همان سند خودکارِ فرم است؛ لایه‌ها از قبل با دادهٔ واقعی پر شده‌اند،
 *   ۲) خروجی همچنان **PDF متنی و وکتور** است (نه اسکرین‌شات)،
 *   ۳) هر ویرایش یک patch کوچک روی شناسهٔ لایه است و کنار خود پیش‌فاکتور
 *      ذخیره می‌شود (نه روی قالب اصلی).
 *
 * ساختار: پنل لایه‌ها (راست) + بوم در iframe (وسط) + پنل ویژگی‌ها (چپ).
 * بوم در iframe است تا استایل‌های برنامه روی سند چاپی اثر نگذارد؛ همان
 * HTML‌ای که به چاپ می‌رود، اینجا هم نمایش داده می‌شود ⇒ آنچه می‌بینید همان
 * چیزی است که چاپ می‌شود.
 */

import {
  buildInvoiceHtml,
  invoiceToPsdData,
  LAYERS_BASE,
  TEMPLATES_BASE,
  ASSET_ROOT
} from '../pdf/psd/exportPdf.js';
import { buildDocument } from '../pdf/psd/document.js';
import { fitWrappedText, WEIGHT_FILES } from '../pdf/psd/renderer.js';
import {
  normalizeEdits,
  withLayerEdit,
  withLayerReset,
  withPageReset,
  withAllReset,
  editsForPage,
  layerEdit,
  editCount,
  hasEdits,
  cloneEdits
} from '../pdf/psd/edits.js';

const TEMPLATE_IDS = ['0', '1', '2', '3', '4', '5', '6', '7', '10'];

const PAGE_TITLES = {
  '0': 'جلد',
  '1': 'مشخصات پروژه',
  '2': 'مشخصات فنی ۱',
  '3': 'مشخصات فنی ۲',
  '4': 'مشخصات فنی ۳',
  '5': 'شستی و پنل',
  '6': 'مدل کابین',
  '7': 'خدمات و قیمت',
  plan: 'نقشه',
  '10': 'درباره ما',
  end: 'پایانی'
};

const WEIGHT_LABELS = {
  100: 'نازک (Thin)',
  200: 'فوق‌نازک (UltraLight)',
  300: 'سبک (Light)',
  400: 'معمولی (Regular)',
  500: 'متوسط (Medium)',
  600: 'نیمه‌ضخیم (DemiBold)',
  700: 'ضخیم (Bold)',
  800: 'فوق‌ضخیم (ExtraBold)',
  900: 'سیاه (Black)'
};

/* ─────────────────────────── استایل رابط (خارج از iframe) ─────────────────────────── */

const EDITOR_CSS = `
#pf-editor, #pf-editor * { box-sizing: border-box; }
#pf-editor {
  position: fixed; inset: 0; z-index: 2147483000;
  display: flex; flex-direction: column;
  background: #1b1b1b; color: #e8e8e8;
  font-family: IRANSansX, Tahoma, sans-serif; font-size: 13px;
  direction: rtl; overscroll-behavior: contain;
}
#pf-editor .pf-top {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 8px 12px; background: #232323; border-bottom: 1px solid #3a3a3a;
  min-height: 52px;
}
#pf-editor .pf-title { font-weight: 700; font-size: 14px; color: #facc15; white-space: nowrap }
#pf-editor .pf-title small { color: #9a9a9a; font-weight: 400; font-size: 11px; margin-inline-start: 6px }
#pf-editor .pf-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-inline-start: auto }
#pf-editor button {
  font: inherit; font-size: 12px; color: #e8e8e8; background: #333; border: 1px solid #4a4a4a;
  border-radius: 6px; padding: 6px 10px; cursor: pointer; line-height: 1; white-space: nowrap;
}
#pf-editor button:hover { background: #3f3f3f }
#pf-editor button:disabled { opacity: .4; cursor: default }
#pf-editor button.pf-primary { background: #facc15; border-color: #facc15; color: #1b1b1b; font-weight: 700 }
#pf-editor button.pf-primary:hover { background: #ffd84d }
#pf-editor button.pf-ghost { background: transparent }
#pf-editor button.pf-on { background: #facc15; color: #1b1b1b; border-color: #facc15; font-weight: 700 }
#pf-editor .pf-sep { width: 1px; height: 20px; background: #3f3f3f }
#pf-editor .pf-zoom { min-width: 48px; text-align: center; color: #bbb; font-size: 12px }

#pf-editor .pf-body { flex: 1; display: flex; min-height: 0 }
#pf-editor .pf-side { width: 268px; background: #232323; display: flex; flex-direction: column; min-height: 0 }
#pf-editor .pf-right { border-inline-start: 1px solid #3a3a3a }
#pf-editor .pf-left { border-inline-end: 1px solid #3a3a3a; width: 288px }
#pf-editor .pf-side-head {
  padding: 8px 10px; font-size: 12px; font-weight: 700; color: #cfcfcf;
  border-bottom: 1px solid #3a3a3a; display: flex; align-items: center; gap: 6px;
  justify-content: space-between; background: #262626;
}
#pf-editor .pf-pages { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px; border-bottom: 1px solid #333 }
#pf-editor .pf-chip {
  font-size: 11px; padding: 4px 7px; border-radius: 5px; background: #2f2f2f;
  border: 1px solid #3d3d3d; cursor: pointer; color: #ccc;
}
#pf-editor .pf-chip[data-active="1"] { background: #facc15; border-color: #facc15; color: #1b1b1b; font-weight: 700 }
#pf-editor .pf-chip[data-dirty="1"]::after { content: "•"; margin-inline-start: 3px; color: #f87171 }
#pf-editor .pf-chip[data-active="1"][data-dirty="1"]::after { color: #7c2d12 }

#pf-editor .pf-search {
  margin: 8px; padding: 6px 8px; border-radius: 6px; border: 1px solid #3d3d3d;
  background: #1e1e1e; color: #eee; font: inherit; font-size: 12px;
}
#pf-editor .pf-layers { flex: 1; overflow: auto; padding-bottom: 12px }
#pf-editor .pf-layer {
  display: flex; align-items: center; gap: 6px; padding: 4px 8px; cursor: pointer;
  border-bottom: 1px solid #2a2a2a; user-select: none;
}
#pf-editor .pf-layer:hover { background: #2e2e2e }
#pf-editor .pf-layer[data-selected="1"] { background: #3b3b1f; box-shadow: inset 2px 0 0 #facc15 }
#pf-editor .pf-eye {
  width: 18px; height: 18px; flex: 0 0 18px; border-radius: 4px; border: 1px solid #4a4a4a;
  background: #303030; display: grid; place-items: center; font-size: 10px; color: #8a8a8a;
}
#pf-editor .pf-eye[data-on="1"] { color: #facc15; border-color: #6b5b12 }
#pf-editor .pf-thumb {
  width: 22px; height: 22px; flex: 0 0 22px; border-radius: 3px; background: #fff;
  object-fit: contain; border: 1px solid #444;
}
#pf-editor .pf-thumb.pf-type-thumb { display: grid; place-items: center; background: #3a3a3a; color: #facc15; font-weight: 700; font-size: 12px }
#pf-editor .pf-lname { flex: 1; font-size: 12px; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
#pf-editor .pf-layer[data-hidden="1"] .pf-lname { color: #777; text-decoration: line-through }
#pf-editor .pf-dot { width: 6px; height: 6px; border-radius: 50%; background: #f87171; flex: 0 0 6px }
#pf-editor .pf-group { background: #262626; font-weight: 700; color: #b9b9b9 }
#pf-editor .pf-empty { padding: 16px 12px; color: #888; font-size: 12px; line-height: 1.7 }

#pf-editor .pf-stage { flex: 1; min-width: 0; position: relative; background: #171717 }
#pf-editor .pf-stage iframe { width: 100%; height: 100%; border: 0; display: block; background: #2f2f2f }
#pf-editor .pf-hint {
  position: absolute; inset-inline-start: 12px; bottom: 12px; max-width: 60%;
  background: rgba(0,0,0,.72); color: #e8e8e8; border: 1px solid #3d3d3d;
  border-radius: 8px; padding: 7px 10px; font-size: 11.5px; line-height: 1.7; pointer-events: none;
}
#pf-editor .pf-hint b { color: #facc15 }

#pf-editor .pf-props { flex: 1; overflow: auto; padding: 10px }
#pf-editor .pf-field { margin-bottom: 10px }
#pf-editor .pf-field > label { display: block; font-size: 11px; color: #9a9a9a; margin-bottom: 4px }
#pf-editor .pf-field input[type="text"], #pf-editor .pf-field input[type="number"],
#pf-editor .pf-field select, #pf-editor .pf-field textarea {
  width: 100%; background: #1e1e1e; border: 1px solid #3d3d3d; color: #eee;
  border-radius: 6px; padding: 6px 8px; font: inherit; font-size: 12px;
}
#pf-editor .pf-field textarea { min-height: 56px; resize: vertical }
#pf-editor .pf-field input[type="color"] { width: 44px; height: 30px; padding: 0; border: 1px solid #3d3d3d; border-radius: 6px; background: #1e1e1e }
#pf-editor .pf-row { display: flex; gap: 8px; align-items: center }
#pf-editor .pf-row > * { flex: 1; min-width: 0 }
#pf-editor .pf-row.pf-fixed > button { flex: 0 0 auto }
#pf-editor .pf-row.pf-fixed > input { flex: 1 1 auto; width: auto; min-width: 48px }
#pf-editor .pf-props input, #pf-editor .pf-props select, #pf-editor .pf-props textarea { max-width: 100% }
#pf-editor .pf-seg { display: flex; gap: 4px }
#pf-editor .pf-seg button { flex: 1; padding: 6px 0; font-size: 11px }
#pf-editor .pf-props-head {
  font-size: 12px; font-weight: 700; color: #facc15; margin: 2px 0 10px;
  display: flex; align-items: center; gap: 6px; justify-content: space-between;
}
#pf-editor .pf-props-head button { font-size: 11px; padding: 4px 8px; background: #3a3a3a }
#pf-editor .pf-path { font-size: 10.5px; color: #7d7d7d; margin-top: 2px; word-break: break-all }
#pf-editor .pf-note { font-size: 11px; color: #8a8a8a; line-height: 1.7 }
#pf-editor .pf-status {
  padding: 6px 12px; background: #232323; border-top: 1px solid #3a3a3a;
  font-size: 11.5px; color: #9a9a9a; display: flex; gap: 12px; align-items: center; min-height: 30px;
}
#pf-editor .pf-status .pf-ok { color: #86efac }
#pf-editor .pf-status .pf-warn { color: #fca5a5 }
#pf-editor .pf-mobile-tools { display: none }

@media (max-width: 900px) {
  #pf-editor .pf-mobile-tools { display: flex; gap: 6px }
  #pf-editor .pf-side {
    position: absolute; top: 94px; bottom: 30px; width: min(88vw, 320px); z-index: 5;
    box-shadow: 0 10px 40px rgba(0,0,0,.6); display: none;
  }
  #pf-editor .pf-side[data-open="1"] { display: flex }
  #pf-editor .pf-right { inset-inline-start: 0 }
  #pf-editor .pf-left { inset-inline-end: 0; width: min(88vw, 330px) }
  #pf-editor .pf-body { position: relative }
  #pf-editor .pf-hint { display: none }
  #pf-editor .pf-title { font-size: 12px }
}
`;

/* ─────────────────────────── استایل درون iframe ─────────────────────────── */

const FRAME_CSS = `
html, body { background: #2f2f2f !important; }
body { padding: 20px 0 40px; position: relative; }
.psd-page {
  margin: 0 auto 22px !important;
  box-shadow: 0 10px 34px rgba(0,0,0,.55);
  cursor: default;
}
.psd-page.pf-active-page { outline: 2px solid rgba(250,204,21,.55); outline-offset: 2px }
[data-layer-id] { cursor: move; }
#pf-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 99999; }
#pf-overlay .pf-box { position: absolute; border: 1.5px solid #facc15; pointer-events: none; }
#pf-overlay .pf-box[data-center="1"] { border-style: dashed }
#pf-overlay .pf-tag {
  position: absolute; top: -20px; inset-inline-end: 0; background: #facc15; color: #1b1b1b;
  font: 700 10.5px/18px IRANSansX, Tahoma, sans-serif; padding: 0 6px; border-radius: 3px;
  white-space: nowrap; direction: rtl;
}
#pf-overlay .pf-handle {
  position: absolute; width: 11px; height: 11px; margin: -6px; background: #fff;
  border: 1.5px solid #facc15; border-radius: 2px; pointer-events: auto; cursor: nwse-resize;
}
#pf-overlay .pf-handle[data-h="n"], #pf-overlay .pf-handle[data-h="s"] { cursor: ns-resize }
#pf-overlay .pf-handle[data-h="e"], #pf-overlay .pf-handle[data-h="w"] { cursor: ew-resize }
#pf-overlay .pf-hover { position: absolute; border: 1px dashed rgba(250,204,21,.75); pointer-events: none }
#pf-overlay .pf-guide { position: absolute; background: #38bdf8; opacity: .9 }
#pf-overlay .pf-guide.pf-v { width: 1px; top: 0; bottom: 0 }
#pf-overlay .pf-guide.pf-h { height: 1px; left: 0; right: 0 }
`;

/* ─────────────────────────── ابزارهای کوچک ─────────────────────────── */

function el(tag, attrs = {}, html = '') {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  if (html) node.innerHTML = html;
  return node;
}

const faNum = (value) => String(value ?? '').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

function walkLayers(nodes, depth = 0, out = []) {
  // در فتوشاپ بالاترین لایه اول فهرست می‌شود؛ در JSON برعکس (از پایین) ذخیره شده.
  const list = [...(nodes || [])].reverse();
  for (const node of list) {
    out.push({ node, depth });
    if (node.children && node.children.length) walkLayers(node.children, depth + 1, out);
  }
  return out;
}

function leafIdsOf(node, out = []) {
  if (!node) return out;
  if (node.children && node.children.length) {
    for (const child of node.children) leafIdsOf(child, out);
  } else if (node.id) {
    out.push(node.id);
  }
  return out;
}

/* ─────────────────────────── ویرایشگر ─────────────────────────── */

/**
 * @param {object} options
 *   invoice   پیش‌فاکتور (شکل ورودی printInvoicePdf)
 *   edits     ویرایش‌های موجود (پیش‌فرض: invoice.layoutEdits)
 *   onSave    (edits) => void      ذخیرهٔ patch در خود پیش‌فاکتور
 *   onPrint   (edits) => Promise   چاپ PDF با ویرایش‌های جاری
 *   onClose   () => void
 */
export async function openDesignEditor(options = {}) {
  const invoice = options.invoice || {};
  const onSave = options.onSave || (() => {});
  const onPrint = options.onPrint || null;
  const onClose = options.onClose || (() => {});

  let edits = normalizeEdits(options.edits !== undefined ? options.edits : invoice.layoutEdits || {});
  const history = [cloneEdits(edits)];
  let historyIndex = 0;

  const data = invoiceToPsdData(invoice);
  const templates = {};
  for (const id of TEMPLATE_IDS) {
    const res = await fetch(`${TEMPLATES_BASE}/${id}.json`);
    if (res.ok) templates[id] = await res.json();
  }

  /* ── وضعیت رابط ── */
  let pageIds = [];
  let currentPage = null;
  let selection = null; // { pageId, layerId, kind, node }
  let zoom = 0;
  let zoomMode = 'fit';
  let busy = false;
  let search = '';

  /* ── DOM رابط ── */
  const style = el('style', {}, EDITOR_CSS);
  const root = el('div', { id: 'pf-editor', dir: 'rtl' });
  root.appendChild(
    el(
      'div',
      { class: 'pf-top' },
      `<div class="pf-title">ویرایشگر چیدمان<small>پیش‌فاکتور — خروجی PDF</small></div>
       <div class="pf-actions">
         <button data-act="undo" title="واگرد (Ctrl+Z)">↶ واگرد</button>
         <button data-act="redo" title="ازنو (Ctrl+Shift+Z)">↷ ازنو</button>
         <span class="pf-sep"></span>
         <button data-act="zoom-out" title="کوچک‌نمایی">−</button>
         <span class="pf-zoom" data-role="zoom">…</span>
         <button data-act="zoom-in" title="بزرگ‌نمایی">+</button>
         <button data-act="zoom-fit">جا دادن</button>
         <span class="pf-sep"></span>
         <button data-act="reset-page" title="بازگرداندن این صفحه به چیدمان خودکار">بازنشانی صفحه</button>
         <button data-act="reset-all" title="حذف همهٔ ویرایش‌ها">پاک‌کردن همه</button>
         <span class="pf-sep"></span>
         <button data-act="save" class="pf-primary">ذخیره</button>
         ${onPrint ? '<button data-act="print" class="pf-primary">PDF</button>' : ''}
         <button data-act="close" class="pf-ghost">بستن</button>
         <div class="pf-mobile-tools">
           <button data-act="toggle-layers">لایه‌ها</button>
           <button data-act="toggle-props">تنظیمات</button>
         </div>
       </div>`
    )
  );
  root.appendChild(
    el(
      'div',
      { class: 'pf-body' },
      `<aside class="pf-side pf-right" data-role="layers-panel" data-open="0">
         <div class="pf-side-head"><span>لایه‌ها</span><span data-role="page-name"></span></div>
         <div class="pf-pages" data-role="pages"></div>
         <input class="pf-search" data-role="search" placeholder="جستجوی لایه…" />
         <div class="pf-layers" data-role="layers"></div>
       </aside>
       <main class="pf-stage" data-role="stage">
         <iframe data-role="frame" title="پیش‌نمایش چیدمان"></iframe>
         <div class="pf-hint" data-role="hint"></div>
       </main>
       <aside class="pf-side pf-left" data-role="props-panel" data-open="0">
         <div class="pf-side-head"><span>تنظیمات</span></div>
         <div class="pf-props" data-role="props"></div>
       </aside>`
    )
  );
  root.appendChild(el('div', { class: 'pf-status', 'data-role': 'status' }));
  document.head.appendChild(style);
  document.body.appendChild(root);

  const $ = (role) => root.querySelector(`[data-role="${role}"]`);
  const frame = $('frame');
  const props = $('props');
  const layersBox = $('layers');
  const pagesBox = $('pages');
  const statusBar = $('status');
  const zoomLabel = $('zoom');

  function status(message, kind = '') {
    statusBar.innerHTML = `<span class="${kind === 'ok' ? 'pf-ok' : kind === 'warn' ? 'pf-warn' : ''}">${message}</span>`;
  }

  /* ── iframe: نوشتن سند ── */
  status('در حال ساخت صفحات از قالب‌های PSD…');
  let doc;
  try {
    doc = await buildInvoiceHtml(invoice, { edits });
  } catch (error) {
    root.remove();
    style.remove();
    throw error;
  }
  const html = doc.html.replace('</head>', `<style>${FRAME_CSS}</style></head>`);

  await new Promise((resolve) => {
    if (frame.dataset.loaded === '1') return resolve();
    frame.addEventListener('load', () => resolve(), { once: true });
    frame.srcdoc = html;
  });

  const fdoc = () => frame.contentDocument || frame.contentWindow.document;
  let overlay = null;
  let hoverBox = null;

  async function waitReady() {
    const d = fdoc();
    if (d.fonts && d.fonts.ready) await d.fonts.ready;
    await Promise.all(
      [...d.images].map((img) => (img.complete ? null : new Promise((r) => {
        img.onload = r;
        img.onerror = r;
      })))
    );
    try {
      fitWrappedText(d, doc.warnings || []);
    } catch (error) {
      /* بی‌صدا */
    }
  }

  function setupFrameChrome() {
    const d = fdoc();
    pageIds = [...d.querySelectorAll('.psd-page')].map((p) => p.dataset.template);
    if (!overlay || !overlay.isConnected) {
      overlay = d.createElement('div');
      overlay.id = 'pf-overlay';
      d.body.appendChild(overlay);
      hoverBox = d.createElement('div');
      hoverBox.className = 'pf-hover';
      hoverBox.style.display = 'none';
      overlay.appendChild(hoverBox);
    }
    applyZoom();
    bindFrameEvents();
    if (!currentPage || !pageIds.includes(currentPage)) currentPage = pageIds[0];
    markActivePage();
  }

  /* ── زوم ── */
  function frameInnerWidth() {
    const d = fdoc();
    const page = d.querySelector('.psd-page');
    if (!page) return 800;
    // عرض کاغذ در پیکسل CSS بدون زوم
    const base = page.getBoundingClientRect().width / (zoom || 1);
    return base || 800;
  }

  function applyZoom() {
    const d = fdoc();
    const pages = [...d.querySelectorAll('.psd-page')];
    if (!pages.length) return;
    const stageWidth = Math.max(240, frame.clientWidth - 48);
    const stageHeight = Math.max(240, frame.clientHeight - 64);
    const first = pages[0].getBoundingClientRect();
    const baseWidth = first.width / (zoom || 1) || 700;
    const baseHeight = first.height / (zoom || 1) || 990;
    if (zoomMode === 'fit') {
      // مثل «Fit on screen» فتوشاپ: کل یک صفحه دیده شود
      zoom = Math.max(0.12, Math.min(stageWidth / baseWidth, stageHeight / baseHeight));
    }
    pages.forEach((page) => {
      page.style.zoom = zoom;
    });
    zoomLabel.textContent = `${faNum(Math.round((zoom || 1) * 100))}٪`;
    updateOverlay();
  }

  function markActivePage() {
    const d = fdoc();
    d.querySelectorAll('.psd-page').forEach((page) => {
      page.classList.toggle('pf-active-page', page.dataset.template === currentPage);
    });
    const pageEl = pageElOf(currentPage);
    if (pageEl && zoomMode === 'fit') {
      // اطمینان از اینکه صفحهٔ فعال دیده می‌شود (فقط وقتی صفحه عوض شده)
      const rect = pageEl.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      const viewTop = rect.top - frameRect.top;
      if (viewTop < -40 || viewTop > frameRect.height * 0.6) {
        frame.contentWindow.scrollTo({ top: pageEl.offsetTop - 12, behavior: 'smooth' });
      }
    }
  }

  const pageElOf = (pageId) => fdoc().querySelector(`.psd-page[data-template="${pageId}"]`);

  /**
   * پیمایش به یک عنصر درون iframe.
   * از getBoundingClientRect استفاده می‌کنیم (نه offsetTop) چون صفحات با CSS
   * `zoom` مقیاس می‌شوند و offsetTop با زوم هم‌خوان نیست.
   * topMargin = null ⇒ عنصر در وسط کادر دیده می‌شود.
   */
  function scrollToElement(target, topMargin = 12) {
    if (!target) return;
    const win = frame.contentWindow;
    const frameRect = frame.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    const delta =
      topMargin === null
        ? rect.top - frameRect.top - (frameRect.height - rect.height) / 2
        : rect.top - frameRect.top - topMargin;
    if (Math.abs(delta) > 2) {
      win.scrollBy({ top: delta, behavior: 'auto' });
    }
  }

  function layerElements(pageId, layerId) {
    const pageEl = pageElOf(pageId);
    if (!pageEl) return [];
    return [...pageEl.querySelectorAll(`[data-layer-id="${layerId}"]`)];
  }

  function unionRect(elements) {
    if (!elements.length) return null;
    const bodyRect = fdoc().body.getBoundingClientRect();
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const element of elements) {
      const r = element.getBoundingClientRect();
      left = Math.min(left, r.left);
      top = Math.min(top, r.top);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
    return {
      left: left - bodyRect.left,
      top: top - bodyRect.top,
      width: right - left,
      height: bottom - top
    };
  }

  /** همان unionRect اما در دستگاه viewport (برای ریاضیات درگ/ریسایز). */
  function unionRectClient(elements) {
    if (!elements.length) return null;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const element of elements) {
      const r = element.getBoundingClientRect();
      left = Math.min(left, r.left);
      top = Math.min(top, r.top);
      right = Math.max(right, r.right);
      bottom = Math.max(bottom, r.bottom);
    }
    return { left, top, width: right - left, height: bottom - top };
  }

  /** پیکسل CSS درون iframe به ازای یک پیکسل سند PSD (با زوم جاری). */
  function cssPerDesign(pageId) {
    const template = templates[pageId];
    const pageEl = pageElOf(pageId);
    if (!template || !pageEl) return 1;
    const canvas = pageEl.querySelector('.psd-canvas');
    const width = (canvas || pageEl).getBoundingClientRect().width;
    return width / template.document.widthPx || 1;
  }

  /* ── انتخاب و کادر ── */
  function updateOverlay() {
    if (!overlay) return;
    overlay.querySelectorAll('.pf-box').forEach((box) => box.remove());
    if (!selection) return;
    const elements = layerElements(selection.pageId, selection.layerId);
    const rect = unionRect(elements);
    if (!rect) return;
    const box = fdoc().createElement('div');
    box.className = 'pf-box';
    box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
    const label = fdoc().createElement('div');
    label.className = 'pf-tag';
    label.textContent = `${selection.node.name} — ${faNum(Math.round(rect.width))}×${faNum(Math.round(rect.height))}`;
    box.appendChild(label);
    if (selection.kind === 'type') {
      const canScale = ['nw', 'ne', 'sw', 'se'];
      for (const dir of canScale) {
        const handle = fdoc().createElement('div');
        handle.className = 'pf-handle';
        handle.dataset.h = dir;
        const posX = dir.includes('w') ? 0 : 100;
        const posY = dir.includes('n') ? 0 : 100;
        handle.style.cssText = `left:${posX}%;top:${posY}%`;
        handle.addEventListener('pointerdown', (event) => startResize(event, dir));
        box.appendChild(handle);
      }
    } else {
      for (const dir of ['nw', 'ne', 'sw', 'se']) {
        const handle = fdoc().createElement('div');
        handle.className = 'pf-handle';
        handle.dataset.h = dir;
        handle.style.cssText = `left:${dir.includes('w') ? 0 : 100}%;top:${dir.includes('n') ? 0 : 100}%`;
        handle.addEventListener('pointerdown', (event) => startResize(event, dir));
        box.appendChild(handle);
      }
    }
    overlay.appendChild(box);
  }

  function selectLayer(pageId, layerId) {
    const template = templates[pageId];
    if (!template) return;
    const flat = walkLayers(template.layers);
    const found = flat.find((item) => item.node.id === layerId);
    if (!found) return;
    if (currentPage !== pageId) {
      currentPage = pageId;
      renderPages();
      renderLayers();
      markActivePage();
    }
    selection = { pageId, layerId, node: found.node, kind: found.node.kind };
    renderLayers();
    renderProps();
    updateOverlay();
    const el0 = layerElements(pageId, layerId)[0];
    if (el0) {
      scrollToElement(el0, null);
      updateOverlay();
    }
  }

  function clearSelection() {
    selection = null;
    renderLayers();
    renderProps();
    updateOverlay();
  }

  /* ── تاریخچه ── */
  function pushHistory() {
    history.length = historyIndex + 1;
    history.push(cloneEdits(edits));
    if (history.length > 80) history.shift();
    historyIndex = history.length - 1;
    renderUndo();
  }

  function undo() {
    if (historyIndex <= 0) return;
    historyIndex -= 1;
    edits = cloneEdits(history[historyIndex]);
    rerenderPage(currentPage, { keepSelection: true });
    renderPages();
    renderUndo();
    status('واگرد انجام شد.');
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex += 1;
    edits = cloneEdits(history[historyIndex]);
    rerenderPage(currentPage, { keepSelection: true });
    renderPages();
    renderUndo();
    status('ازنو انجام شد.');
  }

  function renderUndo() {
    root.querySelector('[data-act="undo"]').disabled = historyIndex <= 0;
    root.querySelector('[data-act="redo"]').disabled = historyIndex >= history.length - 1;
  }

  /* ── ویرایش و رندر دوباره ── */
  function commit(pageId, layerId, patch, message) {
    const before = JSON.stringify(edits);
    edits = withLayerEdit(edits, pageId, layerId, patch);
    if (JSON.stringify(edits) === before) return;
    pushHistory();
    rerenderPage(pageId, { keepSelection: true });
    renderPages();
    renderLayers();
    if (message) status(message);
    if (typeof options.onChange === 'function') options.onChange(edits);
  }

  function rerenderPage(pageId, { keepSelection = false } = {}) {
    const template = templates[pageId];
    if (!template) return;
    const oldEl = pageElOf(pageId);
    if (!oldEl) return;
    const result = buildDocument({
      templates: { [pageId]: template },
      data,
      include: [pageId],
      layersBase: LAYERS_BASE,
      fontsCss: '',
      edits,
      staticEndPage: `${ASSET_ROOT}/templates/page_end.png`,
      warnOnly: true
    });
    const newHtml = result.pages[0];
    const tmp = fdoc().createElement('div');
    tmp.innerHTML = newHtml;
    const newEl = tmp.firstElementChild;
    newEl.style.zoom = zoom || 1;
    oldEl.replaceWith(newEl);
    try {
      fitWrappedText(newEl, []);
    } catch (error) {
      /* بی‌صدا */
    }
    if (keepSelection && selection) updateOverlay();
    else updateOverlay();
  }

  /* ── درگ جابه‌جایی ── */
  let drag = null;

  function startDrag(event, pageId, layerId) {
    const elements = layerElements(pageId, layerId);
    if (!elements.length) return;
    const edit = layerEdit(edits, pageId, layerId) || {};
    drag = {
      kind: 'move',
      pageId,
      layerId,
      startX: event.clientX,
      startY: event.clientY,
      baseDx: Number(edit.dx) || 0,
      baseDy: Number(edit.dy) || 0,
      scale: cssPerDesign(pageId),
      elements,
      moved: false,
      alt: event.altKey
    };
    elements.forEach((element) => {
      element.style.willChange = 'translate';
    });
    event.preventDefault();
  }

  function startResize(event, dir) {
    if (!selection) return;
    const edit = layerEdit(edits, selection.pageId, selection.layerId) || {};
    const elements = layerElements(selection.pageId, selection.layerId);
    const rect = unionRectClient(elements);
    if (!rect) return;
    const baseSize =
      selection.kind === 'type'
        ? Number(edit.fontSize) || defaultFontSize(selection.node)
        : Number(edit.scale) || 1;
    drag = {
      kind: selection.kind === 'type' ? 'fontSize' : 'scale',
      dir,
      pageId: selection.pageId,
      layerId: selection.layerId,
      startX: event.clientX,
      startY: event.clientY,
      startW: Math.max(6, rect.width),
      startH: Math.max(6, rect.height),
      baseSize,
      elements,
      moved: false,
      liveValue: null
    };
    event.preventDefault();
    event.stopPropagation();
  }

  /** نسبت تغییر اندازه از حرکت دستگیره (بدون جهش‌های مثلثاتی). */
  function resizeRatio(event) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const signX = drag.dir.includes('w') ? -1 : 1;
    const signY = drag.dir.includes('n') ? -1 : 1;
    const ratios = [];
    if (drag.dir.length === 2) {
      ratios.push((drag.startW + signX * dx * 2) / drag.startW);
      ratios.push((drag.startH + signY * dy * 2) / drag.startH);
    } else if (drag.dir === 'e' || drag.dir === 'w') {
      ratios.push((drag.startW + signX * dx * 2) / drag.startW);
    } else {
      ratios.push((drag.startH + signY * dy * 2) / drag.startH);
    }
    const ratio = Math.max(...ratios);
    return Math.min(8, Math.max(0.05, ratio));
  }

  function defaultFontSize(node) {
    const line = node && node.text && node.text.lines && node.text.lines[0];
    const run = line && line.runs && line.runs[0];
    return Number(run && run.style && run.style.size) || 45;
  }

  function onPointerMove(event) {
    lastPointer = { x: event.clientX, y: event.clientY };
    if (!drag) {
      // پیش‌نمایش لایه زیر نشانگر
      const d = fdoc();
      const target = event.target && event.target.closest ? event.target.closest('[data-layer-id]') : null;
      if (hoverBox) {
        if (target && (!selection || target.dataset.layerId !== selection.layerId)) {
          const rect = unionRect(layerElements(target.closest('.psd-page').dataset.template, target.dataset.layerId));
          if (rect) {
            hoverBox.style.display = 'block';
            hoverBox.style.cssText += `;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
          }
        } else {
          hoverBox.style.display = 'none';
        }
      }
      return;
    }

    const dxCss = event.clientX - drag.startX;
    const dyCss = event.clientY - drag.startY;
    if (Math.abs(dxCss) + Math.abs(dyCss) > 2) drag.moved = true;

    if (drag.kind === 'move') {
      drag.elements.forEach((element) => {
        element.style.translate = `${dxCss}px ${dyCss}px`;
      });
      updateOverlayAfterLiveMove(dxCss, dyCss);
      return;
    }

    if (drag.kind === 'fontSize' || drag.kind === 'scale') {
      if (!drag.elements.length) return;
      const ratio = resizeRatio(event);
      const value = drag.baseSize * ratio;
      drag.liveValue = value;
      drag.elements.forEach((element) => {
        if (drag.kind === 'fontSize') {
          const current = parseFloat(fdoc().defaultView.getComputedStyle(element).fontSize) || 12;
          element.style.fontSize = `${current}px`;
          element.style.scale = `${ratio}`;
        } else {
          element.style.scale = `${ratio}`;
        }
      });
      status(
        drag.kind === 'fontSize'
          ? `اندازهٔ فونت: ${faNum(Math.round(value))} px (سند)`
          : `مقیاس: ${faNum(Math.round(value * 100))}٪`
      );
      return;
    }
  }

  function updateOverlayAfterLiveMove(dxCss, dyCss) {
    if (!overlay || !selection) return;
    const box = overlay.querySelector('.pf-box');
    if (!box) return;
    box.style.translate = `${dxCss}px ${dyCss}px`;
  }

  function onPointerUp(event) {
    if (!drag) return;
    if (event && typeof event.clientX === 'number') {
      lastPointer = { x: event.clientX, y: event.clientY };
    }
    const current = drag;
    drag = null;
    current.elements.forEach((element) => {
      element.style.translate = '';
      element.style.scale = '';
      element.style.willChange = '';
    });
    if (!current.moved) {
      updateOverlay();
      return;
    }
    const dxCss = 0;
    if (current.kind === 'move') {
      const rawDx = (lastPointer ? lastPointer.x : 0) - current.startX;
      const rawDy = (lastPointer ? lastPointer.y : 0) - current.startY;
      const snapped = maybeSnap(current, rawDx / current.scale, rawDy / current.scale);
      commit(
        current.pageId,
        current.layerId,
        {
          dx: Math.round(current.baseDx + snapped.dx),
          dy: Math.round(current.baseDy + snapped.dy)
        },
        `جابه‌جایی: ${faNum(Math.round(snapped.dx))} در ${faNum(Math.round(snapped.dy))} پیکسل سند`
      );
      return;
    }
    if (current.kind === 'fontSize') {
      const value = Math.round((current.liveValue || current.baseSize) * 10) / 10;
      commit(current.pageId, current.layerId, { fontSize: value }, `اندازهٔ فونت: ${faNum(value)}`);
      return;
    }
    if (current.kind === 'scale') {
      const value = Math.round((current.liveValue || current.baseSize) * 100) / 100;
      commit(current.pageId, current.layerId, { scale: value }, `مقیاس: ${faNum(Math.round(value * 100))}٪`);
    }
  }

  let lastPointer = null;

  /** چسبیدن به لبهٔ مرکز صفحه و لبهٔ لایه‌های همسایه (۵ پیکسل سند). */
  function maybeSnap(current, dx, dy) {
    const template = templates[current.pageId];
    if (!template || current.alt) return { dx, dy };
    const tolerance = 6;
    const [x0, y0, x1, y1] = current.node ? current.node.bbox || current.node.bbox : [0, 0, 0, 0];
    const width = template.document.widthPx;
    const center = width / 2;
    const boxCenter = (x0 + x1) / 2 + dx;
    if (Math.abs(boxCenter - center) < tolerance) dx += center - boxCenter;
    return { dx, dy };
  }

  /* ── رویدادهای iframe ── */
  function bindFrameEvents() {
    const d = fdoc();
    if (d.__pfBound) return;
    d.__pfBound = true;

    d.addEventListener('pointerdown', (event) => {
      const hit = event.target && event.target.closest ? event.target.closest('[data-layer-id]') : null;
      if (!hit) {
        clearSelection();
        return;
      }
      const pageEl = hit.closest('.psd-page');
      const pageId = pageEl.dataset.template;
      const layerId = hit.dataset.layerId;
      if (!selection || selection.layerId !== layerId || selection.pageId !== pageId) {
        selectLayer(pageId, layerId);
      }
      startDrag(event, pageId, layerId);
    });

    d.addEventListener('pointermove', onPointerMove);
    d.addEventListener('pointerup', onPointerUp);
    d.addEventListener('pointercancel', onPointerUp);
    d.addEventListener(
      'dblclick',
      (event) => {
        if (!selection) return;
        if (selection.kind === 'type') {
          const field = props.querySelector('[data-field="text"]');
          if (field) {
            field.focus();
            field.select();
            status('متن لایه را در پنل تنظیمات ویرایش کنید.');
          }
        } else {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = 'image/*';
          input.onchange = () => {
            const file = input.files && input.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => commit(selection.pageId, selection.layerId, { image: String(reader.result) }, 'تصویر لایه عوض شد.');
            reader.readAsDataURL(file);
          };
          input.click();
        }
      },
      true
    );

    d.addEventListener('wheel', (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomMode = 'manual';
      zoom = Math.min(2.5, Math.max(0.15, (zoom || 1) * (event.deltaY > 0 ? 0.92 : 1.08)));
      applyZoom();
    }, { passive: false });

    d.addEventListener('keydown', onKeyDown);
    frame.contentWindow.addEventListener('scroll', () => updateOverlay(), { passive: true });
  }

  function onKeyDown(event) {
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    const step = event.shiftKey ? 10 : 1;
    if (event.key === 'Escape') {
      clearSelection();
      return;
    }
    if (!selection) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const edit = layerEdit(edits, selection.pageId, selection.layerId) || {};
      const patch = { dx: Number(edit.dx) || 0, dy: Number(edit.dy) || 0 };
      if (event.key === 'ArrowUp') patch.dy -= step;
      if (event.key === 'ArrowDown') patch.dy += step;
      if (event.key === 'ArrowLeft') patch.dx -= step;
      if (event.key === 'ArrowRight') patch.dx += step;
      commit(selection.pageId, selection.layerId, patch, 'جابه‌جایی با کلید جهت.');
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      commit(selection.pageId, selection.layerId, { hidden: true }, 'لایه پنهان شد.');
      clearSelection();
    }
  }

  /* ── پنل لایه‌ها ── */
  function renderPages() {
    const dirty = new Set(Object.keys(edits.pages || {}));
    pagesBox.innerHTML = '';
    pageIds.forEach((pageId, index) => {
      const chip = el('button', {
        class: 'pf-chip',
        'data-active': pageId === currentPage ? '1' : '0',
        'data-dirty': dirty.has(pageId) ? '1' : '0',
        title: PAGE_TITLES[pageId] || pageId
      });
      chip.textContent = `${faNum(index + 1)}. ${PAGE_TITLES[pageId] || pageId}`;
      chip.onclick = () => {
        currentPage = pageId;
        selection = null;
        renderPages();
        renderLayers();
        renderProps();
        markActivePage();
        const target = pageElOf(pageId);
        scrollToElement(target, 12);
        updateOverlay();
      };
      pagesBox.appendChild(chip);
    });
    $('page-name').textContent = PAGE_TITLES[currentPage] || '';
  }

  function renderLayers() {
    const template = templates[currentPage];
    layersBox.innerHTML = '';
    if (!template) {
      layersBox.appendChild(
        el('div', { class: 'pf-empty' }, 'این صفحه تصویر ثابت است و لایهٔ قابل ویرایش ندارد. برای عکس‌های آپلودی، از خود فرم پیش‌فاکتور استفاده کنید.')
      );
      return;
    }
    const flat = walkLayers(template.layers);
    const pageLayerEdits = editsForPage(edits, currentPage).layers;
    const term = search.trim();

    const rows = flat.filter(({ node }) => {
      if (!term) return true;
      return String(node.name || '').includes(term) || String(node.path || '').includes(term);
    });

    if (!rows.length) {
      layersBox.appendChild(el('div', { class: 'pf-empty' }, 'لایه‌ای با این نام پیدا نشد.'));
      return;
    }

    for (const { node, depth } of rows) {
      const isGroup = node.kind === 'group' || (node.children && node.children.length);
      const edit = node.id ? pageLayerEdits[node.id] : null;
      const ids = isGroup ? leafIdsOf(node) : [node.id];
      const hidden = Boolean(edit && edit.hidden);
      const row = el('div', {
        class: `pf-layer${isGroup ? ' pf-group' : ''}`,
        'data-selected': selection && selection.layerId === node.id && selection.pageId === currentPage ? '1' : '0',
        'data-hidden': hidden ? '1' : '0',
        style: `padding-inline-start:${8 + depth * 12}px`
      });

      const eye = el('button', {
        class: 'pf-eye',
        'data-on': hidden ? '0' : '1',
        title: hidden ? 'نمایش لایه' : 'پنهان‌کردن لایه'
      });
      eye.textContent = hidden ? '○' : '◉';
      eye.onclick = (event) => {
        event.stopPropagation();
        if (isGroup) {
          // گروه: همهٔ برگ‌ها با هم
          const value = !hidden;
          let next = edits;
          for (const id of ids) next = withLayerEdit(next, currentPage, id, { hidden: value });
          const before = JSON.stringify(edits);
          edits = next;
          if (JSON.stringify(edits) !== before) {
            pushHistory();
            rerenderPage(currentPage, { keepSelection: true });
            renderPages();
            renderLayers();
          }
        } else if (edit && edit.hidden) {
          commit(currentPage, node.id, { hidden: null }, 'لایه نمایان شد.');
        } else {
          commit(currentPage, node.id, { hidden: true }, 'لایه پنهان شد.');
        }
      };
      row.appendChild(eye);

      if (node.kind === 'type') {
        row.appendChild(el('div', { class: 'pf-thumb pf-type-thumb' }, 'T'));
      } else if (node.asset || node.order) {
        const img = el('img', {
          class: 'pf-thumb',
          src: `${LAYERS_BASE}/${currentPage}/${node.asset || `o${String(node.order || 0).padStart(3, '0')}.png`}`,
          alt: '',
          loading: 'lazy'
        });
        row.appendChild(img);
      } else {
        row.appendChild(el('div', { class: 'pf-thumb pf-type-thumb' }, '▣'));
      }

      row.appendChild(el('div', { class: 'pf-lname', title: node.path || node.name }, node.name || node.id));
      if (edit) row.appendChild(el('span', { class: 'pf-dot', title: 'ویرایش‌شده' }));

      row.onclick = () => {
        if (isGroup) {
          currentPage = currentPage;
          selection = { pageId: currentPage, layerId: node.id, node, kind: 'group' };
          renderLayers();
          renderProps();
          if (overlay) overlay.querySelectorAll('.pf-box').forEach((b) => b.remove());
          return;
        }
        selectLayer(currentPage, node.id);
      };
      layersBox.appendChild(row);
    }
  }

  /* ── پنل ویژگی‌ها ── */
  function renderProps() {
    props.innerHTML = '';
    if (!selection) {
      props.appendChild(
        el(
          'div',
          {},
          `<div class="pf-props-head">راهنما</div>
           <div class="pf-note">
             • روی هر متن یا تصویر در بوم کلیک کنید تا انتخاب شود.<br/>
             • با کشیدن، جابه‌جا می‌شود؛ کلیدهای جهت برای تنظیم دقیق (Shift = ۱۰).<br/>
             • گوشه‌های کادر: تغییر اندازه (متن = اندازهٔ فونت، تصویر = مقیاس).<br/>
             • دوبار کلیک: ویرایش متن / تعویض تصویر.<br/>
             • Ctrl+Z واگرد، Ctrl+Shift+Z ازنو، Delete = پنهان‌کردن لایه.<br/>
             • چرخ ماوس با Ctrl: زوم.
           </div>`
        )
      );
      const pageInfo = el('div', { class: 'pf-note', style: 'margin-top:12px' });
      pageInfo.textContent = `صفحهٔ «${PAGE_TITLES[currentPage] || currentPage}» — ${faNum(
        Object.keys(editsForPage(edits, currentPage).layers).length
      )} لایهٔ ویرایش‌شده.`;
      props.appendChild(pageInfo);
      return;
    }

    const { pageId, layerId, node, kind } = selection;
    const edit = layerEdit(edits, pageId, layerId) || {};
    const head = el('div', { class: 'pf-props-head' });
    head.appendChild(el('span', { text: node.name || layerId }));
    const resetBtn = el('button', { text: 'بازنشانی لایه' });
    resetBtn.onclick = () => {
      const before = JSON.stringify(edits);
      edits = withLayerReset(edits, pageId, layerId);
      if (JSON.stringify(edits) === before) return;
      pushHistory();
      rerenderPage(pageId, { keepSelection: true });
      renderPages();
      renderLayers();
      renderProps();
      status('لایه به چیدمان اصلی برگشت.');
    };
    head.appendChild(resetBtn);
    props.appendChild(head);
    if (node.path) props.appendChild(el('div', { class: 'pf-path', text: node.path }));

    const field = (label, control, hint) => {
      const wrap = el('div', { class: 'pf-field' });
      wrap.appendChild(el('label', { text: label }));
      wrap.appendChild(control);
      if (hint) wrap.appendChild(el('div', { class: 'pf-note', text: hint }));
      return wrap;
    };

    const numberField = (label, key, { step = 1, min, max, value, suffix = '' }) => {
      const input = el('input', { type: 'number', step, value: value ?? 0 });
      if (min !== undefined) input.min = min;
      if (max !== undefined) input.max = max;
      input.onchange = () => {
        const num = Number(input.value);
        if (!Number.isFinite(num)) return;
        commit(pageId, layerId, { [key]: num }, `${label}: ${faNum(num)}${suffix}`);
      };
      return field(label, (() => {
        const row = el('div', { class: 'pf-row pf-fixed' });
        row.appendChild(input);
        const quick = el('button', { text: 'اصلی' });
        quick.title = 'بازگشت به مقدار طرح';
        quick.onclick = () => {
          commit(pageId, layerId, { [key]: null });
          renderProps();
        };
        row.appendChild(quick);
        return row;
      })());
    };

    if (kind === 'type') {
      const textarea = el('textarea', { 'data-field': 'text' });
      textarea.value = edit.text !== undefined ? edit.text : (layerElements(pageId, layerId)[0]?.textContent || '');
      textarea.onchange = () => commit(pageId, layerId, { text: textarea.value }, 'متن لایه تغییر کرد.');
      props.appendChild(field('متن', textarea, 'تغییر متن، مقدار فرم را برای همین پیش‌فاکتور بازنویسی می‌کند.'));

      const weight = el('select');
      const currentWeight = Number(edit.weight || defaultWeight(node));
      for (const file of WEIGHT_FILES) {
        const option = el('option', { value: file.weight });
        option.textContent = WEIGHT_LABELS[file.weight] || String(file.weight);
        if (file.weight === currentWeight) option.selected = true;
        weight.appendChild(option);
      }
      weight.onchange = () => commit(pageId, layerId, { weight: Number(weight.value) }, 'وزن فونت تغییر کرد.');
      props.appendChild(field('فونت (وزن IRANSansX)', weight));

      const size = el('input', { type: 'number', step: 1, min: 4, max: 600 });
      size.value = Math.round(Number(edit.fontSize || defaultFontSize(node)));
      size.onchange = () => commit(pageId, layerId, { fontSize: Number(size.value) }, `اندازهٔ فونت: ${faNum(size.value)}`);
      props.appendChild(field('اندازه (پیکسل سند)', size));

      const colorRow = el('div', { class: 'pf-row' });
      const color = el('input', { type: 'color' });
      color.value = edit.color || defaultColor(node);
      color.onchange = () => commit(pageId, layerId, { color: color.value }, 'رنگ متن تغییر کرد.');
      colorRow.appendChild(color);
      const white = el('button', { text: 'مشکی' });
      white.onclick = () => commit(pageId, layerId, { color: '#000000' }, 'رنگ سیاه شد.');
      colorRow.appendChild(white);
      props.appendChild(field('رنگ', colorRow));

      const alignRow = el('div', { class: 'pf-seg' });
      for (const [value, label] of [['right', 'راست'], ['center', 'وسط'], ['left', 'چپ']]) {
        const button = el('button', { text: label, class: edit.align === value ? 'pf-on' : '' });
        button.onclick = () => {
          commit(pageId, layerId, { align: value }, `تراز: ${label}`);
          renderProps();
        };
        alignRow.appendChild(button);
      }
      props.appendChild(field('تراز افقی', alignRow));

      const tracking = el('input', { type: 'number', step: 5, min: -200, max: 1000 });
      tracking.value = Math.round(Number(edit.tracking !== undefined ? edit.tracking : defaultTracking(node)));
      tracking.onchange = () => commit(pageId, layerId, { tracking: Number(tracking.value) }, 'فاصلهٔ حروف تغییر کرد.');
      props.appendChild(field('فاصلهٔ حروف (هزارم em)', tracking, 'عددی مثل ۵۰ حروف را بازتر می‌کند؛ منفی جمع‌تر.'));
    }

    if (kind === 'group') {
      props.appendChild(
        el(
          'div',
          { class: 'pf-note', style: 'margin-top:8px' },
          'این یک گروه است؛ برای جابه‌جایی یا ویرایش، یکی از لایه‌های داخل آن را از فهرست انتخاب کنید. با چشمِ گروه می‌توانید همهٔ لایه‌هایش را با هم پنهان/نمایان کنید.'
        )
      );
      return;
    }

    if (kind !== 'type') {
      const opacity = el('input', { type: 'number', step: 0.05, min: 0, max: 1 });
      opacity.value = edit.opacity !== undefined ? edit.opacity : 1;
      opacity.onchange = () => commit(pageId, layerId, { opacity: Number(opacity.value) }, 'شفافیت تغییر کرد.');
      props.appendChild(field('شفافیت (۰ تا ۱)', opacity));

      const scale = el('input', { type: 'number', step: 0.05, min: 0.05, max: 6 });
      scale.value = edit.scale !== undefined ? edit.scale : 1;
      scale.onchange = () => commit(pageId, layerId, { scale: Number(scale.value) }, 'مقیاس تصویر تغییر کرد.');
      props.appendChild(field('مقیاس', scale));

      const fileInput = el('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      const replaceBtn = el('button', { text: 'تعویض تصویر لایه…', class: 'pf-primary' });
      replaceBtn.onclick = () => fileInput.click();
      fileInput.onchange = () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => commit(pageId, layerId, { image: String(reader.result), fit: 'contain' }, 'تصویر لایه عوض شد.');
        reader.readAsDataURL(file);
      };
      props.appendChild(field('تصویر لایه', replaceBtn));
      props.appendChild(fileInput);
      if (edit.image) {
        const revert = el('button', { text: 'بازگشت به تصویر طرح' });
        revert.onclick = () => {
          commit(pageId, layerId, { image: null });
          renderProps();
        };
        props.appendChild(revert);
      }
    }

    // جابه‌جایی عددی برای هر دو نوع
    props.appendChild(numberField('جابه‌جایی افقی (پیکسل سند)', 'dx', { value: Math.round(Number(edit.dx) || 0) }));
    props.appendChild(numberField('جابه‌جایی عمودی (پیکسل سند)', 'dy', { value: Math.round(Number(edit.dy) || 0) }));
  }

  function defaultWeight(node) {
    const line = node && node.text && node.text.lines && node.text.lines[0];
    const run = line && line.runs && line.runs[0];
    const font = run && run.style && run.style.font;
    return 700;
  }

  function defaultColor(node) {
    const line = node && node.text && node.text.lines && node.text.lines[0];
    const run = line && line.runs && line.runs[0];
    const value = (run && run.style && run.style.cssColor) || '#000000';
    return /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  }

  function defaultTracking(node) {
    const line = node && node.text && node.text.lines && node.text.lines[0];
    const run = line && line.runs && line.runs[0];
    return Number(run && run.style && run.style.tracking) || 0;
  }

  /* ── دکمه‌های نوار بالا ── */
  root.querySelector('[data-act="undo"]').onclick = undo;
  root.querySelector('[data-act="redo"]').onclick = redo;
  root.querySelector('[data-act="zoom-in"]').onclick = () => {
    zoomMode = 'manual';
    zoom = Math.min(2.5, (zoom || 1) * 1.12);
    applyZoom();
  };
  root.querySelector('[data-act="zoom-out"]').onclick = () => {
    zoomMode = 'manual';
    zoom = Math.max(0.15, (zoom || 1) / 1.12);
    applyZoom();
  };
  root.querySelector('[data-act="zoom-fit"]').onclick = () => {
    zoomMode = 'fit';
    zoom = 0;
    applyZoom();
  };
  root.querySelector('[data-act="reset-page"]').onclick = () => {
    if (!templates[currentPage]) {
      status('این صفحهٔ تصویری ویرایش لایه‌ای ندارد.', 'warn');
      return;
    }
    if (!confirm(`همهٔ ویرایش‌های صفحهٔ «${PAGE_TITLES[currentPage]}» برداشته شود؟`)) return;
    edits = withPageReset(edits, currentPage);
    pushHistory();
    rerenderPage(currentPage);
    renderPages();
    renderLayers();
    renderProps();
    updateOverlay();
    status('صفحه به چیدمان خودکار برگشت.', 'ok');
  };
  root.querySelector('[data-act="reset-all"]').onclick = () => {
    if (!hasEdits(edits)) {
      status('هیچ ویرایشی وجود ندارد.');
      return;
    }
    if (!confirm('همهٔ ویرایش‌های این پیش‌فاکتور حذف شود؟')) return;
    edits = withAllReset();
    pushHistory();
    pageIds.forEach((id) => templates[id] && rerenderPage(id));
    renderPages();
    renderLayers();
    renderProps();
    updateOverlay();
    status('همهٔ ویرایش‌ها پاک شد.', 'ok');
  };
  root.querySelector('[data-act="save"]').onclick = () => {
    onSave(cloneEdits(edits));
    status('ویرایش‌ها در همین پیش‌فاکتور ذخیره شد.', 'ok');
  };
  const printBtn = root.querySelector('[data-act="print"]');
  if (printBtn) {
    printBtn.onclick = async () => {
      onSave(cloneEdits(edits));
      status('در حال ساخت PDF با ویرایش‌های جاری…');
      try {
        await onPrint(cloneEdits(edits));
        status('پنجرهٔ چاپ باز شد.', 'ok');
      } catch (error) {
        status(`ساخت PDF ناموفق بود: ${error.message}`, 'warn');
      }
    };
  }
  root.querySelector('[data-act="close"]').onclick = () => close();
  root.querySelector('[data-act="toggle-layers"]').onclick = () => {
    const panel = $('layers-panel');
    panel.dataset.open = panel.dataset.open === '1' ? '0' : '1';
  };
  root.querySelector('[data-act="toggle-props"]').onclick = () => {
    const panel = $('props-panel');
    panel.dataset.open = panel.dataset.open === '1' ? '0' : '1';
  };
  $('search').oninput = (event) => {
    search = event.target.value;
    renderLayers();
  };

  function globalKey(event) {
    if (!root.isConnected) return;
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    // کلیدهای لایه وقتی فوکوس روی پنل‌هاست هم کار کنند (نه فقط داخل iframe)
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Delete', 'Backspace'].includes(event.key)
    ) {
      onKeyDown(event);
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      onSave(cloneEdits(edits));
      status('ذخیره شد.', 'ok');
    }
    if (event.key === 'Escape' && !selection) close();
  }
  document.addEventListener('keydown', globalKey);
  const onResize = () => {
    if (zoomMode === 'fit') applyZoom();
    else updateOverlay();
  };
  window.addEventListener('resize', onResize);

  function close() {
    document.removeEventListener('keydown', globalKey);
    window.removeEventListener('resize', onResize);
    root.remove();
    style.remove();
    onClose(cloneEdits(edits));
  }

  /* ── راه‌اندازی ── */
  await waitReady();
  setupFrameChrome();
  renderPages();
  renderLayers();
  renderProps();
  renderUndo();
  const total = editCount(edits);
  status(
    total
      ? `${faNum(total)} ویرایش ذخیره‌شده در این پیش‌فاکتور بازیابی شد.`
      : 'همه‌چیز با دادهٔ فرم پر شده است. هر لایه را می‌توانید جابه‌جا یا ویرایش کنید.'
  );
  const hint = $('hint');
  if (hint) {
    hint.innerHTML =
      '<b>کلیک</b> انتخاب · <b>کشیدن</b> جابه‌جایی · <b>گوشه‌ها</b> اندازه · <b>کلید جهت</b> دقیق · <b>Ctrl+Z</b> واگرد';
  }

  return {
    root,
    getEdits: () => cloneEdits(edits),
    setEdits: (value) => {
      edits = normalizeEdits(value);
      pageIds.forEach((id) => templates[id] && rerenderPage(id));
      renderPages();
      renderLayers();
      renderProps();
      updateOverlay();
    },
    select: (pageId, layerId) => selectLayer(pageId, layerId),
    close
  };
}
