import { SheetModel } from './formulaEngine.js';
import sheetGraph from './sheetGraph.js';
import sheetLiterals from './sheetLiterals.js';
import itemMeta from './itemMeta.js';
import { doorOverrideValue } from './doorPriceOverrides.js';
import { controllerConfigPrice, railInstallFormula, mechanicFormula, heightAddonDelta } from './priceTableWiring.js';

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
  railCabin: "T5",
  railCw: "T9",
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
// ?v=207 — چیدمان بلوک «ریل و موتور» دقیقاً مطابق شیت اکسل (Price Analysis Of Important Parts)
export const PRICE_ANALYSIS_RAIL = {
  brands: [
    { title: "سوپرساورا چین", cell: "N22" },
    { title: "چیلیک", cell: "O22" },
    { title: "M.F", cell: "P22" }
  ],
  rows: [
    { model: "T5", modelCell: "Q24", cells: ["N24", "O24", "P24"] },
    { model: "T9", modelCell: "Q26", cells: ["N26", "O26", "P26"] },
    { model: "T16T90", modelCell: "Q28", cells: ["N28", "O28", "P28"] },
    { model: "T16T89", modelCell: "Q29", cells: ["N29", "O29", "P29"] }
  ]
};

// ردیف‌های برچسب/مقدار موتور؛ ترتیب از راست به چپ: U، T، S، R
// ?v=213 — خانه‌های جدول‌های «استیل درب‌ها»، «درب»، «کابین» و «تابلو فرمان» (فقط مقدار، برای نمایش)
export const PRICE_ANALYSIS_CELLS = [
  // استیل درب‌ها
  "U16", "T16", "S16", "R16", "Q16", "P16", "O16", "N16", "N17", "R17",
  "N19", "P19", "R19", "T19", "O20", "N20", "S20", "R20",
  // درب
  "N11", "O11", "P11", "Q11", "R11", "E20", "E21",
  // کابین
  "U6", "T6", "S6", "R6", "Q6", "P6", "O6", "E19",
  // تابلو فرمان
  "U11", "T11", "S11", "E27"
];

export const PRICE_ANALYSIS_MOTOR = [
  [
    { label: "برند موتور:", cell: "U24" },
    { label: "ظرفیت:", cell: "T24" },
    { label: "سرعت:", cell: "S24" },
    { label: "نوع موتور:", cell: "R24" }
  ],
  [
    { label: "قطر فلکه:", cell: "U26" },
    { label: "توان:", cell: "T26" },
    { label: "آمپر:", cell: "S26" },
    { label: "تعداد شیار:", cell: "R26" }
  ],
  [
    { label: "قطر سیم بکسل:", cell: "U28" },
    { label: "نهایت کورس:", cell: "T28" },
    { label: "گام فلکه:", cell: "S28" },
    { label: "انکودر:", cell: "R28" }
  ]
];

// ?v=219 — ردیف‌های قیمت ریل (E37:F40 در اکسل) برای بررسی «قیمت خالی»
export const RAIL_PRICE_ROWS = [
  { row: 37, label: "ریل T5" },
  { row: 38, label: "ریل T9" },
  { row: 39, label: "ریل T16T90" },
  { row: 40, label: "ریل T16T89" }
];

export const WARNING_SPECS = [
  { cell: "B32", label: "نوع ریل", target: "railCabin" },
  { cell: "B31", label: "زنجیر جبران", target: "compChain" },
  { cell: "B26", label: "بافر", target: "bufferType" },
  { cell: "B16", label: "موتور", target: "E16" },
  { cell: "B25", label: "تابلو فرمان", target: "motorBrand" },
  { cell: "B28", label: "شاسی", target: "cabinDoorsCount" },
  { cell: "B13", label: "روملس", target: "elevatorType" }
];

