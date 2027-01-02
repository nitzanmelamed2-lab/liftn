// כל הקריאות והכתיבות ל-Firestore. ההרשאות עצמן נאכפות ב-firestore.rules.
import { pack, unpack } from "./activities/extras.js";
import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js";
import { db } from "./firebase.js";
import { OWNED } from "./owned.js";
import { MIN_BMI, bmi } from "./avatar/body.js";
import { clampCups, withStars } from "./nutrition/diary.js";
import { todayInIsrael } from "./workouts/log.js";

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
  return { goal: goal?.data(), weightKg: weight?.data().weightKg, weighedAt: weight?.data().createdAt?.toDate(), weightRef: weight?.ref };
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
  // SAF-02: במעבר ל"ללא יעדים" נמחקים גם יעדי הקלוריות
  if (profile.noTargets) for (const old of (await getDocs(mine(uid, "nutritionTargets"))).docs) batch.delete(old.ref);
  const newWeight = weightKg !== undefined && weightKg !== before.weightKg, weightRef = newWeight ? doc(mine(uid, "weights")) : before.weightRef;
  if (newWeight) batch.set(weightRef, { weightKg, ...now });
  // AVA-05: יעד מתחת לגבול ה-BMI מותר רק למי שכבר שם. השקילה מצורפת, והכללים משווים אליה
  const low = goal && bmi({ height: profile.heightCm, weight: goal.weightKg }) < MIN_BMI;
  if (goal && !same(goal, before.goal)) batch.set(doc(mine(uid, "goals")), { ...goal, ...(low && weightRef && { weightId: weightRef.id }), ...now });
  await batch.commit();
}

// כל השקילות, מהחדשה לישנה (PRG-02). נקראות רק במסך "התקדמות", ולא נשמרות בטלפון
export const WEIGHTS = 200, SUMMARIES = 12;
export const loadWeights = async (uid) => (await getDocs(query(mine(uid, "weights"), orderBy("createdAt", "desc"), limit(WEIGHTS)))).docs.map((d) => {
  const at = d.data().createdAt.toDate();
  return { weightKg: d.data().weightKg, at: at.getTime(), date: todayInIsrael(at) };
});
// סיכומי השבוע שנשמרו (PRG-04)
export const loadSummaries = async (uid) => (await getDocs(query(mine(uid, "weeklySummaries"), orderBy("weekFrom", "desc"), limit(SUMMARIES)))).docs.map((d) => d.data());

// שקילה חדשה היא מסמך חדש, גם אם המספר לא השתנה. שום דבר אחר לא משתנה
export async function saveWeight(uid, weightKg) {
  const ref = doc(mine(uid, "weights"));
  await setDoc(ref, { weightKg, createdAt: serverTimestamp() });
  return { id: ref.id, weightKg };
}

