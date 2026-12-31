// המצב של הסוכן (UX-07), והשבוע שבוצע מול התוכנית הקבועה.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAgent } from "../app/agent/state.js";
import { checkEdit, editText, refusedText } from "../app/agent/edit.js";
import { agentState, canAsk, onToday, pollEvery, proposalState, STATES } from "../app/agent/status.js";
import { MEDICAL } from "../app/agent/medical.js";
import { triggerAgent } from "../app/agent/trigger.js";
import { WORKER_URL } from "../app/chat/client.js";
import { painNow } from "../app/workouts/log.js";
import { buildPlan } from "../app/workouts/plan.js";
import { comingUp, isAdapted, thisWeek, weekApplies } from "../app/workouts/week.js";

const NOW = Date.parse("2027-01-08T10:00:00Z"), min = 60_000, TODAY = "2027-01-08";
const proposal = (more) => ({ id: "p", runId: "r1", status: "pending", createdAt: NOW - 60 * min, expiresAt: NOW + 48 * 60 * min, weekFrom: "2027-01-10", weekTo: "2027-01-16", eventCount: 2, ...more });
const run = (more) => ({ id: "r1", status: "done", runType: "proposal", startedAt: NOW - 65 * min, ...more });
const state = (p, r, question = null, request = null, autoSince = NOW - 600 * min) => agentState({ proposal: p, question, run: r, request, autoSince }, NOW);

test("כל סטטוס של הצעה מקבל מצב משלו, ו״אושרה״ לא נראית כמו ״בוצעה״ (AGT-04)", () => {
  for (const status of ["pending", "approved", "done", "failed", "expired", "rejected", "cancelled"]) assert.equal(state(proposal({ status, decidedAt: NOW - min }), run()).key, status);
  const [approved, done] = [STATES.approved, STATES.done];
  assert.notEqual(approved[0], done[0]); assert.notEqual(approved[1], done[1]);
  assert.match(approved[2], /היומן עוד לא עודכן/);
  assert.match(state(proposal({ status: "done", eventCount: 0 }), run()).text, /שבוע מנוחה/);
  // סטטוס לא מוכר לא מאפשר לאשר
  assert.equal(state(proposal({ status: "toString" }), run()).key, "expired");
});

test("הזמן עבר, או שהכתיבה התחילה", () => {
  assert.equal(proposalState(proposal({ expiresAt: NOW }), NOW).key, "expired");
  assert.equal(proposalState(proposal({ status: "approved", expiresAt: NOW - 1 }), NOW).key, "expired");
  assert.equal(proposalState(proposal({ status: "approved", writeStartedAt: NOW }), NOW).key, "executing");
  assert.match(proposalState(proposal({ status: "expired", expiredReason: "NOT_FREE" }), NOW).text, /הזמן נתפס/);
});

test("ריצות: פועלת, נתקעה ונכשלה, בלי להסתיר את ההצעה", () => {
  assert.equal(state(null, null).key, "idle");
  assert.equal(state(null, run({ status: "running", startedAt: NOW - min })).key, "planning");
  assert.equal(state(proposal({ status: "approved" }), run({ status: "running", runType: "execute", startedAt: NOW - min })).key, "executing");
  assert.equal(state(null, run({ status: "running", startedAt: NOW - 16 * min })).key, "failed");
  assert.match(state(null, run({ status: "failed", code: "CLAUDE_LIMIT" })).text, /מכסת הסוכן נגמרה/);
  const kept = state(proposal({ status: "approved", decidedAt: NOW - 10 * min }), run({ id: "r2", status: "failed", runType: "execute", startedAt: NOW - min }));
  assert.equal(kept.key, "approved"); assert.match(kept.text, /האישור שלך נשמר/);
  // ההצעה בוטלה כי הריצה שלה נכשלה
  assert.equal(state(proposal({ status: "expired" }), run({ status: "failed", code: "TIME_LIMIT" })).key, "failed");
  // כישלון ישן לא מסתיר הצעה חדשה
  assert.equal(state(proposal({ status: "rejected" }), run({ id: "r0", status: "failed" })).key, "rejected");
});

