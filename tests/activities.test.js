// פעילות שנרשמה ביד (WRK-07, WRK-13): הסוגים, ההתאמה לתוכנית ולסרטונים, והסנכרון.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EFFORTS, TYPES, WITH_DISTANCE, dateAllowed, doneFor, markDays, nameOf, planId, planned, stillAhead, tidy, videoType } from "../app/activities/types.js";
import { createActivityStore } from "../app/activities/store.js";
import { GYM_LOOK, activityLook, areaOf, periodOf } from "../app/workouts/recent.js";
import { ICONS } from "../app/ui/icons.js";
import { VIDEOS } from "../app/workouts/videos.js";

const today = "2026-12-30", item = (more) => ({ type: "home-yoga", date: today, minutes: 30, effort: "easy", ...more });

test("הסוגים והמאמץ זהים לכללים", () => {
  const rules = readFileSync("firestore.rules", "utf8"), block = rules.slice(rules.indexOf("/activityLog/"));
  const listOf = (start) => [...block.slice(block.indexOf(start) + start.length).split("]")[0].matchAll(/'([\w-]+)'/g)].map((m) => m[1]);
  assert.deepEqual(listOf("a.type in ["), TYPES);
  assert.deepEqual([...rules.match(/\(\((walk[^)]+)\)/)[1].split("|"), "other"], TYPES); // וגם מה שנוסף ביד לשבוע (WRK-15)
  assert.deepEqual(listOf("a.effort in ["), Object.keys(EFFORTS));
  assert.deepEqual(listOf("'distanceKm' in a) || (a.type in ["), WITH_DISTANCE);
});

test("תאריך: היום ועד 30 יום אחורה, לא עתידי ולא מומצא. בעריכה התאריך השמור מותר", () => {
  for (const [date, allowed] of [[today, true], ["2026-11-30", true], ["2026-11-29", false], ["2026-12-31", false], ["2026-02-30", false], ["", false], ["x", false]]) assert.equal(dateAllowed(date, today), allowed, date);
  assert.ok(dateAllowed("2026-01-01", today, "2026-01-01"));
});

test("WRK-07: רק יוגה ופילאטיס מסמנים את התוכנית, ורק באותו יום", () => {
  assert.ok(doneFor([item()], "yoga", today)); assert.ok(doneFor([item({ type: "studio-yoga" })], "yoga", today));
  assert.ok(doneFor([item({ type: "studio-machines" })], "machines", today)); assert.ok(!doneFor([item({ type: "home-pilates" })], "machines", today));
  assert.ok(!doneFor([item()], "yoga", "2026-12-29"));
  assert.deepEqual(["yoga", "home-pilates", "machines", "gym", "toString"].map(planned), ["home-yoga", "home-pilates", "studio-machines", null, null]);
});

test("אימון משקולות או פול באדי בסטודיו לא מסמן אימון חדר כושר מהתוכנית", () => {
  const gym = { sessionId: "full-a", in: 0 }, yoga = { type: "yoga", in: 0 }, days = [{ date: today, weekday: 3, state: "planned" }], plan = { sessions: [{ weekday: 3 }], activities: [] };
  for (const type of ["studio-weights", "studio-full-body", "studio-trx", "studio-body-pump", "home-strength"]) {
    const list = [item({ type })];
    assert.deepEqual(stillAhead([gym, yoga], list, today), [gym, yoga], type);
    assert.equal(markDays(days, list, plan)[0].state, "planned", type);
    for (const kind of ["yoga", "home-pilates", "machines"]) assert.ok(!doneFor(list, kind, today));
  }
  assert.deepEqual(stillAhead([gym, yoga], [item()], today), [gym]);
  assert.equal(markDays(days, [item()], { activities: [{ type: "yoga", weekday: 3 }] })[0].state, "done");
  assert.equal(markDays(days, [item({ type: "walk" })], { activities: [{ type: "yoga", weekday: 3 }] })[0].state, "planned");
  assert.equal(markDays([{ date: today, weekday: 3 }], [item({ type: "walk" })])[0].state, "done");
});

