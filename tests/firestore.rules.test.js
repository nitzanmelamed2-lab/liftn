// בדיקות ל-firestore.rules (SAF-14). רצות מול אמולטור מקומי, לא מול הפרויקט האמיתי.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch,
} from "firebase/firestore";

import { pack } from "../app/activities/extras.js";
import { TYPES, WITH_DISTANCE } from "../app/activities/types.js";
import { OWNED } from "../app/owned.js";
import { PAIN_AREAS } from "../app/workouts/log.js";
import { buildPlan } from "../app/workouts/plan.js";
import { RECIPES } from "../app/nutrition/recipes.js";
import { fromFood, fromRecipe } from "../app/nutrition/diary.js";
import { calculate, lowest, macros, maintenance, manual } from "../app/nutrition/target.js";

let env;
const PATH = "users/dana/connectionTest/latest";
const now = () => Math.floor(Date.now() / 1000);
// ברירת המחדל: נכנסה לפני שעה. למחיקה צריך להזין סיסמה מחדש.
const as = (uid, secondsAgo = 3600) => env.authenticatedContext(uid, { auth_time: now() - secondsAgo }).firestore();
const guest = () => env.unauthenticatedContext().firestore();
const valid = () => ({ checkedAt: serverTimestamp() });

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-liftn",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), PATH), { checkedAt: Timestamp.now() }));
});
after(() => env.cleanup());

test("משתמשת קוראת וכותבת את הנתונים שלה", async () => {
  await assertSucceeds(getDoc(doc(as("dana"), PATH)));
  await assertSucceeds(setDoc(doc(as("dana"), PATH), valid()));
  await assertSucceeds(setDoc(doc(as("noa"), "users/noa/connectionTest/latest"), valid()));
});

test("משתמשת אחרת לא קוראת, כותבת או מוחקת", async () => {
  await assertFails(getDoc(doc(as("noa"), PATH)));
  await assertFails(getDocs(collection(as("noa"), "users/dana/connectionTest")));
  await assertFails(setDoc(doc(as("noa"), PATH), valid()));
  await assertFails(deleteDoc(doc(as("noa"), PATH)));
});

test("אורחת לא קוראת ולא כותבת", async () => {
  await assertFails(getDoc(doc(guest(), PATH)));
  await assertFails(setDoc(doc(guest(), PATH), valid()));
});

test("אי אפשר לשלוף נתונים של כולם", async () => {
  await assertFails(getDocs(collection(as("dana"), "users")));
  await assertFails(getDocs(collectionGroup(as("dana"), "connectionTest")));
});

test("בבדיקת החיבור מותר רק שדה זמן מהשרת, במסמך אחד", async () => {
  await assertFails(setDoc(doc(as("dana"), PATH), { ...valid(), extra: "x" }));
  await assertFails(setDoc(doc(as("dana"), PATH), {}));
  await assertFails(setDoc(doc(as("dana"), PATH), { checkedAt: Timestamp.fromMillis(0) }));
  await assertFails(setDoc(doc(as("dana"), "users/dana/connectionTest/other"), valid()));
});

test("כל נתיב אחר חסום, גם לבעלת הנתונים", async () => {
  for (const path of ["users/dana", "users/dana/other/x", "testCalendars/test-calendar-1", "public/x"]) {
    await assertFails(getDoc(doc(as("dana"), path)));
    await assertFails(setDoc(doc(as("dana"), path), { a: 1 }));
  }
});

const PROPOSAL = "users/dana/proposals/p1";
const decide = (status) => ({ status, decidedAt: serverTimestamp() });
async function givenProposal(status = "pending", expiresInMs = 86_400_000) {
  await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), PROPOSAL), {
    status, summary: "הצעה", after: [{ weightKg: 40 }], expiresAt: Timestamp.fromMillis(Date.now() + expiresInMs),
  }));
}

test("המשתמשת קוראת, מאשרת או דוחה הצעה שלה", async () => {
  for (const status of ["approved", "rejected"]) {
    await givenProposal();
    await assertSucceeds(getDoc(doc(as("dana"), PROPOSAL)));
    await assertSucceeds(updateDoc(doc(as("dana"), PROPOSAL), decide(status)));
  }
});

test("אי אפשר לשנות את תוכן ההצעה, גם לא יחד עם אישור", async () => {
  await givenProposal();
  const mine = doc(as("dana"), PROPOSAL);
  await assertFails(updateDoc(mine, { summary: "אחר" }));
  await assertFails(updateDoc(mine, { ...decide("approved"), after: [{ weightKg: 90 }] }));
  await assertFails(updateDoc(mine, { ...decide("approved"), expiresAt: Timestamp.fromMillis(Date.now() + 9e9) }));
  await assertFails(updateDoc(mine, { ...decide("approved"), extra: 1 }));
  await assertFails(setDoc(mine, decide("approved")));
  await assertFails(deleteDoc(mine));
  await assertFails(setDoc(doc(as("dana"), "users/dana/proposals/mine"), { ...decide("approved") }));
});

test("רק אישור או דחייה, עם זמן מהשרת", async () => {
  await givenProposal();
  const mine = doc(as("dana"), PROPOSAL);
  for (const status of ["done", "failed", "expired", "pending", "x"]) await assertFails(updateDoc(mine, decide(status)));
  await assertFails(updateDoc(mine, { status: "approved" }));
  await assertFails(updateDoc(mine, { status: "approved", decidedAt: Timestamp.fromMillis(0) }));
});

test("הצעה שכבר הוחלטה או פגה לא מאושרת", async () => {
  for (const status of ["approved", "rejected", "expired", "done", "failed", "cancelled"]) {
    await givenProposal(status);
    await assertFails(updateDoc(doc(as("dana"), PROPOSAL), decide("approved")));
    await assertFails(updateDoc(doc(as("dana"), PROPOSAL), decide("rejected")));
  }
  await givenProposal("pending", -1000);
  await assertFails(updateDoc(doc(as("dana"), PROPOSAL), decide("approved")));
  await assertSucceeds(updateDoc(doc(as("dana"), PROPOSAL), decide("rejected")));
});

test("אחרת ואורחת לא קוראות ולא מאשרות", async () => {
  await givenProposal();
  for (const db of [as("noa"), guest()]) {
    await assertFails(getDoc(doc(db, PROPOSAL)));
    await assertFails(updateDoc(doc(db, PROPOSAL), decide("approved")));
    await assertFails(getDocs(collection(db, "users/dana/proposals")));
  }
});

