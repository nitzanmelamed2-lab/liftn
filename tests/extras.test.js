// מה שנוסף ביד לשבוע (WRK-15): התאמת רישומים, מה לא נכנס, מנוחה, ושני מכשירים.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY, MOST, applyChange, leftOut, nearGym, pack, restLine, taken, unpack, withExtras } from "../app/activities/extras.js";
import { createExtrasStore } from "../app/activities/extras-store.js";
import { inLine, markDays, marksOn, planId, stillAhead, typeName } from "../app/activities/types.js";
import { trainingOn, weekOf } from "../app/day.js";
import { buildPlan } from "../app/workouts/plan.js";
import { comingUp } from "../app/workouts/week.js";

const T = "2026-12-30", W = 3; // יום רביעי
const extra = (id, type, weekday = W, label) => ({ id, type, weekday, ...(label && { label }) }), record = (id, type, more) => ({ id, type, date: T, minutes: 30, effort: "easy", ...more });
const gym = (weekday) => ({ sessionId: `s${weekday}`, name: "כל הגוף", weekday, exercises: [] }), yoga = { type: "yoga", weekday: W };
const marked = (planned, list) => planned.map((item) => marksOn(planned, list, T).get(item)?.id ?? null);

test("סימון אחד מסמן פעילות אחת, גם כששתיהן מאותו סוג", () => {
  const home = extra("x1", "home-yoga"), trx = extra("x2", "studio-trx");
  assert.deepEqual(marked([yoga, trx], [record("a", "studio-trx")]), [null, "a"]);
  assert.deepEqual(marked([yoga, home], [record("a", "home-yoga")]), [null, "a"]); // סוג זהה קודם להתאמה רחבה
  assert.deepEqual(marked([yoga, home], [record(planId("yoga", T), "home-yoga")]), [planId("yoga", T), null]); // סומן במפורש מהתוכנית
  assert.deepEqual(marked([yoga, home], [record("a", "home-yoga"), record("b", "studio-yoga")]), ["b", "a"]);
  assert.deepEqual(marked([yoga, home], [record("a", "walk"), record("b", "home-yoga", { date: "2026-12-29" })]), [null, null]);
  const dance = extra("x3", "other", W, "ריקוד"), climb = extra("x4", "other", W, "טיפוס"); assert.deepEqual(marked([dance, climb], [record("a", "other", { label: "טיפוס" })]), [null, "a"]);
  assert.deepEqual(stillAhead([{ ...gym(W), in: 0 }, { ...yoga, in: 0 }, { ...trx, in: 0 }, { ...trx, in: 6 }], [record("a", "studio-trx")], T).map((x) => x.sessionId ?? `${x.type}${x.in}`), ["s3", "yoga0", "studio-trx6"]);
});

test("יום עם שני אימונים הוא ״בוצע״ רק כששניהם בוצעו, ויום שעבר לא חוזר להיות מתוכנן", () => {
  const plan = { sessions: [gym(W)], activities: [extra("x2", "studio-trx")] }, state = (day, list, today = T) => markDays([{ date: T, weekday: W, state: day }], list, plan, today)[0].state;
  assert.equal(state("planned", [record("a", "studio-trx")]), "planned"); // חדר הכושר עוד לא
  assert.equal(state("done", []), "planned"); assert.equal(state("done", [record("a", "studio-trx")]), "done"); assert.equal(state("done", [], "2026-12-31"), "done");
  const data = { plan, weeks: [], workouts: [{ id: "w", date: T, sessionId: "s3", status: "done", pain: [], exercises: [] }], activities: [] }, most = { mostWorkouts: 60, mostActivities: 300 };
  assert.equal(weekOf(data, "2026-12-27", T)[W].state, "planned"); assert.deepEqual(trainingOn(data, T, T, most).planned.map((x) => x.id), ["x2"]);
  assert.deepEqual(trainingOn({ ...data, workouts: [], activities: [record("a", "studio-trx")] }, T, T, most).planned.map((x) => x.sessionId), ["s3"]);
});

