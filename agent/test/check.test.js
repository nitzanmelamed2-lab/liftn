// check: מה שהאפליקציה מבקשת, בלי הפעלה ידנית. Claude מזויף, אמולטור ויומן מזויף.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, beforeEach, test } from "node:test";
import { Firestore, Timestamp } from "@google-cloud/firestore";
import { addDays, israelInstant, todayInIsrael, weekToPlan } from "../../app/agent/dates.js";
import { startFakeCalendar } from "./fake-calendar.js";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "הבדיקות רצות רק מול אמולטור");
const projectId = "demo-check-test", db = new Firestore({ projectId });
const fake = await startFakeCalendar();
process.env.LIFTN_CALENDAR_URL = fake.url;
// המודול של היומן קורא את הכתובת כשהוא נטען, ולכן הוא נטען רק עכשיו.
const { DAILY_REQUESTS, MAX_ATTEMPTS, runCheck } = await import("../check.js");
const { callTool } = await import("../tools.js");
const env = { AGENT_TEST_USERS: "dana noa", AGENT_CALENDARS: "one@group.calendar.google.com two@group.calendar.google.com" };
const CAL = { dana: "one@group.calendar.google.com", noa: "two@group.calendar.google.com" };
const today = todayInIsrael(), week = weekToPlan(today), day = (n) => addDays(week.from, n), min = 60_000;
const at = (ms) => Timestamp.fromMillis(ms);
const root = (uid = "dana") => db.doc(`users/${uid}`);
const read = async (path) => (await db.doc(`users/${path}`).get()).data();
const ex = (exerciseId, region, sets, reps, weightKg) => ({ exerciseId, name: exerciseId, region, sets, reps, weightKg });
const PLAN = { name: "x", sessions: [
  { sessionId: "lower", name: "תחתון", weekday: 1, start: "18:00", minutes: 60, exercises: [ex("goblet-squat", "lower", 3, 10, 20), ex("hip-thrust", "lower", 3, 10, 40), ex("plank", "core", 2, 20, 0)] },
  { sessionId: "upper", name: "עליון", weekday: 2, start: "18:00", minutes: 60, exercises: [ex("bench-press", "upper", 3, 10, 25), ex("plank", "core", 2, 20, 0)] },
  { sessionId: "legs", name: "רגליים", weekday: 4, start: "18:00", minutes: 45, exercises: [ex("leg-press", "lower", 3, 10, 60)] },
] };
const AFTER = () => PLAN.sessions.map(({ weekday, ...s }) => ({ ...structuredClone(s), exercises: s.exercises.map(({ region, ...e }) => ({ ...e })), date: day(weekday) }));
const asked = (change = () => {}) => { const list = AFTER().map(({ sessionId, date, start, exercises }) => ({ sessionId, date, start, exercises: exercises.map(({ name, ...e }) => e) })); change(list); return list; };

async function propose(status = "pending", more = {}, uid = "dana") {
  const ref = root(uid).collection("proposals").doc(randomUUID());
  await ref.set({ status, runId: "r0", weekFrom: week.from, weekTo: week.to, createdAt: at(Date.now() - 5 * min), expiresAt: Timestamp.fromDate(israelInstant(day(1), "18:00")),
    summary: "s", reason: "r", alternatives: [], before: [], after: AFTER(), painAreas: [], calendarChecked: true, busy: [], ...(status === "approved" && { decidedAt: Timestamp.now() }), ...more });
  return ref;
}
const request = (fields, uid = "dana") => root(uid).collection("agentRequests").doc("current").set({ status: "waiting", createdAt: Timestamp.now(), ...fields });
const requestOf = (uid = "dana") => read(`${uid}/agentRequests/current`);
const statusOf = async (ref) => (await ref.get()).data().status;

