// בדיקות דרך שרת ה-MCP עצמו, מול אמולטור: הגבולות של הכלים ו-L3.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore, Timestamp } from "@google-cloud/firestore";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { addDays, israelInstant, todayInIsrael, weekToPlan } from "../../app/agent/dates.js";
import { seedScenario } from "../seed.js";
import { startFakeCalendar } from "./fake-calendar.js";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "הבדיקות רצות רק מול אמולטור");
const projectId = "demo-server-test";
const db = new Firestore({ projectId });
const today = todayInIsrael();
const week = weekToPlan(today);
const day = (n) => addDays(week.from, n); // לא משבצים ב-day(0): ביום ראשון השעה אולי כבר עברה
const CALENDARS = { 1: "one@group.calendar.google.com", 2: "two@group.calendar.google.com" };
const fake = await startFakeCalendar();
const USERS = { 1: "dana", 2: "noa" };
const clients = [];

async function connect(account, runType = "proposal", proposalId = undefined, { memory = true } = {}) {
  const runId = randomUUID();
  // לריצת ביצוע יש תמיד הצעה.
  const target = proposalId ?? (runType === "execute" ? await given(USERS[account], "pending") : undefined);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../server.js", import.meta.url))],
    env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
      GOOGLE_CLOUD_PROJECT: projectId, AGENT_TEST_USERS: "dana noa", AGENT_CALENDARS: Object.values(CALENDARS).join("\n"),
      LIFTN_CALENDAR_URL: fake.url, ...(target && { LIFTN_PROPOSAL_ID: target }),
      LIFTN_ACCOUNT: account, LIFTN_RUN_ID: runId, LIFTN_RUN_TYPE: runType },
  }));
  clients.push(client);
  const call = async (name, args = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    return isError ? { error: content[0].text.split(":")[0] } : JSON.parse(content[0].text);
  };
  if (memory) await call("get_coach_memory"); // השרת דורש זאת לפני הצעה או שאלה
  return { client, call, runId };
}

const proposal = (overrides = {}) => ({
  summary: "s", reason: "r", alternatives: [{ option: "o", whyNot: "w" }],
  sessions: [{ sessionId: "lower", date: day(2), start: "18:00", minutes: 60,
    exercises: [{ exerciseId: "squat", sets: 3, reps: 10, weightKg: 40 }] }],
  ...overrides,
});
const proposalsOf = async (uid) => (await db.collection(`users/${uid}/proposals`).get()).docs;
const statusOf = async (id, uid = "dana") => (await db.doc(`users/${uid}/proposals/${id}`).get()).data().status;

// הצעה שמורה, כאילו המשתמשת כבר החליטה עליה.
async function given(uid, status, { sessions, expiresAt } = {}) {
  const id = randomUUID();
  const after = (sessions ?? proposal().sessions).map((s) =>
    ({ ...s, name: "אימון", exercises: s.exercises.map((e) => ({ ...e, name: "סקוואט" })) }));
  await db.doc(`users/${uid}/proposals/${id}`).set({
    status, weekFrom: week.from, weekTo: week.to, after,
    expiresAt: Timestamp.fromDate(expiresAt ?? israelInstant(after[0].date, after[0].start)),
  });
  return id;
}
const execute = async (id, account = "1") => (await connect(account, "execute", id)).call("apply_approved_proposal", { proposalId: id });
const written = (account = "1") => [...fake.events(CALENDARS[account]).values()].filter((e) => e.id.startsWith("liftn"));

beforeEach(async () => {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  for (const account of ["1", "2"]) {
    await seedScenario({ db, uid: USERS[account], today }, "missed-knee-pain");
    await db.doc(`users/${USERS[account]}/profile/main`).set({ noTargets: false, pauseLoadChanges: false });
  }
  fake.calendars.clear();
  Object.assign(fake, { writes: 0, failWrites: false, corrupt: false, down: [] });
});
after(async () => {
  await Promise.all(clients.map((c) => c.close()));
  await fake.stop();
});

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

