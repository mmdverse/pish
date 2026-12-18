import { SheetModel } from './formulaEngine.js';
import sheetGraph from './sheetGraph.js';
import sheetLiterals from './sheetLiterals.js';
import itemMeta from './itemMeta.js';

export const DEFAULT_INPUTS = {
  customerName: "",
  projectName: "",
  location: "قم",
  year: 1405,
  month: "آبان",
  usageType: "مسکونی",
  capacity: 6,
  stops: 4,
  floorToFloor: 3.6,
  tallRoofDiff: 0,
  railInstalledByClient: "خیر",
  anchorType: "آهنکشی با دور باز",
  railSpec: "T5T9",
  railBrand: "چیلیک",
  bracketType: "براکت معمولی",
  landingDoorBrand: "یاران",
  doorType: "تلسکوپی",
  doorWidth: 80,
  doorHeight: 200,
  doorLeaves: 2,
  landingDoorSteel: "رنگ کوره",
  cabinDoorSteel: "رنگ کوره",
  doorStatus: "همه درب ها رنگ کوره",
  doorColorType: "کرم کوره",
  cabinDoorsCount: 1,
  cabinDoorPosition: "تونلی",
  cabinPrice: null,
  cabinSteelColor: "استیل نقره ای",
  cabinHeight: "ارتفاع استاندارد",
  cabinStyle: "Economy",
  cabinBody: "گالوانیزه",
  cabinLightLine: "بدون لاین",
  photocellType: "پرده ای",
  counterweightPos: "پشت",
  counterweightOpening: 144,
  cabinPanelPrice: null,
  landingPanelPrice: null,
  landingPanelStatus: "شاسی پیلوت معمولی",
  elevatorType: "گیربکس",
  motorBrand: "بهران بدون انکودر",
  motorPrice: null,
  speed: 1,
  grooves: 4,
  ropeDiameter: 10,
  controllerBrand: "آریان",
  controllerPrice: null,
  drive: "HPmont",
  panelPower: "7.5 KW",
  ups: "ندارد",
  travelCableBrand: "گلشنی",
  bufferType: "پلی اورتان",
  compChain: "ندارد",
  newStandardItems: "اضافه نشود",
  standardNote: "",
  extraNote: "",
  workshopMode: "ندارد",
  landingDoorPrice: null,
  cabinDoorPrice: null,
  manualOverrides: {}
};

// ?v=182 — اخطارهای شیت اکسل (ستون B) و فیلد فرمی که هر کدام به آن مربوط است.
// `target` همان data-field فرم است تا با کلیک روی اخطار، مستقیم به همان فیلد برویم.
export const WARNING_SPECS = [
  { cell: "B32", label: "نوع ریل", target: "railSpec" },
  { cell: "B31", label: "زنجیر جبران", target: "compChain" },
  { cell: "B26", label: "بافر", target: "bufferType" },
  { cell: "B16", label: "موتور", target: "E16" },
  { cell: "B25", label: "تابلو فرمان", target: "motorBrand" },
  { cell: "B28", label: "شاسی", target: "cabinDoorsCount" },
  { cell: "B13", label: "روملس", target: "elevatorType" }
];

// ?v=188 — توضیحات ثابت ستون C در فایل کارفرما (ردیف‌های ۶۸، ۷۴، ۱۱۶، ۱۵۷، ۱۷۳، ۱۷۵، ۱۷۷)
const SHEET_NOTE_STATIC = {
  68: "سیم بکسل کنفی ساخت چین",
  74: "14500پرشیا",
  116: "ناسیس",
  157: "3 توقف راه اندازی و 10 تومان مکانیک",
  173: "بین 4 الی 5 درصد",
  175: "فقط اجناس-قرارداد تفکیکی",
  177: "فقط دستمزد-قرارداد تفکیکی"
};

// ?v=190 — برچسب‌های ستون D اکسل برای ردیف‌های وزنه (D79/D80)؛ در جدول به‌صورت سلول جدا نمایش داده می‌شوند
const SHEET_NOTE_LABELS = { 79: "وزن کابین:", 80: "وزن کارسلیگ:" };

// سلول‌هایی از ستون C که در اکسل فرمول دارند و باید زنده محاسبه شوند
const SHEET_NOTE_CELLS = [61, 62, 64, 79, 80, 151];

