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

/* ── ?v=276: مقدار فرم بر طراحی مقدم است ──
 *
 * بعضی ردیف‌ها در PSD فقط چند مقدار ثابت دارند («ظرفیت ۶/۸/۱۰/۱۳/۱۴ نفر»،
 * «سیم بکسل ۸/۱۰»، «عرض درب ۷۰..۱۰۰»)، ولی فرم مقدارهای دیگری هم می‌دهد.
 * قبلاً مقدار بیرون از لیست بی‌صدا به یک گزینهٔ ثابت می‌افتاد (مثلاً ظرفیت ۴ نفر
 * «۱۴ نفر (برانکاردبر)» چاپ می‌شد). حالا «نزدیک‌ترین گزینهٔ PSD» فقط برای
 * گرفتنِ جای ردیف استفاده می‌شود و متن همان ردیف با مقدار واقعی فرم بازنویسی
 * می‌شود — سطر‌به‌سطر، تا چیدمان چندسطری PSD حفظ شود.
 */

/** عدد داخل یک نام/متن («۴۱/۸ متر» → 41.8، «۲۱۰cm» → 210). */
export function numericOf(text) {
  const normalized = normalizeDigits(String(text ?? '')).replace(/[٫،/]/g, '.');
  const match = normalized.match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/** نزدیک‌ترین فرزند به یک عدد (برای گرفتن جای ردیف در PSD). */
export function nearestChild(children, value) {
  const wanted = Number(value);
  let best = null;
  let bestDiff = Infinity;
  for (const child of children || []) {
    const number = numericOf(child.name);
    if (number === null || !Number.isFinite(wanted)) continue;
    const diff = Math.abs(number - wanted);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = child;
    }
  }
  return best;
}

/** عدد متراژ به شکل طرح: ۴۱.۸ → «۴۱/۸»، ۳۱ → «۳۱». */
function railLengthText(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? '');
  const text = String(Number(number.toFixed(2)));
  return toFaDigits(text.replace(/\.0$/, '').replace('.', '/'));
}

/* ── ریل: کد مقطع از دو انتخاب فرم ساخته می‌شود (T5/T9/T16) ── */
function railCode(value) {
  const text = String(value || '').toUpperCase();
  if (text.includes('16')) return 'T16';
  if (text.includes('T9')) return 'T9';
  return 'T5';
}

function railCombo(d) {
  return `${railCode(d.railCabin || 'T5')}${railCode(d.railCw || 'T9')}`;
}

function railBrandKey(d) {
  const brand = String(d.railBrand || 'چیلیک');
  if (brand.includes('ساورا')) return 'سوپر ساورا';
  if (/m\.?f/i.test(brand)) return 'MF';
  return 'چیلیک';
}

/** مقطع T16 بال ۹۰ یا ۸۹ دارد (از انتخاب فرم). */
function railFlap(d) {
  for (const value of [String(d.railCabin || ''), String(d.railCw || '')]) {
    const match = value.match(/T16T(8\d)/i);
    if (match) return match[1];
  }
  return null;
}

/* ── موتور: برند + ظرفیت ── */
const PSD_MOTOR_BRANDS = ['بهران', 'مونودرایو', 'ماتودرایو', 'وبر', 'بلولایت', 'فوردر', 'پریمو', 'سیکور', 'زیلابگ'];

function motorBrandKey(d) {
  const brand = normalizeToken(d.motorBrand || 'بهران');
  if (brand.includes('بهران')) return 'بهران';
  if (brand.includes('مونو')) return 'مونودرایو';
  if (brand.includes('ماتو')) return 'ماتودرایو';
  if (brand.includes('وبر')) return 'وبر';
  if (brand.includes('بلولایت')) return 'بلولایت';
  if (brand.includes('فوردر')) return 'فوردر';
  if (brand.includes('سیکور')) return 'سیکور';
  if (brand.includes('زیلابگ')) return 'زیلابگ';
  if (brand.includes('ویتور')) return 'ویتور';
  if (brand.includes('شیزی')) return 'شیزی';
  return 'بهران';
}

/** نسبت موتور (۱:۱ / ۲:۱) — اگر فرم داده باشد. */
function motorRatio(d) {
  const match = String(d.motorBrand || '').match(/([\u06F0-\u06F9\d])\s*[:\uFF1A]\s*([\u06F0-\u06F9\d])/);
  return match ? `${toFaDigits(match[1])}:${toFaDigits(match[2])}` : null;
}

/* ── درب استیل ── */
function landingDoorBrandKey(d) {
  const brand = String(d.landingDoorBrand || 'یاران');
  if (brand.includes('سماتیک')) return 'سماتیک';
  if (brand.includes('سلکوم یاران')) return 'سلکوم یاران';
  if (brand.includes('سلکوم')) return 'سلکوم';
  return 'یاران';
}

