// כתיבה חופשית, מוצרים אישיים והחלפה (NUT-06 עד NUT-08), על המאגר והמתכונים האמיתיים. בלי מסך ובלי רשת.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromFood, fromRecipe, valuesOf } from "../app/nutrition/diary.js";
import { toFood } from "../app/nutrition/foods.js";
import { fromOwn, shownPer, toPer, warnings } from "../app/nutrition/own.js";
import { MAX_ROWS, createReader, usualCodes } from "../app/nutrition/parse.js";
import { RECIPES } from "../app/nutrition/recipes.js";
import { prepare } from "../app/nutrition/search.js";
import { amountFor, proteinChange, proteinText } from "../app/nutrition/swap.js";

const foods = JSON.parse(readFileSync("app/nutrition/foods.json", "utf8")).foods.map(toFood), byCode = new Map(foods.map((food) => [food.code, food]));
const own = [{ id: "cake", name: "עוגה של סבתא", unit: "פרוסה", per: { kcal: 300 } }, { id: "mix", name: "תערובת הבית", unit: "גרם", per: { kcal: 4 } }, { id: "ball", name: "כדור של הבית", unit: "כדור", per: { kcal: 80 } }, { id: "bread", name: "לחם עם זיתים ובצל", unit: "פרוסה", per: { kcal: 90 } }];
const { read, options } = createReader({ index: prepare(foods.filter(({ name }) => !name.startsWith("FFQ"))), own, recipes: RECIPES });
// "2 × יחידה | ביצה..."
const show = (row) => {
  if (row.state !== "ok") return row.state;
  const food = byCode.get(row.pick.food);
  return `${row.amount} ${food ? (row.unit === "" ? "גרם" : food.units[row.unit][0]) : "מנה"} | ${food?.name ?? row.pick.own ?? row.pick.recipe}`;
};
const lines = (text) => read(text).map(show);
const check = (cases) => { for (const [text, ...want] of cases) { const got = lines(text); assert.equal(got.length, want.length, `${text}: ${got}`); want.forEach((x, i) => (x instanceof RegExp ? assert.match(got[i], x, text) : assert.equal(got[i], x, text))); } };

test("NUT-06: חמש הדוגמאות שליה וניצן ביקשו לבדוק", () => {
  check([["לא אכלתי לחם", "skipped"], ["20 סושי", /^20 יחידה קטנה \| סושי/], ["1/2 אבוקדו", /^0\.5 יחידה בינונית \| אבוקדו$/], ["½ אבוקדו", /^0\.5 יחידה בינונית \| אבוקדו$/], ["חצי אבוקדו", /^0\.5 יחידה בינונית \| אבוקדו$/],
    ["שתי ביצים וקפה עם חלב", /^2 יחידה \| ביצה קשה/, /^1 ספל \| קפה/, /^1 כף \| חלב 3%/]]);
  // שגיאות כתיב: מזוהה, ומסומן לבדיקה
  for (const [text, name] of [["2 בצים", /ביצה/], ["עגבנייא", /^עגבני/], ["יוגרט", /^יוגורט/], ["שוקולאד", /^שוקולד/], ["קוטגג", /קוטג/], ["בננא", /^בננה/], ["מלפפןן", /^מלפפון/], ["אבוקדוו", /^אבוקדו/], ["סושיי", /^סושי/]]) assert.match(byCode.get(read(text)[0].pick.food).name, name, text);
  assert.match(read("2 בצים")[0].notes[0], /לא מצאנו בדיוק/);
});

test("NUT-06: שלילה. מה שלא אכלו לא נכנס, וגם לא נעלם", () => {
  check([["לא אכלתי לחם, אבל אכלתי שתי ביצים", "skipped", /^2 יחידה/], ["לא אכלתי לחם וביצים", "skipped", "skipped"], ["לא אכלתי לחם. אכלתי בננה", "skipped", /בננה/], ["לא אכלתי לחם\nבננה", "skipped", /בננה/],
    ["אכלתי לחם ולא אכלתי גבינה", /לחם/, "skipped"], ["לחם לא אכלתי", "skipped"], ["לא לחם", "skipped"], ["לא אכלתי לחם אלא פיתה", "skipped", /פיתה/], ["לא גמרתי את הלחם", "unknown"], ["לא", "unknown"], ["קפה בלי סוכר", /קפה/]]);
  assert.ok(read("קפה בלי סוכר")[0].notes.includes("לא הוספנו: סוכר."));
});