test("שבוע שהסוכן התאים מחליף רק את אימוני חדר הכושר. מה שנוסף ביד נשאר", () => {
  const plan = withExtras({ basis: { since: "2026-12-01" }, sessions: [gym(W)], activities: [] }, [extra("x1", "studio-trx", 4)]), weeks = [{ weekFrom: "2026-12-27", planSince: "2026-12-01", sessions: [{ sessionId: "s3", date: "2027-01-01", minutes: 40, exercises: [] }] }];
  const on = (date) => trainingOn({ plan, weeks, workouts: [], activities: [] }, date, T, { mostWorkouts: 60, mostActivities: 300 }).planned.map((x) => x.sessionId ?? x.id);
  assert.deepEqual(["2026-12-30", "2026-12-31", "2027-01-01"].map(on), [[], ["x1"], ["s3"]]); assert.deepEqual(comingUp(plan, weeks, [], T).map((x) => x.sessionId ?? x.id), ["x1", "s3"]);
});

test("מה לא נכנס: לפי השאלון, בלי מה שנוסף ביד או שוויתרו עליו", () => {
  const profile = { days: [0, 1, 3, 4], workoutTypes: ["gym", "yoga", "machines"], gymDays: 4, goals: ["strength"], noTargets: false }, { plan } = buildPlan(profile, { experience: "some", since: T }), out = (state) => leftOut(plan, { ...EMPTY, ...state });
  assert.deepEqual(out(), ["yoga", "machines"]); assert.deepEqual(out({ items: [extra("x1", "studio-yoga")] }), ["machines"]); assert.deepEqual(out({ items: [extra("x1", "home-pilates")] }), ["yoga", "machines"]);
  assert.deepEqual(out({ skipped: ["yoga"] }), ["machines"]);
  assert.deepEqual(leftOut(buildPlan({ ...profile, gymDays: 2 }, { experience: "some", since: T }).plan, EMPTY), []); assert.deepEqual(leftOut(null, EMPTY), []); assert.deepEqual(leftOut({ sessions: [], activities: [] }, EMPTY), []);
});

test("מנוחה: רק פעילות עם משקולות, ביום של חדר כושר או לידו, גם שבת וראשון", () => {
  for (const [type, weekday, days, near] of [["studio-trx", 3, [3], true], ["studio-body-pump", 2, [3], true], ["studio-weights", 4, [3], true], ["studio-full-body", 6, [0], true], ["home-strength", 0, [6], true], ["studio-trx", 5, [3], false], ["studio-yoga", 3, [3], false], ["other", 3, [3], false], ["studio-trx", 3, [], false]]) assert.equal(nearGym({ type, weekday }, days.map(gym)), near, `${type} ${weekday}`);
  assert.equal(restLine([extra("x1", "home-yoga")], [gym(W)]), null);
  const line = restLine([extra("x1", "studio-trx"), extra("x2", "studio-body-pump"), extra("x3", "studio-trx", 2)], [gym(W)]); assert.match(line, /^\u2068TRX\u2069 וגם \u2068Body Pump\u2069: .*כדאי להשאיר מנוחה לאותם שרירים\.$/u);
  assert.equal(inLine(typeName("home-yoga")), "יוגה בבית");
});

test("אותו סוג פעמיים באותו יום נחסם, גם ליד התוכנית. ההוספה לא משנה את התוכנית עצמה", () => {
  const plan = { sessions: [], activities: [yoga] }, items = [extra("x1", "studio-trx")], before = JSON.stringify(plan);
  for (const [item, is] of [[{ type: "home-yoga", weekday: W }, true], [{ type: "home-yoga", weekday: 2 }, false], [{ type: "studio-trx", weekday: W }, true], [extra("x1", "studio-trx"), false], [{ type: "run", weekday: W }, false]]) assert.equal(taken(plan, items, item), is, JSON.stringify(item));
  assert.equal(withExtras(plan, items).activities.length, 2); assert.equal(JSON.stringify(plan), before); assert.equal(withExtras(null, items), null);
  const full = { items: Array.from({ length: MOST }, (_, i) => extra(`x${i}`, "other", 0, String(i))), skipped: [] }; assert.equal(applyChange(full, { kind: "put", item: extra("xn", "run") }), full);
});

test("השורה שנשמרת בחשבון חוזרת בדיוק כמו שהייתה, גם כשיש | בשם", () => {
  assert.equal(pack(extra("x1", "studio-trx", 2)), "x1|studio-trx|2");
  for (const item of [extra("x1", "studio-trx", 0), extra("x2", "other", 6, "ריקוד | סלסה")]) assert.deepEqual(unpack(pack(item)), item);
});

