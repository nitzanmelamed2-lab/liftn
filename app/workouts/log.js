// ההיגיון של הרישום: הפעם הקודמת, כאב והחלפה (WRK-04, WRK-05, WRK-09, SAF-05). בלי מסך ובלי רשת.
import { EXERCISES } from "./exercises.js";
import { replaceWith } from "./plan.js";

// אותם אזורים, אותם פלגי גוף ואותו חלון זמן כמו ב-agent/limits.js. בדיקה משווה ביניהם.
export const PAIN_DAYS = 14;
export const PAIN_AREAS = {
  knee: ["ברך", ["lower"]], hip: ["ירך", ["lower"]], ankle: ["קרסול", ["lower"]], back: ["גב", ["lower", "upper", "core"]],
  shoulder: ["כתף", ["upper"]], elbow: ["מרפק", ["upper"]], wrist: ["שורש כף היד", ["upper"]], neck: ["צוואר", ["upper"]],
};
const ALL = ["lower", "upper", "core"];
export const LIMITS = { weightKg: [0, 300], reps: [1, 100], seconds: [1, 600] };

export const todayInIsrael = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
// יום ראשון של השבוע האחרון שהסתיים. בדיקה משווה ל-agent/dates.js
export function lastFullWeekStart(today) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - date.getUTCDay() - 7);
  return date.toISOString().slice(0, 10);
}
const daysSince = (date, today) => (Date.parse(today) - Date.parse(date)) / 864e5;
// מהחדש לישן. באותו יום: לפי זמן ההתחלה
export const newestFirst = (workouts) => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt ?? 0) - (a.startedAt ?? 0));

export function painNow(workouts, today) {
  const areas = [...new Set(workouts.filter((w) => daysSince(w.date, today) <= PAIN_DAYS).flatMap((w) => (w.pain ?? []).map((p) => p.area)))];
  const regions = [...new Set(areas.flatMap((area) => (Object.hasOwn(PAIN_AREAS, area) ? PAIN_AREAS[area][1] : ALL)))];
  return { areas, regions };
}
const regionOf = (exercise) => EXERCISES[exercise.exerciseId]?.region ?? exercise.region;
// תרגיל בלי אזור ידוע נחשב כואב בכל דיווח, כמו אצל הסוכן
export const hurts = (exercise, pain) => pain.areas.length > 0 && (!ALL.includes(regionOf(exercise)) || pain.regions.includes(regionOf(exercise)));

const setsOf = (workout, exerciseId) => (workout.exercises ?? []).filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets ?? []);
// הסטים מהאימון האחרון שבו התרגיל נרשם, לפני האימון הזה
export function previousSets(workouts, exerciseId, current) {
  const older = newestFirst(workouts).filter((w) => w.id !== current?.id && (!current || w.date < current.date || (w.date === current.date && (w.startedAt ?? 0) < (current.startedAt ?? Infinity))));
  for (const workout of older) { const sets = setsOf(workout, exerciseId); if (sets.length) return { date: workout.date, sets }; }
  return null;
}
export const previousSet = (previous, index) => previous && (previous.sets[index] ?? previous.sets.at(-1));

// SAF-05: יותר מהפעם הקודמת באזור שכואב. המסך מזהיר, והרישום נשמר כמו שהוא
export function isIncrease(set, previous) {
  if (!previous) return false;
  return set.weightKg > Math.max(...previous.sets.map((s) => s.weightKg)) || set.reps > Math.max(...previous.sets.map((s) => s.reps));
}

// ---- החלפה ----
export const MIN_OPTIONS = 2, MAX_OPTIONS = 3;
// אותה קבוצת שרירים, ולא תרגיל שכבר באימון. גוד מורנינג: לא בכאב בגב, ולא כשהתשובה על כאב בשאלון חיובית או לא ידועה
export function alternatives(exerciseId, taken, { pain, profile }) {
  const mine = EXERCISES[exerciseId];
  if (!mine) return [];
  const backIsSafe = !pain.areas.includes("back") && profile.pauseLoadChanges === false;
  const fits = Object.entries(EXERCISES).filter(([id, e]) => e.group === mine.group && id !== exerciseId && !taken.includes(id) && (!e.notWithBackPain || backIsSafe));
  return fits.sort(([, a], [, b]) => (b.kind === mine.kind) - (a.kind === mine.kind)).slice(0, MAX_OPTIONS).map(([id]) => id);
}