// ---- אימונים (WRK-01 עד WRK-09). המבנה: PRD 4.2. גם הסוכן קורא אותו ----
export const WORKOUTS = 60; // כמה אימונים נשמרים בטלפון, בשביל "בפעם הקודמת"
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
  loadWorkouts: async () => (await getDocs(query(mine(uid, "workouts"), orderBy("date", "desc"), limit(WORKOUTS)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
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

// ---- מה שנוסף ביד לשבוע (WRK-15). מסמך נפרד ליד התוכנית, ולכן בנייה מחדש לא מוחקת אותו ----
const extrasOf = ({ items = [], skipped = [] } = {}) => ({ items: items.map(unpack), skipped });
export const extrasRemote = (uid) => {
  const ref = doc(db, "users", uid, "trainingPlan", "extras");
  return {
    load: async () => extrasOf((await getDoc(ref)).data()),
    // הקריאה והכתיבה יחד, ולכן שני מכשירים לא דורסים זה את זה
    change: (change) => runTransaction(db, async (tx) => {
      const next = change(extrasOf((await tx.get(ref)).data()));
      tx.set(ref, { items: next.items.map(pack), skipped: next.skipped, updatedAt: serverTimestamp() });
      return next;
    }),
  };
};

// ---- פעילות שנרשמה ביד (WRK-07, WRK-13). בנפרד מהאימונים, ולכן לא משפיעה על סטים, עומסים או כאב ----
const MANY_ACTIVITIES = 300;
export const activityRemote = (uid) => ({
  load: async () => (await getDocs(query(mine(uid, "activityLog"), orderBy("date", "desc"), limit(MANY_ACTIVITIES)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
  save: (id, item) => setDoc(doc(db, "users", uid, "activityLog", id), { ...item, updatedAt: serverTimestamp() }),
  remove: (id) => deleteDoc(doc(db, "users", uid, "activityLog", id)),
});

// ---- צעדים או דקות הליכה, שהוקלדו ביד (WRK-14). מסמך לכל יום ----
const STEP_DAYS = 60;
export const stepsRemote = (uid) => ({
  load: async () => (await getDocs(query(mine(uid, "steps"), orderBy("date", "desc"), limit(STEP_DAYS)))).docs.map((d) => plain(d.data())),
  // changes: מה שהשתנה, null מוחק. base: מה שבתוקף, ונכתב רק אם הוא חסר בשרת
  save: (date, changes, base) => runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid, "steps", date), saved = plain((await tx.get(ref)).data() ?? {});
    const day = Object.fromEntries(Object.entries({ ...base, ...saved, ...changes }).filter(([name, x]) => name !== "date" && x !== null && x !== undefined));
    tx.set(ref, { ...day, date, updatedAt: serverTimestamp() });
    return day;
  }),
});

// ---- תזונה (NUT-01 עד NUT-04, NUT-17 עד NUT-19). המבנה: PRD 4.2 ----
const MANY_DAYS = 60, MANY_ITEMS = 1500, MANY_TARGETS = 100, MANY_MEALS = 200, MANY_OWN = 500;
const prefsOf = ({ kosher = false, vegetarian = false, favorites = [] } = {}) => ({ kosher, vegetarian, favorites });
// היעד בתוקף מהיום שבו נשמר, לפי השעון של השרת. לכן אי אפשר לשמור יעד לימים שעברו
const asTarget = ({ createdAt, ...target }) => ({ ...target, from: todayInIsrael(createdAt?.toDate() ?? new Date()) });
export const nutritionRemote = (uid) => ({
  loadItems: async (from) => (await getDocs(query(mine(uid, "foodLog"), where("date", ">=", from), orderBy("date", "desc"), limit(MANY_ITEMS)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
  saveItem: (id, item) => setDoc(doc(db, "users", uid, "foodLog", id), { ...item, updatedAt: serverTimestamp() }),
  deleteItem: (id) => deleteDoc(doc(db, "users", uid, "foodLog", id)),
  loadMeals: async () => (await getDocs(query(mine(uid, "savedMeals"), limit(MANY_MEALS)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
  saveMeal: (id, meal) => setDoc(doc(db, "users", uid, "savedMeals", id), { ...meal, updatedAt: serverTimestamp() }),
  deleteMeal: (id) => deleteDoc(doc(db, "users", uid, "savedMeals", id)),
  loadOwn: async () => (await getDocs(query(mine(uid, "ownFoods"), limit(MANY_OWN)))).docs.map((d) => ({ ...plain(d.data()), id: d.id })),
  saveOwn: (id, food) => setDoc(doc(db, "users", uid, "ownFoods", id), { ...food, updatedAt: serverTimestamp() }),
  deleteOwn: (id) => deleteDoc(doc(db, "users", uid, "ownFoods", id)),
  loadPrefs: async () => prefsOf((await getDoc(doc(db, "users", uid, "nutritionSettings", "main"))).data()),
  // set: העדפות שהשתנו. stars: { מזהה: true או false }. הקריאה והכתיבה יחד, ולכן שני מכשירים לא דורסים זה את זה
  savePrefs: ({ set = {}, stars = {} }) => runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid, "nutritionSettings", "main"), saved = prefsOf((await tx.get(ref)).data()), next = { ...saved, ...set, favorites: withStars(saved.favorites, stars) };
    tx.set(ref, { ...next, updatedAt: serverTimestamp() }, { merge: true });
    return next;
  }),
  loadDays: async () => (await getDocs(query(mine(uid, "nutritionDays"), orderBy("date", "desc"), limit(MANY_DAYS)))).docs.map((d) => plain(d.data())),
  // changed: המספר היומי שונה כאן. אחרת נשאר מה שכבר בשרת
  saveDay: (date, { delta, goal, changed }) => runTransaction(db, async (tx) => {
    const ref = doc(db, "users", uid, "nutritionDays", date), saved = (await tx.get(ref)).data();
    const keep = changed ? goal : saved?.goal ?? goal, day = { cups: clampCups((saved?.cups ?? 0) + delta), ...(keep !== undefined && { goal: keep }) };
    tx.set(ref, { ...day, date, updatedAt: serverTimestamp() });
    return day;
  }),
  loadTargets: async () => (await getDocs(query(mine(uid, "nutritionTargets"), orderBy("createdAt", "desc"), limit(MANY_TARGETS)))).docs.map((d) => asTarget(d.data())),
  loadWeight: async () => { const last = await latest(uid, "weights"); return last ? { id: last.id, weightKg: last.data().weightKg } : null; },
});
// יעד חדש הוא מסמך חדש. missing: רק נתונים שחסרו לנוסחה, ושאר הפרופיל לא משתנה (NUT-18)
export async function saveNutritionTarget(uid, { missing = {}, weight, target }) {
  const batch = writeBatch(db), now = serverTimestamp(), { weightKg, ...details } = missing;
  if (Object.keys(details).length) batch.update(profileRef(uid), { ...details, updatedAt: now });
  const weightRef = weightKg === undefined ? null : doc(mine(uid, "weights"));
  if (weightRef) batch.set(weightRef, { weightKg, createdAt: now });
  const latestWeight = weightRef ? { id: weightRef.id, weightKg } : weight, saved = { ...target, weightId: latestWeight.id };
  batch.set(doc(mine(uid, "nutritionTargets")), { ...saved, createdAt: now });
  await batch.commit();
  return { target: { ...saved, from: todayInIsrael() }, weight: latestWeight };
}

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
