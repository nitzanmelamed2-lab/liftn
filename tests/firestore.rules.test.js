// בדיקות ל-firestore.rules (SAF-14). רצות מול אמולטור מקומי, לא מול הפרויקט האמיתי.
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc,
} from "firebase/firestore";

let env;
const PATH = "users/dana/connectionTest/latest";
const as = (uid) => env.authenticatedContext(uid).firestore();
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
  for (const path of ["users/dana", "users/dana/trainingPlan/current", "users/dana/workouts/w1",
    "users/dana/coachMemory/m1", "testCalendars/test-calendar-1", "public/x"]) {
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

test("יומן ריצות ושאלות: הבעלים קוראת ולא כותבת", async () => {
  for (const path of ["users/dana/agentRuns/r1", "users/dana/agentQuestions/r1"]) {
    await assertSucceeds(getDoc(doc(as("dana"), path)));
    await assertFails(setDoc(doc(as("dana"), path), { a: 1 }));
    await assertFails(getDoc(doc(as("noa"), path)));
  }
});
