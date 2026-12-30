// היעד, היומן והמים (NUT-01 עד NUT-04, NUT-17 עד NUT-19, REC-09, SAF-01, SAF-04, UX-01, UX-05). מספרים סינתטיים.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { addDays, amountProblem, amountText, chosenGoal, fromFood, fromRecipe, partOf, targetOn, toComplete, totals, valuesOf, withStars } from "../app/nutrition/diary.js";
import { fromOwn } from "../app/nutrition/own.js";
import { RECIPES } from "../app/nutrition/recipes.js";
import { createFoodStore } from "../app/nutrition/store.js";
import { calculate, lowest, macros, maintenance, manual, missingFor, offerFor, resting } from "../app/nutrition/target.js";

const woman = (more) => ({ sex: "f", age: 30, heightCm: 165, weightKg: 65, activity: "low", goals: ["loss"], days: [0], workoutTypes: ["gym"], ...more });

test("הנוסחה: מקדמי Mifflin, מחושבים ביד", () => {
  assert.equal(resting(woman()).toFixed(2), (649.35 + 1031.25 - 147.6 - 161).toFixed(2));
  assert.equal(resting(woman({ sex: "m" })) - resting(woman()), 166);
  for (const [activity, by] of [["low", 1.53], ["medium", 1.76], ["high", 2]]) assert.equal(maintenance(woman({ activity })), resting(woman()) * by);
});

test("יעד מחושב: כל המקרים מהטבלה שאושרה", () => {
  const cases = [
    [woman(), 2100, ["in-range"]], [woman({ weightKg: 80 }), 1830, []], [woman({ goals: ["keep"] }), 2100, []], [woman({ goals: [] }), 2100, []],
    [woman({ age: 60, heightCm: 150, weightKg: 60 }), 1200, ["floor"]], [woman({ activity: "medium", goals: ["gain", "strength"] }), 2780, []],
    [woman({ age: 25, heightCm: 170, weightKg: 52 }), 1990, ["low-bmi"]], [woman({ sex: "m", age: 35, heightCm: 178, weightKg: 85, activity: "medium" }), 2660, []],
    [woman({ goals: undefined, goal: "loss", weightKg: 80 }), 1830, []],
  ];
  for (const [d, kcal, notes] of cases) { const got = calculate(d); assert.deepEqual([got.kcal, got.notes], [kcal, notes], JSON.stringify(d)); }
  assert.equal(calculate(woman({ age: 79 })), null);
  assert.ok(calculate(woman({ age: 78 })));
  assert.deepEqual(missingFor({ age: 30, heightCm: 165 }), ["sex", "weightKg", "activity"]);
});

test("SAF-01: בכל שילוב, היעד לא מתחת לרצפה או למה שמותר, והיחסים בטווח", () => {
  let seen = 0;
  for (const sex of ["f", "m"]) for (const age of [18, 40, 60, 78]) for (const heightCm of [120, 150, 170, 200, 230]) for (const weightKg of [30, 45, 60, 80, 120, 200, 300])
    for (const activity of ["low", "medium", "high"]) for (const goal of ["loss", "keep", "gain"]) for (const trains of [true, false]) {
      const d = woman({ sex, age, heightCm, weightKg, activity, goals: [goal], ...(!trains && { workoutTypes: [] }) });
      const got = calculate(d), bmi = weightKg / (heightCm / 100) ** 2;
      assert.ok(got.kcal >= (sex === "f" ? 1200 : 1500));
      if (bmi < 25) assert.ok(got.kcal >= maintenance(d));
      assert.ok(got.kcal >= lowest(d).kcal, "יעד מחושב תמיד מותר גם ידנית");
      const { protein, fat, carbs } = got, part = (grams, by) => (grams * by) / got.kcal;
      assert.ok(part(protein, 4) > .098 && part(protein, 4) < .352 && part(fat, 9) > .196 && part(fat, 9) < .284 && part(carbs, 4) > .445 && part(carbs, 4) < .655, JSON.stringify([d, got]));
      assert.ok(Math.abs(protein * 4 + fat * 9 + carbs * 4 - got.kcal) <= 2);
      seen++;
    }
  assert.ok(seen > 2000);
});

