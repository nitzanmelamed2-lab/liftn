// כל הקריאות והכתיבות ל-Firestore. ההרשאות עצמן נאכפות ב-firestore.rules.
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { OWNED } from "./owned.js";
import { MIN_BMI, bmi } from "./avatar/body.js";

const mine = (uid, name) => collection(db, "users", uid, name);
const profileRef = (uid) => doc(db, "users", uid, "profile", "main");

export async function loadProfile(uid) {
  const data = (await getDoc(profileRef(uid))).data();
  if (data) delete data.updatedAt;
  return data ?? null;
}

const latest = async (uid, name) => (await getDocs(query(mine(uid, name), orderBy("createdAt", "desc"), limit(1)))).docs[0];
export async function loadGoalAndWeight(uid) {
  const [goal, weight] = await Promise.all([latest(uid, "goals"), latest(uid, "weights")]);
  return { goal: goal?.data(), weightKg: weight?.data().weightKg, weightRef: weight?.ref };
}

// מיד אחרי ההרשמה, לפני השאלון
export const saveSignup = (uid, age) =>
  setDoc(profileRef(uid), { age, acceptedDemo: true, onboarded: false, updatedAt: serverTimestamp() });

export const saveCoach = (uid, coach) => updateDoc(profileRef(uid), { coach, updatedAt: serverTimestamp() });

const same = (a, b) => ["weightKg", "fatPercent", "muscleKg"].every((key) => a?.[key] === b?.[key]);
// הכול נשמר יחד, או ששום דבר לא נשמר. יעד חדש הוא מסמך חדש, ולא משנה יעדים קודמים.
export async function saveAnswers(uid, { profile, goal, weightKg }) {
  const batch = writeBatch(db), before = await loadGoalAndWeight(uid), now = { createdAt: serverTimestamp() };
  batch.set(profileRef(uid), { ...profile, updatedAt: serverTimestamp() });
  if (!goal) for (const old of (await getDocs(mine(uid, "goals"))).docs) batch.delete(old.ref);
  const newWeight = weightKg !== undefined && weightKg !== before.weightKg, weightRef = newWeight ? doc(mine(uid, "weights")) : before.weightRef;
  if (newWeight) batch.set(weightRef, { weightKg, ...now });
  // AVA-05: יעד מתחת לגבול ה-BMI מותר רק למי שכבר שם. השקילה מצורפת, והכללים משווים אליה
  const low = goal && bmi({ height: profile.heightCm, weight: goal.weightKg }) < MIN_BMI;
  if (goal && !same(goal, before.goal)) batch.set(doc(mine(uid, "goals")), { ...goal, ...(low && weightRef && { weightId: weightRef.id }), ...now });
  await batch.commit();
}

// ---- אימונים (WRK-01 עד WRK-09). המבנה: PRD 4.2. גם הסוכן קורא אותו ----
const HISTORY = 60; // כמה אימונים נשמרים בטלפון, בשביל "בפעם הקודמת"
const planRef = (uid) => doc(db, "users", uid, "trainingPlan", "current");
const plain = ({ updatedAt, ...data }) => data;
export const workoutsRemote = (uid) => ({
  async loadPlan() { const data = (await getDoc(planRef(uid))).data(); return data?.sessions ? plain(data) : null; },
  savePlan: ({ name, sessions, activities, basis }) => setDoc(planRef(uid), { name, sessions, activities, basis, updatedAt: serverTimestamp() }),
  // קוראת את התוכנית מהשרת ומשנה רק את האימונים, כדי לא לדרוס תוכנית שנבנתה במכשיר אחר
  updateSessions: (change) => runTransaction(db, async (tx) => {
    const data = (await tx.get(planRef(uid))).data();
    if (!data) return null;
    const sessions = change(data);
    tx.update(planRef(uid), { sessions, updatedAt: serverTimestamp() });
    return sessions;
  }),
  loadWorkouts: async () => (await getDocs(query(mine(uid, "workouts"), orderBy("date", "desc"), limit(HISTORY)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
  // סיכום השבוע האחרון שנוצר (AUT-01). כותבת אותו האוטומציה
  async loadSummary() {
    const data = (await getDocs(query(mine(uid, "weeklySummaries"), orderBy("weekFrom", "desc"), limit(1)))).docs[0]?.data();
    return data ? { ...data, updatedAt: data.updatedAt.toMillis() } : null;
  },
  // השבועות שאושרו ובוצעו: הנוכחי והבא (weekPlans)
  async loadWeeks() {
    return (await getDocs(query(mine(uid, "weekPlans"), orderBy("weekFrom", "desc"), limit(3)))).docs.map((d) => plain(d.data()));
  },
  // דיווח כאב שכבר בשרת נשאר, גם אם דווח ממכשיר אחר (SAF-05)
  saveWorkout: (id, { date, sessionId, name, status, startedAt, exercises, pain }) => runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid, "workouts", id), saved = (await tx.get(ref)).data()?.pain ?? [];
    const all = [...saved, ...pain.filter((p) => !saved.some((s) => s.area === p.area))];
    tx.set(ref, { date, sessionId, name, status, ...(startedAt !== undefined && { startedAt }), exercises, pain: all, updatedAt: serverTimestamp() });
    return { pain: all };
  }),
});

