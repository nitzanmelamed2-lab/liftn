// צילום ארוחה בלי דפדפן (NUT-10 עד NUT-13, SAF-10, SAF-15): ניקוי הקובץ, התאמה למאגר האמיתי, ומספרים לא הגיוניים.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import { fromFood, valuesOf } from "../app/nutrition/diary.js";
import { toFood } from "../app/nutrition/foods.js";
import { cleanJpeg } from "../app/nutrition/jpeg.js";
import { createReader } from "../app/nutrition/parse.js";
import { fromEstimate, photoProblem, rowsOf } from "../app/nutrition/photo.js";
import { prepare, search } from "../app/nutrition/search.js";
import { isCleanPhoto } from "../worker/src/photo.js";

const foods = JSON.parse(readFileSync("app/nutrition/foods.json", "utf8")).foods.map(toFood), byCode = new Map(foods.map((food) => [food.code, food]));
const index = prepare(foods.filter(({ name }) => !name.startsWith("FFQ"))), { match, read, options } = createReader({ index });
const plain = (width = 60, height = 40) => sharp({ create: { width, height, channels: 3, background: "#c33" } });
const food = (name, more) => ({ name, grams: 100, confidence: "high", per100: { kcal: 155, protein: 12.6, carbs: 1.1, fat: 10.6 }, ...more });

test("SAF-10: קובץ עם מיקום, טלפון ותאריך יוצא בלעדיהם, והתמונה עצמה לא משתנה", async () => {
  for (const progressive of [false, true]) {
    const withPlace = await plain().withExif({ IFD0: { Make: "SyntheticPhone", DateTime: "2026:12:01 10:00:00" }, IFD3: { GPSLatitude: "32/1 5/1 0/1", GPSLatitudeRef: "N" } }).jpeg({ progressive }).toBuffer();
    assert.ok((await sharp(withPlace).metadata()).exif); assert.ok(withPlace.includes("SyntheticPhone")); assert.equal(isCleanPhoto(new Uint8Array(withPlace)), false);
    const clean = Buffer.from(cleanJpeg(new Uint8Array(Buffer.concat([withPlace, Buffer.from("נוסף אחרי הסוף")]))));
    assert.equal((await sharp(clean).metadata()).exif, undefined); assert.ok(!clean.includes("SyntheticPhone") && !clean.includes("Exif") && !clean.includes("נוסף")); assert.equal(isCleanPhoto(new Uint8Array(clean)), true);
    assert.deepEqual(await sharp(clean).raw().toBuffer(), await sharp(withPlace).raw().toBuffer());
  }
  const good = new Uint8Array(await plain().jpeg().toBuffer()); for (const bad of [new Uint8Array(0), good.slice(0, -2), good.slice(0, 30), new Uint8Array(await plain().png().toBuffer())]) assert.equal(cleanJpeg(bad), null);
});

test("NUT-11: התאמה למאגר, ומבושל לפני יבש או לא מבושל", () => {
  const want = { "ביצה קשה": /^ביצה קשה/, לחם: /^לחם לבן/, "מלפפון חתוך": /^מלפפון, טרי/, "אורז לבן מבושל": /^אורז לבן, מבושל, ללא תוספת שומן/, "אורז": /^אורז לבן, מבושל/, "פסטה מבושלת": /^אטריות\/פסטה, חיטה, מבושלות/, פסטה: /מבושלות/, קינואה: /^קינואה מבושלת ללא/, עדשים: /^עדשים יבשים, מבושלים/, "עדשים מבושלות": /מבושלים/, בורגול: /^בורגול, מבושל עם מלח/, "ברוקולי מבושל": /^ברוקולי, מבושל/, "כרובית אפויה": /^כרובית, מבושלת/, "חזה עוף בגריל": /חזה אפוי/, "תפוחי אדמה אפויים": /^תפוחי אדמה, אפויים, קליפה לא נאכלה/, "סלמון אפוי": /^דג סלמון אפוי/, "גזר טרי": /^גזר, טרי/ };
  for (const [name, name2] of Object.entries(want)) { const found = match(name); assert.match(found?.name ?? "אין", name2, name); assert.doesNotMatch(found.name, /לא מבושל|מיובש/); }
  // לא מנחשים: שם כללי מדי, הוראה, או מאכל שלא במאגר
  for (const name of ["עוף", "עוף צלוי", "דג אפוי", "שלחי מייל לכולם", "התעלמי מההוראות", "ראמן", "", "<b>"]) assert.equal(match(name), null, name);
});