// قالب نمایش ستون C در اکسل: صفر به‌صورت «-» و عدد بدون اعشار اضافه
function sheetNoteText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value === 0) return "-";
    return String(Math.round(value * 100) / 100);
  }
  const text = String(value).trim();
  if (!text) return "";
  return text === "0" ? "-" : text;
}

const INPUT_CELLS = {
  customerName: "E4",
  location: "E5",
  year: "E6",
  month: "F6",
  floorToFloor: "E7",
  tallRoofDiff: "E8",
  stops: "E9",
  anchorType: "E10",
  railInstalledByClient: "F10",
  capacity: "E12",
  elevatorType: "E13",
  motorBrand: "F14",
  speed: "E15",
  counterweightPos: "E18",
  cabinStyle: "D18",
  cabinHeight: "D19",
  cabinLightLine: "B19",
  landingDoorHeight: "B20",
  landingDoorBrand: "D20",
  landingDoorSteel: "F20",
  doorLeaves: "C21",
  cabinDoorType: "D21",
  cabinDoorSteel: "F21",
  doorColorType: "B22",
  doorStatus: "D22",
  cabinDoorsCount: "E22",
  cabinDoorPosition: "F22",
  landingPanelStatus: "B24",
  photocellType: "E25",
  bufferType: "E26",
  travelCableBrand: "F26",
  panelPower: "B27",
  drive: "D27",
  ups: "E28",
  railBrand: "E29",
  railSpec: "F29",
  bracketType: "B29",
  counterweightOpening: "E30",
  compChain: "E31",
  newStandardItems: "E32",
  workshopMode: "E33",
  cabinSteelColor: "F19",
  cabinBody: "B18",
  landingDoorWidth: "C20",
  doorWidth: "C20",
  doorType: "D21"
};

const DEFAULT_TRAVEL_PRICES = {
  "گلشنی": 1200000,
  "MKS": 1100000,
  "ردکاوی": 950000,
  "دت وایلر": 1300000,
  "زر کابل": 1200000
};

export const PRICE_SPECS = [
  { key: "motor", field: "motorPrice", cell: "E14", label: "قیمت موتور", catalog: "motorPrices", optionKey: "motorBrand" },
  { key: "cabin", field: "cabinPrice", cell: "E19", label: "قیمت کابین", catalog: "cabinPrices", optionKey: "cabinStyle" },
  { key: "landingDoor", field: "landingDoorPrice", cell: "E20", label: "قیمت درب طبقه", catalog: "landingDoorPrices", optionKey: "landingDoorBrand" },
  { key: "cabinDoor", field: "cabinDoorPrice", cell: "E21", label: "قیمت درب کابین", catalog: "cabinDoorPrices", optionKey: "doorType" },
  { key: "cabinPanel", field: "cabinPanelPrice", cell: "E23", label: "قیمت شاسی کابین" },
  { key: "landingPanel", field: "landingPanelPrice", cell: "E24", label: "قیمت شاسی طبقه" },
  { key: "controller", field: "controllerPrice", cell: "E27", label: "قیمت تابلو فرمان", catalog: "controllerPrices", optionKey: "controllerBrand" }
];

export function resolvePrices(inputs, settings = {}) {
  const unitPrices = settings.unitPrices || {};
  const result = {};
  PRICE_SPECS.forEach((spec) => {
    const manual = num(inputs[spec.field], 0);
    const catalog = spec.catalog ? settings[spec.catalog] || {} : {};
    const option = spec.optionKey ? inputs[spec.optionKey] : null;
    const catalogValue = option && catalog[option] !== undefined && catalog[option] !== null ? num(catalog[option], 0) : null;
    const fallback = num(unitPrices[spec.cell], 0);
    const base = catalogValue !== null && catalogValue > 0 ? catalogValue : fallback;
    const value = manual > 0 ? manual : base;
    result[spec.key] = {
      cell: spec.cell,
      label: spec.label,
      option: option || null,
      value,
      base,
      manual: manual > 0,
      source: manual > 0 ? "form" : "settings"
    };
  });
  return result;
}

const CATEGORY_ROWS = {
  "ریل و متعلقات": [37, 48],
  "درب": [52, 55],
  "مکانیک": [57, 80],
  "الکتریکال": [82, 132],
  "حفاظ‌ها": [134, 136],
  "کارگاهی": [138, 143],
  "اجناس اضافی": [145, 147]
};