test("יעד ידני: אותן הגנות (SAF-01)", () => {
  assert.deepEqual([manual(800, woman()).problem, manual(800, woman({ weightKg: 80 })).problem, manual(1200, woman({ weightKg: 80 })).problem], ["ten", "floor", undefined]);
  assert.equal(manual(1499, woman({ sex: "m", weightKg: 90 })).problem, "floor");
  // BMI 18.5 עד 25: עד 10% מתחת להערכה (2099.2)
  assert.equal(lowest(woman()).kcal, 1890); assert.equal(manual(1889, woman()).problem, "ten"); assert.equal(manual(1890, woman()).target.kcal, 1890);
  // מתחת ל-18.5: לא מתחת לשמירה
  const thin = woman({ age: 25, heightCm: 170, weightKg: 52 });
  assert.equal(manual(1980, thin).problem, "low-bmi"); assert.ok(manual(1990, thin).target);
  assert.equal(manual(NaN, woman()).problem, "number"); assert.equal(manual(20000, woman()).problem, "high");
  assert.ok(manual(5000, woman()).target);
});

test("חלבון לפי מטרה ואימונים", () => {
  assert.equal(macros(2100, woman({ goals: ["keep"] })).protein, 91); // 1.4 × 65
  for (const goal of ["loss", "gain", "strength"]) assert.equal(macros(2100, woman({ goals: [goal] })).protein, 104);
  assert.equal(macros(2100, woman({ days: [] })).protein, 53); // 0.8 × 65 = 52, ומינימום 10% מהקלוריות
  assert.equal(macros(1200, woman({ weightKg: 120 })).protein, 105); // 35%
});

test("NUT-19: שקילה או פרט שהשתנו רק מציעים", () => {
  const target = { source: "calculated", kcal: 2100, weightId: "w1" };
  assert.equal(offerFor(target, woman(), { id: "w1", weightKg: 65 }), null);
  assert.deepEqual(offerFor(target, woman({ weightKg: 80 }), { id: "w2", weightKg: 80 }), { key: "w2:1830", weighed: true });
  assert.equal(offerFor(target, woman({ activity: "high" }), { id: "w1", weightKg: 65 }).weighed, false);
  assert.ok(offerFor({ source: "manual", kcal: 2000, weightId: "w1" }, woman(), { id: "w2", weightKg: 64 }));
  assert.equal(offerFor({ source: "manual", kcal: 2000, weightId: "w1" }, woman(), { id: "w1", weightKg: 65 }), null);
  assert.equal(offerFor(null, woman(), { id: "w1", weightKg: 65 }), null);
  assert.equal(offerFor(target, woman({ activity: undefined }), { id: "w2", weightKg: 65 }), null);
});

const food = { code: "15", name: "חלב", kcal: 60, protein: 3.3, fat: 3, carbs: 4.7, fiber: null, units: [["כוס", 240]] };
test("כמויות: ממאכל ומתכון, והסיכום שווה לסכום השורות (NUT-01, NUT-02, REC-09)", () => {
  const cup = { ...fromFood(food, food.units[0]), amount: 1.5, status: "eaten" };
  assert.deepEqual(valuesOf(cup), { kcal: 216, protein: 11.9, fat: 10.8, carbs: 16.9 }); // 360 גרם
  assert.equal(amountText(cup), "1.5 × כוס (240 גרם)");
  assert.deepEqual(valuesOf({ ...fromFood(food), amount: 250 }).kcal, 150);
  for (const recipe of RECIPES) assert.equal(valuesOf({ ...fromRecipe(recipe), amount: 2 }).kcal, Math.round(recipe.perServing.kcal * 2), recipe.id);
  const list = Array.from({ length: 30 }, (_, i) => ({ ...fromFood({ ...food, kcal: 33.3 + i }), amount: 37, status: i % 3 ? "eaten" : "planned" }));
  assert.equal(totals(list).kcal, list.filter((x) => x.status === "eaten").reduce((sum, x) => sum + valuesOf(x).kcal, 0));
  assert.equal(totals([{ ...cup, status: "planned" }]).kcal, 0);
  assert.equal(totals([{ ...fromFood({ ...food, kcal: null }), amount: 100, status: "eaten" }]).missing, true);
  for (const bad of [0, -1, NaN, undefined, 6000]) assert.ok(amountProblem(bad, {}), String(bad));
  assert.ok(amountProblem(100, { kcal: 1000 })); assert.equal(amountProblem(0.5, { kcal: 100 }), null);
});

