// בניית התוכנית השבועית מהשאלון (WRK-01, WRK-02). בלי מסך ובלי רשת. הכללים והמקורות: PRD.md, WRK-01.
import { EXERCISES } from "./exercises.js";

const BIG_GROUPS = ["quads", "hinge", "chest", "back"];
const FOCUS_GROUPS = { lower: ["quads", "hinge"], upper: ["chest", "back"] };
const MIN_SETS = 4, MIN_FOCUS_SETS = 8, MAX_SETS = 12; // בשבוע, לקבוצה [לאימות]
export const MAX_MINUTES = 60;
export const TRIAL_DAYS = 14; // אחרי כמה ימים מוצע למתחילה לעבור ל-3 סטים

// הסדר בכל רשימה: תרגילים גדולים, ממוקדים, ובטן בסוף
const SESSIONS = {
  full: { names: ["כל הגוף, דגש על סקוואט", "כל הגוף, דגש על ישבן"], options: [
    ["goblet-squat", "dumbbell-bench-press", "romanian-deadlift", "seated-row", "shoulder-press", "dead-bug"],
    ["hip-thrust", "lat-pulldown", "bulgarian-split-squat", "chest-press-machine", "hip-abduction", "plank"],
  ] },
  lower: { names: ["פלג גוף תחתון, דגש על סקוואט", "פלג גוף תחתון, דגש על ישבן"], options: [
    ["goblet-squat", "hip-thrust", "romanian-deadlift", "hip-abduction", "plank"],
    ["hip-thrust", "bulgarian-split-squat", "leg-curl", "lateral-band-walk", "bird-dog"],
  ] },
  upper: { names: ["פלג גוף עליון", "פלג גוף עליון"], options: [
    ["dumbbell-bench-press", "seated-row", "shoulder-press", "lat-pulldown", "dead-bug"],
    ["lat-pulldown", "chest-press-machine", "dumbbell-row", "lateral-raise", "plank"],
  ] },
};
const LETTERS = ["a", "b"]; // רק במזהה. במסך מופיע השם
// השם לפי המזהה, בלי לקרוא טקסט מהמסד. נתוני הדוגמה של הסוכן הם בלי אות: "lower"
export function sessionName(sessionId) {
  const [, kind, letter] = /^(full|lower|upper)(?:-([ab])(?:-\d+)?)?$/.exec(sessionId) ?? [];
  if (!kind) return null;
  const { names } = SESSIONS[kind];
  return letter ? names[LETTERS.indexOf(letter)] : names[0].split(",")[0];
}
// אותם שמות כמו ב-screens.js, ש-Worker לא יכול לייבא. בדיקה מוודאת שהם זהים
export const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const ACTIVITY_NAMES = { yoga: "יוגה", "home-pilates": "פילאטיס בבית", machines: "פילאטיס מכשירים" };
const ACTIVITIES = Object.keys(ACTIVITY_NAMES);

// ---- מהתשובות להגדרות ----
const LIGHT = { sets: 2, reps: 10, restSec: 90 };
function schemeOf({ light, goals }) {
  if (light) return LIGHT;
  if (goals.includes("strength")) return { sets: 3, reps: 8, restSec: 120 };
  if (goals.some((goal) => goal !== "habit")) return { sets: 3, reps: 10, restSec: 90 };
  return LIGHT;
}

// התשובות שמהן התוכנית נבנית. light: "ללא יעדים" או כאב בשאלון.
export const basisOf = (profile) => ({
  days: [...(profile.days ?? [])].sort(), types: [...(profile.workoutTypes ?? [])].sort(),
  gymDays: profile.workoutTypes?.includes("gym") ? profile.gymDays ?? null : null,
  focus: profile.workoutTypes?.includes("gym") ? profile.gymFocus ?? "both" : null,
  goals: [...(profile.goals ?? (profile.goal ? [profile.goal] : []))].sort(),
  light: Boolean(profile.noTargets || profile.pauseLoadChanges),
});
const ANSWERS = ["days", "types", "gymDays", "focus", "goals", "light"];
export const answersChanged = (plan, profile) => {
  const now = basisOf(profile);
  return ANSWERS.some((key) => JSON.stringify(plan.basis?.[key]) !== JSON.stringify(now[key]));
};
// מה חסר בשאלון כדי לבנות תוכנית
export const missingAnswers = ({ days, workoutTypes }) => [!days?.length && "schedule", !workoutTypes?.length && "types"].filter(Boolean);
export const needsExperience = (profile) => Boolean(profile.workoutTypes?.includes("gym"));

// ---- ימים ----
const gaps = (days) => days.map((day, i) => (days[(i + 1) % days.length] - day + 7) % 7 || 7);
// n ימים מתוך הרשימה, עם כמה שיותר רווח ביניהם, גם בין שבת לראשון
function spread(days, n) {
  let best, bestScore;
  const pick = (from, chosen) => {
    if (chosen.length === n) {
      const all = gaps(chosen), score = [Math.min(...all), -all.reduce((sum, gap) => sum + gap * gap, 0)];
      if (!best || score[0] > bestScore[0] || (score[0] === bestScore[0] && score[1] > bestScore[1])) { best = chosen; bestScore = score; }
      return;
    }
    for (let i = from; i < days.length; i++) pick(i + 1, [...chosen, days[i]]);
  };
  pick(0, []);
  return best ?? [];
}
const adjacent = (a, b) => [1, 6].includes(Math.abs(a - b));

