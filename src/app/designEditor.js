/**
 * ویرایشگر چیدمان پیش‌فاکتور — نسخهٔ ۲۶۸
 *
 * فلسفهٔ طراحی (بازنویسی‌شده پس از بازخورد کارفرما):
 *  • هیچ «گوشهٔ کشیدنی» نیست؛ هر لایه که انتخاب شود، یک **نوار ابزار شناور**
 *    کنار خودش می‌گیرد: دکمه‌های − و + برای اندازه و چهار فلش برای جابه‌جایی
 *    (با نگه‌داشتن دکمه، سریع‌تر حرکت می‌کند) — همان چیزی که کارفرما می‌خواهد.
 *  • پنل لایه‌ها مثل فتوشاپ است (چشم، تصویر کوچک، نام لایه) ولی ساده‌تر:
 *    لایه‌های انتخاب‌شده با یک نوار زرد مشخص می‌شوند.
 *  • کشیدن با ماوس هم کار می‌کند، ولی روی موبایل فقط با **نگه‌داشتن** لایه
 *    (long-press) شروع می‌شود؛ وگرنه اسکرول صفحه به‌راحتی انجام می‌شود
 *    (باگ «با اسکرول لایه‌ها جابه‌جا می‌شوند» از همین‌جا رفع شد).
 *  • خروجی PDF همان مسیر قبلی است؛ ویرایش‌ها یک patch کوچک روی شناسهٔ لایه‌اند
 *    و کنار خود پیش‌فاکتور ذخیره می‌شوند.
 */

import {
  buildInvoiceHtml,
  invoiceToPsdData,
  LAYERS_BASE,
  TEMPLATES_BASE,
  ASSET_ROOT
} from '../pdf/psd/exportPdf.js';
import { buildDocument, UPLOAD_SLOTS, hiddenByUpload } from '../pdf/psd/document.js';
import { fitWrappedText, avoidCollisions, applyLayerDuplicates, WEIGHT_FILES } from '../pdf/psd/renderer.js';
import {
  normalizeEdits,
  withLayerEdit,
  withLayerReset,
  withLayerDelete,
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
  100: 'نازک',
  200: 'فوق‌نازک',
  300: 'سبک',
  400: 'معمولی',
  500: 'متوسط',
  600: 'نیمه‌ضخیم',
  700: 'ضخیم',
  800: 'فوق‌ضخیم',
  900: 'سیاه'
};

/** گام‌های تغییر اندازه و جابه‌جایی (پیکسل سند PSD). */
const SIZE_STEP = 4;
const MOVE_STEP = 4;
const REPEAT_DELAY = 380;
const REPEAT_EVERY = 90;
const LONG_PRESS_MS = 260;

/* ─────────────────────────── CSS رابط (خارج از iframe) ─────────────────────────── */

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
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 8px 10px; background: #232323; border-bottom: 1px solid #3a3a3a;
}
#pf-editor .pf-title { font-weight: 700; font-size: 13px; color: #facc15; white-space: nowrap }
#pf-editor .pf-title small { color: #9a9a9a; font-weight: 400; font-size: 11px; margin-inline-start: 6px }
#pf-editor .pf-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-inline-start: auto }
#pf-editor button {
  font: inherit; font-size: 12px; color: #e8e8e8; background: #333; border: 1px solid #4a4a4a;
  border-radius: 8px; padding: 8px 11px; cursor: pointer; line-height: 1; white-space: nowrap;
  min-height: 34px;
}
#pf-editor button:hover { background: #3f3f3f }
#pf-editor button:disabled { opacity: .4; cursor: default }
#pf-editor button.pf-primary {
  background: #facc15; border-color: #facc15; color: #1b1b1b; font-weight: 800; font-size: 13px;
  padding: 10px 16px; box-shadow: 0 2px 10px rgba(250,204,21,.25);
}
#pf-editor button.pf-primary:hover { background: #ffd84d }
#pf-editor button.pf-ghost { background: transparent }
#pf-editor button.pf-on { background: #facc15; color: #1b1b1b; border-color: #facc15; font-weight: 700 }
#pf-editor .pf-sep { width: 1px; height: 22px; background: #3f3f3f }
#pf-editor .pf-zoom { min-width: 46px; text-align: center; color: #bbb; font-size: 12px }

#pf-editor .pf-body { flex: 1; display: flex; min-height: 0; position: relative }
#pf-editor .pf-side { width: 262px; background: #232323; display: flex; flex-direction: column; min-height: 0 }
#pf-editor .pf-right { border-inline-start: 1px solid #3a3a3a }
#pf-editor .pf-left { border-inline-end: 1px solid #3a3a3a; width: 276px }
#pf-editor .pf-side-head {
  padding: 10px; font-size: 12px; font-weight: 700; color: #cfcfcf;
  border-bottom: 1px solid #3a3a3a; display: flex; align-items: center; gap: 6px;
  justify-content: space-between; background: #262626;
}
#pf-editor .pf-pages { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px; border-bottom: 1px solid #333 }
#pf-editor .pf-chip {
  font-size: 11px; padding: 5px 8px; border-radius: 6px; background: #2f2f2f;
  border: 1px solid #3d3d3d; cursor: pointer; color: #ccc; min-height: 26px;
}
#pf-editor .pf-chip[data-active="1"] { background: #facc15; border-color: #facc15; color: #1b1b1b; font-weight: 700 }
#pf-editor .pf-chip[data-dirty="1"]::after { content: "•"; margin-inline-start: 3px; color: #f87171 }
#pf-editor .pf-chip[data-active="1"][data-dirty="1"]::after { color: #7c2d12 }

#pf-editor .pf-search {
  margin: 8px; padding: 8px; border-radius: 8px; border: 1px solid #3d3d3d;
  background: #1e1e1e; color: #eee; font: inherit; font-size: 12px;
}
#pf-editor .pf-layers { flex: 1; overflow: auto; padding-bottom: 12px }
#pf-editor .pf-layer {
  display: flex; align-items: center; gap: 7px; padding: 6px 8px; cursor: pointer;
  border-bottom: 1px solid #2a2a2a; user-select: none; min-height: 38px;
}
#pf-editor .pf-layer:hover { background: #2e2e2e }
#pf-editor .pf-layer[data-selected="1"] { background: #3b3b1f; box-shadow: inset 2px 0 0 #facc15 }
#pf-editor .pf-eye {
  width: 26px; height: 26px; flex: 0 0 26px; border-radius: 6px; border: 1px solid #4a4a4a;
  background: #303030; display: grid; place-items: center; font-size: 12px; color: #8a8a8a;
  min-height: 26px; padding: 0;
}
#pf-editor .pf-eye[data-on="1"] { color: #facc15; border-color: #6b5b12 }
#pf-editor .pf-thumb {
  width: 24px; height: 24px; flex: 0 0 24px; border-radius: 4px; background: #fff;
  object-fit: contain; border: 1px solid #444;
}
#pf-editor .pf-thumb.pf-type-thumb { display: grid; place-items: center; background: #3a3a3a; color: #facc15; font-weight: 700; font-size: 12px }
#pf-editor .pf-lname { flex: 1; font-size: 12px; color: #ddd; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
#pf-editor .pf-layer[data-hidden="1"] .pf-lname { color: #777; text-decoration: line-through }
#pf-editor .pf-dot { width: 6px; height: 6px; border-radius: 50%; background: #f87171; flex: 0 0 6px }
#pf-editor .pf-group { background: #262626; font-weight: 700; color: #b9b9b9 }
#pf-editor .pf-empty { padding: 16px 12px; color: #888; font-size: 12px; line-height: 1.9 }

#pf-editor .pf-stage { flex: 1; min-width: 0; position: relative; background: #171717 }
#pf-editor .pf-stage iframe { width: 100%; height: 100%; border: 0; display: block; background: #2f2f2f }

