// החלפה באותן קלוריות (NUT-07), בלי מסך: איזו כמות של מאכל אחר נותנת אותן קלוריות, בהפרש של עד 5%. כמות לא סבירה לא מוצעת.
import { GRAM, fromFood, fromRecipe, valuesOf } from "./diary.js";
import { drawingOf } from "./drawings.js";
import { fromOwn } from "./own.js";
import { usualCodes } from "./parse.js";
import { tokens } from "./search.js";

export const CLOSE = 0.05, LEAST_KCAL = 20;
const HALVES = [1, 1.5, 0.5, 2, 2.5, 3];
// מידות של אריזה שלמה, ולא של מה שאוכלים בפעם אחת
const PACK = /אריזה|חבילה|קופסה|קרטון|בקבוק|צנצנת|חפיסה|מאד|ראש|טבליה|טיפה|מצקת/;
const DENSE = 550, DENSE_MOST = 40, MOST = 500, UNKNOWN_MOST = 300, FEWEST = 10; // גרמים. מעל DENSE קלוריות ל-100 גרם: שמן, חמאה, אגוזים
export const notReady = (name) => /לא מבושל|מיובש|אבק|קמח|תרכיז|יבש|תינוקות|חלב אם|עם קליפה|עם עצם|עם עצמות|עם גלעין/.test(name);

// הצעות דומות (לפני שמחפשים): נפוצים קודם, ואז השמות הפשוטים. מאכל נדיר נמצא רק בחיפוש
const RARE = new RegExp(["תרנגול הודו", "ברווז", "אווז", "שליו", "יען", "בופאלו", "נאקות", "גמלים", "ארנבת?", "סוס", "בשר עז", "חזיר", "מוח", "לשון", "לב", "טחול", "קורקבנים?", "מוס", "סביצ'ה", "סורימי", "ביצי דגים", "עוף, (?:עור|גב)", "ביצה שלמה (?:בלי|עם) קליפה", "מיובשת?", "מסוכר", "משוחזר", "מפוסטר", "אבקה", "חלבון", "חלמון", "לתעשייה", "קליפה$"]
  .map((part) => `(?<![א-ת])${part}(?![א-ת])`).join("|")); // "ביצה שלמה בלי קליפה" היא ביצה לא מבושלת
const WORKED = /מונבט|מטוגן|מטוגנ|כבוש|מעושן|משומר|במילוי|ממולא|בבלילה|מקדונלדס|(?<!או )קפוא|לא מבושל|רוטב|ברסק|(?<![א-ת])עם (?!מלח)|בשמן|מרגרינה/;
export const isRare = (name) => RARE.test(name);
let usual = null;
export function alikeOrder(foods, name) {
  usual ??= new Set(usualCodes());
  const kindOf = (text) => drawingOf(text).replace("omelette", "egg"), kind = kindOf(name), words = tokens(name);
  const score = (food) => (kindOf(food.name) === kind ? 0 : 1000) + (usual.has(String(food.code)) ? 0 : 100) + (WORKED.test(food.name) ? 50 : 0) + tokens(food.name).length - 6 * new Set(tokens(food.name).filter((word) => words.includes(word))).size;
  return foods.filter((food) => !isRare(food.name) && !notReady(food.name)).map((food) => [score(food), food]).sort((a, b) => a[0] - b[0]).map(([, food]) => food);
}

export function amountFor(source, kcal) {
  const fits = (item) => { const got = valuesOf(item).kcal; return got !== undefined && Math.abs(got - kcal) <= kcal * CLOSE; };
  const first = (base) => HALVES.map((amount) => ({ ...base, amount })).find(fits);
  if (!(kcal >= LEAST_KCAL)) return null;
  if (source.kind === "recipe") return first(fromRecipe(source.recipe)) ?? null;
  if (source.kind === "own" && source.food.unit !== GRAM) return first(fromOwn(source.food)) ?? null;
  const own = source.kind === "own", { food } = source, per100 = own ? (food.per.kcal ?? 0) * 100 : food.kcal;
  if (!per100) return null;
  const dense = per100 > DENSE, units = own ? [] : food.units.filter(([name, grams]) => !PACK.test(name) && grams >= 5 && (!dense || grams <= DENSE_MOST));
  for (const unit of units) { const found = first(fromFood(food, unit)); if (found) return found; }
  const most = dense ? DENSE_MOST : units.length ? Math.min(MOST, 3 * Math.max(...units.map(([, grams]) => grams))) : UNKNOWN_MOST;
  const base = own ? fromOwn(food) : fromFood(food), exact = kcal / per100 * 100;
  return [Math.round(exact / 5) * 5, Math.round(exact)].filter((amount) => amount >= FEWEST && amount <= most).map((amount) => ({ ...base, amount })).find(fits) ?? null;
}

// השינוי בחלבון, בלי שיפוט. null: חסר ערך באחד מהם
export function proteinChange(before, after) {
  const [a, b] = [valuesOf(before).protein, valuesOf(after).protein];
  return a === undefined || b === undefined ? null : Math.round((b - a) * 10) / 10;
}
export const proteinText = (change) => (change === null ? "אין נתון על החלבון" : change === 0 ? "אותה כמות חלבון" : `חלבון: ${Math.abs(change)} ג׳ ${change > 0 ? "יותר" : "פחות"}`);