test("שאלה: מחכה, נענתה, או הוחלפה בהצעה חדשה", () => {
  const question = { id: "q", question: "?", why: "", createdAt: NOW - 30 * min };
  assert.equal(state(null, run(), question).key, "question");
  assert.equal(state(proposal(), run(), question).key, "question");
  const answered = state(null, run(), { ...question, answer: "x", answeredAt: NOW });
  assert.equal(answered.key, "idle"); assert.match(answered.text, /נשמרה/);
  assert.equal(state(proposal({ createdAt: NOW - min }), run(), question).key, "pending");
});

test("ב״היום״ רק מה שרלוונטי, ובודקים שוב רק כשיש למה לחכות", () => {
  const seen = (p, r) => onToday(state(p, r ?? run()), NOW, TODAY);
  assert.ok(seen(proposal())); assert.ok(seen(proposal({ status: "done" })));
  assert.ok(!seen(proposal({ status: "done", weekTo: "2027-01-07" }))); assert.ok(!seen(proposal({ status: "rejected" }))); assert.ok(!seen(null));
  assert.ok(seen(null, run({ status: "failed" }))); assert.ok(!seen(null, run({ status: "failed", startedAt: NOW - 3 * 864e5 })));
  assert.equal(pollEvery({ key: "pending" }), 0); assert.ok(pollEvery({ key: "planning" }) < pollEvery({ key: "approved" }));
});

test("חשבון רגיל לא קורא את נתוני הסוכן, תקלה שומרת את המצב, ואחרי יציאה לא מגיע עדכון", async () => {
  const calls = [], expiresAt = Date.now() + 1e8, remote = { access: false, async loadRequest() { return null; }, async loadAccess() { calls.push("access"); if (this.down) throw new Error("x"); return { enabled: this.access, autoSince: 1 }; }, async loadProposals() { calls.push("proposals"); return [proposal({ expiresAt })]; }, async loadQuestion() { return null; }, async loadRuns() { return []; } };
  let changes = 0;
  const agent = createAgent({ remote, onChange: () => { changes++; } });
  assert.equal(agent.access(), null);
  await agent.refresh(); assert.equal(agent.access(), false); assert.deepEqual(calls, ["access"]);
  remote.access = true; await agent.refresh(); assert.equal(agent.state().key, "pending");
  const before = changes; await agent.refresh(); assert.equal(changes, before);
  remote.down = true; await agent.refresh(); assert.ok(agent.failed()); assert.equal(agent.state().key, "pending");
  remote.down = false; const last = agent.refresh(), count = changes; agent.close(); await last; assert.equal(changes, count);
});

test("בקשות מהאפליקציה: מחכה, נבדקת, נכשלה ונתקעה, בלי להסתיר הצעה", () => {
  const ask = (more) => ({ kind: "week", status: "waiting", createdAt: NOW - min, ...more }), done = proposal({ status: "done" });
  assert.equal(state(done, run(), null, ask()).key, "waiting"); assert.match(state(done, run(), null, ask({ createdAt: NOW - 50 * min })).text, /עוד לא התחיל/);
  assert.equal(state(done, run(), null, ask({ status: "running", startedAt: NOW - min })).key, "planning");
  assert.equal(state(done, run(), null, ask({ status: "running", startedAt: NOW - 16 * min })).key, "failed");
  // כישלון של בקשה חדשה לא נעלם מאחורי הצעה ישנה שבוצעה
  const limit = state(done, run(), null, ask({ status: "failed", code: "DAILY_LIMIT", finishedAt: NOW })); assert.equal(limit.key, "failed"); assert.match(limit.text, /מחר/); assert.ok(canAsk(limit));
  assert.match(state(done, run(), null, ask({ status: "failed", code: "CLAUDE_LIMIT", finishedAt: NOW })).text, /מכסת הסוכן נגמרה/);
  assert.equal(state(proposal(), run(), null, ask({ status: "failed", code: "ACTIVE_PROPOSAL", finishedAt: NOW })).key, "pending");
  assert.equal(state(proposal({ createdAt: NOW }), run(), null, ask({ status: "failed", code: "STUCK", finishedAt: NOW - min })).key, "pending");
  const edit = ask({ kind: "edit", proposalId: "p" }); assert.equal(state(proposal(), run(), null, edit).key, "checking");
  const refused = state(proposal(), run(), null, { ...edit, status: "failed", code: "NOT_FREE", finishedAt: NOW }); assert.equal(refused.key, "pending"); assert.match(refused.text, /המקורית עדיין מחכה/);
  for (const key of ["waiting", "checking", "planning", "pending", "approved", "question", "executing"]) assert.ok(!canAsk({ key }));
});

