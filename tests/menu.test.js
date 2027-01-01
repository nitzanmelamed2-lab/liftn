// התפריט המוצע (REC-10, NUT-20, SAF-04): קוד קבוע, בלי מסך. מספרים סינתטיים.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MARGIN, NEAR_BEST, MOST, SHARES, USUAL_MOST, buildMenu, goalOf, itemOf, openMeals, replaceRow, suits, sumOf } from "../app/nutrition/menu.js";
import { notKosher } from "../app/nutrition/recipe-filter.js";
import { recipeOf } from "../app/nutrition/recipes.js";

const ALL = ["breakfast", "lunch", "dinner", "snack"], TYPE = { breakfast: "בוקר", lunch: "צהריים", dinner: "ערב", snack: "נשנוש" };
const target = (kcal, part = 0.2) => ({ kcal, protein: Math.round((kcal * part) / 4) });
const PREFS = [{}, { kosher: true }, { vegetarian: true }, { kosher: true, vegetarian: true }];

test("התפריט: בטווח היעד, חצאי מנות עד 3, מתכון אחד לכל ארוחה, ולפי ההעדפות", () => {
  for (const prefs of PREFS) for (const kcal of [1200, 1500, 2100, 3000, 4000]) for (let seed = 0; seed < 12; seed++) {
    const t = target(kcal), { rows, fits } = buildMenu({ target: t, meals: ALL, prefs, seed }), name = JSON.stringify([prefs, kcal, seed, rows]);
    assert.ok(fits, name); assert.deepEqual(rows.map(({ meal }) => meal), ALL);
    const sum = sumOf(rows); assert.ok(sum.kcal >= kcal && sum.kcal <= kcal * (1 + MARGIN), name);
    assert.equal(new Set(rows.map(({ id }) => id)).size, 4);
    for (const { meal, id, amount } of rows) { const r = recipeOf(id); assert.equal(r.meal, TYPE[meal]); assert.ok(amount >= .5 && amount <= MOST && Number.isInteger(amount * 2), name); assert.ok(suits(r, prefs)); if (prefs.kosher) assert.equal(notKosher(r), null); if (prefs.vegetarian) assert.equal(r.kind, "צמחוני"); }
  }
});

test("מבין התפריטים שבטווח, נבחר מי שקרוב ליעד החלבון", () => {
  const gap = (part, prefs) => { const t = target(2100, part), { rows } = buildMenu({ target: t, meals: ALL, prefs, seed: 3 }); return Math.abs(sumOf(rows).protein - t.protein) / t.protein; };
  for (const part of [.16, .2, .25, .3]) for (const prefs of PREFS) assert.ok(gap(part, prefs) <= MARGIN, `${part} ${JSON.stringify(prefs)}`);
});

test("יעד חלבון שהמתכונים לא מגיעים אליו: קרוב לטוב ביותר, וההצעות עדיין מתחלפות", () => {
  for (const prefs of PREFS) for (const [kcal, part] of [[2100, .1], [1500, .12], [2100, .35]]) {
    const t = target(kcal, part), menus = Array.from({ length: 12 }, (_, seed) => buildMenu({ target: t, meals: ALL, prefs, seed })), gaps = menus.map(({ rows }) => Math.abs(sumOf(rows).protein - t.protein));
    assert.ok(menus.every(({ fits }) => fits)); assert.ok(Math.max(...gaps) - Math.min(...gaps) <= t.protein * NEAR_BEST + 1e-6); assert.ok(new Set(menus.map((x) => JSON.stringify(x.rows))).size >= 3, `${kcal} ${part}`);
  }
});

test("אי אפשר להגיע ליעד: אומרים, ולא עוברים 3 מנות", () => {
  const { rows, fits } = buildMenu({ target: target(6000), meals: ALL, prefs: {} });
  assert.equal(fits, false); assert.equal(rows.length, 4); assert.ok(rows.every(({ amount }) => amount <= MOST)); assert.ok(sumOf(rows).kcal < 6000);
});

test("ארוחות פנויות: מתוכנן נחשב תפוס, ושעה שעברה לא מוצעת (NUT-20)", () => {
  assert.deepEqual([undefined, 3, 9, 12, 17, 20, 22, 23].map((hour) => openMeals([], hour).length), [4, 4, 4, 3, 2, 2, 1, 1]);
  assert.deepEqual(openMeals([{ meal: "lunch", status: "planned" }, { meal: "snack", status: "eaten" }], 9), ["breakfast", "dinner"]);
  assert.deepEqual(openMeals(ALL.map((meal) => ({ meal }))), []);
});

