// איך נראית כל שורה ב"אימונים אחרונים" (WRK-13). הצבע והאייקון לפי הסוג בלבד, ולא לפי מאמץ. בלי מסך ובלי רשת.
import { addDays } from "../activities/types.js";
import { EXERCISES } from "./exercises.js";
import { sundayOf } from "./week.js";

const PINK = 0, LILAC = 1, PEACH = 2; // data-tone ב-ui.css
const LOOKS = {
  walk: ["person-simple-walk", PEACH], run: ["person-simple-run", PEACH], bike: ["person-simple-bike", PEACH], swim: ["person-simple-swim", PEACH], intervals: ["timer", PEACH], hiit: ["timer", PEACH],
  "studio-yoga": ["flower-lotus", LILAC], "home-yoga": ["flower-lotus", LILAC], "studio-machines": ["person-simple-tai-chi", LILAC], "home-pilates": ["person-simple-tai-chi", LILAC], "studio-barre": ["person-simple-tai-chi", LILAC],
  "studio-weights": ["barbell", PINK], "studio-full-body": ["barbell", PINK], "studio-trx": ["barbell", PINK], "studio-body-pump": ["barbell", PINK], "home-strength": ["barbell", PINK], other: ["person-simple", PINK],
};
export const activityLook = (type) => (Object.hasOwn(LOOKS, type) ? LOOKS[type] : LOOKS.other);
export const GYM_LOOK = ["barbell", PINK]; // אימון שלא ברור איזה אזור הוא

const BY_ID = { lower: "legs", upper: "upper" }, BY_NAME = [["פלג גוף תחתון", "legs"], ["פלג גוף עליון", "upper"]];
const byExercises = (exercises = []) => { const known = exercises.map((e) => EXERCISES[e.exerciseId]?.region).filter(Boolean); return known.length ? (known.filter((x) => x === "lower").length > known.length / 2 ? "legs" : "upper") : null; };
// "legs", "upper" או null. קודם מה שנשמר באימון עצמו: המזהה, השם והתרגילים. אחר כך האימון בתוכנית
export function areaOf({ sessionId = "", name = "", exercises }, plan) {
  return BY_ID[/^(lower|upper)(-|$)/.exec(sessionId)?.[1]] ?? BY_NAME.find(([start]) => name.startsWith(start))?.[1]
    ?? byExercises(exercises) ?? byExercises(plan?.sessions?.find((s) => s.sessionId === sessionId)?.exercises);
}

// הכותרת לפי זמן. השבוע מתחיל ביום ראשון
export function periodOf(date, today) {
  const sunday = sundayOf(today);
  return date >= sunday ? "השבוע" : date >= addDays(sunday, -7) ? "בשבוע שעבר" : "קודם";
}
