// ?v=222 — قیمت دستی روی «لیست قیمت درب‌ها» (تب جدول قیمت‌ها)
// کارفرما: «قیمت‌ها رو هم بشه دستی تغییر داد».
// کلید هر ردیف: ارتفاع | برند | نوع | عرض | تعداد لته  →  {floor, cabin}
// اگر عددی برای یک ردیف ثبت نشده باشد، همان قیمت فرمول اکسل (N12/Q12) استفاده می‌شود.

export function doorPriceKey(height, brand, type, width, leaves) {
  const h = Number(height) > 0 ? Number(height) : 200;
  return [h, String(brand || "").trim(), String(type || "").trim(), Number(width), Number(leaves)].join("|");
}

export function doorOverrideEntry(settings, inputs) {
  const map = (settings && settings.doorPriceOverrides) || {};
  if (!inputs) return null;
  const key = doorPriceKey(
    inputs.doorHeight,
    inputs.landingDoorBrand,
    inputs.doorType,
    inputs.doorWidth,
    inputs.doorLeaves
  );
  return map[key] || null;
}

// which: "floor" (درب طبقه، E20) یا "cabin" (درب کابین، E21)
export function doorOverrideValue(settings, inputs, which) {
  const entry = doorOverrideEntry(settings, inputs);
  if (!entry) return null;
  const num = Number(entry[which]);
  return Number.isFinite(num) && num > 0 ? num : null;
}
