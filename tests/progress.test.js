// מסך "התקדמות" (WRK-10, PRG-02, PRG-03): החישובים והגרף.
import assert from "node:assert/strict";
import { test } from "node:test";
import { exerciseSeries, recentActivities, recordedExercises } from "../app/progress/series.js";
import { axisRange, place, rangeOf } from "../app/ui/chart.js";

const workout = (date, exercises, more) => ({ id: date, date, status: "done", exercises, pain: [], ...more });
const did = (exerciseId, ...sets) => ({ exerciseId, name: exerciseId, sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })) });
const pick = (workouts, id) => exerciseSeries(workouts, id).entries.map((x) => [x.date, x.weightKg, x.reps]);

test("תרגיל עם משקל: המשקל הגבוה, והחזרות באותו סט. מהישן לחדש", () => {
  const list = [workout("2026-12-20", [did("leg-press", [40, 12], [50, 8], [50, 9], [45, 15])]), workout("2026-12-10", [did("leg-press", [40, 10])])];
  assert.deepEqual(pick(list, "leg-press"), [["2026-12-10", 40, 10], ["2026-12-20", 50, 9]]); assert.equal(exerciseSeries(list, "leg-press").loaded, true);
  assert.equal(exerciseSeries(list, "leg-press").entries[1].sets.length, 4);
  assert.deepEqual(pick([workout("2026-12-20", [did("leg-press", [0, 12])])], "leg-press"), [["2026-12-20", 0, 12]]);
});

test("משקל גוף, פלאנק וצעדים: הסט הארוך, בלי משקל", () => {
  for (const id of ["push-up", "plank", "lateral-band-walk", "bird-dog"]) { const list = [workout("2026-12-20", [did(id, [0, 20], [0, 35], [0, 30])])]; assert.equal(exerciseSeries(list, id).loaded, false, id); assert.deepEqual(pick(list, id), [["2026-12-20", 0, 35]]); }
});

test("תרגיל שדולג או אימון שבוטל לא מופיעים. תרגיל שהוחלף נשאר", () => {
  const list = [workout("2026-12-22", [did("plank")]), workout("2026-12-21", [did("leg-curl", [20, 10])], { status: "missed" }), workout("2026-12-20", [{ ...did("leg-press", [40, 10]), replacedBy: "hip-thrust" }, did("hip-thrust", [30, 8]), did("push-up", [0, 0])])];
  assert.deepEqual(recordedExercises(list).map((x) => x.exerciseId), ["leg-press", "hip-thrust"]);
  assert.deepEqual(pick(list, "leg-curl"), []);
});

test("שני אימונים באותו יום: שתי נקודות, לפי שעת ההתחלה", () => {
  const at = (hour) => Date.parse(`2026-12-20T${hour}:00:00Z`), list = [workout("2026-12-20", [did("plank", [0, 40])], { id: "b", startedAt: at("16") }), workout("2026-12-20", [did("plank", [0, 30])], { id: "a", startedAt: at("08") })];
  const { entries } = exerciseSeries(list, "plank"); assert.deepEqual(entries.map((x) => x.reps), [30, 40]); assert.ok(entries[0].at < entries[1].at);
});

test("PRG-03: ארבעה שבועות מיום ראשון, כולל הנוכחי, בסכום אחד", () => {
  const item = (date, type = "walk", minutes = 10) => ({ date, type, minutes }), today = "2026-12-31"; // יום חמישי
  const sum = recentActivities([item("2026-12-05"), item("2026-12-06"), item("2026-12-31", "other", 20), item("2026-12-20"), item("2027-01-01")], today);
  assert.deepEqual(sum, { from: "2026-12-06", count: 3, minutes: 40, types: [{ type: "walk", count: 2, minutes: 20 }, { type: "other", count: 1, minutes: 20 }] });
  assert.deepEqual(recentActivities([], today).types, []);
  assert.equal(recentActivities([item("2026-12-20", "new-type")], today).types.length, 1); // סוג לא מוכר לא נעלם מהרשימה
});

test("ציר: טווח של 6 לפחות, מספרים שלמים, אמצע שלם, ולא מתחת לאפס", () => {
  for (const values of [[65, 65.3], [65], [70, 70], [40, 90.5], [0, 0], [1, 2], [64.9, 71.1]]) {
    const [from, to] = axisRange(values, 6);
    assert.ok(Number.isInteger(from) && Number.isInteger((from + to) / 2) && from >= 0 && to - from >= 6, `${values}: ${from}-${to}`); assert.ok(from <= Math.min(...values) && to >= Math.max(...values), String(values));
  }
});

test("מיקום: הישן משמאל, לפי הזמן שעבר. ערכים זהים ו-200 נקודות", () => {
  const DAY = 864e5, points = [0, 1, 10].map((n) => ({ at: n * DAY, value: 5 }));
  assert.deepEqual(place(points, [2, 8]), [{ x: 0, y: 50 }, { x: 10, y: 50 }, { x: 100, y: 50 }]);
  assert.deepEqual(place([{ at: 5, value: 2 }, { at: 5, value: 8 }], [2, 8]), [{ x: 50, y: 100 }, { x: 50, y: 0 }]);
  const many = place(Array.from({ length: 200 }, (_, i) => ({ at: i * DAY, value: 60 + i % 5 })), [58, 66]); assert.ok(many.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100));
});

test("טווח התאריכים כתוב מהישן לחדש. שנה רק בטווח ארוך", () => {
  const point = (date) => ({ date, at: Date.parse(date) });
  assert.equal(rangeOf([point("2026-11-03"), point("2026-12-31")]).text, "מ-3.11 עד 31.12");
  assert.equal(rangeOf([point("2025-11-03"), point("2026-12-31")]).text, "מ-3.11.2025 עד 31.12.2026"); assert.equal(rangeOf([point("2026-12-31"), point("2026-12-31")]).text, "ב-31.12");
});
