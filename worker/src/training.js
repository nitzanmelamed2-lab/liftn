// נתוני האימונים של המשתמשת, לקריאה בלבד (BOT-04, PRD 2.9).
// הקריאה היא עם הטוקן שלה ורק מתחת ל-uid שאומת, ולכן כללי האבטחה של Firestore חוסמים נתונים של אחרת.
// הקוד מחשב את הימים והמספרים, ו-Gemini רק מנסח.
import { EFFORTS, doneFor, isType, stillAhead, typeName } from "../../app/activities/types.js";
import { EXERCISES } from "../../app/workouts/exercises.js";
import { PAIN_DAYS, painNow, todayInIsrael } from "../../app/workouts/log.js";
import { ACTIVITY_NAMES, DAYS, buildPlan, sessionName } from "../../app/workouts/plan.js";
import { comingUp, sundayOf } from "../../app/workouts/week.js";

const TIMEOUT_MS = 4000;
const MAX_WORKOUTS = 30, MAX_ACTIVITIES = 100;
const addDays = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);
const weekdayOf = (date) => new Date(date).getUTCDay();

// ---- קריאה, לפי https://firebase.google.com/docs/firestore/use-rest-api ----
function decode(value) {
  const [[kind, x]] = Object.entries(value);
  if (kind === "mapValue") return fieldsOf(x);
  if (kind === "arrayValue") return (x.values ?? []).map(decode);
  if (kind === "integerValue") return Number(x);
  return kind === "nullValue" ? null : x;
}
const fieldsOf = ({ fields = {} }) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, decode(value)]));