test("ארוחה חלקית מושלמת, ימים ויעדים", () => {
  assert.deepEqual(toComplete([{ id: 1, status: "eaten" }, { id: 2, status: "planned" }]).map((x) => x.id), [2]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01"); assert.equal(addDays("2027-03-28", -2), "2027-03-26");
  const targets = [{ from: "2026-12-30", kcal: 3 }, { from: "2026-12-30", kcal: 2 }, { from: "2026-12-20", kcal: 1 }];
  assert.deepEqual(["2026-12-19", "2026-12-29", "2026-12-30", "2027-01-05"].map((date) => targetOn(targets, date)?.kcal), [undefined, 1, 3, 3]);
  const days = { "2026-12-20": { goal: 10 }, "2026-12-25": { cups: 3 }, "2026-12-28": { goal: 0 } };
  assert.deepEqual(["2026-12-19", "2026-12-26", "2026-12-30"].map((date) => chosenGoal(days, date)), [undefined, 10, 0]);
});

// ---- הטלפון והשרת ----
const memory = () => { const data = {}; return new Proxy({ getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } }, { ownKeys: () => Object.keys(data), getOwnPropertyDescriptor: (_, k) => ({ value: data[k], enumerable: true, configurable: true }) }); };
const today = "2026-12-30", clock = () => new Date("2026-12-30T10:00:00Z");
function server() {
  const s = { items: new Map(), meals: new Map(), own: new Map(), prefs: {}, days: new Map(), targets: [], weight: null, online: true, refuse: false, calls: 0 };
  const go = () => { s.calls++; if (!s.online) throw new Error("offline"); };
  s.remote = {
    loadItems: async (from) => { go(); return [...s.items].filter(([, x]) => x.date >= from).map(([id, x]) => ({ ...x, id })); },
    saveItem: async (id, x) => { go(); if (s.refuse === id) throw Object.assign(new Error(), { code: "permission-denied" }); s.items.set(id, structuredClone(x)); },
    deleteItem: async (id) => { go(); s.items.delete(id); },
    loadMeals: async () => { go(); return [...s.meals].map(([id, x]) => ({ ...x, id })); }, saveMeal: async (id, x) => { go(); s.meals.set(id, structuredClone(x)); }, deleteMeal: async (id) => { go(); s.meals.delete(id); },
    loadOwn: async () => { go(); return [...s.own].map(([id, x]) => ({ ...x, id })); }, saveOwn: async (id, x) => { go(); s.own.set(id, structuredClone(x)); }, deleteOwn: async (id) => { go(); s.own.delete(id); },
    loadPrefs: async () => { go(); return structuredClone(s.prefs); }, savePrefs: async ({ set = {}, stars = {} }) => { go(); s.prefs = { ...s.prefs, ...set, ...(Object.keys(stars).length && { favorites: withStars(s.prefs.favorites ?? [], stars) }) }; return structuredClone(s.prefs); },
    loadDays: async () => { go(); return [...s.days].map(([date, d]) => ({ ...d, date })); },
    saveDay: async (date, { delta, goal, changed }) => { go(); const old = s.days.get(date), keep = changed ? goal : old?.goal ?? goal, day = { cups: Math.min(40, Math.max(0, (old?.cups ?? 0) + delta)), ...(keep !== undefined && { goal: keep }) }; s.days.set(date, day); return { ...day }; },
    loadTargets: async () => { go(); return s.targets; }, loadWeight: async () => { go(); return s.weight; },
  };
  return s;
}
let ids = 0;
const phone = (s, storage = memory()) => createFoodStore({ uid: "dana", remote: s.remote, storage, now: clock, random: () => `id${++ids}` });
const settle = async (store) => { await store.sync(); await store.sync(); };
const item = (more) => ({ ...fromFood(food), amount: 100, date: today, meal: "lunch", status: "eaten", ...more });