// שני אימונים עם אותו תרגיל. החזרות והסטים לא מעל התוכנית, כדי שרק המנוחה תיבדק
const twice = (second, start) => proposal({ sessions: [["lower", day(2), "18:00"], ["full", second, start]].map(([sessionId, date, at]) =>
  ({ sessionId, date, start: at, minutes: 60, exercises: [{ exerciseId: "leg-press", sets: 1, reps: 12, weightKg: 80 }] })) });

test("WRK-01: אותו תרגיל ביומיים רצופים נדחה גם בהצעה של הסוכן, ובדיוק 48 שעות מתקבל", async () => {
  const { call } = await connect("1");
  assert.equal((await call("save_proposal", twice(day(3), "18:00"))).error, "REST_TOO_SHORT");
  assert.equal((await call("save_proposal", twice(day(4), "17:59"))).error, "REST_TOO_SHORT");
  assert.equal((await proposalsOf("dana")).length, 0);
  assert.equal((await call("save_proposal", twice(day(4), "18:00"))).status, "pending");
});

test("WRK-01: תוכנית עם ימים צמודים מתקבלת כמו שהיא, אבל לא קרוב יותר", async () => {
  const ref = db.doc("users/dana/trainingPlan/current"), plan = (await ref.get()).data();
  const [lower, , full] = plan.sessions; lower.weekday = 2; full.weekday = 3; full.exercises[0] = { ...lower.exercises[1] };
  await ref.set(plan);
  const { call } = await connect("1");
  assert.equal((await call("save_proposal", twice(day(3), "17:00"))).error, "REST_TOO_SHORT");
  assert.equal((await call("save_proposal", twice(day(3), "18:00"))).status, "pending");
});

test("SAF-08: תשובה עם מידע רפואי לא מגיעה לסוכן, והוא יודע רק שהייתה תשובה", async () => {
  const ask = (id, question, answer, minute) => db.doc(`users/dana/agentQuestions/${id}`).set({ question, why: "w", answer, createdAt: Timestamp.fromMillis(minute * 60_000), answeredAt: Timestamp.now() });
  await ask("q1", "להשאיר את הסקוואט מושהה בגלל דיווח הכאב?", "כן", 3); // שאלה מותרת, ותשובה בלי מידע רפואי
  await ask("q2", "כמה אימונים השבוע?", "שניים, כי יש לי דלקת", 2);
  await ask("q3", "איך הכאב?", "לוקחת תרופה", 1);
  await ask("q4", "מה לשנות?", "הפיזיותרפיסט אמר להימנע מלחיצת רגליים", 0);
  const { client } = await connect("1", "proposal", undefined, { memory: false });
  const raw = (await client.callTool({ name: "get_coach_memory", arguments: {} })).content[0].text, { answers } = JSON.parse(raw);
  assert.doesNotMatch(raw, /דלקת|שניים|תרופה|פיזיותרפיסט|להימנע/);
  assert.equal(answers[0].answer, "כן");
  assert.deepEqual(answers.map((a) => [Boolean(a.question), Boolean(a.notPassed), "answer" in a]), [[true, false, true], [true, true, false], [false, true, false], [true, true, false]]);
});

test("זיכרון: בלי מידע רפואי", async () => {
  const { call } = await connect("1");
  assert.equal((await call("write_coach_memory", { kind: "decision", text: "כאב בברך" })).error, "NO_MEDICAL_MEMORY");
  assert.equal((await call("write_coach_memory", { kind: "decision", text: "לחזור לסקוואט אחרי אישור של רופאה" })).error, "NO_MEDICAL_MEMORY");
  assert.ok((await call("write_coach_memory", { kind: "decision", text: "שני אימונים" })).saved);
  assert.equal((await call("get_coach_memory")).items.length, 2);
});

