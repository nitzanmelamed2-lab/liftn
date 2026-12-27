// תחליפים. ציון w: הכמות מופיעה בקבצים של הסדנה. לשאר הכמות מחושבת לפי קלוריות המנה.
import { FOODS } from './foods.js';
import { equivalentQty, macros } from './calc.js';
const byId = new Map(FOODS.map(f => [f.id, f]));
// שם, מוצר לדוגמה לקביעת הקלוריות, כמויות מהסדנה, ומוצרים (מספר:יחידה) לפי סדר ההצעה
const G = {
  dairy: ['מנת חלבון חלבי', 80, { 22: ['u', 1], 1: ['tbsp', 2] },
    '1:tbsp 22:u 4:tbsp 3:tbsp 2:tbsp 7:s 6:s 8:g 9:g 10:g 12:tbsp 13:tbsp 11:u 266:g 16:g 14:u 5:tbsp 41:g 36:g'],
  meat: ['מנת חלבון בשרי', 198, { 30: ['g', 120], 43: ['g', 100], 32: ['g', 120] },
    '30:g 35:g 31:g 32:g 43:g 44:g 45:g 38:g 37:g 39:u 41:g 46:g'],
  carb: ['מנת פחמימה', 106, { 60: ['s', 2], 83: ['g', 80] },
    '60:s 68:u 66:u 71:u 72:u 70:u 74:tbsp 75:tbsp 76:cup 77:tbsp 79:tbsp 80:tbsp 78:tbsp 82:g 83:g 85:g 89:tbsp 90:tbsp 86:tbsp'],
  fat: ['מנת שומן', 55, { 113: ['tbsp', 2], 93: ['tbsp', 1], 114: ['u', 7], 121: ['tsp', 1] },
    '113:tbsp 112:tbsp 111:tsp 114:u 93:tbsp 110:tsp 119:u 121:tsp 122:tsp 115:u 116:u 255:u 118:tsp 126:tsp'],
  fruit: ['מנת פרי', 75, {}, '170:u 171:g 172:u 173:u 174:u 175:u 181:u 179:cup 177:cup 178:cup 176:cup 182:u 185:cup 256:g'],
  veg: ['ירקות, חופשי', 0, {}, '140:u 141:u 143:u 142:u 144:u 145:cup 146:cup 147:cup 148:cup 149:u 152:cup 153:cup 154:cup'],
};
// מעגלים לכמות שנוח למדוד
const handy = (unit, q) => unit === 'g' ? Math.max(10, Math.round(q / 10) * 10) : unit === 'cup' ? Math.max(.25, Math.round(q * 4) / 4) : q >= 4 ? Math.round(q) : Math.max(.5, Math.round(q * 2) / 2);
export const SWAPS = Object.fromEntries(Object.entries(G).map(([k, [title, kcal, given, list]]) => [k, { title, kcal, items: list.split(' ').map(x => {
  const [fid, u] = x.split(':'), f = byId.get(fid), w = given[fid];
  const [unit, q] = w || [u, kcal ? handy(u, equivalentQty(f, u, kcal)) : 1];
  return { fid, unit, q, w: !!w, kcal: macros(f, unit, q).kcal };
}) }]));