test("AGT-12: ביטול רק אחרי אישור ולפני הכתיבה, ובלי דרך חזרה", async () => {
  const mine = () => doc(as("dana"), PROPOSAL), cancel = { status: "cancelled", cancelledAt: serverTimestamp() };
  for (const status of ["pending", "rejected", "expired", "done", "failed", "cancelled"]) { await givenProposal(status); await assertFails(updateDoc(mine(), cancel)); }
  await givenProposal("approved");
  await assertFails(updateDoc(doc(as("noa"), PROPOSAL), cancel));
  await assertFails(updateDoc(mine(), { status: "cancelled" }));
  await assertFails(updateDoc(mine(), { ...cancel, cancelledAt: Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(mine(), { ...cancel, after: [] }));
  await assertFails(updateDoc(mine(), { ...cancel, status: "pending" }));
  await assertSucceeds(updateDoc(mine(), cancel));
  await assertFails(updateDoc(mine(), decide("approved")));
  await givenProposal("approved");
  await seedMerge(PROPOSAL, { writeStartedAt: Timestamp.now() });
  await assertFails(updateDoc(mine(), cancel));
});

test("AGT-11: תשובה אחת לשאלה, בלי לשנות את השאלה", async () => {
  const path = "users/dana/agentQuestions/r1", mine = doc(as("dana"), path), reply = (answer = "בבוקר") => ({ answer, answeredAt: serverTimestamp() });
  await seed(path, { question: "מתי?", why: "x", createdAt: Timestamp.now() });
  await assertFails(updateDoc(doc(as("noa"), path), reply()));
  for (const wrong of [reply(""), reply("א".repeat(301)), reply(5), { answer: "x" }, { answer: "x", answeredAt: Timestamp.fromMillis(0) }, { ...reply(), question: "אחרת" }, { ...reply(), extra: 1 }]) await assertFails(updateDoc(mine, wrong));
  await assertSucceeds(updateDoc(mine, reply("א".repeat(300))));
  await assertFails(updateDoc(mine, reply("שוב")));
});

test("AGT-09: זיכרון: תיקון ומחיקה של הבעלים, בלי ליצור רשומה ובלי לשנות שדה אחר", async () => {
  const path = "users/dana/coachMemory/m1", mine = doc(as("dana"), path), edit = (more) => ({ editedAt: serverTimestamp(), ...more });
  await seed(path, { kind: "preference", text: "ערב", date: "2026-12-27", active: true, runId: "r" });
  await assertSucceeds(updateDoc(mine, edit({ text: "בוקר" })));
  await assertSucceeds(updateDoc(mine, edit({ active: false })));
  for (const wrong of [edit({ text: "" }), edit({ text: "א".repeat(301) }), edit({ active: "x" }), edit({ kind: "decision" }), edit({ date: "2020-01-01" }), edit({ extra: 1 }), { text: "x" }]) await assertFails(updateDoc(mine, wrong));
  await assertFails(setDoc(doc(as("dana"), "users/dana/coachMemory/new"), { kind: "preference", text: "x", date: "2026-12-27", active: true, editedAt: serverTimestamp() }));
  for (const db of [as("noa"), guest()]) { await assertFails(updateDoc(doc(db, path), edit({ text: "x" }))); await assertFails(deleteDoc(doc(db, path))); await assertFails(getDoc(doc(db, path))); }
  await assertSucceeds(deleteDoc(mine));
});

test("בקשה לסוכן: רק בחשבון בדיקה, אחת בכל פעם, וביטול רק כשהיא מחכה", async () => {
  const path = "users/dana/agentRequests/current", mine = doc(as("dana"), path), week = { kind: "week", status: "waiting", createdAt: serverTimestamp() }, edit = { ...week, kind: "edit", proposalId: "p1", sessions: [] };
  await assertFails(setDoc(mine, week)); // חשבון רגיל
  await assertFails(setDoc(doc(as("dana"), "users/dana/agentAccess/main"), { enabled: true }));
  await seed("users/dana/agentAccess/main", { enabled: false });
  await assertFails(setDoc(mine, week));
  await seed("users/dana/agentAccess/main", { enabled: true });
  await assertFails(setDoc(doc(as("noa"), path), week));
  await assertFails(setDoc(doc(as("dana"), "users/dana/agentRequests/second"), week));
  for (const wrong of [{ ...week, status: "running" }, { ...week, status: "done" }, { ...week, kind: "execute" }, { ...week, prompt: "x" }, { ...week, sessions: [] }, { ...edit, sessions: Array(8).fill({}) }, { ...edit, proposalId: 5 }, { kind: "edit", status: "waiting", proposalId: "p", createdAt: serverTimestamp() }, { ...week, createdAt: Timestamp.fromMillis(0) }]) await assertFails(setDoc(mine, wrong));
  await assertSucceeds(setDoc(mine, week));
  await assertFails(setDoc(mine, edit)); // כבר יש בקשה פתוחה
  const cancel = { status: "cancelled", cancelledAt: serverTimestamp() };
  await assertFails(updateDoc(mine, { ...cancel, kind: "edit" }));
  await assertSucceeds(updateDoc(mine, cancel));
  await assertSucceeds(setDoc(mine, edit));
  await seed(path, { kind: "week", status: "running", startedAt: Timestamp.now() });
  await assertFails(updateDoc(mine, cancel)); await assertFails(setDoc(mine, week));
  await seed(path, { kind: "week", status: "running", startedAt: Timestamp.fromMillis(Date.now() - 16 * 60_000) });
  await assertSucceeds(setDoc(mine, week));
});

test("מה שרק הסוכן כותב: הבעלים קוראת ולא כותבת", async () => {
  for (const path of ["users/dana/agentRuns/r1", "users/dana/agentQuestions/r1", "users/dana/agentAccess/main", "users/dana/weekPlans/2027-01-03"]) {
    await assertSucceeds(getDoc(doc(as("dana"), path)));
    await assertFails(setDoc(doc(as("dana"), path), { a: 1 }));
    await assertFails(getDoc(doc(as("noa"), path)));
  }
});

const save = (db, id, data) => setDoc(doc(db, `users/dana/profile/${id}`), { ...data, updatedAt: serverTimestamp() });
const SIGNUP = { age: 30, acceptedDemo: true, onboarded: false };
const FULL = {
  age: 30, acceptedDemo: true, onboarded: true, noTargets: false, pauseLoadChanges: false, nickname: "דנה", address: "f", sex: "f",
  heightCm: 165, fatPercent: 30, muscleKg: 21, goals: ["loss", "strength", "habit"], days: [0, 2, 4], activity: "low", workoutTypes: ["gym", "yoga"], gymDays: 2, gymFocus: "both", coach: "lia", hair: "braid", skin: "dark",
};
const NO_TARGETS = { age: 30, acceptedDemo: true, onboarded: true, noTargets: true, pauseLoadChanges: true, heightCm: 165, goals: ["strength", "habit"] };
const change = (changes) => Object.fromEntries(Object.entries({ ...FULL, ...changes }).filter(([, x]) => x !== undefined));
const seedMerge = (path, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data, { merge: true }));
const seed = (path, data) => env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), path), data));