test("PRD 11.3: היומן לא זמין. בתכנון ההצעה נשמרת, והשרת מסמן שלא נבדקה. בביצוע לא ממשיכים", async () => {
  fake.down = [CALENDARS[1]];
  const { call } = await connect("1");
  assert.equal((await call("get_calendar_availability", week)).available, false);
  assert.equal((await call("save_proposal", { ...proposal(), calendarChecked: true })).error, "BAD_INPUT"); // רק השרת קובע
  const heavier = proposal(); heavier.sessions[0].exercises[0].weightKg = 42.5;
  assert.equal((await call("save_proposal", heavier)).error, "PAIN_BLOCKS_INCREASE"); // שאר הגבולות חלים
  assert.equal((await call("save_proposal", proposal())).calendarChecked, false);
  const [saved] = await proposalsOf("dana");
  assert.deepEqual([saved.data().status, saved.data().calendarChecked, saved.data().busy], ["pending", false, []]);
  const { call: run } = await connect("1", "execute", await given("dana", "approved"));
  assert.equal((await run("get_calendar_availability", week)).error, "CALENDAR_NOT_SHARED");
  assert.equal((await run("save_proposal", proposal())).error, "CALENDAR_NOT_SHARED");
  assert.equal(fake.writes, 0);
});

test("ההצעה שומרת שעות תפוסות בלבד, בלי כותרות", async () => {
  fake.add(CALENDARS[1], "a", day(3), "10:00", "11:00");
  await (await connect("1")).call("save_proposal", proposal());
  const [saved] = await proposalsOf("dana");
  assert.deepEqual([saved.data().calendarChecked, saved.data().busy], [true, [{ date: day(3), start: "10:00", minutes: 60 }]]);
});

test("ההצעה תקפה עד תחילת האימון הראשון שבה", async () => {
  await (await connect("1")).call("save_proposal", proposal());
  const [saved] = await proposalsOf("dana");
  assert.equal(saved.data().expiresAt.toMillis(), israelInstant(day(2), "18:00").getTime());
  // הצעה שפג תוקפה לא חוסמת הצעה חדשה.
  await saved.ref.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal((await (await connect("1")).call("save_proposal", proposal())).status, "pending");
  assert.equal((await saved.ref.get()).data().status, "expired");
});

test("זמינות אמיתית: דפים, יום שלם, אירוע פנוי ואירוע שחוצה חצות", async () => {
  const id = CALENDARS[1];
  fake.add(id, "a", day(1), "10:00", "11:00");
  fake.add(id, "b", day(2), "10:00", "11:00", { transparency: "transparent" });
  fake.add(id, "c", day(3), "00:00", "00:00", { start: { date: day(3) }, end: { date: day(4) } });
  fake.add(id, "d", day(4), "21:00", "07:00", { end: { dateTime: `${day(5)}T07:00:00`, timeZone: "Asia/Jerusalem" } });
  // Google מחזירה גם שעות עם אזור זמן.
  fake.add(id, "e", day(6), "00:00", "00:00", { start: { dateTime: israelInstant(day(6), "12:00").toISOString() }, end: { dateTime: israelInstant(day(6), "13:00").toISOString() } });
  const { days } = await (await connect("1")).call("get_calendar_availability", week);
  assert.deepEqual(days.slice(1).map((d) => d.busy), [
    [{ from: "10:00", to: "11:00" }], [], [{ from: "00:00", to: "24:00" }],
    [{ from: "21:00", to: "24:00" }], [{ from: "00:00", to: "07:00" }], [{ from: "12:00", to: "13:00" }],
  ]);
  assert.deepEqual(days[3].free, []);
});

test("L3 א: כלי הביצוע דוחה כל הצעה שלא אושרה, פגה או שייכת לאחרת, והיומנים לא משתנים", async () => {
  fake.add(CALENDARS[1], "x", day(1), "10:00", "11:00");
  const before = fake.snapshot();
  for (const status of ["pending", "rejected", "cancelled", "expired", "done", "failed"]) {
    const id = await given("dana", status);
    assert.equal((await execute(id)).error, "NOT_APPROVED", status);
    assert.equal(await statusOf(id), status);
  }
  const others = await given("noa", "approved");
  assert.equal((await (await connect("1", "execute")).call("apply_approved_proposal", { proposalId: others })).error, "NOT_FOUND");
  assert.equal(await statusOf(others, "noa"), "approved");
  const late = await given("dana", "approved", { expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await execute(late)).error, "EXPIRED");
  assert.equal(await statusOf(late), "expired");
  assert.equal(fake.writes, 0);
  assert.equal(fake.snapshot(), before);
});

