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
  cabinPanelModel: "پرستیژ روکار",
  landingPanelPrice: null,
  landingPanelStatus: "شاسی پیلوت معمولی",
  elevatorType: "گیربکس",
  motorBrand: "بهران بدون انکودر",
  motorPrice: null,
  speed: 1,
  grooves: 4,
  ropeDiameter: 10,
  controllerBrand: "HPmont",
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
  priceMode: {
    motor: "manual",
    cabin: "manual",
    landingDoor: "manual",
    cabinDoor: "manual",
    controller: "manual"
  }
};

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
  cabinPanelModel: "F23",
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

const PRICE_FIELDS = [
  { key: "motor", cell: "E14", label: "قیمت موتور", suggestion: "R29" },
  { key: "cabin", cell: "E19", label: "قیمت کابین", suggestion: "N7" },
  { key: "landingDoor", cell: "E20", label: "قیمت درب طبقه", suggestion: "N12" },
  { key: "cabinDoor", cell: "E21", label: "قیمت درب کابین", suggestion: "Q12" },
  { key: "controller", cell: "E27", label: "قیمت تابلو فرمان", suggestion: "S12" }
];

const FIXED_PRICE_FIELDS = [
  { key: "cabinPanel", cell: "E23", label: "قیمت شاسی کابین" },
  { key: "landingPanel", cell: "E24", label: "قیمت شاسی طبقه" }
];

const CATEGORY_ROWS = {
  "ریل و متعلقات": [37, 48],
  "درب": [52, 55],
  "مکانیک": [57, 80],
  "الکتریکال": [82, 132],
  "حفاظ‌ها": [134, 136],
  "کارگاهی": [138, 143],
  "اجناس اضافی": [145, 147]
};

export const INSTALL_ROWS = [
  { row: 151, name: "نصب آهنکشی و ریل" },
  { row: 152, name: "کادر وزنه L یا U" },
  { row: 153, name: "نصب درب" },
  { row: 154, name: "نصب مکانیکال" },
  { row: 155, name: "نصب الکتریکال" },
  { row: 157, name: "اجرت نصب کارگاهی" },
  { row: 159, name: "نصب دال بتنی" },
  { row: 160, name: "نصب سکوی کف چاه" },
  { row: 161, name: "حفاظ قاب وزنه و نرده روی کابین" },
  { row: 162, name: "صفحات زیر درب" },
  { row: 169, name: "اجرت اضافی ۱" },
  { row: 170, name: "اجرت اضافی ۲" },
  { row: 171, name: "اجرت اضافی ۳" }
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
  return literals;
}

function buildInputOverrides(inputs) {
  const overrides = {};
  Object.entries(INPUT_CELLS).forEach(([key, cell]) => {
    const v = inputs[key];
    if (v === undefined || v === null || v === "") return;
    overrides[cell] = v;
  });
  if (inputs.capacity !== undefined) overrides.E12 = num(inputs.capacity);
  if (inputs.stops !== undefined) overrides.E9 = num(inputs.stops);
  if (inputs.speed !== undefined) overrides.E15 = inputs.speed === 1.6 || inputs.speed === "1.6" ? 1.6 : 1;
  return overrides;
}

function suggestionValue(model, cell) {
  let value;
  try {
    value = model.getCell(cell);
  } catch (err) {
    return { value: 0, text: "استعلام" };
  }
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return { value, text: null };
  }
  if (typeof value === "string") {
    return { value: 0, text: value };
  }
  return { value: 0, text: "استعلام" };
}

