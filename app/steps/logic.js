// צעדים או דקות הליכה ביום (WRK-14), בלי מסך ובלי רשת. בלי קלוריות, ובלי חיבור לפעילויות או לאימונים.
import { addDays } from "../activities/types.js";
import { bmi } from "../avatar/body.js";
import { LOW_BMI } from "../nutrition/target.js";
import { withGoals } from "../onboarding/flow.js";
import { PAIN_AREAS, painNow } from "../workouts/log.js";

// most, goal: [הצעה]. usual: Ding ואחרים, Lancet Public Health 2025. בדקות אין ברירת מחדל: המחקר סופר את כל הצעדים ביום
export const UNITS = {
  steps: { most: 100_000, goalKey: "stepsGoal", goal: [1000, 30_000], usual: 7000, title: "צעדים", one: "צעד אחד", many: "צעדים" },
  minutes: { most: 1440, goalKey: "minutesGoal", goal: [5, 300], usual: 0, title: "הליכה", one: "דקה אחת", many: "דקות" },
};
// למי שרוצה לרדת במשקל [הצעה]: קרוב לממוצע של מי שירדו 5% עד 10%, Creasy ואחרים, 2018
export const LOSS_STEPS = 8500;
const PER_MINUTE = 100; // קצב בינוני: Tudor-Locke ואחרים, 2018
export const estimate = (minutes) => minutes * PER_MINUTE;
export const shownNumber = (n) => n.toLocaleString("he-IL");
export const amountOf = (unit, n) => (n === 1 ? UNITS[unit].one : `${shownNumber(n)} ${UNITS[unit].many}`);

const known = (x) => x !== undefined && x !== null;
const lastOn = (days, date, key) => { const [day] = Object.keys(days).filter((d) => d <= date && known(days[d][key])).sort().reverse(); return day && days[day][key]; };
// מה שנבחר לאחרונה עד אותו יום. יום שלפני הבחירה הראשונה: הבחירה הראשונה
export const unitOn = (days, date) => lastOn(days, date, "unit") ?? days[Object.keys(days).filter((d) => days[d].unit).sort()[0]]?.unit ?? "steps";
// האם האפליקציה מאפשרת ירידה במשקל: לא מתחת ל-BMI 18.5, ולא כשחסר משקל או גובה (SAF-01). undefined: המשקל עוד לא נטען
export const lossAllowed = ({ heightCm }, weight) => (weight === undefined ? undefined : Boolean(weight?.weightKg && heightCm && bmi({ height: heightCm, weight: weight.weightKg }) >= LOW_BMI));
// היעד ההתחלתי בצעדים, למי שלא בחרה. לא נשמר. undefined: עוד לא ידוע
export function startGoal(profile, weight) {
  if (!withGoals(profile).goals?.includes("loss")) return UNITS.steps.usual;
  const allowed = lossAllowed(profile, weight);
  return allowed === undefined ? undefined : allowed ? LOSS_STEPS : UNITS.steps.usual;
}
// 0: בלי יעד. undefined: עוד לא ידוע. start: היעד ההתחלתי בצעדים
export const goalOn = (days, date, unit, start) => lastOn(days, date, UNITS[unit].goalKey) ?? (unit === "steps" ? start : UNITS[unit].usual);
// השמירה הזאת הגיעה ליעד. מי שכבר הייתה בו, לא
export const reached = (before, now, goal) => goal > 0 && (before ?? 0) < goal && now >= goal;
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

// כאב שלא קשור להליכה. כל אזור אחר, גם לא מוכר, מציג את המשפט. היעד לא מוסתר (WRK-14)
const AWAY = ["shoulder", "elbow", "wrist", "neck"];
// goal: יש יעד על המסך, או שיכול להיות
export function walkPain(workouts, today, goal) {
  const names = [...new Set(painNow(workouts, today).areas.filter((area) => !AWAY.includes(area)).map((area) => `ב${Object.hasOwn(PAIN_AREAS, area) ? PAIN_AREAS[area][0] : "אזור אחר"}`))];
  if (!names.length) return null;
  const list = [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" ו");
  return `דווח כאב ${list}. אם ההליכה מכאיבה, כדאי לעצור, ${goal ? "גם בלי להגיע ליעד, " : ""}ולפנות לאיש או אשת מקצוע.`;
}
