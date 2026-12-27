import test from 'node:test';
import assert from 'node:assert/strict';
import { macros, equivalentQty, macroGoals, mealStatus, shiftDay, search, sum, UNITS } from '../public/calc.js';
import { FOODS, GROUPS } from '../public/foods.js';
import { MENU } from '../public/menu.js';
const by = id => FOODS.find(f => f.id === String(id));

test('ערכים כמו באפליקציה המקורית', () => {
  const c = macros(by(1), 'tbsp', 3);
  assert.deepEqual([Math.round(c.kcal), +c.p.toFixed(1), +c.c.toFixed(1), +c.f.toFixed(1)], [114, 13.2, 1.8, 6]);
  assert.equal(Math.round(macros(by(22), 'u', 1).kcal), 83);
  assert.equal(Math.round(macros(by(60), 's', 2).kcal), 106);
  assert.equal(Math.round(macros(by(4), 'u', 1).kcal), 245);
});
test('חלופה: 3 כפות קוטג׳ = 5.8 כפות גבינה לבנה', () => assert.equal(equivalentQty(by(4), 'tbsp', 114), 5.8));
test('חלופה בלי קלוריות', () => assert.equal(equivalentQty({ kcal: 0, p: 0, c: 0, f: 0, units: { g: 1 } }, 'g', 100), null));
test('יעדי מאקרו', () => {
  const g = macroGoals({ kcal: 1300, p: 30, c: 45, f: 25 });
  assert.deepEqual([g.p * 4, g.c * 4, g.f * 9].map(Math.round), [390, 585, 325]);
});
test('מצב ארוחה', () => {
  const b = [{ fid: '1', unit: 'g', q: 1 }, { fid: '2', unit: 'g', q: 1 }], d = b.map(i => ({ ...i, done: true }));
  assert.equal(mealStatus(b, b), 'none'); assert.equal(mealStatus(d, b), 'eaten');
  assert.equal(mealStatus([d[0], b[1]], b), 'partial'); assert.equal(mealStatus([{ ...d[0], q: 2 }, d[1]], b), 'changed');
});
test('מעבר ימים סביב שעון קיץ וסוף שנה', () => {
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01'); assert.equal(shiftDay('2026-03-27', 1), '2026-03-28');
});
test('חיפוש', () => { assert.equal(search(FOODS, 'קוטג').length, 2); assert.equal(search(FOODS, '').length, 0); });
test('המאגר תקין', () => {
  assert.equal(new Set(FOODS.map(f => f.id)).size, FOODS.length);
  for (const f of FOODS) {
    assert.ok(GROUPS[f.group], f.name);
    for (const [u, g] of Object.entries(f.units)) assert.ok(UNITS[u] && g > 0, f.name);
    assert.ok([f.kcal, f.p, f.c, f.f].every(Number.isFinite), f.name);
    const est = f.p * 4 + f.c * 4 + f.f * 9;
    if (!['215', '259', '300', '60'].includes(f.id) /* אלכוהול; סיבים */) assert.ok(Math.abs(est - f.kcal) <= Math.max(18, f.kcal * .17), `${f.name}: ${f.kcal} / ${est}`);
  }
});
test('התפריט קרוב ליעד 1300', () => {
  const t = sum(MENU.flatMap(m => m.items.map(i => { assert.ok(by(i.fid).units[i.unit]); return macros(by(i.fid), i.unit, i.q); })));
  assert.ok(Math.abs(t.kcal - 1300) < 40, JSON.stringify(t));
});