test("פרופיל: נשמר ונקרא רק על ידי הבעלים", async () => {
  await assertSucceeds(save(as("dana"), "main", SIGNUP));
  await assertSucceeds(save(as("dana"), "main", FULL));
  await assertSucceeds(save(as("dana"), "main", NO_TARGETS));
  await assertSucceeds(getDoc(doc(as("dana"), "users/dana/profile/main")));
  await assertFails(save(as("dana"), "other", FULL));
  for (const db of [as("noa"), guest()]) {
    await assertFails(getDoc(doc(db, "users/dana/profile/main")));
    await assertFails(save(db, "main", FULL));
    await assertFails(deleteDoc(doc(db, "users/dana/profile/main")));
  }
});

test("פרופיל: גיל, אישור ההדגמה ותשובות הבטיחות חובה (SAF-03)", async () => {
  const db = as("dana");
  for (const changes of [{ age: 17 }, { age: undefined }, { age: "30" }, { age: 18.5 }, { acceptedDemo: false }, { acceptedDemo: undefined }, { noTargets: undefined }, { pauseLoadChanges: undefined }, { noTargets: "כן" }]) {
    await assertFails(save(db, "main", change(changes)));
  }
  await assertFails(save(db, "main", { ...SIGNUP, age: 17 }));
  await assertFails(setDoc(doc(db, "users/dana/profile/main"), { ...FULL, updatedAt: Timestamp.fromMillis(0) }));
});

test("פרופיל: אין שדה לסיבה רפואית, ואין ערכים מחוץ לרשימה (SAF-08)", async () => {
  const db = as("dana");
  for (const changes of [{ reason: "x" }, { pregnant: true }, { pain: "ברך" }, { goals: ["x"] }, { goals: ["הריון"] }, { goals: "loss" }, { goals: null }, { coach: "x" }, { days: [7] }, { days: [0, 1, 2, 3, 4, 5, 6, 0] }, { workoutTypes: ["x"] },
    { nickname: "א".repeat(21) }, { heightCm: 500 }, { heightCm: "165" }, { fatPercent: 90 }, { sex: "x" }, { address: "x" }, { activity: "x" }, { gymDays: 8 }, { gymFocus: "x" }, { hair: "x" }, { skin: "x" }]) {
    await assertFails(save(db, "main", change(changes)));
  }
});

test("מטרות: כמה יחד, בלי כפילויות, ומטרת משקל אחת לכל היותר (ONB-05)", async () => {
  const db = as("dana");
  for (const goals of [undefined, [], ["loss"], ["keep"], ["gain"], ["strength", "habit"], ["habit", "gain", "strength"]]) await assertSucceeds(save(db, "main", change({ goals })));
  for (const goals of [["loss", "keep"], ["loss", "gain"], ["keep", "gain", "habit"], ["loss", "loss"], ["strength", "strength"], ["loss", "x"], ["loss", 1], { 0: "loss" }]) {
    await assertFails(save(db, "main", change({ goals })));
  }
});

test("חשבון ישן עם goal אחד ממשיך לעבוד, ועובר לרשימה בשמירה (ONB-05)", async () => {
  const db = as("dana"), old = change({ goals: undefined, goal: "loss" });
  await assertSucceeds(save(db, "main", old)); // גם האתר הישן, עד שהחדש עולה
  await assertSucceeds(updateDoc(doc(db, "users/dana/profile/main"), { coach: "nitzan", updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, "users/dana/profile/main"), { goals: ["gain"], updatedAt: serverTimestamp() })); // שני השדות יחד
  await assertFails(save(db, "main", { ...old, goal: "x" }));
  await assertSucceeds(save(db, "main", change({ goals: ["loss"] })));
});

test("ללא יעדים: אין הרכב גוף, מטרת משקל, שקילה או יעד (SAF-02)", async () => {
  const db = as("dana");
  for (const extra of [{ goals: ["loss"] }, { goals: ["strength", "keep"] }, { goals: ["gain"] }, { goals: undefined, goal: "loss" }, { fatPercent: 30 }, { muscleKg: 20 }, { sex: "f" }]) await assertFails(save(db, "main", Object.fromEntries(Object.entries({ ...NO_TARGETS, ...extra }).filter(([, x]) => x !== undefined))));
  await save(db, "main", NO_TARGETS);
  await assertFails(setDoc(doc(db, "users/dana/goals/g1"), { weightKg: 60, createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, "users/dana/weights/w1"), { weightKg: 60, createdAt: serverTimestamp() }));
  // יעד מלפני השינוי אפשר למחוק
  await seed("users/dana/goals/old", { weightKg: 60 });
  await assertSucceeds(deleteDoc(doc(db, "users/dana/goals/old")));
});

test("יעד: רק בטווח בריא, ורק חדש (SAF-01, AVA-05)", async () => {
  const db = as("dana"), goal = (data, id = "g1") => setDoc(doc(db, `users/dana/goals/${id}`), { createdAt: serverTimestamp(), ...data });
  await assertFails(goal({ weightKg: 60 })); // עוד אין פרופיל
  await save(db, "main", FULL);
  await assertSucceeds(goal({ weightKg: 60, fatPercent: 25, muscleKg: 23 }));
  await assertFails(goal({ weightKg: 58 })); // שינוי של יעד קיים
  await assertSucceeds(goal({ weightKg: 49.1, fatPercent: 18 }, "g2")); // BMI 18.03
  for (const bad of [{ weightKg: 49 }, { weightKg: 60, fatPercent: 17.9 }, { weightKg: 60, fatPercent: 60, muscleKg: 30 }, { weightKg: 60, note: "x" }, { fatPercent: 25 }, { weightKg: "60" }, { weightKg: 60, createdAt: Timestamp.fromMillis(0) }]) {
    await assertFails(goal(bad, "bad"));
  }
  await save(db, "main", change({ sex: "m" }));
  await assertFails(goal({ weightKg: 60, fatPercent: 25 }, "g3"));
  await assertSucceeds(goal({ weightKg: 60 }, "g3"));
  await save(db, "main", change({ heightCm: undefined }));
  await assertFails(goal({ weightKg: 60 }, "g4"));
  for (const other of [as("noa"), guest()]) {
    await assertFails(getDocs(collection(other, "users/dana/goals")));
    await assertFails(deleteDoc(doc(other, "users/dana/goals/g1")));
  }
});