test("NUT-04, UX-01: הוספה לא מוחקת, וביטול מחזיר בדיוק את מה שהיה", async () => {
  const s = server(), store = phone(s);
  store.save(item({ name: "א" })); await settle(store);
  const one = store.items(today), undoAdd = store.save(item({ name: "ב" }));
  assert.deepEqual(store.items(today).map((x) => x.name), ["א", "ב"]);
  undoAdd(); await settle(store);
  assert.deepEqual(store.items(today), one); assert.equal(s.items.size, 1);
  const undoChange = store.save({ ...one[0], amount: 7, note: "חדש", status: "planned" }); await settle(store);
  assert.equal(s.items.get(one[0].id).amount, 7);
  undoChange(); await settle(store); assert.deepEqual(store.items(today), one); assert.equal(s.items.get(one[0].id).amount, 100);
  const undoDrop = store.drop(one[0].id); await settle(store);
  assert.equal(s.items.size, 0); assert.deepEqual(store.items(today), []);
  await store.refresh({ food: true }); assert.deepEqual(store.items(today), []);
  undoDrop(); await settle(store); assert.deepEqual(store.items(today), one); assert.equal(s.items.size, 1);
  assert.equal(store.waiting(), 0);
});

test("UX-05: בלי חיבור הכול נשמר בטלפון, ונשלח כשהוא חוזר", async () => {
  const s = server(), storage = memory(), store = phone(s, storage);
  s.online = false;
  store.save(item()); store.addCups(today, 1); store.addCups(today, 1); store.setGoal(today, 10); await settle(store);
  assert.equal(store.status(), "waiting"); assert.equal(store.waiting(), 2);
  const again = phone(s, storage); // האפליקציה נפתחה מחדש
  assert.deepEqual([again.items(today).length, again.cups(today), again.goal(today)], [1, 2, 10]);
  s.online = true; await settle(again);
  assert.deepEqual([s.items.size, s.days.get(today), again.waiting()], [1, { cups: 2, goal: 10 }, 0]);
});

test("מים: שני מכשירים, יום חדש, מספר יומי מהיום והלאה, ולא מתחת ל-0", async () => {
  const s = server(), a = phone(s), b = phone(s);
  for (let i = 0; i < 5; i++) a.addCups(today, 1);
  await settle(a);
  b.addCups(today, 1); await settle(b); // לא ראה את החמש
  assert.equal(s.days.get(today).cups, 6); assert.equal(b.cups(today), 6);
  assert.equal(b.cups("2026-12-31"), 0); assert.equal(b.cups(today), 6);
  b.setGoal("2026-12-31", 9); await settle(b);
  assert.deepEqual([b.goal(today), b.goal("2026-12-31"), b.goal("2027-01-04")], [undefined, 9, 9]);
  a.addCups(today, -1); for (let i = 0; i < 20; i++) a.addCups(today, -1);
  assert.equal(a.cups(today), 0); await settle(a); a.addCups(today, 1); await settle(a); assert.equal(a.cups(today), s.days.get(today).cups);
});

test("פריט שנדחה בשרת לא עוצר את האחרים", async () => {
  const s = server(), store = phone(s);
  s.refuse = "bad"; store.save({ ...item(), id: "bad" }); store.save(item()); store.addCups(today, 1); await settle(store);
  assert.deepEqual([store.status(), store.waiting(), s.items.size, s.days.get(today).cups], ["refused", 1, 1, 1]);
});

test("שינוי בזמן טעינה או שליחה לא הולך לאיבוד", async () => {
  const s = server(), store = phone(s);
  store.save({ ...item(), id: "x" }); await settle(store);
  const real = s.remote.loadItems; let open; const gate = new Promise((r) => { open = r; });
  s.remote.loadItems = async (from) => { const list = await real(from); await gate; return list; };
  const loading = store.refresh({ food: true });
  await new Promise((r) => setTimeout(r, 5));
  store.save({ ...store.item("x"), amount: 5 }); store.save({ ...item(), id: "y" }); store.addCups(today, 1); await settle(store);
  open(); await loading;
  assert.deepEqual([store.item("x").amount, Boolean(store.item("y")), store.cups(today)], [5, true, 1]);
  // ומחיקה בזמן טעינה לא חוזרת
  let open2; const gate2 = new Promise((r) => { open2 = r; });
  s.remote.loadItems = async (from) => { const list = await real(from); await gate2; return list; };
  const loading2 = store.refresh({ food: true }); await new Promise((r) => setTimeout(r, 5));
  store.drop("y"); await settle(store); open2(); await loading2; assert.equal(store.item("y"), null);
});

