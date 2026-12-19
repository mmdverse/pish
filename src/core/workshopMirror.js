// ?v=183 — ستون «کارگاهی» (ستون B شیت اکسل) در فایل کارفرما برای بخشی از ردیف‌ها مقدار دارد:
//   • ردیف‌های برقی که در اکسل فرمول «=H<row>» دارند (آینهٔ همان «تعداد»)
//   • چند ردیف با عدد ثابت دستی
// هیچ فرمولی در اکسل این ستون را نمی‌خواند؛ پس این مقدارها فقط نمایشی‌اند و روی هیچ
// قیمتی اثر ندارند (تعداد/قیمت/جمع کل دست‌نخورده می‌ماند). کاربر می‌تواند هر خانه را
// دستی عوض کند؛ مقدار دستی همیشه بر پیش‌فرض اولویت دارد.

export const WORKSHOP_MIRROR_ROWS = new Set([
  84, 89, 90, 91, 92, 97, 98, 100, 101, 105, 106, 109, 110, 111, 112, 113, 114,
  118, 120, 121, 122, 124, 131, 132, 133
]);

export const WORKSHOP_FIXED = {
  93: 100,
  96: 100,
  108: 10,
  115: 2,
  123: 5,
  128: 10,
  129: 10,
  130: 10
};

// مقدار نمایشی خانهٔ «کارگاهی» ردیف داده‌شده
export function workshopValue(row, qty, userMap = {}) {
  if (row === undefined || row === null) return "";
  const cell = `B${row}`;
  if (userMap && userMap[cell] !== undefined && userMap[cell] !== null && userMap[cell] !== "") {
    return userMap[cell];
  }
  if (WORKSHOP_MIRROR_ROWS.has(Number(row))) return qty === undefined || qty === null ? "" : qty;
  if (WORKSHOP_FIXED[Number(row)] !== undefined) return WORKSHOP_FIXED[Number(row)];
  return "";
}

// همان مقدار به‌صورت متن برای خروجی اکسل (خارج از مرورگر هم قابل استفاده است)
export function workshopText(row, qty, userMap = {}) {
  const value = workshopValue(row, qty, userMap);
  return value === "" ? "" : value;
}