test("מי שכבר מתחת לגבול: היעד יכול להישאר או לעלות, ולא לרדת (AVA-05)", async () => {
  const db = as("dana"); let n = 0;
  const goal = (data) => setDoc(doc(db, `users/dana/goals/low${++n}`), { createdAt: serverTimestamp(), ...data });
  await save(db, "main", change({ fatPercent: 15, muscleKg: undefined }));
  await setDoc(doc(db, "users/dana/weights/w1"), { weightKg: 47, createdAt: serverTimestamp() }); // BMI 17.3
  await seed("users/noa/weights/w9", { weightKg: 40 });
  for (const good of [{ weightKg: 47 }, { weightKg: 48, fatPercent: 15 }, { weightKg: 47, fatPercent: 16 }]) await assertSucceeds(goal({ ...good, weightId: "w1" }));
  await assertSucceeds(goal({ weightKg: 60, fatPercent: 15 }));   // מעל גבול המשקל לא צריך שקילה
  for (const bad of [{ weightKg: 46.9, weightId: "w1" }, { weightKg: 47, fatPercent: 14.9, weightId: "w1" }, { weightKg: 47 },
    { weightKg: 47, weightId: "none" }, { weightKg: 47, weightId: 1 }, { weightKg: 47, weightId: "" }, { weightKg: 47, weightId: "../../noa/weights/w9" }]) await assertFails(goal(bad));
  // בלי אחוז שומן של היום חל הגבול הרגיל
  await save(db, "main", change({ fatPercent: undefined, muscleKg: undefined }));
  await assertFails(goal({ weightKg: 60, fatPercent: 17 }));
  // שקילה ויעד באותה שמירה
  const batch = writeBatch(db);
  batch.set(doc(db, "users/dana/weights/w2"), { weightKg: 46, createdAt: serverTimestamp() });
  batch.set(doc(db, "users/dana/goals/both"), { weightKg: 46, weightId: "w2", createdAt: serverTimestamp() });
  await assertSucceeds(batch.commit());
});

test("הפרופיל, היעד והשקילה נשמרים יחד", async () => {
  const write = (profile) => {
    const db = as("dana"), batch = writeBatch(db);
    batch.set(doc(db, "users/dana/profile/main"), { ...profile, updatedAt: serverTimestamp() });
    batch.set(doc(db, "users/dana/goals/g1"), { weightKg: 60, createdAt: serverTimestamp() });
    batch.set(doc(db, "users/dana/weights/w1"), { weightKg: 65, createdAt: serverTimestamp() });
    return batch.commit();
  };
  await assertFails(write(NO_TARGETS));
  await assertSucceeds(write(FULL));
  await assertFails(getDocs(collection(as("noa"), "users/dana/weights")));
  await assertFails(setDoc(doc(as("dana"), "users/dana/weights/w1"), { weightKg: 66, createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as("noa"), "users/dana/weights/w2"), { weightKg: 66, createdAt: serverTimestamp() }));
});

test("זיכרון המאמן: הבעלים קוראת, ולא כותבת", async () => {
  const path = "users/dana/coachMemory/m1";
  await seed(path, { a: 1 });
  await assertSucceeds(getDoc(doc(as("dana"), path)));
  await assertFails(setDoc(doc(as("dana"), path), { a: 2 }));
  await assertFails(setDoc(doc(as("dana"), `${path}-new`), { a: 2 }));
  for (const db of [as("noa"), guest()]) await assertFails(getDoc(doc(db, path)));
});

test("סיכום השבוע: הבעלים קוראת, ורק האוטומציה כותבת (AUT-01)", async () => {
  const path = "users/dana/weeklySummaries/2026-12-27";
  await seed(path, { done: 1 });
  await assertSucceeds(getDoc(doc(as("dana"), path)));
  await assertFails(setDoc(doc(as("dana"), path), { done: 2 }));
  await assertFails(setDoc(doc(as("dana"), "users/dana/weeklySummaries/2027-01-03"), { done: 2 }));
  await assertFails(deleteDoc(doc(as("dana"), path)));
  for (const db of [as("noa"), guest()]) { await assertFails(getDoc(doc(db, path))); await assertFails(setDoc(doc(db, path), { done: 2 })); }
});

// ---- אימונים ----
const { plan: PLAN } = buildPlan({ days: [0, 1, 2, 3, 4, 5, 6], workoutTypes: ["gym"], gymDays: 7, goals: ["strength"], noTargets: false, pauseLoadChanges: false }, { experience: "some", since: "2027-01-01" });
const PLAN_PATH = "users/dana/trainingPlan/current";
const savePlan = (db, changes, path = PLAN_PATH) => setDoc(doc(db, path), { ...PLAN, updatedAt: serverTimestamp(), ...changes });

test("תוכנית: הבעלים שומרת תוכנית מהאפליקציה, ורק במבנה הזה (WRK-01)", async () => {
  const db = as("dana"), [first] = PLAN.sessions, sessions = (extra, at = 6) => ({ sessions: PLAN.sessions.map((s, i) => (i === at ? { ...s, ...extra } : s)) });
  assert.equal(PLAN.sessions.length, 7);
  await assertSucceeds(savePlan(db));
  await assertSucceeds(updateDoc(doc(db, PLAN_PATH), { sessions: [first], updatedAt: serverTimestamp() }));
  await assertSucceeds(savePlan(db, { sessions: [] }));
  await assertSucceeds(getDoc(doc(db, PLAN_PATH)));
  for (const changes of [{ note: "x" }, { updatedAt: Timestamp.fromMillis(0) }, { sessions: [...PLAN.sessions, first] }, { sessions: "x" }, { name: "א".repeat(61) }, { activities: Array(8).fill({}) }, { basis: { reason: "x" } },
    ...[0, 1, 2, 3, 4, 5, 6].map((at) => sessions({ note: "x" }, at)), sessions({ weekday: 7 }), sessions({ minutes: 500 }), sessions({ exercises: [] }), sessions({ exercises: Array(13).fill({}) }), sessions({ sessionId: "x".repeat(41) })]) {
    await assertFails(savePlan(db, changes));
  }
  await assertFails(savePlan(db, {}, "users/dana/trainingPlan/other"));
  for (const other of [as("noa"), guest()]) {
    await assertFails(getDoc(doc(other, PLAN_PATH)));
    await assertFails(savePlan(other));
  }
});

