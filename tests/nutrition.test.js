// מתכונים (REC), מאגר "צמרת" (NUT-14 עד NUT-16) וחיפוש (NUT-05). בלי רשת.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { toFood } from "../app/nutrition/foods.js";
import { GROUPS, KOSHER, MEALS, ideas, matching, mealAt, notKosher, ways } from "../app/nutrition/recipe-filter.js";
import { PICTURES, pictureOf } from "../app/nutrition/pictures.js";
import { RECIPES, recipeOf } from "../app/nutrition/recipes.js";
import { near, prepare, search } from "../app/nutrition/search.js";
import { convert } from "../tools/foods/build.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const data = JSON.parse(await read("../app/nutrition/foods.json")), source = JSON.parse(await read("fixtures/foods-source.json"));
const index = prepare(data.foods.map(toFood)), names = (text) => search(index, text).foods.map((f) => f.name);
const CREDIT = "Recipe courtesy of Keep the Beat™, National Heart, Lung, and Blood Institute.";

test("102 מתכונים, בלי כפילויות ובלי שדה חסר (REC-01, REC-05)", () => {
  assert.equal(RECIPES.length, 102);
  for (const key of ["id", "name"]) assert.equal(new Set(RECIPES.map((r) => r[key])).size, 102);
  for (const r of RECIPES) {
    assert.ok(MEALS.includes(r.meal) && ["פרווה", "חלבי", "בשרי", "בשר וחלב"].includes(r.kosher), r.id);
    assert.ok(Number.isInteger(r.minutes) && r.minutes > 0 && Number.isInteger(r.servings) && r.servings > 0, r.id);
    for (const list of [r.ingredients, r.steps, r.tips ?? ["x"]]) assert.ok(list.length && list.every((x) => typeof x === "string" && x.trim() === x && x), r.id);
    assert.deepEqual(Object.keys(r.perServing), ["kcal", "protein", "fat", "carbs", "fiber"], r.id);
    assert.ok(Object.values(r.perServing).every((n) => Number.isFinite(n) && n >= 0), r.id);
    assert.equal(typeof r.nutritionEstimated, "boolean");
  }
  assert.equal(recipeOf("__proto__"), null);
});

test("מספיק מתכונים בכל ארוחה ובכל סגנון (REC-02, REC-03)", () => {
  for (const meal of ["בוקר", "צהריים", "ערב", "נשנוש", "קינוח"]) assert.ok(matching({ meal: [meal] }).length >= 4, meal);
  for (const filter of [{ style: ["עתיר חלבון"] }, { style: ["מהיר"] }, { style: ["צמחוני"] }, { kosher: [KOSHER] }]) assert.ok(matching(filter).length >= 6, JSON.stringify(filter));
});

test("הסימונים תואמים לנתונים: 20 גרם חלבון, 20 דקות וצמחוני", () => {
  for (const r of RECIPES) {
    assert.equal(r.styles.includes("עתיר חלבון"), r.perServing.protein >= 20, r.id);
    assert.equal(r.styles.includes("מהיר"), r.minutes <= 20, r.id);
    assert.equal(r.styles.includes("צמחוני"), r.kind === "צמחוני", r.id);
  }
});

test("סינון: ערב, מהיר ועתיר חלבון מחזיר רק מה שעומד בשלושתם (REC-04)", () => {
  const found = matching({ meal: ["ערב"], style: ["מהיר", "עתיר חלבון"] });
  assert.deepEqual(found.map((r) => r.id), ["own-13", "own-16"]);
  assert.equal(matching({}).length, 102);
  assert.equal(matching({ meal: ["בוקר", "ערב"] }).length, matching({ meal: ["בוקר"] }).length + matching({ meal: ["ערב"] }).length);
  const [, , times] = GROUPS.find(([key]) => key === "time");
  assert.equal(times.reduce((sum, time) => sum + matching({ time: [time] }).length, 0), 102);
  const none = { meal: ["קינוח"], kosher: ["בשרי"] };
  assert.equal(matching(none).length, 0);
  assert.deepEqual(ways(none).map(({ key, count }) => [key, count]), [["meal", 26], ["kosher", 4]]);
});