/**
 * فینیش درب به زبان طرح (پایان جملهٔ هر ردیف).
 *
 * فرم سه چیز می‌گوید: «وضعیت درب‌ها» (همه استیل / همه رنگ کوره / پیلوت استیل)،
 * «استیل درب طبقه» و «استیل درب کابین» و «نوع رنگ درب». قبلاً هیچ‌کدام به قالب
 * نمی‌رسید و همهٔ ردیف‌ها همیشه «تمام استیل خشدار نقره‌ای» چاپ می‌شدند.
 */
function doorFinishText(d, leafName) {
  const status = normalizeToken(d.doorStatus || 'همه درب ها استیل');
  const isCabin = String(leafName || '').includes('کابین');
  // اولویت: «وضعیت درب‌ها» (اگر همه رنگ کوره یا همه استیل باشد) و بعد انتخاب
  // همان ردیف (استیل درب طبقه / استیل درب کابین).
  let finish = (isCabin ? d.cabinDoorSteel : d.landingDoorSteel) || d.steelFinish || '';
  if (status.includes('رنگ کوره')) finish = 'رنگ کوره';
  else if (status.includes('همه درب ها استیل') && !normalizeToken(finish).startsWith('استیل')) {
    finish = 'استیل نقره ای';
  } else if (status.includes('پیلوت') && isCabin && !finish) {
    finish = 'رنگ کوره';
  }

  const normalized = normalizeToken(finish || 'استیل نقره ای');
  if (normalized.startsWith('رنگ کوره')) {
    const color = normalizeToken(d.doorColorType || '');
    return color.includes('مشکی') ? 'تمام رنگ کوره مشکی چرمی' : 'تمام رنگ کوره کرم';
  }
  if (normalized.startsWith('استیل طلای')) return 'تمام استیل خشدار طلایی';
  if (normalized.startsWith('استیل مسی')) return 'تمام استیل خشدار مسی';
  if (normalized.startsWith('استیل دودی')) return 'تمام استیل خشدار دودی';
  return 'تمام استیل خشدار نقره\u200cای';
}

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
      {
        // «اداری/تجاری» در PSD گزینه ندارد ⇒ جای ردیف از «مسکونی» گرفته می‌شود و
        // متن، مقدار واقعی فرم است.
        group: ['متغیر ها'],
        select: (d, group) => {
          const want = String(d.usageType || 'مسکونی');
          const exists = (group.children || []).some((c) => normalizeToken(c.name) === normalizeToken(want));
          return [exists ? want : 'مسکونی'];
        },
        text: (d) => [String(d.usageType || 'مسکونی')],
        textMode: 'always'
      },
      {
        group: ['متغیر ها / ظرفیت'],
        select: (d, group) => {
          const pick = nearestChild(group.children, d.capacity);
          return [pick ? pick.name : `${toFaDigits(d.capacity)} نفر`];
        },
        text: (d) => [`${toFaDigits(d.capacity)} نفر${Number(d.capacity) === 14 ? ' (برانکاردبر)' : ''}`],
        textMode: 'always'
      },
      {
        group: ['متغیر ها / توقف'],
        select: (d, group) => {
          const pick = nearestChild(group.children, d.stops);
          return [pick ? pick.name : `${toFaDigits(d.stops)} توقف`];
        },
        text: (d) => [`${toFaDigits(d.stops)} توقف`],
        textMode: 'always'
      },
      {
        group: ['متغیر ها / متراژ'],
        select: (d, group) => {
          const pick = nearestChild(group.children, d.railLength);
          return [pick ? pick.name : `${railLengthText(d.railLength)} متر`];
        },
        text: (d) => [`${railLengthText(d.railLength)} متر`],
        textMode: 'always'
      },
      { group: ['متغیر ها'], select: (d) => [elevatorTypeText(d)] },
      { group: ['متغیر ها'], select: (d) => [`${toFaDigits(d.speed)} ${Number(d.speed) === 1 ? 'متر بر ثانیه' : 'متر بر ثانیه'}`.replace('۱ متر بر ثانیه', '۱ متر بر ثانیه')] },
      {
        group: ['متغیر ها'],
        select: (d) => [cabinDoorLayoutText(d)],
        text: (d) => [cabinDoorLayoutText(d)],
        textMode: 'always'
      },
      { group: ['متغیر ها'], select: (d) => [String(d.counterweightPos || 'پشت')] },
      {
        // ?v=277 — «نوع استعلام» هم مثل صفحهٔ کابین، مدل کابینِ خودِ فرم را
        // می‌نویسد (نه برچسب «سوپر لاکچری/اکونومی»).
        group: ['متغیر ها'],
        select: (d) => [cabinStyleText(d)],
        text: (d) => [String(d.cabinStyle || 'Economy')],
        textMode: 'always'
      },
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
        // برند گروه را انتخاب می‌کند، بعد داخل برند ترکیب مقطع (مثل T9T16) انتخاب
        // می‌شود؛ اگر آن ترکیب در PSD نباشد متنش با ترکیب واقعی فرم بازنویسی می‌شود.
        group: ['ریل'],
        select: (d) => [railBrandKey(d)],
        descend: (d, brandNode) => {
          const combo = railCombo(d);
          const kids = brandNode.children || [];
          const hit = kids.find((c) => normalizeToken(c.name).replace(/\s+/g, '').endsWith(combo.toLowerCase()));
          if (hit) return hit.name;
          const cabin = railCode(d.railCabin || 'T5');
          const cw = railCode(d.railCw || 'T9');
          let best = kids[0] ? kids[0].name : combo;
          let bestScore = -1;
          for (const kid of kids) {
            const name = normalizeToken(kid.name).toUpperCase();
            const score = (name.includes(cabin) ? 2 : 0) + (name.includes(cw) ? 1 : 0);
            if (score > bestScore) {
              bestScore = score;
              best = kid.name;
            }
          }
          return best;
        },
        text: (d, leaf) => {
          const combo = railCombo(d);
          const flap = railFlap(d);
          return (leaf.text.lines || []).map((line) => {
            let out = String(line.text || '').replace(/T\d+T\d+/i, combo);
            if (flap) out = out.replace(/بال [۰-۹\d]+/, `بال ${toFaDigits(flap)}`);
            return out;
          });
        }
      },
      {
        // برند موتور (گروه) + ظرفیت (فرزند) — هر دو از فرم.
        group: ['موتور'],
        select: (d, group) => {
          const key = motorBrandKey(d);
          const exists = (group.children || []).some((c) => normalizeToken(c.name) === normalizeToken(key));
          return [exists ? key : 'بلولایت'];
        },
        descend: (d, brandNode) => {
          if (normalizeToken(brandNode.name) === normalizeToken('بهران')) {
            return normalizeToken(d.motorBrand || '').includes('انکودر') ? 'بهران با انکودر' : 'بهران';
          }
          const pick = nearestChild(brandNode.children, d.capacity);
          return pick ? pick.name : `${toFaDigits(d.capacity)} نفره`;
        },
        text: (d, leaf) => {
          const key = motorBrandKey(d);
          const formBrand = String(d.motorBrand || '').trim();
          const capacity = Number(d.capacity) || 10;
          const ratio = motorRatio(d);
          return (leaf.text.lines || []).map((line) => {
            let out = String(line.text || '');
            if (!PSD_MOTOR_BRANDS.includes(key)) {
              // برند در PSD متن ندارد: فقط برند و ظرفیتِ فرم نوشته می‌شود.
              return `${formBrand} متناسب با ظرفیت ${toFaDigits(capacity)} نفر`;
            }
            out = out.replace(/ظرفیت [۰-۹\d]+ نفر/, `ظرفیت ${toFaDigits(capacity)} نفر`);
            const normalized = normalizeToken(formBrand);
            if (key === 'بهران') {
              if (normalized.includes('گیرلس') && !out.includes('گیرلس')) {
                out = out.replace(/^بهران/, `بهران گیرلس ${ratio || '۱:۱'}`);
              } else if (normalized.includes('انکودر') && !out.includes('انکودر')) {
                out = out.replace(/^بهران/, 'بهران با انکودر');
              }
            } else if (ratio && !out.includes(':')) {
              out = out.replace(new RegExp(`^${key}`), `${key} ${ratio}`);
            }
            return out;
          });
        }
      },
      { group: ['فلکه هرزگرد'], select: () => ['سخاوت'] },
      {
        // ردیف «کرپی‌ها» تا v275 هیچ قاعده‌ای نداشت و در همهٔ PDFها **خالی**
        // می‌ماند؛ سایز کرپی همان قطر سیم بکسل است.
        group: ['کرپی ها'],
        select: (d, group) => {
          const pick = nearestChild(group.children, d.ropeDiameter || 10);
          return [pick ? pick.name : 'سایز ۱۰ آبکاری شده'];
        },
        text: (d, leaf) => [`سایز ${toFaDigits(d.ropeDiameter || 10)} آبکاری شده`],
        textMode: 'always'
      },
      {
        group: ['سیم بکسل'],
        select: (d, group) => {
          const pick = nearestChild(group.children, d.ropeDiameter || 10);
          return [pick ? pick.name : `بکسل ${normalizeDigits(d.ropeDiameter || 10)}`];
        },
        text: (d, leaf) => {
          const rope = toFaDigits(d.ropeDiameter || 10);
          return (leaf.text.lines || []).map((line) =>
            String(line.text || '')
              .replace(/۱۹\*[۰-۹\d]+/, `۱۹*${rope}`)
              .replace(/قطر [۰-۹\d]+mm/, `قطر ${rope}mm`)
          );
        },
        textMode: 'always'
      }
    ]
  },

  /* صفحهٔ درب‌ها، تابلو فرمان و تراول کابل */
  3: {
    variants: [
      {
        // برند + عرض + ارتفاع + تعداد لته + فینیش؛ همه از فرم.
        group: ['درب استیل'],
        select: (d) => [landingDoorBrandKey(d)],
        descend: (d, brandNode) => {
          const pick = nearestChild(brandNode.children, d.doorWidth || 80);
          return pick ? pick.name : String(d.doorWidth || 80);
        },
        text: (d, leaf) => {
          const width = Number(d.doorWidth) || 80;
          const height = Number(d.doorHeight) || 200;
          const leaves = Number(d.doorLeaves) || 2;
          const finish = doorFinishText(d, leaf.name);
          return (leaf.text.lines || []).map((line) => {
            let out = String(line.text || '')
              .replace(/عرض [۰-۹\d]+cm/, `عرض ${toFaDigits(width)}cm`)
              .replace(/ارتفاع [۰-۹\d]+cm/, `ارتفاع ${toFaDigits(height)}cm`)
              .replace(/(دو|سه) لته/, leaves >= 3 ? 'سه لته' : 'دو لته');
            if (finish) out = out.replace(/(تمام استیل خشدار.*|تمام رنگ کوره.*)$/, finish);
            return out;
          });
        }
      },
      {
        group: ['درب استیل', '*', '*'],
        select: (d) => {
          const steel = String(d.landingDoorSteel || '');
          return steel.includes('استیل') ? ['کابین', 'طبقه'] : ['کابین', 'طبقه'];
        }
      },
      { group: ['درب استاتیک'], select: () => [] },
      { group: ['تابلو سه فاز'], select: (d) => [String(d.elevatorType || '').includes('روملس') ? 'MRL' : 'WEVOLT'] },
      {
        group: ['تراول'],
        select: (d, group) => {
          const want = String(d.travelCableBrand || 'گلشنی');
          const exists = (group.children || []).some((c) => normalizeToken(c.name) === normalizeToken(want));
          return [exists ? want : 'گلشنی'];
        },
        text: (d, leaf) => {
          const brand = String(d.travelCableBrand || 'گلشنی').trim();
          const suffix = normalizeToken(brand) === 'mks' ? 'MKS ساخت ترکیه' : brand;
          return (leaf.text.lines || []).map((line) =>
            /مارک تجاری/.test(line.text || '')
              ? String(line.text).replace(/مارک تجاری.*$/, `مارک تجاری ${suffix}`)
              : String(line.text || '')
          );
        },
        textMode: 'always'
      },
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
        // ?v=277 — تصمیم کارفرما: ردیف ارتفاع کابین «همان چیزی که در فرم است».
        // جای ردیف از نزدیک‌ترین گزینهٔ PSD گرفته می‌شود و متن، مقدار فرم.
        group: ['ارتفاع کابین'],
        select: (d, group) => {
          const pick = nearestChild(group.children, numericOf(d.cabinHeight) || 210);
          return [pick ? pick.name : '210'];
        },
        text: (d) => [String(d.cabinHeight || 'ارتفاع استاندارد')],
        textMode: 'always'
      },
      {
        group: ['تزِینات کابین'],
        select: (d) => [String(d.cabinLightLine || 'بدون لاین').includes('لاین') ? 'مطابق عکس بالا با لاین نوری' : 'مطابق عکس بالا بدون لاین نوری']
      },
      { group: ['بدنه کابین'], select: (d) => [String(d.cabinBody || 'گالوانیزه').includes('گالوانیزه') ? 'گالوانیزه' : 'رنگ کوره'] },
      {
        // ?v=277 — تصمیم کارفرما: «مدل کابین» عیناً همان چیزی است که در فرم
        // انتخاب شده (Advance Camac / Economy)، نه برچسب طرح.
        group: ['مدل کابین'],
        select: (d) => [String(d.cabinStyle || '').toLowerCase().includes('advance') ? 'ادونس Advance' : 'اکونومی Economy'],
        text: (d) => [String(d.cabinStyle || 'Economy')],
        textMode: 'always'
      }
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
