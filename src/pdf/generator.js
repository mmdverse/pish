// تولید PDF چندصفحه‌ای کاماک بر اساس قالب‌های تمیزشده PSD

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawRtlText(ctx, text, x, y, options = {}) {
  const {
    font = 'bold 28px Vazirmatn, Tahoma, sans-serif',
    color = '#111827',
    align = 'right',
    maxWidth = 900
  } = options;
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.direction = 'rtl';
  ctx.fillText(String(text || '-'), x, y, maxWidth);
  ctx.restore();
}

function toFaDigits(num) {
  return String(num).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

function formatToman(num) {
  return toFaDigits(Number(num || 0).toLocaleString('en-US')) + ' تومان';
}

export async function generateInvoicePDF(invoice, onProgress = () => {}) {
  if (typeof window.jspdf === 'undefined') {
    alert('کتابخانه jsPDF بارگذاری نشده است.');
    return;
  }
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { inputs, result, files = {} } = invoice;

  const pages = [
    { key: '0', src: './assets/templates/page_0.png' },
    { key: '1', src: './assets/templates/page_1.png' },
    { key: '2', src: './assets/templates/page_2.png' },
    { key: '3', src: './assets/templates/page_3.png' },
    { key: '4', src: './assets/templates/page_4.png' },
    { key: '5', src: './assets/templates/page_5.png' },
    { key: '6', src: './assets/templates/page_6.png' },
    { key: '7', src: './assets/templates/page_7.png' },
    ...(files.planImage ? [{ key: '8', src: files.planImage }] : []),
    { key: '9', src: './assets/templates/page_9.png' },
    { key: 'end', src: './assets/templates/page_end.png' }
  ];

  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < pages.length; i++) {
    onProgress(Math.round(((i + 1) / pages.length) * 100));
    const p = pages[i];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    try {
      const bg = await loadImage(p.src);
      ctx.drawImage(bg, 0, 0, canvas.width, canvas.height);
    } catch (e) {
      console.warn('Template load failed:', p.src, e);
    }

    // Overlay dynamic data per page
    if (p.key === '0') {
      drawRtlText(ctx, inputs.customerName || 'کارفرمای محترم', 600, 1147, { font: 'bold 34px Vazirmatn, Tahoma' });
      const projectLine = inputs.projectName
        ? `${inputs.projectName} - ${inputs.location || ''}`.trim()
        : (inputs.location || '-');
      drawRtlText(ctx, projectLine, 600, 1212, { font: 'bold 34px Vazirmatn, Tahoma', maxWidth: 520 });
      drawRtlText(ctx, `${inputs.month || ''} ${toFaDigits(inputs.year || '1405')}`, 600, 1277, { font: 'bold 34px Vazirmatn, Tahoma' });
    } else if (p.key === '1') {
      const specs = [
        [543, inputs.usageType || 'مسکونی'],
        [603, `${toFaDigits(1)} دستگاه`],
        [663, 'طبق ابعاد صفحه ۸'],
        [723, `${toFaDigits(inputs.stops)} توقف`],
        [783, inputs.elevatorType],
        [843, `${toFaDigits(inputs.capacity)} نفر`],
        [903, inputs.cabinDoorLayout || 'تک درب'],
        [963, `${toFaDigits(result.meta.railLength)} متر`],
        [1023, `${toFaDigits(inputs.speed)} متر بر ثانیه`],
        [1083, inputs.counterweightPos || 'پشت'],
        [1143, inputs.cabinStyle || 'Advance']
      ];
      for (const [y, val] of specs) {
        drawRtlText(ctx, val, 420, y, { font: '24px Vazirmatn, Tahoma', align: 'left' });
      }
      drawRtlText(ctx, 'یک دستگاه آسانسور با مشخصات فوق:', 710, 1230, { font: 'bold 26px Vazirmatn, Tahoma' });
      drawRtlText(ctx, formatToman(result.summary.grandTotal), 710, 1280, { font: 'bold 34px Vazirmatn, Tahoma', color: '#000000' });
      let noteY = 1425;
      if (inputs.newStandardItems === 'اضافه شود') {
        drawRtlText(ctx, '* استاندارد سازی شامل خرید و نصب حفاظ‌ها، نصب صفحات زیر درب‌ها، نصب دال', 980, noteY, { font: '19px Vazirmatn, Tahoma', color: '#1f2937', maxWidth: 740 });
        noteY += 28;
        drawRtlText(ctx, '  و نصب سکو کف چاه و نرده روی کابین در نظر گرفته شده است.', 980, noteY, { font: '19px Vazirmatn, Tahoma', color: '#1f2937', maxWidth: 740 });
        noteY += 36;
      }
      if (inputs.extraNotePage1 && inputs.extraNotePage1.trim()) {
        drawRtlText(ctx, '* ' + inputs.extraNotePage1.trim(), 980, noteY, { font: '19px Vazirmatn, Tahoma', color: '#1f2937', maxWidth: 740 });
      }
    } else if (p.key === '2') {
      drawRtlText(ctx, `${inputs.motorBrand} (${result.meta.motorPower})`, 460, 545, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, `${inputs.railBrand} (${inputs.railSpec})`, 460, 608, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, `قطر ${toFaDigits(result.meta.ropeDiameter)} میلی‌متر`, 460, 890, { font: '22px Vazirmatn, Tahoma', align: 'left' });
    } else if (p.key === '3') {
      drawRtlText(ctx, inputs.controllerBrand, 460, 545, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, inputs.travelCableBrand || 'گلشنی', 460, 865, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, `${inputs.landingDoorBrand} - ${inputs.landingDoorFinish}`, 460, 1130, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, `${inputs.cabinDoorType} - ${inputs.cabinDoorFinish}`, 460, 1190, { font: '22px Vazirmatn, Tahoma', align: 'left' });
    } else if (p.key === '4') {
      drawRtlText(ctx, inputs.photocellType, 460, 705, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, inputs.bufferType, 460, 835, { font: '22px Vazirmatn, Tahoma', align: 'left' });
    } else if (p.key === '5') {
      if (files.panelImage) {
        try {
          const pImg = await loadImage(files.panelImage);
          ctx.drawImage(pImg, 270, 320, 700, 880);
        } catch {}
      }
      drawRtlText(ctx, inputs.landingPanelType, 460, 1345, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, inputs.cabinPanelModel || '-', 460, 1445, { font: '22px Vazirmatn, Tahoma', align: 'left' });
    } else if (p.key === '6') {
      if (files.cabinImage) {
        try {
          const cImg = await loadImage(files.cabinImage);
          ctx.drawImage(cImg, 310, 275, 620, 900);
        } catch {}
      }
      drawRtlText(ctx, inputs.cabinStyle, 460, 1290, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, `${inputs.cabinSteelColor} - ${inputs.cabinLightLine}`, 460, 1355, { font: '22px Vazirmatn, Tahoma', align: 'left' });
      drawRtlText(ctx, inputs.cabinHeight, 460, 1650, { font: '22px Vazirmatn, Tahoma', align: 'left' });
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    if (i > 0) pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  }

  const customer = (inputs.customerName || 'مشتری').trim();
  const project = (inputs.projectName || inputs.location || 'پروژه').trim();
  const dateStr = `${inputs.month || ''} ${inputs.year || ''}`.trim() || new Date(invoice.createdAt).toLocaleDateString('fa-IR').replace(/\//g, '-');
  pdf.save(`پیش‌فاکتور-${customer}-${project}-${dateStr}.pdf`);
}