// במקום Claude: שומר הצעה, או מבצע, דרך הכלים האמיתיים
let calls = [];
const agent = (behave) => async (run) => {
  calls.push([run.uid, run.runType, run.requested ?? false]);
  await root(run.uid).collection("agentRuns").doc(run.runId).set({ status: "running", runType: run.runType, requested: run.requested ?? false, startedAt: Timestamp.now() });
  const code = await behave(run) ?? null;
  await root(run.uid).collection("agentRuns").doc(run.runId).update({ status: code ? "failed" : "done", code });
  return code;
};
const tool = (run, name, args) => callTool({ ...run, db, week, memoryRead: true }, name, args).catch((error) => ({ error: error.code }));
const works = agent(async (run) => {
  if (run.runType === "execute") return (await tool(run, "apply_approved_proposal", { proposalId: run.proposalId })).error ? "NO_OUTPUT" : null;
  const saved = await tool(run, "save_proposal", { summary: "s", reason: "r", alternatives: [{ option: "o", whyNot: "w" }], sessions: asked().map((s) => ({ ...s, minutes: 45 })) });
  return saved.error ? "NO_OUTPUT" : null;
});
const check = (runAgent = works, more = {}) => runCheck({ db, runAgent, env, ...more });
const proposals = async (uid = "dana") => (await root(uid).collection("proposals").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const writtenFor = (uid) => [...fake.events(CAL[uid]).values()].filter((e) => e.id.startsWith("liftn"));

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  for (const uid of ["dana", "noa"]) {
    await root(uid).collection("agentAccess").doc("main").set({ enabled: true, autoSince: at(Date.now() - 60 * min) });
    await root(uid).collection("trainingPlan").doc("current").set(PLAN);
    await root(uid).collection("profile").doc("main").set({ noTargets: false, pauseLoadChanges: false });
  }
  fake.calendars.clear();
  Object.assign(fake, { writes: 0, failWrites: false, down: [], onList: undefined });
  calls = [];
});
after(() => fake.stop());

// ---- הפעלה ----
test("אין מה לעשות: Claude לא מופעל, ושום דבר לא משתנה", async () => {
  await propose(); await propose("rejected"); await propose("done");
  const before = JSON.stringify(await proposals());
  assert.equal(await check(), null);
  assert.deepEqual([calls, fake.writes], [[], 0]);
  assert.equal(JSON.stringify(await proposals()), before);
});

test("בקשת שבוע ואישור: מההצעה עד היומן, בלי הפעלה ידנית ובלי לשנות נתונים אחרים", async () => {
  await root().collection("workouts").doc("w").set({ date: addDays(today, -2), sessionId: "lower", status: "done", exercises: [], pain: [] });
  await request({ kind: "week" });
  assert.equal(await check(), null);
  assert.equal((await requestOf()).status, "done");
  const [saved] = await proposals();
  assert.deepEqual([saved.status, saved.calendarChecked, fake.writes], ["pending", true, 0]);
  await check(); assert.equal(calls.length, 1); // לא אושרה, ולכן לא מבוצעת
  await root().collection("proposals").doc(saved.id).update({ status: "approved", decidedAt: Timestamp.now() });
  assert.equal(await check(), null);
  assert.equal((await proposals())[0].status, "done");
  assert.equal(writtenFor("dana").length, 3); assert.equal(writtenFor("noa").length, 0);
  assert.ok(await read(`dana/weekPlans/${week.from}`));
  assert.equal((await root().collection("workouts").get()).size, 1); // בלי נתוני דוגמה
  await check(); assert.equal(calls.length, 2);
});

test("אישור ישן, מלפני שהביצוע האוטומטי עלה, לא מבוצע לבד ולא משתנה", async () => {
  for (const uid of ["dana", "noa"]) await root(uid).collection("agentAccess").doc("main").set({ enabled: true });
  const old = await propose("approved", { decidedAt: at(Date.now() - min) }), late = await propose("approved", { decidedAt: at(Date.now() - min), expiresAt: at(Date.now() - 1000) });
  const without = await propose("approved"); await without.update({ decidedAt: null });
  const before = JSON.stringify(await proposals());
  await check(); await check();
  assert.equal(JSON.stringify(await proposals()), before); assert.deepEqual([calls, fake.writes], [[], 0]);
  const { autoSince } = await read("dana/agentAccess/main");
  assert.ok(autoSince.toMillis() <= Date.now());
  // אישור חדש, אחרי הריצה הראשונה, כן מבוצע
  await old.update({ status: "rejected" }); await late.update({ status: "rejected" }); await without.update({ status: "rejected" });
  const fresh = await propose("approved"); await check();
  assert.equal(await statusOf(fresh), "done");
  assert.equal((await read("dana/agentAccess/main")).autoSince.toMillis(), autoSince.toMillis());
});

test("חשבון שלא סומן, והצעות של בדיקת היומן: לא נוגעים בהם", async () => {
  await root("noa").collection("agentAccess").doc("main").delete();
  await request({ kind: "week" }, "noa"); const other = await propose("approved", {}, "noa"), testOne = await propose("approved", { isTest: true });
  await check();
  assert.deepEqual([(await requestOf("noa")).status, await statusOf(other), await statusOf(testOne), calls.length], ["waiting", "approved", "approved", 0]);
  assert.equal(await read("noa/agentAccess/main"), undefined);
});

