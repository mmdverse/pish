// تولید فایل Excel پیش‌فاکتور با مقادیر ثابت (Static Values) با استفاده از SheetJS

export function exportInvoiceToExcel(invoice) {
  if (typeof XLSX === 'undefined') {
    alert('کتابخانه SheetJS بارگذاری نشده است.');
    return;
  }

  const { inputs, result, createdAt, id } = invoice;
  const wb = XLSX.utils.book_new();

  // Sheet 1: خلاصه پروژه و مالی
  const summaryRows = [
    ['پیش‌فاکتور آسانسور کاماک (CAMAC)', '', 'شماره:', id],
    ['نام مشتری:', inputs.customerName || '-', 'تاریخ صدور:', new Date(createdAt).toLocaleDateString('fa-IR')],
    ['پروژه:', inputs.projectName || '-', 'موقعیت:', inputs.location || '-'],
    ['نوع آسانسور:', inputs.elevatorType, 'تعداد توقف:', inputs.stops],
    ['ظرفیت:', `${inputs.capacity} نفر`, 'سرعت نامی:', `${inputs.speed} m/s`],
    ['طول چاه:', `${result.meta.railLength} متر`, 'برند موتور:', inputs.motorBrand],
    ['تابلو فرمان:', inputs.controllerBrand, 'سبک کابین:', inputs.cabinStyle],
    ['درب طبقه:', inputs.landingDoorBrand, '', ''],
    [],
    ['خلاصه مالی (تومان)', 'مبلغ'],
    ['جمع کل قطعات و تجهیزات', result.summary.partsSubtotal],
    ['سود شرکت از قطعات', result.summary.partsProfit],
    ['جمع کل اجرت نصب', result.summary.installSubtotal],
    ['سود شرکت از نصب', result.summary.installProfit],
    ['حمل و نقل', result.summary.transportCost],
    ['استاندارد و بیمه مسئولیت', result.summary.stdCost],
    ['جمع کل نهایی (گردکردن جمع هر بخش)', result.summary.grandTotal],
    ['جمع تخت اکسل (برای مقایسه)', result.summary.flatGrandTotal]
  ];

  // ?v=182 — اخطارهای محاسبه در خروجی اکسل (در PDF چاپ نمی‌شوند)
  const warningLines = Array.isArray(result.warningItems) && result.warningItems.length
    ? result.warningItems.map((w) => `${w.label}: ${w.text}`)
    : (Array.isArray(result.warnings) ? result.warnings : []);
  summaryRows.push([]);
  if (warningLines.length) {
    summaryRows.push([`اخطارها (${warningLines.length} مورد)`, 'شرح اخطار']);
    warningLines.forEach((line, i) => summaryRows.push([`${i + 1}. ${line}`, '']));
  } else {
    summaryRows.push(['اخطارها', 'موردی وجود ندارد']);
  }
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'خلاصه پیش‌فاکتور');

  // Sheet 2: ریز اقلام و محاسبات (Static Values)
  const itemRows = [
    ['ردیف', 'دسته‌بندی', 'شرح کالا / خدمات', 'تعداد', 'واحد', 'قیمت واحد (تومان)', 'قیمت کل (تومان)']
  ];
  let idx = 1;
  for (const it of [...result.items, ...result.installItems]) {
    itemRows.push([idx++, it.category, it.name, it.qty, it.unit, it.unitPrice, it.total]);
  }
  const wsItems = XLSX.utils.aoa_to_sheet(itemRows);
  XLSX.utils.book_append_sheet(wb, wsItems, 'ریز قطعات و اجرت‌ها');

  const stageRows = [];
  const stages = result.stages || [];
  stages.forEach((stage) => {
    stageRows.push([`بخش: ${stage.title}`, '', '', '', '', '', stage.total]);
    stageRows.push(['ردیف', 'دسته‌بندی', 'شرح', 'تعداد', 'واحد', 'قیمت واحد (تومان)', 'قیمت کل (تومان)']);
    let rowNo = 1;
    stage.items.forEach((it) => {
      stageRows.push([rowNo++, it.category, it.name, it.qty, it.unit, it.unitPrice, it.total]);
    });
    if (stage.profit) {
      stageRows.push(['', '', `سود شرکت (${Math.round((stage.profit.rate || 0) * 100)}٪)`, '', '', '', stage.profit.amount]);
    }
    stage.installs.forEach((it) => {
      stageRows.push([rowNo++, 'اجرت‌ها', it.name, it.qty, it.unit, it.unitPrice, it.total]);
    });
    if (stage.installProfit) {
      stageRows.push(['', '', `سود نصب (${Math.round((stage.installProfit.rate || 0) * 100)}٪)`, '', '', '', stage.installProfit.amount]);
    }
    if (stage.transport) {
      stageRows.push(['', '', 'حمل و نقل', stage.transport.qty, 'دستگاه', stage.transport.base, stage.transport.amount]);
    }
    stageRows.push(['', '', 'جمع بخش (گردشده به بالا)', '', '', '', stage.total]);
    stageRows.push([]);
  });
  stageRows.push(['', '', 'جمع کل بخش‌ها', '', '', '', result.breakdownTotal]);
  const wsStages = XLSX.utils.aoa_to_sheet(stageRows);
  XLSX.utils.book_append_sheet(wb, wsStages, 'ریز قیمت بخش‌ها');

  const customer = (inputs.customerName || 'مشتری').trim();
  const project = (inputs.projectName || inputs.location || 'پروژه').trim();
  const dateStr = `${inputs.month || ''} ${inputs.year || ''}`.trim() || new Date(createdAt).toLocaleDateString('fa-IR').replace(/\//g, '-');
  XLSX.writeFile(wb, `پیش‌فاکتور-${customer}-${project}-${dateStr}.xlsx`);
}
