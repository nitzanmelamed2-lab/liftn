// ציורי המאכלים, סדר ההצעות להחלפה, ותווית הכמות. על המאגר האמיתי, בלי מסך ובלי רשת.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { amountLabel } from "../app/nutrition/diary.js";
import { DRAWINGS, drawingOf } from "../app/nutrition/drawings.js";
import { prepare, search, tokens } from "../app/nutrition/search.js";
import { alikeOrder, isRare } from "../app/nutrition/swap.js";
import { toFood } from "../app/nutrition/foods.js";

const FOODS = JSON.parse(readFileSync(new URL("../app/nutrition/foods.json", import.meta.url))).foods.map(toFood);
const each = (table, options) => { for (const [drawing, names] of Object.entries(table)) for (const name of names.split("|")) assert.equal(drawingOf(name, options), drawing, name); };

test("מאכלים נפוצים מקבלים את הציור שלהם", () => each({
  milk: "חלב 3% שומן, תנובה|משקה חלב, שוקו 2% שומן", egg: "ביצה קשה שלמה, ללא קליפה, עם מלח|ביצים", omelette: "חביתה|ביצה או חביתה מטוגנת בשמן סויה|שקשוקה בשמן זית", bread: "לחם לבן, קלוי|לחם מחיטה מלאה|חלה", flatbread: "פיתה, קלויה",
  tomato: "עגבניה, טריה|עגבנייה|עגבניות שרי", cucumber: "מלפפון, טרי, עם קליפה", potato: "תפוחי אדמה, אפויים|תפוח אדמה", apple: "תפוח עץ, בלי קליפה|תפוח", eggplant: "חצילים טריים|חציל", chicken: "בשר עוף, חזה אפוי בשמן זית|חזה עוף", meat: "בשר בקר, מבושל", fish: "דג סלמון אפוי בשמן סויה|טונה במים",
  cheese: "גבינה צהובה 28% שומן|גבינה בולגרית 5%", bowl: "גבינה לבנה 5%|גבינת קוטג' 5%|קוטג'|יוגורט 3%", rice: "אורז לבן, מבושל", pasta: "אטריות/פסטה, חיטה, מבושלות|ספגטי", banana: "בננה, טריה", drink: "משקה קל, קולה|מיץ תפוזים, סחוט טרי", "apple-juice": "מיץ תפוחים", coffee: "קפה, מוכן קפוצ'ינו", salad: "סלט ירקות עם שמן זית", hamburger: "המבורגר|המבורגר קלאסיק בלחמנייה",
}));

test("מילים דומות לא מתבלבלות: רק מילים שלמות, ומתחילת השם", () => {
  each({ plate: "חלבה|חלבון|חלב אם|חצי|מלבין|ביצי דגים, מבושלות|ביצה, תרנגול הודו|תות עץ|דבש תמרים|עוגות אורז|פלפל שחור|שעועית ירוקה, מבושלת|בצל ירוק|תפוחי אדמה, חטיף, צ'יפס|סלט ביצים עם מיונז|סלט פירות|פשטידת תרד|קציצות דג|ממרח תמרים|", eggplant: "חציל", egg: "ביצה" });
  assert.equal(drawingOf("פלפל אדום, טרי"), "pepper");
});

// אלרגיות: ציור לא מראה מרכיב שלא נמצא במאכל
test("אלרגיות: אגוזים, תחליפי חלב, ללא גלוטן ומן הצומח מקבלים ציור כללי", () => {
  each({ plate: "שקדים לא קלויים, ללא מלח|אגוזי מלך, בלי קליפה|אגוז, פיסטוק, קלוי|אגוזי קשיו, טבעיים|חמאת שקדים|חטיף בוטנים, במבה|משקה סויה מועשר|משקה שקדים, אלפרו|משקה שיבולת שועל, 3.5% שומן|משקה אורז|חלב סויה|חלב שקדים|חלב קוקוס|חלב שיבולת שועל|שוקו סויה|מילקשייק סויה|חלב צמחי|גלידה בשומן צמחי פרווה|גבינה טבעונית|גבינת טופו צהובה|גבינה ללא חלב|חמאה טבעונית|מרגרינה, חבילה"
    + "|לחם ללא גלוטן|לחם לבן, ללא גלוטן|לחם נטול גלוטן|לחמניה ללא-גלוטן|פיתה ללא גלוטן|פסטה ללא גלוטן|עוגה ללא גלוטן|עוגיות ללא גלוטן|פיצה, בסיס אפוי, ללא גלוטן|לחם מקמח תירס|לחם אורז|לחם שקדים|טורטיה, מתירס|אטריות אורז, מבושלות|פסטה מעדשים, קטניות"
    + "|המבורגר מן הצומח, טבעול|המבורגר טבעוני|בשר טבעוני|טונה טבעונית|ביצה טבעונית|תחליף ביצה|חביתת חומוס|פיצה ללא גבינה|פיצה טבעונית|סושי צמחוני|נקניקיות עוף|בשר בקר, טחון, עם חלבון צמחי" });
  each({ peanuts: "בוטנים, קלויים|חמאת בוטנים טבעית" }); // רק בוטנים
});