test("כל 94 הסרטונים מתאימים לסוג, ורק השדות של הסוג נשמרים", () => {
  assert.deepEqual([...new Set(VIDEOS.map((v) => `${v.type}: ${videoType(v.type)}`))].sort(), ["יוגה: home-yoga", "כוח בלי משקולות: home-strength", "כוח עם משקולות: home-strength", "פילאטיס: home-pilates"].sort());
  assert.ok(VIDEOS.every((v) => Number.isInteger(v.minutes) && v.minutes >= 1 && v.minutes <= 600));
  assert.deepEqual(tidy(item({ distanceKm: 3, label: "x", videoId: "secret" })), item());
  assert.deepEqual(Object.keys(tidy(item({ type: "walk", distanceKm: undefined }))), ["type", "date", "minutes", "effort"]);
  assert.equal(nameOf({ type: "other", label: "ריקוד" }), "ריקוד"); assert.equal(nameOf(item()), "יוגה בבית");
});

// ---- הטלפון והשרת ----
const memory = () => { const data = {}; return new Proxy({ getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } }, { ownKeys: () => Object.keys(data), getOwnPropertyDescriptor: (_, k) => (k in data ? { enumerable: true, configurable: true, value: data[k] } : undefined) }); };
function server() {
  const s = { items: new Map(), online: true, refuse: null, during: null };
  const go = () => { if (!s.online) throw new Error("offline"); };
  s.remote = {
    load: async () => { go(); const all = [...s.items].map(([id, x]) => ({ ...x, id })); await s.during?.(); return all; },
    save: async (id, x) => { go(); if (s.refuse === id) throw Object.assign(new Error(), { code: "permission-denied" }); s.items.set(id, structuredClone(x)); },
    remove: async (id) => { go(); s.items.delete(id); },
  };
  return s;
}
let ids = 0;
const phone = (s, storage = memory(), uid = "dana") => createActivityStore({ uid, remote: s.remote, storage, now: () => 5, random: () => `id${++ids}` });
const settle = async (store) => { await store.sync(); await store.sync(); };

test("שמירה, עריכה ומחיקה, ו״ביטול״ מחזיר בדיוק את מה שהיה (UX-01)", async () => {
  const s = server(), store = phone(s), undo = store.save(item()); await settle(store);
  const [one] = store.list(); assert.deepEqual(s.items.get(one.id), { ...item(), createdAt: 5 });
  const back = store.save({ ...one, type: "walk", distanceKm: 3 }); await settle(store); assert.equal(s.items.get(one.id).distanceKm, 3); assert.equal(s.items.size, 1);
  back(); await settle(store); assert.deepEqual(store.list(), [one]); assert.deepEqual(s.items.get(one.id), { ...item(), createdAt: 5 });
  const keep = store.drop(one.id); await settle(store); assert.equal(s.items.size, 0); await store.refresh(); assert.deepEqual(store.list(), []);
  keep(); await settle(store); assert.deepEqual(store.list(), [one]);
  undo(); await settle(store); assert.equal(s.items.size, 0);
});

test("UX-05: בלי חיבור נשמר בטלפון, שורד פתיחה מחדש, ונשלח כשהחיבור חוזר", async () => {
  const s = server(), storage = memory(), store = phone(s, storage); s.online = false;
  store.save(item()); await settle(store); assert.equal(store.status(), "waiting"); await store.pause();
  const again = phone(s, storage); assert.equal(again.list().length, 1);
  s.online = true; await settle(again); assert.equal(again.status(), "saved"); assert.equal(s.items.size, 1);
  assert.ok(!("dirty" in [...s.items.values()][0]));
  s.online = false; again.drop(again.list()[0].id); await settle(again); await assert.rejects(again.refresh()); assert.equal(again.list().length, 0);
  s.online = true; await again.refresh(); assert.equal(s.items.size, 0);
});

