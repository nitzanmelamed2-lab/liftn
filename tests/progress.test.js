// מסך "התקדמות" (WRK-10, PRG-02, PRG-03): החישובים והגרף.
import assert from "node:assert/strict";
import { test } from "node:test";
import { exerciseSeries, monthStart, recentActivities, recordedExercises } from "../app/progress/series.js";
import { axisRange, curve, nearest, place, rangeOf } from "../app/ui/chart.js";

const workout = (date, exercises, more) => ({ id: date, date, status: "done", exercises, pain: [], ...more });
const did = (exerciseId, ...sets) => ({ exerciseId, name: exerciseId, sets: sets.map(([weightKg, reps]) => ({ weightKg, reps })) });
const pick = (workouts, id) => exerciseSeries(workouts, id).entries.map((x) => [x.date, x.weightKg, x.reps]);

test("תרגיל עם משקל: המשקל הגבוה, והחזרות באותו סט. מהישן לחדש", () => {
  const list = [workout("2026-12-20", [did("leg-press", [40, 12], [50, 8], [50, 9], [45, 15])]), workout("2026-12-10", [did("leg-press", [40, 10])])];
  assert.deepEqual(pick(list, "leg-press"), [["2026-12-10", 40, 10], ["2026-12-20", 50, 9]]); assert.equal(exerciseSeries(list, "leg-press").loaded, true);
  assert.equal(exerciseSeries(list, "leg-press").entries[1].sets.length, 4);
});

test("המשקל השתנה בין הסטים: החזרות תמיד מהסט של המשקל שמוצג", () => {
  assert.deepEqual(pick([workout("2026-12-20", [did("goblet-squat", [12, 15], [14, 12], [14, 10])])], "goblet-squat"), [["2026-12-20", 14, 12]]);
});

test("אימון בלי משקל, בתרגיל שיש בו משקלים: ברשימה ולא בגרף. שדה ריק נשמר כ-0", () => {
  const list = [workout("2026-12-01", [did("leg-press", [40, 10])]), workout("2026-12-08", [did("leg-press", [0, 12])]), workout("2026-12-15", [did("leg-press", [undefined, 9])]), workout("2026-12-20", [did("leg-press", [0, 15], [45, 8])])];
  const { points, entries, unweighted } = exerciseSeries(list, "leg-press");
  assert.deepEqual(points.map((x) => [x.date, x.weightKg, x.reps]), [["2026-12-01", 40, 10], ["2026-12-20", 45, 8]]); assert.equal(entries.length, 4); assert.equal(unweighted, 2);
  assert.equal(exerciseSeries(list.slice(0, 3), "leg-press").points.length, 1);
});

test("תרגיל עם שדה משקל שאף פעם לא מולא: הגובה הוא החזרות", () => {
  const { loaded, points, unweighted } = exerciseSeries([workout("2026-12-20", [did("leg-press", [0, 12], [0, 14])])], "leg-press");
  assert.equal(loaded, false); assert.deepEqual(points.map((x) => x.reps), [14]); assert.equal(unweighted, 0);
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

test("פעילויות לפי הדקות, מהרבה למעט", () => {
  const sum = recentActivities([["walk", 10], ["walk", 10], ["run", 50]].map(([type, minutes]) => ({ date: "2026-12-30", type, minutes })), "2026-12-31"); assert.deepEqual(sum.types.map((x) => [x.type, x.count, x.minutes]), [["run", 1, 50], ["walk", 2, 20]]);
});

test("חודש אחרון: 30 ימים, כולל היום", () => { assert.equal(monthStart("2026-12-31"), "2026-12-02"); assert.equal(monthStart("2027-01-10"), "2026-12-12"); });

// הנקודות על הקו, צפופות, מתוך ה-path עצמו
function along(path) {
  const all = []; let from;
  for (const [, letter, rest] of path.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = rest.trim().split(" ").map(Number), to = n.slice(-2); assert.ok(n.every(Number.isFinite), path);
    if (letter === "C") for (let t = 0; t <= 1; t += 0.05) all.push([0, 1].map((k) => (1 - t) ** 3 * from[k] + 3 * (1 - t) ** 2 * t * n[k] + 3 * (1 - t) * t * t * n[2 + k] + t ** 3 * to[k]));
    all.push(to); from = to;
  }
  return all;
}
test("הקו המעוגל עובר בכל נקודה ולא חורג ממנה: 2, 30 ו-200 נקודות, ערכים זהים, ואותו זמן", () => {
  const DAY = 864e5, wild = (n) => Array.from({ length: n }, (_, i) => ({ at: (i + (i * 7919 % 13) / 20) * DAY, value: 60 + (i * 7919) % 11 }));
  const same = Array.from({ length: 10 }, (_, i) => ({ at: i * DAY, value: 65 })), twice = [{ at: 0, value: 60 }, { at: DAY, value: 66 }, { at: DAY, value: 61 }, { at: DAY + 60000, value: 64 }, { at: 9 * DAY, value: 62 }];
  for (const points of [wild(2), wild(30), wild(200), same, twice, twice.slice(1, 3)]) {
    const at = place(points, axisRange(points.map((p) => p.value), 6)), path = curve(at), line = along(path);
    for (const p of at) assert.ok(path.includes(`${p.x.toFixed(3)} ${p.y.toFixed(3)}`));
    for (const [x, y] of line) {
      const near = at.slice(1).some((q, i) => { const p = at[i], e = 0.01; return x >= p.x - e && x <= q.x + e && y >= Math.min(p.y, q.y) - e && y <= Math.max(p.y, q.y) + e; });
      assert.ok(near, `${points.length}: ${x},${y}`);
    }
  }
});

test("הנקודה הקרובה: לפי הרוחב, ובאותו זמן לפי הגובה", () => {
  const at = [{ x: 0, y: 50 }, { x: 40, y: 10 }, { x: 100, y: 90 }]; assert.deepEqual([-9, 19, 21, 69, 71, 120].map((x) => nearest(at, x, 0)), [0, 0, 1, 1, 2, 2]);
  assert.equal(nearest([{ x: 50, y: 100 }, { x: 50, y: 0 }], 50, 90), 0); assert.equal(nearest([{ x: 50, y: 100 }, { x: 50, y: 0 }], 50, 10), 1);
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
