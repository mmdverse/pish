/**
 * اتصال ساختار PSD به داده‌های واقعی پیش‌فاکتور.
 *
 * دو نوع اتصال وجود دارد و هر دو بر پایهٔ نام لایه/گروه و معنای واقعی فیلد است:
 *
 *  1) `variants` — گروه‌هایی که در PSD چند «گزینه» دارند (مثل «متغیر ها / ظرفیت»
 *     یا «ارتفاع کابین»). با انتخاب کاربر فقط یک گزینه روشن می‌شود و بقیه خاموش
 *     می‌مانند؛ بنابراین متن و تصویر آن گزینه با همان تایپوگرافی و مختصات PSD
 *     استفاده می‌شود (بدون بازنویسی متن).
 *
 *  2) `fields` — لایه‌هایی که مقدارشان آزاد است (نام کارفرما، پروژه، تاریخ،
 *     مبلغ کل). این‌ها با متن واقعی و همان باند جوهر PSD جای‌گذاری می‌شوند.
 */

import { toFaDigits } from './renderer.js';

/* ─────────────────────────── کمک‌تابع‌ها ─────────────────────────── */

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeDigits(text) {
  return String(text ?? '')
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

export function normalizeToken(text) {
  return normalizeDigits(text)
    .replace(/\u200c/g, ' ')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[()\u060c،.:;؛\-–—_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** اولین عدد داخل یک متن فارسی/انگلیسی (برای تطبیق «۸ نفر»، «۴۱/۸ متر»، ...). */
export function firstNumber(text) {
  const normalized = normalizeDigits(text).replace(/[٫،]/g, '.');
  const match = normalized.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function scoreChild(child, wanted) {
  const name = normalizeToken(child.name);
  const text = normalizeToken(child.text ? child.text.raw : '');
  const tokens = normalizeToken(wanted).split(' ').filter(Boolean);
  if (!tokens.length) return 0;
  let score = 0;
  for (const token of tokens) {
    if (name.includes(token)) score += 2;
    else if (text.includes(token)) score += 1;
  }
  // تطبیق عددی دقیق وزن بیشتری دارد
  const wantedNumber = firstNumber(wanted);
  if (wantedNumber !== null) {
    const childNumber = firstNumber(name) ?? firstNumber(text);
    if (childNumber !== null && Math.abs(childNumber - wantedNumber) < 1e-6) score += 4;
  }
  return score;
}

/** بهترین فرزندِ یک گروه برای یک «مقدار هدف». */
export function bestChild(children, wanted) {
  let best = null;
  let bestScore = 0;
  for (const child of children) {
    const score = scoreChild(child, wanted);
    if (score > bestScore) {
      best = child;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : null;
}

/* ─────────────────────────── داده‌های کمکی ─────────────────────────── */

function cabinDoorLayoutText(data) {
  const count = Number(data.cabinDoorsCount ?? 1);
  const pos = data.cabinDoorPosition || 'تک درب';
  if (count >= 3) return 'سه درب';
  if (count === 2) return pos === 'تونلی' ? 'دو درب تونلی' : 'دو درب مجاور';
  return 'تک درب';
}

function elevatorTypeText(data) {
  const type = String(data.elevatorType || '');
  if (type.includes('روملس')) return 'روملس-MRL بدون موتورخانه';
  if (type.includes('گیرلس')) return 'گیرلس دارای موتورخانه';
  return 'گیربکس';
}

function cabinStyleText(data) {
  const style = String(data.cabinStyle || '').toLowerCase();
  if (style.includes('advance')) return 'سوپر لاکچری';
  if (style.includes('economy')) return 'اکونومی';
  return 'لاکچری';
}

function periodText(data) {
  const month = data.month || '';
  const year = data.year ? toFaDigits(data.year) : '';
  return `${month} ${year}`.trim();
}


/* ── تابلوی فرمان: برند + UPS + درایو (همه از فرم) ──
 *
 * چرا تابع جدا؟ قبلاً انتخاب با `String(d.ups).includes('دارد')` انجام می‌شد و
 * «ندارد» هم «دارد» را در خود دارد ⇒ صفحهٔ مشخصات همیشه «با UPS» چاپ می‌کرد.
 * برند «آرکل ترکیه» هم با نام گروه PSD («آرکل با UPS») یکی نمی‌شد.
 */
function controllerBrandKey(data) {
  const brand = normalizeToken(data.controllerBrand || 'آریان');
  if (brand.includes('آرکل')) return 'آرکل';
  if (brand.includes('پار')) return 'پار';
  return 'آریان';
}

function controllerHasUps(data) {
  const ups = normalizeToken(data.ups || 'ندارد');
  if (ups.includes('ندارد') || ups.includes('بدون')) return false;
  return ups.includes('دارد');
}

function controllerDriveKey(data) {
  const drive = normalizeToken(data.drive || 'HPmont');
  if (drive.includes('sbt')) return 'SBT';
  if (drive.includes('hpplus') || drive.includes('hp plus')) return 'HpPlus';
  if (drive.includes('advance') || drive.includes('آریس') || drive.includes('آرپک') || drive.includes('ارپک')) return 'Advance';
  if (drive.includes('monarch')) return 'آرکل مونارک';
  if (drive.includes('arcode')) return 'آرکل آرکد';
  if (drive.includes('arcube')) return 'آرکل آرکیوب';
  return 'HPmont';
}

const ARIAN_DRIVES = ['SBT', 'HPmont', 'HpPlus', 'Advance'];
const ARKEL_DRIVES = ['آرکل مونارک', 'آرکل آرکد', 'آرکل آرکیوب'];

/** درایوِ آریان؛ اگر فرم درایوی بدهد که متنش در PSD نیست، HPmont (پیش‌فرض آریان). */
function arianDrive(data) {
  const want = normalizeToken(controllerDriveKey(data));
  return ARIAN_DRIVES.find((name) => normalizeToken(name) === want) || 'HPmont';
}

/** درایوِ آرکل (Monarch / Arcode / Arcube)؛ پیش‌فرض Monarch. */
function arkelDrive(data) {
  const want = normalizeToken(controllerDriveKey(data));
  return ARKEL_DRIVES.find((name) => normalizeToken(name) === want) || 'آرکل مونارک';
}

/* ─────────────────────────── قالب‌ها ─────────────────────────── */

export const TEMPLATE_BINDINGS = {
  /* صفحهٔ جلد: تاریخ، پروژه، کارفرما */
  0: {
    fields: [
      { layer: ['مهر ماه ۱۴۰۵'], value: (d) => periodText(d) || '—' },
      { layer: ['انسجام'], value: (d) => (d.projectName || '').trim() || '—' },
      { layer: ['حسینی مقدم'], value: (d) => (d.customerName || '').trim() || '—' }
    ]
  },

  /* صفحهٔ مشخصات + قیمت */
  1: {
    variants: [
      { group: ['متغیر ها'], select: (d) => [d.usageType || 'مسکونی'] },
      { group: ['متغیر ها / ظرفیت'], select: (d) => [`${toFaDigits(d.capacity)} نفر`] },
      { group: ['متغیر ها / توقف'], select: (d) => [`${toFaDigits(d.stops)} توقف`] },
      { group: ['متغیر ها / متراژ'], select: (d) => [`${toFaDigits(Number(d.railLength).toFixed(1).replace(/\.0$/, '').replace('.', '/'))} متر`] },
      { group: ['متغیر ها'], select: (d) => [elevatorTypeText(d)] },
      { group: ['متغیر ها'], select: (d) => [`${toFaDigits(d.speed)} ${Number(d.speed) === 1 ? 'متر بر ثانیه' : 'متر بر ثانیه'}`.replace('۱ متر بر ثانیه', '۱ متر بر ثانیه')] },
      { group: ['متغیر ها'], select: (d) => [cabinDoorLayoutText(d)] },
      { group: ['متغیر ها'], select: (d) => [String(d.counterweightPos || 'پشت')] },
      { group: ['متغیر ها'], select: (d) => [cabinStyleText(d)] },
      { group: ['متغیر ها'], select: () => ['طبق ابعاد صفحه ۸'] },
      { group: ['متغیر ها'], select: () => ['۱ دستگاه'] }
    ],
    fields: [
      {
        layer: ['۱/۱۲۳/۷۰۰/۰۰۰ تومان'],
        value: (d) => d.totalText || '—'
      }
    ]
  },

  /* صفحهٔ قطعات مکانیکی: ریل بر اساس برند/ترکیب، موتور بر اساس برند */
  2: {
    variants: [
      {
        group: ['ریل'],
        select: (d) => {
          const brand = String(d.railBrand || 'چیلیک');
          const brandName = brand.includes('ساورا') ? 'سوپر ساورا' : brand.includes('M.F') ? 'MF' : 'چیلیک';
          const cabin = String(d.railCabin || 'T5');
          const cw = String(d.railCw || 'T9');
          const combo = `${cabin.includes('T5') ? 'T5' : 'T9'}${cw.includes('T5') ? 'T5' : 'T9'}`;
          return [`${brandName} ${combo}`];
        }
      },
      {
        group: ['موتور'],
        select: (d) => {
          const brand = normalizeToken(d.motorBrand || 'بهران');
          if (brand.includes('بهران')) return [brand.includes('انکودر') ? 'بهران با انکودر' : 'بهران'];
          if (brand.includes('مونو')) return [`مونودرایو ${toFaDigits(d.capacity)} نفره`];
          if (brand.includes('ماتو')) return [`ماتودرایو ${toFaDigits(d.capacity)} نفره`];
          if (brand.includes('وبر')) return [`وبر ${toFaDigits(d.capacity)} نفره`];
          return [`${brand} ${toFaDigits(d.capacity)} نفره`];
        }
      },
      { group: ['فلکه هرزگرد'], select: () => ['سخاوت'] },
      { group: ['سیم بکسل'], select: (d) => [`بکسل ${normalizeDigits(d.ropeDiameter || 10)}`] }
    ]
  },

  /* صفحهٔ درب‌ها، تابلو فرمان و تراول کابل */
  3: {
    variants: [
      {
        group: ['درب استیل'],
        select: (d) => {
          const brand = String(d.landingDoorBrand || 'یاران');
          const brandName = brand.includes('سماتیک') ? 'سماتیک' : brand.includes('سلکوم یاران') ? 'سلکوم یاران' : brand.includes('سلکوم') ? 'سلکوم' : 'یاران';
          return [brandName];
        }
      },
      { group: ['درب استیل', '*'], select: (d) => [String(d.doorWidth || 80)] },
      {
        group: ['درب استیل', '*', '*'],
        select: (d) => {
          const steel = String(d.landingDoorSteel || '');
          return steel.includes('استیل') ? ['کابین', 'طبقه'] : ['کابین', 'طبقه'];
        }
      },
      { group: ['درب استاتیک'], select: () => [] },
      { group: ['تابلو سه فاز'], select: (d) => [String(d.elevatorType || '').includes('روملس') ? 'MRL' : 'WEVOLT'] },
      { group: ['تراول'], select: (d) => [String(d.travelCableBrand || 'گلشنی')] },
      {
        group: ['تابلو فرمان'],
        select: (d) => {
          const brand = controllerBrandKey(d);
          // از آرکل در PSD فقط نسخهٔ «با UPS» ساخته شده (این تابلو همیشه باتری دارد).
          if (brand === 'آرکل') return ['آرکل با UPS'];
          return [`${brand} ${controllerHasUps(d) ? 'با UPS' : 'بدون UPS'}`];
        }
      },
      // درایو فقط در واریانت‌هایی هست که برچسب درایو دارند.
      { group: ['تابلو فرمان', 'آریان با UPS'], ifPresent: true, select: (d) => [arianDrive(d)] },
      { group: ['تابلو فرمان', 'آریان بدون UPS'], ifPresent: true, select: (d) => [arianDrive(d)] },
      { group: ['تابلو فرمان', 'آرکل با UPS'], ifPresent: true, select: (d) => [arkelDrive(d)] },
      // پار یک متن تک‌گزینه‌ای داخل هر واریانت دارد (نام فرزند = نام گروه).
      { group: ['تابلو فرمان', 'پار با UPS'], ifPresent: true, select: () => ['پار با UPS'] },
      { group: ['تابلو فرمان', 'پار بدون UPS'], ifPresent: true, select: () => ['پار بدون UPS'] }
    ]
  },

  /* صفحهٔ ایمنی و تجهیزات */
  4: {
    variants: [
      { group: ['فتوسل'], select: (d) => [String((d.photocellType || 'پرده ای').replace('پرده ای', 'پرده ای'))] },
      { group: ['ضربه گیر'], select: (d) => [String(d.bufferType || 'پلی اورتان')] },
      { group: ['وزنه ها'], select: (d) => [String(d.counterweightMaterial || 'ترکیبی')] }
    ]
  },

  /* صفحهٔ شستی‌ها و پنل‌ها */
  5: {
    variants: [
      {
        group: ['کارا'],
        select: (d) => [String(d.cabinPanelModel || 'پریما')]
      },
      { group: ['مدیا'], select: (d) => [String(d.landingPanelModel || 'پرستیژ')] },
      { group: ['پنتا'], select: () => ['رستا'] },
      { group: ['محاسبه نشده'], select: () => ['کابین', 'طبقه'] }
    ]
  },

  /* صفحهٔ کابین */
  6: {
    variants: [
      {
        group: ['ارتفاع کابین'],
        select: (d) => {
          const h = normalizeDigits(String(d.cabinHeight || ''));
          const match = h.match(/\d{2,3}/);
          if (!match) return ['ارتفاع بلند ۲۱۰cm'];
          const value = Number(match[0]);
          return [`ارتفاع بلند ${toFaDigits(value)}cm`];
        }
      },
      {
        group: ['تزِینات کابین'],
        select: (d) => [String(d.cabinLightLine || 'بدون لاین').includes('لاین') ? 'مطابق عکس بالا با لاین نوری' : 'مطابق عکس بالا بدون لاین نوری']
      },
      { group: ['بدنه کابین'], select: (d) => [String(d.cabinBody || 'گالوانیزه').includes('گالوانیزه') ? 'گالوانیزه' : 'رنگ کوره'] },
      { group: ['مدل کابین'], select: (d) => [String(d.cabinStyle || '').toLowerCase().includes('advance') ? 'ادونس Advance' : 'اکونومی Economy'] }
    ],
    fields: []
  },

  /* صفحهٔ خدمات و موارد خاص */
  7: {
    variants: [
      { group: ['موارد خاص'], select: () => ['۱. خرید آهن آلات به عهده کارفرما'] }
    ]
  },

  /* صفحهٔ دربارهٔ ما */
  10: {}
};

export function bindingFor(templateId) {
  return TEMPLATE_BINDINGS[String(templateId)] || {};
}