// איזה סוג אימון בכל יום. ימים רצופים: תחתון ועליון לסירוגין, כדי שיהיו לפחות 48 שעות לאותה קבוצה.
function kindsFor(days, focus) {
  const n = days.length, close = days.some((day) => days.some((other) => adjacent(day, other)));
  if (n === 1) return ["full"];
  if (!close && focus === "both" && n <= 3) return days.map(() => "full");
  if (!close && focus !== "both" && n === 2) return [focus, "full"];
  const first = focus === "upper" ? "upper" : "lower", second = first === "upper" ? "lower" : "upper";
  // מתחילים אחרי יום מנוחה, כדי שהסירוגין יחזיק גם בין שבת לראשון
  const start = Math.max(0, days.findIndex((day) => !days.includes((day + 6) % 7)));
  return days.map((_, i) => ((i - start + n) % n) % 2 === 0 ? first : second);
}

// ---- סטים, חזרות ומשך ----
export function prescribe(exerciseId, { sets, reps, restSec }) {
  const { kind, unit } = EXERCISES[exerciseId];
  if (kind === "core") return { sets, reps: unit === "seconds" ? 20 : 8, restSec: 60 };
  if (kind === "focused") return { sets, reps: unit === "steps" ? 10 : 12, restSec: 60 };
  return { sets, reps, restSec };
}
const item = (exerciseId, numbers) => {
  const { name, region, unit, perSide } = EXERCISES[exerciseId];
  return { exerciseId, name, region, ...numbers, weightKg: 0, ...(unit && { unit }), ...(perSide && { perSide }) }; // 0: עוד לא נקבע משקל
};
const WARM_UP = 7 * 60, CHANGE = 60;
const workSeconds = ({ unit, perSide, reps }) => (unit === "seconds" ? reps : 40) * (perSide ? 2 : 1);
const secondsOf = (e) => CHANGE + e.sets * (workSeconds(e) + e.restSec);
const seconds = (exercises) => exercises.reduce((sum, e) => sum + secondsOf(e), WARM_UP);
export const exerciseMinutes = (e) => Math.round(secondsOf(e) / 60);
export const minutesOf = (exercises) => Math.round(seconds(exercises) / 60);

export const groupOf = (exerciseId) => EXERCISES[exerciseId]?.group;
export function weeklySets(sessions) {
  const total = {};
  for (const { exerciseId, sets } of sessions.flatMap((s) => s.exercises)) total[groupOf(exerciseId)] = (total[groupOf(exerciseId)] ?? 0) + sets;
  return total;
}

function balance(sessions, focus) {
  const all = sessions.flatMap((s) => s.exercises), focused = FOCUS_GROUPS[focus] ?? [];
  const least = (group) => (focused.includes(group) ? MIN_FOCUS_SETS : MIN_SETS);
  const total = (group) => weeklySets(sessions)[group] ?? 0;
  for (const group of BIG_GROUPS) {
    const mine = all.filter((e) => groupOf(e.exerciseId) === group), big = mine.filter((e) => EXERCISES[e.exerciseId].kind === "big");
    for (let sets = 2; sets < 4; sets++) for (const e of big) if (e.sets === sets && total(group) < least(group)) e.sets++;
    for (const e of [...mine].reverse()) if (e.sets > 2 && total(group) > MAX_SETS) e.sets--;
  }
  // ארוך מדי: קודם מורידים מהממוקדים ומהבטן, ואז מתרגילים גדולים שהקבוצה שלהם נשארת מעל המינימום
  for (const { exercises } of sessions) {
    const spare = (e) => e.sets > 2 && (EXERCISES[e.exerciseId].kind !== "big" || !BIG_GROUPS.includes(groupOf(e.exerciseId)) || total(groupOf(e.exerciseId)) > least(groupOf(e.exerciseId)));
    while (seconds(exercises) > MAX_MINUTES * 60) {
      const cut = ["focused", "core", "big"].map((kind) => exercises.findLast((e) => EXERCISES[e.exerciseId].kind === kind && spare(e))).find(Boolean)
        ?? exercises.findLast((e) => e.sets > 2);
      if (!cut) break;
      cut.sets--;
    }
  }
}

