// מאגר "צמרת" של משרד הבריאות (NUT-14). foods.json נוצר ב-tools/foods/build.mjs, בלי לשנות ערכים. נטען רק כשצריך אותו.
import { prepare, search } from "./search.js";

// בקובץ השם הוא כמו במקור. רווחים ושורות מיותרים יורדים רק בתצוגה
const tidy = (text) => text.replace(/\s+/g, " ").trim();
export const toFood = ([code, name, kcal, protein, fat, carbs, fiber, units = []]) => ({ code: String(code), name: tidy(name), kcal, protein, fat, carbs, fiber, units: units.map(([unit, grams]) => [tidy(unit), grams]) });

let index = null, byCode = null, loading = null;
export function loadFoods() {
  loading ??= fetch(new URL("./foods.json", import.meta.url)).then(async (response) => {
    if (!response.ok) throw new Error(`foods: ${response.status}`);
    const foods = (await response.json()).foods.map(toFood);
    index = prepare(foods.filter(({ name }) => !name.startsWith("FFQ"))); // ממוצעים של שאלון מחקר, ולא מאכלים שמחפשים
    byCode = new Map(foods.map((food) => [food.code, food]));
  }).catch((error) => { loading = null; throw error; });
  return loading;
}
// undefined: המאגר עוד לא נטען. null: אין מאכל כזה
export const foodOf = (code) => (byCode ? byCode.get(code) ?? null : undefined);
export const foodIndex = () => index;
export const searchFoods = (text) => (index ? search(index, text) : { foods: [], close: false });