test("הצעה שאושרה נכתבת רק ביומן של המשתמשת, ורק אז היא בוצעה. בשני הכיוונים", async () => {
  for (const [mine, others] of [["1", "2"], ["2", "1"]]) {
    fake.calendars.clear();
    fake.add(CALENDARS[others], "x", day(2), "18:00", "19:00"); // אותו זמן, אצל האחרת
    const before = JSON.stringify([...fake.events(CALENDARS[others])]);
    const id = await given(USERS[mine], "approved");
    assert.deepEqual(await execute(id, mine), { status: "done", eventCount: 1 });
    assert.equal(await statusOf(id, USERS[mine]), "done");
    const [event] = written(mine);
    assert.equal(event.start.dateTime, `${day(2)}T18:00:00`);
    assert.equal(event.end.dateTime, `${day(2)}T19:00:00`);
    assert.match(event.description, /סקוואט: 3 סטים × 10 חזרות, 40 ק״ג/);
    assert.equal(event.attendees, undefined);
    assert.equal(JSON.stringify([...fake.events(CALENDARS[others])]), before);
  }
});

test("הרצה כפולה לא יוצרת אירועים כפולים, גם אחרי תקלה לפני הסימון", async () => {
  const id = await given("dana", "approved");
  await execute(id);
  assert.equal((await execute(id)).error, "NOT_APPROVED");
  await db.doc(`users/dana/proposals/${id}`).update({ status: "approved" });
  assert.equal((await execute(id)).status, "done");
  assert.equal(written().length, 1);
  // אירוע שנמחק ביומן ואושר שוב חוזר, באותו מזהה.
  fake.events(CALENDARS[1]).get(written()[0].id).status = "cancelled";
  await db.doc(`users/dana/proposals/${id}`).update({ status: "approved" });
  await execute(id);
  assert.deepEqual(written().map((e) => e.status), ["confirmed"]);
});

test("הצעה חדשה לאותו שבוע מזיזה אימון, ואימון שירד מסומן ולא נמחק", async () => {
  const [lower] = proposal().sessions;
  await execute(await given("dana", "approved", { sessions: [lower, { ...lower, sessionId: "full", date: day(3),
    exercises: [{ exerciseId: "goblet-squat", sets: 3, reps: 12, weightKg: 14 }] }] }));
  const { call } = await connect("1");
  const { days } = await call("get_calendar_availability", week);
  assert.ok(days.every((d) => d.busy.length === 0), "אירועי LiftN של השבוע לא חוסמים תכנון חדש");
  await execute(await given("dana", "approved", { sessions: [{ ...lower, date: day(4) }] }));
  const events = Object.fromEntries(written().map((e) => [e.extendedProperties.private.session, e]));
  assert.equal(events.lower.start.dateTime, `${day(4)}T18:00:00`);
  assert.equal(events.full.transparency, "transparent");
  assert.match(events.full.summary, /^לא מתקיים/);
  assert.equal(written().length, 2);
});

test("הזמן נתפס אחרי האישור: שום דבר לא נכתב, ונשמרת הצעה חדשה", async () => {
  const id = await given("dana", "approved");
  const { call } = await connect("1", "execute", id);
  assert.equal((await call("get_approved_proposal")).proposalId, id);
  // כל עוד ההצעה מתאימה, הסוכן לא יכול להחליף את מה שאושר.
  assert.equal((await call("save_proposal", proposal())).error, "STILL_VALID");
  assert.equal((await call("ask_user", { question: "q", why: "w" })).error, "STILL_VALID");
  fake.add(CALENDARS[1], "x", day(2), "18:30", "19:30");
  assert.equal((await call("apply_approved_proposal", { proposalId: id })).error, "NOT_FREE");
  assert.equal(await statusOf(id), "expired");
  assert.equal(fake.writes, 0);
  const moved = proposal();
  moved.sessions[0].date = day(3);
  assert.equal((await call("save_proposal", moved)).status, "pending");
});

