import sheetLiterals from '../calculations/sheetLiterals.js';

export const MODEL_PRICE_GROUPS = [
  {
    title: 'ریل — برند و نوع',
    items: [
      ['N24', 'ریل T5 · سوپر ساورا چین'],
      ['O24', 'ریل T5 · چیلیک'],
      ['P24', 'ریل T5 · M.F'],
      ['N26', 'ریل T9 · سوپر ساورا چین'],
      ['O26', 'ریل T9 · چیلیک'],
      ['P26', 'ریل T9 · M.F'],
      ['N28', 'ریل T16T90 · سوپر ساورا چین'],
      ['O28', 'ریل T16T90 · چیلیک'],
      ['P28', 'ریل T16T90 · M.F'],
      ['N29', 'ریل T16T89 · سوپر ساورا چین'],
      ['O29', 'ریل T16T89 · چیلیک'],
      ['P29', 'ریل T16T89 · M.F']
    ]
  },
  {
    title: 'براکت — بر اساس نوع براکت',
    items: [
      ['CA1', 'براکت T5 · معمولی'],
      ['CA2', 'براکت T5 · غیرمعمولی'],
      ['CA3', 'براکت T9 · معمولی'],
      ['CA4', 'براکت T9 · غیرمعمولی'],
      ['CA5', 'براکت T16 · معمولی'],
      ['CA6', 'براکت T16 · غیرمعمولی']
    ]
  },
  {
    title: 'لقمه ریل',
    items: [
      ['F47', 'لقمه T5'],
      ['F48', 'لقمه T9'],
      ['F49', 'لقمه T16 · ریل T16T90'],
      ['F50', 'لقمه T16 تخت · ریل T16T89']
    ]
  },
  {
    title: 'ورق استیل درب‌ها',
    items: [
      ['P16', 'کرایه و چسب'],
      ['Q16', 'دستمزد'],
      ['N19', 'استیل مسی'],
      ['P19', 'استیل دودی'],
      ['R19', 'استیل طلایی'],
      ['T19', 'استیل نقره‌ای']
    ]
  },
  {
    title: 'فلکه هرزگرد گیرلس',
    items: [
      ['CA9', 'ظرفیت تا ۸ نفر'],
      ['CA10', 'ظرفیت ۹ نفر و بیشتر']
    ]
  }
];

export const ALL_MODEL_PRICE_CELLS = MODEL_PRICE_GROUPS.reduce(
  (cells, group) => cells.concat(group.items.map(([cell]) => cell)),
  []
);

export function modelPriceValue(cell, unitPrices) {
  const stored = unitPrices ? unitPrices[cell] : undefined;
  if (stored !== undefined && stored !== null && stored !== '') {
    const n = Number(stored);
    if (Number.isFinite(n)) return n;
  }
  const base = sheetLiterals[cell];
  return typeof base === 'number' ? base : 0;
}
