// טיימר המנוחה (WRK-12). נשמרת רק שעת הסיום, ולכן הזמן נכון גם אחרי נעילה, רענון או מעבר מסך. בטלפון בלבד, לא בחשבון.
const KEY = "liftn-rest", FORGET_MS = 10 * 60_000;
export const MORE_SEC = 15;

export const startRest = ({ workoutId, exerciseId, set, sec }, now) => ({ workoutId, exerciseId, set, total: sec, endsAt: now + sec * 1000 });
export const secondsLeft = (rest, now) => Math.max(0, Math.ceil((rest.endsAt - now) / 1000));
export const partLeft = (rest, now) => Math.min(1, Math.max(0, (rest.endsAt - now) / (rest.total * 1000)));
// אחרי הסיום: 15 שניות חדשות
export const addTime = (rest, now) => (rest.endsAt > now ? { ...rest, total: rest.total + MORE_SEC, endsAt: rest.endsAt + MORE_SEC * 1000 } : { ...rest, total: MORE_SEC, endsAt: now + MORE_SEC * 1000 });
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

// אחרי הסט האחרון של התרגיל האחרון, או כשכל הסטים באימון בוצעו, אין למה לנוח
export function needsRest(workout, exerciseId) {
  const active = workout.exercises.filter((e) => !e.replacedBy), done = (e) => e.sets.length >= (e.target?.sets ?? 1);
  const e = active.find((x) => x.exerciseId === exerciseId);
  if (!e?.target?.restSec || workout.status !== "in_progress") return false;
  return !(e === active.at(-1) && done(e)) && !active.every(done);
}

export function readRest(workoutId, now = Date.now()) {
  try {
    const rest = JSON.parse(localStorage.getItem(KEY));
    if (rest?.workoutId === workoutId && rest.total > 0 && now - rest.endsAt < FORGET_MS) return rest;
  } catch { /* הדפדפן חוסם שמירה, או ערך לא תקין */ }
  return null;
}
export function keepRest(rest) { try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch { /* ממשיכים בלי לשמור */ } }
export function clearRest() { try { localStorage.removeItem(KEY); } catch { /* אין מה למחוק */ } }