test("שתי טעינות במקביל: גם הראשונה מסתיימת רק כשהנתונים כאן", async () => {
  const s = server(), store = phone(s); s.weight = { id: "w1", weightKg: 65 };
  const real = s.remote.loadWeight; s.remote.loadWeight = async () => { await new Promise((r) => setTimeout(r, 5)); return real(); };
  const first = store.refresh({ food: true }), second = store.refresh({ food: true });
  await first; assert.equal(store.weight().weightKg, 65); await second;
});

test("NUT-09: ארוחה שמורה נשמרת, משתנה ונמחקת בלי לגעת ביומן, גם בלי חיבור", async () => {
  const s = server(), storage = memory(), store = phone(s, storage), parts = [partOf(item({ note: "x" })), partOf({ ...item(), name: "ב", amount: 50 })];
  assert.deepEqual(Object.keys(parts[0]).sort(), ["amount", "kind", "name", "per", "ref", "unit"]);
  s.online = false; store.saveMeal({ name: "הבוקר שלי", items: parts }); await settle(store); assert.equal(store.waiting(), 1);
  const again = phone(s, storage), [meal] = again.meals(); assert.equal(meal.name, "הבוקר שלי");
  again.save(...meal.items.map((x) => ({ ...x, date: today, meal: "breakfast", status: "eaten" }))); const day = again.items(today); assert.equal(day.length, 2);
  s.online = true; await settle(again); assert.equal(s.meals.size, 1); assert.deepEqual(Object.keys(s.meals.get(meal.id)).sort(), ["items", "name"]);
  const undoEdit = again.saveMeal({ id: meal.id, name: "חדש", items: [parts[1]] }); await settle(again); assert.equal(s.meals.get(meal.id).items.length, 1); assert.deepEqual(again.items(today), day);
  undoEdit(); await settle(again); assert.deepEqual(again.meal(meal.id), meal);
  const undoDrop = again.dropMeal(meal.id); await settle(again); assert.equal(s.meals.size, 0); await again.refresh({ food: true }); assert.deepEqual(again.meals(), []); assert.deepEqual(again.items(today), day);
  undoDrop(); await settle(again); assert.deepEqual(again.meals(), [meal]);
  const undoNew = again.saveMeal({ name: "עוד", items: parts }); undoNew(); await settle(again); assert.equal(s.meals.size, 1);
  await again.refresh({ food: false }); assert.deepEqual(again.meals(), []);
  assert.equal(totals(parts).kcal, parts.reduce((sum, x) => sum + valuesOf(x).kcal, 0)); // בארוחה שמורה הכול נספר
});

test("העדפות התפריט: נשמרות, נשלחות, ולא נדרסות בטעינה", async () => {
  const s = server(), store = phone(s); assert.deepEqual(store.prefs(), { kosher: false, vegetarian: false });
  s.prefs = { kosher: true, vegetarian: false }; await store.refresh({ food: true }); assert.equal(store.prefs().kosher, true);
  s.online = false; store.setPrefs({ vegetarian: true }); await settle(store); assert.equal(store.waiting(), 1);
  s.online = true; await store.refresh({ food: true }); assert.deepEqual([store.prefs(), s.prefs, store.waiting()], [{ kosher: true, vegetarian: true }, { kosher: true, vegetarian: true }, 0]);
});

