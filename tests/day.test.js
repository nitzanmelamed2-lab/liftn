// שבוע ויום אחד (UX-15): החישובים. המסכים נבדקים ב-tests/e2e.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { trainingOn, weekOf, weeksBetween } from "../app/day.js";

const session = (sessionId, weekday) => ({ sessionId, name: sessionId, weekday, exercises: [] });
const plan = { sessions: [session("a", 0), session("b", 3)], activities: [{ type: "yoga", weekday: 5 }] };
const gym = (date, more) => ({ id: date, date, sessionId: "a", name: "a", status: "done", exercises: [], pain: [], ...more });
const moved = (date, type = "walk") => ({ id: date + type, date, type, minutes: 30, effort: "easy", createdAt: 0 });
const data = (more) => ({ plan, weeks: [], workouts: [], activities: [], ...more });
const MOST = { mostWorkouts: 60, mostActivities: 300 }, today = "2026-12-29"; // יום שלישי

test("השבוע שבין השנים: 27.12 עד 2.1, ורק היום מסומן כהיום", () => {
  const days = weekOf(data(), "2026-12-27", today);
  assert.deepEqual(days.map((d) => d.date.slice(5)), ["12-27", "12-28", "12-29", "12-30", "12-31", "01-01", "01-02"]);
  assert.deepEqual(days.filter((d) => d.now).map((d) => d.date), [today]);
  assert.equal(days[0].state, ""); assert.equal(days[3].state, "planned"); // עבר בלי רישום: בלי סימון
  for (const from of ["2026-12-20", "2027-01-03"]) assert.ok(weekOf(data(), from, today).every((d) => !d.now));
});

test("שבוע קודם: מה שנרשם בלבד. שבוע הבא: מה שמתוכנן", () => {
  const list = data({ workouts: [gym("2026-12-20")], activities: [moved("2026-12-25")] });
  assert.deepEqual(weekOf(list, "2026-12-20", today).map((d) => d.state), ["done", "", "", "", "", "done", ""]);
  assert.deepEqual(weekOf(list, "2027-01-03", today).map((d) => d.state), ["planned", "", "", "planned", "", "planned", ""]);
});

test("השבועות לבחירה מכסים בדיוק את הגבולות, גם מעבר לשנה", () => {
  const weeks = weeksBetween("2026-11-29", "2027-01-05");
  assert.equal(weeks.length, 6); assert.equal(weeks[0][0], "2026-11-29"); assert.equal(weeks.at(-1)[0], "2027-01-03"); assert.ok(weeks.every((w) => w.length === 7));
});

test("יום שעבר: מה שנרשם, בלי תוכנית שלא נפתחה. יום עתידי: מה שמתוכנן", () => {
  const list = data({ workouts: [gym("2026-12-27")], activities: [moved("2026-12-27")] });
  const past = trainingOn(list, "2026-12-27", today, MOST); assert.equal(past.workouts.length, 1); assert.equal(past.activities.length, 1); assert.deepEqual(past.planned, []);
  assert.deepEqual(trainingOn(data(), "2026-12-27", today, MOST).planned, []);
  assert.deepEqual(trainingOn(list, "2026-12-30", today, MOST).planned.map((x) => x.sessionId), ["b"]);
  assert.deepEqual(trainingOn(list, "2027-01-01", today, MOST).planned.map((x) => x.type), ["yoga"]);
  const friday = "2027-01-01"; assert.deepEqual(trainingOn(data({ activities: [moved(friday, "home-yoga")] }), friday, friday, MOST).planned, []); // כבר נרשם היום
  assert.equal(trainingOn(data({ plan: null }), "2026-12-30", today, MOST).planned.length, 0);
});

test("אימון שכבר לא בטלפון: כשהמכסה מלאה, יום ישן הוא לא ידוע", () => {
  const full = Array.from({ length: 60 }, (_, i) => gym(i < 30 ? "2026-12-20" : "2026-12-22", { id: String(i) })), cut = (workouts, date) => trainingOn(data({ workouts }), date, today, MOST).cut;
  assert.equal(cut(full, "2026-12-15"), true); assert.equal(cut(full, "2026-12-20"), true); // גם מאותו יום אולי נשמר רק חלק
  assert.equal(cut(full, "2026-12-21"), false); assert.equal(cut(full.slice(1), "2026-12-15"), false); assert.equal(cut(full, "2026-12-30"), false);
});

test("המכסות בדף היום זהות למה שנטען מהחשבון", async () => {
  const read = (path) => readFile(new URL(`../app/${path}`, import.meta.url), "utf8"), remote = await read("data.js"), page = await read("screens/day.js");
  assert.equal(page.match(/mostWorkouts: (\d+)/)[1], remote.match(/const WORKOUTS = (\d+)/)[1]); assert.equal(page.match(/mostActivities: (\d+)/)[1], remote.match(/const MANY_ACTIVITIES = (\d+)/)[1]);
});