test("SAF-04: הארוחות שנשארו בגודל הרגיל שלהן", () => {
  assert.equal(Object.values(SHARES).reduce((a, b) => a + b).toFixed(6), "1.000000");
  assert.equal(goalOf(target(2000), ["dinner", "snack"]).kcal, 800); assert.equal(goalOf(target(2000), ALL).kcal, 2000);
  const { rows, fits } = buildMenu({ target: target(2000), meals: ["dinner", "snack"], prefs: {} });
  assert.ok(fits); assert.ok(sumOf(rows).kcal >= 800 && sumOf(rows).kcal <= 840);
});

test("החלפה: מתכון אחר לאותה ארוחה, בלי חזרה עד שנגמרו, ובלי מה שכבר ביומן", () => {
  const t = target(2100), prefs = { vegetarian: true }, start = buildMenu({ target: t, meals: ALL, prefs, seed: 1 }), first = start.rows[0].id;
  const used = ["own-01"].filter((id) => id !== first), seen = [first]; let rows = start.rows;
  for (let i = 0; i < 10 - 1 - used.length; i++) {
    const next = replaceRow({ target: t, meals: ALL, prefs, rows, meal: "breakfast", used, seen });
    assert.ok(!seen.includes(next.id) && !used.includes(next.id)); assert.equal(recipeOf(next.id).meal, "בוקר");
    seen.push(next.id); rows = rows.map((row) => (row.meal === "breakfast" ? next : row));
  }
  assert.ok(replaceRow({ target: t, meals: ALL, prefs, rows, meal: "breakfast", used, seen }));
  for (let seed = 0; seed < 20; seed++) assert.ok(!buildMenu({ target: t, meals: ALL, prefs, used: [first], seed }).rows.some(({ id }) => id === first));
});

test("אותו מספר נותן אותה הצעה, והערכים מהמתכון", () => {
  const make = (seed) => JSON.stringify(buildMenu({ target: target(2100), meals: ALL, prefs: {}, seed }));
  assert.equal(make(5), make(5)); assert.ok(new Set([1, 2, 3, 4, 5].map(make)).size > 3);
  const item = itemOf({ id: "own-01", amount: 1.5 }); assert.deepEqual([item.kind, item.ref, item.amount, item.per.kcal], ["recipe", "own-01", 1.5, recipeOf("own-01").perServing.kcal]);
});

test("עד 2 מנות כשאפשר, בלי לפגוע בקלוריות ובחלבון (REC-10)", () => {
  for (const prefs of PREFS) for (const [kcal, most] of [[1500, 0], [1800, 0], [2170, 0], [2500, .1], [3000, .45]]) {
    let large = 0, all = 0;
    for (const part of [.18, .22, .27]) for (let seed = 0; seed < 10; seed++) {
      const t = target(kcal, part), { rows, fits } = buildMenu({ target: t, meals: ALL, prefs, seed }), sum = sumOf(rows);
      assert.ok(fits && sum.kcal >= kcal && sum.kcal <= kcal * (1 + MARGIN)); assert.ok(Math.abs(sum.protein - t.protein) <= t.protein * NEAR_BEST, `${kcal} ${part}`);
      large += rows.filter(({ amount }) => amount > USUAL_MOST).length; all += rows.length;
    }
    assert.ok(large / all <= most, `${kcal} ${JSON.stringify(prefs)}: ${large} מתוך ${all}`);
  }
});

test("החלפה: קודם עד 2 מנות, וכשנגמרות האפשרויות בטווח גם יותר", () => {
  const t = target(3000, .22), start = buildMenu({ target: t, meals: ALL, prefs: {}, seed: 2 }), seen = [], amounts = []; let rows = start.rows;
  for (let i = 0; i < 20; i++) {
    seen.push(rows.find(({ meal }) => meal === "dinner").id);
    const next = replaceRow({ target: t, meals: ALL, prefs: {}, rows: start.rows, meal: "dinner", seen }); rows = start.rows.map((row) => (row.meal === "dinner" ? next : row));
    const { kcal } = sumOf(rows); if (kcal >= t.kcal && kcal <= t.kcal * (1 + MARGIN)) amounts.push(next.amount);
  }
  const first = amounts.findIndex((x) => x > USUAL_MOST);
  assert.ok(first > 0 && amounts.slice(first).every((x) => x > USUAL_MOST), amounts.join());
});
