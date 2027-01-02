// יום אחד ושבוע אחד (UX-15): מה נרשם, מה מתוכנן, ומה עוד לא ידוע. בלי מסך ובלי רשת.
import { addDays, markDays, marksOn } from "./activities/types.js";
import { painNow, weekDays } from "./workouts/log.js";
import { sundayOf, weekSessions } from "./workouts/week.js";

const planOf = (plan, weeks, workouts, from, today) => plan && { ...plan, sessions: weekSessions(plan, weeks, from, painNow(workouts, today)) };

// שבעת הימים של שבוע שמתחיל ב-from. "מתוכנן" רק מהיום והלאה, ויום שעבר בלי רישום נשאר בלי סימון
export function weekOf({ plan, weeks, workouts, activities }, from, today) {
  const now = sundayOf(today), mine = from < now ? null : planOf(plan, weeks, workouts, from, today);
  return markDays(weekDays(mine, workouts, from === now ? today : from), activities, mine ?? undefined, today).map((day) => ({ ...day, now: day.date === today }));
}

// השבועות שיש בהם יום שאפשר לפתוח. first ו-last: הגבולות של openDay
export function weeksBetween(first, last) {
  const all = [];
  for (let from = sundayOf(first); from <= last; from = addDays(from, 7)) all.push(Array.from({ length: 7 }, (_, i) => addDays(from, i)));
  return all;
}

// most: כמה אימונים נשמרים בטלפון. כשהמכסה מלאה, יום שאינו חדש מהישן ביותר אולי חסר
const maybeCut = (list, date, most) => list.length >= most && list.every((x) => x.date >= date);

// planned: מה שעוד לא בוצע, מהיום והלאה. cut: ייתכן שהיה אימון שכבר לא בטלפון
export function trainingOn({ plan, weeks, workouts, activities }, date, today, { mostWorkouts, mostActivities }) {
  const done = workouts.filter((w) => w.date === date), moved = activities.filter((a) => a.date === date), weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const mine = date < today ? null : planOf(plan, weeks, workouts, sundayOf(date), today);
  const activitiesToday = (mine?.activities ?? []).filter((a) => a.weekday === weekday), marks = marksOn(activitiesToday, moved, date);
  const planned = [...(mine?.sessions ?? []).filter((s) => s.weekday === weekday && !done.some((w) => w.sessionId === s.sessionId)), ...activitiesToday.filter((a) => !marks.has(a))];
  return { workouts: done, activities: moved, planned, cut: date <= today && (maybeCut(workouts, date, mostWorkouts) || maybeCut(activities, date, mostActivities)) };
}