test("NUT-08: מוצר אישי נשמר, משתנה ונמחק בלי לגעת ביומן, גם בלי חיבור", async () => {
  const s = server(), store = phone(s); s.online = false;
  const { id, undo } = store.saveOwn({ name: "עוגה", unit: "פרוסה", per: { kcal: 300 } }); await settle(store); assert.equal(store.waiting(), 1);
  store.save({ ...fromOwn(store.ownFood(id)), amount: 2, date: today, meal: "snack", status: "eaten" }); const day = store.items(today);
  s.online = true; await settle(store); assert.deepEqual([...s.own], [[id, { name: "עוגה", unit: "פרוסה", per: { kcal: 300 } }]]);
  const edit = store.saveOwn({ id, name: "עוגה", unit: "פרוסה", per: { kcal: 100 } }); await settle(store); assert.equal(s.own.get(id).per.kcal, 100); assert.deepEqual(store.items(today), day);
  edit.undo(); await settle(store); assert.equal(s.own.get(id).per.kcal, 300);
  const back = store.dropOwn(id); await settle(store); assert.equal(s.own.size, 0); assert.deepEqual(store.items(today), day); assert.deepEqual(store.recent(5), []); await store.refresh({ food: true }); assert.deepEqual(store.ownFoods(), []);
  back(); await settle(store); assert.equal(store.ownFoods().length, 1); assert.deepEqual(store.recent(5), [{ id: `own:${id}`, name: "עוגה" }]);
  undo(); await settle(store); assert.equal(s.own.size, 0);
  store.saveOwn({ name: "x", unit: "מנה", per: {} }); await store.refresh({ food: false }); assert.deepEqual(store.ownFoods(), []);
});

test("NUT-08: מועדפים משני מכשירים לא דורסים זה את זה, והאחרונים מהיומן", async () => {
  const s = server(), one = phone(s), two = phone(s); s.prefs = { kosher: true, vegetarian: false, favorites: ["food:1", "food:2"] }; await one.refresh({ food: true }); await two.refresh({ food: true });
  s.online = false; one.setFavorite("food:3", true); one.setFavorite("food:1", false); await settle(one); s.online = true;
  two.setFavorite("own:a", true); two.setPrefs({ vegetarian: true }); await settle(two); await settle(one);
  assert.deepEqual(s.prefs, { kosher: true, vegetarian: true, favorites: ["food:2", "own:a", "food:3"] }); assert.deepEqual([one.favorites(), one.prefs().vegetarian], [s.prefs.favorites, true]);
  for (let i = one.favorites().length; i < 100; i++) assert.ok(one.setFavorite(`food:x${i}`, true)); assert.equal(one.setFavorite("food:last", true), false); assert.equal(one.favorites().length, 100);
  const at = (createdAt, more) => ({ ...item(), createdAt, ...more }); one.save(at(1), at(2, { ref: "9", name: "ב" }), at(3), at(4, { kind: "free", ref: undefined }));
  assert.deepEqual(one.recent(5).map((x) => x.id), [`food:${food.code}`, "food:9"]); const undo = one.save(at(9, { ref: "7" })); assert.equal(one.recent(5)[0].id, "food:7"); undo(); assert.equal(one.recent(5)[0].id, `food:${food.code}`);
});

test("SAF-02: במעבר ל״ללא יעדים״ נשארים בטלפון רק המים, והמשקל לא נשמר בו בכלל", async () => {
  const s = server(), storage = memory(), store = phone(s, storage);
  s.targets = [{ kcal: 2100, from: today, weightId: "w1" }]; s.weight = { id: "w1", weightKg: 65.4321 };
  store.save(item()); store.addCups(today, 1); await store.refresh({ food: true });
  assert.equal(store.target(today).kcal, 2100); assert.equal(store.weight().weightKg, 65.4321);
  assert.ok(!JSON.stringify(storage.getItem("liftn-food:dana")).includes("65.4321"));
  await store.refresh({ food: false });
  assert.deepEqual([store.items(today), store.target(today), store.weight(), store.cups(today)], [[], null, null, 1]);
  // טעינה ישנה שמסתיימת אחרי המעבר לא מחזירה את היומן
  const real = s.remote.loadItems; let open; const gate = new Promise((r) => { open = r; });
  s.remote.loadItems = async (from) => { const list = await real(from); await gate; return list; };
  const slow = store.refresh({ food: true }); await new Promise((r) => setTimeout(r, 5));
  await store.refresh({ food: false }); open(); await slow; assert.deepEqual([store.items(today), store.target(today)], [[], null]);
  await store.clear(); assert.equal(storage.getItem("liftn-food:dana"), null);
});

test("SAF-04: בלי מילים שיפוטיות ובלי פיצוי במסכים ובקוד המאמנות על תזונה", () => {
  for (const file of ["app/screens/diary.js", "app/screens/target.js", "app/screens/nutrition.js"]) assert.doesNotMatch(readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, ""), /חרגת|חריגה|אסור|רמאות|לפצות|פיצוי|נכשלת|אשמה|מגיע לך/, file);
});
