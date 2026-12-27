import test from 'node:test';
import assert from 'node:assert/strict';
import { FOODS } from '../public/foods.js';
import { RECIPES } from '../public/recipes.js';
import { parseMeal } from '../public/parse.js';
import { UNITS } from '../public/calc.js';
const all = [...FOODS, ...RECIPES.filter(r => r.n)];
const run = s => parseMeal(s, all).map(x => x.fid ? `${x.fid}:${x.q}${x.unit}${x.rest ? '!' : ''}` : `?${x.text}`).join(' ');
const CASES = {
  "2 ביצים, פרוסת לחם מלא, 3 כפות קוטג' וסלט": '22:2u 62:1s 1:3tbsp 154:1cup',
  'אכלתי שתי ביצים ושתי פרוסות לחם עם גבינה לבנה': '22:2u 61:2s 4:2tbsp',
  'חביתה מ-2 ביצים וקפה עם חלב': '272:2u 201:1cup',
  'עוף 150 גרם אורז 100 גרם': '30:150g 74:100g',
  '150 גרם חזה עוף בגריל עם חצי כוס אורז מלא': '30:150g 75:0.5cup',
  'סטייק 200 גרם עם תפוח אדמה': '38:200g 82:1u',
  'עוף 150 גרם ואורז': '30:150g 74:1cup',
  'כוס וחצי פסטה': '76:1.5cup', 'ביצה וחצי': '22:1.5u', 'עגבנייה וחצי מלפפון': '141:1u 140:0.5u',
  '1 1/2 כוסות אורז': '74:1.5cup', 'שלושת רבעי כוס קינואה': '79:0.75cup', '1,5 כוסות אורז': '74:1.5cup',
  'שקית במבה': '208:1cup', 'כוס מים ותפוח': '170:1u', 'קפה בלי סוכר': '200:1cup', 'תה עם כפית סוכר': '270:1cup 202:1tsp',
  'שווארמה בלאפה': '325:1u', 'סלט קיסר': '326:1u', 'גלידה 2 כדורים': '217:2u', 'אבקדו': '113:2tbsp', 'יוגורט 1.5%': '14:1u',
  'קוסקוס עם ירקות': '77:1cup 154:1cup', 'לחם גרעינים': '61:1s!', 'מוסקה': '?מוסקה', '178 גרם פנקייק בננה': 'r1:1p', '': '', 'שלום': '?שלום',
};
for (const [s, want] of Object.entries(CASES)) test(`טקסט חופשי: ${s}`, () => assert.equal(run(s), want));
test('כל שם במאגר מזוהה כמו שהוא', () => { for (const f of all) { const r = parseMeal(f.name.replace(/,/g, ' '), all); assert.deepEqual([r.length, r[0].fid], [1, f.id], f.name); } });
test('יחידה שחוזרת תמיד קיימת במוצר', () => { for (const f of all) for (const w of ['', '2 ', 'כף ', 'כפית ', 'כוס ', 'פרוסת ', 'מנת ', 'צלחת ', '100 גרם ', 'קילו '])
  for (const x of parseMeal(w + f.name.replace(/,/g, ' '), all)) if (x.fid) { const y = all.find(z => z.id === x.fid); assert.ok(UNITS[x.unit] && y.units[x.unit] && x.q > 0, w + f.name); } });
