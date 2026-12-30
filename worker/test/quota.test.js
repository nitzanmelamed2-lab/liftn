// SAF-07, SAF-08: הספירה היומית, מול SQLite אמיתי ובלי רשת.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { createTable, nextReset, peek, quotaDay, take } from "../src/quota.js";

// המספרים שעולים ל-Cloudflare. המגבלה לדקה נבדקת לבד
const { vars } = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
const limits = { user: vars.USER_LIMIT, testUser: vars.TEST_USER_LIMIT, regular: vars.REGULAR_LIMIT, total: vars.TOTAL_LIMIT, minute: 1000 };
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
  const send = (uid, { isTest = false, isRetry = false, now = NOON, ...custom } = {}) =>
    take(sql, { uid, isTest, isRetry, now, limits: { ...limits, ...custom } });
  const left = (uid, isTest = false) => peek(sql, { uid, isTest, limits, now: NOON });
  return { send, left, rows: () => db.prepare("SELECT * FROM usage").all() };
}
const repeat = (n, action) => Array.from({ length: n }, action);

test("משתמש רגיל: 40 פניות, ופנייה 41 נדחית", () => {
  const { send } = counter();
  assert.deepEqual(repeat(40, () => send("a").remaining), repeat(40, (_, i) => 39 - i));
  assert.deepEqual(send("a"), { ok: false, code: "USER_LIMIT", resetsAt: "2026-12-29T08:00:00.000Z" });
  assert.equal(send("b").ok, true, "המכסה של אחת לא משפיעה על אחרת");
});

test("חשבון בדיקה: 120 פניות", () => {
  const { send } = counter();
  assert.ok(repeat(120, () => send("t", { isTest: true })).every((r) => r.ok));
  assert.equal(send("t", { isTest: true }).code, "USER_LIMIT");
});

test("SAF-08: 10 משתמשים רגילים מגיעים יחד ל-300, ו-150 נשארות לחשבונות הבדיקה", () => {
  const { send, left } = counter(), users = repeat(10, (_, i) => `u${i}`);
  // לסירוגין, כאילו כולם משתמשים באותו זמן. אף אחד לא הגיע ל-40 שלו
  assert.ok(repeat(30, () => users.map((uid) => send(uid))).flat().every((r) => r.ok));
  for (const uid of [...users, "new"]) { assert.equal(send(uid).code, "TOTAL_LIMIT"); assert.deepEqual(left(uid), { remaining: 0, limit: 40, code: "TOTAL_LIMIT", resetsAt: "2026-12-29T08:00:00.000Z" }); }
  assert.equal(send("u0", { isRetry: true }).code, "TOTAL_LIMIT");
  assert.equal(left("t1", true).remaining, 120);
  const tests = ["t1", "t2"].flatMap((uid) => repeat(120, () => send(uid, { isTest: true })));
  assert.equal(tests.filter((r) => r.ok).length, 150);
  assert.equal(tests.at(-1).code, "TOTAL_LIMIT");
});

test("המכסה הכללית חוסמת גם חשבונות בדיקה", () => {
  const { send } = counter();
  const results = ["t1", "t2", "t3", "t4"].flatMap((uid) => repeat(120, () => send(uid, { isTest: true })));
  assert.equal(results.filter((r) => r.ok).length, 450);
  assert.equal(results.at(-1).code, "TOTAL_LIMIT");
});

test("ביום הבא המכסה מתחדשת והספירה הישנה נמחקת", () => {
  const { send, rows } = counter();
  repeat(40, () => send("a"));
  const reset = Date.parse(send("a").resetsAt);
  assert.equal(send("a", { now: reset - 1 }).ok, false);
  assert.equal(send("a", { now: reset }).remaining, 39);
  assert.deepEqual([...new Set(rows().map((r) => r.day))], [quotaDay(reset)]);
});

test("15 פניות בדקה לכולם יחד, ופנייה שנדחתה לא נספרת", () => {
  const { send } = counter();
  const minute = 15;
  assert.ok(repeat(15, (_, i) => send(`u${i}`, { minute })).every((r) => r.ok));
  assert.deepEqual(send("late", { minute, now: NOON + 59_999 }), { ok: false, code: "MINUTE_LIMIT" });
  assert.equal(send("late", { minute, now: NOON + 60_000 }).remaining, 39);
});

test("הגדרות: 15 בדקה, ומרווח מתחת ל-500 של Gemini", () => {
  assert.deepEqual([limits.user, limits.testUser, limits.regular, limits.total, vars.MINUTE_LIMIT], [40, 120, 300, 450, 15]);
});

test("הגדרה חסרה חוסמת, ולא פותחת", () => {
  const { send } = counter();
  assert.equal(send("a", { user: undefined }).ok, false);
  assert.equal(send("a", { total: undefined }).ok, false);
  assert.equal(send("a", { regular: undefined }).ok, false);
  assert.equal(send("a", { minute: undefined }).ok, false);
});

test("חצות בפסיפיק, בחורף, בקיץ ובמעברי שעון", () => {
  assert.equal(nextReset(Date.parse("2026-12-28T07:59:59Z")), "2026-12-28T08:00:00.000Z");
  assert.equal(nextReset(Date.parse("2026-07-01T12:00:00Z")), "2026-07-02T07:00:00.000Z");
  assert.equal(nextReset(Date.parse("2027-03-14T09:00:00Z")), "2027-03-15T07:00:00.000Z");
  assert.equal(nextReset(Date.parse("2026-11-01T08:00:00Z")), "2026-11-02T08:00:00.000Z");
});
