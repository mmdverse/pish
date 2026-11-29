// موتور محاسباتی پیش‌فاکتور آسانسور کاماک (CAMAC)
// مستقل از رابط کاربری - معادل دقیق منطق Invoice.xlsx

export function ceilTo(value, step) {
  if (!step || step <= 0) return value;
  return Math.ceil(value / step) * step;
}

export function evenUp(value) {
  const c = Math.ceil(value);
  return c % 2 === 0 ? c : c + 1;
}

export function calculateInvoice(inputs, settings) {
  const p = settings.parameters;
  const c = settings.consumables;
  const stops = Number(inputs.stops) || 4;
  const floorToFloor = Number(inputs.floorToFloor) || 3.6;
  const tallRoofDiff = Number(inputs.tallRoofDiff) || 0;
  const capacity = Number(inputs.capacity) || 6;
  const speed = Number(inputs.speed) || 1;
  const cabinDoorsCount = Number(inputs.cabinDoorsCount) || 1;
  const locMult = p.locationMultipliers[inputs.location] ?? 1.0;

  // 1. طول مسیر و ریل (E11, F11)
  const railLength = (floorToFloor * (stops - 1)) + 4.2 + 1.6 + tallRoofDiff;
  const effectiveRailLength = inputs.railInstalledByClient === "بله" ? 0 : Math.ceil((railLength + 0.9) * 2) / 2;

  const items = [];
  const addItem = (category, name, qty, unit, unitPrice, note = "") => {
    const total = Math.round(qty * unitPrice);
    items.push({ category, name, qty, unit, unitPrice, total, note });
    return total;
  };

  // --- ریل و متعلقات ---
  const railPrices = settings.rails[inputs.railBrand] || settings.rails["چیلیک"];
  const railSpec = inputs.railSpec || "T5T9";
  const t5Qty = railSpec === "T9T16" ? 0 : (effectiveRailLength * 2) / 5;
  const t9Qty = railSpec === "T5T16" ? 0 : (effectiveRailLength * 2) / 5;
  const t16Qty = railSpec === "T5T9" ? 0 : (effectiveRailLength * 2) / 5;

  addItem("ریل و متعلقات", "ریل T5", t5Qty, "عدد", railPrices.T5);
  addItem("ریل و متعلقات", "ریل T9", t9Qty, "عدد", railPrices.T9);
  addItem("ریل و متعلقات", "ریل T16", t16Qty, "عدد", railPrices.T16);

  const isNormalBracket = inputs.bracketType === "براکت معمولی";
  const brT5Qty = effectiveRailLength === 0 ? 0 : Math.floor(t5Qty * 2);
  const brT9Qty = effectiveRailLength === 0 ? 0 : Math.floor(t9Qty * 2);
  const brT16Qty = effectiveRailLength === 0 ? 0 : Math.floor(t16Qty * 2);

  addItem("ریل و متعلقات", "براکت T5", brT5Qty, "عدد", isNormalBracket ? c.bracketT5Normal : c.bracketT5Special);
  addItem("ریل و متعلقات", "براکت T9", brT9Qty, "عدد", isNormalBracket ? c.bracketT9Normal : c.bracketT9Special);
  addItem("ریل و متعلقات", "براکت T16", brT16Qty, "عدد", isNormalBracket ? c.bracketT16Normal : c.bracketT16Special);

  addItem("ریل و متعلقات", "لقمه T5", brT5Qty * 2, "عدد", c.clipT5);
  addItem("ریل و متعلقات", "لقمه T9", brT9Qty * 2, "عدد", c.clipT9);
  addItem("ریل و متعلقات", "لقمه T16", brT16Qty * 2, "عدد", c.clipT16);

  addItem("ریل و متعلقات", "پیچ و مهره 8 و 10 و 12", Math.max(24, (brT5Qty + brT9Qty) * 4), "عدد", c.bolt10);
  addItem("ریل و متعلقات", "پلاستیک کاور", Math.ceil(effectiveRailLength), "متر", c.plasticCover);
  addItem("ریل و متعلقات", "چسب", Math.ceil((effectiveRailLength / 5) * 2), "عدد", c.glue);

  // --- درب‌ها ---
  const landingDoorPrice = (settings.landingDoors[inputs.landingDoorBrand]?.price) ?? 47550000;
  const cabinDoorPrice = (settings.cabinDoors[inputs.cabinDoorType]?.price) ?? 76450000;
  addItem("درب", `درب طبقه (${inputs.landingDoorBrand})`, stops, "عدد", landingDoorPrice);
  addItem("درب", `درب کابین (${inputs.cabinDoorType})`, cabinDoorsCount, "عدد", cabinDoorPrice);

  // --- مکانیک ---
  const motorInfo = settings.motors[inputs.motorBrand] || settings.motors["بهران بدون انکودر"];
  addItem("مکانیک", `موتور (${inputs.motorBrand})`, 1, "عدد", motorInfo.price);
  addItem("مکانیک", "لاستیک زیر موتور", 4, "عدد", c.motorRubber);
  addItem("مکانیک", "پیچ و مهره موتور", 4, "عدد", c.motorBolt);

  const cabinInfo = settings.cabins[inputs.cabinStyle] || settings.cabins["Advance"];
  addItem("مکانیک", `کابین (${inputs.cabinStyle})`, 1, "عدد", cabinInfo.basePrice);

  if (inputs.elevatorType === "روملس") {
    addItem("مکانیک", "پارک پلیت", 1, "عدد", 6000000);
  }
  if (inputs.compChain === "دارد") {
    addItem("مکانیک", "زنجیر جبران", Math.ceil(railLength - 2.3), "متر", 1700000);
  }

  const ropeDiameter = motorInfo.ropeDiameter || 10;
  const grooves = motorInfo.grooves || 4;
  const ropeLen = Math.ceil((railLength + 4) * grooves);
  addItem("مکانیک", `سیم بکسل ${ropeDiameter}`, ropeLen, "متر", ropeDiameter === 8 ? 375000 : 250000);
  addItem("مکانیک", `قلاب سربکسل و کرپی ${ropeDiameter}`, grooves * 2, "ست", ropeDiameter === 8 ? 950000 : 880000);

  // گاورنر
  const govPrice = speed >= 1.6 ? 16700000 : (inputs.elevatorType === "روملس" ? 19300000 : 13700000);
  addItem("مکانیک", `گاورنر (${speed} m/s)`, 1, "عدد", govPrice);

  // فلکه هرزگرد
  const sheavePrice = inputs.elevatorType === "گیربکس" ? 8700000 : (capacity < 9 ? 17000000 : 24000000);
  addItem("مکانیک", "فلکه هرزگرد", 1, "عدد", sheavePrice);

  // وزنه‌های تعادل (تقریبی بر اساس ظرفیت)
  const cabinWeight = capacity <= 4 ? 600 : capacity <= 6 ? 700 : capacity <= 8 ? 850 : 1000;
  const counterWeightKg = Math.round(cabinWeight + (capacity * 75 * 0.5));
  addItem("مکانیک", "وزنه گالوانیزه", counterWeightKg, "کیلوگرم", c.galvanizedWeightPerKg);

  // --- الکتریکال ---
  const ctrlPrice = (settings.controllers[inputs.controllerBrand]?.price) ?? 139000000;
  addItem("الکتریکال", `تابلو فرمان (${inputs.controllerBrand})`, 1, "عدد", ctrlPrice);

  if (inputs.ups === "دارد") {
    addItem("الکتریکال", "UPS با باتری", 1, "عدد", c.upsPrice);
  }

  const cabPanelPrice = (settings.cabinPanels[inputs.cabinPanelModel]?.price) ?? 45000000;
  const landPanelPrice = (settings.landingPanels[inputs.landingPanelType]?.price) ?? 4500000;
  addItem("الکتریکال", `شاسی کابین (${inputs.cabinPanelModel})`, 1, "عدد", cabPanelPrice);
  addItem("الکتریکال", `شاسی طبقه (${inputs.landingPanelType})`, stops, "عدد", landPanelPrice);

  const travelCableLen = Math.ceil(railLength + 8);
  addItem("الکتریکال", "تراول کابل 24 رشته", travelCableLen, "متر", c.travelCableGolshani);

  if (inputs.elevatorType !== "روملس") {
    addItem("الکتریکال", "تابلو برق سه فاز", 1, "عدد", c.threePhasePanel);
  }

  addItem("الکتریکال", "سیم‌کشی، داکت، چراغ تونلی و متعلقات", 1, "ست", 28500000);
  addItem("الکتریکال", `فتوسل (${inputs.photocellType})`, cabinDoorsCount, "بسته",
    inputs.photocellType === "پرده ای" ? c.photocellCurtain : c.photocellPoint);
  addItem("الکتریکال", "اوورلود دیجیتال", 1, "بسته", c.overloadDigital);
  addItem("الکتریکال", `بافر (${inputs.bufferType})`, 2, "عدد",
    inputs.bufferType === "هیدرولیک" ? c.bufferHydraulic : c.bufferPU);

  // --- حفاظ‌ها (استاندارد جدید) ---
  if (inputs.newStandardItems === "اضافه شود") {
    addItem("حفاظ‌ها", "حفاظ موتور، هرزگرد و گاورنر", 1, "ست", 5550000);
    addItem("حفاظ‌ها", "حفاظ قاب وزنه", 1, "عدد", 10200000);
  }

  // --- کارگاهی ---
  if (inputs.workshopMode === "دارد") {
    addItem("کارگاهی", "تجهیزات کارگاهی (کابین کارگاهی، فلاشر، باکس)", 1, "ست", 20400000);
  }

  const partsSubtotal = items.reduce((sum, it) => sum + it.total, 0);
  const partsProfit = Math.round(partsSubtotal * p.partsProfitRate);

  // --- اجرت‌ها ---
  const installItems = [];
  const addInstall = (name, qty, unit, unitPrice) => {
    const total = Math.round(qty * unitPrice);
    installItems.push({ category: "اجرت‌ها", name, qty, unit, unitPrice, total });
  };

  addInstall("نصب آهنکشی و ریل", locMult, "دستگاه", railSpec === "T5T9" ? 6500000 * stops : 8000000 * stops);
  addInstall("نصب درب", stops, "توقف", 2500000);
  addInstall("نصب مکانیکال", locMult, "دستگاه", (inputs.elevatorType === "گیربکس" ? 2500000 : 3500000) * stops);
  addInstall("نصب الکتریکال", locMult, "دستگاه", (inputs.elevatorType === "روملس" ? 10000000 : 9000000) * stops);

  if (inputs.workshopMode === "دارد") {
    addInstall("اجرت نصب کارگاهی", 1, "دستگاه", 40000000);
  }

  const installSubtotal = installItems.reduce((sum, it) => sum + it.total, 0);
  const installProfit = Math.round(installSubtotal * p.installProfitRate);

  // --- حمل و استاندارد ---
  const transportCost = Math.round(locMult * p.transportBase);
  const stdCost = Math.round((inputs.location === "شهرستان" ? 2 : 1) * p.standardAndInsurance);

  const rawTotal = partsSubtotal + partsProfit + installSubtotal + installProfit + transportCost + stdCost;
  const performanceTax = Math.round(rawTotal * p.performanceTaxRate);
  const vat = Math.round(partsSubtotal * p.vatRate);
  const insurance = Math.round(installSubtotal * p.insuranceRate);

  const grandTotal = ceilTo(rawTotal + performanceTax + vat + insurance, p.roundingStep);

  return {
    meta: {
      railLength: Number(railLength.toFixed(2)),
      effectiveRailLength: Number(effectiveRailLength.toFixed(2)),
      motorPower: motorInfo.power,
      ropeDiameter,
      grooves
    },
    items,
    installItems,
    summary: {
      partsSubtotal,
      partsProfit,
      installSubtotal,
      installProfit,
      transportCost,
      stdCost,
      performanceTax,
      vat,
      insurance,
      grandTotal
    }
  };
}
