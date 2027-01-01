// סיכום השבוע (AUT-01 עד AUT-04, SAF-13), מול אמולטור.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore } from "@google-cloud/firestore";
import { lastFullWeekStart } from "../../app/workouts/log.js";
import { addDays, lastFullWeek, todayInIsrael } from "../../app/agent/dates.js";
import { saveSummary, summarize, triggerOf } from "../weekly-summary.js";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "הבדיקות רצות רק מול אמולטור");
const projectId = "demo-weekly-summary", db = new Firestore({ projectId });
const WEEK = { from: "2026-12-27", to: "2027-01-02" };
const PLAN = { sessions: [{ exercises: [{ exerciseId: "squat", name: "סקוואט" }] }, { exercises: [] }, { exercises: [] }], activities: [], basis: { since: "2026-12-20" } };
const sets = (...weights) => weights.map((weightKg) => ({ weightKg, reps: 10 }));
const workout = (date, exercises = {}, more = {}) => ({ date, status: "done", pain: [], ...more,
  exercises: Object.entries(exercises).map(([exerciseId, weights]) => ({ exerciseId, sets: sets(...weights) })) });
const of = (workouts, more = {}) => summarize({ week: WEEK, plan: PLAN, workouts, ...more });

test("השבוע שהסתיים: ראשון עד שבת, גם כשהריצה מתעכבת, וזהה לזה של המסך", () => {
  for (const day of ["2027-01-03", "2027-01-04", "2027-01-09"]) assert.deepEqual(lastFullWeek(day), WEEK);
  assert.equal(lastFullWeek("2027-01-02").from, "2026-12-20"); // שבת: השבוע עוד לא הסתיים
  assert.deepEqual(lastFullWeek("2027-03-28"), { from: "2027-03-21", to: "2027-03-27" }); // מעבר לשעון קיץ
  for (let i = 0; i < 400; i++) { const day = addDays("2027-01-01", i); assert.equal(lastFullWeekStart(day), lastFullWeek(day).from); }
  // מוצאי שבת ב-UTC הוא כבר יום ראשון בישראל
  assert.equal(todayInIsrael(new Date("2027-01-02T22:30:00Z")), "2027-01-03");
});

test("סופרת רק את השבוע: ביצוע, אימון פתוח וסטים", () => {
  const result = of([
    workout("2026-12-26", { squat: [40, 40] }), workout("2027-01-03", { squat: [99] }), // מחוץ לשבוע
    workout("2026-12-27", { squat: [40, 40] }), workout("2027-01-02", { row: [20] }),
    workout("2026-12-29", { row: [20] }, { status: "in_progress" }), workout("2026-12-30", {}, { status: "missed" }),
  ]);
  assert.deepEqual([result.planned, result.done, result.open, result.sets], [3, 2, 1, 4]);
  assert.deepEqual(result.increases, []);
});

test("שבוע ריק, וחשבון בלי תוכנית", () => {
  assert.deepEqual(of([], { plan: undefined }), { weekFrom: WEEK.from, weekTo: WEEK.to, planned: null, planChanged: false, otherActivities: false,
    done: 0, open: 0, sets: 0, increases: [], painAreas: [], activities: { count: 0, minutes: 0 } });
});

test("עלייה במשקל: מול הפעם האחרונה, ובלעדיה מול הפעם הראשונה בשבוע", () => {
  const result = of([
    workout("2026-12-28", { squat: [40, 42.5], row: [20], press: [10], plank: [5], curl: [8] }), workout("2026-12-31", { row: [22], squat: [41] }),
    workout("2026-12-20", { squat: [40], press: [12], plank: [0], curl: [] }), workout("2026-12-13", { squat: [50], curl: [6] }), // curl: באימון שאחריו לא נרשמו סטים
  ]);
  assert.deepEqual(result.increases, [{ exerciseId: "curl", name: null, fromKg: 6, toKg: 8 }, { exerciseId: "row", name: null, fromKg: 20, toKg: 22 }, { exerciseId: "squat", name: "סקוואט", fromKg: 40, toKg: 42.5 }]);
});

test("כאב: רק אזורים, בלי כפילות ובלי טקסט חופשי", () => {
  const result = of([workout("2026-12-28", {}, { pain: [{ area: "knee", note: "טקסט פרטי" }, { area: "back" }] }), workout("2026-12-30", {}, { pain: [{ area: "knee" }, { area: "כתיבה חופשית" }] })]);
  assert.deepEqual(result.painAreas, ["back", "knee", "other"]);
  assert.ok(!/פרטי|חופשית/.test(JSON.stringify(result)));
});

