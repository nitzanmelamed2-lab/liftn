import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAccount } from "../accounts.js";
import { nextWeek, startOfDayInIsrael } from "../dates.js";
import { availability, checkLoad, checkSchedule } from "../limits.js";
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
  load(one("shoulder-press", 3, 10, 16.5));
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

test("השבוע הבא מתחיל ביום ראשון שעוד לא התחיל, לפי שעון ישראל", () => {
  assert.deepEqual(nextWeek("2026-12-27"), week);
  assert.deepEqual(nextWeek("2027-01-02"), week);
  assert.equal(startOfDayInIsrael("2027-01-03").toISOString(), "2027-01-02T22:00:00.000Z");
  assert.equal(startOfDayInIsrael("2027-07-04").toISOString(), "2027-07-03T21:00:00.000Z");
});

test("AGT-10: משתמש אחד, יומן אחד", () => {
  assert.deepEqual(resolveAccount("dana\nnoa\n", "2"), { uid: "noa", calendarId: "test-calendar-2" });
  assert.throws(() => resolveAccount("dana dana", "1"), code("DUPLICATE_TEST_USERS"));
  assert.throws(() => resolveAccount("dana", "2"), code("UNKNOWN_ACCOUNT"));
  assert.throws(() => resolveAccount("", "1"), code("NO_TEST_USERS"));
  assert.throws(() => resolveAccount("a/b", "1"), code("BAD_TEST_USERS"));
});