test("אלרגיות, על כל המאגר", () => {
  const wrong = FOODS.filter(({ name }) => {
    const drawing = drawingOf(name);
    return (drawing === "peanuts" && !/^(בוטנים|חמאת בוטנים)/.test(name)) || (drawing === "milk" && !/^(חלב|משקה חלב|מילקשייק|שוקו)(?=[\s,])/.test(name)) || (drawing !== "plate" && /גלוטן/.test(name))
      || (["bread", "flatbread", "pasta", "pizza"].includes(drawing) && /תירס גרעינים|מקמח תירס|קמח אורז/.test(name)) || (/^משקה (סויה|שקדים|שיבולת|אורז|אגוזי)|^(שקדים|אגוז)/.test(name) && drawing !== "plate");
  });
  assert.deepEqual(wrong.map((x) => x.name), []);
});

test("קערה כללית לקוסקוס, לעדשים, לתבשילים ולמרקים, ושעועית רק לשעועית", () => {
  each({ bowl: "קוסקוס מבושל ללא שמן|עדשים יבשים, מבושלים|תבשיל ירקות|חמין בקר|מרק עוף עם אטריות|מרק ירקות", beans: "שעועית לבנה יבשה, מבושלת", plate: "טחינה גולמית|שמן זית|סלט טחינה" });
  assert.ok(FOODS.filter((x) => drawingOf(x.name) === "beans").every((x) => x.name.startsWith("שעועית")));
});

test("מוצר אישי: ציור רק כשכל השם מוכר", () => {
  each({ milk: "חלב|חלב 3%", bread: "לחם|לחם מלא|לחם ביתי", tomato: "עגבניות", peanuts: "חמאת בוטנים", plate: "לחם של סבתא מקמח שקדים|חלב מיוחד|קרמשניט|עוגה של נועה|פיצה עם משהו|לחם ללא גלוטן|חלב סויה" }, { sure: true });
});

test("יותר מחצי מהמאגר עם ציור. לכל ציור יש קובץ, ואין קבצים מיותרים", () => {
  const drawn = FOODS.filter((x) => drawingOf(x.name) !== "plate").length / FOODS.length;
  assert.ok(drawn > .5 && drawn < .6, String(drawn));
  assert.equal(DRAWINGS.length, 70);
  assert.deepEqual(readdirSync(new URL("../app/nutrition/drawings/", import.meta.url)).sort(), [...DRAWINGS.map((x) => `${x}.webp`), "LICENSE.txt"].sort());
});

const index = prepare(FOODS), like = (name) => { const [first] = tokens(name); return alikeOrder(search(index, first).foods.filter((x) => tokens(x.name)[0] === first), name).map((x) => x.name); };
test("NUT-07: מאכלים נדירים לא מוצעים, אבל נמצאים בחיפוש", () => {
  for (const [from, rare, text] of [["ביצה קשה שלמה, ללא קליפה, עם מלח", "ביצה, תרנגול הודו", "ביצה הודו"], ["חלב 3% שומן, תנובה", "חלב בופאלו", "חלב בופאלו"], ["חלב 3% שומן, תנובה", "חלב נאקות (גמלים)", "חלב נאקות"], ["דג סלמון אפוי", "דג סלמון, מוס", "סלמון מוס"]]) {
    assert.ok(isRare(rare), rare); assert.ok(!like(from).includes(rare), rare);
    assert.ok(search(index, text).foods.some((x) => x.name === rare), `${rare} לא נמצא בחיפוש`);
  }
  assert.ok(like("ביצה קשה שלמה, ללא קליפה, עם מלח").slice(0, 6).some((x) => x.startsWith("ביצה או חביתה")));
  assert.ok(like("חלב 3% שומן, תנובה").slice(0, 5).every((x) => /^חלב (מלא|\d)/.test(x)));
  assert.ok(like("בשר עוף, חזה אפוי בשמן זית").slice(0, 6).every((x) => /^בשר (עוף|הודו), חזה/.test(x) || x.startsWith("בשר עוף")));
  for (const name of ["דג מוסר, מבושל", "חלב 1% שומן", "לחם לבן"]) assert.ok(!isRare(name), name);
});

test("תווית הכמות: בלי סוגריים כפולים", () => {
  assert.equal(amountLabel("יחידה (50 גרם)"), "כמות: יחידה (50 גרם)"); assert.equal(amountLabel("גרם"), "כמות (גרם)");
});