#pf-editor .pf-props { flex: 1; overflow: auto; padding: 10px }
#pf-editor .pf-field { margin-bottom: 10px }
#pf-editor .pf-field > label { display: block; font-size: 11px; color: #9a9a9a; margin-bottom: 4px }
#pf-editor .pf-field input[type="text"], #pf-editor .pf-field input[type="number"],
#pf-editor .pf-field select, #pf-editor .pf-field textarea {
  width: 100%; background: #1e1e1e; border: 1px solid #3d3d3d; color: #eee;
  border-radius: 8px; padding: 8px; font: inherit; font-size: 12px;
}
#pf-editor .pf-field textarea { min-height: 60px; resize: vertical }
#pf-editor .pf-field input[type="color"] { width: 46px; height: 34px; padding: 0; border: 1px solid #3d3d3d; border-radius: 8px; background: #1e1e1e }
#pf-editor .pf-row { display: flex; gap: 8px; align-items: center }
#pf-editor .pf-row > * { flex: 1; min-width: 0 }
#pf-editor .pf-row.pf-fixed > button { flex: 0 0 auto }
#pf-editor .pf-row.pf-fixed > input { flex: 1 1 auto; width: auto; min-width: 48px }
#pf-editor .pf-seg { display: flex; gap: 4px }
#pf-editor .pf-seg button { flex: 1; padding: 8px 0; font-size: 12px }
#pf-editor .pf-props-head {
  font-size: 12px; font-weight: 700; color: #facc15; margin: 2px 0 10px;
  display: flex; align-items: center; gap: 6px; justify-content: space-between;
}
#pf-editor .pf-props-head button { font-size: 11px; padding: 6px 8px; background: #3a3a3a }
#pf-editor .pf-path { font-size: 10.5px; color: #7d7d7d; margin-top: 2px; word-break: break-all }
#pf-editor .pf-note { font-size: 11.5px; color: #8a8a8a; line-height: 1.9 }
#pf-editor .pf-advanced { margin-top: 6px; border-top: 1px dashed #3a3a3a; padding-top: 8px }
#pf-editor .pf-advanced summary { cursor: pointer; font-size: 11.5px; color: #9a9a9a; margin-bottom: 8px }
#pf-editor .pf-status {
  padding: 8px 12px; background: #232323; border-top: 1px solid #3a3a3a;
  font-size: 11.5px; color: #9a9a9a; display: flex; gap: 12px; align-items: center;
}
#pf-editor .pf-status .pf-ok { color: #86efac }
#pf-editor .pf-status .pf-warn { color: #fca5a5 }
#pf-editor .pf-mobile-tools { display: none }

@media (max-width: 900px) {
  #pf-editor .pf-mobile-tools { display: flex; gap: 6px }
  #pf-editor .pf-side {
    position: absolute; top: 0; bottom: 0; width: min(90vw, 330px); z-index: 5;
    box-shadow: 0 10px 40px rgba(0,0,0,.7); display: none;
  }
  #pf-editor .pf-side[data-open="1"] { display: flex }
  #pf-editor .pf-right { inset-inline-start: 0; border: 0 }
  #pf-editor .pf-left { inset-inline-end: 0; border: 0; width: min(92vw, 340px) }
  #pf-editor .pf-title small { display: none }
  #pf-editor .pf-top { gap: 5px; padding: 6px 8px }
  #pf-editor button { padding: 8px 9px; font-size: 11.5px }
  #pf-editor button.pf-primary { padding: 10px 13px; font-size: 12.5px }
}
`;

/* ─────────────────────────── CSS درون iframe ─────────────────────────── */

const FRAME_CSS = `
html, body { background: #2f2f2f !important; }
body { padding: 18px 0 60px; position: relative; }
.psd-page {
  margin: 0 auto 20px !important;
  box-shadow: 0 10px 34px rgba(0,0,0,.55);
  cursor: default;
}
.psd-page.pf-active-page { outline: 2px solid rgba(250,204,21,.5); outline-offset: 2px }
[data-layer-id] { cursor: pointer; touch-action: pan-y; }
#pf-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 99999; }
#pf-overlay .pf-box { position: absolute; border: 2px solid #facc15; pointer-events: none; border-radius: 2px }
#pf-overlay .pf-tag {
  position: absolute; top: -22px; inset-inline-end: 0; background: #facc15; color: #1b1b1b;
  font: 700 11px/19px IRANSansX, Tahoma, sans-serif; padding: 0 7px; border-radius: 4px;
  white-space: nowrap; direction: rtl; max-width: 320px; overflow: hidden; text-overflow: ellipsis;
}
#pf-overlay .pf-hover { position: absolute; border: 1px dashed rgba(250,204,21,.7); pointer-events: none; border-radius: 2px }

/* نوار ابزار شناور کنار لایهٔ انتخاب‌شده */
#pf-overlay .pf-tool {
  position: absolute; pointer-events: auto; display: flex; flex-direction: column;
  align-items: stretch; gap: 4px;
  width: max-content; max-width: 92vw;
  background: #1f1f1f; border: 1px solid #4a4a4a; border-radius: 12px; padding: 6px;
  box-shadow: 0 8px 26px rgba(0,0,0,.6); direction: rtl; font-family: IRANSansX, Tahoma, sans-serif;
  transform: translateZ(0);
}
#pf-overlay .pf-tool button {
  min-width: 36px; height: 36px; padding: 0 9px; border-radius: 9px; border: 1px solid #4a4a4a;
  background: #333; color: #f2f2f2; font-size: 16px; font-weight: 700; cursor: pointer;
  display: grid; place-items: center; line-height: 1; user-select: none; -webkit-user-select: none;
  touch-action: manipulation;
}
#pf-overlay .pf-tool button:hover { background: #414141 }
#pf-overlay .pf-tool { font-size: 12px }
#pf-overlay .pf-tool .pf-row { display: flex; align-items: center; gap: 5px }
#pf-overlay .pf-tool button.pf-accent { background: #facc15; border-color: #facc15; color: #1b1b1b }
#pf-overlay .pf-tool button.pf-danger { color: #fca5a5 }
#pf-overlay .pf-tool .pf-grp { display: flex; align-items: center; gap: 4px; background: #2a2a2a; border-radius: 10px; padding: 3px }
#pf-overlay .pf-tool .pf-val {
  min-width: 44px; text-align: center; font-size: 12px; color: #facc15; font-weight: 700;
  font-variant-numeric: tabular-nums; direction: ltr;
}
#pf-overlay .pf-tool .pf-arrows button { min-width: 36px; padding: 0; font-size: 14px }
#pf-overlay .pf-tool .pf-sep { width: 1px; height: 30px; background: #3f3f3f }
#pf-overlay .pf-tool .pf-label { font-size: 10.5px; color: #8a8a8a; padding: 0 4px }
#pf-overlay .pf-tool.pf-compact { flex-direction: column; align-items: stretch; gap: 4px; max-width: 46vw }
#pf-overlay .pf-tool.pf-compact .pf-grp { justify-content: space-between }
#pf-overlay .pf-tool.pf-compact .pf-sep { width: 100%; height: 1px }
#pf-overlay .pf-tool.pf-compact button { height: 34px; min-width: 32px }
#pf-overlay .pf-palette {
  position: absolute; pointer-events: auto; background: #1f1f1f; border: 1px solid #4a4a4a;
  border-radius: 10px; padding: 8px; display: flex; gap: 6px; box-shadow: 0 8px 26px rgba(0,0,0,.6);
}
#pf-overlay .pf-palette button {
  width: 32px; height: 32px; border-radius: 7px; border: 2px solid #4a4a4a; cursor: pointer; padding: 0;
}
#pf-overlay .pf-palette input { width: 38px; height: 32px; border-radius: 7px; border: 2px solid #4a4a4a; background: #222; padding: 0 }
#pf-overlay .pf-toast {
  position: fixed; inset-inline: 0; bottom: 14px; margin: 0 auto; width: max-content; max-width: 90%;
  background: rgba(0,0,0,.82); color: #f5f5f5; border: 1px solid #4a4a4a; border-radius: 10px;
  padding: 8px 14px; font: 12px/1.7 IRANSansX, Tahoma, sans-serif; direction: rtl; pointer-events: none;
  opacity: 0; transition: opacity .18s ease;
}
#pf-overlay .pf-toast[data-show="1"] { opacity: 1 }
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

const faNum = (value) => String(Math.round(Number(value) || 0)).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