// הסטים שנרשמו נשארים באימון. בלי סטים, התרגיל פשוט מתחלף במקום.
export function swapIn(workout, fromId, toId) {
  const exercises = workout.exercises.flatMap((e) => {
    if (e.exerciseId !== fromId || e.replacedBy) return [e];
    const left = { ...e.target, sets: Math.max(1, e.target.sets - e.sets.length) };
    const { sets, reps, restSec } = replaceWith({ exerciseId: fromId, ...left }, toId);
    const next = { exerciseId: toId, name: EXERCISES[toId].name, sets: [], target: { sets, reps, restSec } };
    return e.sets.length ? [{ ...e, replacedBy: toId }, next] : [next];
  });
  return { ...workout, exercises };
}
export function swapInPlan(plan, sessionId, fromId, toId, weightKg = 0) {
  return { ...plan, sessions: plan.sessions.map((s) => (s.sessionId !== sessionId || s.exercises.some((e) => e.exerciseId === toId) ? s
    : { ...s, exercises: s.exercises.map((e) => (e.exerciseId === fromId ? replaceWith(e, toId, weightKg) : e)) })) };
}

// ---- אימון ----
export const startWorkout = (session, { today, now, random }) => ({
  id: `${today}-${session.sessionId}-${random}`, date: today, sessionId: session.sessionId, name: session.name, status: "in_progress", startedAt: now,
  exercises: session.exercises.map(({ exerciseId, name, sets, reps, restSec }) => ({ exerciseId, name, sets: [], target: { sets, reps, restSec } })), pain: [],
});
export const setCount = (workout) => workout.exercises.reduce((sum, e) => sum + e.sets.length, 0);
export const hasContent = (workout) => setCount(workout) > 0 || workout.pain.length > 0;
// בסיום נשארים רק תרגילים שנרשם בהם משהו
export const finishWorkout = (workout) => ({ ...workout, status: setCount(workout) ? "done" : "missed", exercises: workout.exercises.filter((e) => e.sets.length) });

// המשקל בתוכנית אחרי אימון: מה שבוצע, ולא מה שמוצע. באזור כואב הוא לא עולה.
export function weightChanges(plan, workout, pain) {
  const planned = new Map(plan.sessions.flatMap((s) => s.exercises).map((e) => [e.exerciseId, e]));
  return [...new Set(workout.exercises.map((e) => e.exerciseId))].flatMap((exerciseId) => {
    const exercise = planned.get(exerciseId), sets = setsOf(workout, exerciseId);
    if (!exercise || !sets.length) return [];
    const done = Math.max(...sets.map((s) => s.weightKg));
    const weightKg = hurts(exercise, pain) ? Math.min(done, exercise.weightKg) : done;
    return weightKg === exercise.weightKg ? [] : [{ type: "weight", exerciseId, weightKg, was: exercise.weightKg }];
  });
}
export const applyChange = (plan, change) => (change.type === "swap" ? swapInPlan(plan, change.sessionId, change.from, change.to, change.weightKg)
  : { ...plan, sessions: plan.sessions.map((s) => ({ ...s, exercises: s.exercises.map((e) => (e.exerciseId === change.exerciseId ? { ...e, weightKg: change.weightKg } : e)) })) });

// האימונים והפעילויות הבאים, לפי הסדר. in: בעוד כמה ימים
export function upcoming(plan, workouts, today) {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const done = new Set(workouts.filter((w) => w.date === today && w.status === "done").map((w) => w.sessionId));
  return [...plan.sessions, ...(plan.activities ?? [])].map((x) => ({ ...x, in: (x.weekday - weekday + 7) % 7 }))
    .map((x) => (x.in === 0 && done.has(x.sessionId) ? { ...x, in: 7 } : x)).sort((a, b) => a.in - b.in);
}
export const nextUp = (plan, workouts, today) => upcoming(plan, workouts, today)[0] ?? null;

// ימי השבוע הנוכחי, מראשון עד שבת. עבר שלא בוצע לא מסומן: זה לא מסך של פספוסים
export function weekDays(plan, workouts, today) {
  const planned = new Set([...(plan?.sessions ?? []), ...(plan?.activities ?? [])].map((x) => x.weekday)), start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  return Array.from({ length: 7 }, (_, weekday) => {
    const at = new Date(start); at.setUTCDate(start.getUTCDate() + weekday);
    const date = at.toISOString().slice(0, 10), done = workouts.some((w) => w.date === date && w.status === "done");
    return { date, weekday, now: date === today, state: done ? "done" : date >= today && planned.has(weekday) ? "planned" : "" };
  });
}