test("תוכנית שהשתנתה: באמצע השבוע מסומן, ואחריו נשאר המספר הקודם", () => {
  const since = (day) => ({ ...PLAN, activities: [{ type: "yoga" }], basis: { since: day } });
  assert.deepEqual([of([], { plan: since("2026-12-30") })].map((s) => [s.planned, s.planChanged, s.otherActivities]), [[3, true, true]]);
  assert.equal(of([], { plan: since("2026-12-27") }).planChanged, false);
  assert.equal(of([], { plan: since("2027-01-03") }).planned, null);
  assert.equal(of([], { plan: since("2027-01-03"), previous: { planned: 2 } }).planned, 2);
});

test("בלי weekPlans הכרטיס זהה למה שנוצר לפני השינוי. עם שבוע שבוצע נספר מה שאושר (AUT-01)", async () => {
  const root = db.doc("users/weekUser"), ref = root.collection("weeklySummaries").doc(WEEK.from);
  const plan = { ...PLAN, sessions: ["a", "b", "c"].map((sessionId) => ({ sessionId, exercises: [{ exerciseId: "squat", name: "סקוואט" }] })) };
  await root.collection("trainingPlan").doc("current").set(plan);
  await root.collection("workouts").doc("1").set(workout("2026-12-29", { squat: [40, 42.5] }, { sessionId: "a" }));
  const card = async () => { await saveSummary({ db, uid: "weekUser", week: WEEK, trigger: "schedule" }); return (({ updatedAt, ...rest }) => rest)((await ref.get()).data()); };
  // הכרטיס המלא, כמו שהקוד הקודם שמר אותו על אותם נתונים
  const usual = { weekFrom: WEEK.from, weekTo: WEEK.to, planned: 3, planChanged: false, otherActivities: false, done: 1, open: 0, sets: 2,
    increases: [], painAreas: [], activities: { count: 0, minutes: 0 }, trigger: "schedule" };
  assert.deepEqual(await card(), usual);
  const weeks = root.collection("weekPlans"), approved = { weekFrom: WEEK.from, weekTo: WEEK.to, planSince: PLAN.basis.since, sessions: [{ sessionId: "a" }, { sessionId: "b" }] };
  await weeks.doc("2027-01-03").set({ ...approved, weekFrom: "2027-01-03" }); // שבוע אחר
  assert.deepEqual(await card(), usual);
  await weeks.doc(WEEK.from).set({ ...approved, planSince: "2026-12-01" }); // התוכנית נבנתה מחדש
  assert.deepEqual(await card(), usual);
  await weeks.doc(WEEK.from).set(approved);
  assert.deepEqual(await card(), { ...usual, planned: 2 });
});

test("פעילויות: רק מראשון עד שבת, מספר ודקות בלבד, ושאר הכרטיס לא משתנה (WRK-13, AUT-01)", async () => {
  const root = db.doc("users/moverUser"), log = root.collection("activityLog"), ref = root.collection("weeklySummaries").doc(WEEK.from);
  await root.collection("trainingPlan").doc("current").set(PLAN);
  await root.collection("workouts").doc("1").set(workout("2026-12-29", { squat: [40] }));
  const card = async () => { await saveSummary({ db, uid: "moverUser", week: WEEK, trigger: "schedule" }); return (({ updatedAt, ...rest }) => rest)((await ref.get()).data()); };
  const { activities: none, ...rest } = await card();
  assert.deepEqual(none, { count: 0, minutes: 0 });
  const move = (id, date, minutes, more) => log.doc(id).set({ type: "walk", date, minutes, effort: "hard", distanceKm: 3.5, createdAt: 1, ...more });
  await move("before", "2026-12-26", 500); await move("after", "2027-01-03", 500);
  await move("sunday", WEEK.from, 30); await move("saturday", WEEK.to, 45, { type: "other", label: "שם פרטי" });
  const full = await card();
  assert.deepEqual(full, { ...rest, activities: { count: 2, minutes: 75 } });
  assert.deepEqual(await card(), full); // אותם נתונים, אותו כרטיס
  assert.equal((await root.collection("weeklySummaries").get()).size, 1);
});