// ---- התוכנית ----
// experience: "new" או "some". since: מתי התחילה עם התשובה הזאת. notes: מה המסך צריך לומר.
export function buildPlan(profile, { experience, since }) {
  const basis = basisOf(profile), { days, types, focus, light } = basis, notes = [];
  const others = ACTIVITIES.filter((type) => types.includes(type)), hasGym = types.includes("gym");
  const wanted = !hasGym ? 0 : basis.gymDays ?? Math.max(1, Math.round(days.length / types.length));
  if (wanted > days.length) notes.push("gym-days");
  const gymDays = spread(days, Math.min(wanted, days.length));
  const free = days.filter((day) => !gymDays.includes(day));
  const activities = others.length ? free.map((weekday, i) => ({ type: others[i % others.length], weekday })) : [];
  if (others.length > free.length) notes.push("types-left-out");
  if (!others.length && free.length) notes.push("free-days");

  const beginner = experience === "new", scheme = schemeOf(basis);
  const numbers = beginner ? { ...scheme, sets: 2 } : scheme;
  const kinds = kindsFor(gymDays, focus), counts = {}, coreSets = !beginner && scheme.sets === 3 && kinds.length <= 2 ? 3 : 2;
  const sessions = gymDays.map((weekday, i) => {
    // כל הגוף ליד אימון ממוקד הוא B, כדי ששני האימונים יהיו שונים
    const kind = kinds[i], turn = counts[kind] ?? (kind === "full" && kinds.some((k) => k !== kind) ? 1 : 0), { names, options } = SESSIONS[kind];
    counts[kind] = turn + 1;
    const letter = LETTERS[turn % 2], again = Math.floor(turn / 2);
    return {
      sessionId: `${kind}-${letter}${again ? `-${again + 1}` : ""}`,
      name: names[turn % 2], weekday,
      exercises: options[turn % 2].map((id) => item(id, prescribe(id, { ...numbers, ...(EXERCISES[id].kind === "core" && { sets: coreSets }) }))),
    };
  });
  if (!light && !beginner && sessions.length > 1) balance(sessions, focus);
  for (const session of sessions) session.minutes = minutesOf(session.exercises);

  if (tooClose(sessions).length) notes.push("rest");
  const totals = weeklySets(sessions);
  if (sessions.length && BIG_GROUPS.some((group) => (totals[group] ?? 0) < MIN_SETS)) notes.push("few-sets");
  else if (!light && !beginner && (FOCUS_GROUPS[focus] ?? []).some((group) => sessions.length && totals[group] < MIN_FOCUS_SETS)) notes.push("few-focus");
  return { plan: { name: "התוכנית השבועית שלי", sessions, activities, basis: { ...basis, ...(hasGym && { experience, since }) } }, notes };
}

// זוגות של ימים רצופים שעובדים על אותה קבוצה, חוץ מבטן: פחות מ-48 שעות מנוחה
export function tooClose(sessions) {
  const groups = (s) => new Set(s.exercises.map((e) => groupOf(e.exerciseId)).filter((g) => g !== "core"));
  return sessions.flatMap((a, i) => sessions.slice(i + 1).filter((b) => adjacent(a.weekday, b.weekday) && [...groups(a)].some((g) => groups(b).has(g))).map((b) => [a, b]));
}

// בנייה מחדש: משקלים שנרשמו נשארים, וגם החלפות קבועות באימונים שלא השתנו
export function rebuildPlan(old, profile, answers) {
  const { plan } = buildPlan(profile, answers);
  const before = old.basis && buildPlan({ days: old.basis.days, workoutTypes: old.basis.types, gymDays: old.basis.gymDays ?? undefined, gymFocus: old.basis.focus ?? undefined, goals: old.basis.goals, noTargets: old.basis.light }, old.basis).plan;
  const weights = new Map(old.sessions.flatMap((s) => s.exercises).map((e) => [e.exerciseId, e.weightKg]));
  for (const session of plan.sessions) {
    const find = (p) => p?.sessions.find((s) => s.sessionId === session.sessionId)?.exercises ?? [];
    const was = find(before), kept = find(old);
    session.exercises = session.exercises.map((e, i) => {
      const id = kept[i]?.exerciseId;
      const swapped = was[i]?.exerciseId === e.exerciseId && id !== e.exerciseId && groupOf(id) === groupOf(e.exerciseId);
      const next = swapped ? replaceWith(e, id) : e;
      return { ...next, weightKg: weights.get(next.exerciseId) ?? 0 };
    });
  }
  return plan;
}

// תרגיל אחר באותו מקום, עם אותו מספר סטים
export function replaceWith(old, exerciseId, weightKg = 0) {
  const next = EXERCISES[exerciseId], before = EXERCISES[old.exerciseId];
  const same = next.kind === before?.kind && next.unit === before?.unit;
  const reps = before?.kind === "big" ? old.reps : 10, restSec = before?.kind === "big" ? old.restSec : 90;
  return { ...item(exerciseId, same ? { sets: old.sets, reps: old.reps, restSec: old.restSec } : prescribe(exerciseId, { sets: old.sets, reps, restSec })), weightKg };
}

// האם להציע למתחילה 3 סטים. היא מחליטה, וזה לא קורה לבד.
export function canStepUp(plan, profile, today, hasPain) {
  const { experience, since } = plan.basis ?? {};
  if (experience !== "new" || !since || hasPain || profile.noTargets !== false || profile.pauseLoadChanges !== false) return false;
  return schemeOf(basisOf(profile)).sets > 2 && (Date.parse(today) - Date.parse(since)) / 864e5 >= TRIAL_DAYS;
}