test("NUT-06: כמויות ומידות", () => {
  check([["כוס וחצי אורז", /^1\.5 כוס \| אורז לבן, מבושל/], ["תפוח וחצי אבוקדו", /^1 יחידה בינונית \| תפוח/, /^0\.5 יחידה בינונית \| אבוקדו/], ["2 וחצי כפות טחינה", /^2\.5 כף/], ["1 1/2 כוסות חלב", /^1\.5 כוס/], ["1,5 כוסות חלב", /^1\.5 כוס/], ["100 גרם חזה עוף", /^100 גרם/], ["חזה עוף 150 גרם", /^150 גרם/], ["150גרם סלמון", /^150 גרם/],
    ["200 מ\"ל חלב", /^200 גרם/], ["קילו תפוחים", /^1000 גרם \| תפוח/], ["שתים עשרה עוגיות", /^12 יחידה/], ["בננה גדולה", /^1 יחידה גדולה/], ["משולש פיצה", /^1 משולש/], ["2 פרוסות לחם עם חמאה וריבה", /^2 פרוסה/, /^1 כף \| חמאה/, /^1 כף \| ריבה/], ["במבה", /^1 שקית/], ["חלב 3%", /^1 כוס/], ["2-3 עוגיות", "unknown"], ["1/0 לחם", "unknown"]]);
  assert.match(read("במבה")[0].notes[0], /לא כתבת כמות/); assert.deepEqual(read("20 סושי")[0].notes, []);
  // אין משקל ליחידה: שואלים, ולא ממציאים
  const missing = read("כוס ביצים קשות")[0]; assert.equal(missing.state === "ok" ? missing.amount : undefined, undefined);
});

test("NUT-06: מוצר אישי, מתכון, מה שלא זוהה, וטקסט ארוך או מוזר", () => {
  check([["עוגה של סבתא", "1 מנה | cake"], ["2 פרוסות עוגה של סבתא", "2 מנה | cake"], ["30 גרם תערובת הבית", "30 מנה | mix"], ["תערובת הבית", "undefined מנה | mix"], ["3 כדור של הבית", "3 מנה | ball"], ["2 לחם עם זיתים ובצל", "2 מנה | bread"], ["סלט טונה ואבוקדו", "1 מנה | nhlbi-05"], ["בלהבלה וביצה", "unknown", /ביצה/], ["אתמול אכלתי לחם", "unknown"]]);
  assert.deepEqual(read("בלהבלה")[0], { text: "בלהבלה", state: "unknown", hint: "בלהבלה" });
  assert.deepEqual([read(""), read(" \n , . "), read("אכלתי")], [[], [], []]);
  assert.ok(read("ביצה, ".repeat(300)).length <= MAX_ROWS);
  for (const text of ["(.*", "<img src=x onerror=alert(1)>", "'", "1/", "ו", "עם", "בלי", "עם עם עם", "ו ו ו", "%", "0"]) for (const row of read(text)) assert.ok(["ok", "unknown", "skipped"].includes(row.state), text);
  assert.ok(options("לחם מחמצת טעים").some((x) => /לחם/.test(x.food?.name))); assert.ok(options("הבננה").length > 0); assert.equal(options("קקקקקקק").length, 0);
  assert.ok(usualCodes().every((code) => byCode.has(code)));
});

test("NUT-06: כל מילה שכתבו מופיעה באחת השורות", () => {
  const skip = /^(אכלתי|היום|בבוקר|ו|עם)$/;
  for (const text of ["היום בבוקר אכלתי שתי ביצים וקפה עם חלב", "לא אכלתי לחם וגבינה, אבל אכלתי בלהבלה", "פיתה עם חומוס וסלט בלי בצל", "2-3 עוגיות וחצי משהו"]) {
    const seen = read(text).map((row) => row.text).join(" ");
    for (const word of text.replaceAll(",", "").split(" ")) if (!skip.test(word)) assert.ok(seen.includes(word) || seen.includes(word.replace(/^ו/, "")) || word === "אבל", `${text}: ${word}`);
  }
});

