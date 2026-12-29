// המצב של הסוכן (UX-07), והשבוע שבוצע מול התוכנית הקבועה.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAgent } from "../app/agent/state.js";
import { agentState, onToday, pollEvery, proposalState, STATES } from "../app/agent/status.js";
import { painNow } from "../app/workouts/log.js";
import { buildPlan } from "../app/workouts/plan.js";
import { comingUp, isAdapted, thisWeek, weekApplies } from "../app/workouts/week.js";

const NOW = Date.parse("2027-01-08T10:00:00Z"), min = 60_000, TODAY = "2027-01-08";
const proposal = (more) => ({ id: "p", runId: "r1", status: "pending", createdAt: NOW - 60 * min, expiresAt: NOW + 48 * 60 * min, weekFrom: "2027-01-10", weekTo: "2027-01-16", eventCount: 2, ...more });
const run = (more) => ({ id: "r1", status: "done", runType: "proposal", startedAt: NOW - 65 * min, ...more });
const state = (p, r, question = null) => agentState({ proposal: p, question, run: r }, NOW);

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
  const calls = [], expiresAt = Date.now() + 1e8, remote = { access: false, async hasAccess() { calls.push("access"); if (this.down) throw new Error("x"); return this.access; }, async loadProposals() { calls.push("proposals"); return [proposal({ expiresAt })]; }, async loadQuestion() { return null; }, async loadRuns() { return []; } };
  let changes = 0;
  const agent = createAgent({ remote, onChange: () => { changes++; } });
  assert.equal(agent.access(), null);
  await agent.refresh(); assert.equal(agent.access(), false); assert.deepEqual(calls, ["access"]);
  remote.access = true; await agent.refresh(); assert.equal(agent.state().key, "pending");
  const before = changes; await agent.refresh(); assert.equal(changes, before);
  remote.down = true; await agent.refresh(); assert.ok(agent.failed()); assert.equal(agent.state().key, "pending");
  remote.down = false; const last = agent.refresh(), count = changes; agent.close(); await last; assert.equal(changes, count);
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