const FIRESTORE = "https://firestore.googleapis.com";
// למסמך users/{uid} עצמו אין כלל, והוא נחסם. קוראים רק מסמכים שמתחתיו, כמו ב-app/data.js
const userPath = ({ uid, projectId, origin }) => `${origin}/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;

// light: "ללא יעדים" או כאב בשאלון, גם כשעוד אין תוכנית. נשאר כאן ולא נשלח הלאה.
// מחזירה { ok: true, plan, weeks, workouts, activities, light }, או { ok: false } אם משהו נכשל. plan: null כשאין תוכנית.
export async function readTraining({ uid, token, projectId, now = new Date(), origin = FIRESTORE }) {
  const user = userPath({ uid, projectId, origin });
  const options = { headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS) };
  // רק השדות שצריך. basis.light נשאר כאן ולא נשלח הלאה
  const mask = ["sessions", "activities", "basis.light", "basis.since"].map((path) => `mask.fieldPaths=${path}`).join("&");
  // השבוע הזה והבא, אם הסוכן ביצע בהם הצעה שאושרה
  const sunday = sundayOf(todayInIsrael(now)), weekMask = ["weekFrom", "planSince", "sessions"].map((path) => `mask.fieldPaths=${path}`).join("&");
  const query = {
    from: [{ collectionId: "workouts" }],
    select: { fields: ["date", "sessionId", "status", "startedAt", "exercises", "pain"].map((fieldPath) => ({ fieldPath })) },
    where: { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: addDays(todayInIsrael(now), -PAIN_DAYS) } } },
    orderBy: [{ field: { fieldPath: "date" }, direction: "DESCENDING" }],
    limit: MAX_WORKOUTS,
  };
  // פעילויות שנרשמו ביד השבוע. השם של "אחר" והמרחק לא נקראים, ולכן לא יכולים להגיע ל-Gemini
  const activityQuery = {
    from: [{ collectionId: "activityLog" }],
    select: { fields: ["type", "date", "minutes", "effort"].map((fieldPath) => ({ fieldPath })) },
    where: { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: sunday } } },
    orderBy: [{ field: { fieldPath: "date" }, direction: "DESCENDING" }],
    limit: MAX_ACTIVITIES,
  };
  const run = (structuredQuery) => fetch(`${user}:runQuery`, { ...options, method: "POST", body: JSON.stringify({ structuredQuery }) });
  const rowsOf = async (response) => (await response.json()).filter((row) => row.document).map((row) => fieldsOf(row.document));
  try {
    const [plan, workouts, activities, profile, ...weeks] = await Promise.all([
      fetch(`${user}/trainingPlan/current?${mask}`, options),
      run(query),
      run(activityQuery),
      fetch(`${user}/profile/main?mask.fieldPaths=noTargets&mask.fieldPaths=pauseLoadChanges`, options),
      ...[sunday, addDays(sunday, 7)].map((from) => fetch(`${user}/weekPlans/${from}?${weekMask}`, options)),
    ]);
    if ([plan, profile, ...weeks].some((r) => !r.ok && r.status !== 404) || !workouts.ok || !activities.ok) return { ok: false };
    const data = plan.ok ? fieldsOf(await plan.json()) : null;
    const answers = profile.ok ? fieldsOf(await profile.json()) : {};
    return {
      ok: true,
      light: answers.noTargets === true || answers.pauseLoadChanges === true,
      plan: Array.isArray(data?.sessions) ? data : null,
      weeks: await Promise.all(weeks.filter((r) => r.ok).map(async (r) => fieldsOf(await r.json()))),
      workouts: await rowsOf(workouts),
      activities: await rowsOf(activities),
    };
  } catch {
    return { ok: false };
  }
}

// SAF-02: צילום ארוחה רק בחשבון עם יעדים. מהפרופיל נקרא רק השדה הזה. null: הקריאה נכשלה
export async function hasTargets({ uid, token, projectId, origin = FIRESTORE }) {
  try {
    const response = await fetch(`${userPath({ uid, projectId, origin })}/profile/main?mask.fieldPaths=noTargets`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 404) return false;
    return response.ok ? fieldsOf(await response.json()).noTargets === false : null;
  } catch {
    return null;
  }
}

// ---- מה נשלח ל-Gemini: רק שמות מהקוד, ימים ומספרים. בלי משקל, כאב, מזהה או טקסט מהמסד ----
const UNITS = { seconds: "שניות", steps: "צעדים" };
const whole = (x, max) => (Number.isInteger(x) && x >= 0 && x <= max ? x : undefined);
const nameOf = (id) => sessionName(id) ?? "אימון";
const known = (id) => (typeof id === "string" && Object.hasOwn(EXERCISES, id) ? EXERCISES[id] : { name: "תרגיל שלא מופיע בבסיס הידע" });

const planned = ({ exerciseId, sets, reps, restSec }) => {
  const { name, unit, perSide } = known(exerciseId);
  return { תרגיל: name, סטים: whole(sets, 20), [UNITS[unit] ?? "חזרות"]: whole(reps, 600), ...(perSide && { "לכל צד": true }), "מנוחה בשניות": whole(restSec, 600) };
};
const recorded = ({ exerciseId, sets: saved }) => {
  const { name, unit } = known(exerciseId), sets = Array.isArray(saved) ? saved : [];
  return { תרגיל: name, "סטים שנרשמו": sets.length, [`${UNITS[unit] ?? "חזרות"} בכל סט`]: sets.slice(0, 20).map((set) => whole(set?.reps, 600)) };
};
const item = (x) => (x.type ? { שם: Object.hasOwn(ACTIVITY_NAMES, x.type) ? ACTIVITY_NAMES[x.type] : "פעילות" } : { שם: nameOf(x.sessionId), תרגילים: (x.exercises ?? []).map(planned) });
const when = (days, weekday) => `${days === 1 ? "מחר, " : days === 7 ? "בשבוע הבא, " : ""}יום ${DAYS[weekday]}`;

// חדר כושר ופעילויות בשני שדות נפרדים. את הסכום של הפעילויות מחשב הקוד
const activityWeek = (list) => ({
  מספר: list.length,
  ...(list.length > 0 && {
    הסבר: "רישום עצמי, בנפרד מאימוני חדר הכושר. לא מחברים את שני המספרים. המאמץ הוא מה שנרשם, ולא סיבה להערה.",
    "דקות בסך הכול": list.reduce((all, x) => all + x.minutes, 0),
    פירוט: list.map((x) => ({ יום: DAYS[weekdayOf(x.date)], פעילות: typeName(x.type), דקות: x.minutes, מאמץ: EFFORTS[x.effort] })),
  }),
});

export function summarize({ ok, plan, weeks = [], workouts, activities = [] }, now = new Date()) {
  if (!ok) return { "מצב": "הקריאה נכשלה. אין כרגע נתונים, ולא ידוע אם יש אימון היום." };
  const today = todayInIsrael(now), weekday = weekdayOf(today), sunday = sundayOf(today);
  const done = workouts.filter((w) => w.status === "done");
  const doneToday = done.filter((w) => w.date === today), week = done.filter((w) => w.date >= sunday && w.date <= today).reverse();
  const open = workouts.find((w) => w.status === "in_progress");
  const moved = activities.filter((x) => isType(x.type) && x.date >= sunday && x.date <= today && whole(x.minutes, 600) && Object.hasOwn(EFFORTS, x.effort)).reverse();
  // יוגה או פילאטיס מהתוכנית שכבר נרשמו היום, כמו במסך "היום"
  const marked = (plan?.activities ?? []).filter((a) => a.weekday === weekday && doneFor(moved, a.type, today));
  const all = plan ? stillAhead(comingUp(plan, weeks, workouts, today), moved, today) : [], now0 = all.filter((x) => x.in === 0), later = all.filter((x) => x.in > 0);
  const state = !plan ? "עוד לא נבנתה תוכנית אימונים. בונים אותה במסך \"אימונים\"."
    : now0.length ? "יש אימון בתוכנית להיום."
      : doneToday.length + marked.length ? "האימון של היום כבר בוצע." : "אין אימון בתוכנית להיום.";
  return {
    היום: `יום ${DAYS[weekday]}`,
    מצב: state,
    ...(doneToday.length + marked.length > 0 && { "בוצע היום": [...doneToday.map((w) => nameOf(w.sessionId)), ...marked.map((a) => ACTIVITY_NAMES[a.type])] }),
    ...(now0.length > 0 && { "מתוכנן להיום": now0.map(item) }),
    "אימון פתוח": open ? { שם: nameOf(open.sessionId), "נפתח ביום": DAYS[weekdayOf(open.date)] } : "אין",
    ...(plan && { "האימון הבא אחרי היום": later[0] ? { מתי: when(later[0].in, later[0].weekday), ...item(later[0]) } : "אין" }),
    ...(later.length > 1 && { "בהמשך, לפי הסדר": later.slice(1).map((x) => ({ מתי: when(x.in, x.weekday), ...item(x) })) }),
    "אימונים שבוצעו השבוע, מיום ראשון": week.length,
    ...(week.length > 0 && { "פירוט מה שבוצע השבוע": week.map((w) => ({ יום: DAYS[weekdayOf(w.date)], שם: nameOf(w.sessionId), תרגילים: (w.exercises ?? []).map(recorded) })) }),
    "פעילויות שנרשמו השבוע, מיום ראשון": activityWeek(moved),
  };
}

// מה שמחליף סגנון או מוסיף הודעה בקוד, ולא מגיע ל-Gemini
export function cautionOf({ ok, plan, workouts, light }, now = new Date()) {
  if (!ok) return { hasPain: false, isCareful: true }; // לא ידוע אם יש כאב או "ללא יעדים", ולכן לא דוחפים
  const hasPain = painNow(workouts.filter((w) => typeof w.date === "string"), todayInIsrael(now)).areas.length > 0;
  return { hasPain, isCareful: hasPain || light === true || plan?.basis?.light === true };
}

// ---- נתונים מומצאים לדף הבדיקה, במקום הקריאה. רק לחשבונות בדיקה (index.js) ----
export const SCENARIOS = ["training", "done", "rest", "none", "failed", "pain", "activities"];
export function pretend(scenario, now = new Date()) {
  if (scenario === "failed") return { ok: false };
  if (scenario === "none") return { ok: true, plan: null, workouts: [] };
  const today = todayInIsrael(now), first = weekdayOf(today) + (scenario === "rest" ? 1 : 0);
  const days = [0, 2, 4].map((day) => (first + day) % 7);
  const { plan } = buildPlan({ days, workoutTypes: ["gym"], gymDays: 3, goals: ["habit"] }, { experience: "some" });
  const session = plan.sessions.find((s) => s.weekday === first % 7);
  const workouts = ["done", "activities"].includes(scenario) ? [{ date: today, sessionId: session.sessionId, status: "done", startedAt: 0, pain: [],
    exercises: session.exercises.map(({ exerciseId, sets, reps }) => ({ exerciseId, sets: Array(sets).fill({ reps, weightKg: 0 }) })) }] : [];
  // דיווח כאב מלפני יומיים, באימון שבוצע
  if (scenario === "pain") workouts.push({ date: addDays(today, -2), sessionId: session.sessionId, status: "done", startedAt: 0, pain: [{ area: "knee" }], exercises: [] });
  // לצד אימון חדר כושר אחד: שתי פעילויות מהיום, אחת מהן במאמץ קשה
  const activities = scenario === "activities" ? [{ type: "hiit", date: today, minutes: 30, effort: "hard" }, { type: "walk", date: today, minutes: 45, effort: "easy" }] : [];
  return { ok: true, plan, workouts, activities };
}
