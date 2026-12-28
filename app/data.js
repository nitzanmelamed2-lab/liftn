// כל הקריאות והכתיבות ל-Firestore. ההרשאות עצמן נאכפות ב-firestore.rules.
import {
  collection, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, updateDoc, writeBatch,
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