// ?v=191 — توضیحات پیش‌فرض ستون C (متن‌های ثابت کارفرما و سلول‌های «-») حذف شد؛
// فقط دو ردیف وزنه می‌مانند که به‌صورت دو سلول «عنوان | مقدار» نمایش داده می‌شوند.
const SHEET_NOTE_STATIC = {};

// ?v=190 — برچسب‌های ستون D اکسل برای ردیف‌های وزنه (D79/D80)؛ در جدول به‌صورت سلول جدا نمایش داده می‌شوند
const SHEET_NOTE_LABELS = { 81: "وزن کابین:", 82: "وزن کارسلینگ:" };

// سلول‌های ستون C که باید زنده محاسبه شوند (فقط وزن کابین و وزن کارسلینگ)
const SHEET_NOTE_CELLS = [81, 82];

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
  railBrand: "D29",
  railCabin: "E29",
  railCw: "F29",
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
  // ?v=217 — قیمت این چهار قلم مثل «Price Analysis Of Important Parts» در اکسل از فرمول می‌آید
  { key: "cabin", field: "cabinPrice", cell: "E19", label: "قیمت کابین", catalog: "cabinPrices", optionKey: "cabinStyle", formulaCell: "N7" },
  { key: "landingDoor", field: "landingDoorPrice", cell: "E20", label: "قیمت درب طبقه", catalog: "landingDoorPrices", optionKey: "landingDoorBrand", formulaCell: "N12" },
  { key: "cabinDoor", field: "cabinDoorPrice", cell: "E21", label: "قیمت درب کابین", catalog: "cabinDoorPrices", optionKey: "doorType", formulaCell: "Q12" },
  { key: "cabinPanel", field: "cabinPanelPrice", cell: "E23", label: "قیمت شاسی کابین" },
  { key: "landingPanel", field: "landingPanelPrice", cell: "E24", label: "قیمت شاسی طبقه" },
  { key: "controller", field: "controllerPrice", cell: "E27", label: "قیمت تابلو فرمان", catalog: "controllerPrices", optionKey: "controllerBrand", formulaCell: "S12", formulaNoteOff: true }
];