test("אושרה: ביצוע לבד, אישור ישן, יומן לא זמין ומכסה, כל אחד במילים שלו", () => {
  const approved = proposal({ status: "approved", decidedAt: NOW - 10 * min }), text = (p, r = run(), since) => state(p, r, null, null, since).text;
  assert.match(text(approved), /יתחיל לבד/); assert.match(text(approved, run(), NOW - 5 * min), /לא תבוצע לבד/); assert.match(text(approved, run(), null), /לא תבוצע לבד/);
  assert.match(text({ ...approved, calendarDownAt: NOW }), /היומן לא היה זמין, ולכן לא עודכן/);
  assert.match(text(approved, run({ id: "r2", status: "failed", code: "CLAUDE_LIMIT", runType: "execute", startedAt: NOW - min })), /מכסת הסוכן נגמרה.*ננסה שוב/);
  assert.match(proposalState(proposal({ status: "failed", failedReason: "NOT_WRITTEN" }), NOW).text, /שום דבר לא נכתב/); assert.match(proposalState(proposal({ status: "failed" }), NOW).text, /ייתכן שחלק/);
  assert.match(proposalState(proposal({ status: "expired", expiredReason: "EDITED" }), NOW).text, /נערכה/);
});

test("ההפעלה קורית אחרי השמירה, וכישלון שלה לא מבטל אותה", async () => {
  const log = [], save = (name) => async () => { log.push(name); }, remote = { loadAccess: async () => ({ enabled: true, autoSince: 1 }), loadProposals: async () => [], loadQuestion: async () => null, loadRuns: async () => [], loadRequest: async () => null, decide: save("decide"), answer: save("answer"), cancel: save("cancel"), request: async ({ kind }) => { log.push(kind); } };
  let works = true; const agent = createAgent({ remote, trigger: async () => { log.push("trigger"); return works; } }), take = () => log.splice(0);
  await agent.decide("p", "approved"); assert.deepEqual(take(), ["decide", "trigger"]);
  await agent.decide("p", "rejected"); await agent.cancel("p"); assert.deepEqual(take(), ["decide", "cancel"]);
  await agent.answer("q", "x"); assert.deepEqual(take(), ["answer", "week", "trigger"]);
  works = false; await agent.edit("p", []); assert.deepEqual(take(), ["edit", "trigger"]); assert.ok(agent.late());
  remote.request = async () => { throw new Error("denied"); };
  await assert.rejects(agent.askWeek()); assert.deepEqual(take(), []); assert.ok(!agent.acting()); // לא נשמר, ולכן לא מפעילים
  await agent.answer("q", "x"); assert.deepEqual(take(), ["answer"]); agent.close();
});