test("רישום בזמן הטעינה לא נדרס, ורישום שנדחה לא עוצר אחרים", async () => {
  const s = server(), store = phone(s);
  s.during = async () => { s.during = null; store.save(item({ minutes: 7 })); };
  await store.refresh(); await settle(store); assert.deepEqual(store.list().map((x) => x.minutes), [7]); assert.equal(s.items.size, 1);
  s.refuse = "bad"; store.save({ ...item(), wish: "bad" }); store.save(item({ minutes: 9 })); await settle(store);
  assert.equal(store.status(), "refused"); assert.equal(s.items.size, 2); assert.equal(store.list().length, 3);
});

test("סימון מהתוכנית בשני מכשירים בלי חיבור: רישום אחד. מזהה תפוס לא נדרס", async () => {
  const s = server(), a = phone(s), b = phone(s), wish = planId("yoga", today); s.online = false;
  a.save({ ...item(), wish }); b.save({ ...item({ minutes: 40 }), wish }); s.online = true; await settle(a); await settle(b); assert.equal(s.items.size, 1);
  await a.refresh(); a.save({ ...a.item(wish), date: "2026-12-29" }); a.save({ ...item(), wish }); await settle(a);
  assert.equal(s.items.size, 2); assert.equal(s.items.get(wish).date, "2026-12-29"); assert.ok(wish.length <= 40);
});

test("חשבון אחר לא רואה, ויציאה מוחקת מהטלפון", async () => {
  const s = server(), storage = memory(), store = phone(s, storage); store.save(item()); await settle(store);
  await store.clear(); assert.deepEqual(Object.keys(storage), []);
  phone(s, storage).save(item()); assert.deepEqual(phone(s, storage, "noa").list(), []); assert.deepEqual(Object.keys(storage), []);
});

test("אימונים אחרונים: אייקון וצבע לכל סוג, וגם לסוג לא מוכר", () => {
  for (const type of TYPES) { const [name, tone] = activityLook(type); assert.ok(ICONS[name], type); assert.ok([0, 1, 2].includes(tone), type); }
  assert.deepEqual(["constructor", "new-type", undefined].map(activityLook), Array(3).fill(activityLook("other"))); assert.ok(ICONS[GYM_LOOK[0]]);
  assert.deepEqual(["walk", "home-yoga", "studio-weights"].map((type) => activityLook(type)[1]), [2, 1, 0]);
});

test("אימונים אחרונים: האזור לפי המזהה, השם, התרגילים, ואז התוכנית. לא ברור: בלי אזור", () => {
  const plan = { sessions: [{ sessionId: "full-a", exercises: [{ exerciseId: "leg-press" }, { exerciseId: "leg-curl" }, { exerciseId: "plank" }] }] };
  assert.equal(areaOf({ sessionId: "lower-a", exercises: [] }), "legs"); assert.equal(areaOf({ sessionId: "upper-b-2", exercises: [] }), "upper"); assert.equal(areaOf({ sessionId: "lower" }), "legs");
  assert.equal(areaOf({ sessionId: "old", name: "פלג גוף תחתון, דגש על ישבן", exercises: [] }), "legs"); assert.equal(areaOf({ name: "פלג גוף עליון" }), "upper");
  assert.equal(areaOf({ sessionId: "full-a", exercises: [{ exerciseId: "bench-press" }] }, plan), "upper"); assert.equal(areaOf({ sessionId: "full-a", exercises: [] }, plan), "legs");
  for (const p of [plan, null, undefined]) assert.ok(!areaOf({ sessionId: "full-b", name: "כל הגוף", exercises: [] }, p)); assert.ok(!areaOf({}));
});

test("אימונים אחרונים: כותרות לפי שבוע שמתחיל בראשון", () => { // 30.12.2026 הוא יום רביעי
  assert.deepEqual(["2026-12-30", "2026-12-27", "2026-12-26", "2026-12-20", "2026-12-19"].map((d) => periodOf(d, today)), ["השבוע", "השבוע", "בשבוע שעבר", "בשבוע שעבר", "קודם"]);
  assert.equal(periodOf("2026-12-26", "2026-12-27"), "בשבוע שעבר"); assert.equal(periodOf("2026-12-27", "2027-01-02"), "השבוע");
});
