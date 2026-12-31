// החישובים של מסך "התקדמות" (WRK-10, PRG-03). עובדות בלבד: בלי מגמה, בלי מקסימום משוער ובלי השוואה.
import { TYPES, addDays } from "../activities/types.js";
import { EXERCISES } from "../workouts/exercises.js";
import { newestFirst, todayInIsrael } from "../workouts/log.js";
import { sundayOf } from "../workouts/week.js";

// רק סטים שבוצעו. תרגיל שדולג, או אימון שבוטל, לא נספרים
const doneSets = (workout, exerciseId) => (workout.status === "missed" ? [] : (workout.exercises ?? []).filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets ?? []).filter((s) => s.reps > 0));
const timeOf = ({ date, startedAt }) => (startedAt && todayInIsrael(new Date(startedAt)) === date ? startedAt : Date.parse(date) + 432e5);

// התרגילים שיש בהם סט שבוצע, מהאחרון שנרשם. name: השם שנשמר, לתרגיל שכבר לא ברשימה
export function recordedExercises(workouts) {
  const found = new Map();
  for (const workout of newestFirst(workouts)) for (const { exerciseId, name } of workout.exercises ?? []) if (!found.has(exerciseId) && doneSets(workout, exerciseId).length) found.set(exerciseId, { exerciseId, name });
  return [...found.values()];
}
// נקודה לכל אימון, מהישן לחדש. עם משקל: המשקל הגבוה, והחזרות באותו סט. בלי משקל: הסט הארוך
export function exerciseSeries(workouts, exerciseId) {
  const entries = newestFirst(workouts).reverse().map((w) => ({ date: w.date, at: timeOf(w), sets: doneSets(w, exerciseId) })).filter((x) => x.sets.length);
  const loaded = Boolean(EXERCISES[exerciseId]?.load) || entries.some((x) => x.sets.some((s) => s.weightKg > 0));
  return { loaded, entries: entries.map((x) => {
    const weightKg = loaded ? Math.max(...x.sets.map((s) => s.weightKg ?? 0)) : 0;
    return { ...x, weightKg, reps: Math.max(...x.sets.filter((s) => !loaded || (s.weightKg ?? 0) === weightKg).map((s) => s.reps)) };
  }) };
}

// הפעילויות בשבוע הנוכחי ובשלושה שלפניו, בסכום אחד
export const WEEKS = 4;
export function recentActivities(list, today) {
  const from = addDays(sundayOf(today), -7 * (WEEKS - 1)), recent = list.filter((x) => x.date >= from && x.date <= today), sum = (items) => items.reduce((all, x) => all + x.minutes, 0);
  const types = [...new Set([...TYPES, ...recent.map((x) => x.type)])].map((type) => ({ type, items: recent.filter((x) => x.type === type) })).filter((x) => x.items.length).map(({ type, items }) => ({ type, count: items.length, minutes: sum(items) }));
  return { from, count: recent.length, minutes: sum(recent), types: types.sort((a, b) => b.count - a.count) };
}
