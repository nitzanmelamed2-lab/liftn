// הגבולות הקבועים של הצעה (PRD 6.3, SAF-05). כאן אין החלטות אימון, רק מה אסור. אותו קובץ בודק בשרת ובמסך העריכה, ורק השרת קובע.
import { EXERCISES } from "../workouts/exercises.js";
import { tooClose } from "../workouts/plan.js";
import { addDays, isDate, toMinutes, toTime } from "./dates.js";

export const DAY_START = "06:00";
export const DAY_END = "22:00";
export const PAIN_WINDOW_DAYS = 14; // [הצעה]
// משקל: הקצה העליון של 2%-10%, לפי עמדת ACSM מ-2009 (PRD 6.3). סטים וחזרות: [הצעה], אין לכך מספר בעמדה.
export const MAX_INCREASE = { weightPercent: 10, sets: 1, reps: 2 };

const REGIONS_BY_PAIN = {
  knee: ["lower"], hip: ["lower"], ankle: ["lower"],
  back: ["lower", "upper", "core"],
  shoulder: ["upper"], elbow: ["upper"], wrist: ["upper"], neck: ["upper"],
};
const ALL_REGIONS = ["lower", "upper", "core"];

// at: באיזה אימון או תרגיל הבעיה, ומה הכי הרבה שמותר. משמש את מסך העריכה.
export class ToolError extends Error {
  constructor(code, message, at = {}) {
    super(message);
    this.code = code;
    this.at = at;
  }
}

export function painIn(workouts) {
  const areas = [...new Set(workouts.flatMap((w) => (w.pain ?? []).map((p) => p.area)))];
  // אזור לא מוכר חוסם הכול, כדי שטעות ברישום לא תפתח את הגבול.
  const regions = [...new Set(areas.flatMap((area) =>
    (Object.hasOwn(REGIONS_BY_PAIN, area) ? REGIONS_BY_PAIN[area] : ALL_REGIONS)))];
  return { areas, regions };
}

// העומס השבועי של כל תרגיל: כמה סטים בסך הכול, והכי הרבה חזרות ומשקל בסט.
function weeklyLoad(sessions) {
  const load = new Map();
  for (const { exercises } of sessions) {
    for (const { exerciseId, sets, reps, weightKg } of exercises) {
      const sum = load.get(exerciseId) ?? { sets: 0, reps: 0, weightKg: 0 };
      load.set(exerciseId, {
        sets: sum.sets + sets,
        reps: Math.max(sum.reps, reps),
        weightKg: Math.max(sum.weightKg, weightKg),
      });
    }
  }
  return load;
}

// המשקל הכבד ביותר בפעם האחרונה שהתרגיל בוצע.
function lastWeights(workouts) {
  const last = new Map();
  for (const workout of [...workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const { exerciseId, sets } of workout.exercises ?? []) {
      if (sets.length) last.set(exerciseId, Math.max(...sets.map((s) => s.weightKg)));
    }
  }
  return last;
}

// noIncrease: העומס לא עולה בשום תרגיל, גם בלי דיווח כאב.
export function checkLoad({ plan, workouts, painWorkouts, sessions, noIncrease = false }) {
  const known = new Map(plan.sessions.flatMap((s) => s.exercises).map((e) => [e.exerciseId, e]));
  const before = weeklyLoad(plan.sessions);
  const { regions } = painIn(painWorkouts);
  const last = lastWeights(workouts);

  for (const [id, after] of weeklyLoad(sessions)) {
    const exercise = known.get(id);
    if (!exercise) throw new ToolError("UNKNOWN_EXERCISE", `התרגיל ${id} לא נמצא בתוכנית.`);
    const base = before.get(id);

    const hurts = !ALL_REGIONS.includes(exercise.region) || regions.includes(exercise.region);
    if (hurts || noIncrease) {
      const maxWeight = Math.min(base.weightKg, last.get(id) ?? base.weightKg);
      if (after.sets > base.sets || after.reps > base.reps || after.weightKg > maxWeight) {
        throw new ToolError(hurts ? "PAIN_BLOCKS_INCREASE" : "NO_INCREASE",
          `${hurts ? `יש דיווח על כאב באזור של ${id}, ולכן אסור להעלות בו עומס.` : `אי אפשר להעלות עומס בחשבון הזה. התרגיל: ${id}.`} לכל היותר: ${base.sets} סטים בשבוע, ${base.reps} חזרות, ${maxWeight} ק״ג.`,
          { exerciseId: id, sets: base.sets, reps: base.reps, weightKg: maxWeight });
      }
      continue;
    }

    // מעוגל לגרמים, כדי ש-25 ק״ג ועוד 10% יהיו בדיוק 27.5.
    const maxWeight = Math.round(base.weightKg * (1000 + MAX_INCREASE.weightPercent * 10)) / 1000;
    if (after.weightKg > maxWeight || after.sets > base.sets + MAX_INCREASE.sets
      || after.reps > base.reps + MAX_INCREASE.reps) {
      throw new ToolError("INCREASE_TOO_LARGE",
        `העלייה ב-${id} גדולה מדי לשבוע אחד. לכל היותר: ${base.sets + MAX_INCREASE.sets} סטים בשבוע, ${base.reps + MAX_INCREASE.reps} חזרות, ${maxWeight} ק״ג.`,
      { exerciseId: id, sets: base.sets + MAX_INCREASE.sets, reps: base.reps + MAX_INCREASE.reps, weightKg: maxWeight });
    }
    if (after.weightKg > base.weightKg && (after.sets > base.sets || after.reps > base.reps)) {
      throw new ToolError("INCREASE_TOO_LARGE", `ב-${id} אפשר להעלות משקל או נפח, ולא את שניהם באותו שבוע.`, { exerciseId: id, both: true });
    }
  }
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end;
const range = (start, minutes) => ({ start: toMinutes(start), end: toMinutes(start) + minutes });

export function busyOn(events, date) {
  return events.filter((e) => e.date === date).map((e) => range(e.start, e.minutes))
    .sort((a, b) => a.start - b.start);
}

// now: { date, time } בישראל. זמן שכבר עבר לא מוחזר כפנוי.
export function availability(events, from, to, now) {
  const days = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const busy = busyOn(events, date);
    const free = [];
    let cursor = toMinutes(DAY_START);
    if (now?.date === date) cursor = Math.min(Math.max(cursor, toMinutes(now.time) + 1), toMinutes(DAY_END));
    for (const { start, end } of [...busy, { start: toMinutes(DAY_END), end: toMinutes(DAY_END) }]) {
      if (start > cursor) free.push({ from: toTime(cursor), to: toTime(Math.min(start, toMinutes(DAY_END))) });
      cursor = Math.max(cursor, end);
      if (cursor >= toMinutes(DAY_END)) break;
    }
    // רק שעות. כותרות של אירועים לא מוחזרות לסוכן (PRD 8.1).
    days.push({ date, busy: busy.map((b) => ({ from: toTime(b.start), to: toTime(b.end) })), free });
  }
  return days;
}