// ---- מכסה ----
test(`מעל ${DAILY_REQUESTS} בקשות ביום: בלי Claude. ריצה שנעצרה במכסת Claude לא נספרת, וביצוע עדיין עובד`, async () => {
  const ran = (code = null) => root().collection("agentRuns").add({ requested: true, code, startedAt: Timestamp.now() });
  for (let i = 0; i < DAILY_REQUESTS - 1; i++) await ran();
  await ran("CLAUDE_LIMIT"); await root().collection("agentRuns").add({ requested: true, startedAt: at(Date.parse(today) - 2 * 864e5) });
  await request({ kind: "week" }); await check(agent(async () => {}));
  assert.equal((await requestOf()).status, "done");
  await request({ kind: "week" }); await check();
  assert.deepEqual([(await requestOf()).status, (await requestOf()).code, calls.length], ["failed", "DAILY_LIMIT", 1]);
  const approved = await propose("approved"); await check();
  assert.equal(await statusOf(approved), "done");
});

test("מכסת Claude נגמרה: הבקשה נכשלת עם הסבר, אישור נשמר ולא נספר כניסיון", async () => {
  await request({ kind: "week" });
  assert.equal(await check(agent(async () => "CLAUDE_LIMIT")), "CLAUDE_LIMIT");
  assert.deepEqual([(await requestOf()).status, (await requestOf()).code], ["failed", "CLAUDE_LIMIT"]);
  const approved = await propose("approved");
  for (let i = 0; i < MAX_ATTEMPTS + 1; i++) await check(agent(async () => "CLAUDE_LIMIT"));
  assert.deepEqual([await statusOf(approved), (await approved.get()).data().attempts, fake.writes], ["approved", 0, 0]);
  await check(); assert.equal(await statusOf(approved), "done");
});

test(`ביצוע שנכשל ${MAX_ATTEMPTS} פעמים מסומן "נכשלה", ולא מנסים שוב`, async () => {
  const approved = await propose("approved"), bad = agent(async () => "NO_OUTPUT");
  for (let i = 1; i <= MAX_ATTEMPTS; i++) { assert.equal(await statusOf(approved), "approved"); await check(bad); }
  assert.deepEqual([await statusOf(approved), (await approved.get()).data().failedReason], ["failed", "NOT_WRITTEN"]);
  await check(bad); assert.equal(calls.length, MAX_ATTEMPTS);
});

test("בלי תוכנית, או כשיש הצעה פעילה לשבוע: Claude לא מופעל", async () => {
  await propose(); await request({ kind: "week" }); await check();
  assert.equal((await requestOf()).code, "ACTIVE_PROPOSAL");
  await root("noa").collection("trainingPlan").doc("current").set({ name: "x", sessions: [] }); await request({ kind: "week" }, "noa"); await check();
  assert.equal((await requestOf("noa")).code, "NO_PLAN"); assert.equal(calls.length, 0);
});

// ---- שתי בקשות יחד ----
test("שני החשבונות בריצה אחת. תקלה באחד לא עוצרת את השני", async () => {
  await request({ kind: "week" }); await request({ kind: "week" }, "noa");
  const code = await check(agent(async (run) => { if (run.uid === "dana") throw new Error("boom"); }));
  assert.equal(code, "ACCOUNT_FAILED");
  assert.deepEqual([(await requestOf()).code, (await requestOf("noa")).status], ["REQUEST_FAILED", "done"]);
});

test("שתי ריצות check באותו רגע: בקשה אחת מופעלת פעם אחת, ואירועים לא נכפלים", async () => {
  await request({ kind: "week" });
  await Promise.all([check(), check()]);
  assert.equal(calls.length, 1); assert.equal((await proposals()).length, 1);
  const [{ id }] = await proposals(); await root().collection("proposals").doc(id).update({ status: "approved", decidedAt: Timestamp.now() });
  await Promise.all([check(), check()]);
  assert.equal(await statusOf(root().collection("proposals").doc(id)), "done"); assert.equal(writtenFor("dana").length, 3);
});

