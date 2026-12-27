import test from 'node:test';
import assert from 'node:assert/strict';
import { RECIPES, CATS, parseIng } from '../public/recipes.js';
import { macros } from '../public/calc.js';
test('כל המתכונים תקינים', () => {
  assert.equal(new Set(RECIPES.map(r => r.id)).size, RECIPES.length);
  for (const r of RECIPES) {
    assert.ok(r.cats.every(c => CATS[c]) && r.text.length > 40, r.name);
    for (const i of parseIng(r.ing)) assert.ok(i.food?.units[i.unit] && i.q > 0, r.name + JSON.stringify(i));
    if (r.n) assert.ok(macros(r, 'p', 1).kcal > 5, r.name);
  }
});
test('עוגת היוגורט: קרוב ל-38 גרם החלבון שכתובים במתכון', () =>
  assert.ok(Math.abs(macros(RECIPES.find(r => r.name.startsWith('עוגת יוגורט')), 'p', 1).p - 38) < 1));
import { SWAPS } from '../public/swaps.js';
import { SANDWICH } from '../public/menu.js';
import { FOODS } from '../public/foods.js';
test('כל תחליף קרוב לקלוריות של המנה', () => {
  for (const g of Object.values(SWAPS)) for (const i of g.items) {
    const f = FOODS.find(x => x.id === i.fid); assert.ok(f?.units[i.unit], i.fid);
    if (g.kcal && !i.w) assert.ok(Math.abs(i.kcal - g.kcal) <= g.kcal * .3, `${f.name} ${i.q}${i.unit} ${i.kcal}`);
  }
});
test('תפריט הכריכים תקין', () => { for (const m of SANDWICH) for (const i of m.items) assert.ok(FOODS.find(f => f.id === i.fid).units[i.unit]); });
test('כריכים לפי הערכים שפורסמו', () => { const r = RECIPES.find(x => x.name === 'כריך בולגרית'), m = macros(r, 'p', 1);
  assert.deepEqual([Math.round(m.kcal), Math.round(m.p)], [291, 27]); assert.ok(Math.abs(m.p * 4 + m.c * 4 + m.f * 9 - 291) < 1); });
