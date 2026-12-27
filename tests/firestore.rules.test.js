// בדיקות ל-firestore.rules (SAF-14). רצות מול אמולטור מקומי, לא מול הפרויקט האמיתי.
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import {
  assertFails, assertSucceeds, initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp,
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
  for (const path of ["users/dana", "users/dana/proposals/p1", "public/x"]) {
    await assertFails(getDoc(doc(as("dana"), path)));
    await assertFails(setDoc(doc(as("dana"), path), { a: 1 }));
  }
});