test("SAF-08: מה נחשב מידע רפואי בזיכרון ובתשובות, ואילו משפטים רגילים עוברים", () => {
  for (const text of ["הרופא אמר לנוח", "הייתי אצל רופאה", "הפיזיותרפיסט אמר להימנע מסקוואט", "פיזיותרפיסטית", "פניתי לאיש מקצוע", "דיברתי עם אשת מקצוע", "איש המקצוע אמר", "אורתופד", "לאורתופדית",
    "אני מקבלת טיפול רפואי", "הטיפול הרפואי הסתיים", "אני עדיין בטיפול", "יש לי דלקת", "כואב לי"]) assert.match(text, MEDICAL);
  for (const text of ["להשאיר את הסקוואט מושהה", "רק בבוקר", "שלושה אימונים, עד 45 דקות", "הטיפול בילדים הוא בערב", "יש לי טיפול פנים ביום שלישי", "מעדיפה מאמנת מקצועית", "יש לי יום עבודה ארוך, אני אשת מכירות", "המקצוע שלי דורש משמרות", "יותר תרגילי גב", "לא רוצה להתאמן בשבת"]) assert.doesNotMatch(text, MEDICAL);
});

test("פנייה ל-Worker: בלי תוכן, וניסיון נוסף אחד רק כשביקשו לחכות", async () => {
  const real = globalThis.fetch, sent = [], waits = [], user = { getIdToken: async () => "t" }, pause = async (ms) => { waits.push(ms); };
  const answers = (...list) => { globalThis.fetch = async (url, init) => { sent.push([url, init.method, init.body]); const next = list.shift(); if (!next) throw new Error("down"); return new Response(JSON.stringify(next[1]), { status: next[0] }); }; };
  try {
    answers([202, { started: true }]); assert.equal(await triggerAgent(user, { pause }), true); assert.deepEqual(sent.splice(0), [[`${WORKER_URL}/agent`, "POST", undefined]]);
    answers([429, { code: "TOO_SOON", retryAfter: 7 }], [202, {}]); assert.equal(await triggerAgent(user, { pause }), true); assert.deepEqual([waits, sent.splice(0).length], [[7500], 2]);
    for (const list of [[[429, { code: "TOO_SOON" }], [429, { code: "TOO_SOON" }]], [[503, { code: "NO_TRIGGER" }]], []]) { answers(...list); assert.equal(await triggerAgent(user, { pause }), false); }
  } finally { globalThis.fetch = real; }
});

test("בדיקת העריכה במסך: אותם גבולות כמו בשרת, עם הסבר ובלי מזהים", () => {
  const e = (exerciseId, region, weightKg) => ({ exerciseId, region, sets: 3, reps: 10, weightKg }), plan = { sessions: [{ sessionId: "a", exercises: [e("goblet-squat", "lower", 20)] }, { sessionId: "b", exercises: [e("leg-press", "lower", 60)] }] };
  const given = proposal({ busy: [{ date: "2027-01-12", start: "10:00", minutes: 60 }] }), session = (sessionId, date, start, exercise) => ({ sessionId, date, start, minutes: 60, exercises: [exercise] });
  const a = session("a", "2027-01-11", "18:00", e("goblet-squat", "lower", 20)), b = session("b", "2027-01-13", "18:00", e("leg-press", "lower", 60)), free = { noTargets: false, pauseLoadChanges: false };
  const check = (sessions, { workouts = [], profile = free } = {}) => checkEdit({ proposal: given, sessions, plan, workouts, profile, now: new Date(NOW) }), names = (id) => ({ a: "אימון א", b: "אימון ב", "goblet-squat": "סקוואט גביע" })[id];
  assert.equal(check([a, b]), null);
  assert.equal(check([{ ...a, date: "2027-01-12", start: "10:30" }]).code, "NOT_FREE"); assert.equal(check([{ ...a, date: "2027-01-17" }]).code, "OUTSIDE_WEEK");
  const rest = check([a, { ...b, start: "17:00" }]); assert.equal(rest.code, "REST_TOO_SHORT"); assert.match(refusedText(rest, names), /^אימון ב: פחות מ-48 שעות אחרי "אימון א"/);
  // צמודים כבר בתוכנית: 24 שעות, וגם ההסבר אומר 24
  const near = { sessions: plan.sessions.map((s, i) => ({ ...s, weekday: i + 1 })) }, close = (start) => checkEdit({ proposal: given, sessions: [a, { ...b, date: "2027-01-12", start }], plan: near, workouts: [], profile: free, now: new Date(NOW) });
  assert.equal(close("18:00"), null); assert.match(refusedText(close("17:00"), names), /^אימון ב: פחות מ-24 שעות אחרי "אימון א"/);
  const heavy = [{ ...a, exercises: [e("goblet-squat", "lower", 21)] }]; assert.equal(check(heavy), null);
  const pain = check(heavy, { workouts: [{ date: TODAY, pain: [{ area: "knee" }], exercises: [] }] }); assert.equal(pain.code, "PAIN_BLOCKS_INCREASE"); assert.match(editText(pain, names), /כאב.*20 ק״ג/);
  for (const profile of [{}, { noTargets: true, pauseLoadChanges: false }]) assert.equal(check(heavy, { profile }).code, "NO_INCREASE");
  for (const code of ["CALENDAR_DOWN", "NOT_PENDING", "BAD_EDIT", undefined]) assert.ok(editText({ code }, names).length > 10);
});

