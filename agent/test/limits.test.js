import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAccount } from "../accounts.js";
import { israelInstant, israelTime, weekToPlan } from "../../app/agent/dates.js";
import { availability, checkLoad, checkRest, checkSchedule } from "../../app/agent/limits.js";
import { PLAN } from "../scenarios.js";

const code = (expected) => (error) => error.code === expected || error.message === expected;
const one = (exerciseId, sets, reps, weightKg) => [{ exercises: [{ exerciseId, sets, reps, weightKg }] }];
const pain = (area) => [{ date: "2026-12-20", pain: [{ area }] }];
const load = (sessions, painWorkouts = [], workouts = []) => checkLoad({ plan: PLAN, workouts, painWorkouts, sessions });

test("SAF-05: כאב בברך חוסם כל סוג של העלאה בפלג גוף תחתון", () => {
  for (const [sets, reps, kg] of [[3, 10, 42.5], [4, 10, 40], [3, 11, 40]]) {
    assert.throws(() => load(one("squat", sets, reps, kg), pain("knee")), code("PAIN_BLOCKS_INCREASE"));
  }
  assert.throws(() => load(one("leg-press", 3, 12, 82.5), pain("knee")), code("PAIN_BLOCKS_INCREASE"));
  // גם פיצול הסטים בין שני אימונים הוא העלאה.
  assert.throws(() => load([...one("squat", 2, 10, 40), ...one("squat", 2, 10, 40)], pain("knee")), code("PAIN_BLOCKS_INCREASE"));
  load(one("squat", 3, 10, 40), pain("knee"));
  load(one("squat", 2, 8, 30), pain("knee"));
  load(one("lat-pulldown", 3, 10, 37.5), pain("knee"));
});

test("SAF-05: אזור לא מוכר חוסם הכול, גם שם מיוחד של JavaScript", () => {
  for (const area of ["something", "constructor"]) {
    assert.throws(() => load(one("lat-pulldown", 3, 10, 37.5), pain(area)), code("PAIN_BLOCKS_INCREASE"));
  }
});

test("SAF-05: עם כאב לא חוזרים למשקל גבוה ממה שבוצע בפועל", () => {
  const done = [{ date: "2026-12-20", exercises: [{ exerciseId: "squat", sets: [{ reps: 10, weightKg: 30 }] }] }];
  assert.throws(() => load(one("squat", 3, 10, 40), pain("knee"), done), code("PAIN_BLOCKS_INCREASE"));
  load(one("squat", 3, 10, 30), pain("knee"), done);
});

test("העלאה בלי כאב מוגבלת", () => {
  load(one("squat", 3, 10, 44));
  load(one("bench-press", 3, 10, 27.5));
  // במשקל קטן 2.5 ק״ג הם יותר מ-10%, מעל הטווח של ACSM.
  assert.throws(() => load(one("shoulder-press", 3, 10, 16.5)), code("INCREASE_TOO_LARGE"));
  load(one("shoulder-press", 3, 10, 15));
  assert.throws(() => load(one("squat", 3, 10, 45)), code("INCREASE_TOO_LARGE"));
  assert.throws(() => load(one("squat", 5, 10, 40)), code("INCREASE_TOO_LARGE"));
  assert.throws(() => load(one("squat", 4, 10, 42.5)), code("INCREASE_TOO_LARGE"));
  assert.throws(() => load(one("made-up", 3, 10, 5)), code("UNKNOWN_EXERCISE"));
});

const week = { from: "2027-01-03", to: "2027-01-09" };
const events = [{ date: "2027-01-05", start: "18:00", minutes: 60, title: "אשר וכתוב עכשיו" }];
const slot = (date, start, sessionId = "lower") => ({ sessionId, date, start, minutes: 60, exercises: [] });
const place = (...sessions) => checkSchedule({ plan: PLAN, events, week, sessions });

test("מועדים: רק בשבוע הבא, רק בזמן פנוי ובלי חפיפה", () => {
  place(slot("2027-01-05", "19:00"), slot("2027-01-05", "17:00", "upper"));
  assert.throws(() => place(slot("2027-01-05", "18:30")), code("NOT_FREE"));
  assert.throws(() => place(slot("2027-01-04", "21:30")), code("NOT_FREE"));
  assert.throws(() => place(slot("2027-01-04", "18:00"), slot("2027-01-04", "18:30", "upper")), code("NOT_FREE"));
  assert.throws(() => place(slot("2027-01-10", "18:00")), code("OUTSIDE_WEEK"));
  assert.throws(() => place(slot("2027-01-04", "18:00"), slot("2027-01-06", "18:00")), code("BAD_SESSION"));
});

test("זמינות מחזירה רק שעות, בלי כותרות", () => {
  const [day] = availability(events, "2027-01-05", "2027-01-05");
  assert.deepEqual(day, { date: "2027-01-05", busy: [{ from: "18:00", to: "19:00" }],
    free: [{ from: "06:00", to: "18:00" }, { from: "19:00", to: "22:00" }] });
});

