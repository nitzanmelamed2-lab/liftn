// צעדים או דקות הליכה ביום (WRK-14), בלי מסך ובלי רשת. בלי קלוריות, ובלי חיבור לפעילויות או לאימונים.
import { addDays } from "../activities/types.js";

// most, goal: [הצעה]. usual: Ding ואחרים, Lancet Public Health 2025. בדקות אין ברירת מחדל: המחקר סופר את כל הצעדים ביום
export const UNITS = {
  steps: { most: 100_000, goalKey: "stepsGoal", goal: [1000, 30_000], usual: 7000, title: "צעדים", one: "צעד אחד", many: "צעדים" },
  minutes: { most: 1440, goalKey: "minutesGoal", goal: [5, 300], usual: 0, title: "הליכה", one: "דקה אחת", many: "דקות" },
};
const PER_MINUTE = 100; // קצב בינוני: Tudor-Locke ואחרים, 2018
export const estimate = (minutes) => minutes * PER_MINUTE;
export const shownNumber = (n) => n.toLocaleString("he-IL");
export const amountOf = (unit, n) => (n === 1 ? UNITS[unit].one : `${shownNumber(n)} ${UNITS[unit].many}`);

const known = (x) => x !== undefined && x !== null;
const lastOn = (days, date, key) => { const [day] = Object.keys(days).filter((d) => d <= date && known(days[d][key])).sort().reverse(); return day && days[day][key]; };
// מה שנבחר לאחרונה עד אותו יום. יום שלפני הבחירה הראשונה: הבחירה הראשונה
export const unitOn = (days, date) => lastOn(days, date, "unit") ?? days[Object.keys(days).filter((d) => days[d].unit).sort()[0]]?.unit ?? "steps";
// 0: בלי יעד
export const goalOn = (days, date, unit) => lastOn(days, date, UNITS[unit].goalKey) ?? UNITS[unit].usual;
// מה שנבחר ובתוקף ביום הזה, בלי ברירות מחדל
export const chosenOn = (days, date) => Object.fromEntries(["unit", "stepsGoal", "minutesGoal"].map((key) => [key, lastOn(days, date, key)]).filter(([, x]) => known(x)));
// מה נרשם ביום. אם היחידה הוחלפה, מוצג מה שנרשם בפועל, בלי המרה. null: לא נרשם
export function recordedOn(days, date) {
  const day = days[date] ?? {}, unit = unitOn(days, date), other = unit === "steps" ? "minutes" : "steps";
  return known(day[unit]) ? { unit, amount: day[unit] } : known(day[other]) ? { unit: other, amount: day[other] } : null;
}
export function amountProblem(unit, n) {
  if (n === undefined) return "צריך להזין מספר.";
  const { most, many } = UNITS[unit];
  return Number.isInteger(n) && n >= 0 && n <= most ? null : `צריך מספר שלם של ${many}, עד ${shownNumber(most)}.`;
}
// ריק: בלי יעד
export function goalProblem(unit, n) {
  const [low, high] = UNITS[unit].goal;
  return n === undefined || (Number.isInteger(n) && n >= low && n <= high) ? null : `צריך מספר שלם בין ${shownNumber(low)} ל-${shownNumber(high)}, או להשאיר ריק.`;
}

// הגרף: נקודה לכל יום שנרשם, מהישן לחדש. יום שלא נרשם לא מצויר כאפס
export const CHART_DAYS = 30;
export const recentDays = (days, today) => Object.keys(days).filter((d) => d <= today && d > addDays(today, -CHART_DAYS)).sort();
export const pointsOf = (days, today, unit) => recentDays(days, today).filter((d) => known(days[d][unit])).map((date) => ({ date, at: Date.parse(date), value: days[date][unit], text: amountOf(unit, days[date][unit]) }));