// ---- שמירה ----
const memory = () => { const data = {}; return new Proxy(data, { get: (d, k) => ({ getItem: (x) => d[x] ?? null, setItem: (x, v) => { d[x] = v; }, removeItem: (x) => { delete d[x]; } })[k] ?? d[k] }); };
function server() {
  const box = { state: { ...EMPTY }, online: true, sent: 0 }, offline = () => { if (!box.online) throw Object.assign(new Error("x"), { code: box.code ?? "unavailable" }); };
  return Object.assign(box, { load: async () => { offline(); return structuredClone(box.state); }, change: async (f) => { offline(); box.sent++; box.state = f(structuredClone(box.state)); return structuredClone(box.state); } });
}
const open = (remote, storage = memory(), uid = "dana") => createExtrasStore({ uid, remote, storage });

test("בלי חיבור נשמר בטלפון, שורד פתיחה מחדש ונשלח אחר כך. ביטול מחזיר הכול", async () => {
  const remote = server(), storage = memory(); remote.online = false; let store = open(remote, storage);
  const undo = store.save({ type: "studio-trx", weekday: 2 }); await store.sync(); assert.equal(store.waiting(), 1); assert.equal(store.status(), "waiting"); assert.equal(store.items().length, 1); await store.pause();
  store = open(remote, storage); assert.equal(store.items()[0].type, "studio-trx"); remote.online = true; await store.sync(); assert.equal(store.status(), "saved"); assert.match(remote.state.items[0].id, /^x[a-z0-9]{1,15}$/); assert.deepEqual(Object.keys(remote.state.items[0]).sort(), ["id", "type", "weekday"]);
  const [{ id }] = store.items(), back = store.save({ id, type: "studio-trx", weekday: 5 }); await store.sync(); assert.equal(remote.state.items[0].weekday, 5); back(); await store.sync(); assert.equal(remote.state.items[0].weekday, 2);
  const again = store.drop(id); await store.sync(); assert.deepEqual(remote.state.items, []); again(); await store.sync(); assert.equal(remote.state.items[0].id, id); assert.equal(typeof undo, "function");
  const unskip = store.skip("yoga"); await store.sync(); assert.deepEqual(remote.state.skipped, ["yoga"]); unskip(); await store.sync(); assert.deepEqual(remote.state.skipped, []);
  store.skip("yoga"); store.keepSkips(["gym"]); await store.sync(); assert.deepEqual(remote.state.skipped, []);
});

test("שני מכשירים: הוספה במקביל לא דורסת, וכפילות לא נוצרת", async () => {
  const remote = server(), a = open(remote), b = open(remote); await a.refresh(); await b.refresh(); remote.online = false;
  a.save({ type: "studio-trx", weekday: 2 }); b.save({ type: "run", weekday: 4 }); b.save({ type: "studio-trx", weekday: 2 }); b.skip("yoga"); await a.sync(); await b.sync(); remote.online = true;
  await a.sync(); await b.sync(); await a.refresh(); assert.deepEqual(a.state(), b.state()); assert.deepEqual(a.items().map((x) => x.type).sort(), ["run", "studio-trx"]); assert.deepEqual(a.state().skipped, ["yoga"]);
  a.drop(a.items()[0].id); await a.sync(); await b.refresh(); assert.equal(b.items().length, 1);
});

test("שינוי בזמן טעינה או שליחה לא הולך לאיבוד, וסירוב של השרת נראה", async () => {
  const remote = server(), store = open(remote), loading = store.refresh(); store.save({ type: "run", weekday: 1 }); await loading; await store.sync(); assert.equal(store.items().length, 1); assert.equal(remote.state.items.length, 1); assert.ok(store.loaded());
  const sending = store.sync(); store.save({ type: "bike", weekday: 1 }); store.save({ type: "swim", weekday: 1 }); await sending; await store.sync(); assert.equal(remote.state.items.length, 3);
  remote.online = false; remote.code = "permission-denied"; store.save({ type: "walk", weekday: 1 }); await store.sync(); assert.equal(store.status(), "refused"); assert.equal(store.items().length, 4);
});

test("נפרד לכל משתמשת, ונמחק ביציאה", async () => {
  const remote = server(), storage = memory(), store = open(remote, storage); store.save({ type: "run", weekday: 1 }); await store.sync();
  assert.deepEqual(open(server(), storage, "noa").items(), []); assert.deepEqual(Object.keys(storage), []);
  const next = open(remote, storage); await next.refresh(); assert.equal(Object.keys(storage).length, 1); await next.clear(); assert.deepEqual(Object.keys(storage), []);
});