test("נגמר הזמן לריצה: הבקשה נשארת בתור. בקשה שנתקעה נסגרת", async () => {
  await request({ kind: "week" }); await check(works, { started: Date.now() - 16 * min });
  assert.equal((await requestOf()).status, "waiting"); assert.equal(calls.length, 0);
  await request({ kind: "week", status: "running", runId: "x", startedAt: at(Date.now() - 16 * min) }); await check();
  assert.equal((await requestOf()).code, "STUCK");
  await request({ kind: "week", status: "running", runId: "x", startedAt: at(Date.now() - min) }); await check();
  assert.equal((await requestOf()).status, "running"); assert.equal(calls.length, 0);
});

// ---- ביטול ----
test("ביטול לפני הריצה, ובאמצע הביצוע לפני הכתיבה: שום דבר לא נכתב", async () => {
  await request({ kind: "week", status: "cancelled" }); await check(); assert.equal(calls.length, 0);
  const approved = await propose("approved");
  const cancel = async () => { fake.onList = undefined; await approved.update({ status: "cancelled", cancelledAt: Timestamp.now() }); };
  await check(agent(async (run) => { fake.onList = cancel; assert.equal((await tool(run, "apply_approved_proposal", { proposalId: run.proposalId })).error, "NOT_APPROVED"); }));
  assert.deepEqual([await statusOf(approved), fake.writes], ["cancelled", 0]);
});

test("ריצה שמתה באמצע הכתיבה: מסומנת כישלון, ולא מנסים שוב לבד", async () => {
  const dead = await propose("approved", { writeStartedAt: at(Date.now() - 16 * min) }), busy = await propose("approved", { writeStartedAt: at(Date.now() - min) }, "noa");
  await check(); assert.deepEqual([await statusOf(dead), await statusOf(busy), calls.length], ["failed", "approved", 0]);
});

// ---- יומן לא זמין (PRD 11.3) ----
test("היומן לא זמין: ההצעה נשמרת ומסומנת, האישור נשמר, והכתיבה קורית כשהיומן חוזר", async () => {
  fake.down = [CAL.dana]; await request({ kind: "week" }); await check();
  const [saved] = await proposals(), ref = root().collection("proposals").doc(saved.id);
  assert.deepEqual([saved.status, saved.calendarChecked, (await requestOf()).status], ["pending", false, "done"]);
  await ref.update({ status: "approved", decidedAt: Timestamp.now() });
  for (let i = 0; i < MAX_ATTEMPTS + 1; i++) assert.equal(await check(), null);
  assert.equal(calls.length, 1); // בלי Claude כל עוד היומן לא זמין
  let now = (await ref.get()).data(); assert.equal(now.status, "approved"); assert.ok(now.calendarDownAt); assert.equal(fake.writes, 0);
  fake.down = []; await check(); assert.equal(await statusOf(ref), "done"); assert.equal(writtenFor("dana").length, 3);
});

test("היומן נופל אחרי שהביצוע התחיל, לפני הכתיבה: לא נספר כניסיון", async () => {
  const approved = await propose("approved");
  const code = await check(agent(async (run) => { fake.down = [CAL.dana]; const { error } = await tool(run, "apply_approved_proposal", { proposalId: run.proposalId }); return error && "NO_OUTPUT"; }));
  assert.equal(code, null); const now = (await approved.get()).data();
  assert.deepEqual([now.status, now.attempts, fake.writes, Boolean(now.writeStartedAt)], ["approved", 0, 0, false]);
});

test("הצעה שלא נבדקה מול היומן, והזמן תפוס: בביצוע לא נכתב כלום", async () => {
  const approved = await propose("approved", { calendarChecked: false });
  fake.add(CAL.dana, "x", day(1), "18:30", "19:00"); await check();
  assert.deepEqual([await statusOf(approved), (await approved.get()).data().expiredReason, fake.writes], ["expired", "NOT_FREE", 0]);
});

// ---- עריכה (UX-08) ----
async function edit(change, { proposal, sessions } = {}) {
  const ref = proposal ?? await propose();
  await request({ kind: "edit", proposalId: ref.id, sessions: sessions ?? asked(change) }); await check();
  const { status, code = null, at: where, newProposalId } = await requestOf();
  return { ref, status, code, where, next: newProposalId && root().collection("proposals").doc(newProposalId) };
}
// עריכה שנדחתה: ההצעה המקורית מחכה כמו שהייתה, ואין גרסה חדשה
async function refused(expected, change, options) {
  const result = await edit(change, options);
  assert.deepEqual([result.status, result.code], ["failed", expected]);
  assert.equal(await statusOf(result.ref), "pending");
  assert.equal((await proposals()).filter((p) => p.editedFrom === result.ref.id).length, 0);
  await result.ref.update({ status: "rejected" });
  return result;
}