test("NUT-08: מוצר אישי. ל-100 גרם וליחידה, ערך חסר, ואזהרות שלא חוסמות", () => {
  const values = { kcal: 250, protein: 10, carbs: 30, fat: 10, fiber: undefined }, per = toPer(values, true);
  assert.deepEqual(per, { kcal: 2.5, protein: 0.1, carbs: 0.3, fat: 0.1 }); assert.deepEqual(shownPer({ unit: "גרם", per }), { kcal: 250, protein: 10, carbs: 30, fat: 10 });
  assert.equal(valuesOf({ ...fromOwn({ id: "a", name: "x", unit: "גרם", per }), amount: 60 }).kcal, 150); assert.deepEqual(shownPer({ unit: "פרוסה", per: { kcal: 300 } }), { kcal: 300 });
  assert.deepEqual(warnings(values, true), []); assert.deepEqual(warnings({}, true), []); assert.deepEqual(warnings({ kcal: 300 }, false), []);
  assert.match(warnings({ ...values, kcal: 25 }, true)[0], /בערך 250 קלוריות, והזנת 25/); assert.match(warnings({ ...values, kcal: 2500 }, true).join(), /900/);
  assert.equal(warnings({ kcal: 100, fat: 50 }, true).length, 1); assert.equal(warnings({ kcal: 500, protein: 5 }, true).length, 0); // חסר ערך, ולכן ייתכן שהשאר ממנו
  assert.match(warnings({ kcal: 480, protein: 60, carbs: 60, fat: 0 }, true).join(), /100 גרם/); assert.match(warnings({ kcal: 3000 }, false)[0], /ליחידה אחת/);
  // הסף לא מזהיר סתם: פחות מ-2% מהמאכלים במאגר
  const full = foods.filter((x) => ["kcal", "protein", "fat", "carbs"].every((key) => typeof x[key] === "number")); assert.ok(full.filter((x) => warnings(x, true).length).length / full.length < 0.02);
});

test("NUT-07: החלפה בהפרש של עד 5%, ובלי כמות לא סבירה", () => {
  let found = 0;
  for (const kcal of [60, 150, 330, 700]) {
    for (const source of [...foods.map((food) => ({ kind: "food", food })), ...RECIPES.map((recipe) => ({ kind: "recipe", recipe }))]) {
      const next = amountFor(source, kcal);
      if (!next) continue;
      found++;
      assert.ok(Math.abs(valuesOf(next).kcal - kcal) <= kcal * 0.05, `${next.name} ${kcal}`);
      const grams = next.unit === "גרם" ? next.amount : Number(next.unit.match(/([\d.]+) גרם/)?.[1] ?? 0) * next.amount;
      assert.ok(source.kind === "recipe" ? next.amount <= 3 : next.unit === "גרם" ? grams >= 10 && grams <= 500 : next.amount >= 0.5 && next.amount <= 3, `${next.name}: ${next.amount} ${next.unit}`);
      if (source.food?.kcal > 550) assert.ok(grams <= 120.5, `${next.name}: ${grams}`);
    }
  }
  assert.ok(found > 1000);
  const food = (code) => ({ kind: "food", food: byCode.get(code) });
  assert.equal(amountFor(food("3793"), 330), null); // 2.2 ק"ג מלפפון
  assert.equal(amountFor(food("4443"), 700), null); assert.equal(amountFor(food("10140"), 100), null); assert.equal(amountFor(food("3225"), 5), null); // שמן, מים, וכמעט בלי קלוריות
  assert.equal(amountFor({ kind: "own", food: own[0] }, 600).amount, 2); assert.equal(amountFor({ kind: "own", food: own[1] }, 400).amount, 100); assert.equal(amountFor({ kind: "own", food: { ...own[0], per: {} } }, 300), null);
  const recipe = { ...fromRecipe(RECIPES[0]), amount: 1 }, egg = { ...fromFood(byCode.get("1564")), amount: 100 };
  assert.equal(proteinChange(recipe, recipe), 0); assert.equal(proteinChange(recipe, { ...egg, per: { kcal: 1 } }), null); assert.equal(proteinText(-3.2), "חלבון: 3.2 ג׳ פחות"); assert.equal(proteinText(4), "חלבון: 4 ג׳ יותר"); assert.match(proteinText(null), /אין נתון/);
});
