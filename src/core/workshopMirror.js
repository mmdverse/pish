// ?v=183 — ستون «کارگاهی» (ستون B شیت اکسل) در فایل کارفرما برای بخشی از ردیف‌ها مقدار دارد:
//   • ردیف‌های برقی که در اکسل فرمول «=H<row>» دارند (آینهٔ همان «تعداد»)
//   • چند ردیف با عدد ثابت دستی
// هیچ فرمولی در اکسل این ستون را نمی‌خواند؛ پس این مقدارها فقط نمایشی‌اند و روی هیچ
// قیمتی اثر ندارند (تعداد/قیمت/جمع کل دست‌نخورده می‌ماند). کاربر می‌تواند هر خانه را
// دستی عوض کند؛ مقدار دستی همیشه بر پیش‌فرض اولویت دارد.

export const WORKSHOP_MIRROR_ROWS = new Set([
  82, 87, 88, 89, 90, 95, 96, 98, 99, 103, 104, 107, 108, 109, 110, 111, 112,
  116, 118, 119, 120, 122, 129, 130, 131
]);

export const WORKSHOP_FIXED = {
  91: 100,
  94: 100,
  106: 10,
  113: 2,
  121: 5,
  126: 10,
  127: 10,
  128: 10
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
