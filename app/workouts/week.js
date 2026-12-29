// השבוע שאושר ובוצע (weekPlans) מול התוכנית הקבועה. גם ה-Worker והסיכום השבועי משתמשים בקובץ הזה.
// בלי weekPlans הכול נשאר לפי התוכנית הקבועה.
import { hurts, painNow } from "./log.js";

const addDays = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);
const weekdayOf = (date) => new Date(date).getUTCDay();
export const sundayOf = (date) => addDays(date, -weekdayOf(date));

// השבוע שייך לתוכנית הנוכחית: היא לא נבנתה מחדש אחריו, וכל האימונים שלו עדיין בה
export function weekApplies(plan, week) {
  if (!plan?.sessions || !Array.isArray(week?.sessions)) return false;
  return (plan.basis?.since ?? null) === (week.planSince ?? null) && week.sessions.every((s) => plan.sessions.some((p) => p.sessionId === s.sessionId));
}

const LOAD = ["sets", "reps", "weightKg"];
// כאב שדווח אחרי הביצוע: העומס לא גבוה מזה שבתוכנית הקבועה (SAF-05)
function merge(plan, session, pain) {
  const base = plan.sessions.find((s) => s.sessionId === session.sessionId), known = new Map(plan.sessions.flatMap((s) => s.exercises).map((e) => [e.exerciseId, e]));
  // תרגיל שהוחלף "גם בפעמים הבאות": חוזרים לתרגילים שבתוכנית
  const fits = session.exercises.every((e) => known.has(e.exerciseId));
  const exercises = !fits ? base.exercises : session.exercises.map((e) => {
    const old = known.get(e.exerciseId), low = pain && hurts(old, pain);
    return { ...old, ...Object.fromEntries(LOAD.map((key) => [key, low ? Math.min(e[key], old[key]) : e[key]])) };
  });
  return { ...base, weekday: weekdayOf(session.date), start: session.start, minutes: session.minutes, exercises, adapted: true };
}

// האימונים והפעילויות של שבוע אחד. from: יום ראשון
export function weekSessions(plan, weeks, from, pain) {
  const week = weeks?.find((w) => w.weekFrom === from);
  if (!weekApplies(plan, week)) return plan.sessions;
  return week.sessions.map((s) => merge(plan, s, pain));
}
export const thisWeek = (plan, weeks, workouts, today) => plan && { ...plan, sessions: weekSessions(plan, weeks, sundayOf(today), painNow(workouts, today)) };
export const isAdapted = (plan, weeks, today) => weekApplies(plan, weeks?.find((w) => w.weekFrom === sundayOf(today)));

// הפעם הקרובה של כל אימון ופעילות, לפי הסדר. in: בעוד כמה ימים
export function comingUp(plan, weeks, workouts, today) {
  const done = new Set(workouts.filter((w) => w.date === today && w.status === "done").map((w) => w.sessionId)), pain = painNow(workouts, today);
  const seen = new Set(), found = [];
  for (let day = 0; day <= 7; day++) {
    const date = addDays(today, day), weekday = weekdayOf(date);
    for (const s of weekSessions(plan, weeks, sundayOf(date), pain)) {
      if (s.weekday !== weekday || seen.has(s.sessionId) || (day === 0 && done.has(s.sessionId))) continue;
      seen.add(s.sessionId); found.push({ ...s, in: day });
    }
    if (day < 7) for (const a of plan.activities ?? []) if (a.weekday === weekday) found.push({ ...a, in: day });
  }
  return found;
}
