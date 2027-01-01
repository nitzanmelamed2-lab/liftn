// כתיבה חופשית, מוצרים אישיים והחלפה (NUT-06 עד NUT-08), על המאגר והמתכונים האמיתיים. בלי מסך ובלי רשת.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromFood, fromRecipe, valuesOf } from "../app/nutrition/diary.js";
import { toFood } from "../app/nutrition/foods.js";
import { fromOwn, shownPer, toPer, warnings } from "../app/nutrition/own.js";
import { MAX_ROWS, createReader, usualCodes } from "../app/nutrition/parse.js";
import { RECIPES } from "../app/nutrition/recipes.js";
import { prepare, search } from "../app/nutrition/search.js";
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

test("NUT-06: תוספת אחרי ״עם״. כף רק לממרחים, רטבים וכדומה, ולשאר המידה הרגילה", () => {
  const grams = (row) => (row.unit === "" ? 1 : byCode.get(row.pick.food).units[row.unit][1]) * row.amount;
  check([["חזה עוף עם אורז", /חזה/, /^1 מנה בינונית \| אורז לבן/], ["סלמון עם תפוח אדמה", /סלמון/, /^1 יחידה בינונית \| תפוחי אדמה, אפויים/], ["פיתה עם שניצל וצ'יפס", /פיתה/, /^1 יחידה בינונית \| שניצל/, /^1 מנה בינונית \| תפוחי אדמה, מטוגנים/],
    ["קורנפלקס עם חלב", /קורנפלקס/, /^1 כוס \| חלב 3%/], ["קפה עם חלב וקורנפלקס עם חלב", /קפה/, /^1 כף \| חלב/, /קורנפלקס/, /^1 כוס \| חלב/], ["קפה עם סוכר וחלב", /קפה/, /^1 כפית \| סוכר/, /^1 כף \| חלב/], ["קפה עם 2 כפיות סוכר", /קפה/, /^2 כפית \| סוכר/], ["חזה עוף עם 3 כפות אורז", /חזה/, /^3 כף \| אורז/]]);
  // אותה מידה כמו כשכותבים את המאכל לבד
  for (const food of ["אורז", "פסטה", "תפוח אדמה", "בטטה", "קינואה", "עדשים", "סלט", "שניצל", "פירה", "צ'יפס"]) assert.equal(show(read(`חזה עוף עם ${food}`).at(-1)), show(read(food)[0]), food);
  for (const food of ["חמאה", "ריבה", "דבש", "טחינה", "חומוס", "גרנולה", "שמן זית", "מיונז", "קטשופ", "סוכר", "חמאת בוטנים", "גבינה לבנה"]) { const [, row] = read(`לחם עם ${food}`); assert.match(show(row), /^1 (כף|כפית) \|/, food); assert.ok(grams(row) <= 40, food); }
});

test("NUT-06: ״חלב סויה״ הוא ״משקה סויה״, ואבקת חלבון רק כשביקשו", () => {
  check([["חלב סויה", /^1 כוס \| משקה סויה/], ["כוס חלב סויה", /^1 כוס \| משקה סויה/], ["חלב שקדים", /^1 כוס \| משקה שקדים/], ["חלב סויה לייט", /משקה סויה, לייט/], ["200 מ\"ל חלב שיבולת שועל", /^200 גרם \| משקה שיבולת שועל/], ["חלב", /^1 כוס \| חלב 3%/]]);
  assert.match(show(read("חלב שיבולת שועל")[0]), /^undefined גרם \| משקה שיבולת שועל/); // אין משקל לכוס במאגר: שואלים
  for (const kind of ["סויה", "שקדים", "שיבולת שועל"]) { const [, row] = read(`קפה עם חלב ${kind}`); assert.match(show(row), new RegExp(`^10 גרם \\| משקה ${kind}`)); assert.match(row.notes.join(), /הצעה שלנו/); assert.match(options(`חלב ${kind}`)[0].food.name, new RegExp(`^משקה ${kind}`)); }
  const powder = /ISOLATE|CONCENTRATE|PROTEIN|WHEY|חלבון.*אבקה/i;
  for (const text of ["חלב סויה", "סויה", "חלב סויה וניל", "משקה סויה", "חלב", "מי גבינה", "אפונה", "גבינה", "קפה עם חלב סויה"]) { for (const row of read(text)) assert.ok(!powder.test(byCode.get(row.pick.food)?.name), text); assert.ok(!options(text).some((x) => powder.test(x.food?.name)), text); }
  assert.match(show(read("אבקת חלבון")[0]), powder); assert.match(show(read("חלבון סויה")[0]), /חלבון/);
  // התאמה לתחילת מילה בלבד מסומנת, ו"פירה" הוא לא "פירות"
  assert.match(show(read("שניצל עם פירה")[1]), /תפוחי אדמה, פירה/);
});