// ---- השבוע שבוצע ----
const { plan } = buildPlan({ days: [0, 2, 4], workoutTypes: ["gym"], gymDays: 3, goals: ["habit"], noTargets: false, pauseLoadChanges: false }, { experience: "some", since: "2026-12-20" });
const [first] = plan.sessions, up = (e) => ({ exerciseId: e.exerciseId, sets: e.sets + 1, reps: e.reps, weightKg: 50 });
const week = { weekFrom: "2027-01-03", planSince: "2026-12-20", sessions: [{ sessionId: first.sessionId, date: "2027-01-09", start: "08:00", minutes: 30, exercises: first.exercises.map(up) }] };

test("השבוע שבוצע מחליף רק את השבוע שלו, ואחריו חוזרים לתוכנית הקבועה", () => {
  const shown = thisWeek(plan, [week], [], TODAY).sessions;
  assert.deepEqual(shown.map((s) => [s.sessionId, s.weekday, s.minutes]), [[first.sessionId, 6, 30]]);
  assert.equal(shown[0].exercises[0].weightKg, 50); assert.equal(shown[0].exercises[0].name, first.exercises[0].name);
  assert.ok(isAdapted(plan, [week], TODAY)); assert.ok(!isAdapted(plan, [week], "2027-01-10"));
  assert.deepEqual(thisWeek(plan, [week], [], "2027-01-10").sessions, plan.sessions);
  assert.deepEqual(comingUp(plan, [week], [], TODAY).map((s) => [s.sessionId, s.in, !!s.adapted]), [[first.sessionId, 1, true], ...plan.sessions.slice(1).map((s) => [s.sessionId, s.weekday + 2, false])]);
});

test("תוכנית שנבנתה מחדש, אימון שכבר לא קיים או נתון שבור: התוכנית הקבועה", () => {
  for (const wrong of [{ ...week, planSince: "2027-01-01" }, { ...week, sessions: [{ ...week.sessions[0], sessionId: "x" }] }, { ...week, sessions: undefined }]) { assert.ok(!weekApplies(plan, wrong)); assert.deepEqual(thisWeek(plan, [wrong], [], TODAY).sessions, plan.sessions); }
});

test("כאב שדווח אחרי הביצוע: העומס באזור לא מעל התוכנית הקבועה (SAF-05)", () => {
  const workouts = [{ date: TODAY, status: "done", sessionId: "x", exercises: [], pain: [{ area: "knee" }] }];
  assert.ok(painNow(workouts, TODAY));
  const shown = thisWeek(plan, [week], workouts, TODAY).sessions[0].exercises, capped = shown.filter((e, i) => e.sets === first.exercises[i].sets);
  assert.ok(capped.length > 0 && capped.length < shown.length);
  assert.ok(capped.every((e) => e.weightKg <= (first.exercises.find((x) => x.exerciseId === e.exerciseId).weightKg)));
});