export function resolvePrices(inputs, settings = {}) {
  const unitPrices = settings.unitPrices || {};
  const result = {};
  /* ?v=253 — فیلد خالیِ فرم یعنی «پیش‌فرض موتور»؛ کلید جدول تابلو فرمان هم باید
     با همان مقدار مؤثر ساخته شود، وگرنه هیچ ترکیبی پیدا نمی‌شود. */
  const effective = (key) => {
    const value = inputs ? inputs[key] : undefined;
    return value === undefined || value === null || value === "" ? DEFAULT_INPUTS[key] : value;
  };
  PRICE_SPECS.forEach((spec) => {
    const manual = num(inputs[spec.field], 0);
    const catalog = spec.catalog ? settings[spec.catalog] || {} : {};
    const option = spec.optionKey ? inputs[spec.optionKey] : null;
    const catalogValue = option && catalog[option] !== undefined && catalog[option] !== null ? num(catalog[option], 0) : null;
    const fallback = num(unitPrices[spec.cell], 0);
    /* ?v=253 — تابلو فرمان به‌تفکیک «نوع آسانسور + درایو + توان» قیمت می‌خورد (جدول کارفرما) */
    const configPrice =
      spec.key === "controller"
        ? controllerConfigPrice(settings, {
            controllerBrand: effective("controllerBrand"),
            elevatorType: effective("elevatorType"),
            drive: effective("drive"),
            panelPower: effective("panelPower")
          })
        : null;
    const base = configPrice !== null && configPrice > 0
      ? configPrice
      : catalogValue !== null && catalogValue > 0
        ? catalogValue
        : fallback;
    const value = manual > 0 ? manual : base;
    result[spec.key] = {
      key: spec.key,
      cell: spec.cell,
      formulaCell: spec.formulaCell || null,
      formulaNoteOff: spec.formulaNoteOff === true,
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
  "ریل و متعلقات": [37, 50],
  "درب": [54, 57],
  "مکانیک": [59, 82],
  "الکتریکال": [84, 134],
  "حفاظ‌ها": [136, 138],
  "کارگاهی": [140, 145],
  "اجناس اضافی": [147, 149]
};

export const STAGES = [
  {
    key: "rail",
    title: "ریل و متعلقات",
    titleEn: "Elevator Guide Rail",
    itemRows: [37, 52],
    profitRow: 214,
    installRows: [153, 154],
    installProfitRow: 219,
    transportRow: 221,
    totalCell: "B223"
  },
  {
    key: "door",
    title: "درب",
    titleEn: "Elevator Door Installation",
    itemRows: [54, 57],
    profitRow: 234,
    installRows: [155],
    installProfitRow: 238,
    transportRow: 240,
    totalCell: "B242"
  },
  {
    key: "mechanical",
    title: "مکانیک",
    titleEn: "Elevator Mechanical System",
    itemRows: [59, 82],
    profitRow: 273,
    installRows: [156],
    installProfitRow: 277,
    transportRow: 279,
    totalCell: "B281"
  },
  {
    key: "electrical",
    title: "الکتریکال",
    titleEn: "Elevator Electrical Equipment",
    itemRows: [84, 134],
    profitRow: 339,
    installRows: [157],
    installProfitRow: 343,
    transportRow: 345,
    totalCell: "B347"
  },
  {
    key: "standard",
    title: "استاندارد و بیمه",
    titleEn: "Safety Rules For The Construction And Installation Of Lifts",
    itemRows: [169, 169],
    profitRow: null,
    installRows: [],
    installProfitRow: null,
    transportRow: null,
    totalCell: "B353"
  },
  {
    key: "special",
    title: "موارد خاص",
    itemCategories: ["حفاظ‌ها", "کارگاهی", "اجناس اضافی"],
    installRows: [159, 161, 162, 163, 164, 171, 172, 173],
    partsProfitRateCell: "H151",
    installProfitRateCell: "H166"
  }
];

// ردیف‌های خالی «اجناس اضافی» که کاربر می‌تواند پر کند (۱۴۸ و ۱۴۹ در اکسل، ۱۵۰ در اپ)
export const EXTRA_ITEM_ROWS = [148, 149, 150];

const CEIL_TO = 100000;

function ceilTo(value, step = CEIL_TO) {
  return Math.ceil(num(value, 0) / step) * step;
}

// گروه‌بندی «اجرت‌ها» عیناً مثل اکسل (ستون L): اجرت‌ها ۱۵۱–۱۵۵، کارگاهی ۱۵۷،
// اجرت موارد خاص ۱۵۹–۱۶۲ و اجرت اضافی ۱۶۹–۱۷۱ — ردیف‌های خالی اکسل (۱۵۶/۱۵۸/۱۶۳/۱۶۸)
// به‌صورت جداکنندهٔ خودکار بین گروه‌ها ساخته می‌شوند.
export const INSTALL_ROWS = [
  { row: 153, name: "نصب آهنکشی و ریل", category: "اجرت‌ها" },
  { row: 154, name: "کادر وزنه L یا U", category: "اجرت‌ها" },
  { row: 155, name: "نصب درب", category: "اجرت‌ها" },
  { row: 156, name: "نصب مکانیکال", category: "اجرت‌ها" },
  { row: 157, name: "نصب الکتریکال", category: "اجرت‌ها" },
  { row: 159, name: "اجرت نصب کارگاهی", category: "کارگاهی" },
  { row: 147, name: "خرابی کارگاهی", category: "کارگاهی" },
  { row: 161, name: "نصب دال بتنی", category: "اجرت موارد خاص" },
  { row: 162, name: "نصب سکوی کف چاه", category: "اجرت موارد خاص" },
  { row: 163, name: "حفاظ قاب وزنه و نرده روی کابین", category: "اجرت موارد خاص" },
  { row: 164, name: "صفحات زیر درب", category: "اجرت موارد خاص" },
  // ردیف‌های «اجرت اضافی» خالی و آمادهٔ ورود دستی‌اند (مثل ۱۴۶–۱۴۸)
  { row: 171, name: "", category: "اجرت اضافی", blank: true },
  { row: 172, name: "", category: "اجرت اضافی", blank: true },
  { row: 173, name: "", category: "اجرت اضافی", blank: true }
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
  if (rates.partsProfit !== undefined) literals.H151 = num(rates.partsProfit);
  if (rates.installProfit !== undefined) literals.H166 = num(rates.installProfit);
  if (rates.performanceTax !== undefined) literals.H175 = num(rates.performanceTax);
  if (rates.vat !== undefined) literals.H177 = num(rates.vat);
  if (rates.socialInsurance !== undefined) literals.H179 = num(rates.socialInsurance);
  const params = (settings && settings.parameters) || {};
  if (params.advancePaymentRatio !== undefined) literals.B4 = num(params.advancePaymentRatio);
  if (params.transportBase !== undefined) literals.F168 = num(params.transportBase);
  if (params.standardAndInsurance !== undefined) literals.F169 = num(params.standardAndInsurance);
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
  /* ?v=254 — فیلد «ارتفاع درب» فرم در doorHeight است ولی شیت از B20 می‌خواند؛
     تا قبل از این، انتخاب ۲۱۰/۲۲۰/۲۳۰/۲۴۰ هیچ اثری روی قیمت درب نداشت. */
  if (!filled(inputs.landingDoorHeight) && filled(inputs.doorHeight)) {
    overrides.B20 = num(inputs.doorHeight);
  }
  if (filled(inputs.capacity)) overrides.E12 = num(inputs.capacity);
  if (filled(inputs.stops)) overrides.E9 = num(inputs.stops);
  if (inputs.speed !== undefined) overrides.E15 = inputs.speed === 1.6 || inputs.speed === "1.6" ? 1.6 : 1;
  return overrides;
}

// ?v=200 — نوع ریل به دو فیلد مستقل (کابین/کادر وزنه) شکسته شد؛ فاکتورهای ذخیره‌شده
// نسخهٔ قبل یک مقدار ترکیبی (T5T9/T5T16/T9T16) دارند که اینجا به دو فیلد تبدیل می‌شود.
const LEGACY_RAIL_SPEC = {
  T5T9: ["T5", "T9"],
  T5T16: ["T5", "T16T90"],
  T9T16: ["T9", "T16T90"]
};

export function migrateLegacyRail(inputs) {
  if (!inputs) return inputs;
  const hasNew = (inputs.railCabin !== undefined && inputs.railCabin !== "") || (inputs.railCw !== undefined && inputs.railCw !== "");
  const legacy = inputs.railSpec;
  if (hasNew || !legacy) return inputs;
  const pair = LEGACY_RAIL_SPEC[String(legacy).replace(/\s+/g, "").toUpperCase()] || LEGACY_RAIL_SPEC.T5T9;
  return { ...inputs, railCabin: pair[0], railCw: pair[1] };
}

// ?v=217 — قیمت‌های «تحلیل اکسل» زیر این مقدار آستانه، جای‌نگهدار (مثل 999 = استعلام) هستند
const EXCEL_PRICE_MIN = 1000000;

export function createModel(rawInputs, settings = {}) {
  const inputs = { ...DEFAULT_INPUTS, ...migrateLegacyRail(rawInputs) };
  const literals = buildLiterals(settings);
  const baseOverrides = buildInputOverrides(inputs);

  const priceInfo = resolvePrices(inputs, settings);

  const manual = inputs.manualOverrides || {};
  const travelPrices = { ...DEFAULT_TRAVEL_PRICES, ...((settings && settings.travelCablePrices) || {}) };
  /* ?v=253 — برند تراول کابل در فرم ممکن است خالی باشد؛ در آن حالت شیت خودش
     برند پیش‌فرض (F26) را می‌گذارد، پس قیمتِ جدول باید برای همان برند اعمال شود. */
  let travelBrandInput = inputs.travelCableBrand;
  // سه ردیف «اجناس اضافی» (۱۴۶–۱۴۸) مثل اکسل فرمول دارند: قیمت کل = تعداد × قیمت واحد
  // و جمع اقلام (F149) تا ۱۴۸ ادامه دارد تا این سه ردیف هم در سود و جمع کل بیایند.
  const formulas = {
    ...sheetGraph,
    E150: "H150*F150",
    F151: "SUM(E37:E150)",
    /* ?v=253 — این دو ردیف از جدول قیمت‌های کارفرما مقدار می‌گیرند
       (آهنکشی و ریل = F153، مکانیک = F156). با پیش‌فرض‌ها دقیقاً همان فرمول شیت است. */
    F153: railInstallFormula(settings),
    F156: mechanicFormula(settings)
  };

  const buildModel = () => {
    const priceOverrides = {};
    Object.values(priceInfo).forEach((info) => {
      priceOverrides[info.cell] = info.value;
    });
    const settingsPriceOverrides = (settings && settings.priceOverrides) || {};
    const overrides = { ...settingsPriceOverrides, ...baseOverrides, ...priceOverrides };
    Object.entries(manual).forEach(([cell, value]) => {
      if (value === null || value === undefined || value === "") return;
      if (typeof value === "string" && !Number.isFinite(Number(value))) {
        overrides[cell] = value;
      } else {
        overrides[cell] = num(value);
      }
    });
    if (travelBrandInput && travelPrices[travelBrandInput] !== undefined) {
      overrides.F89 = num(travelPrices[travelBrandInput]);
    }
    return new SheetModel({ formulas, literals, overrides });
  };

  // پاس اول با قیمت‌های کاتالوگ/دستی، تا خروجی فرمول‌های تحلیل اکسل خوانده شود
  let model = buildModel();

  // ?v=253 — اگر فرم برند تراول کابل نداشت، برندِ خودِ شیت را بگیر و یک پاس دوباره بزن
  if (!travelBrandInput) {
    try {
      const sheetBrand = model.getCell("F26");
      if (sheetBrand) {
        travelBrandInput = String(sheetBrand);
        model = buildModel();
      }
    } catch (err) {
      /* بی‌خیال: همان فرمول شیت جواب می‌دهد */
    }
  }

  // ?v=222 — کلید ردیف لیست قیمت درب‌ها از خودِ شیت خوانده می‌شود (N11/O11/P11/Q11/R11)؛
  // فیلدهای فرم ممکن است خالی باشند و در آن حالت مقدار پیش‌فرض مرورگر برند/نوع درست را نمی‌دهد.
  const sheetDoorKeyInputs = (() => {
    const safe = (ref, fallback) => {
      try {
        const v = model.getCell(ref);
        return v === null || v === undefined || v === "" ? fallback : v;
      } catch (err) {
        return fallback;
      }
    };
    return {
      doorHeight: safe("R11", inputs.doorHeight),
      landingDoorBrand: safe("N11", inputs.landingDoorBrand),
      doorType: safe("O11", inputs.doorType),
      doorWidth: safe("P11", inputs.doorWidth),
      doorLeaves: safe("Q11", inputs.doorLeaves)
    };
  })();

  // پاس دوم: اگر کاربر قیمتی دستی وارد نکرده باشد، قیمت از فرمول اکسل می‌آید
  // (N7 کابین، N12 درب طبقه، Q12 درب کابین، S12 تابلو فرمان). اگر فرمول متنی/جای‌نگهدار
  // برگرداند (مثل «نداریم» یا 999)، قیمت کاتالوگ می‌ماند و متن فرمول به‌عنوان یادداشت نشان داده می‌شود.
  let changed = false;
  Object.values(priceInfo).forEach((info) => {
    if (!info.formulaCell) return;
    let raw = null;
    try {
      raw = model.getCell(info.formulaCell);
    } catch (err) {
      raw = null;
    }
    info.formula = raw;
    if (info.manual) return;
    // ?v=222 — اگر برای همین درب (ارتفاع/برند/نوع/عرض/لته) قیمت دستی در لیست قیمت‌ها ثبت شده باشد،
    // همان اولویت دارد: بالاتر از فرمول اکسل، پایین‌تر از قیمتی که کاربر مستقیم در فرم نوشته است.
    const doorManual = info.key === "landingDoor"
      ? doorOverrideValue(settings, sheetDoorKeyInputs, "floor")
      : info.key === "cabinDoor"
        ? doorOverrideValue(settings, sheetDoorKeyInputs, "cabin")
        : null;
    if (doorManual) {
      if (info.value !== doorManual) {
        info.value = doorManual;
        info.source = "doorList";
        changed = true;
      }
      return;
    }
    const numeric = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(numeric) && numeric > EXCEL_PRICE_MIN) {
      /* ?v=254 — ردیف «قیمت اضافهٔ ارتفاع» جدول کارفرما، جای مبلغ سخت‌کد N12/Q12 */
      const heightWhich = info.key === "landingDoor" ? "floor" : info.key === "cabinDoor" ? "cabin" : null;
      const addonDelta = heightWhich ? heightAddonDelta(settings, sheetDoorKeyInputs.doorHeight, heightWhich) : 0;
      const finalValue = numeric + addonDelta;
      if (info.value !== finalValue) {
        info.value = finalValue;
        info.source = "excel";
        changed = true;
      }
    } else if (!info.formulaNoteOff) {
      const text = typeof raw === "string" ? raw.trim() : "";
      info.formulaNote = text && text !== "-" ? text : "استعلام";
    }
  });
  if (changed) model = buildModel();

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
  const { inputs, get, priceInfo } = createModel(rawInputs, settings);

  // «خرابی کارگاهی» (۱۴۵) از فهرست اقلام حذف شده و به گروه «کارگاهی» بخش اجرت‌ها رفته است.
  const items = itemMeta
    .filter((meta) => meta.row <= 149 && meta.row !== 147 /* خرابی کارگاهی در ۱۲۴ */)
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

  const blankRows = [148, 149, 150].map((row) => ({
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

  const partsSubtotal = num(get("F151"), 0);
  const partsProfit = num(get("E151"), 0);
  const installSubtotal = num(get("F166"), 0);
  const installProfit = num(get("E166"), 0);
  const transportCost = num(get("E168"), 0);
  const stdCost = num(get("E169"), 0);
  const flatGrandTotal = num(get("B181"), 0);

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
    // ?v=243 — اخطار «نوع ریل» (B32) پائین‌تر با متن دقیق و بر اساس دو فیلد جدا ساخته می‌شود
    if (spec.cell === "B32") return;
    const value = get(spec.cell);
    if (typeof value !== "string") return;
    const text = value.trim();
    if (!text || text === "-") return;
    warningItems.push({ cell: spec.cell, label: spec.label, target: spec.target, text });
  });

  // ?v=243 — «نوع ریل کابین و کادر وزنه» (سلول B32 اکسل ۱۲۵) با پیام گویا:
  //   • در اکسل F29 یک مقدار ترکیبی («T5T16»/«T9T16»/«T5T9») است؛ بعد از جدا شدن
  //     دو فیلد در ?v=200، همان قاعده باید با «کابین + کادر وزنه» ترجمه شود:
  //     ظرفیت ۱۰ تا ۱۳ یا طول مسیر ۳۸ تا ۵۰ متر → کابین T5 + کادر وزنه T16
  //     ظرفیت ≥ ۱۴ یا طول مسیر > ۵۰ متر → کابین T9 + کادر وزنه T16
  //   • قبلاً اگر کادر وزنه T16 بود ولی کابین T5 نبود، اخطار می‌گفت «باید از ریل T16
  //     برای کادر وزنه استفاده شود» — یعنی عیناً همان چیزی که کاربر انتخاب کرده بود
  //     (این همان شکایت مالک بعد از عوض شدن برند ریل است).
  //   • اگر نوع ریل انتخاب نشده باشد (فرم تازه) اخطار «ترکیب اشتباه» معنا ندارد؛
  //     فقط راهنمای انتخاب داده می‌شود.
  {
    const capNum = num(get("E12"), num(inputs.capacity, 0));
    const railLen = num(get("E11"), 0);
    // انتخاب کاربر (فیلد فرم) از مقدار محاسبه‌شده جدا نگه داشته می‌شود؛ چون مدل اکسل
    // برای این دو سلول مقدار پیش‌فرض دارد و «فرم دست‌نخورده» با «انتخاب اشتباه» یکی
    // دیده می‌شد.
    const cabinInput = String(inputs.railCabin ?? "").trim();
    const cwInput = String(inputs.railCw ?? "").trim();
    const cabinRail = cabinInput || String(get("E29") ?? "").trim();
    const cwRail = cwInput || String(get("F29") ?? "").trim();
    const isT16 = (value) => value === "T16T90" || value === "T16T89";
    const midRange = (capNum >= 10 && capNum <= 13) || (railLen >= 38 && railLen <= 50);
    const heavyRange = !midRange && (capNum >= 14 || railLen > 50);
    if (midRange || heavyRange) {
      const mustCabin = midRange ? "T5" : "T9";
      const rangeText = midRange
        ? "با ظرفیت ۱۰ تا ۱۳ نفر (یا طول مسیر ۳۸ تا ۵۰ متر)"
        : "با ظرفیت ۱۴ نفر به بالا (یا طول مسیر بیش از ۵۰ متر)";
      let text = "";
      if (!cabinInput || !cwInput) {
        text = `نوع ریل کابین و کادر وزنه را انتخاب کنید؛ ${rangeText} ریل کادر وزنه باید T16 (T16T90 یا T16T89) و ریل کابین ${mustCabin} باشد.`;
      } else if (!isT16(cwRail)) {
        text = `${rangeText} ریل کادر وزنه باید T16 باشد (T16T90 یا T16T89)؛ ریل کادر وزنهٔ فعلی ${cwRail} است.`;
      } else if (cabinRail !== mustCabin) {
        text = `ریل کادر وزنه (${cwRail}) درست است؛ ${rangeText} ریل کابین باید ${mustCabin} باشد و الان ${cabinRail} است.`;
      }
      if (text) {
        warningItems.push({ cell: "B32", label: "نوع ریل", target: "railCabin", text });
      }
    }
  }
  // ?v=219 — اخطار «قیمت برند ریل ثبت نشده»: اگر ردیف ریلی تعداد دارد ولی قیمت واحدش صفر است
  // (مثل برند M.F که ستونش در فایل اکسل کاملاً خالی است) هشدار می‌دهد تا پیش‌فاکتور با ریل صفر صادر نشود.
  const railBrandText = String(get("D29") || inputs.railBrand || "").trim();
  const unpricedRail = RAIL_PRICE_ROWS.filter(
    (row) => num(get(`H${row.row}`), 0) > 0 && num(get(`F${row.row}`), 0) <= 0
  );
  let railPriceWarning = "";
  if (unpricedRail.length) {
    railPriceWarning = `قیمت ${unpricedRail.map((row) => row.label).join(" و ")} برای برند «${railBrandText || "انتخاب‌شده"}» در جدول قیمت‌ها خالی است؛ این ردیف‌ها با قیمت صفر در پیش‌فاکتور می‌آیند.`;
    warningItems.push({
      cell: "F37",
      label: "قیمت ریل",
      target: "railBrand",
      text: railPriceWarning
    });
  }

  const warnings = warningItems.map((w) => `${w.label}: ${w.text}`);
  // ?v=189 — ستون «توضیحات» (C) شیت اکسل: یادداشت‌های ثابت کارفرما + سلول‌های فرمولی
  // (وزن کابین C81، وزن کارسلینگ C82، کارسلینگ C63/C64، سیم بکسل کنفی C66، ریل کنج C153)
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
        .filter((meta) => meta.row <= 149 && stage.itemCategories.includes(meta.category))
        .map((meta) => meta.row);
      // ?v=203 — سه ردیف خالی «اجناس اضافی» (۱۴۸/۱۴۹/۱۵۰) در فهرست اقلام نیستند (چون شرحشان
      // دستی است)، ولی باید در جمع همان مرحله بیایند؛ وگرنه مبلغشان فقط در سودِ قطعات
      // دیده می‌شد و به قیمت کل نمی‌رسید.
      if (stage.itemCategories.includes("اجناس اضافی")) {
        EXTRA_ITEM_ROWS.forEach((row) => rows.push(row));
      }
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
        titleEn: stage.titleEn || "",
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
      titleEn: stage.titleEn || "",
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
  const excelBreakdownTotal = num(get("B355"), 0);
  const breakdownTotal = num(get("B355"), 0) + (specialStage ? specialStage.total : 0);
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
    priceAnalysis: {
      rail: PRICE_ANALYSIS_RAIL.rows.map((row) => ({
        model: get(row.modelCell) || row.model,
        cells: row.cells.map((cell) => ({ cell, value: get(cell) }))
      })),
      motor: PRICE_ANALYSIS_MOTOR.map((row) =>
        row.map((field) => ({ label: field.label, cell: field.cell, value: get(field.cell) }))
      ),
      motorPrice: num(get("E14"), 0),
      motorBrand: get("U24"),
      // ?v=213 — گزینه‌های مؤثر (پیش‌فرض + فرم) برای کلید کاتالوگ هر جدول
      options: {
        // مقدار مؤثر (فرم خالی → پیش‌فرض‌ها): از خودِ شیت خوانده می‌شود تا با محاسبه یکی باشد
        motorBrand: get("U24") || inputs.motorBrand || "",
        cabinStyle: get("U6") || inputs.cabinStyle || "",
        landingDoorBrand: get("N11") || inputs.landingDoorBrand || "",
        doorType: get("O11") || inputs.doorType || "",
        controllerBrand: inputs.controllerBrand || DEFAULT_INPUTS.controllerBrand || ""
      },
      values: PRICE_ANALYSIS_CELLS.reduce((acc, ref) => {
        acc[ref] = get(ref);
        return acc;
      }, {}),
      // ?v=217 — اگر فرمول اکسل برای قیمتی متن/جای‌نگهدار داده باشد («نداریم»، «استعلام»، 999)
      priceNotes: Object.values(priceInfo).reduce((acc, info) => {
        if (info.formulaNote) acc[info.cell] = info.formulaNote;
        return acc;
      }, {})
    },
    items: [...items, ...blankRows],
    installItems,
    priceInfo,
    paymentPlan,
    warnings,
    warningItems,
    railPriceWarning,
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
      installCostProject: num(get("B186"), 0),
      installCostWithStandard: num(get("B189"), 0),
      perStop: num(get("B185"), 0),
      perStopWithStandard: num(get("B188"), 0),
      performanceTaxBase: num(get("F175"), 0),
      vatBase: num(get("F177"), 0),
      socialInsuranceBase: num(get("F179"), 0),
      performanceTax: num(get("E175"), 0),
      vat: num(get("E177"), 0),
      socialInsurance: num(get("E179"), 0)
    }
  };
}

export function getCategories() {
  return CATEGORY_ROWS;
}

export { sheetGraph, sheetLiterals, itemMeta };
