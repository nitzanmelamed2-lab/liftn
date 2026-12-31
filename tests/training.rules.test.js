// הקריאה של הצ׳טבוט מ-Firestore (BOT-04), מול האמולטור ועם firestore.rules האמיתיים.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { buildPlan } from "../app/workouts/plan.js";
import { readTraining, summarize } from "../worker/src/training.js";

const projectId = "demo-liftn", NOW = new Date("2026-12-29T10:00:00Z"); // יום שלישי
const part = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
// האמולטור מקבל טוקן בלי חתימה. ב-Worker החתימה נבדקת קודם (token.js).
const tokenOf = (uid) => `${part({ alg: "none", typ: "JWT" })}.${part({ sub: uid, user_id: uid, aud: projectId, iss: `https://securetoken.google.com/${projectId}`, iat: 1, exp: 9999999999, auth_time: 1, firebase: { sign_in_provider: "password", identities: {} } })}.`;
const read = (uid, token = tokenOf(uid)) => readTraining({ uid, token, projectId, now: NOW, origin: "http://127.0.0.1:8080" });
const { plan } = buildPlan({ days: [0, 2, 4], workoutTypes: ["gym"], gymDays: 3, goals: ["habit"], noTargets: true }, { experience: "some", since: "2026-12-20" });
const workout = (date, more) => ({ date, sessionId: plan.sessions[0].sessionId, name: "x", status: "done", startedAt: 1, exercises: [{ exerciseId: "goblet-squat", sets: [{ reps: 10, weightKg: 12.5 }] }], pain: [], ...more });

let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users/dana/trainingPlan/current"), plan);
    for (const [id, data] of Object.entries({ a: workout("2026-12-29"), b: workout("2026-12-27", { pain: [{ area: "knee" }] }), old: workout("2026-12-14") })) await setDoc(doc(db, `users/dana/workouts/${id}`), data);
  });
});
after(() => env.cleanup());

test("בעלת הנתונים: התוכנית והאימונים מ-14 הימים, מהחדש לישן, ורק השדות שצריך", async () => {
  const result = await read("dana");
  assert.equal(result.ok, true);
  assert.deepEqual(result.plan.sessions, plan.sessions.map((s) => ({ ...s })));
  assert.deepEqual(result.plan.basis, { light: true, since: "2026-12-20" });
  assert.deepEqual(result.weeks, []);
  assert.deepEqual(result.workouts.map((w) => w.date), ["2026-12-29", "2026-12-27"]);
  assert.deepEqual(result.workouts[0].exercises[0].sets, [{ reps: 10, weightKg: 12.5 }]);
  assert.equal(result.workouts[0].name, undefined);
  assert.equal(summarize(result, NOW)["אימונים שבוצעו השבוע, מיום ראשון"], 2);
});

test("טוקן של אחרת, טוקן לא תקין או בלי טוקן: הכללים חוסמים, ולא מוחזר דבר", async () => {
  for (const token of [tokenOf("noa"), "abc", ""]) assert.deepEqual(await read("dana", token), { ok: false }, token.slice(0, 5));
});

test("חשבון בלי נתונים: אין תוכנית, וזו לא תקלה", async () => {
  assert.deepEqual(await read("empty"), { ok: true, plan: null, weeks: [], workouts: [], activities: [] });
});

test("שבוע שאושר ובוצע: הצ׳טבוט עונה לפיו, ורק לבעלת הנתונים (BOT-04)", async () => {
  const [first] = plan.sessions, week = { weekFrom: "2026-12-27", weekTo: "2027-01-02", planSince: "2026-12-20", sessions: [{ ...first, date: "2026-12-31", start: "08:00", exercises: first.exercises.map((e) => ({ ...e, sets: 1 })) }] };
  await env.withSecurityRulesDisabled(async (context) => { const db = context.firestore(); await setDoc(doc(db, "users/noa/trainingPlan/current"), plan); await setDoc(doc(db, "users/noa/weekPlans/2026-12-27"), week); });
  const text = summarize(await read("noa"), NOW);
  assert.equal(text.מצב, "אין אימון בתוכנית להיום.");
  assert.equal(text["האימון הבא אחרי היום"].מתי, "יום חמישי");
  assert.ok(text["האימון הבא אחרי היום"].תרגילים.every((e) => e.סטים === 1));
  assert.deepEqual(await read("noa", tokenOf("dana")), { ok: false });
});

test("פעילויות: מיום ראשון, ורק סוג, תאריך, דקות ומאמץ. חשבון אחר נחסם (WRK-13, BOT-04)", async () => {
  const move = (date, more) => ({ type: "walk", date, minutes: 40, effort: "easy", createdAt: 1, ...more });
  await env.withSecurityRulesDisabled(async (context) => { const db = context.firestore(); for (const [id, data] of Object.entries({ a: move("2026-12-29", { type: "other", label: "שם פרטי" }), b: move("2026-12-27", { distanceKm: 3.75 }), old: move("2026-12-26") })) await setDoc(doc(db, `users/mover/activityLog/${id}`), data); });
  const result = await read("mover");
  assert.deepEqual(result.activities, [{ type: "other", date: "2026-12-29", minutes: 40, effort: "easy" }, { type: "walk", date: "2026-12-27", minutes: 40, effort: "easy" }]);
  assert.doesNotMatch(JSON.stringify([result, summarize(result, NOW)]), /פרטי|3\.75/);
  assert.deepEqual(await read("mover", tokenOf("dana")), { ok: false });
});