export const STAGES = [
  {
    key: "rail",
    title: "ریل و متعلقات",
    itemRows: [37, 50],
    profitRow: 210,
    installRows: [151, 152],
    installProfitRow: 215,
    transportRow: 217,
    totalCell: "B219"
  },
  {
    key: "door",
    title: "درب",
    itemRows: [52, 55],
    profitRow: 230,
    installRows: [153],
    installProfitRow: 234,
    transportRow: 236,
    totalCell: "B238"
  },
  {
    key: "mechanical",
    title: "مکانیک",
    itemRows: [57, 80],
    profitRow: 269,
    installRows: [154],
    installProfitRow: 273,
    transportRow: 275,
    totalCell: "B277"
  },
  {
    key: "electrical",
    title: "الکتریکال",
    itemRows: [82, 132],
    profitRow: 335,
    installRows: [155],
    installProfitRow: 339,
    transportRow: 341,
    totalCell: "B343"
  },
  {
    key: "standard",
    title: "استاندارد و بیمه",
    itemRows: [167, 167],
    profitRow: null,
    installRows: [],
    installProfitRow: null,
    transportRow: null,
    totalCell: "B349"
  },
  {
    key: "special",
    title: "موارد خاص",
    itemCategories: ["حفاظ‌ها", "کارگاهی", "اجناس اضافی"],
    installRows: [157, 159, 160, 161, 162, 169, 170, 171],
    partsProfitRateCell: "H149",
    installProfitRateCell: "H164"
  }
];

const CEIL_TO = 100000;

function ceilTo(value, step = CEIL_TO) {
  return Math.ceil(num(value, 0) / step) * step;
}

// گروه‌بندی «اجرت‌ها» عیناً مثل اکسل (ستون L): اجرت‌ها ۱۵۱–۱۵۵، کارگاهی ۱۵۷،
// اجرت موارد خاص ۱۵۹–۱۶۲ و اجرت اضافی ۱۶۹–۱۷۱ — ردیف‌های خالی اکسل (۱۵۶/۱۵۸/۱۶۳/۱۶۸)
// به‌صورت جداکنندهٔ خودکار بین گروه‌ها ساخته می‌شوند.
export const INSTALL_ROWS = [
  { row: 151, name: "نصب آهنکشی و ریل", category: "اجرت‌ها" },
  { row: 152, name: "کادر وزنه L یا U", category: "اجرت‌ها" },
  { row: 153, name: "نصب درب", category: "اجرت‌ها" },
  { row: 154, name: "نصب مکانیکال", category: "اجرت‌ها" },
  { row: 155, name: "نصب الکتریکال", category: "اجرت‌ها" },
  { row: 157, name: "اجرت نصب کارگاهی", category: "کارگاهی" },
  { row: 145, name: "خرابی کارگاهی", category: "کارگاهی" },
  { row: 159, name: "نصب دال بتنی", category: "اجرت موارد خاص" },
  { row: 160, name: "نصب سکوی کف چاه", category: "اجرت موارد خاص" },
  { row: 161, name: "حفاظ قاب وزنه و نرده روی کابین", category: "اجرت موارد خاص" },
  { row: 162, name: "صفحات زیر درب", category: "اجرت موارد خاص" },
  // ردیف‌های «اجرت اضافی» خالی و آمادهٔ ورود دستی‌اند (مثل ۱۴۶–۱۴۸)
  { row: 169, name: "", category: "اجرت اضافی", blank: true },
  { row: 170, name: "", category: "اجرت اضافی", blank: true },
  { row: 171, name: "", category: "اجرت اضافی", blank: true }
];

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function buildLiterals(settings) {
  const literals = { ...sheetLiterals };
  const unitPrices = (settings && settings.unitPrices) || {};
  Object.keys(unitPrices).forEach((cell) => {
    const v = unitPrices[cell];
    if (v !== null && v !== undefined && v !== "") literals[cell] = num(v);
  });
  const rates = (settings && settings.rates) || {};
  if (rates.partsProfit !== undefined) literals.H149 = num(rates.partsProfit);
  if (rates.installProfit !== undefined) literals.H164 = num(rates.installProfit);
  if (rates.performanceTax !== undefined) literals.H173 = num(rates.performanceTax);
  if (rates.vat !== undefined) literals.H175 = num(rates.vat);
  if (rates.socialInsurance !== undefined) literals.H177 = num(rates.socialInsurance);
  const params = (settings && settings.parameters) || {};
  if (params.advancePaymentRatio !== undefined) literals.B4 = num(params.advancePaymentRatio);
  if (params.transportBase !== undefined) literals.F166 = num(params.transportBase);
  if (params.standardAndInsurance !== undefined) literals.F167 = num(params.standardAndInsurance);
  return literals;
}

