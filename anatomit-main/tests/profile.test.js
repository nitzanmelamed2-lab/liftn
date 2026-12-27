import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyTarget, dailySplit, macroGoals } from '../public/calc.js';
const base = { sex: 'f', age: 40, cm: 165, kg: 70, act: 'light', goal: 'keep' };
test('יעד קלוריות: שמירה, ירידה ועלייה', () => {
  // 700 + 1031.25 - 200 - 161 = 1370.25, כפול 1.375 = 1884
  assert.equal(dailyTarget(base).kcal, 1900);
  assert.equal(dailyTarget({ ...base, goal: 'loss' }).kcal, 1500);
  assert.equal(dailyTarget({ ...base, goal: 'gain' }).kcal, 2200);
  assert.equal(dailyTarget({ ...base, sex: 'm' }).kcal, 2100);
});
test('יעד קלוריות: רצפה, ותת משקל לא מקבל יעד ירידה', () => {
  assert.equal(dailyTarget({ ...base, age: 70, cm: 150, kg: 55, act: 'low', goal: 'loss' }).kcal, 1200);
  const thin = { ...base, kg: 48 };
  assert.equal(dailyTarget({ ...thin, goal: 'loss' }).kcal, dailyTarget(thin).kcal);
  for (const sex of ['f', 'm']) for (const act of ['low', 'high']) for (let kg = 50; kg < 150; kg += 10) {
    const x = { ...base, sex, act, kg }; assert.ok(dailyTarget({ ...x, goal: 'loss' }).kcal <= dailyTarget(x).kcal); }
});
test('חלבון לפי משקל הגוף, לא לפי הקלוריות', () => {
  const grams = (x, kcal) => Math.round(macroGoals({ kcal, ...dailySplit(x, kcal) }).p);
  const him = { cm: 191, kg: 95 };
  assert.ok(Math.abs(grams({ ...him, act: 'mid' }, 2650) - 172) <= 3);
  for (const act of ['low', 'light', 'mid', 'high']) assert.ok(grams({ ...him, act }, 2650) <= 192);
  assert.ok(grams({ cm: 165, kg: 140, act: 'mid' }, 2300) <= 140); // משקל גבוה לא מנפח את היעד
  for (let kg = 45; kg < 200; kg += 5) for (const kcal of [1200, 2000, 3500]) { const s = dailySplit({ cm: 170, kg, act: 'high' }, kcal); assert.equal(s.p + s.c + s.f, 100); assert.ok(s.p <= 35 && s.c >= 35); }
});