function walkLayers(nodes, depth = 0, out = []) {
  const list = [...(nodes || [])].reverse(); // مثل فتوشاپ: بالاترین لایه اول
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

const isTextNode = (node) => node && node.kind === 'type';
const defaultFontSize = (node) => {
  const line = node && node.text && node.text.lines && node.text.lines[0];
  const run = line && line.runs && line.runs[0];
  return Number(run && run.style && run.style.size) || 45;
};
const defaultWeight = (node) => {
  const line = node && node.text && node.text.lines && node.text.lines[0];
  const run = line && line.runs && line.runs[0];
  const font = (run && run.style && run.style.font) || '';
  const table = { Thin: 100, UltraLight: 200, Light: 300, Regular: 400, Medium: 500, DemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 };
  const match = Object.keys(table).find((key) => font.includes(key));
  return match ? table[match] : 700;
};
const defaultColor = (node) => {
  const line = node && node.text && node.text.lines && node.text.lines[0];
  const run = line && line.runs && line.runs[0];
  const value = (run && run.style && run.style.cssColor) || '#000000';
  return /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
};
const defaultTracking = (node) => {
  const line = node && node.text && node.text.lines && node.text.lines[0];
  const run = line && line.runs && line.runs[0];
  return Number(run && run.style && run.style.tracking) || 0;
};

/* ─────────────────────────── ویرایشگر ─────────────────────────── */

export async function openDesignEditor(options = {}) {
  const invoice = options.invoice || {};
  const onSave = options.onSave || (() => {});
  const onPrint = options.onPrint || null;
  const onClose = options.onClose || (() => {});
  const intent = options.intent || 'edit'; // 'edit' | 'print'

  let edits = normalizeEdits(options.edits !== undefined ? options.edits : invoice.layoutEdits || {});
  const history = [cloneEdits(edits)];
  let historyIndex = 0;

  const data = invoiceToPsdData(invoice);
  const templates = {};
  for (const id of TEMPLATE_IDS) {
    const res = await fetch(`${TEMPLATES_BASE}/${id}.json`);
    if (res.ok) templates[id] = await res.json();
  }

  /* ── وضعیت ── */
  let pageIds = [];
  let currentPage = null;
  let selection = null;
  let zoom = 0;
  let zoomMode = 'fit';
  let search = '';
  let drag = null;
  let pointer = null;
  let repeatTimer = null;
  let toolbarOpen = false;

  /* ── DOM ── */
  const style = el('style', {}, EDITOR_CSS);
  const root = el('div', { id: 'pf-editor', dir: 'rtl' });
  root.innerHTML = `
    <div class="pf-top">
      <div class="pf-title">ویرایش چیدمان<small>پیش‌فاکتور — ${intent === 'print' ? 'قبل از دانلود PDF' : 'ویرایش'}</small></div>
      <div class="pf-actions">
        <button data-act="undo" title="واگرد (Ctrl+Z)">↶</button>
        <button data-act="redo" title="ازنو (Ctrl+Shift+Z)">↷</button>
        <span class="pf-sep"></span>
        <button data-act="zoom-out" title="کوچک‌نمایی">−</button>
        <span class="pf-zoom" data-role="zoom">…</span>
        <button data-act="zoom-in" title="بزرگ‌نمایی">+</button>
        <button data-act="zoom-fit" title="کل صفحه">جا دادن</button>
        <span class="pf-sep"></span>
        <button data-act="toggle-layers" class="pf-mobile-tools">لایه‌ها</button>
        <button data-act="toggle-props" class="pf-mobile-tools">تنظیمات</button>
        <button data-act="save" title="ذخیرهٔ ویرایش‌ها در همین پیش‌فاکتور">ذخیره</button>
        ${onPrint ? '<button data-act="print" class="pf-primary">⬇ دانلود PDF</button>' : ''}
        <button data-act="close" class="pf-ghost">بازگشت</button>
      </div>
    </div>
    <div class="pf-body">
      <aside class="pf-side pf-right" data-role="layers-panel" data-open="0">
        <div class="pf-side-head"><span>لایه‌ها</span><span data-role="page-name"></span></div>
        <div class="pf-pages" data-role="pages"></div>
        <input class="pf-search" data-role="search" placeholder="جستجوی لایه…" />
        <div class="pf-layers" data-role="layers"></div>
      </aside>
      <main class="pf-stage">
        <iframe data-role="frame" title="پیش‌نمایش چیدمان"></iframe>
      </main>
      <aside class="pf-side pf-left" data-role="props-panel" data-open="0">
        <div class="pf-side-head"><span>تنظیمات لایه</span><span data-role="props-page"></span></div>
        <div class="pf-props" data-role="props"></div>
      </aside>
    </div>
    <div class="pf-status" data-role="status"></div>
  `;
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

  /* ── ساخت سند ── */
  status('در حال ساخت صفحات…');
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
    frame.addEventListener('load', () => resolve(), { once: true });
    frame.srcdoc = html;
  });

  const fdoc = () => frame.contentDocument || frame.contentWindow.document;
  const pageElOf = (pageId) => fdoc().querySelector(`.psd-page[data-template="${pageId}"]`);
  let overlay = null;
  let hoverBox = null;
  let overlayKey = null;
  let toastEl = null;
  let toastTimer = null;

  async function waitReady() {
    const d = fdoc();
    if (d.fonts && d.fonts.ready) await d.fonts.ready;
    await Promise.all(
      [...d.images].map((img) =>
        img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })
      )
    );
    try {
      fitWrappedText(d, doc.warnings || []);
      applyLayerDuplicates(d, edits);
      avoidCollisions(d, doc.warnings || []);
    } catch (error) {
      /* بی‌صدا */
    }
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.dataset.show = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.dataset.show = '0'; }, 1600);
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
      toastEl = d.createElement('div');
      toastEl.className = 'pf-toast';
      overlay.appendChild(toastEl);
    }
    applyZoom();
    bindFrameEvents();
    if (!currentPage || !pageIds.includes(currentPage)) currentPage = pageIds[0];
    markActivePage();
  }

  /* ── زوم ── */
  function applyZoom() {
    const d = fdoc();
    const pages = [...d.querySelectorAll('.psd-page')];
    if (!pages.length) return;
    const stageWidth = Math.max(240, frame.clientWidth - 40);
    const stageHeight = Math.max(240, frame.clientHeight - 50);
    const first = pages[0].getBoundingClientRect();
    const baseWidth = first.width / (zoom || 1) || 700;
    const baseHeight = first.height / (zoom || 1) || 990;
    if (zoomMode === 'fit' || !zoom) {
      zoom = Math.max(0.14, Math.min(stageWidth / baseWidth, stageHeight / baseHeight));
    }
    pages.forEach((page) => { page.style.zoom = zoom; });
    zoomLabel.textContent = `${faNum((zoom || 1) * 100)}٪`;
    updateOverlay();
  }

  const pageElActive = () => pageElOf(currentPage);

  function markActivePage() {
    const d = fdoc();
    d.querySelectorAll('.psd-page').forEach((page) => {
      page.classList.toggle('pf-active-page', page.dataset.template === currentPage);
    });
  }

  function scrollToElement(target, topMargin = 14) {
    if (!target) return;
    const win = frame.contentWindow;
    const frameRect = frame.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    const delta =
      topMargin === null
        ? rect.top - frameRect.top - (frameRect.height - rect.height) / 2
        : rect.top - frameRect.top - topMargin;
    if (Math.abs(delta) > 2) win.scrollBy({ top: delta, behavior: 'auto' });
  }

  function layerElements(pageId, layerId) {
    const pageEl = pageElOf(pageId);
    if (!pageEl) return [];
    return [...pageEl.querySelectorAll(`[data-layer-id="${layerId}"]`)];
  }

  function rectInBody(elements) {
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
    return { left: left - bodyRect.left, top: top - bodyRect.top, width: right - left, height: bottom - top };
  }

  function cssPerDesign(pageId) {
    const template = templates[pageId];
    const pageEl = pageElOf(pageId);
    if (!template || !pageEl) return 1;
    const canvas = pageEl.querySelector('.psd-canvas') || pageEl;
    return canvas.getBoundingClientRect().width / template.document.widthPx || 1;
  }

  /* ── انتخاب + نوار ابزار شناور ── */
  function clearOverlay() {
    overlayKey = null;
    if (!overlay) return;
    overlay.querySelectorAll('.pf-box, .pf-tool, .pf-palette').forEach((node) => node.remove());
  }

  /**
   * کادر + نوار شناور. اگر همان لایه هنوز انتخاب است، فقط جای کادر/نوار و عدد اندازه
   * به‌روز می‌شود — نوار از نو ساخته نمی‌شود تا دکمه‌ای که کاربر نگه داشته از زیر انگشتش نپرد.
   */
  function updateOverlay() {
    if (!overlay) return;
    if (!selection) {
      clearOverlay();
      return;
    }
    const rect = rectInBody(layerElements(selection.pageId, selection.layerId));
    if (!rect) {
      clearOverlay();
      return;
    }
    const key = `${selection.pageId}:${selection.layerId}:${selection.kind}`;
    const box = overlay.querySelector('.pf-box');
    const tool = overlay.querySelector('.pf-tool');
    if (overlayKey === key && box) {
      box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
      const tag = box.querySelector('.pf-tag');
      if (tag) tag.textContent = selection.node.name || selection.layerId;
      if (selection.kind === 'group') {
        if (tool) tool.remove();
        return;
      }
      if (tool) {
        const value = tool.querySelector('.pf-val');
        if (value) value.textContent = toolbarValueText();
        placeToolbar(tool, rect);
        return;
      }
      overlay.appendChild(buildToolbar(rect));
      return;
    }
    clearOverlay();
    overlayKey = key;
    const freshBox = fdoc().createElement('div');
    freshBox.className = 'pf-box';
    freshBox.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
    const tag = fdoc().createElement('div');
    tag.className = 'pf-tag';
    tag.textContent = selection.node.name || selection.layerId;
    freshBox.appendChild(tag);
    overlay.appendChild(freshBox);

    if (selection.kind === 'group') return;
    overlay.appendChild(buildToolbar(rect));
  }

  function toolbarValueText() {
    if (!selection) return '';
    const edit = layerEdit(edits, selection.pageId, selection.layerId) || {};
    if (selection.kind === 'type') {
      const size = Number(edit.fontSize !== undefined ? edit.fontSize : defaultFontSize(selection.node));
      return `${faNum(size)}`;
    }
    const scale = Number(edit.scale !== undefined ? edit.scale : 1);
    return `${faNum(scale * 100)}٪`;
  }

  function buildToolbar(rect) {
    const d = fdoc();
    const tool = d.createElement('div');
    tool.className = 'pf-tool';
    if (fdoc().body.clientWidth < 620) tool.classList.add('pf-compact');
    const isText = selection.kind === 'type';

    const rowA = d.createElement('div');
    rowA.className = 'pf-row';
    const rowB = d.createElement('div');
    rowB.className = 'pf-row';
    rowB.className = 'pf-row pf-row-tools';

    const sizeGroup = d.createElement('div');
    sizeGroup.className = 'pf-grp';
    const minus = d.createElement('button');
    minus.textContent = '−';
    minus.title = isText ? 'کوچک‌تر کردن متن' : 'کوچک‌تر کردن تصویر';
    minus.dataset.act = 'size';
    minus.dataset.dir = 'down';
    const value = d.createElement('span');
    value.className = 'pf-val';
    value.textContent = toolbarValueText();
    value.title = isText ? 'اندازه (پیکسل سند)' : 'مقیاس';
    const plus = d.createElement('button');
    plus.textContent = '+';
    plus.classList.add('pf-accent');
    plus.title = isText ? 'بزرگ‌تر کردن متن' : 'بزرگ‌تر کردن تصویر';
    plus.dataset.act = 'size';
    plus.dataset.dir = 'up';
    minus.addEventListener('pointerdown', (event) => repeatStart(event, () => stepSize(-1)));
    plus.addEventListener('pointerdown', (event) => repeatStart(event, () => stepSize(+1)));
    sizeGroup.append(minus, value, plus);
    rowA.appendChild(sizeGroup);

    const arrows = d.createElement('div');
    arrows.className = 'pf-grp pf-arrows';
    for (const [dir, label, title] of [
      ['right', '▶', 'جابه‌جایی به راست'],
      ['left', '◀', 'جابه‌جایی به چپ'],
      ['up', '▲', 'جابه‌جایی به بالا'],
      ['down', '▼', 'جابه‌جایی به پایین']
    ]) {
      const button = d.createElement('button');
      button.className = `pf-${dir}`;
      button.dataset.act = 'move';
      button.dataset.dir = dir;
      button.textContent = label;
      button.title = `${title} (نگه‌داشتن = حرکت پیوسته)`;
      button.addEventListener('pointerdown', (event) => repeatStart(event, () => stepMove(dir)));
      arrows.appendChild(button);
    }
    rowA.appendChild(arrows);

    const sep = d.createElement('div');
    sep.className = 'pf-sep';
    rowA.appendChild(sep);

    if (isText) {
      const textBtn = d.createElement('button');
      textBtn.textContent = 'متن';
      textBtn.title = 'ویرایش متن';
      textBtn.addEventListener('click', () => {
        openProps(true);
        const field = props.querySelector('[data-field="text"]');
        if (field) { field.focus(); field.select(); }
      });
      rowB.appendChild(textBtn);

      const colorBtn = d.createElement('button');
      colorBtn.textContent = 'رنگ';
      colorBtn.title = 'رنگ متن';
      colorBtn.addEventListener('click', () => openPalette(rect));
      rowB.appendChild(colorBtn);
    }

    const hideBtn = d.createElement('button');
    hideBtn.textContent = 'پنهان';
    hideBtn.className = 'pf-danger';
    hideBtn.title = 'پنهان‌کردن این لایه';
    hideBtn.addEventListener('click', () => {
      commit(selection.pageId, selection.layerId, { hidden: true }, 'لایه پنهان شد (واگرد: Ctrl+Z).');
      clearSelection();
    });
    rowB.appendChild(hideBtn);

    const resetBtn = d.createElement('button');
    resetBtn.textContent = 'برگشت';
    resetBtn.title = 'برگشت این لایه به حالت اولیه';
    resetBtn.addEventListener('click', () => {
      const before = JSON.stringify(edits);
      edits = withLayerReset(edits, selection.pageId, selection.layerId);
      if (JSON.stringify(edits) === before) { toast('این لایه تغییری ندارد.'); return; }
      pushHistory();
      rerenderPage(selection.pageId, { keepSelection: true });
      renderPages();
      renderLayers();
      renderProps();
      toast('لایه به حالت اولیه برگشت.');
    });
    rowB.appendChild(resetBtn);

    tool.appendChild(rowA);
    if (rowB.childElementCount) tool.appendChild(rowB);

    overlay.appendChild(tool);
    placeToolbar(tool, rect);
    return tool;
  }

  /**
   * نوار را **کنار خود لایه** می‌گذارد (چپ یا راستش، هم‌ارتفاع با مرکز لایه).
   * هرگز بیرون کادر صفحه یا زیر صفحه نمی‌رود؛ اگر کنارِ لایه جا نبود، بالای
   * همان لایه (و در نهایت پایینش) ولی داخل صفحه می‌نشیند.
   */
  function placeToolbar(tool, rect) {
    if (!tool || !rect) return;
    const body = fdoc().body;
    const bodyWidth = body.clientWidth;
    const bodyHeight = body.clientHeight;
    const bodyRect = body.getBoundingClientRect();
    const pageEl = pageElActive();

    // کادر مجاز: کل بومِ ویرایشگر (حاشیهٔ تیرهٔ کنار صفحه هم مجاز است،
    // چون نوار باید کنار خود لایه بماند و روی طرح نیفتد)
    let leftBound = 8;
    let topBound = 8;
    let rightBound = Math.max(bodyWidth, 200) - 8;
    let bottomBound = Math.max(bodyHeight, 200) - 8;
    const pageLeft = pageEl ? pageEl.getBoundingClientRect().left - bodyRect.left : leftBound;
    const pageRight = pageEl ? pageEl.getBoundingClientRect().right - bodyRect.left : rightBound;
    if (rightBound - leftBound < 80 || bottomBound - topBound < 60) return;

    // اندازه‌گیری بیرون از دید (تا پرش دیده نشود)
    tool.style.left = '0px';
    tool.style.top = '0px';
    tool.style.visibility = 'hidden';
    const w = Math.min(tool.getBoundingClientRect().width || 320, rightBound - leftBound);
    const h = Math.min(tool.getBoundingClientRect().height || 52, bottomBound - topBound);
    const gap = 8;
    const clamp = (value, min, max) => Math.max(min, Math.min(Math.max(min, max), value));

    const spaceLeft = rect.left - leftBound;
    const spaceRight = rightBound - (rect.left + rect.width);
    // اگر لایه داخل صفحه است، سمت بیرونِ صفحه هم فضای رایگان است
    const outsideLeft = Math.max(0, pageLeft - leftBound);
    const outsideRight = Math.max(0, rightBound - pageRight);
    const fitsLeft = spaceLeft >= w + gap;
    const fitsRight = spaceRight >= w + gap;
    let left;
    let top;

    if (fitsLeft || fitsRight) {
      // ۱) کنار لایه، هم‌ارتفاع با مرکزِ آن — سمتی که جای بیشتری دارد
      left = fitsLeft && (!fitsRight || spaceLeft + outsideLeft >= spaceRight + outsideRight)
        ? rect.left - w - gap
        : rect.left + rect.width + gap;
      left = clamp(left, leftBound, rightBound - w);
      top = clamp(rect.top + rect.height / 2 - h / 2, topBound, bottomBound - h);
    } else {
      // ۲) صفحهٔ باریک: بالای لایه، اگر نشد پایینش — همیشه داخل صفحه
      top = rect.top - h - gap;
      if (top < topBound) top = rect.top + rect.height + gap;
      top = clamp(top, topBound, bottomBound - h);
      left = clamp(rect.left + rect.width / 2 - w / 2, leftBound, rightBound - w);
    }

    tool.style.left = `${Math.round(left)}px`;
    tool.style.top = `${Math.round(top)}px`;
    tool.style.visibility = 'visible';
  }

  function openPalette(rect) {
    if (!overlay) return;
    overlay.querySelectorAll('.pf-palette').forEach((node) => node.remove());
    const d = fdoc();
    const palette = d.createElement('div');
    palette.className = 'pf-palette';
    const colors = ['#000000', '#1f2937', '#b91c1c', '#b45309', '#15803d', '#1d4ed8'];
    for (const color of colors) {
      const button = d.createElement('button');
      button.style.background = color;
      button.title = color;
      button.addEventListener('click', () => {
        commit(selection.pageId, selection.layerId, { color }, 'رنگ متن تغییر کرد.');
        palette.remove();
        renderProps();
      });
      palette.appendChild(button);
    }
    const custom = d.createElement('input');
    custom.type = 'color';
    const edit = layerEdit(edits, selection.pageId, selection.layerId) || {};
    custom.value = edit.color || defaultColor(selection.node);
    custom.addEventListener('change', () => {
      commit(selection.pageId, selection.layerId, { color: custom.value }, 'رنگ متن تغییر کرد.');
      renderProps();
    });
    palette.appendChild(custom);
    palette.style.left = `${Math.max(8, rect.left)}px`;
    palette.style.top = `${rect.top + rect.height + 74}px`;
    overlay.appendChild(palette);
  }

  function selectLayer(pageId, layerId) {
    const template = templates[pageId];
    if (!template) return;
    const flat = walkLayers(template.layers);
    let found = flat.find((item) => item.node.id === layerId);
    if (!found) {
      // کپی لایه: شناسه در درخت قالب نیست، از روی `src` به لایهٔ مبدأ می‌رسیم
      const dupEdit = layerEdit(edits, pageId, layerId);
      const source = dupEdit && dupEdit.src ? flat.find((item) => item.node.id === dupEdit.src) : null;
      if (!source) return;
      const node = { ...source.node, id: layerId, name: `کپیِ ${source.node.name || dupEdit.src}` };
      found = { node, depth: 0 };
    }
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
    if (el0) scrollToElement(el0, null);
  }

  function clearSelection() {
    selection = null;
    renderLayers();
    renderProps();
    clearOverlay();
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
    renderPages(); renderUndo(); renderProps();
    toast('واگرد شد.');
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex += 1;
    edits = cloneEdits(history[historyIndex]);
    rerenderPage(currentPage, { keepSelection: true });
    renderPages(); renderUndo(); renderProps();
    toast('ازنو شد.');
  }

  function renderUndo() {
    root.querySelector('[data-act="undo"]').disabled = historyIndex <= 0;
    root.querySelector('[data-act="redo"]').disabled = historyIndex >= history.length - 1;
  }

  /* ── تغییر و رندر دوباره ── */
  function commit(pageId, layerId, patch, message) {
    const before = JSON.stringify(edits);
    edits = withLayerEdit(edits, pageId, layerId, patch);
    if (JSON.stringify(edits) === before) return false;
    pushHistory();
    rerenderPage(pageId, { keepSelection: true });
    renderPages();
    renderLayers();
    if (message && toast) toast(message);
    if (typeof options.onChange === 'function') options.onChange(edits);
    return true;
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
    const tmp = fdoc().createElement('div');
    tmp.innerHTML = result.pages[0];
    const newEl = tmp.firstElementChild;
    newEl.style.zoom = zoom || 1;
    newEl.classList.toggle('pf-active-page', pageId === currentPage);
    oldEl.replaceWith(newEl);
    try {
      fitWrappedText(newEl, []);
      applyLayerDuplicates(newEl, edits);
      avoidCollisions(newEl, []);
    } catch (error) {
      /* بی‌صدا */
    }
    if (!keepSelection) clearSelection();
    updateOverlay();
  }

  /* ── گام‌های اندازه و جابه‌جایی (همان دکمه‌های نوار شناور) ── */
  function stepSize(direction) {
    if (!selection) return;
    const { pageId, layerId, node, kind } = selection;
    const edit = layerEdit(edits, pageId, layerId) || {};
    if (kind === 'type') {
      const current = Number(edit.fontSize !== undefined ? edit.fontSize : defaultFontSize(node));
      const next = Math.max(6, Math.min(600, current + direction * SIZE_STEP));
      commit(pageId, layerId, { fontSize: next }, `اندازه: ${faNum(next)}`);
    } else {
      const current = Number(edit.scale !== undefined ? edit.scale : 1);
      const next = Math.max(0.1, Math.min(6, current + direction * 0.05));
      commit(pageId, layerId, { scale: Math.round(next * 100) / 100 }, `مقیاس: ${faNum(next * 100)}٪`);
    }
  }

  function stepMove(direction) {
    if (!selection) return;
    const { pageId, layerId } = selection;
    const edit = layerEdit(edits, pageId, layerId) || {};
    const patch = { dx: Number(edit.dx) || 0, dy: Number(edit.dy) || 0 };
    if (direction === 'up') patch.dy -= MOVE_STEP;
    if (direction === 'down') patch.dy += MOVE_STEP;
    if (direction === 'left') patch.dx -= MOVE_STEP;
    if (direction === 'right') patch.dx += MOVE_STEP;
    commit(pageId, layerId, patch, `جابه‌جایی (${faNum(patch.dx)} ، ${faNum(patch.dy)})`);
  }

  /** نگه‌داشتن دکمه = تکرار سریع. */
  function repeatStart(event, action) {
    event.preventDefault();
    event.stopPropagation();
    action();
    clearTimeout(repeatTimer);
    let interval = null;
    repeatTimer = setTimeout(() => {
      interval = setInterval(action, REPEAT_EVERY);
      repeatTimer = interval;
    }, REPEAT_DELAY);
    const frameDoc = fdoc();
    const frameWin = frameDoc.defaultView;
    const hostDoc = root.ownerDocument || document;
    const stop = () => {
      clearTimeout(repeatTimer);
      if (interval) clearInterval(interval);
      repeatTimer = null;
      interval = null;
      frameDoc.removeEventListener('pointerup', stop);
      frameDoc.removeEventListener('pointercancel', stop);
      frameDoc.removeEventListener('pointerleave', stop);
      if (frameWin) {
        frameWin.removeEventListener('pointerup', stop);
        frameWin.removeEventListener('blur', stop);
      }
      hostDoc.removeEventListener('pointerup', stop, true);
      hostDoc.removeEventListener('pointercancel', stop, true);
      if (hostWin) hostWin.removeEventListener('blur', stop);
    };
    const hostWin = hostDoc.defaultView;
    frameDoc.addEventListener('pointerup', stop);
    frameDoc.addEventListener('pointercancel', stop);
    frameDoc.addEventListener('pointerleave', stop);
    if (frameWin) {
      frameWin.addEventListener('pointerup', stop);
      frameWin.addEventListener('blur', stop);
    }
    hostDoc.addEventListener('pointerup', stop, true);
    hostDoc.addEventListener('pointercancel', stop, true);
    if (hostWin) hostWin.addEventListener('blur', stop);
  }

  /* ── درگ با ماوس / نگه‌داشتن با انگشت ── */
  function beginDrag(event, startX, startY) {
    if (!selection) return;
    const elements = layerElements(selection.pageId, selection.layerId);
    if (!elements.length) return;
    const edit = layerEdit(edits, selection.pageId, selection.layerId) || {};
    drag = {
      pageId: selection.pageId,
      layerId: selection.layerId,
      startX,
      startY,
      baseDx: Number(edit.dx) || 0,
      baseDy: Number(edit.dy) || 0,
      scale: cssPerDesign(selection.pageId),
      elements,
      moved: false,
      x: startX,
      y: startY
    };
    toast('برای جابه‌جایی بکشید');
  }

  function cancelDrag() {
    if (!drag) return;
    drag.elements.forEach((element) => {
      element.style.translate = '';
    });
    drag = null;
    updateOverlay();
  }

  function finishDrag(commitIt = true) {
    if (!drag) return;
    const current = drag;
    drag = null;
    current.elements.forEach((element) => { element.style.translate = ''; });
    if (!commitIt || !current.moved) {
      updateOverlay();
      return;
    }
    const dx = Math.round(current.baseDx + (current.x - current.startX) / current.scale);
    const dy = Math.round(current.baseDy + (current.y - current.startY) / current.scale);
    commit(current.pageId, current.layerId, { dx, dy }, `جابه‌جایی: ${faNum(dx)} ، ${faNum(dy)}`);
  }

  function onDragMove(x, y) {
    if (!drag) return;
    const dxCss = x - drag.startX;
    const dyCss = y - drag.startY;
    if (Math.abs(dxCss) + Math.abs(dyCss) > 3) drag.moved = true;
    drag.x = x;
    drag.y = y;
    drag.elements.forEach((element) => {
      element.style.translate = `${dxCss}px ${dyCss}px`;
    });
    const box = overlay && overlay.querySelector('.pf-box');
    if (box) box.style.translate = `${dxCss}px ${dyCss}px`;
  }

  /* ── رویدادهای iframe ── */
  function bindFrameEvents() {
    const d = fdoc();
    if (d.__pfBound) return;
    d.__pfBound = true;

    const hitLayer = (target) => (target && target.closest ? target.closest('[data-layer-id]') : null);

    /* ماوس */
    d.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'touch') return; // مسیر لمسی جداگانه
      const hit = hitLayer(event.target);
      if (!hit) { clearSelection(); return; }
      const pageEl = hit.closest('.psd-page');
      const pageId = pageEl.dataset.template;
      const layerId = hit.dataset.layerId;
      if (!selection || selection.layerId !== layerId || selection.pageId !== pageId) selectLayer(pageId, layerId);
      pointer = { startX: event.clientX, startY: event.clientY, armed: true };
      event.preventDefault();
    });

    d.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      if (drag) { onDragMove(event.clientX, event.clientY); return; }
      if (pointer && pointer.armed) {
        const dist = Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY);
        if (dist > 5) {
          pointer.armed = false;
          beginDrag(event, pointer.startX, pointer.startY);
        }
        return;
      }
      // پیش‌نمایش لایهٔ زیر نشانگر
      const hit = hitLayer(event.target);
      if (hoverBox) {
        if (hit && (!selection || hit.dataset.layerId !== selection.layerId)) {
          const rect = rectInBody(layerElements(hit.closest('.psd-page').dataset.template, hit.dataset.layerId));
          if (rect) {
            hoverBox.style.display = 'block';
            hoverBox.style.cssText += `;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
          }
        } else {
          hoverBox.style.display = 'none';
        }
      }
    });

    d.addEventListener('pointerup', () => {
      pointer = null;
      if (drag) finishDrag(true);
    });
    d.addEventListener('pointercancel', () => {
      pointer = null;
      finishDrag(false);
    });

    // اگر ماوس/انگشت بیرون از بوم رها شود، درگ نباید آویزان بماند
    const hostDoc = root.ownerDocument || document;
    if (!hostDoc.__pfDragBound) {
      hostDoc.__pfDragBound = true;
      hostDoc.addEventListener('pointerup', () => {
        if (!drag) return;
        pointer = null;
        finishDrag(true);
      }, true);
      hostDoc.addEventListener('pointercancel', () => {
        if (!drag) return;
        cancelDrag();
        pointer = null;
      }, true);
      const win = d.defaultView;
      if (win) {
        win.addEventListener('blur', () => {
          if (drag) cancelDrag();
          pointer = null;
        });
      }
    }

    /* لمس: نگه‌داشتن = جابه‌جایی، کشیدن سریع = اسکرول */
    let touch = null;
    d.addEventListener('touchstart', (event) => {
      if (event.touches.length !== 1) return;
      const hit = hitLayer(event.target);
      if (!hit) return;
      const t = event.touches[0];
      const pageEl = hit.closest('.psd-page');
      touch = {
        pageId: pageEl.dataset.template,
        layerId: hit.dataset.layerId,
        startX: t.clientX,
        startY: t.clientY,
        x: t.clientX,
        y: t.clientY,
        dragging: false,
        timer: null
      };
      if (!selection || selection.layerId !== touch.layerId) selectLayer(touch.pageId, touch.layerId);
      touch.timer = setTimeout(() => {
        if (!touch) return;
        touch.dragging = true;
        beginDrag(event, touch.startX, touch.startY);
        if (navigator.vibrate) navigator.vibrate(12);
      }, LONG_PRESS_MS);
    }, { passive: true });

    d.addEventListener('touchmove', (event) => {
      if (!touch) return;
      const t = event.touches[0];
      touch.x = t.clientX;
      touch.y = t.clientY;
      if (!touch.dragging) {
        const dist = Math.hypot(t.clientX - touch.startX, t.clientY - touch.startY);
        if (dist > 10) {
          // کاربر دارد صفحه را اسکرول می‌کند؛ لایه دست نمی‌خورد
          clearTimeout(touch.timer);
          touch = null;
        }
        return;
      }
      event.preventDefault();
      onDragMove(t.clientX, t.clientY);
    }, { passive: false });

    const endTouch = () => {
      if (!touch) return;
      clearTimeout(touch.timer);
      const wasDragging = touch.dragging;
      touch = null;
      if (wasDragging) finishDrag(true);
      else updateOverlay();
    };
    d.addEventListener('touchend', endTouch);
    d.addEventListener('touchcancel', () => {
      if (!touch) return;
      clearTimeout(touch.timer);
      const wasDragging = touch.dragging;
      touch = null;
      if (wasDragging) finishDrag(false);
    });

    d.addEventListener('dblclick', (event) => {
      if (!selection) return;
      if (selection.kind === 'type') {
        openProps(true);
        const field = props.querySelector('[data-field="text"]');
        if (field) { field.focus(); field.select(); }
      } else {
        pickImage();
      }
    });

    d.addEventListener('wheel', (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      zoomMode = 'manual';
      zoom = Math.min(2.5, Math.max(0.15, (zoom || 1) * (event.deltaY > 0 ? 0.92 : 1.08)));
      applyZoom();
    }, { passive: false });

    d.addEventListener('keydown', onKeyDown);
    // اسکرول هیچ‌وقت نباید لایه را جابه‌جا کند
    frame.contentWindow.addEventListener('scroll', () => {
      if (drag) cancelDrag();
      if (overlay) updateOverlay();
    }, { passive: true });
  }

  function onKeyDown(event) {
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (event.key === 'Escape') { clearSelection(); return; }
    if (!selection) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[event.key];
      const { pageId, layerId } = selection;
      const edit = layerEdit(edits, pageId, layerId) || {};
      const step = event.shiftKey ? 10 : 1;
      const patch = { dx: Number(edit.dx) || 0, dy: Number(edit.dy) || 0 };
      if (dir === 'up') patch.dy -= step;
      if (dir === 'down') patch.dy += step;
      if (dir === 'left') patch.dx -= step;
      if (dir === 'right') patch.dx += step;
      commit(pageId, layerId, patch, 'جابه‌جایی با کلید.');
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
        title: PAGE_TITLES[pageId] || pageId,
        text: `${faNum(index + 1)}. ${PAGE_TITLES[pageId] || pageId}`
      });
      chip.onclick = () => {
        currentPage = pageId;
        selection = null;
        renderPages(); renderLayers(); renderProps(); markActivePage();
        scrollToElement(pageElOf(pageId), 14);
        clearOverlay();
      };
      pagesBox.appendChild(chip);
    });
    $('page-name').textContent = PAGE_TITLES[currentPage] || '';
  }

  function renderLayers() {
    const template = templates[currentPage];
    layersBox.innerHTML = '';
    if (!template) {
      layersBox.appendChild(el('div', { class: 'pf-empty' }, 'این صفحه تصویر ثابت است و لایهٔ قابل ویرایش ندارد.'));
      return;
    }
    const flat = walkLayers(template.layers);
    const pageLayerEdits = editsForPage(edits, currentPage).layers;
    // بدون عکس شستی/کابین، عکس‌های طراحی داخل کادر عکس پنهان‌اند (کادر خالی است)
    const slotCfg = UPLOAD_SLOTS[currentPage];
    const hasUpload = Boolean(slotCfg && (currentPage === '5' ? data.panelImage : data.cabinImage));
    const slotHidden = slotCfg && !hasUpload ? hiddenByUpload(template, slotCfg.slot) : new Set();
    const term = search.trim();
    const rows = flat.filter(({ node }) => !term || `${node.name || ''} ${node.path || ''}`.includes(term));
    if (!rows.length) {
      layersBox.appendChild(el('div', { class: 'pf-empty' }, 'لایه‌ای با این نام پیدا نشد.'));
      return;
    }
    // نسخه‌های «کپی لایه» هم مثل بقیه در فهرست دیده می‌شوند (بالای فهرست)
    for (const [dupId, dupEdit] of Object.entries(pageLayerEdits)) {
      if (!dupEdit || !dupEdit.src) continue;
      const source = flat.find((item) => item.node.id === dupEdit.src);
      const name = `کپیِ ${source ? source.node.name || dupEdit.src : dupEdit.src}`;
      const row = el('div', {
        class: 'pf-layer pf-dup',
        'data-selected': selection && selection.layerId === dupId && selection.pageId === currentPage ? '1' : '0',
        'data-hidden': dupEdit.hidden ? '1' : '0'
      });
      const eye = el('button', { class: 'pf-eye', 'data-on': dupEdit.hidden ? '0' : '1', title: dupEdit.hidden ? 'نمایش' : 'پنهان' });
      eye.textContent = dupEdit.hidden ? '○' : '◉';
      eye.onclick = (event) => {
        event.stopPropagation();
        commit(currentPage, dupId, { hidden: dupEdit.hidden ? null : true }, dupEdit.hidden ? 'کپی نمایان شد.' : 'کپی پنهان شد.');
      };
      row.appendChild(eye);
      row.appendChild(el('div', { class: 'pf-thumb pf-type-thumb' }, '⧉'));
      row.appendChild(el('div', { class: 'pf-lname', title: dupId, text: name }));
      row.appendChild(el('span', { class: 'pf-dot', title: 'نسخهٔ کپی' }));
      row.onclick = () => selectLayer(currentPage, dupId);
      layersBox.appendChild(row);
    }

    for (const { node, depth } of rows) {
      const isGroup = node.kind === 'group' || (node.children && node.children.length);
      const edit = node.id ? pageLayerEdits[node.id] : null;
      const ids = isGroup ? leafIdsOf(node) : [node.id];
      const baseHidden = !isGroup && slotHidden.has(node.id);
      const shownForce = Boolean(edit && edit.shown);
      const hidden = Boolean(edit && edit.hidden) || (baseHidden && !shownForce);
      const row = el('div', {
        class: `pf-layer${isGroup ? ' pf-group' : ''}`,
        'data-selected': selection && selection.layerId === node.id && selection.pageId === currentPage ? '1' : '0',
        'data-hidden': hidden ? '1' : '0',
        style: `padding-inline-start:${8 + depth * 11}px`
      });

      const eye = el('button', { class: 'pf-eye', 'data-on': hidden ? '0' : '1', title: hidden ? 'نمایش' : 'پنهان' });
      eye.textContent = hidden ? '○' : '◉';
      eye.onclick = (event) => {
        event.stopPropagation();
        if (isGroup) {
          let next = edits;
          for (const id of ids) next = withLayerEdit(next, currentPage, id, { hidden: !hidden });
          const before = JSON.stringify(edits);
          edits = next;
          if (JSON.stringify(edits) !== before) {
            pushHistory();
            rerenderPage(currentPage, { keepSelection: true });
            renderPages(); renderLayers();
          }
        } else if (baseHidden && !shownForce) {
          commit(currentPage, node.id, { shown: true }, 'عکس طراحی نمایش داده شد.');
        } else if (shownForce) {
          commit(currentPage, node.id, { shown: null, hidden: true }, 'کادر عکس دوباره خالی شد.');
        } else if (hidden) {
          commit(currentPage, node.id, { hidden: null }, 'لایه نمایان شد.');
        } else {
          commit(currentPage, node.id, { hidden: true }, 'لایه پنهان شد.');
        }
      };
      row.appendChild(eye);

      if (isTextNode(node)) {
        row.appendChild(el('div', { class: 'pf-thumb pf-type-thumb' }, 'T'));
      } else if (node.asset || node.order) {
        row.appendChild(el('img', {
          class: 'pf-thumb',
          src: `${LAYERS_BASE}/${currentPage}/${node.asset || `o${String(node.order || 0).padStart(3, '0')}.png`}`,
          alt: '',
          loading: 'lazy'
        }));
      } else {
        row.appendChild(el('div', { class: 'pf-thumb pf-type-thumb' }, '▣'));
      }

      row.appendChild(el('div', { class: 'pf-lname', title: node.path || node.name, text: node.name || node.id }));
      if (edit) row.appendChild(el('span', { class: 'pf-dot', title: 'ویرایش‌شده' }));

      row.onclick = () => {
        if (isGroup) {
          selection = { pageId: currentPage, layerId: node.id, node, kind: 'group' };
          renderLayers(); renderProps(); updateOverlay();
          return;
        }
        selectLayer(currentPage, node.id);
      };
      layersBox.appendChild(row);
    }
  }

  /* ── پنل تنظیمات ── */
  function openProps(force) {
    const panel = $('props-panel');
    if (force || window.innerWidth <= 900) panel.dataset.open = '1';
  }

  function nextDupId(pageId, layerId) {
    const layers = editsForPage(edits, pageId).layers;
    for (let i = 1; i < 200; i += 1) {
      const id = `${layerId}~${i}`;
      if (!layers[id]) return id;
    }
    return `${layerId}~${Date.now() % 1000}`;
  }

  /** یک نسخهٔ دیگر از لایهٔ انتخاب‌شده (کمی پایین‌تر، تا دیده شود). */
  function duplicateLayer() {
    if (!selection) return;
    const { pageId, layerId, node, kind } = selection;
    const source = (layerEdit(edits, pageId, layerId) || {}).src || layerId;
    const srcNode = kind === 'type' ? defaultFontSize(node) : 64;
    const id = nextDupId(pageId, source);
    const before = JSON.stringify(edits);
    edits = withLayerEdit(edits, pageId, id, {
      src: source,
      dx: 0,
      dy: Math.round(Math.max(24, srcNode * 1.4))
    });
    if (JSON.stringify(edits) === before) return;
    pushHistory();
    rerenderPage(pageId, { keepSelection: true });
    renderPages();
    selectLayer(pageId, id);
    toast('یک نسخهٔ کپی ساخته شد؛ حالا آزادانه جابه‌جا/ویرایشش کنید.');
  }

  /** حذف: برای کپی = حذف کامل، برای لایهٔ اصلی = پنهان‌کردن (واگردپذیر). */
  function deleteLayer() {
    if (!selection) return;
    const { pageId, layerId } = selection;
    const edit = layerEdit(edits, pageId, layerId) || {};
    if (edit.src) {
      const before = JSON.stringify(edits);
      edits = withLayerDelete(edits, pageId, layerId);
      if (JSON.stringify(edits) === before) return;
      pushHistory();
      rerenderPage(pageId);
      renderPages(); renderLayers(); renderProps();
      toast('کپی حذف شد (واگرد: Ctrl+Z).');
      return;
    }
    commit(pageId, layerId, { hidden: true }, 'لایه پنهان شد (واگرد: Ctrl+Z).');
    clearSelection();
  }

  function pickImage() {
    if (!selection) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => commit(selection.pageId, selection.layerId, { image: String(reader.result), fit: 'contain' }, 'تصویر لایه عوض شد.');
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function renderProps() {
    props.innerHTML = '';
    $('props-page').textContent = PAGE_TITLES[currentPage] || '';

    if (!selection || selection.kind === 'group') {
      props.appendChild(
        el(
          'div',
          {},
          `<div class="pf-props-head">چطور کار می‌کند؟</div>
           <div class="pf-note">
             ۱) روی هر متن یا عکس در صفحه کلیک کنید.<br/>
             ۲) کنار همان لایه، دکمه‌های <b>−</b> و <b>+</b> برای اندازه و چهار فلش برای
             جابه‌جایی ظاهر می‌شود.<br/>
             ۳) برای متن: دکمهٔ ✎ متن را عوض می‌کند، 🎨 رنگ.<br/>
             ۴) دکمهٔ 👁 لایه را پنهان می‌کند و ↺ آن را به حالت اولیه برمی‌گرداند.<br/>
             ۵) وقتی راضی بودید، «دانلود PDF» را بزنید.
           </div>
           ${selection ? '<div class="pf-note" style="margin-top:10px">این یک گروه است؛ یکی از لایه‌های داخلش را از فهرست راست انتخاب کنید.</div>' : ''}`
        )
      );
      return;
    }

    const { pageId, layerId, node, kind } = selection;
    const edit = layerEdit(edits, pageId, layerId) || {};
    const head = el('div', { class: 'pf-props-head' });
    head.appendChild(el('span', { text: node.name || layerId }));
    const resetBtn = el('button', { text: 'برگشت به اولیه' });
    resetBtn.onclick = () => {
      const before = JSON.stringify(edits);
      edits = withLayerReset(edits, pageId, layerId);
      if (JSON.stringify(edits) === before) return;
      pushHistory();
      rerenderPage(pageId, { keepSelection: true });
      renderPages(); renderLayers(); renderProps();
      toast('لایه به حالت اولیه برگشت.');
    };
    head.appendChild(resetBtn);

    const dupNote = Boolean(edit.src);
    if (!dupNote) {
      const dupBtn = el('button', { text: 'کپی لایه', 'data-act': 'duplicate', title: 'یک نسخهٔ دیگر از همین لایه بساز' });
      dupBtn.onclick = duplicateLayer;
      head.appendChild(dupBtn);
    }
    const delBtn = el('button', {
      text: dupNote ? 'حذف کپی' : 'پنهان‌کردن',
      'data-act': 'delete',
      class: 'pf-danger',
      title: dupNote ? 'این نسخهٔ کپی حذف شود' : 'لایه پنهان شود (با واگرد برمی‌گردد)'
    });
    delBtn.onclick = deleteLayer;
    head.appendChild(delBtn);
    props.appendChild(head);

    const field = (label, control, hint) => {
      const wrap = el('div', { class: 'pf-field' });
      wrap.appendChild(el('label', { text: label }));
      wrap.appendChild(control);
      if (hint) wrap.appendChild(el('div', { class: 'pf-note', text: hint }));
      return wrap;
    };

    if (kind === 'type') {
      const textarea = el('textarea', { 'data-field': 'text' });
      textarea.value = edit.text !== undefined ? edit.text : (layerElements(pageId, layerId)[0]?.textContent || '');
      // نوشتن = دیدن فوری نتیجه روی بوم؛ هر توقف کوتاه یک قدم واگرد می‌شود
      let textTimer = null;
      textarea.oninput = () => {
        clearTimeout(textTimer);
        textTimer = setTimeout(() => commit(pageId, layerId, { text: textarea.value }), 450);
      };
      textarea.onchange = () => {
        clearTimeout(textTimer);
        commit(pageId, layerId, { text: textarea.value }, 'متن تغییر کرد.');
      };
      props.appendChild(field('متن', textarea));

      const weight = el('select');
      const currentWeight = Number(edit.weight || defaultWeight(node));
      for (const file of WEIGHT_FILES) {
        const option = el('option', { value: file.weight });
        option.textContent = `${WEIGHT_LABELS[file.weight] || file.weight} (${file.weight})`;
        if (file.weight === currentWeight) option.selected = true;
        weight.appendChild(option);
      }
      weight.onchange = () => commit(pageId, layerId, { weight: Number(weight.value) }, 'فونت تغییر کرد.');
      props.appendChild(field('ضخامت فونت', weight));

      const colorRow = el('div', { class: 'pf-row' });
      const color = el('input', { type: 'color' });
      color.value = edit.color || defaultColor(node);
      color.onchange = () => commit(pageId, layerId, { color: color.value }, 'رنگ تغییر کرد.');
      colorRow.appendChild(color);
      const black = el('button', { text: 'مشکی' });
      black.onclick = () => commit(pageId, layerId, { color: '#000000' }, 'رنگ مشکی شد.');
      colorRow.appendChild(black);
      props.appendChild(field('رنگ', colorRow));

      const alignRow = el('div', { class: 'pf-seg' });
      for (const [value, label] of [['right', 'راست'], ['center', 'وسط'], ['left', 'چپ']]) {
        const button = el('button', { text: label, class: edit.align === value ? 'pf-on' : '' });
        button.onclick = () => { commit(pageId, layerId, { align: value }, `تراز: ${label}`); renderProps(); };
        alignRow.appendChild(button);
      }
      props.appendChild(field('تراز', alignRow));

      const advanced = el('details', { class: 'pf-advanced' });
      advanced.appendChild(el('summary', { text: 'تنظیمات دقیق‌تر' }));
      const size = el('input', { type: 'number', step: 1, min: 4, max: 600 });
      size.value = Math.round(Number(edit.fontSize !== undefined ? edit.fontSize : defaultFontSize(node)));
      size.onchange = () => commit(pageId, layerId, { fontSize: Number(size.value) }, 'اندازه تغییر کرد.');
      advanced.appendChild(field('اندازه (پیکسل سند)', size));
      const tracking = el('input', { type: 'number', step: 5, min: -200, max: 1000 });
      tracking.value = Math.round(Number(edit.tracking !== undefined ? edit.tracking : defaultTracking(node)));
      tracking.onchange = () => commit(pageId, layerId, { tracking: Number(tracking.value) }, 'فاصلهٔ حروف تغییر کرد.');
      advanced.appendChild(field('فاصلهٔ حروف', tracking));
      props.appendChild(advanced);
    } else {
      const replaceBtn = el('button', { text: 'انتخاب عکس جدید…', class: 'pf-primary' });
      replaceBtn.onclick = pickImage;
      props.appendChild(field('تصویر این لایه', replaceBtn));
      if (edit.image) {
        const revert = el('button', { text: 'برگشت به عکس طراحی' });
        revert.onclick = () => { commit(pageId, layerId, { image: null }); renderProps(); };
        props.appendChild(revert);
      }
      const advanced = el('details', { class: 'pf-advanced' });
      advanced.appendChild(el('summary', { text: 'تنظیمات دقیق‌تر' }));
      const scale = el('input', { type: 'number', step: 0.05, min: 0.05, max: 6 });
      scale.value = edit.scale !== undefined ? edit.scale : 1;
      scale.onchange = () => commit(pageId, layerId, { scale: Number(scale.value) }, 'مقیاس تغییر کرد.');
      advanced.appendChild(field('مقیاس', scale));
      const opacity = el('input', { type: 'number', step: 0.05, min: 0, max: 1 });
      opacity.value = edit.opacity !== undefined ? edit.opacity : 1;
      opacity.onchange = () => commit(pageId, layerId, { opacity: Number(opacity.value) }, 'شفافیت تغییر کرد.');
      advanced.appendChild(field('شفافیت (۰ تا ۱)', opacity));
      props.appendChild(advanced);
    }

    const advanced = el('details', { class: 'pf-advanced' });
    advanced.appendChild(el('summary', { text: 'جابه‌جایی دقیق (پیکسل)' }));
    for (const [key, label] of [['dx', 'افقی'], ['dy', 'عمودی']]) {
      const input = el('input', { type: 'number', step: 1, value: Math.round(Number(edit[key]) || 0) });
      input.onchange = () => commit(pageId, layerId, { [key]: Number(input.value) }, `${label}: ${faNum(input.value)}`);
      advanced.appendChild(field(label, input));
    }
    props.appendChild(advanced);
  }

  /* ── دکمه‌های نوار بالا ── */
  root.querySelector('[data-act="undo"]').onclick = undo;
  root.querySelector('[data-act="redo"]').onclick = redo;
  root.querySelector('[data-act="zoom-in"]').onclick = () => { zoomMode = 'manual'; zoom = Math.min(2.5, (zoom || 1) * 1.12); applyZoom(); };
  root.querySelector('[data-act="zoom-out"]').onclick = () => { zoomMode = 'manual'; zoom = Math.max(0.14, (zoom || 1) / 1.12); applyZoom(); };
  root.querySelector('[data-act="zoom-fit"]').onclick = () => { zoomMode = 'fit'; zoom = 0; applyZoom(); };
  root.querySelector('[data-act="toggle-layers"]').onclick = () => {
    const panel = $('layers-panel');
    panel.dataset.open = panel.dataset.open === '1' ? '0' : '1';
  };
  root.querySelector('[data-act="toggle-props"]').onclick = () => {
    const panel = $('props-panel');
    panel.dataset.open = panel.dataset.open === '1' ? '0' : '1';
  };
  root.querySelector('[data-act="save"]').onclick = () => {
    onSave(cloneEdits(edits));
    status('ویرایش‌ها در همین پیش‌فاکتور ذخیره شد.', 'ok');
  };
  const printBtn = root.querySelector('[data-act="print"]');
  if (printBtn) {
    printBtn.onclick = async () => {
      onSave(cloneEdits(edits));
      status('در حال ساخت PDF…');
      try {
        await onPrint(cloneEdits(edits));
        status('پنجرهٔ چاپ باز شد: «Save as PDF» را بزنید.', 'ok');
      } catch (error) {
        status(`ساخت PDF ناموفق بود: ${error.message}`, 'warn');
      }
    };
  }
  root.querySelector('[data-act="close"]').onclick = () => close();
  $('search').oninput = (event) => { search = event.target.value; renderLayers(); };

  // دکمه‌های بازنشانی در نوار بالا (در منوی «…»)
  const resetPageBtn = el('button', { text: 'بازنشانی این صفحه', title: 'همهٔ ویرایش‌های این صفحه برداشته شود' });
  resetPageBtn.onclick = () => {
    if (!templates[currentPage]) { status('این صفحهٔ تصویری لایه ندارد.', 'warn'); return; }
    if (!confirm(`همهٔ تغییرات صفحهٔ «${PAGE_TITLES[currentPage]}» برداشته شود؟`)) return;
    edits = withPageReset(edits, currentPage);
    pushHistory();
    rerenderPage(currentPage);
    renderPages(); renderLayers(); renderProps(); clearOverlay();
    toast('صفحه به حالت اولیه برگشت.');
  };
  const resetAllBtn = el('button', { text: 'پاک‌کردن همهٔ تغییرات' });
  resetAllBtn.onclick = () => {
    if (!hasEdits(edits)) { status('تغییری وجود ندارد.'); return; }
    if (!confirm('همهٔ تغییرات این پیش‌فاکتور حذف شود؟')) return;
    edits = withAllReset();
    pushHistory();
    pageIds.forEach((id) => templates[id] && rerenderPage(id));
    renderPages(); renderLayers(); renderProps(); clearOverlay();
    toast('همهٔ تغییرات پاک شد.');
  };
  const propsPanel = $('props-panel');
  const extraBar = el('div', { class: 'pf-row', style: 'padding:8px;gap:6px;border-top:1px solid #3a3a3a' });
  extraBar.append(resetPageBtn, resetAllBtn);
  propsPanel.insertBefore(extraBar, props);

  function globalKey(event) {
    if (!root.isConnected) return;
    const tag = (event.target && event.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      onSave(cloneEdits(edits));
      status('ذخیره شد.', 'ok');
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Delete', 'Backspace', 'Escape'].includes(event.key)) {
      onKeyDown(event);
    }
  }
  document.addEventListener('keydown', globalKey);
  const onResize = () => { if (zoomMode === 'fit') applyZoom(); else updateOverlay(); };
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
  // اگر موتور برای جلوگیری از هم‌پوشانی متنی را کمی کوچک کرده، صادقانه بگوییم
  const overlapFixes = (doc.warnings || []).filter(
    (w) => w && typeof w === 'object' && String(w.message || '').includes('هم‌پوشانی')
  ).length;
  if (overlapFixes) toast(`${faNum(overlapFixes)} متن برای جلوگیری از هم‌پوشانی کمی کوچک شد.`);

  const total = editCount(edits);
  status(
    total
      ? `${faNum(total)} تغییر ذخیره‌شده بازیابی شد.`
      : intent === 'print'
        ? 'اگر چیدمان را تغییر نمی‌دهید، مستقیم «دانلود PDF» را بزنید.'
        : 'روی هر لایه بزنید تا دکمه‌های اندازه و جابه‌جایی کنارش ظاهر شود.'
  );

  return {
    root,
    getEdits: () => cloneEdits(edits),
    setEdits: (value) => {
      edits = normalizeEdits(value);
      pageIds.forEach((id) => templates[id] && rerenderPage(id));
      renderPages(); renderLayers(); renderProps(); updateOverlay();
    },
    select: (pageId, layerId) => selectLayer(pageId, layerId),
    close
  };
}
