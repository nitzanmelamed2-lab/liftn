import test from 'node:test';
import assert from 'node:assert/strict';
import { scaleMenu, macros, sum } from '../public/calc.js';
import { FOODS } from '../public/foods.js';
import { MENU, SANDWICH } from '../public/menu.js';
const by = id => FOODS.find(f => f.id === id), kcal = m => sum(m.flatMap(x => x.items).map(i => macros(by(i.fid), i.unit, i.q))).kcal;
test('יעד 1300: התפריט המקורי לא משתנה', () => { assert.equal(scaleMenu(MENU, by, 1300), MENU); assert.equal(scaleMenu(MENU, by, 1000), MENU); });
test('הגדלה לפי קלוריות וחלבון יחד', () => {
  const p = m => sum(m.flatMap(x => x.items).map(i => macros(by(i.fid), i.unit, i.q))).p;
  for (const [menu, keep] of [[MENU, []], [SANDWICH, ['m4']]]) for (const [g, pr] of [[1800, 130], [2100, 130], [2650, 152], [2650, 159], [2650, 172], [3000, 170]]) {
    const m = scaleMenu(menu, by, g, keep, pr);
    assert.ok(Math.abs(kcal(m) - g) <= 50, `${g}: ${kcal(m)}`); assert.ok(Math.abs(p(m) - pr) <= 20, `${g}/${pr}: ${p(m)}`);
  }
});
test('יעד גבוה: התפריט מגיע קרוב ליעד, בלי להקטין אף מוצר', () => {
  const before = JSON.stringify(MENU);
  for (const [menu, keep] of [[MENU, []], [SANDWICH, ['m4']]]) for (let g = 1700; g <= 3000; g += 50) {
    const m = scaleMenu(menu, by, g, keep);
    assert.ok(Math.abs(kcal(m) - g) <= 40, `${g}: ${kcal(m)}`);
    m.forEach((x, a) => x.items.forEach((i, b) => { const o = menu[a].items[b]; assert.ok(i.q >= o.q); if (by(i.fid).group === 'veg' || keep.includes(x.id)) assert.equal(i.q, o.q); if (['u', 's'].includes(i.unit)) assert.equal(i.q % 1, 0); }));
  }
  assert.equal(JSON.stringify(MENU), before);
});
