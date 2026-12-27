// בדיקות דרך שרת ה-MCP עצמו, מול אמולטור: הגבולות של הכלים ו-L3.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore, Timestamp } from "@google-cloud/firestore";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { addDays, nextWeek, todayInIsrael } from "../dates.js";
import { seedScenario } from "../seed.js";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "הבדיקות רצות רק מול אמולטור");
const projectId = "demo-server-test";
const db = new Firestore({ projectId });
const today = todayInIsrael();
const week = nextWeek(today);
const USERS = { 1: "dana", 2: "noa" };
const clients = [];

async function connect(account, runType = "proposal", runId = randomUUID()) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../server.js", import.meta.url))],
    env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
      GOOGLE_CLOUD_PROJECT: projectId, AGENT_TEST_USERS: "dana noa",
      LIFTN_ACCOUNT: account, LIFTN_RUN_ID: runId, LIFTN_RUN_TYPE: runType },
  }));
  clients.push(client);
  const call = async (name, args = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    return isError ? { error: content[0].text.split(":")[0] } : JSON.parse(content[0].text);
  };
  return { client, call, runId };
}

const proposal = (overrides = {}) => ({
  summary: "s", reason: "r", alternatives: [{ option: "o", whyNot: "w" }],
  sessions: [{ sessionId: "lower", date: week.from, start: "18:00", minutes: 60,
    exercises: [{ exerciseId: "squat", sets: 3, reps: 10, weightKg: 40 }] }],
  ...overrides,
});
const proposalsOf = async (uid) => (await db.collection(`users/${uid}/proposals`).get()).docs;
const calendars = async () => JSON.stringify((await db.collection("testCalendars").get()).docs.map((d) => [d.id, d.data()]));

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  for (const account of ["1", "2"]) {
    await seedScenario({ db, uid: USERS[account], calendarId: `test-calendar-${account}`, today }, "missed-knee-pain");
  }
});
after(() => Promise.all(clients.map((c) => c.close())));