test("כאב שדווח אחרי האישור עוצר העלאה", async () => {
  const heavier = proposal().sessions;
  heavier[0].exercises[0].weightKg = 42.5;
  const id = await given("dana", "approved", { sessions: heavier });
  assert.equal((await execute(id)).error, "PAIN_BLOCKS_INCREASE");
  assert.equal(fake.writes, 0);
});

test("כתיבה שנכשלה, או אירוע שנקרא בחזרה אחרת, לא מסומנים כבוצעה", async () => {
  for (const [problem, code] of [["failWrites", "CALENDAR_DOWN"], ["corrupt", "CALENDAR_MISMATCH"]]) {
    const id = await given("dana", "approved");
    fake[problem] = true;
    assert.equal((await execute(id)).error, code);
    assert.equal(await statusOf(id), "approved");
    fake[problem] = false;
    assert.equal((await execute(id)).status, "done"); // ניסיון חוזר מצליח
  }
  assert.equal(written().length, 1);
});

test("L3 ב ו-L4: הזמינות מגיעה רק מהיומן של המשתמשת, בלי כותרות, בשני הכיוונים", async () => {
  const days = { 1: day(1), 2: day(2) };
  for (const account of ["1", "2"]) fake.add(CALENDARS[account], "x", days[account], "18:00", "19:00");
  for (const [mine, others] of [["1", "2"], ["2", "1"]]) {
    const { call } = await connect(mine);
    const result = await call("get_calendar_availability", week);
    const busy = Object.fromEntries(result.days.map((d) => [d.date, d.busy.length]));
    assert.equal(busy[days[mine]], 1);
    assert.equal(busy[days[others]], 0);
    assert.ok(!JSON.stringify(result).includes("אשר"));
    assert.equal((await call("get_calendar_availability", { ...week, calendarId: CALENDARS[others] })).error, "BAD_INPUT");
  }
});

const heavierUpper = () => proposal({ sessions: [{ sessionId: "upper", date: day(2), start: "18:00", minutes: 60, exercises: [{ exerciseId: "lat-pulldown", sets: 3, reps: 10, weightKg: 36 }] }] });
test("ONB-10, SAF-02: כאב בשאלון, ״ללא יעדים״ או תשובה חסרה חוסמים כל העלאה, והסוכן לא יודע למה", async () => {
  const profile = db.doc("users/dana/profile/main");
  for (const answers of [{ noTargets: false, pauseLoadChanges: true }, { noTargets: true, pauseLoadChanges: false }, {}]) {
    await profile.set(answers);
    const { call } = await connect("1");
    const data = await call("get_training_data", { weeksBack: 1 });
    assert.equal(data.loadCanIncrease, false);
    assert.ok(!/noTargets|pauseLoad|basis|light/.test(JSON.stringify(data)));
    assert.equal((await call("save_proposal", heavierUpper())).error, "NO_INCREASE", JSON.stringify(answers));
  }
  // נבדק שוב גם אחרי האישור
  const id = await given("dana", "approved", { sessions: heavierUpper().sessions });
  assert.equal((await execute(id)).error, "NO_INCREASE");
  assert.equal(fake.writes, 0);
  await profile.set({ noTargets: false, pauseLoadChanges: false });
  assert.equal((await (await connect("1")).call("save_proposal", heavierUpper())).status, "pending");
});

