// השיחה באתר: היסטוריה, שמירה בלשונית, תקלות ויציאה (BOT-02, SAF-10).
import assert from "node:assert/strict";
import { test } from "node:test";
import { HISTORY, HISTORY_CHARS, createChat, historyOf, newNotes } from "../app/chat/conversation.js";
import { MAX_CHARS } from "../app/chat/client.js";
import * as limits from "../worker/src/input.js";

function fakeStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k), size: () => map.size };
}
function setUp({ uid = "a", storage = fakeStorage(), send = async ({ message }) => ({ ok: true, reply: `תשובה ל${message}` }) } = {}) {
  const sent = [];
  const chat = createChat({ uid, coach: "nitzan", storage, send: (body) => { sent.push(body); return send(body); } });
  return { chat, sent, storage };
}

test("הגבולות באתר זהים לגבולות בשרת", () => {
  assert.deepEqual([MAX_CHARS, HISTORY, HISTORY_CHARS], [limits.MAX_CHARS, limits.MAX_HISTORY, limits.MAX_HISTORY_CHARS]);
});

test("ההיסטוריה שנשלחת תמיד מתקבלת בשרת", async () => {
  const { chat, sent } = setUp({ send: async () => ({ ok: true, reply: `${"א".repeat(999)} ${"ב".repeat(900)}`, fixed: true }) });
  for (let i = 0; i < 7; i++) await chat.ask(`שאלה ${i}`, "f");
  for (const body of sent) assert.ok(limits.parseInput(body), JSON.stringify(body).slice(0, 80));
  assert.equal(sent.at(-1).history.length, HISTORY);
  assert.deepEqual(Object.keys(historyOf(chat.messages())[1]), ["from", "text"]);
});

test("החלפת מאמנת שומרת את השיחה, ותשובה בדרך נשארת בשם מי שנשאלה", async () => {
  let answer;
  const { chat, sent } = setUp({ send: () => new Promise((resolve) => { answer = resolve; }) });
  const first = chat.ask("פספסתי אימון", "f");
  chat.coach = "lia";
  answer({ ok: true, reply: "קורה" });
  await first;
  assert.equal(chat.messages()[1].from, "nitzan");
  const second = chat.ask("אז מה עושים?", "f");
  assert.equal(sent[1].coach, "lia");
  assert.deepEqual(sent[1].history, [{ from: "user", text: "פספסתי אימון" }, { from: "nitzan", text: "קורה" }]);
  answer({ ok: true, reply: "קובעים יום" });
  await second;
  assert.deepEqual(chat.messages().map((m) => m.from), ["user", "nitzan", "user", "lia"]);
});

test("הודעה שנכשלה לא נכנסת לשיחה, ושליחה כפולה נחסמת", async () => {
  const { chat, sent } = setUp({ send: async () => ({ ok: false, code: "NETWORK" }) });
  const [first, second] = await Promise.all([chat.ask("א", "f"), chat.ask("ב", "f")]);
  assert.equal(first.code, "NETWORK");
  assert.equal(second, null);
  assert.equal(sent.length, 1);
  assert.deepEqual(chat.messages(), []);
});

test("נשמרות 50 הודעות לכל היותר, רענון מחזיר אותן, וחשבון אחר לא רואה אותן", async () => {
  const { chat, storage } = setUp();
  chat.accept();
  for (let i = 0; i < 30; i++) await chat.ask(`${i}`, "f");
  assert.equal(chat.messages().length, 50);
  const again = setUp({ storage }).chat;
  assert.equal(again.accepted(), true);
  assert.deepEqual(again.messages(), chat.messages());
  const other = setUp({ storage, uid: "b" }).chat;
  assert.equal(other.accepted(), false);
  assert.deepEqual(other.messages(), []);
});

test("יציאה או שיחה חדשה בזמן המתנה: התשובה נזרקת ולא נשמרת", async () => {
  let answer;
  const { chat, storage } = setUp({ send: () => new Promise((resolve) => { answer = resolve; }) });
  const waiting = chat.ask("א", "f");
  chat.restart();
  answer({ ok: true, reply: "ישנה" });
  assert.equal(await waiting, null);
  assert.deepEqual(chat.messages(), []);
  const last = chat.ask("ב", "f");
  chat.close();
  answer({ ok: true, reply: "מאוחרת" });
  assert.equal(await last, null);
  assert.equal(storage.size(), 0);
});

test("אזהרה: פעם אחת בשיחה לכל תרגיל, אלא אם שאלו עליו שוב, והיא לא נשלחת בהיסטוריה", async () => {
  const caution = (asked) => ({ id: "good-morning", text: "להתחיל קל", asked }), pain = { id: "pain", text: "יש דיווח", asked: false };
  let notes = [caution(false), pain];
  const { chat, sent } = setUp({ send: async () => ({ ok: true, reply: "כך", notes }) });
  const last = () => (chat.messages().at(-1).notes ?? []).map((note) => note.id);
  await chat.ask("א", "f"); assert.deepEqual(last(), ["good-morning", "pain"]);
  await chat.ask("ב", "f"); assert.deepEqual(last(), []);
  notes = [caution(true), pain];
  await chat.ask("ג", "f"); assert.deepEqual(last(), ["good-morning"]);
  assert.doesNotMatch(JSON.stringify(sent), /להתחיל קל|יש דיווח|notes/);
  chat.restart(); await chat.ask("ד", "f"); assert.deepEqual(last(), ["good-morning", "pain"]);
  assert.deepEqual(newNotes(undefined, []), []);
});

test("SAF-10: מי שאישרה את ההודעה הקודמת, בלי נתוני האימונים, רואה את החדשה", () => {
  const storage = fakeStorage();
  storage.setItem("liftn-chat", JSON.stringify({ uid: "a", accepted: true, messages: [{ from: "user", text: "היי" }] }));
  const { chat } = setUp({ storage });
  assert.equal(chat.accepted(), false);
  assert.equal(chat.messages().length, 1);
  chat.accept();
  assert.equal(setUp({ storage }).chat.accepted(), true);
});