test("כשר: בלי בשר וחלב ובלי עוף עם רוטב דגים, ועם הסבר (REC-08)", () => {
  const kosher = matching({ kosher: [KOSHER] });
  assert.equal(kosher.length, 93);
  assert.ok(kosher.every((r) => r.kosher !== "בשר וחלב" && !(r.kind === "בשר או עוף" && r.ingredients.some((x) => x.includes("רוטב דגים")))));
  assert.equal(RECIPES.filter(notKosher).length, 9);
  const both = matching({ kosher: [KOSHER, "בשרי"] });
  assert.ok(both.length === 24 && both.every((r) => r.kosher === "בשרי" && !notKosher(r)));
});

test("קרדיט של NHLBI מילה במילה, ו״הותאם״ בכל מתכון ששינינו", async () => {
  const theirs = RECIPES.filter((r) => r.source === "NHLBI"), adapted = ["nhlbi-20", "nhlbi-29", "nhlbi-46", "nhlbi-55", "nhlbi-58"];
  assert.equal(theirs.length, 76);
  for (const r of theirs) {
    assert.equal(r.credit, CREDIT);
    assert.match(r.sourceUrl, /^https:\/\/www\.nhlbi\.nih\.gov\/sites\/default\/files\/publications\/10-(7531|2921)\.pdf$/);
    assert.ok(Number.isInteger(r.sourcePage) && r.originalName);
    assert.equal(r.translated, adapted.includes(r.id) || r.nutritionEstimated ? "תורגם והותאם על ידי LiftN" : "תורגם לעברית על ידי LiftN", r.id);
  }
  // ערכים שחישבנו לא מיוחסים ל-NHLBI
  for (const r of RECIPES) assert.equal(r.nutritionSource, r.nutritionEstimated ? "חישוב שלנו לפי USDA SR28" : "NHLBI", r.id);
  const credits = await read("../app/credits.html");
  for (const text of [CREDIT, "Source: National Heart, Lung, and Blood Institute; National Institutes of Health; U.S. Department of Health and Human Services.", "מקור: מאגר התזונה, משרד הבריאות, data.gov.il", "https://data.gov.il/he/terms-of-use", "10-7531.pdf", "10-2921.pdf"]) assert.ok(credits.includes(text), text);
});

test("רעיונות לפי השעה: ב-21:00 אין בוקר (NUT-20)", () => {
  assert.deepEqual([4, 8, 12, 16, 21, 23].map(mealAt), ["נשנוש", "בוקר", "צהריים", "נשנוש", "ערב", "נשנוש"]);
  for (const meal of ["בוקר", "צהריים", "ערב", "נשנוש"]) {
    const found = ideas(meal, "2026-12-29");
    assert.ok(found.length === 3 && new Set(found).size === 3 && found.every((r) => r.meal === meal));
  }
  assert.notDeepEqual(ideas("ערב", "2026-12-29"), ideas("ערב", "2026-12-30"));
});

test("30 מאכלים זהים לשורות המקור של משרד הבריאות (NUT-16)", () => {
  assert.equal(source.foods.length, 30);
  const byCode = new Map(data.foods.map((f) => [f[0], f]));
  for (const row of source.foods) {
    const [, name, kcal, protein, fat, carbs, fiber, units] = byCode.get(row.Code);
    assert.deepEqual({ name, kcal, protein, fat, carbs, fiber }, { name: row.shmmitzrach, kcal: row.food_energy, protein: row.protein, fat: row.total_fat, carbs: row.carbohydrates, fiber: row.total_dietary_fiber });
    const mine = source.weights.filter((w) => w.mmitzrach === String(row.Code) && !["700", "2000"].includes(w.mida));
    assert.deepEqual(units, mine.map((w) => [source.units.find((u) => u.smlmida === w.mida).shmmida, Number(w.mishkal)]));
  }
});