test("מה שנוסף ביד לשבוע: מסמך נפרד, ורק במבנה הזה. התוכנית לא משתנה (WRK-15)", async () => {
  const db = as("dana"), path = "users/dana/trainingPlan/extras", full = Array.from({ length: 14 }, (_, i) => pack({ id: `x${i}`.padEnd(16, "a"), type: "other", weekday: 6, label: "א".repeat(40) }));
  const save = (more, to = db, at = path) => setDoc(doc(to, at), { items: ["xabc123|studio-trx|2"], skipped: [], updatedAt: serverTimestamp(), ...more });
  await assertSucceeds(savePlan(db)); await assertSucceeds(save());
  for (const type of TYPES) await assertSucceeds(save({ items: [pack({ id: "x1", type, weekday: 0, label: "ריקוד | סלסה" })] }));
  await assertSucceeds(save({ items: full, skipped: ["yoga", "home-pilates", "machines"] })); await assertSucceeds(save({ items: [] }));
  await assertSucceeds(getDoc(doc(db, path))); assert.equal((await getDoc(doc(db, PLAN_PATH))).data().sessions.length, 7);
  for (const bad of ["x1|gym|2", "x1|toString|2", "x1|run|7", "x1|run|-1", "x1|run|1.5", "x1|run|", "x1|run", "abc|run|2", "x|run|2", "x/../a|run|2", `x${"a".repeat(16)}|run|2`, "x1|run|2|שם", "x1|other|2", "x1|other|2|", `x1|other|2|${"א".repeat(41)}`, "", " x1|run|2", "x1|run|2\nx2|run|3", 5, null, { id: "x1", type: "run", weekday: 2 }]) {
    for (const at of [0, 13]) await assertFails(save({ items: full.map((x, i) => (i === at ? bad : x)) }), JSON.stringify(bad));
  }
  for (const bad of [{ items: [...full, "x1|run|2"] }, { items: "x1|run|2" }, { skipped: ["gym"] }, { skipped: ["yoga", "yoga", "yoga", "yoga"] }, { skipped: "yoga" }, { note: "x" }, { updatedAt: Timestamp.fromMillis(0) }]) await assertFails(save(bad), JSON.stringify(bad));
  await assertFails(save({}, db, PLAN_PATH)); await assertFails(savePlan(db, {}, path)); // כל מסמך והמבנה שלו
  for (const other of [as("noa"), guest()]) { await assertFails(getDoc(doc(other, path))); await assertFails(save({}, other)); }
  await assertFails(deleteDoc(doc(db, path))); await assertSucceeds(deleteDoc(doc(as("dana", 10), path)));
});

const WORKOUT = "users/dana/workouts/w1";
const workout = (changes) => ({
  date: "2027-01-10", sessionId: "full-a", name: "כל הגוף, דגש על סקוואט", status: "in_progress", startedAt: 1799500000000,
  exercises: [{ exerciseId: "goblet-squat", name: "סקוואט גביע", sets: [{ reps: 10, weightKg: 12.5 }], target: { sets: 3, reps: 10, restSec: 90 } }], pain: [], updatedAt: serverTimestamp(), ...changes,
});
test("אימון: הבעלים שומרת ומעדכנת, ורק במבנה הזה (WRK-03)", async () => {
  const db = as("dana"), ref = doc(db, WORKOUT);
  await assertSucceeds(setDoc(ref, workout()));
  await assertSucceeds(setDoc(ref, workout({ status: "done" })));
  await assertSucceeds(setDoc(doc(db, "users/dana/workouts/w2"), workout({ status: "missed", exercises: [] })));
  for (const [index, changes] of [{ note: "x" }, { status: "x" }, { date: "10.1.2027" }, { exercises: Array(21).fill({}) }, { exercises: "x" }, { name: "א".repeat(61) }, { updatedAt: Timestamp.fromMillis(0) }, { startedAt: "x" }, { sessionId: "x".repeat(41) }].entries()) {
    await assertFails(setDoc(doc(db, `users/dana/workouts/bad${index}`), workout(changes)));
    await assertFails(setDoc(ref, workout(changes)));
  }
  await assertFails(setDoc(ref, workout({ date: "2026-01-10" })));
  await assertFails(setDoc(ref, workout({ sessionId: "full-b" })));
  await assertFails(deleteDoc(ref)); // מחיקה רק עם החשבון
  for (const other of [as("noa"), guest()]) {
    await assertFails(getDoc(doc(other, WORKOUT)));
    await assertFails(setDoc(doc(other, WORKOUT), workout()));
    await assertFails(setDoc(doc(other, "users/dana/workouts/new"), workout()));
    await assertFails(getDocs(collection(other, "users/dana/workouts")));
  }
});

test("כאב: רק אזור מהרשימה, בלי טקסט חופשי, ואי אפשר להסיר דיווח (WRK-09, SAF-05, SAF-08)", async () => {
  const db = as("dana"), ref = doc(db, WORKOUT), knee = { area: "knee", exerciseId: "goblet-squat" }, back = { area: "back" };
  for (const pain of [[{ area: "x" }], [{ area: "knee", note: "x" }], [{ exerciseId: "x" }], "knee", [knee, back, { area: "hip", diagnosis: "x" }], Array.from({ length: 11 }, () => back)]) await assertFails(setDoc(ref, workout({ pain })));
  await assertSucceeds(setDoc(ref, workout({ pain: [knee] })));
  await assertSucceeds(setDoc(ref, workout({ pain: [knee, back] })));
  await assertFails(setDoc(ref, workout({ pain: [knee, back, { area: "hip", note: "x" }] })));
  for (const pain of [[], [back], [{ area: "ankle" }, back]]) await assertFails(setDoc(ref, workout({ pain })));
  await assertFails(updateDoc(ref, { pain: [], updatedAt: serverTimestamp() }));
  // דיווח של הסוכן מנתוני הבדיקה, עם הערה, נשאר כמו שהוא
  const seeded = { area: "knee", exerciseId: "squat", note: "הערה" };
  await seed("users/dana/workouts/seeded", { ...workout({ pain: [seeded] }), startedAt: 1, updatedAt: Timestamp.now() });
  await assertSucceeds(setDoc(doc(db, "users/dana/workouts/seeded"), workout({ pain: [seeded, back] })));
  await assertFails(setDoc(doc(db, "users/dana/workouts/seeded"), workout({ pain: [{ ...seeded, note: "אחר" }] })));
  // עד 10 דיווחים באימון, גם כשהם מתווספים אחד אחד
  const ten = Array.from({ length: 10 }, (_, i) => ({ area: "knee", exerciseId: `x${i}` }));
  await seed("users/dana/workouts/full", { ...workout({ pain: ten }), updatedAt: Timestamp.now() });
  await assertFails(setDoc(doc(db, "users/dana/workouts/full"), workout({ pain: [...ten, back] })));
  // כל שמונת האזורים יחד
  await assertSucceeds(setDoc(doc(db, "users/dana/workouts/all"), workout({ pain: Object.keys(PAIN_AREAS).map((area) => ({ area })) })));
});