test("עריכה תקינה: גרסה חדשה שמחכה לאישור משלה, בלי Claude ובלי לגעת ביומן", async () => {
  const { ref, status, next } = await edit((s) => { s[0].start = "17:00"; s[0].exercises[0].weightKg = 22; s[0].exercises.pop(); s.pop(); });
  assert.equal(status, "done");
  const old = (await ref.get()).data(), now = (await next.get()).data();
  assert.deepEqual([old.status, old.expiredReason, old.replacedBy], ["expired", "EDITED", next.id]);
  assert.deepEqual([now.status, now.editedFrom, now.reason, now.calendarChecked, now.after.length], ["pending", ref.id, "r", true, 2]);
  assert.deepEqual(now.after[0].exercises.map((e) => [e.exerciseId, e.weightKg]), [["goblet-squat", 22], ["hip-thrust", 40]]);
  assert.equal(now.expiresAt.toMillis(), israelInstant(day(1), "17:00").getTime());
  assert.equal(now.decidedAt, undefined); assert.deepEqual([calls, fake.writes], [[], 0]);
  await check(); assert.equal(fake.writes, 0); // לא אושרה, ולכן לא בוצעה
});

test("עריכה לא עוקפת כאב, גם כשהכאב דווח אחרי ההצעה, וגם לא תשובות בשאלון", async () => {
  const more = (s) => { s[0].exercises[0].weightKg = 21; };
  assert.equal((await edit(more)).status, "done");
  for (const p of await proposals()) await root().collection("proposals").doc(p.id).update({ status: "rejected" });
  const pain = root().collection("workouts").doc("p");
  await pain.set({ date: today, sessionId: "lower", status: "done", exercises: [], pain: [{ area: "knee" }] });
  const { where } = await refused("PAIN_BLOCKS_INCREASE", more); assert.deepEqual([where.exerciseId, where.weightKg], ["goblet-squat", 20]);
  await refused("PAIN_BLOCKS_INCREASE", (s) => { s[2].exercises[0].sets = 4; }); await refused("PAIN_BLOCKS_INCREASE", (s) => { s[2].exercises[0].reps = 11; });
  assert.equal((await edit((s) => { s[0].exercises[0].weightKg = 18; })).status, "done"); // הורדה מותרת
  for (const p of await proposals()) await root().collection("proposals").doc(p.id).update({ status: "rejected" });
  await pain.delete();
  for (const profile of [{ noTargets: true, pauseLoadChanges: false }, { noTargets: false, pauseLoadChanges: true }, {}]) {
    await root().collection("profile").doc("main").set(profile);
    await refused("NO_INCREASE", (s) => { s[1].exercises[0].weightKg = 26; });
  }
});

test("כמה עריכות ברצף לא מצטברות מעל הגבול, כי הוא נמדד מול התוכנית הקבועה", async () => {
  let { next } = await edit((s) => { s[1].exercises[0].weightKg = 27.5; }); // בדיוק 10%
  const up = asked((s) => { s[1].exercises[0].weightKg = 28; });
  assert.equal((await edit(null, { proposal: next, sessions: up })).code, "INCREASE_TOO_LARGE");
  assert.equal(await statusOf(next), "pending");
  const both = await edit(null, { proposal: next, sessions: asked((s) => { s[1].exercises[0].weightKg = 26; s[1].exercises[0].reps = 11; }) });
  assert.deepEqual([both.code, both.where.both], ["INCREASE_TOO_LARGE", true]);
});

test("זמנים: תפוס, עבר, מחוץ לשבוע, ושני אימונים חופפים", async () => {
  fake.add(CAL.dana, "x", day(3), "10:00", "11:00");
  await refused("NOT_FREE", (s) => { s[0].date = day(3); s[0].start = "10:30"; });
  assert.equal((await refused("NOT_FREE", (s) => { s[1].date = day(1); s[1].start = "18:30"; })).where.sessionId, "upper"); // חופף לתחתון
  await refused("NOT_FREE", (s) => { s[0].start = "21:30"; });
  await refused("OUTSIDE_WEEK", (s) => { s[0].date = day(7); }); await refused("OUTSIDE_WEEK", (s) => { s[0].date = day(-1); });
  const past = await propose("pending", { expiresAt: at(Date.now() - 1000) });
  await request({ kind: "edit", proposalId: past.id, sessions: asked((s) => s.pop()) }); await check(); assert.equal((await requestOf()).code, "EDIT_TOO_LATE");
});