test("אוטומטי רק בתזמון, ובניסיון הראשון (AUT-04)", () => {
  assert.equal(triggerOf({ GITHUB_EVENT_NAME: "schedule", GITHUB_RUN_ATTEMPT: "1" }), "schedule");
  for (const env of [{ GITHUB_EVENT_NAME: "schedule", GITHUB_RUN_ATTEMPT: "2" }, { GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_RUN_ATTEMPT: "1" }, {}]) assert.equal(triggerOf(env), "manual");
});

test("הרצה חוזרת: כרטיס אחד, אותו תוכן, ונתון חדש מעדכן אותו (AUT-02, AUT-03)", async () => {
  const root = db.doc("users/dana"), cards = async () => (await root.collection("weeklySummaries").get()).docs.map((d) => [d.id, (({ updatedAt, ...rest }) => rest)(d.data())]);
  await root.collection("trainingPlan").doc("current").set(PLAN);
  await root.collection("workouts").doc("a").set(workout("2026-12-28", { squat: [40] }));
  await root.collection("workouts").doc("old").set(workout("2026-12-01", { squat: [35] }));
  const run = (trigger) => saveSummary({ db, uid: "dana", week: WEEK, trigger });
  await run("schedule"); const first = await cards();
  assert.deepEqual([first.length, first[0][0], first[0][1].trigger, first[0][1].increases[0].fromKg], [1, WEEK.from, "schedule", 35]);
  await run("schedule"); assert.deepEqual(await cards(), first);
  await root.collection("workouts").doc("late").set(workout("2027-01-01", { squat: [40] })); // טלפון שהתחבר מאוחר
  await run("manual"); const last = await cards();
  assert.deepEqual([last.length, last[0][1].done, last[0][1].trigger], [1, 2, "manual"]);
});

const command = (env) => new Promise((resolve) => {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../weekly-summary.js", import.meta.url))], {
    env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST, GOOGLE_CLOUD_PROJECT: projectId, ...env } });
  let output = ""; child.stdout.on("data", (d) => { output += d; }); child.stderr.on("data", (d) => { output += d; });
  child.on("close", (exit) => resolve({ exit, output }));
});

test("הריצה עצמה: רק חשבונות הבדיקה, תקלה באחד לא עוצרת אחר, ויומן בלי נתונים (SAF-13)", async () => {
  const week = lastFullWeek(todayInIsrael()), cardOf = async (uid) => (await db.doc(`users/${uid}/weeklySummaries/${week.from}`).get()).data();
  for (const uid of ["brokenUser", "noaUser", "strangerUser"]) await db.doc(`users/${uid}/workouts/w`).set(workout(week.from, { squat: [40] }));
  await db.doc("users/brokenUser/workouts/bad").set({ date: week.from, status: "done", exercises: 5 });
  const mixed = await command({ AGENT_TEST_USERS: "brokenUser\nnoaUser", GITHUB_EVENT_NAME: "schedule", GITHUB_RUN_ATTEMPT: "1" });
  assert.equal(mixed.exit, 1);
  const { runId, seconds, ...printed } = JSON.parse(mixed.output);
  assert.deepEqual(printed, { task: "weekly-summary", status: "failed", code: "SUMMARY_FAILED" });
  assert.equal((await cardOf("noaUser")).trigger, "schedule");
  assert.equal(await cardOf("strangerUser"), undefined);
  const good = await command({ AGENT_TEST_USERS: "noaUser" });
  assert.deepEqual([good.exit, JSON.parse(good.output).status, (await cardOf("noaUser")).trigger], [0, "ok", "manual"]);
  assert.ok(!/User|squat/.test(mixed.output + good.output));
  assert.equal(JSON.parse((await command({})).output).code, "NO_TEST_USERS");
});

test("ה-Workflow: תזמון של יום ראשון בשעה לא עגולה, ורק שני Secrets בלי AI", () => {
  const yml = readFileSync(new URL("../../.github/workflows/weekly-summary.yml", import.meta.url), "utf8");
  const crons = [...yml.matchAll(/cron: "(\d+) \d+ \* \* 0"\n\s+timezone: "Asia\/Jerusalem"/g)].map((m) => Number(m[1]));
  assert.equal(crons.length, 2); assert.ok(crons.every((minute) => minute % 15));
  assert.deepEqual([...new Set([...yml.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]))].sort(), ["AGENT_SERVICE_ACCOUNT", "AGENT_TEST_USERS"]);
  assert.ok(!/pull_request/.test(yml));
});