export function calculateInvoice(rawInputs, settings = {}) {
  const inputs = { ...DEFAULT_INPUTS, ...rawInputs };
  const priceMode = { ...DEFAULT_INPUTS.priceMode, ...(rawInputs.priceMode || {}) };
  const literals = buildLiterals(settings);
  const baseOverrides = buildInputOverrides(inputs);

  const probe = new SheetModel({ formulas: sheetGraph, literals, overrides: { ...baseOverrides } });

  const priceInfo = {};
  const priceOverrides = {};
  PRICE_FIELDS.forEach((field) => {
    const manual = num(inputs[`${field.key}Price`], 0);
    const mode = priceMode[field.key] || "auto";
    const suggestion = suggestionValue(probe, field.suggestion);
    let value = 0;
    let source = "manual";
    if (mode === "auto" && suggestion.value > 0) {
      value = suggestion.value;
      source = "auto";
    } else if (manual > 0) {
      value = manual;
      source = "manual";
    } else {
      value = num(literals[field.cell], 0);
      source = "default";
    }
    priceOverrides[field.cell] = value;
    priceInfo[field.key] = {
      cell: field.cell,
      label: field.label,
      value,
      source,
      suggestion: suggestion.value,
      suggestionText: suggestion.text,
      mode
    };
  });

  FIXED_PRICE_FIELDS.forEach((field) => {
    const manual = num(inputs[`${field.key}Price`], 0);
    const value = manual > 0 ? manual : num(literals[field.cell], 0);
    priceOverrides[field.cell] = value;
    priceInfo[field.key] = {
      cell: field.cell,
      label: field.label,
      value,
      source: manual > 0 ? "manual" : "default",
      suggestion: 0,
      suggestionText: null,
      mode: "manual"
    };
  });

  const overrides = { ...baseOverrides, ...priceOverrides };
  const travelPrices = { ...DEFAULT_TRAVEL_PRICES, ...((settings && settings.travelCablePrices) || {}) };
  if (inputs.travelCableBrand && travelPrices[inputs.travelCableBrand] !== undefined) {
    overrides.F87 = num(travelPrices[inputs.travelCableBrand]);
  }
  const model = new SheetModel({ formulas: sheetGraph, literals, overrides });
  const get = (ref) => {
    try {
      const v = model.getCell(ref);
      return v;
    } catch (err) {
      return null;
    }
  };

  const items = itemMeta
    .filter((meta) => meta.row <= 147)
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

  const installItems = INSTALL_ROWS.map((row) => ({
    row: row.row,
    category: "اجرت‌ها",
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
  const grandTotal = num(get("B179"), 0);

  const paymentPlan = [
    { key: "advance", label: "پیش‌پرداخت (نقد)", value: num(get("AH5"), 0) },
    { key: "panel", label: "هنگام تحویل تابلو فرمان", value: num(get("AH6"), 0) },
    { key: "step3", label: "قسط سوم", value: num(get("AH7"), 0) },
    { key: "step4", label: "قسط چهارم", value: num(get("AH8"), 0) },
    { key: "step5", label: "قسط پنجم", value: num(get("AH9"), 0) },
    { key: "step6", label: "تسویه نهایی", value: num(get("AH10"), 0) }
  ];

  const warnings = [];
  const railWarning = get("B32");
  if (typeof railWarning === "string" && railWarning !== "-") warnings.push(`نوع ریل: ${railWarning}`);
  const chainWarning = get("B31");
  if (typeof chainWarning === "string" && chainWarning !== "-") warnings.push(`زنجیر جبران: ${chainWarning}`);
  const bufferWarning = get("B26");
  if (typeof bufferWarning === "string" && bufferWarning !== "-") warnings.push(`بافر: ${bufferWarning}`);
  const motorWarning = get("B16");
  if (typeof motorWarning === "string" && motorWarning !== "-") warnings.push(`موتور: ${motorWarning}`);
  const cardWarning = get("B25");
  if (typeof cardWarning === "string" && cardWarning !== "-") warnings.push(`تابلو فرمان: ${cardWarning}`);
  const panelWarning = get("B28");
  if (typeof panelWarning === "string" && panelWarning !== "-") warnings.push(`شاسی: ${panelWarning}`);
  return {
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
      driveSuggestion: get("S12")
    },
    items,
    installItems,
    priceInfo,
    paymentPlan,
    warnings,
    summary: {
      partsSubtotal,
      partsProfit,
      installSubtotal,
      installProfit,
      transportCost,
      stdCost,
      grandTotal,
      installCostProject: num(get("B184"), 0),
      installCostWithStandard: num(get("B187"), 0),
      perStop: num(get("B183"), 0),
      perStopWithStandard: num(get("B186"), 0),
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
