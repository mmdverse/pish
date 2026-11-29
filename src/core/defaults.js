// تنظیمات پیش‌فرض و کاتالوگ قیمت‌های کاماک (CAMAC)
export const DEFAULT_SETTINGS = {
  company: {
    name: "شرکت آسانسور پارا اعتماد اوج آسانبر (کاماک)",
    website: "www.camaclift.ir",
    warrantyMonths: 12,
    supportMonths: 120,
    insuranceMonths: 12
  },
  parameters: {
    partsProfitRate: 0.15,      // سود شرکت از قطعات (E149)
    installProfitRate: 0.15,    // سود شرکت از نصب (E164)
    roundingStep: 100000,       // رند به بالا (CEILING)
    performanceTaxRate: 0.0,    // مالیات بر عملکرد (H173)
    vatRate: 0.0,               // ارزش افزوده (H175)
    insuranceRate: 0.0,         // بیمه تامین اجتماعی (H177)
    transportBase: 12000000,    // حمل و نقل پایه (F166)
    standardAndInsurance: 50000000, // استاندارد و بیمه مسئولیت (F167)
    locationMultipliers: {
      "قم": 1.0,
      "حومه": 1.5,
      "شهرستان": 2.0
    }
  },
  motors: {
    "بهران بدون انکودر": { price: 305000000, power: "7.5 KW", grooves: 4, ropeDiameter: 10 },
    "بهران با انکودر": { price: 325000000, power: "7.5 KW", grooves: 4, ropeDiameter: 10 },
    "الکو (ELCO)": { price: 360000000, power: "7.5 KW", grooves: 5, ropeDiameter: 10 },
    "ایتالیایی (Montanari / Alberto Sassi)": { price: 520000000, power: "7.5 KW", grooves: 5, ropeDiameter: 10 },
    "گیرلس 1:1": { price: 480000000, power: "6.7 KW", grooves: 6, ropeDiameter: 8 },
    "روملس (MRL)": { price: 495000000, power: "6.7 KW", grooves: 6, ropeDiameter: 8 }
  },
  cabins: {
    "Economy": { basePrice: 310000000, label: "اکونومی (Economy)" },
    "Advance": { basePrice: 350000000, label: "ادونس (Advance)" },
    "Luxury": { basePrice: 410000000, label: "لاکچری (Luxury)" },
    "Super Luxury": { basePrice: 480000000, label: "سوپر لاکچری (Super Luxury)" }
  },
  landingDoors: {
    "یاران": { price: 47550000 },
    "تکنو": { price: 52000000 },
    "سمعک": { price: 58000000 },
    "سلکوم (Selcom)": { price: 75000000 }
  },
  cabinDoors: {
    "تلسکوپی": { price: 76450000 },
    "سانترال": { price: 82000000 }
  },
  controllers: {
    "HPmont": { price: 139000000 },
    "آریان": { price: 125000000 },
    "داتیس": { price: 132000000 },
    "آرمان فراز": { price: 145000000 }
  },
  rails: {
    "چیلیک": { T5: 8200000, T9: 16000000, T16: 33500000 },
    "M.F": { T5: 13700000, T9: 27300000, T16: 50300000 },
    "سوپرساورا چین": { T5: 13700000, T9: 27300000, T16: 50300000 }
  },
  cabinPanels: {
    "پرستیژ روکار": { price: 45000000 },
    "رستا توکار": { price: 52000000 },
    "تاچ (لمسی)": { price: 68000000 }
  },
  landingPanels: {
    "شاسی پیلوت معمولی": { price: 4500000 },
    "شاسی ارتفاع بلند": { price: 16000000 }
  },
  consumables: {
    bolt8: 15000,
    bolt10: 18500,
    bolt12: 22000,
    bracketT5Normal: 70000,
    bracketT9Normal: 90000,
    bracketT16Normal: 200000,
    bracketT5Special: 350000,
    bracketT9Special: 600000,
    bracketT16Special: 600000,
    clipT5: 13000,
    clipT9: 15000,
    clipT16: 25000,
    plasticCover: 100000,
    glue: 40000,
    motorRubber: 75000,
    motorBolt: 80000,
    upsPrice: 45000000,
    travelCableGolshani: 1200000,
    threePhasePanel: 9500000,
    photocellPoint: 5000000,
    photocellCurtain: 17500000,
    overloadDigital: 5500000,
    bufferPU: 1750000,
    bufferHydraulic: 17000000,
    castIronWeightPerKg: 77000,
    galvanizedWeightPerKg: 19500
  }
};