// ---- תזונה ----
const eater = (more) => ({ age: 30, acceptedDemo: true, onboarded: true, noTargets: false, pauseLoadChanges: false, sex: "f", heightCm: 165, activity: "low", goals: ["loss"], days: [0], workoutTypes: ["gym"], ...more });
async function person(d, weightKg) {
  const { weightKg: _, ...profile } = d;
  await seed("users/dana/profile/main", { ...profile, updatedAt: Timestamp.now() });
  await seed("users/dana/weights/w1", { weightKg, createdAt: Timestamp.now() });
}
let targetCount = 0;
const saveTarget = ({ kcal, protein, fat, carbs }, more = {}, uid = "dana") => setDoc(doc(as(uid), `users/dana/nutritionTargets/t${++targetCount}`), { source: "calculated", kcal, protein, fat, carbs, weightId: "w1", createdAt: serverTimestamp(), ...more });
const withMacros = (kcal, d) => ({ kcal, ...macros(kcal, d) });

test("יעד מחושב: מה שהאפליקציה מחשבת נשמר, ועשר קלוריות פחות נחסמות (SAF-01, NUT-17)", async () => {
  for (const [more, weightKg] of [[{}, 65], [{}, 80], [{ age: 60, heightCm: 150 }, 60], [{ goals: ["gain"], activity: "medium" }, 65], [{ age: 25, heightCm: 170 }, 52], [{ sex: "m", age: 35, heightCm: 178, activity: "high" }, 85], [{ days: [] }, 50], [{ sex: "m", heightCm: 230 }, 300], [{ heightCm: 120 }, 30], [{ age: 78 }, 120]]) {
    const d = eater({ ...more, weightKg });
    await person(d, weightKg);
    const { kcal, protein, fat, carbs } = calculate(d);
    await assertSucceeds(saveTarget({ kcal, protein, fat, carbs }));
    if (!d.goals.includes("gain")) await assertFails(saveTarget(withMacros(kcal - 10, d)));
  }
});

test("יעד ידני: אותו גבול כמו באפליקציה (SAF-01)", async () => {
  for (const [more, weightKg] of [[{}, 65], [{}, 80], [{ age: 25, heightCm: 170 }, 52], [{ sex: "m" }, 90], [{ sex: "m", age: 60 }, 60], [{ age: 85 }, 60]]) {
    const d = eater({ ...more, weightKg }), { kcal: min } = lowest(d);
    await person(d, weightKg);
    const { target } = manual(min, d);
    await assertSucceeds(saveTarget(target, { source: "manual" }));
    const limit = Math.max(d.sex === "f" ? 1200 : 1500, weightKg / (d.heightCm / 100) ** 2 < 18.5 ? maintenance(d) : weightKg / (d.heightCm / 100) ** 2 < 25 ? maintenance(d) * .9 : 0);
    await assertFails(saveTarget(withMacros(Math.ceil(limit) - 1, d), { source: "manual" }));
    await assertFails(saveTarget(withMacros(800, d), { source: "manual" }));
  }
});

test("יעד: מעל גיל 78 רק ידני, ב״ללא יעדים״ בכלל לא, ובלי נתון חסר (SAF-01, SAF-02)", async () => {
  const d = eater({ age: 79, weightKg: 65 }), good = withMacros(2300, d);
  await person(d, 65); await assertFails(saveTarget(good)); await assertSucceeds(saveTarget(good, { source: "manual" }));
  await seed("users/dana/profile/main", { age: 30, acceptedDemo: true, onboarded: true, noTargets: true, pauseLoadChanges: false, heightCm: 165, activity: "low" });
  for (const source of ["calculated", "manual"]) await assertFails(saveTarget(good, { source }));
  for (const missing of ["sex", "heightCm", "activity", "noTargets"]) { const { [missing]: _, ...rest } = eater(); await seed("users/dana/profile/main", rest); await assertFails(saveTarget(good)); }
  await person(eater(), 65); await assertSucceeds(saveTarget(good));
  await assertFails(saveTarget(good, { weightId: "w9" })); await assertFails(saveTarget(good, { weightId: "../goals/g" }));
});

test("יעד: מבנה סגור, יחסים בטווח, בלי שינוי של יעד קודם ובלי אחרים (NUT-17)", async () => {
  await person(eater(), 65);
  const good = withMacros(2100, eater({ weightKg: 65 }));
  await assertSucceeds(saveTarget(good));
  for (const bad of [{ source: "agent" }, { extra: 1 }, { createdAt: Timestamp.fromMillis(0) }, { kcal: "2100" }, { kcal: 2100.5 }, { kcal: 10001 }, { protein: 0 }, { protein: 250 }, { fat: 10 }, { carbs: 20 }, { fat: -50 }]) await assertFails(saveTarget({ ...good, ...bad }, bad));
  await assertFails(saveTarget(good, {}, "noa"));
  const [first] = (await getDocs(collection(as("dana"), "users/dana/nutritionTargets"))).docs;
  await assertFails(updateDoc(doc(as("dana"), first.ref.path), { kcal: 2200 })); await assertFails(getDoc(doc(as("noa"), first.ref.path)));
  await assertFails(deleteDoc(doc(as("noa"), first.ref.path))); await assertSucceeds(deleteDoc(doc(as("dana"), first.ref.path)));
});

const eaten = (more) => ({ ...fromFood({ code: "15", name: "חלב", kcal: 60, protein: 3.3, fat: 3, carbs: 4.7, fiber: null }), amount: 100, date: "2026-12-30", meal: "lunch", status: "eaten", note: "", createdAt: Date.now(), updatedAt: serverTimestamp(), ...more });
const LOG = "users/dana/foodLog/a1";
test("יומן: הבעלים מוסיפה, משנה ומוחקת, ורק במבנה הזה (NUT-02 עד NUT-04)", async () => {
  await person(eater(), 65);
  const db = as("dana"), ref = doc(db, LOG);
  await assertSucceeds(setDoc(ref, eaten())); await assertSucceeds(setDoc(ref, eaten({ status: "planned", amount: 0.5, meal: "snack", note: "בלי סוכר" })));
  await assertFails(setDoc(ref, eaten({ date: "2026-12-31" }))); // פריט לא עובר ליום אחר
  for (const bad of [{ status: "x" }, { meal: "brunch" }, { amount: 0 }, { amount: 6000 }, { amount: "1" }, { note: "x".repeat(201) }, { name: "" }, { name: "x".repeat(201) }, { unit: 1 }, { per: { kcal: -1 } }, { per: { kcal: 6000 } }, { per: { bmi: 1 } }, { per: "x" }, { kind: "photo" }, { date: "30.12" }, { extra: 1 }, { updatedAt: Timestamp.fromMillis(0) }]) await assertFails(setDoc(doc(db, "users/dana/foodLog/bad"), eaten(bad)), JSON.stringify(bad));
  for (const other of [as("noa"), guest()]) { await assertFails(getDoc(doc(other, LOG))); await assertFails(setDoc(doc(other, LOG), eaten())); await assertFails(deleteDoc(doc(other, LOG))); }
  await assertSucceeds(deleteDoc(ref));
  for (const [i, recipe] of RECIPES.entries()) if (i % 10 === 0) await assertSucceeds(setDoc(doc(db, `users/dana/foodLog/r${i}`), eaten({ ...fromRecipe(recipe), amount: 2 })));
});

