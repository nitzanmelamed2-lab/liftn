// החלפה באותן קלוריות (NUT-07), בלי מסך: איזו כמות של מאכל אחר נותנת אותן קלוריות, בהפרש של עד 5%. כמות לא סבירה לא מוצעת.
import { GRAM, fromFood, fromRecipe, valuesOf } from "./diary.js";
import { fromOwn } from "./own.js";

export const CLOSE = 0.05, LEAST_KCAL = 20;
const HALVES = [1, 1.5, 0.5, 2, 2.5, 3];
// מידות של אריזה שלמה, ולא של מה שאוכלים בפעם אחת
const PACK = /אריזה|חבילה|קופסה|קרטון|בקבוק|צנצנת|חפיסה|מאד|ראש|טבליה|טיפה|מצקת/;
const DENSE = 550, DENSE_MOST = 40, MOST = 500, UNKNOWN_MOST = 300, FEWEST = 10; // גרמים. מעל DENSE קלוריות ל-100 גרם: שמן, חמאה, אגוזים
export const notReady = (name) => /לא מבושל|מיובש|אבק|קמח|תרכיז|יבש|תינוקות|חלב אם|עם קליפה|עם עצם|עם עצמות|עם גלעין/.test(name);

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
