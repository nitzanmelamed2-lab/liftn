// שמירה בטלפון וסנכרון (WRK-03, UX-05, SAF-05), עם שרת מדומה.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPlan } from "../app/workouts/plan.js";
import { startWorkout, swapIn } from "../app/workouts/log.js";
import { createStore } from "../app/workouts/store.js";

const PROFILE = { days: [0, 3], workoutTypes: ["gym"], gymDays: 2, goals: ["loss"], noTargets: false, pauseLoadChanges: true, heightCm: 165, nickname: "דנה", address: "f", onboarded: true };
const { plan: PLAN } = buildPlan(PROFILE, { experience: "some", since: "2027-01-01" });
const copy = (x) => JSON.parse(JSON.stringify(x));

function setup({ plan = PLAN } = {}) {
  const server = { plan: copy(plan), workouts: {}, writes: 0, summary: null, summaryDown: null, weeks: [], down: null, during: null };
  const reach = async () => { await null; if (server.down) throw Object.assign(new Error("x"), { code: server.down }); };
  const remote = {
    async loadPlan() { await reach(); return copy(server.plan); },
    async savePlan(next) { await reach(); server.plan = copy(next); },
    async updateSessions(change) { await reach(); server.plan.sessions = copy(change(server.plan)); return copy(server.plan.sessions); },
    async loadWorkouts() { await reach(); await server.during?.(); return Object.entries(copy(server.workouts)).map(([id, w]) => ({ ...w, id })); },
    async loadSummary() { await reach(); if (server.summaryDown) throw new Error("x"); return copy(server.summary); },
    async loadWeeks() { await reach(); if (server.summaryDown) throw new Error("x"); return copy(server.weeks); },
    async saveWorkout(id, workout) {
      await reach(); await server.during?.(); server.writes++;
      const saved = server.workouts[id]?.pain ?? [], pain = [...saved, ...workout.pain.filter((p) => !saved.some((s) => s.area === p.area))];
      server.workouts[id] = copy({ ...workout, pain });
      return { pain };
    },
  };
  const data = new Map(), storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
  const clock = { now: 1000 };
  const open = (more = {}) => createStore({ uid: "dana", remote, storage, now: () => clock.now, ...more });
  return { server, data, open, clock, text: () => [...data.values()].join() };
}
const workout = (random = "a") => startWorkout(PLAN.sessions[0], { today: "2027-01-10", now: 5, random });
const log = (w, weightKg = 12, reps = 10) => ({ ...w, exercises: w.exercises.map((e, i) => (i ? e : { ...e, sets: [...e.sets, { weightKg, reps }] })) });

test("בלי חיבור: נשמר בטלפון, שורד רענון, ונשלח פעם אחת כשהחיבור חוזר", async () => {
  const { server, open } = setup();
  const store = open(); await store.refresh();
  server.down = "unavailable";
  store.saveWorkout(log(workout())); await store.sync();
  assert.deepEqual([store.status(), store.waiting(), Object.keys(server.workouts)], ["waiting", 1, []]);
  store.pause();
  const again = open(); // רענון של הדף
  assert.equal(again.workout(workout().id).exercises[0].sets[0].weightKg, 12);
  again.saveWorkout(log(again.workout(workout().id)));
  server.down = null; await again.sync();
  assert.equal(again.status(), "saved");
  assert.deepEqual([Object.keys(server.workouts), server.writes, server.workouts[workout().id].exercises[0].sets.length], [[workout().id], 1, 2]);
  assert.ok(!("dirty" in server.workouts[workout().id]) && !("rev" in server.workouts[workout().id]) && !("sent" in server.workouts[workout().id]));
  await again.refresh(); assert.equal(again.workouts().length, 1); // בלי כפילות
});

test("סט שנרשם בזמן השליחה או הטעינה לא הולך לאיבוד", async () => {
  const { server, open } = setup(), store = open(); await store.refresh();
  let once = true;
  server.during = async () => { if (once) { once = false; store.saveWorkout(log(store.workout(workout().id))); } };
  store.saveWorkout(log(workout())); await store.sync();
  assert.equal(server.workouts[workout().id].exercises[0].sets.length, 2);
  assert.equal(store.status(), "saved");
  once = true; await store.refresh(); await store.sync();
  assert.equal(store.workout(workout().id).exercises[0].sets.length, 3);
  assert.equal(server.workouts[workout().id].exercises[0].sets.length, 3);
});

test("הכללים עוד לא פורסמו: הרישום נשאר בטלפון, והמצב ברור", async () => {
  const { server, open } = setup(), store = open(); await store.refresh();
  server.down = "permission-denied"; store.saveWorkout(log(workout())); await store.sync();
  assert.equal(store.status(), "refused");
  server.down = null; await store.sync(); assert.equal(store.status(), "saved");
});

