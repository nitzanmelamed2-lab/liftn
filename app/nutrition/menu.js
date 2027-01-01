// התפריט היומי: קוד קבוע בוחר מתכונים מהמאגר וכמה מנות, לפי היעד. בלי AI, בלי מסך ובלי רשת (REC-10).
import { MEALS, fromRecipe, valuesOf } from "./diary.js";
import { mealAt, notKosher } from "./recipe-filter.js";
import { RECIPES, recipeOf } from "./recipes.js";

// חלוקת היום היא החלטה של ליה וניצן, ולא המלצה ממקור מקצועי (PROCESS.md)
export const SHARES = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
export const STEP = 0.5, MOST = 3, MARGIN = 0.05; // חצאי מנות, עד 3 מנות, ועד 5% מעל היעד
export const USUAL_MOST = 2; // קודם מחפשים עם עד 2 מנות מכל מתכון. יותר, רק כשאין כזה בטווח
const SAMPLE = 8, WIDE = 0.7; // כמה מתכונים לכל ארוחה נכנסים להצעה אחת. כך ההצעות מתחלפות. אם זה לא מספיק: 70% מהמתכונים
export const NEAR_BEST = 0.15;

export const suits = (recipe, { kosher, vegetarian } = {}) => (!kosher || !notKosher(recipe)) && (!vegetarian || recipe.kind === "צמחוני");
export const occupied = (items) => new Set(items.map(({ meal }) => meal));
// הארוחות שאפשר להציע: אין בהן כלום ביומן, גם לא מתוכנן, והשעה שלהן לא עברה. hour: רק בתפריט של היום
export function openMeals(items, hour) {
  const taken = occupied(items), order = MEALS.map(([, , type]) => type);
  const now = hour === undefined || hour < 5 ? 0 : hour >= 16 && hour < 18 ? 2 : order.indexOf(mealAt(hour));
  return MEALS.map(([key]) => key).filter((key, i) => !taken.has(key) && (key === "snack" || i >= now));
}
// היעד של הארוחות שבתפריט, בגודל הרגיל שלהן. מה שכבר נאכל לא מקטין אותן (SAF-04)
export function goalOf({ kcal, protein }, meals) {
  const part = Math.min(1, meals.reduce((sum, meal) => sum + SHARES[meal], 0) + 1e-9);
  return { kcal: Math.round(kcal * part), protein: protein * part };
}

export const itemOf = ({ id, amount }) => ({ ...fromRecipe(recipeOf(id)), amount });
const option = (meal, recipe, amount) => { const { kcal, protein } = valuesOf(itemOf({ id: recipe.id, amount })); return { meal, id: recipe.id, amount, kcal, protein }; };
const clamp = (amount, most) => Math.min(most, Math.max(STEP, amount));
// לכל מתכון: כמות אחת או שתיים שהכי קרובות לחלק של הארוחה
function optionsOf(meal, recipes, kcal, most) {
  return recipes.flatMap((recipe) => {
    const exact = (kcal * SHARES[meal]) / recipe.perServing.kcal / STEP;
    return [...new Set([Math.floor(exact), Math.ceil(exact)].map((n) => clamp(n * STEP, most)))].map((amount) => option(meal, recipe, amount));
  });
}
export const sumOf = (rows) => rows.reduce((sum, row) => { const { kcal, protein } = valuesOf(itemOf(row)); return { kcal: sum.kcal + kcal, protein: sum.protein + protein }; }, { kcal: 0, protein: 0 });