test("״ללא יעדים״: אין יומן, ארוחות שמורות או מוצרים אישיים, ויש מים (SAF-02)", async () => {
  await seed("users/dana/profile/main", { age: 30, acceptedDemo: true, onboarded: true, noTargets: true, pauseLoadChanges: false });
  const db = as("dana"), part = { kind: "own", name: "x", unit: "מנה", amount: 1, per: { kcal: 5 } }, now = { updatedAt: serverTimestamp() };
  await assertFails(setDoc(doc(db, LOG), eaten()));
  await assertFails(setDoc(doc(db, "users/dana/savedMeals/m"), { name: "x", items: [part], ...now }));
  await assertFails(setDoc(doc(db, "users/dana/ownFoods/f"), { name: "x", unit: "מנה", per: {}, ...now }));
  await assertSucceeds(setDoc(doc(db, "users/dana/nutritionDays/2026-12-30"), { date: "2026-12-30", cups: 3, ...now }));
});

test("מים: יום אחד בכל מסמך, ורק במספרים סבירים", async () => {
  const db = as("dana"), ref = doc(db, "users/dana/nutritionDays/2026-12-30"), day = (more) => ({ date: "2026-12-30", cups: 3, updatedAt: serverTimestamp(), ...more });
  await assertSucceeds(setDoc(ref, day())); await assertSucceeds(setDoc(ref, day({ cups: 0, goal: 10 }))); await assertSucceeds(setDoc(ref, day({ goal: 0 })));
  for (const bad of [{ cups: -1 }, { cups: 41 }, { cups: 1.5 }, { goal: 21 }, { goal: -1 }, { goal: "8" }, { date: "2026-12-29" }, { note: "x" }]) await assertFails(setDoc(ref, day(bad)));
  await assertFails(setDoc(doc(db, "users/dana/nutritionDays/x"), day({ date: "x" })));
  for (const other of [as("noa"), guest()]) { await assertFails(getDoc(doc(other, ref.path))); await assertFails(setDoc(doc(other, ref.path), day())); }
});

test("ארוחות שמורות, מוצרים אישיים והעדפות: מבנה סגור וגודל מוגבל (NUT-08, NUT-09)", async () => {
  await person(eater(), 65);
  const db = as("dana"), now = { updatedAt: serverTimestamp() }, part = { kind: "food", ref: "15", name: "חלב", unit: "כוס (240 גרם)", amount: 1.5, per: { kcal: 144, protein: 7.92, fat: 7.2, carbs: 11.28, fiber: 0 } };
  const meal = (items, more) => setDoc(doc(db, "users/dana/savedMeals/m"), { name: "הבוקר שלי", items, ...now, ...more });
  await assertSucceeds(meal(Array(12).fill(part)));
  await assertFails(meal(Array(13).fill(part))); await assertFails(meal([])); await assertFails(meal([part], { name: "" })); await assertFails(meal([part], { extra: 1 }));
  for (let i = 0; i < 12; i++) await assertFails(meal(Array.from({ length: 12 }, (_, at) => (at === i ? { ...part, amount: -1 } : part))));
  await assertFails(meal([{ ...part, status: "eaten" }]));
  const food = (more) => setDoc(doc(db, "users/dana/ownFoods/f"), { name: "עוגה של סבתא", unit: "פרוסה", per: { kcal: 300 }, ...now, ...more });
  await assertSucceeds(food()); for (const bad of [{ name: "" }, { name: "x".repeat(61) }, { unit: "" }, { per: { kcal: "1" } }, { extra: 1 }]) await assertFails(food(bad));
  const settings = (more, id = "main") => setDoc(doc(db, `users/dana/nutritionSettings/${id}`), { favorites: ["food:15"], recent: ["recipe:own-01"], vegetarian: true, kosher: false, ...now, ...more });
  await assertSucceeds(settings()); await assertFails(settings({}, "other"));
  for (const bad of [{ favorites: Array(101).fill("a") }, { favorites: ["x".repeat(6001)] }, { recent: "x" }, { kosher: "כן" }, { extra: 1 }]) await assertFails(settings(bad));
  for (const path of ["savedMeals/m", "ownFoods/f", "nutritionSettings/main"]) { await assertFails(getDoc(doc(as("noa"), `users/dana/${path}`))); await assertFails(deleteDoc(doc(as("noa"), `users/dana/${path}`))); await assertSucceeds(deleteDoc(doc(db, `users/dana/${path}`))); }
});

test("הנתון שחסר, השקילה והיעד נשמרים יחד (NUT-17)", async () => {
  const { sex, activity, ...rest } = eater(); await seed("users/dana/profile/main", { ...rest, updatedAt: Timestamp.now() });
  const db = as("dana"), save = (kcal) => { const batch = writeBatch(db), time = serverTimestamp(); batch.update(doc(db, "users/dana/profile/main"), { sex, activity, updatedAt: time }); batch.set(doc(db, "users/dana/weights/new"), { weightKg: 65, createdAt: time }); batch.set(doc(db, "users/dana/nutritionTargets/first"), { source: "calculated", ...withMacros(kcal, eater({ weightKg: 65 })), weightId: "new", createdAt: time }); return batch.commit(); };
  await assertFails(save(1800)); await assertSucceeds(save(2100));
});