test("אימון ריק לא נשלח, ואפשר לבטל אותו. אחרי ״ביטול״ השרת מתעדכן", async () => {
  const { server, open } = setup(), store = open(); await store.refresh();
  store.saveWorkout(workout()); await store.sync();
  assert.deepEqual([server.writes, store.status()], [0, "saved"]);
  await store.refresh(); assert.ok(store.workout(workout().id)); // לא נעלם בטעינה
  assert.ok(store.dropWorkout(workout().id)); assert.equal(store.workouts().length, 0);
  store.saveWorkout(log(workout("b"))); await store.sync();
  store.saveWorkout(workout("b")); await store.sync();
  assert.equal(server.workouts[workout("b").id].exercises[0].sets.length, 0);
  assert.equal(store.dropWorkout(workout("b").id), false);
});

test("כאב: מחכה עד סוף זמן הביטול, ודיווח ממכשיר אחר נשאר (SAF-05)", async () => {
  const { server, open, clock } = setup(), store = open(); await store.refresh();
  store.saveWorkout({ ...workout(), pain: [{ area: "knee" }] }, { hold: 7000 }); await store.sync();
  assert.deepEqual([server.writes, store.status()], [0, "waiting"]);
  store.saveWorkout(workout()); await store.sync(); // ביטול בזמן
  assert.equal(server.writes, 0);
  store.saveWorkout({ ...workout(), pain: [{ area: "knee" }] }, { hold: 7000 });
  clock.now += 7001; await store.sync();
  assert.deepEqual(server.workouts[workout().id].pain, [{ area: "knee" }]);
  server.workouts[workout().id].pain.push({ area: "back" });
  store.saveWorkout(log(store.workout(workout().id))); await store.sync();
  assert.deepEqual(store.workout(workout().id).pain.map((p) => p.area), ["knee", "back"]);
  await store.pause();
});

test("שינוי בתוכנית נשלח על התוכנית שבשרת, ולא דורס תוכנית חדשה", async () => {
  const { server, open } = setup(), store = open(); await store.refresh();
  server.down = "unavailable";
  store.changePlan([{ type: "weight", exerciseId: "goblet-squat", weightKg: 12 }, { type: "swap", sessionId: "full-a", from: "seated-row", to: "dumbbell-row", weightKg: 0 }]);
  assert.equal(store.plan().sessions[0].exercises[0].weightKg, 12);
  server.down = null; server.plan.name = "אחרת"; server.plan.sessions[0].weekday = 5;
  await store.sync();
  const [first] = server.plan.sessions;
  assert.deepEqual([server.plan.name, first.weekday, first.exercises[0].weightKg, first.exercises[3].exerciseId, store.plan().sessions[0].weekday], ["אחרת", 5, 12, "dumbbell-row", 5]);
});

test("תשובות על בריאות ומידות גוף לא נשמרות בטלפון, ויציאה מוחקת הכול", async () => {
  const { data, open, text } = setup(), store = open();
  store.keepProfile(PROFILE); await store.refresh();
  assert.equal(PLAN.basis.light, true);
  assert.equal(store.plan().basis.light, true); // בזיכרון בלבד
  assert.ok(text().includes("דנה") && !/light|noTargets|pauseLoad|heightCm|165/.test(text()), text());
  assert.equal(open().plan().basis.light, undefined);
  store.saveWorkout(log(workout())); await store.clear();
  assert.equal(data.size, 0);
  store.saveWorkout(log(workout())); assert.equal(data.size, 0); // גם לשונית שנשארה פתוחה לא כותבת שוב
});

test("אחסון חסום: ממשיכים לעבוד בזיכרון", async () => {
  const { server, open } = setup(), store = open({ storage: { getItem() { throw new Error(); }, setItem() { throw new Error(); }, removeItem() {} } });
  await store.refresh(); store.saveWorkout(swapIn(log(workout()), "goblet-squat", "leg-press")); await store.sync();
  assert.equal(server.workouts[workout().id].exercises[0].replacedBy, "leg-press");
  assert.equal(store.workouts().length, 1);
});

test("סיכום השבוע: תקלה בו לא פוגעת באימונים, ומה שנטען נשאר בלי חיבור", async () => {
  const { server, open } = setup(), store = open();
  assert.deepEqual(store.summary(), { data: undefined, failed: false });
  server.summaryDown = true; await store.refresh();
  assert.deepEqual([store.loaded(), store.summary()], [true, { data: undefined, failed: true }]);
  server.summaryDown = null; await store.refresh();
  assert.deepEqual(store.summary(), { data: null, failed: false });
  server.summary = { weekFrom: "2026-12-27" }; await store.refreshSummary();
  server.down = "unavailable"; const again = open(); await assert.rejects(again.refresh());
  assert.deepEqual(again.summary(), { data: { weekFrom: "2026-12-27" }, failed: true });
});

test("השבוע שאושר נשמר בטלפון, ותקלה בטעינה שלו לא פוגעת באימונים", async () => {
  const { server, open } = setup(), store = open();
  server.weeks = [{ weekFrom: "2027-01-10", sessions: [] }];
  await store.refresh(); await store.refreshWeeks();
  assert.equal(store.weeks()[0].weekFrom, "2027-01-10");
  server.summaryDown = true; server.weeks = [];
  await store.refresh(); await store.refreshWeeks();
  assert.equal(store.weeks().length, 1);
  assert.ok(store.plan());
  assert.equal(open().weeks().length, 1); // אחרי רענון, בלי רשת
});