test("NUT-06: קולה זירו ופרוסת פיצה, ומה שאין לו ערך נשאר ״לא זיהינו״", () => {
  for (const text of ["קולה זירו", "קוקה קולה זירו", "קולה דיאט", "קולה בלי סוכר"]) assert.match(lines(text).join(), /^1 כוס \| משקה קל, קולה, ללא סוכר, דיאט$/, text);
  check([["פחית קולה זירו", /^1 פחית \| .*דיאט/], ["קולה", /^1 כוס \| משקה קל, קולה, כולל/], ["פרוסת פיצה", /^1 משולש \| פיצה/], ["2 פרוסות פיצה", /^2 משולש \| פיצה/], ["פרוסת לחם", /^1 פרוסה/], ["ספרייט זירו", "unknown"]]);
  assert.deepEqual(read("פרוסת פיצה")[0].notes, []);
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

test("NUT-06: טקסט שנקטע באמצע. מילת קישור בסוף לא נחשבת, והמאכל שלפניה מזוהה", () => {
  const same = (cut, whole) => assert.deepEqual(read(cut).map(({ text, ...row }) => row), read(whole).map(({ text, ...row }) => row), cut);
  for (const whole of ["עוף צלוי", "ביצה", "שתי ביצים", "אורז", "קפה עם סוכר", "2 פרוסות לחם", "ביצה וקפה"]) for (const word of ["עם", "בלי", "ללא", "ו", "ו-", "של", "או", "עם בלי"]) same(`${whole} ${word}`, whole);
  check([["עוף צלוי עם", /עוף/], ["ביצה ו", /^1 יחידה \| ביצה קשה/], ["שתי ביצים ו", /^2 יחידה \| ביצה קשה/], ["אורז בלי", /\| אורז לבן, מבושל/], ["ביצה ו לחם", /ביצה קשה/, /לחם לבן/], ["אורז עם ועוף", /אורז לבן/, /עוף/], ["כוס של", "unknown"]]);
  for (const text of ["עם", "בלי", "ללא", "ו", "ו-", "של", "עם בלי", " ", ","]) assert.deepEqual(read(text), [], text);
  // המילים עדיין עובדות באמצע
  check([["קפה עם חלב", /קפה/, /חלב 3%/], ["קפה בלי סוכר", /קפה/]]); assert.match(read("קפה בלי סוכר")[0].notes.join(), /לא הוספנו: סוכר/);
});

test("NUT-06: שום קיצוץ של משפט רגיל, אות אחרי אות, לא זורק שגיאה", () => {
  const sentences = ["אכלתי שתי ביצים, חצי אבוקדו וקפה עם חלב", "עוף צלוי עם אורז ובלי רוטב", "לא אכלתי לחם, אלא רק סלט עם שמן זית", "2 פרוסות לחם עם גבינה צהובה וכוס של מיץ תפוזים", "קפה עם סוכר עם חלב ו-3 עוגיות", "לא גמרתי את הפיצה (1/2) + קולה", "200 גרם חזה עוף עם כף וחצי טחינה", "עלי גפן ממולאים באורז ללא שמן"];
  let count = 0;
  for (const sentence of sentences) for (let end = 0; end <= sentence.length; end++) for (const text of [sentence.slice(0, end), sentence.slice(end)]) {
    let rows; assert.doesNotThrow(() => { rows = read(text); }, `״${text}״`); count++;
    for (const row of rows) { assert.ok(["ok", "unknown", "skipped"].includes(row.state), text); assert.ok(typeof row.text === "string" && !/undefined|NaN/.test(JSON.stringify(row)), text); }
  }
  assert.ok(count > 500);
});

test("NUT-06: עוף הוא בשר עוף, ולא פאי, עור או איבר פנימי", () => {
  const plain = /\| בשר עוף, נאכל ללא העור/;
  check([["עוף", plain], ["עוף צלוי", plain], ["עוף מבושל", plain], ["עוף בתנור", plain], ["אורז עם עוף", /\| אורז לבן, מבושל/, plain], ["עוף עם אורז", plain, /\| אורז לבן, מבושל/], ["סלט ועוף", /סלט ירקות/, plain], ["150 גרם עוף", /^150 גרם \| בשר עוף, נאכל ללא/], ["חזה עוף", /חזה אפוי/], ["כנפיים", /כנף.*צלוי/], ["פרגית", /פרגיות/],
    // מי שכתבה במפורש מקבלת את זה
    ["פאי עוף", /\| פאי עוף/], ["עור עוף", /עור, צלוי/], ["כבד עוף", /\| כבד עוף/], ["אורז עם ירקות", /^1 מנה \| /]]);
  for (const text of ["עוף", "עוף צלוי", "אורז עם עוף"]) assert.ok(read(text).every(({ notes }) => !notes.join().includes("לא מצאנו בדיוק")), text);
});

test("NUT-06: ללא גלוטן ודל לקטוז הם חלק מהשם. בלי גרסה כזאת השורה לא מזוהה, ולא מוחלפת ברגילה", () => {
  for (const less of ["ללא גלוטן", "בלי גלוטן", "נטול גלוטן", "ללא-גלוטן"]) {
    check([[`לחם ${less}`, /לחם לבן, ללא גלוטן$/], [`פסטה ${less}`, /פסטה, קמח תירס, ללא גלוטן, מבושל$/], [`קרקר ${less}`, /לחמית ללא גלוטן/], [`פירורי לחם ${less}`, /פירורי לחם ללא גלוטן/], ...["פיתה", "עוגיות", "לחמניה", "פנקייק", "כריך", "טוסט", "קוסקוס", "לחם מלא"].map((name) => [`${name} ${less}`, "unknown"]), [less, "unknown"]]);
    assert.doesNotMatch(read(`לחם ${less}`)[0].notes.join(), /לא הוספנו/);
  }
  for (const less of ["ללא לקטוז", "בלי לקטוז", "דל לקטוז", "נטול לקטוז"]) check([[`חלב ${less}`, /\| חלב 2% שומן, כולל דל לקטוז/], [`יוגורט ${less}`, "unknown"], [`גבינה צהובה ${less}`, "unknown"], [`חלב 1% ${less}`, "unknown"], [`קפה עם חלב ${less}`, /קפה/, /דל לקטוז/]]);
  // דל לקטוז במקום ללא לקטוז: מסומן לבדיקה
  assert.match(read("חלב ללא לקטוז")[0].notes.join(), /לא מצאנו בדיוק/); assert.doesNotMatch(read("חלב דל לקטוז")[0].notes.join(), /לא מצאנו בדיוק/);
  check([["לחם ללא גלוטן עם חמאה", /ללא גלוטן/, /חמאה/], ["פסטה עם רוטב ללא גלוטן", /ללא גלוטן/, "unknown"], ["קפה בלי סוכר", /קפה/]]); assert.match(read("קפה בלי סוכר")[0].notes.join(), /לא הוספנו: סוכר/);
  // הבחירה הידנית מציעה רק גרסאות כאלה
  for (const text of ["פיתה ללא גלוטן", "לחם בלי גלוטן"]) { const list = options(text); assert.ok(list.length > 3); assert.ok(list.every(({ food }) => /ללא\s+גלוטן/.test(food?.name ?? "")), text); } assert.match(options("לחם בלי גלוטן")[0].food.name, /^לחם/);
  // מוצר אישי עם השם הזה
  const mine = createReader({ index: prepare(foods), own: [{ id: "pita", name: "פיתה ללא גלוטן", unit: "יחידה", per: { kcal: 200 } }], recipes: [] }); for (const text of ["פיתה ללא גלוטן", "פיתה בלי גלוטן"]) assert.equal(mine.read(text)[0].pick.own, "pita");
});

test("NUT-06: מאכלים יומיומיים שזוהו כמאכל אחר", () => {
  check([["הודו", /בשר הודו.*צלוי/], ["בשר", /בשר בקר, מבושל/], ["בשר טחון", /בשר בקר, טחון/], ["סטייק", /סטייק בשר בקר/], ["קבב", /מבשר בקר/], ["דג", /דג בקלה אפוי/], ["תפוח אדמה אפוי", /תפוחי אדמה, אפויים/], ["פירה", /פירה/], ["אגוזים", /אגוזי מלך/], ["מרק ירקות", /^1 מנה בינונית \| מרק ירקות, תפו"א/], ["קוסקוס עם ירקות", /קוסקוס/, /ירקות מבושלים/],
    ["טוסט", /^2 פרוסה בינונית \| לחם לבן, קלוי/], ["2 כריכים", /^4 פרוסה בינונית \| לחם לבן/], ["כריך עם חביתה", /לחם לבן/, /חביתה/], ["כריך ביצה", /לחם לבן/, /ביצה קשה/], ["טוסט גבינה", /קלוי/, /גבינה צהובה/], ["כריך טונה וביצה", /^1 מנה \| /], ["סלט עם שמן זית", /סלט ירקות ישראלי/]]);
});

test("NUT-06: פירות ופשטידה הם כלליים מדי. לא מזוהים, ואפשר לבחור לבד", () => {
  check([...["פרי", "פירות", "פרות", "פירות טריים", "פירות חתוכים", "2 פירות", "200 גרם פירות", "כוס פירות", "פשטידה", "פשטידות", "2 חתיכות פשטידה"].map((text) => [text, "unknown"]),
    ["יוגורט עם פירות", /יוגורט/, "unknown"], ["יוגורט ופירות", /יוגורט/, "unknown"], ["פירות עם יוגורט", "unknown", /יוגורט/], ["פשטידה וסלט", "unknown", /סלט/],
    // מה שנשאר כמו קודם
    ["פירה", /תפוחי אדמה, פירה/], ["שניצל עם פירה", /שניצל/, /תפוחי אדמה, פירה/], ["סלט פירות", /\| סלט פירות/], ["פירות יבשים", /\| פירות יבשים/], ["יוגורט עם פירות יבשים", /יוגורט/, /\| פירות יבשים/], ["פירות יער", /\| פירות יער/], ["פשטידת תרד", /\| פשטידת תרד/], ["פשטידת ירקות", /\| פשטידת ירקות/]]);
  const names = (text) => options(text).map((x) => x.food?.name).filter(Boolean);
  for (const text of ["פרי", "פירות", "פירות חתוכים"]) { assert.ok(names(text).length > 3); assert.ok(names(text).every((name) => /פירות/.test(name)), text); }
  for (const text of ["פשטידה", "פשטידות"]) { assert.ok(names(text).length > 3); assert.ok(names(text).every((name) => /^פשטידת/.test(name)), text); }
});

test("NUT-05, NUT-06, NUT-11: קיצור מילים לא הופך מאכל אחד לאחר", () => {
  const { match } = createReader({ index: prepare(foods), recipes: RECIPES }), PAIRS = [["פירות", "פירה"], ["חלבה", "חלב"], ["לבנה", "לבן"], ["פרי", "פריכיות"], ["תה", "תות"], ["שמן", "שמנת"], ["שום", "שומשום"], ["מלח", "מלוח"], ["מלון", "מלפפון"], ["כרוב", "כרובית"], ["סלק", "סלרי"], ["צנון", "צנונית"], ["אפרסק", "אפרסמון"], ["במיה", "במבה"], ["דבש", "דג"]];
  const code = (text) => JSON.stringify(read(text)[0].pick ?? null);
  for (const [a, b] of PAIRS) { assert.notEqual(code(a), code(b), `${a}, ${b}`); if (match(a)) assert.notEqual(match(a).code, match(b)?.code, `${a}, ${b}`); }
  check([["חלבה", /\| חלבה פשוטה/], ["חלבה בלי סוכר", /\| חלבה ללא סוכר/], ["לחם עם חלבה", /לחם/, /\| חלבה/], ["חלב", /\| חלב 3%/], ["קפה עם חלב", /קפה/, /\| חלב 3%/], ["לבנה", /\| לאבנה/], ["לחם עם לבנה", /לחם/, /\| לאבנה/], ["2 כפות לבנה", /\| לאבנה/], ["גבינה לבנה", /\| גבינה לבנה/], ["לחם עם גבינה לבנה", /לחם/, /\| גבינה לבנה/], ["לבן", /\| לבן/]]);
  // רבים ויחיד עדיין אותו מאכל
  for (const [a, b] of [["ביצה", "ביצים"], ["עגבניה", "עגבניות"], ["בננה", "בננות"], ["תפוח", "תפוחים"], ["עוגיה", "עוגיות"], ["בטטה", "בטטות"], ["קציצה", "קציצות"], ["תמר", "תמרים"]]) assert.equal(code(a), code(b), `${a}, ${b}`);
  for (const text of ["פירות", "פרי", "פשטידה"]) assert.equal(match(text), null, text);
  assert.match(match("חלבה").name, /^חלבה/); assert.match(match("לבנה").name, /^לאבנה/);
  const found = search(prepare(foods), "חלבה").foods; assert.ok(found.length && found.every(({ name }) => /חלבה/.test(name)));
});