test("48 שעות בין אימונים של אותה קבוצת שרירים: בדיוק 48 מותר, 47 לא, ובטן לא נספרת", async () => {
  // תחתון ביום 1 ב-18:00, רגליים: אותה קבוצה (קדמת הירך)
  const { where } = await refused("REST_TOO_SHORT", (s) => { s[2].date = day(3); s[2].start = "17:00"; });
  assert.deepEqual(where, { sessionId: "legs", otherId: "lower" });
  await refused("REST_TOO_SHORT", (s) => { s[2].date = day(2); s[2].start = "20:00"; });
  assert.equal((await edit((s) => { s[2].date = day(3); })).status, "done"); // עליון ביום 2 צמוד, עם פלאנק משותף
});

test("ימים צמודים בתוכנית: אפשר לערוך הצעה כזאת, אבל לא לקרב יותר", async () => {
  const plan = structuredClone(PLAN); plan.sessions[2].weekday = 2; await root().collection("trainingPlan").doc("current").set(plan);
  const near = (start) => (s) => { s[1].date = day(3); s[2].date = day(2); s[2].start = start; };
  const { where } = await refused("REST_TOO_SHORT", near("17:30")); assert.deepEqual(where, { sessionId: "legs", otherId: "lower", hours: 24 });
  assert.equal((await edit(near("18:00"))).status, "done");
});

test("קלט שלא מהאפליקציה: תרגיל זר, אימון זר, שדה נוסף ומספרים לא תקינים נדחים", async () => {
  for (const bad of [
    (s) => { s[0].exercises[0].exerciseId = "leg-press"; }, // קיים בתוכנית, אבל לא באימון הזה
    (s) => { s[0].sessionId = "x"; }, (s) => { s[0].minutes = 200; }, (s) => { s[0].exercises[0].name = "<b>"; }, (s) => { s[0].exercises = []; },
    (s) => { s[0].exercises[0].weightKg = -1; }, (s) => { s[0].exercises[0].sets = 2.5; }, (s) => { s[0].exercises[0].reps = "10"; }, (s) => { s[0].start = "25:00"; }, (s) => { s[0].date = "2027-02-31"; },
  ]) await refused("BAD_EDIT", bad);
  await refused("BAD_SESSION", (s) => { s.push(s[0]); }); await refused("BAD_SESSION", (s) => { s[0].exercises.push(s[0].exercises[0]); });
  await refused("BAD_EDIT", null, { sessions: ["x"] }); await refused("NO_CHANGE", () => {});
});

test("עריכה מול החלטה אחרת: הצעה שאושרה, נדחתה או לא קיימת לא נערכת", async () => {
  for (const status of ["approved", "rejected", "done"]) {
    const ref = await propose(status); if (status === "approved") await ref.update({ decidedAt: at(0) });
    const { code } = await edit((s) => s.pop(), { proposal: ref }); assert.equal(code, "NOT_PENDING"); assert.equal(await statusOf(ref), status);
  }
  await request({ kind: "edit", proposalId: "none", sessions: [] }); await check(); assert.equal((await requestOf()).code, "NOT_PENDING");
  // האישור הגיע בזמן שהשרת בודק: האישור קובע
  const ref = await propose(); fake.onList = async () => { fake.onList = undefined; await ref.update({ status: "approved", decidedAt: at(0) }); };
  const { code } = await edit((s) => s.pop(), { proposal: ref }); assert.deepEqual([code, await statusOf(ref)], ["NOT_PENDING", "approved"]);
  assert.ok((await proposals()).every((p) => !p.editedFrom));
});

test("עריכה כשהיומן לא זמין לא נשמרת, וההצעה נשארת", async () => {
  fake.down = [CAL.dana]; await refused("CALENDAR_NOT_SHARED", (s) => s.pop());
});

// ---- הקובץ של GitHub ----
test("GitHub: רק מהענף הראשי, בלי Pull Request, התזמון מריץ check בלבד, והריצות מחכות בתור", () => {
  const yml = readFileSync(new URL("../../.github/workflows/agent-proposal.yml", import.meta.url), "utf8");
  assert.doesNotMatch(yml, /^\s*(pull_request|push|issue)\w*:/m);
  assert.match(yml, /if: github\.ref == 'refs\/heads\/main'/); assert.match(yml, /TASK: \$\{\{ inputs\.task \|\| 'check' \}\}/);
  assert.match(yml, /concurrency:\n {2}group: agent\n[^\n]*\n {2}queue: max/); assert.match(yml, /permissions:\n {2}contents: read\n/);
});
