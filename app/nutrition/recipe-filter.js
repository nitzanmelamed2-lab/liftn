// סינון המתכונים (REC-04), כשרות ורעיונות לפי השעה (NUT-20), בלי מסך. בין קבוצות: המתכון עומד בכולן. קבוצה בלי סימון לא מסננת.
import { RECIPES } from "./recipes.js";

export const MEALS = ["בוקר", "צהריים", "ערב", "נשנוש", "קינוח", "תוספת"];
const TIMES = [["עד 10 דקות", 0, 10], ["11 עד 20 דקות", 11, 20], ["21 עד 40 דקות", 21, 40], ["יותר מ-40 דקות", 41, Infinity]];
export const timeOf = ({ minutes }) => TIMES.find(([, from, to]) => minutes >= from && minutes <= to)[0];

// לפי המרכיבים בלבד, ולא תעודת כשרות (REC-08). בשניים יש עוף עם רוטב דגים
const FISH_WITH_MEAT = ["nhlbi-16", "nhlbi-42"];
export const KOSHER = "כשר לפי המרכיבים";
export const notKosher = ({ id, kosher }) => (kosher === "בשר וחלב" ? "יש כאן גם בשר וגם מוצרי חלב, ולכן המתכון לא מסומן ככשר."
  : FISH_WITH_MEAT.includes(id) ? "יש כאן גם עוף וגם רוטב דגים. רבים ששומרים כשרות לא אוכלים דג ובשר יחד, ולכן המתכון לא מסומן ככשר." : null);

const any = (valueOf) => (recipe, chosen) => chosen.includes(valueOf(recipe));
// "כשר" מתווסף לסוג: "כשר" ו"בשרי" יחד הם רק מתכונים בשריים וכשרים
function kosherMatch(recipe, chosen) {
  const kinds = chosen.filter((x) => x !== KOSHER);
  return (!chosen.includes(KOSHER) || !notKosher(recipe)) && (!kinds.length || kinds.includes(recipe.kosher));
}
// [מפתח, שם, הערכים, האם המתכון מתאים]
export const GROUPS = [
  ["meal", "ארוחה", MEALS, any((r) => r.meal)],
  ["style", "סגנון", ["עתיר חלבון", "מהיר", "צמחוני"], (recipe, chosen) => chosen.every((style) => recipe.styles.includes(style))],
  ["time", "זמן", TIMES.map(([name]) => name), any(timeOf)],
  ["kosher", "כשרות", [KOSHER, "פרווה", "חלבי", "בשרי"], kosherMatch],
];

export const isEmpty = (filter) => GROUPS.every(([key]) => !filter[key]?.length);
export const labels = (filter) => GROUPS.flatMap(([key]) => filter[key] ?? []);
export const matching = (filter) => RECIPES.filter((recipe) => GROUPS.every(([key, , , fits]) => !filter[key]?.length || fits(recipe, filter[key])));
// אין תוצאות: אילו קבוצות אפשר לבטל, וכמה מתכונים יופיעו אז
export const ways = (filter) => GROUPS.filter(([key]) => filter[key]?.length)
  .map(([key, name]) => ({ key, name, count: matching({ ...filter, [key]: [] }).length })).filter(({ count }) => count > 0);

export const mealAt = (hour) => (hour >= 5 && hour < 11 ? "בוקר" : hour >= 11 && hour < 16 ? "צהריים" : hour >= 18 && hour < 22 ? "ערב" : "נשנוש");
// שלושה רעיונות שמתחלפים מיום ליום, ונשארים קבועים באותו יום
export function ideas(meal, date, count = 3) {
  const all = matching({ meal: [meal] }), day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5);
  // במרווחים, כי מתכונים דומים סמוכים ברשימה
  const size = Math.min(count, all.length), step = Math.floor(all.length / size);
  return Array.from({ length: size }, (_, i) => all[(day + i * step) % all.length]);
}