// קודם כל קלוריות בטווח, ומביניהן הכי קרוב ליעד החלבון. אין כזה: הכי קרוב בקלוריות
function choose(lists, goal, top = goal.kcal * (1 + MARGIN)) {
  let best = null, bestFits = false, bestGap = Infinity;
  const picked = [];
  (function next(i, kcal, protein) {
    if (i === lists.length) {
      const fits = kcal >= goal.kcal && kcal <= top, gap = fits ? Math.abs(protein - goal.protein) : Math.abs(kcal - goal.kcal);
      if ((fits && !bestFits) || (fits === bestFits && gap < bestGap)) { best = [...picked]; bestFits = fits; bestGap = gap; }
      return;
    }
    for (const one of lists[i]) { picked[i] = one; next(i + 1, kcal + one.kcal, protein + one.protein); }
  })(0, 0, 0);
  return { best, fits: bestFits, gap: bestGap };
}
function shuffled(list, seed) {
  const copy = [...list];
  let n = (seed * 7919 + 17) % 2147483647;
  for (let i = copy.length - 1; i > 0; i--) { n = (n * 48271) % 2147483647; const at = n % (i + 1); [copy[i], copy[at]] = [copy[at], copy[i]]; }
  return copy;
}
const poolOf = (meal, prefs, used) => { const type = MEALS.find(([key]) => key === meal)[2]; return RECIPES.filter((recipe) => recipe.meal === type && suits(recipe, prefs) && !used.includes(recipe.id)); };

// target: { kcal, protein }. used: מתכונים שכבר ביומן של אותו יום. seed: אותו מספר נותן אותה הצעה
export function buildMenu(wanted) {
  const goal = goalOf(wanted.target, wanted.meals), gap = ({ rows }) => Math.abs(sumOf(rows).protein - goal.protein);
  const small = build(wanted, USUAL_MOST);
  if (small.fits && gap(small) <= goal.protein * MARGIN) return small;
  const large = build(wanted, MOST);
  return small.fits && gap(small) <= gap(large) + 1e-9 ? small : large;
}
function build({ target, meals, prefs, used = [], seed = 0 }, most) {
  const goal = goalOf(target, meals), pools = meals.map((meal) => poolOf(meal, prefs, used));
  const lists = (size) => pools.map((pool, i) => optionsOf(meals[i], shuffled(pool, seed + i).slice(0, size(pool.length)), target.kcal, most));
  let result = choose(lists(() => SAMPLE), goal);
  if (!result.fits || result.gap > goal.protein * MARGIN) {
    // קודם מה הכי טוב שאפשר בכל המאגר, ואז הצעה מתחלפת שקרובה אליו
    const full = choose(lists((all) => all), goal), wide = choose(lists((all) => Math.ceil(all * WIDE)), goal);
    result = wide.fits === full.fits && wide.gap <= full.gap + (full.fits ? goal.protein * NEAR_BEST : goal.kcal * MARGIN) ? wide : full;
  }
  return { rows: (result.best ?? []).map(({ meal, id, amount }) => ({ meal, id, amount })), fits: result.fits };
}

// מנה אחרת לאותה ארוחה. seen: מה שכבר הוצע בה. אחרי שכולן הוצעו מתחילים מחדש
export function replaceRow({ target, meals, prefs, rows, meal, used = [], seen = [] }) {
  const goal = goalOf(target, meals), others = rows.filter((row) => row.meal !== meal), sum = sumOf(others);
  const current = rows.find((row) => row.meal === meal).id, pool = poolOf(meal, prefs, [...used, current, ...others.map(({ id }) => id)]);
  const left = pool.filter(({ id }) => !seen.includes(id));
  const find = (most) => choose([optionsOf(meal, left.length ? left : pool, target.kcal, most)], { kcal: goal.kcal - sum.kcal, protein: goal.protein - sum.protein }, goal.kcal * (1 + MARGIN) - sum.kcal); // הטווח הוא של כל התפריט
  // קודם כל מה שבטווח עם עד 2 מנות. כשנגמר, גם מנות גדולות יותר, ולכן האפשרויות לא מצטמצמות
  const small = find(USUAL_MOST), { best } = small.fits ? small : find(MOST);
  return best && { meal, id: best[0].id, amount: best[0].amount };
}
