// יומן האכילה (NUT-01 עד NUT-04, REC-09), בלי מסך ובלי רשת. כל פריט הוא מסמך נפרד, ולכן הוספה לא יכולה למחוק פריט אחר.
import { mealAt } from "./recipe-filter.js";

// [מפתח, כותרת, סוג הארוחה במתכונים]
export const MEALS = [["breakfast", "ארוחת בוקר", "בוקר"], ["lunch", "ארוחת צהריים", "צהריים"], ["dinner", "ארוחת ערב", "ערב"], ["snack", "נשנושים", "נשנוש"]];
export const mealNow = (hour) => MEALS.find(([, , type]) => type === mealAt(hour))[0];
export const mealOfRecipe = ({ meal }, hour) => MEALS.find(([, , type]) => type === meal)?.[0] ?? (meal === "קינוח" ? "snack" : mealNow(hour));

export const KEYS = ["kcal", "protein", "fat", "carbs", "fiber"];
export const LIMITS = { amount: [0.01, 5000], total: 20000, note: 200 };
export const GRAM = "גרם", SERVING = "מנה";
const number = (x) => typeof x === "number" && Number.isFinite(x);
const fixed = (x, digits) => Number(x.toFixed(digits));
const tenth = (x) => Math.round(x * 10) / 10;

// הערכים של יחידה אחת. ערך שחסר במקור נשאר חסר, ולא הופך ל-0
const scaled = (values, by) => Object.fromEntries(KEYS.filter((key) => number(values[key])).map((key) => [key, fixed(values[key] * by, 5)]));
// unit: [שם, גרמים] מהמאגר, או undefined כשהכמות בגרמים
export const fromFood = (food, unit) => ({ kind: "food", ref: food.code, name: food.name.slice(0, 200), unit: unit ? `${unit[0]} (${tenth(unit[1])} גרם)` : GRAM, per: scaled(food, (unit ? unit[1] : 1) / 100) });
export const fromRecipe = (recipe) => ({ kind: "recipe", ref: recipe.id, name: recipe.name, unit: SERVING, per: scaled(recipe.perServing, 1) });

// מה שמוצג לפריט: קלוריות שלמות, וגרמים בעשיריות. הסיכום מחבר את המספרים האלה, ולכן הוא תמיד שווה לסכום השורות
export const valuesOf = ({ per, amount }) => Object.fromEntries(KEYS.filter((key) => number(per[key])).map((key) => [key, key === "kcal" ? Math.round(per[key] * amount) : tenth(per[key] * amount)]));
export function totals(items) {
  const sum = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  let missing = false;
  for (const item of items) {
    if (item.status && item.status !== "eaten") continue; // בארוחה שמורה אין מצב, והכול נספר
    const values = valuesOf(item);
    for (const key of Object.keys(sum)) { if (key in values) sum[key] = tenth(sum[key] + values[key]); else missing = true; }
  }
  return { ...sum, missing };
}

export function amountProblem(amount, per) {
  if (!number(amount) || amount < LIMITS.amount[0]) return "צריך להזין מספר גדול מ-0.";
  if (amount > LIMITS.amount[1] || (per.kcal ?? 0) * amount > LIMITS.total) return "הכמות גדולה מאוד. כדאי לבדוק את המספר.";
  return null;
}
// "יחידה (50 גרם)": בלי סוגריים בתוך סוגריים
export const amountLabel = (unit) => (unit.includes("(") ? `כמות: ${unit}` : `כמות (${unit})`);
export function amountText({ unit, amount }) {
  const n = fixed(amount, 2);
  if (unit === GRAM) return `${n} גרם`;
  if (unit === SERVING) return n === 1 ? "מנה אחת" : `${n} מנות`;
  return n === 1 ? unit : `${n} × ${unit}`;
}

// NUT-03: סימון ארוחה משלים את מה שעוד לא סומן. מה שכבר נאכל לא משתנה
export const toComplete = (items) => items.filter((item) => item.status === "planned");

export const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
// היעד שהיה בתוקף באותו יום: האחרון שנשמר עד סופו (NUT-17). targets: מהחדש לישן
export const targetOn = (targets, date) => targets.find((target) => target.from <= date) ?? null;

// ---- אחרונים ומועדפים (NUT-08). מזהה: "food:15", "recipe:own-01" או "own:..." ----
export const MOST_FAVORITES = 100; // כמו ב-firestore.rules
// האחרונים מחושבים מהיומן שבטלפון, ולכן "ביטול" מתקן גם אותם. כל דבר פעם אחת, מהחדש לישן
export function recentOf(items, count) {
  const seen = new Map();
  for (const { kind, ref, name } of [...items].sort((a, b) => b.createdAt - a.createdAt)) if (ref && !seen.has(`${kind}:${ref}`)) seen.set(`${kind}:${ref}`, name);
  return [...seen].slice(0, count).map(([id, name]) => ({ id, name }));
}

export const withStars = (saved, stars) => [...saved.filter((id) => !(id in stars)), ...Object.keys(stars).filter((id) => stars[id])].slice(-MOST_FAVORITES);

// ---- ארוחות שמורות (NUT-09) ----
export const MEAL_LIMITS = { items: 12, name: 60 }; // כמו ב-firestore.rules
// מה שנשמר מכל פריט: בלי יום, מצב והערה
export const partOf = (item) => Object.fromEntries(["kind", "ref", "name", "unit", "amount", "per"].filter((key) => item[key] !== undefined).map((key) => [key, item[key]]));

// ---- מים ----
export const WATER = { cupMl: 200, usual: 8, max: 20, most: 40 };
export const clampCups = (cups) => Math.min(WATER.most, Math.max(0, cups));
// המספר שנקבע לאחרונה עד אותו יום. undefined: עוד לא נקבע. 0: בלי מספר
export function chosenGoal(days, date) {
  const [last] = Object.keys(days).filter((day) => day <= date && days[day].goal !== undefined).sort().reverse();
  return last && days[last].goal;
}