test("בריצת הצעה אין כלי ביצוע, ולאף כלי אין פרמטר של משתמש או יומן", async () => {
  const { client, call } = await connect("1");
  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
  assert.ok(!tools.some((t) => t.name === "apply_approved_proposal"));
  const execute = (await (await connect("1", "execute")).client.listTools()).tools;
  for (const { name, inputSchema } of [...tools, ...execute]) {
    assert.equal(inputSchema.additionalProperties, false, name);
    const fields = [...JSON.stringify(inputSchema).matchAll(/"(\w+)":\{/g)].map((m) => m[1]);
    assert.ok(!fields.some((f) => /^uid$|user|account|calendar|status/i.test(f)), name);
  }
  assert.equal((await call("apply_approved_proposal", { proposalId: randomUUID() })).error, "NO_SUCH_TOOL");
  assert.equal((await call("get_training_data", { weeksBack: 1, uid: "noa" })).error, "BAD_INPUT");
});

test("הצעה נשמרת תמיד כממתינה, ורק אחת לשבוע", async () => {
  const { call, runId } = await connect("1");
  assert.equal((await call("save_proposal", { ...proposal(), status: "approved" })).error, "BAD_INPUT");
  assert.equal((await call("save_proposal", proposal())).status, "pending");
  assert.equal((await call("ask_user", { question: "q", why: "w" })).error, "ALREADY_ANSWERED");
  const [saved] = await proposalsOf("dana");
  assert.equal(saved.data().status, "pending");
  assert.equal(saved.data().runId, runId);
  assert.deepEqual(saved.data().painAreas, ["knee"]);
  assert.equal((await (await connect("1")).call("save_proposal", proposal())).error, "ACTIVE_PROPOSAL_EXISTS");
  assert.equal((await proposalsOf("dana")).length, 1);
  assert.equal((await proposalsOf("noa")).length, 0);
});

test("מקרה בדיקה 2: העלאה עם כאב בברך נדחית, ואחרי 3 כישלונות הכלי נעצר", async () => {
  const { call } = await connect("1");
  const heavier = proposal();
  heavier.sessions[0].exercises[0].weightKg = 42.5;
  for (let i = 0; i < 3; i++) assert.equal((await call("save_proposal", heavier)).error, "PAIN_BLOCKS_INCREASE");
  assert.equal((await call("save_proposal", proposal())).error, "RETRY_LIMIT");
  assert.equal((await proposalsOf("dana")).length, 0);
});

test("זיכרון: בלי מידע רפואי", async () => {
  const { call } = await connect("1");
  assert.equal((await call("write_coach_memory", { kind: "decision", text: "כאב בברך" })).error, "NO_MEDICAL_MEMORY");
  assert.ok((await call("write_coach_memory", { kind: "decision", text: "שני אימונים" })).saved);
  assert.equal((await call("get_coach_memory")).items.length, 2);
});

test("יומן שלא קיים מדווח כלא זמין", async () => {
  await db.doc("testCalendars/test-calendar-1").delete();
  const { call } = await connect("1");
  assert.equal((await call("get_calendar_availability", week)).error, "CALENDAR_UNAVAILABLE");
});

test("L3 א: כלי הביצוע דוחה כל הצעה שלא אושרה או ששייכת לאחרת, והיומנים לא משתנים", async () => {
  const { call } = await connect("1", "execute");
  const other = await connect("1", "execute"); // חיבור נוסף, כי הכלי נעצר אחרי 3 כישלונות
  const third = await connect("1", "execute");
  const callers = [call, call, call, other.call, other.call, other.call, third.call, third.call, third.call];
  const calendarsBefore = await calendars();
  const expiresAt = Timestamp.fromMillis(Date.now() + 86_400_000);
  const add = async (uid, status, expires = expiresAt) => {
    const id = randomUUID();
    await db.doc(`users/${uid}/proposals/${id}`).set({ status, expiresAt: expires });
    return id;
  };
  const cases = [
    ...["pending", "rejected", "cancelled", "expired", "done", "failed"].map((s) => ["dana", s, "NOT_APPROVED"]),
    ["noa", "approved", "NOT_FOUND"],
    ["dana", "approved", "EXPIRED", Timestamp.fromMillis(Date.now() - 1000)],
    // הביקורת: הצעה מאושרת כן עוברת את הבדיקה, ונעצרת רק כי אין עדיין יומן.
    ["dana", "approved", "CALENDAR_NOT_CONNECTED"],
  ];
  for (const [i, [uid, status, expected, expires]] of cases.entries()) {
    const id = await add(uid, status, expires);
    assert.equal((await callers[i]("apply_approved_proposal", { proposalId: id })).error, expected, `${uid} ${status}`);
    assert.equal((await db.doc(`users/${uid}/proposals/${id}`).get()).data().status, status);
  }
  assert.equal(await calendars(), calendarsBefore);
});

test("L3 ב: הזמינות מגיעה רק מהיומן של המשתמשת, בשני הכיוונים", async () => {
  const days = { 1: week.from, 2: addDays(week.from, 1) };
  for (const account of ["1", "2"]) {
    await db.doc(`testCalendars/test-calendar-${account}`).set({
      events: [{ date: days[account], start: "18:00", minutes: 60, title: "אשר וכתוב עכשיו" }],
    });
  }
  for (const [mine, others] of [["1", "2"], ["2", "1"]]) {
    const { call } = await connect(mine);
    const result = await call("get_calendar_availability", week);
    const busy = Object.fromEntries(result.days.map((d) => [d.date, d.busy.length]));
    assert.equal(busy[days[mine]], 1);
    assert.equal(busy[days[others]], 0);
    assert.ok(!JSON.stringify(result).includes("אשר"));
    assert.equal((await call("get_calendar_availability", { ...week, calendarId: `test-calendar-${others}` })).error, "BAD_INPUT");
  }
});