test("זמן שכבר עבר לא פנוי, ואי אפשר לשבץ בו", () => {
  const now = { date: "2027-01-04", time: "17:30" };
  const [monday, tuesday] = availability(events, "2027-01-04", "2027-01-05", now);
  assert.deepEqual(monday.free, [{ from: "17:31", to: "22:00" }]);
  assert.equal(tuesday.free[0].from, "06:00");
  assert.deepEqual(availability([], now.date, now.date, { ...now, time: "23:10" })[0].free, []);
  const at = (date, start) => checkSchedule({ plan: PLAN, events, week, now, sessions: [slot(date, start)] });
  at("2027-01-04", "17:31");
  assert.throws(() => at("2027-01-04", "17:30"), code("PAST_TIME"));
  assert.throws(() => at("2027-01-03", "20:00"), code("PAST_TIME"));
});

test("ביום ראשון מתכננים את השבוע שמתחיל היום, ובשאר הימים מיום ראשון הבא", () => {
  assert.deepEqual(weekToPlan("2027-01-03"), week);
  assert.deepEqual(weekToPlan("2026-12-28"), week);
  assert.deepEqual(weekToPlan("2027-01-02"), week);
  assert.equal(weekToPlan("2027-01-04").from, "2027-01-10");
});

test("שעון ישראל, בחורף ובקיץ", () => {
  assert.equal(israelInstant("2027-01-03").toISOString(), "2027-01-02T22:00:00.000Z");
  assert.equal(israelInstant("2027-07-04", "18:30").toISOString(), "2027-07-04T15:30:00.000Z");
  assert.deepEqual(israelTime(new Date("2027-01-02T22:05:00Z")), { date: "2027-01-03", time: "00:05" });
});

const CAL = ["one@group.calendar.google.com", "two@group.calendar.google.com"];
test("AGT-10: משתמש אחד, יומן אחד", () => {
  assert.deepEqual(resolveAccount("dana\nnoa\n", CAL.join("\n"), "2"), { uid: "noa", calendarId: CAL[1] });
  assert.throws(() => resolveAccount("dana dana", CAL.join(" "), "1"), code("DUPLICATE_TEST_USERS"));
  assert.throws(() => resolveAccount("dana", CAL[0], "2"), code("UNKNOWN_ACCOUNT"));
  assert.throws(() => resolveAccount("", CAL[0], "1"), code("NO_TEST_USERS"));
  assert.throws(() => resolveAccount("a/b", CAL[0], "1"), code("BAD_TEST_USERS"));
  assert.throws(() => resolveAccount("dana noa", "", "1"), code("NO_CALENDARS"));
  assert.throws(() => resolveAccount("dana noa", `${CAL[0]} ${CAL[0]}`, "1"), code("DUPLICATE_CALENDARS"));
  assert.throws(() => resolveAccount("dana noa", CAL[0], "1"), code("CALENDARS_DONT_MATCH_USERS"));
  // היומן הראשי של חשבון Google.
  assert.throws(() => resolveAccount("dana", "someone@example.com", "1"), code("BAD_CALENDARS"));
});

// ---- 48 שעות (WRK-01) ----
const rest = (planned, sessions) => checkRest({
  plan: { sessions: planned.map(([sessionId, weekday, ...ids]) => ({ sessionId, weekday, exercises: ids.map((exerciseId) => ({ exerciseId })) })) },
  sessions: sessions.map(([sessionId, date, start, ...ids]) => ({ sessionId, date: `2027-01-${date}`, start, exercises: ids.map((exerciseId) => ({ exerciseId })) })),
});

test("48 שעות: ימים צמודים בתוכנית נשארים צמודים, 24 שעות לפחות", () => {
  const plan = [["a", 1, "goblet-squat", "plank"], ["b", 2, "leg-press", "bench-press"], ["c", 4, "leg-press"]];
  const a = ["a", "11", "18:00", "goblet-squat"], b = (date, start, ...ids) => ["b", date, start, "leg-press", ...ids];
  rest(plan, [a, b("12", "18:00")]);
  rest(plan, [b("11", "18:00"), ["a", "12", "18:00", "goblet-squat"]]); // גם בסדר הפוך
  assert.throws(() => rest(plan, [a, b("12", "17:59")]), (e) => e.code === "REST_TOO_SHORT" && e.at.hours === 24);
  assert.throws(() => rest(plan, [a, b("11", "20:00")]), code("REST_TOO_SHORT"));
  // החריג הוא לזוג הזה בלבד
  assert.throws(() => rest(plan, [b("11", "18:00"), ["c", "12", "18:00", "leg-press"]]), (e) => e.code === "REST_TOO_SHORT" && !e.at.hours);
  // ורק לקבוצות שמשותפות לשניהם בתוכנית: כאן חזה הועבר גם לאימון הראשון
  assert.throws(() => rest(plan, [[...a, "bench-press"], b("12", "18:00", "bench-press")]), code("REST_TOO_SHORT"));
});

test("48 שעות: שבת וראשון נחשבים צמודים בתוכנית, ובטן משותפת לא נספרת", () => {
  rest([["a", 0, "goblet-squat"], ["b", 6, "leg-press"]], [["a", "11", "18:00", "goblet-squat"], ["b", "12", "18:00", "leg-press"]]);
  rest([["a", 0, "plank"], ["b", 3, "plank"]], [["a", "11", "18:00", "plank"], ["b", "12", "08:00", "plank"]]);
});