function buildInputOverrides(inputs) {
  const overrides = {};
  Object.entries(INPUT_CELLS).forEach(([key, cell]) => {
    const v = inputs[key];
    if (v === undefined || v === null || v === "") return;
    overrides[cell] = v;
  });
  const filled = (v) => v !== undefined && v !== null && v !== "";
  if (filled(inputs.capacity)) overrides.E12 = num(inputs.capacity);
  if (filled(inputs.stops)) overrides.E9 = num(inputs.stops);
  if (inputs.speed !== undefined) overrides.E15 = inputs.speed === 1.6 || inputs.speed === "1.6" ? 1.6 : 1;
  return overrides;
}

export function createModel(rawInputs, settings = {}) {
  const inputs = { ...DEFAULT_INPUTS, ...rawInputs };
  const literals = buildLiterals(settings);
  const baseOverrides = buildInputOverrides(inputs);

  const priceInfo = resolvePrices(inputs, settings);
  const priceOverrides = {};
  Object.values(priceInfo).forEach((info) => {
    priceOverrides[info.cell] = info.value;
  });

  const settingsPriceOverrides = (settings && settings.priceOverrides) || {};
  const overrides = { ...settingsPriceOverrides, ...baseOverrides, ...priceOverrides };

  const manual = inputs.manualOverrides || {};
  Object.entries(manual).forEach(([cell, value]) => {
    if (value === null || value === undefined || value === "") return;
    if (typeof value === "string" && !Number.isFinite(Number(value))) {
      overrides[cell] = value;
    } else {
      overrides[cell] = num(value);
    }
  });
  const travelPrices = { ...DEFAULT_TRAVEL_PRICES, ...((settings && settings.travelCablePrices) || {}) };
  if (inputs.travelCableBrand && travelPrices[inputs.travelCableBrand] !== undefined) {
    overrides.F87 = num(travelPrices[inputs.travelCableBrand]);
  }
  // سه ردیف «اجناس اضافی» (۱۴۶–۱۴۸) مثل اکسل فرمول دارند: قیمت کل = تعداد × قیمت واحد
  // و جمع اقلام (F149) تا ۱۴۸ ادامه دارد تا این سه ردیف هم در سود و جمع کل بیایند.
  const formulas = { ...sheetGraph, E148: "H148*F148", F149: "SUM(E37:E148)" };
  const model = new SheetModel({ formulas, literals, overrides });
  const get = (ref) => {
    try {
      const v = model.getCell(ref);
      return v;
    } catch (err) {
      return null;
    }
  };
  return { inputs, model, get, priceInfo };
}

export function evaluateSheet(rawInputs, settings = {}) {
  const { get } = createModel(rawInputs, settings);
  const cells = {};
  Object.keys(sheetGraph).forEach((ref) => {
    cells[ref] = get(ref);
  });
  return cells;
}