export function checkSchedule({ plan, events, week, sessions, now }) {
  const planned = new Set(plan.sessions.map((s) => s.sessionId));
  const used = new Set();
  const placed = [];
  for (const session of sessions) {
    if (!planned.has(session.sessionId) || used.has(session.sessionId)) {
      throw new ToolError("BAD_SESSION", `האימון ${session.sessionId} לא בתוכנית, או שהוא מופיע פעמיים.`, { sessionId: session.sessionId });
    }
    used.add(session.sessionId);
    if (!isDate(session.date) || session.date < week.from || session.date > week.to) {
      throw new ToolError("OUTSIDE_WEEK", `אפשר לשבץ רק בין ${week.from} ל-${week.to}.`, { sessionId: session.sessionId });
    }
    const ids = session.exercises.map((e) => e.exerciseId);
    if (new Set(ids).size !== ids.length) {
      throw new ToolError("BAD_SESSION", `יש תרגיל כפול באימון ${session.sessionId}.`);
    }
    if (now && `${session.date} ${session.start}` <= `${now.date} ${now.time}`) {
      throw new ToolError("PAST_TIME", `המועד ${session.date} ${session.start} כבר עבר.`, { sessionId: session.sessionId });
    }
    const slot = range(session.start, session.minutes);
    const taken = [...busyOn(events, session.date),
      ...placed.filter((p) => p.date === session.date).map((p) => p.slot)];
    if (slot.start < toMinutes(DAY_START) || slot.end > toMinutes(DAY_END)
      || taken.some((other) => overlaps(slot, other))) {
      throw new ToolError("NOT_FREE", `המועד ${session.date} ${session.start} לא פנוי.`, { sessionId: session.sessionId });
    }
    placed.push({ date: session.date, slot });
  }
}

export const REST_HOURS = 48;
export const ADJACENT_REST_HOURS = 24; // ימים צמודים בתוכנית: יום אחד, מתחילת אימון לתחילת הבא
const startOf = ({ date, start }) => Date.parse(date) / 60_000 + toMinutes(start);

// לפחות 48 שעות בין תחילת שני אימונים של אותה קבוצת שרירים (PRD, WRK-01). בטן לא נספרת.
// חל על הצעות של הסוכן ועל עריכה. בתוך השבוע של ההצעה, ולא מול השבוע שלפניו או אחריו.
// חריג: שני אימונים שכבר צמודים בתוכנית הקבועה, ורק בקבוצות שמשותפות להם שם. גם אז לא קרוב יותר מאשר בתוכנית.
export function checkRest({ plan, sessions }) {
  const regions = new Map(plan.sessions.flatMap((s) => s.exercises).map((e) => [e.exerciseId, e.region]));
  const worked = (session) => session.exercises
    .map(({ exerciseId: id }) => ({ group: EXERCISES[id]?.group, region: EXERCISES[id]?.region ?? regions.get(id) }))
    .filter((e) => e.region !== "core");
  // תרגיל שלא במאגר: אין לו קבוצה, ולכן משווים לפי פלג הגוף.
  const same = (a, b) => (a.group && b.group ? a.group === b.group : a.region === b.region);
  const shared = (one, two) => worked(one).filter((a) => worked(two).some((b) => same(a, b)));
  const close = tooClose(plan.sessions);
  const inPlan = (one, two) => {
    const pair = close.find((p) => [one, two].every((s) => p.some((x) => x.sessionId === s.sessionId)));
    return pair ? shared(...pair) : [];
  };
  const ordered = [...sessions].sort((a, b) => startOf(a) - startOf(b));
  ordered.forEach((later, i) => {
    for (const earlier of ordered.slice(0, i)) {
      const gap = startOf(later) - startOf(earlier);
      if (gap >= REST_HOURS * 60) continue;
      const clash = shared(later, earlier), usual = inPlan(later, earlier);
      if (!clash.length) continue;
      const allowed = clash.every((a) => usual.some((b) => same(a, b))), hours = allowed ? ADJACENT_REST_HOURS : REST_HOURS;
      if (gap >= hours * 60) continue;
      throw new ToolError("REST_TOO_SHORT", `בין ${earlier.sessionId} ל-${later.sessionId} יש פחות מ-${hours} שעות, והם עובדים על אותה קבוצת שרירים.`,
        { sessionId: later.sessionId, otherId: earlier.sessionId, ...(allowed && { hours }) });
    }
  });
}
