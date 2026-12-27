import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MIN_GOAL_FAT, bmi, bmiAt, checkGoal, checkToday, contradicts, estimateMuscle, shapeFor } from "../app/avatar/body.js";

const file = gunzipSync(readFileSync(new URL("../app/avatar/model/body.glbz", import.meta.url)));
const grid = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).scenes[0].extras.bmi;
const person = (b, o = {}) => ({ height: 165, weight: b * 1.65 ** 2, fat: 28, muscle: null, ...o });

test("AVA-05: היום לא נחסם בגלל משקל או שומן", () => {
  for (const b of [14, 17, 18.4, 45]) assert.equal(checkToday(person(b)), null);
  assert.equal(checkToday(person(22, { fat: 9 })), null);
});

test("AVA-05: המטרה נחסמת מתחת ל-BMI 18.5, גם בגלל הגובה", () => {
  assert.equal(checkGoal(person(18.4)), "low-bmi");
  assert.equal(checkGoal(person(18.5001)), null);
  assert.equal(checkGoal({ height: 160, weight: 50, fat: 25, muscle: null }), null);
  assert.equal(checkGoal({ height: 170, weight: 50, fat: 25, muscle: null }), "low-bmi");
});

test("AVA-05: אחוז שומן נמוך נחסם רק במטרה, גם כשה-BMI תקין", () => {
  assert.equal(checkGoal(person(22, { fat: MIN_GOAL_FAT - 1 })), "low-fat");
  assert.equal(checkGoal(person(22, { fat: MIN_GOAL_FAT })), null);
});

test("מספרים שסותרים מתמטית מזוהים בשתי הדמויות", () => {
  const v = { height: 165, weight: 60, fat: 40, muscle: 37 };
  assert.equal(checkToday(v), "contradiction");
  assert.equal(checkGoal(v), "contradiction");
  assert.equal(contradicts({ ...v, muscle: 36 }), false);
});

test("ONB-04: בלי מסת שריר יש הערכה, והיא אף פעם לא סותרת", () => {
  for (const fat of [8, 30, 55]) { const v = person(24, { fat }); assert.equal(contradicts({ ...v, muscle: estimateMuscle(v) }), false); }
});

test("AVA-02: נפח הדמות מתאים למשקל בכל הטווח שהיא יודעת להציג", () => {
  for (const b of [15, 18, 21, 24, 27, 30, 33]) for (const fat of [10, 20, 30, 40, 50]) {
    const s = shapeFor(person(b, { fat }), grid);
    assert.ok(Math.abs(bmiAt(grid, s.muscle, s.fat) - b) < .15, `${b} ${fat} ${JSON.stringify(s)}`);
  }
});

test("AVA-02: מבני הגוף שאושרו מתקבלים מהמספרים", () => {
  const near = (v, m) => { const s = shapeFor(v, grid); assert.ok(Math.abs(s.muscle - m) < .12, JSON.stringify(s)); };
  near(person(23.4, { fat: 28 }), .15);
  near(person(21.3, { fat: 18.6 }), .88);
  near(person(19.2, { fat: 20 }), .45);
});

test("AVA-02: מחוץ לטווח הדמות נשארת בקצה, והתנועה חלקה", () => {
  const big = shapeFor(person(50, { fat: 45 }), grid);
  assert.ok(big.fat > .99 && big.muscle === 0);
  let last;
  for (let w = 40; w <= 120; w += .5) {
    const s = shapeFor({ height: 165, weight: w, fat: 26, muscle: null }, grid);
    if (last) assert.ok(Math.abs(s.muscle - last.muscle) < .08 && Math.abs(s.fat - last.fat) < .08, `${w}`);
    last = s;
  }
});

test("AVA-02: יותר שריר באותו משקל נותן דמות שרירית יותר", () => {
  const v = person(21.3, { fat: 25 }), e = estimateMuscle(v);
  assert.ok(shapeFor({ ...v, muscle: e * 1.1 }, grid).muscle > shapeFor(v, grid).muscle);
  assert.ok(bmi(v) > 21);
});

test("AVA-08: כל קישור ברשימת הרישיונות מופיע גם במסך הקרדיטים", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8"), page = read("../app/credits.html");
  for (const [, url] of read("../app/avatar/LICENSES.md").matchAll(/\]\((https[^)]+)\)/g)) assert.ok(page.includes(url), url);
});