// ---- פעילות שנרשמה ביד (WRK-07, WRK-13) ----
const dayInIsrael = (days = 0) => new Date(Date.now() + days * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Jerusalem" });
const activity = (more) => { const a = { type: "home-yoga", date: dayInIsrael(), minutes: 30, effort: "easy", createdAt: Date.now(), updatedAt: serverTimestamp(), ...more }; for (const key in a) if (a[key] === undefined) delete a[key]; return a; };

test("פעילות: כל סוג נשמר, גם ב״ללא יעדים״, ורק לבעלת הנתונים (WRK-13)", async () => {
  await seed("users/dana/profile/main", { noTargets: true });
  const db = as("dana"), path = "users/dana/activityLog/a1";
  for (const type of TYPES) await assertSucceeds(setDoc(doc(db, `users/dana/activityLog/${type}`), activity({ type, ...(type === "other" && { label: "ריקוד" }) })));
  for (const type of WITH_DISTANCE) await assertSucceeds(setDoc(doc(db, `users/dana/activityLog/km-${type}`), activity({ type, distanceKm: 3.5 })));
  for (const [i, more] of [{ minutes: 1 }, { minutes: 600 }, { date: dayInIsrael(-30) }, { date: dayInIsrael(-60) }].entries()) await assertSucceeds(setDoc(doc(db, `users/dana/activityLog/ok${i}`), activity(more)));
  await assertSucceeds(setDoc(doc(db, path), activity()));
  for (const other of [as("noa"), guest()]) { await assertFails(getDoc(doc(other, path))); await assertFails(getDocs(collection(other, "users/dana/activityLog"))); await assertFails(setDoc(doc(other, path), activity())); await assertFails(deleteDoc(doc(other, path))); }
  await assertSucceeds(getDocs(collection(db, "users/dana/activityLog"))); await assertSucceeds(deleteDoc(doc(db, path)));
});

test("פעילות: מה שנדחה, כולל מזהה סרטון ותאריך עתידי (WRK-13)", async () => {
  const db = as("dana"), bad = [{ videoId: "abc" }, { kcal: 200 }, { pain: [] }, { type: "gym" }, { type: undefined }, { effort: "max" }, { effort: undefined }, { minutes: 0 }, { minutes: 601 }, { minutes: 1.5 }, { minutes: "30" }, { distanceKm: 3 },
    { type: "walk", distanceKm: 0 }, { type: "walk", distanceKm: 301 }, { type: "walk", distanceKm: "3" }, { type: "other" }, { type: "other", label: "" }, { type: "other", label: "x".repeat(41) }, { label: "x" },
    { date: dayInIsrael(2) }, { date: dayInIsrael(-63) }, { date: "2026-02-30" }, { date: "2026-13-01" }, { date: "30.12.2026" }, { date: undefined }, { createdAt: "x" }, { updatedAt: Timestamp.fromMillis(0) }];
  for (const more of bad) await assertFails(setDoc(doc(db, "users/dana/activityLog/bad"), activity(more)), JSON.stringify(more));
  await assertFails(setDoc(doc(db, `users/dana/activityLog/${"x".repeat(41)}`), activity()));
});

test("פעילות ישנה: אפשר לתקן בלי לשנות תאריך, ולמחוק (WRK-13)", async () => {
  const path = "users/dana/activityLog/old", old = "2026-01-05", db = as("dana");
  await seed(path, activity({ date: old, updatedAt: Timestamp.fromMillis(0) }));
  await assertSucceeds(setDoc(doc(db, path), activity({ date: old, minutes: 45 })));
  await assertFails(setDoc(doc(db, path), activity({ date: "2026-01-06" }))); await assertFails(setDoc(doc(db, path), activity({ date: old, minutes: 0 })));
  await assertSucceeds(setDoc(doc(db, path), activity())); await assertSucceeds(deleteDoc(doc(db, path)));
});

test("צעדים: רק מספרים סבירים, יום אחד לכל מסמך, ורק הבעלים (WRK-14)", async () => {
  const db = as("dana"), D = "2026-12-30", ref = doc(db, `users/dana/steps/${D}`), day = (more) => ({ date: D, steps: 6500, updatedAt: serverTimestamp(), ...more });
  await seed("users/dana/profile/main", eater());
  for (const more of [{}, { steps: 0 }, { steps: 100000 }, { steps: 1, minutes: 1440, unit: "minutes" }, { stepsGoal: 7000, minutesGoal: 30, unit: "steps" }, { stepsGoal: 0, minutesGoal: 0 }, { stepsGoal: 1000, minutesGoal: 5 }, { stepsGoal: 30000, minutesGoal: 300 }]) await assertSucceeds(setDoc(ref, day(more)));
  await assertSucceeds(setDoc(ref, { date: D, updatedAt: serverTimestamp() })); await assertSucceeds(getDocs(collection(db, "users/dana/steps")));
  for (const more of [{ steps: -1 }, { steps: 100001 }, { steps: 1.5 }, { steps: "6500" }, { minutes: 1441 }, { minutes: -1 }, { unit: "km" }, { stepsGoal: 999 }, { stepsGoal: 30001 }, { stepsGoal: 7000.5 }, { minutesGoal: 4 }, { minutesGoal: 301 }, { kcal: 200 }, { date: "2026-12-29" }, { updatedAt: Timestamp.fromMillis(0) }]) await assertFails(setDoc(ref, day(more)), JSON.stringify(more));
  await assertFails(setDoc(doc(db, "users/dana/steps/x"), day({ date: "x" }))); await assertFails(deleteDoc(ref)); // מחיקה רק עם החשבון
  for (const other of [as("noa"), guest()]) { const theirs = doc(other, ref.path); await assertFails(getDoc(theirs)); await assertFails(getDocs(collection(other, "users/dana/steps"))); await assertFails(setDoc(theirs, day())); }
});

test("צעדים: ב״ללא יעדים״ אפשר לרשום, ויעד חדש נחסם (SAF-02)", async () => {
  const db = as("dana"), at = (d) => doc(db, `users/dana/steps/${d}`), now = { updatedAt: serverTimestamp() };
  await seed("users/dana/steps/2026-12-29", { date: "2026-12-29", steps: 10, stepsGoal: 8000, updatedAt: Timestamp.now() });
  for (const noTargets of [true, undefined]) {
    await seed("users/dana/profile/main", eater({ noTargets: noTargets ?? null }));
    await assertSucceeds(setDoc(at("2026-12-30"), { date: "2026-12-30", steps: 5000, ...now }));
    await assertFails(setDoc(at("2026-12-30"), { date: "2026-12-30", steps: 5000, stepsGoal: 7000, ...now })); await assertFails(setDoc(at("2026-12-30"), { date: "2026-12-30", minutesGoal: 30, ...now }));
    await assertSucceeds(setDoc(at("2026-12-29"), { date: "2026-12-29", steps: 20, stepsGoal: 8000, ...now })); await assertFails(setDoc(at("2026-12-29"), { date: "2026-12-29", steps: 20, stepsGoal: 9000, ...now }));
  }
});

test("מחיקת חשבון: כל האוספים, רק הבעלים, ורק אחרי הזנת סיסמה (ACC-04)", async () => {
  for (const name of OWNED) {
    const path = `users/dana/${name}/x`;
    await seed(path, { status: "approved" });
    for (const db of [as("noa", 10), guest()]) await assertFails(deleteDoc(doc(db, path)));
    if (!["goals", "coachMemory", "nutritionTargets", "foodLog", "savedMeals", "ownFoods", "nutritionSettings", "activityLog"].includes(name)) await assertFails(deleteDoc(doc(as("dana"), path)));
    await assertSucceeds(getDocs(collection(as("dana"), `users/dana/${name}`)));
    await assertSucceeds(deleteDoc(doc(as("dana", 10), path)));
  }
});

test("הרשימה למחיקה זהה לאוספים בכללים", () => {
  const inRules = [...readFileSync("firestore.rules", "utf8").matchAll(/match \/users\/\{uid\}\/(\w+)\//g)].map((m) => m[1]);
  assert.deepEqual([...OWNED].sort(), inRules.sort());
});