test("המאגר: כל השורות, בלי כפילויות, וערך חסר נשאר חסר", () => {
  assert.equal(data.foods.length, data.source.tables[0].rows);
  assert.equal(new Set(data.foods.map((f) => f[0])).size, data.foods.length);
  assert.ok(data.foods.some((f) => f[6] === null));
  const row = { Code: 1, shmmitzrach: "א", food_energy: 10, protein: 0, total_fat: null, carbohydrates: 2, total_dietary_fiber: null };
  assert.deepEqual(convert({ foods: [row], units: [], weights: [] }), [[1, "א", 10, 0, null, 2, null, []]]);
  assert.throws(() => convert({ foods: [{ Code: 1 }], units: [], weights: [] }), /חסר במקור/);
  assert.throws(() => convert({ foods: [row], units: [], weights: [{ mmitzrach: "1", mida: "100", mishkal: "5" }] }), /יחידה/);
});

test("חיפוש: צורות רבים, כתיב מלא וחסר ושגיאות (NUT-05)", () => {
  for (const [text, first] of [["בננות", /^בננה/], ["תפוחים", /^תפוח/], ["עגבניה", /^עגבני/], ["עגבנייה", /^עגבני/], ["לחמניה", /^לחמני/], ["לחמנייה", /^לחמני/], ["מלפפונים", /^מלפפון/], ["קוטג׳", /קוטג/], ["קוטג'", /קוטג/]]) {
    const { foods, close } = search(index, text);
    assert.ok(foods.length > 0 && !close, text); assert.match(foods[0].name, first, text);
  }
  for (const [text, first] of [["עגבנייא", /^עגבני/], ["בננא", /^בננה/], ["מלפפןן", /^מלפפון/], ["שוקולאד", /^שוקולד/]]) {
    const { foods, close } = search(index, text);
    assert.ok(foods.length > 0 && close, text); assert.match(foods[0].name, first, text);
  }
  assert.ok(names("לחם מלא").every((name) => /לח/.test(name) && /מלא/.test(name)));
  assert.ok(names("חלב").slice(0, 30).every((name) => /(^|[^א-ת])חלב([^א-ת]|$)/.test(name)));
  for (const text of ["", " ", "א", "קקקקקקק", "(.*", "'"]) assert.deepEqual(names(text), [], text);
  assert.ok(near("אבגד", "אבדג") && near("אבגד", "אבד") && !near("אבגד", "אהוד"));
});

test("חיפוש: עם קליפה, עצם או גרעינים אחרי אותו מאכל בלעדיהם", () => {
  assert.equal(names("בננות")[0], "בננה, טריה, בלי קליפה");
  for (const [text, clean, waste] of [
    ["בננות", "בננה, טריה, בלי קליפה", "בננה, עם קליפה"], ["מלפפון", "מלפפון, טרי, בלי קליפה", "מלפפון, טרי, עם קליפה"], ["ביצה", "ביצה שלמה בלי קליפה", "ביצה שלמה עם קליפה"],
    ["דלעת", "דלעת, ללא קליפה וגרעינים, טריה", "דלעת, עם קליפה וגרעינים, טריה"], ["תמרים", "תמרים לחים, ללא גלעין", "תמרים לחים, עם גלעין"],
    ["ירך עוף", "בשר עוף, ירך, ללא עצם, צלוי, נאכל עם עור", "בשר עוף, ירך, עם עצמות ועור, לא מבושל"], ["בננא", "בננה, טריה, בלי קליפה", "בננה, עם קליפה"],
  ]) {
    const found = names(text), [a, b] = [found.indexOf(clean), found.indexOf(waste)];
    assert.ok(a >= 0 && b > a, `${text}: ${a}, ${b}`);
  }
  assert.ok(names("קיווי").includes("קיווי, עם קליפה")); // אין לו זוג, והוא לא נעלם
  assert.equal(names("בננה עם קליפה")[0], "בננה, עם קליפה");
});

test("תמונות מנות: לכל מתכון שני קבצים, ואין קובץ בלי מתכון (REC-11)", async () => {
  const files = await readdir(new URL("../app/nutrition/pictures/", import.meta.url));
  assert.deepEqual([...PICTURES].sort(), RECIPES.map((r) => r.id).sort());
  assert.deepEqual(files.sort(), RECIPES.flatMap((r) => [`${r.id}.webp`, `${r.id}-small.webp`]).sort());
  assert.match(pictureOf("own-01"), /\/nutrition\/pictures\/own-01\.webp$/); assert.match(pictureOf("own-01", "small"), /own-01-small\.webp$/); assert.equal(pictureOf("nothing"), null);
});
