// סיכום השבוע (AUT-01 עד AUT-04). אוטומציה קבועה: קריאה, חישוב ושמירה, תמיד באותו סדר.
// בלי AI ובלי בחירה. הקובץ נמצא כאן רק בשביל ספריית Firestore, ולא מפעיל את הסוכן.
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { FieldValue, Firestore } from "@google-cloud/firestore";
import { testUserIds } from "./accounts.js";
import { addDays, lastFullWeek, todayInIsrael } from "../app/agent/dates.js";
import { weekApplies } from "../app/workouts/week.js";

const LOOK_BACK_DAYS = 56; // עד כמה אחורה מחפשים את "הפעם הקודמת" של תרגיל
const PAIN_AREAS = ["knee", "hip", "ankle", "back", "shoulder", "elbow", "wrist", "neck"];

// הפעלה חוזרת מ-GitHub (Re-run) נשארת schedule, אבל אדם לחץ עליה. לכן היא ידנית.
export const triggerOf = (env) =>
  (env.GITHUB_EVENT_NAME === "schedule" && env.GITHUB_RUN_ATTEMPT === "1" ? "schedule" : "manual");

// המשקל הכבד בכל תרגיל באימון אחד. תרגיל בלי סטים לא נספר.
function heaviest(workout) {
  const top = new Map();
  for (const { exerciseId, name, sets } of workout.exercises ?? []) {
    if (!sets?.length) continue;
    const weightKg = Math.max(top.get(exerciseId)?.weightKg ?? 0, ...sets.map((s) => s.weightKg));
    top.set(exerciseId, { name, weightKg });
  }
  return top;
}

// מול הפעם האחרונה לפני השבוע. אם אין: מול הפעם הראשונה בשבוע. מ-0 ק"ג זו לא עלייה, אלא משקל ראשון.
function increasesOf(before, during, names) {
  const base = new Map();
  for (const workout of before) for (const [id, { weightKg }] of heaviest(workout)) base.set(id, weightKg);
  const best = new Map();
  for (const workout of during) {
    for (const [id, { name, weightKg }] of heaviest(workout)) {
      if (!base.has(id)) base.set(id, weightKg);
      if (weightKg > (best.get(id)?.toKg ?? 0)) best.set(id, { toKg: weightKg, name: name ?? names.get(id) ?? null });
    }
  }
  return [...best].filter(([id, { toKg }]) => base.get(id) > 0 && toKg > base.get(id))
    .map(([exerciseId, { name, toKg }]) => ({ exerciseId, name, fromKg: base.get(exerciseId), toKg }))
    .sort((a, b) => (a.exerciseId < b.exerciseId ? -1 : 1));
}

// תוכניות קודמות לא נשמרות. תוכנית שנבנתה אחרי השבוע לא מלמדת עליו, ואז נשאר המספר מהכרטיס הקודם.
// weekPlan: שבוע שהמשתמשת אישרה והסוכן ביצע. בלעדיו הכול כמו קודם.
function plannedIn(plan, week, previous, weekPlan) {
  if (weekApplies(plan, weekPlan)) return { planned: weekPlan.sessions.length, planChanged: false, otherActivities: Boolean(plan.activities?.length) };
  const since = plan?.basis?.since;
  if (!plan?.sessions || since > week.to) {
    return { planned: previous?.planned ?? null, planChanged: previous?.planChanged ?? false, otherActivities: previous?.otherActivities ?? false };
  }
  return { planned: plan.sessions.length, planChanged: since > week.from, otherActivities: Boolean(plan.activities?.length) };
}

// activities: פעילויות שנרשמו ביד בשבוע הזה (WRK-13). נספרות לחוד, ולא נכנסות ל-done או לסטים.
// workouts: מהשבוע ומ-56 הימים שלפניו. previous: הכרטיס שכבר שמור לאותו שבוע.
export function summarize({ week, plan, workouts, activities = [], previous, weekPlan }) {
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt ?? 0) - (b.startedAt ?? 0));
  const before = sorted.filter((w) => w.date < week.from);
  const during = sorted.filter((w) => w.date >= week.from && w.date <= week.to);
  const names = new Map((plan?.sessions ?? []).flatMap((s) => s.exercises ?? []).map((e) => [e.exerciseId, e.name]));
  const areas = during.flatMap((w) => w.pain ?? []).map((p) => (PAIN_AREAS.includes(p.area) ? p.area : "other"));
  return {
    weekFrom: week.from,
    weekTo: week.to,
    ...plannedIn(plan, week, previous, weekPlan),
    done: during.filter((w) => w.status === "done").length,
    open: during.filter((w) => w.status === "in_progress").length,
    sets: during.flatMap((w) => w.exercises ?? []).reduce((sum, e) => sum + (e.sets?.length ?? 0), 0),
    increases: increasesOf(before, during, names),
    painAreas: [...new Set(areas)].sort(),
    activities: { count: activities.length, minutes: activities.reduce((sum, a) => sum + a.minutes, 0) },
  };
}

export async function saveSummary({ db, uid, week, trigger }) {
  const root = db.collection("users").doc(uid);
  // המזהה הוא השבוע, ולכן הרצה חוזרת מחליפה את אותו כרטיס (AUT-02)
  const ref = root.collection("weeklySummaries").doc(week.from);
  const [plan, workouts, activities, previous, weekPlan] = await Promise.all([
    root.collection("trainingPlan").doc("current").get(),
    root.collection("workouts").where("date", ">=", addDays(week.from, -LOOK_BACK_DAYS)).where("date", "<=", week.to).get(),
    // רק הדקות נקראות: בלי סוג, שם או מרחק
    root.collection("activityLog").where("date", ">=", week.from).where("date", "<=", week.to).select("minutes").get(),
    ref.get(),
    root.collection("weekPlans").doc(week.from).get(),
  ]);
  const summary = summarize({ week, plan: plan.data(), workouts: workouts.docs.map((d) => d.data()), activities: activities.docs.map((d) => d.data()), previous: previous.data(), weekPlan: weekPlan.data() });
  await ref.set({ ...summary, trigger, updatedAt: FieldValue.serverTimestamp() });
}

async function main() {
  const started = Date.now();
  let code = null;
  try {
    const uids = testUserIds(process.env.AGENT_TEST_USERS);
    const db = new Firestore({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
    const week = lastFullWeek(todayInIsrael()), trigger = triggerOf(process.env);
    for (const uid of uids) {
      // תקלה בחשבון אחד לא עוצרת את האחרים
      try { await saveSummary({ db, uid, week, trigger }); } catch { code = "SUMMARY_FAILED"; }
    }
  } catch (error) {
    code = /^[A-Z][A-Z0-9_]+$/.test(error.message) ? error.message : "UNEXPECTED";
  }
  // היומן ציבורי (SAF-13). הודעה של ספרייה עלולה להכיל פרטים, ולכן מודפס רק קוד שלנו.
  console.log(JSON.stringify({
    runId: randomUUID(), task: "weekly-summary", status: code ? "failed" : "ok", code, seconds: Math.round((Date.now() - started) / 1000),
  }));
  process.exit(code ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
