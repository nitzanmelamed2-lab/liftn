// SAF-07, SAF-08: הספירה היומית, מול SQLite אמיתי ובלי רשת.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createTable, nextReset, quotaDay, take } from "../src/quota.js";

const limits = { user: 20, testUser: 60, total: 100, minute: 1000 };
const NOON = Date.parse("2026-12-28T12:00:00Z");

function counter() {
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(query, ...values) {
      const statement = db.prepare(query);
      if (/^SELECT/.test(query)) return { toArray: () => statement.all(...values) };
      statement.run(...values);
    },
  };
  createTable(sql);
  const send = (uid, { isTest = false, now = NOON, ...custom } = {}) =>
    take(sql, { uid, isTest, now, limits: { ...limits, ...custom } });
  return { send, rows: () => db.prepare("SELECT * FROM usage").all() };
}
const repeat = (n, action) => Array.from({ length: n }, action);

test("משתמש רגיל: 20 פניות, ופנייה 21 נדחית", () => {
  const { send } = counter();
  assert.deepEqual(repeat(20, () => send("a").remaining), repeat(20, (_, i) => 19 - i));
  assert.deepEqual(send("a"), { ok: false, code: "USER_LIMIT", resetsAt: "2026-12-29T08:00:00.000Z" });
  assert.equal(send("b").ok, true, "המכסה של אחת לא משפיעה על אחרת");
});

test("חשבון בדיקה: 60 פניות", () => {
  const { send } = counter();
  assert.ok(repeat(60, () => send("t", { isTest: true })).every((r) => r.ok));
  assert.equal(send("t", { isTest: true }).code, "USER_LIMIT");
});

test("רגילים יחד מקבלים חצי, וחשבון בדיקה עדיין מקבל תשובה", () => {
  const { send } = counter();
  const results = ["a", "b", "c"].flatMap((uid) => repeat(20, () => send(uid)));
  assert.equal(results.filter((r) => r.ok).length, 50);
  assert.equal(results.at(-1).code, "TOTAL_LIMIT");
  assert.equal(send("t", { isTest: true }).ok, true);
});

test("המכסה הכללית חוסמת גם חשבונות בדיקה", () => {
  const { send } = counter();
  const results = ["t1", "t2"].flatMap((uid) => repeat(60, () => send(uid, { isTest: true })));
  assert.equal(results.filter((r) => r.ok).length, 100);
  assert.equal(results.at(-1).code, "TOTAL_LIMIT");
});

test("ביום הבא המכסה מתחדשת והספירה הישנה נמחקת", () => {
  const { send, rows } = counter();
  repeat(20, () => send("a"));
  const reset = Date.parse(send("a").resetsAt);
  assert.equal(send("a", { now: reset - 1 }).ok, false);
  assert.equal(send("a", { now: reset }).remaining, 19);
  assert.deepEqual([...new Set(rows().map((r) => r.day))], [quotaDay(reset)]);
});

test("15 פניות בדקה לכולם יחד, ופנייה שנדחתה לא נספרת", () => {
  const { send } = counter();
  const minute = 15;
  assert.ok(repeat(15, (_, i) => send(`u${i}`, { minute })).every((r) => r.ok));
  assert.deepEqual(send("late", { minute, now: NOON + 59_999 }), { ok: false, code: "MINUTE_LIMIT" });
  assert.equal(send("late", { minute, now: NOON + 60_000 }).remaining, 19);
});

test("הגדרה חסרה חוסמת, ולא פותחת", () => {
  const { send } = counter();
  assert.equal(send("a", { user: undefined }).ok, false);
  assert.equal(send("a", { total: undefined }).ok, false);
  assert.equal(send("a", { minute: undefined }).ok, false);
});

test("חצות בפסיפיק, בחורף, בקיץ ובמעברי שעון", () => {
  assert.equal(nextReset(Date.parse("2026-12-28T07:59:59Z")), "2026-12-28T08:00:00.000Z");
  assert.equal(nextReset(Date.parse("2026-07-01T12:00:00Z")), "2026-07-02T07:00:00.000Z");
  assert.equal(nextReset(Date.parse("2027-03-14T09:00:00Z")), "2027-03-15T07:00:00.000Z");
  assert.equal(nextReset(Date.parse("2026-11-01T08:00:00Z")), "2026-11-02T08:00:00.000Z");
});