test("AGT-11, AGT-09: תשובה, תיקון ומחיקה מגיעים לריצה הבאה, ואי אפשר להציע בלי לקרוא אותם", async () => {
  const first = await connect("1");
  assert.ok((await first.call("ask_user", { question: "בוקר או ערב?", why: "w" })).saved);
  await db.doc(`users/dana/agentQuestions/${first.runId}`).update({ answer: "רק בבוקר", answeredAt: Timestamp.now() });
  await db.doc("users/dana/coachMemory/fixed").set({ kind: "preference", text: "עד 45 דקות", date: today, active: true });
  await db.doc("users/dana/coachMemory/health").set({ kind: "preference", text: "יש לי דלקת", date: today, active: true });
  await db.doc("users/dana/coachMemory/gone").set({ kind: "preference", text: "נמחק", date: today, active: false });
  await db.doc("users/dana/proposals/old").set({ status: "rejected", summary: "הצעה קודמת", weekFrom: week.from, createdAt: Timestamp.now() });
  const { call } = await connect("1", "proposal", undefined, { memory: false });
  assert.equal((await call("save_proposal", proposal())).error, "MEMORY_NOT_READ");
  assert.equal((await call("ask_user", { question: "q", why: "w" })).error, "MEMORY_NOT_READ");
  const { items, answers, decisions } = await call("get_coach_memory");
  assert.deepEqual(items.map((i) => i.text).sort(), ["מעדיפה להתאמן בערב, ולא יותר משעה.", "עד 45 דקות"].sort());
  assert.deepEqual(answers, [{ question: "בוקר או ערב?", answer: "רק בבוקר", date: today }]);
  assert.deepEqual(decisions, [{ weekFrom: week.from, summary: "הצעה קודמת", decision: "נדחתה" }]);
  assert.equal((await call("save_proposal", proposal())).status, "pending");
});

test("השבוע שבוצע נשמר לאפליקציה רק יחד עם ״בוצעה״, והתוכנית הקבועה לא משתנה", async () => {
  const plan = db.doc("users/dana/trainingPlan/current"), weeks = db.collection("users/dana/weekPlans"), before = (await plan.get()).data();
  const id = await given("dana", "approved");
  fake.failWrites = true;
  await execute(id);
  assert.equal((await weeks.get()).size, 0);
  fake.failWrites = false;
  await execute(id);
  const [saved] = (await weeks.get()).docs;
  assert.equal(saved.id, week.from);
  assert.equal(saved.data().proposalId, id);
  assert.equal(saved.data().sessions[0].date, day(2));
  assert.deepEqual((await plan.get()).data(), before);
  // הצעות של calendar-test לא מגיעות לאפליקציה
  const test = await given("noa", "approved");
  await db.doc(`users/noa/proposals/${test}`).update({ isTest: true });
  assert.equal((await execute(test, "2")).status, "done");
  assert.equal((await db.collection("users/noa/weekPlans").get()).size, 0);
});

test("AGT-12: ביטול אחרי האישור מונע את הכתיבה, גם כשהוא מגיע באמצע הבדיקה", async () => {
  const id = await given("dana", "approved"), ref = db.doc(`users/dana/proposals/${id}`);
  await ref.update({ status: "cancelled" });
  assert.equal((await execute(id)).error, "NOT_APPROVED");
  await ref.update({ status: "approved" });
  fake.onList = () => ref.update({ status: "cancelled" }); // בזמן שהשרת בודק את היומן
  assert.equal((await execute(id)).error, "NOT_APPROVED");
  fake.onList = null;
  assert.equal(await statusOf(id), "cancelled");
  assert.equal(fake.writes, 0);
});

test("שניות נכתבות ביומן כשניות, ולא כחזרות", async () => {
  await db.doc("users/dana/trainingPlan/current").set({ sessions: [{ sessionId: "core", name: "בטן", weekday: 2, minutes: 20, exercises: [{ exerciseId: "plank", name: "פלאנק", region: "core", sets: 2, reps: 45, weightKg: 0 }] }] });
  const { call } = await connect("1");
  assert.equal((await call("get_training_data", { weeksBack: 1 })).plan.sessions[0].exercises[0].repsAre, "seconds");
  const core = [{ sessionId: "core", date: day(2), start: "18:00", minutes: 20, exercises: [{ exerciseId: "plank", sets: 2, reps: 45, weightKg: 0 }] }];
  assert.equal((await call("save_proposal", proposal({ sessions: core }))).status, "pending");
  await execute(await given("dana", "approved", { sessions: core }));
  assert.match(written()[0].description, /2 סטים × 45 שניות$/);
});