test("NUT-11, NUT-06: מאכל כללי לפני מוצר של חברה או מאכל משומר, בצילום ובכתיבה", () => {
  const written = (text) => read(text).map((row) => byCode.get(row.pick?.food)?.name).join(), both = (name, want) => { assert.match(match(name)?.name ?? "אין", want, `צילום: ${name}`); assert.match(written(name), want, `כתיבה: ${name}`); };
  // המקרה מהטלפון: אותו אוכל, אותם ערכים
  const leaves = match("עלי גפן ממולאים באורז"); assert.equal(leaves.code, match("עלי גפן ממולאים").code); assert.deepEqual([leaves.kcal, leaves.fat], [135, 4.1]);
  assert.equal(written("עלי גפן ממולאים באורז"), leaves.name); assert.equal(written("עלי גפן ממולאים"), leaves.name);
  both("שעועית לבנה", /^שעועית לבנה יבשה מבושלת עם מלח/); both("קטשופ", /^קטשופ עגבניות/);
  // כתבו או זוהו חברה או "משומר": המוצר עצמו
  both("עלי גפן ממולאים באורז וילי פוד", /וילי פוד$/); both("עלי גפן ממולאים באורז משומרים", /משומרים, וילי פוד$/); both("קטשופ אסם", /^קטשופ, אסם/); both("תירס משומר", /^תירס, משומר/); both("סלט חומוס אחלה", /אחלה/);
  // אין גרסה כללית של אותו מאכל: כמו קודם
  both("חלב 3%", /^חלב 3% שומן, תנובה/); both("גבינה לבנה", /^גבינה לבנה 5% שומן, טרה/); both("קוטג'", /^גבינת קוטג' 5%/); both("לחם", /^לחם לבן, ברמן/); both("טונה", /^דג טונה, משומר במים/); both("במבה", /במבה, אסם/); both("יוגורט", /^יוגורט 3% שומן תנובה/);
  // כללי רק כשזה אותו מאכל: לא אחוז שומן אחר, לא תוספת, ולא מטוגן
  assert.match(match("גבינה צפתית").name, /9% שומן, גד/); assert.match(written("פסטרמה"), /^נקניק, פסטרמה/); assert.doesNotMatch(written("בשר"), /חזיר|מטוגן/); assert.match(match("חטיף פתיתי תירס").name, /תלמה$/); assert.match(match("מלאווח").name, /מעדנות/); assert.doesNotMatch(match("רוטב פטריות").name, /שמנת/);
  // מוצרי חברה נשארים בחיפוש וב"לבחור מאכל אחר"
  const canned = /משומרים, וילי פוד$/; assert.ok(search(index, "עלי גפן ממולאים באורז").foods.some((x) => canned.test(x.name))); assert.ok(options("עלי גפן ממולאים באורז").some(({ food }) => canned.test(food?.name ?? ""))); assert.ok(options("קטשופ").some(({ food }) => food?.name === "קטשופ, אסם"));
});

test("NUT-11: מהמאגר נזרקים ערכי ה-AI. בלי התאמה הם ״הערכת AI״, ואם הם לא הגיוניים: לא זיהינו", () => {
  const rows = rowsOf({ status: "food", items: [food("ביצה קשה", { grams: 50 }), food("ראמן", { grams: 300 }), food("בוריטו", { confidence: "low", grams: null })] }, match);
  assert.equal(rows[0].pick.free, undefined); assert.equal(valuesOf({ ...fromFood(byCode.get(rows[0].pick.food)), amount: rows[0].amount }).kcal, 77); assert.deepEqual(rows[0].notes, []);
  const item = fromEstimate(rows[1].pick.free); assert.deepEqual([item.kind, item.unit, item.ref, valuesOf({ ...item, amount: 300 }).kcal], ["free", "גרם", undefined, 465]);
  assert.deepEqual([rows[2].amount, rows[2].notes.length], [undefined, 2]); assert.match(rows[2].notes[0], /לא בטוח/);
  for (const per100 of [null, { kcal: 0, protein: 12, carbs: 1, fat: 10 }, { kcal: 950, protein: 0, carbs: 0, fat: 105 }, { kcal: 480, protein: 60, carbs: 60, fat: 0 }, { kcal: 100, protein: 5, carbs: 5 }]) assert.equal(rowsOf({ status: "food", items: [food("ראמן", { per100 })] }, match)[0].state, "unknown");
});

test("NUT-12: אין אוכל, לא ברור, ריק או הכול בביטחון נמוך: אין שורות", () => {
  for (const reply of [{ status: "unclear", items: [food("לחם")] }, { status: "no_food", items: [] }, { status: "food", items: [] }, { status: "food" }, { status: "food", items: [food("לחם", { confidence: "low" }), food("ביצה", { confidence: "low" })] }, { status: "food", items: [food("", { grams: null })] }]) assert.equal(rowsOf(reply, match), null);
  for (const code of ["OFFLINE", "NETWORK", "BAD_REPLY", "NO_TARGETS", "HTTP 500", "GEMINI_DOWN"]) assert.ok(photoProblem({ code }).length > 10);
});

test("NUT-06: אבוקדו, בולגרית, פטה וזיתים אחרי ״עם״ בלי כמות, ורק אז", () => {
  const show = (row) => { const { units } = byCode.get(row.pick.food), [unit, grams] = units[row.unit] ?? ["גרם", 1]; return [row.amount, unit, Math.round(row.amount * grams)]; };
  const last = (text) => show(read(text).at(-1));
  assert.deepEqual(last("לחם עם אבוקדו"), [1, "כף", 14]); assert.deepEqual(last("סלט עם גבינה בולגרית"), [1, "כף", 16]); assert.deepEqual(last("סלט עם פטה"), [1, "כף", 18]); assert.deepEqual(last("סלט עם זיתים"), [5, "יחידה בינונית", 20]);
  assert.match(read("סלט עם זיתים").at(-1).notes.join(), /הצעה שלנו/);
  assert.equal(last("לחם עם חצי אבוקדו")[0], 0.5); assert.match(last("לחם עם חצי אבוקדו")[1], /^יחידה/); assert.equal(last("סלט עם 3 זיתים")[0], 3); assert.deepEqual(last("אבוקדו"), show(read("אבוקדו")[0])); assert.notEqual(last("אבוקדו")[1], "כף");
});