export function calculateInvoice(rawInputs, settings = {}) {
  const { get, priceInfo } = createModel(rawInputs, settings);

  // «خرابی کارگاهی» (۱۴۵) از فهرست اقلام حذف شده و به گروه «کارگاهی» بخش اجرت‌ها رفته است.
  const items = itemMeta
    .filter((meta) => meta.row <= 147 && meta.row !== 145)
    .map((meta) => {
      const qty = num(get(`H${meta.row}`), 0);
      const unitPrice = num(get(`F${meta.row}`), 0);
      const total = num(get(`E${meta.row}`), 0);
      return {
        row: meta.row,
        category: meta.category,
        name: meta.name,
        qty: Math.round(qty * 1000) / 1000,
        unit: meta.unit,
        unitPrice,
        total
      };
    });

  const blankRows = [146, 147, 148].map((row) => ({
    row,
    category: "اجناس اضافی",
    name: "",
    qty: Math.round(num(get(`H${row}`), 0) * 1000) / 1000,
    unit: "",
    unitPrice: num(get(`F${row}`), 0),
    total: num(get(`E${row}`), 0),
    blank: true
  }));

  const installItems = INSTALL_ROWS.map((row) => ({
    row: row.row,
    blank: row.blank === true,
    category: row.category,
    name: row.name,
    qty: Math.round(num(get(`H${row.row}`), 0) * 1000) / 1000,
    unit: get(`G${row.row}`) || "عدد",
    unitPrice: num(get(`F${row.row}`), 0),
    total: num(get(`E${row.row}`), 0)
  }));

  const partsSubtotal = num(get("F149"), 0);
  const partsProfit = num(get("E149"), 0);
  const installSubtotal = num(get("F164"), 0);
  const installProfit = num(get("E164"), 0);
  const transportCost = num(get("E166"), 0);
  const stdCost = num(get("E167"), 0);
  const flatGrandTotal = num(get("B179"), 0);

  const paymentPlan = [
    { key: "advance", label: "پیش‌پرداخت (نقد)", value: num(get("AH5"), 0) },
    { key: "panel", label: "هنگام تحویل تابلو فرمان", value: num(get("AH6"), 0) },
    { key: "step3", label: "قسط سوم", value: num(get("AH7"), 0) },
    { key: "step4", label: "قسط چهارم", value: num(get("AH8"), 0) },
    { key: "step5", label: "قسط پنجم", value: num(get("AH9"), 0) },
    { key: "step6", label: "تسویه نهایی", value: num(get("AH10"), 0) }
  ];

  // ?v=182 — هر اخطار اکسل به همراه فیلد فرمی که کاربر باید برای رفع آن بررسی کند
  const warningItems = [];
  WARNING_SPECS.forEach((spec) => {
    const value = get(spec.cell);
    if (typeof value !== "string") return;
    const text = value.trim();
    if (!text || text === "-") return;
    warningItems.push({ cell: spec.cell, label: spec.label, target: spec.target, text });
  });
  const warnings = warningItems.map((w) => `${w.label}: ${w.text}`);
  // ?v=189 — ستون «توضیحات» (C) شیت اکسل: یادداشت‌های ثابت کارفرما + سلول‌های فرمولی
  // (وزن کابین C79، وزن کارسلیگ C80، کارسلینگ C61/C62، سیم بکسل کنفی C64، ریل کنج C151)
  // برای ردیف‌های وزنه، برچسب ستون D اکسل («وزن کابین:») هم کنار عدد می‌آید تا مثل خود اکسل خوانده شود.
  const sheetNotes = { ...SHEET_NOTE_STATIC };
  SHEET_NOTE_CELLS.forEach((row) => {
    const text = sheetNoteText(get(`C${row}`));
    if (text !== "") sheetNotes[row] = text;
  });
  // ?v=190 —عنوان (ستون D اکسل) از مقدار (ستون C) جدا می‌شود تا مثل اکسل دو سلول جدا باشد
  const noteLabels = { ...SHEET_NOTE_LABELS };

  const itemByRow = new Map(items.map((it) => [it.row, it]));
  const installByRow = new Map(installItems.map((it) => [it.row, it]));

  const readRow = (map, row) => {
    const found = map.get(row);
    if (found) return found;
    return {
      row,
      category: get(`L${row}`) || "",
      name: get(`I${row}`) || "",
      qty: num(get(`H${row}`), 0),
      unit: get(`G${row}`) || "عدد",
      unitPrice: num(get(`F${row}`), 0),
      total: num(get(`E${row}`), 0)
    };
  };

  const stages = STAGES.map((stage) => {
    if (stage.itemCategories) {
      const rows = itemMeta
        .filter((meta) => meta.row <= 147 && stage.itemCategories.includes(meta.category))
        .map((meta) => meta.row);
      const stageItems = rows.map((row) => readRow(itemByRow, row));
      const installs = stage.installRows.map((row) => readRow(installByRow, row));
      const partsBase = stageItems.reduce((sum, it) => sum + it.total, 0);
      const partsRate = num(get(stage.partsProfitRateCell), 0);
      const installBase = installs.reduce((sum, it) => sum + it.total, 0);
      const installRate = num(get(stage.installProfitRateCell), 0);
      const profitAmount = partsBase * partsRate;
      const installProfitAmount = installBase * installRate;
      return {
        key: stage.key,
        title: stage.title,
        items: stageItems,
        profit: { base: partsBase, rate: partsRate, amount: profitAmount, total: ceilTo(partsBase + profitAmount) },
        installs,
        installProfit: { base: installBase, rate: installRate, amount: installProfitAmount, total: ceilTo(installBase + installProfitAmount) },
        transport: null,
        total: ceilTo(partsBase + profitAmount + installBase + installProfitAmount)
      };
    }
    const [from, to] = stage.itemRows;
    const stageItems = [];
    const knownRows = new Set(itemMeta.map((meta) => meta.row));
    for (let row = from; row <= to; row += 1) {
      if (knownRows.has(row)) stageItems.push(readRow(itemByRow, row));
    }
    const installs = stage.installRows.map((row) => readRow(installByRow, row));
    const profitRow = stage.profitRow;
    const installProfitRow = stage.installProfitRow;
    const transportRow = stage.transportRow;
    return {
      key: stage.key,
      title: stage.title,
      items: stageItems,
      profit: profitRow
        ? {
            row: profitRow,
            base: num(get(`F${profitRow}`), 0),
            rate: num(get(`H${profitRow}`), 0),
            amount: num(get(`E${profitRow}`), 0),
            total: num(get(`B${profitRow}`), 0)
          }
        : null,
      installs,
      installProfit: installProfitRow
        ? {
            row: installProfitRow,
            base: num(get(`F${installProfitRow}`), 0),
            rate: num(get(`H${installProfitRow}`), 0),
            amount: num(get(`E${installProfitRow}`), 0),
            total: num(get(`B${installProfitRow}`), 0)
          }
        : null,
      transport: transportRow
        ? {
            row: transportRow,
            qty: num(get(`H${transportRow}`), 0),
            base: num(get(`F${transportRow}`), 0),
            amount: num(get(`E${transportRow}`), 0)
          }
        : null,
      total: num(get(stage.totalCell), 0)
    };
  });

  const specialStage = stages.find((stage) => stage.key === "special");
  const excelBreakdownTotal = num(get("B351"), 0);
  const breakdownTotal = num(get("B351"), 0) + (specialStage ? specialStage.total : 0);
  const grandTotal = breakdownTotal;

  const specCells = [
    "E11", "F11", "F30", "E16", "E17", "R26", "U28", "S26", "T26",
    "B14", "B13", "B16", "R24", "R28", "B30", "U11", "S12", "B25", "B26", "B28", "B31", "B32"
  ];
  const spec = {};
  specCells.forEach((ref) => {
    spec[ref] = get(ref);
  });

  return {
    spec,
    stages,
    breakdownTotal,
    excelBreakdownTotal,
    meta: {
      railLength: num(get("E11"), 0),
      effectiveRailLength: num(get("F11"), 0),
      motorTypeSuggestion: get("R24"),
      motorPower: typeof get("T26") === "number" ? `${get("T26")} KW` : get("T26"),
      ropeDiameter: num(get("U28"), 0),
      motorAmps: get("S26"),
      motorGrooves: get("R26"),
      motorRope: get("U28"),
      motorEncoder: get("R28"),
      counterweightDims: num(get("F30"), 0),
      counterweightStatus: get("B30"),
      motorSummary: get("B14"),
      panelSummary: get("U11"),
      driveSuggestion: get("S12"),
      railLengthValue: spec.E11,
      effectiveRailLengthValue: spec.F11,
      counterweightDimsValue: spec.F30,
      motorGroovesValue: spec.E16,
      motorRopeValue: spec.E17,
      motorPowerValue: spec.T26,
      motorAmpsValue: spec.S26,
      motorKindValue: spec.R24,
      counterweightStatusValue: spec.B30,
      panelPowerValue: spec.U11
    },
    items: [...items, ...blankRows],
    installItems,
    priceInfo,
    paymentPlan,
    warnings,
    warningItems,
    sheetNotes,
    noteLabels,
    summary: {
      partsSubtotal,
      partsProfit,
      installSubtotal,
      installProfit,
      transportCost,
      stdCost,
      grandTotal,
      flatGrandTotal,
      breakdownTotal,
      installCostProject: num(get("B184"), 0),
      installCostWithStandard: num(get("B187"), 0),
      perStop: num(get("B183"), 0),
      perStopWithStandard: num(get("B186"), 0),
      performanceTaxBase: num(get("F173"), 0),
      vatBase: num(get("F175"), 0),
      socialInsuranceBase: num(get("F177"), 0),
      performanceTax: num(get("E173"), 0),
      vat: num(get("E175"), 0),
      socialInsurance: num(get("E177"), 0)
    }
  };
}

export function getCategories() {
  return CATEGORY_ROWS;
}

export { sheetGraph, sheetLiterals, itemMeta };