// ---- הסוכן (AGT-04, AGT-08, AGT-09, AGT-11, AGT-12). את התוכן כותב רק השרת שלו ----
const millis = (data) => Object.fromEntries(Object.entries(data).map(([key, x]) => [key, x?.toMillis ? x.toMillis() : x]));
const read = async (uid, name, order, count) => (await getDocs(query(mine(uid, name), orderBy(order, "desc"), limit(count)))).docs.map((d) => ({ ...millis(d.data()), id: d.id }));
const agentDoc = (uid, name, id) => doc(db, "users", uid, name, id);
export const agentRemote = (uid) => ({
  // autoSince: ממתי אישור מבוצע לבד. קובע השרת
  loadAccess: async () => { const data = (await getDoc(agentDoc(uid, "agentAccess", "main"))).data(); return { enabled: data?.enabled === true, autoSince: data?.autoSince?.toMillis() ?? null }; },
  loadRequest: async () => { const data = (await getDoc(agentDoc(uid, "agentRequests", "current"))).data(); return data ? millis(data) : null; },
  // fields: kind, ובעריכה גם proposalId ו-sessions. הכללים מתירים בקשה פתוחה אחת
  request: (fields) => setDoc(agentDoc(uid, "agentRequests", "current"), { ...fields, status: "waiting", createdAt: serverTimestamp() }),
  cancelRequest: () => updateDoc(agentDoc(uid, "agentRequests", "current"), { status: "cancelled", cancelledAt: serverTimestamp() }),
  loadProposals: () => read(uid, "proposals", "createdAt", 5),
  loadProposal: async (id) => { const data = (await getDoc(agentDoc(uid, "proposals", id))).data(); return data ? { ...millis(data), id } : null; },
  loadQuestion: async () => (await read(uid, "agentQuestions", "createdAt", 1))[0] ?? null,
  loadRuns: (count) => read(uid, "agentRuns", "startedAt", count),
  loadMemory: async () => (await getDocs(mine(uid, "coachMemory"))).docs.map((d) => ({ ...millis(d.data()), id: d.id })),
  decide: (id, status) => updateDoc(agentDoc(uid, "proposals", id), { status, decidedAt: serverTimestamp() }),
  cancel: (id) => updateDoc(agentDoc(uid, "proposals", id), { status: "cancelled", cancelledAt: serverTimestamp() }),
  answer: (id, answer) => updateDoc(agentDoc(uid, "agentQuestions", id), { answer, answeredAt: serverTimestamp() }),
  editMemory: (id, change) => updateDoc(agentDoc(uid, "coachMemory", id), { ...change, editedAt: serverTimestamp() }),
  deleteMemory: (id) => deleteDoc(agentDoc(uid, "coachMemory", id)),
});

// ACC-04: מוחקת הכול ובודקת שלא נשאר כלום. אם משהו נכשל נזרקת שגיאה, והחשבון נשאר.
export async function deleteAllData(uid) {
  for (const name of OWNED) {
    for (;;) {
      const { docs } = await getDocs(query(mine(uid, name), limit(300)));
      if (!docs.length) break;
      const batch = writeBatch(db);
      docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
}
