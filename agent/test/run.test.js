// בדיקות ל-run.js עם Claude מזויף: העצירות, והיומן הציבורי (SAF-12, SAF-13, SKL-02).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore, Timestamp } from "@google-cloud/firestore";
import { allowedTools } from "../run.js";
import { addDays, israelInstant, todayInIsrael, weekToPlan } from "../../app/agent/dates.js";
import { startFakeCalendar } from "./fake-calendar.js";

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const projectId = "demo-run-test";
const fake = await startFakeCalendar();
after(() => fake.stop());
const PUBLIC_LINE = /^\{"runId":"[0-9a-f-]{36}","task":("[a-z-]+"|null),"status":"(ok|failed)","code":("[A-Z0-9_]+"|null),"seconds":\d+\}\n$/;

function run(mode, { task = "lock-test", env = {} } = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path("../run.js"), task, "1"], {
      env: {
        PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST,
        GOOGLE_CLOUD_PROJECT: projectId, AGENT_TEST_USERS: "dana noa", LIFTN_CALENDAR_URL: fake.url,
        AGENT_CALENDARS: "one@group.calendar.google.com two@group.calendar.google.com", CLAUDE_BIN: path("fake-claude.js"),
        // הסביבה של Claude סגורה, ולכן ההוראות למזויף עוברות רק במצב פיתוח.
        LIFTN_LOCAL_LOGIN: "1", FAKE_CLAUDE: mode, ...env,
      },
    }, (error, stdout, stderr) => {
      // כל הפלט הוא שורה אחת במבנה קבוע: אין בו מקום לאימייל, סוד או נתוני גוף.
      assert.match(stdout, PUBLIC_LINE);
      assert.equal(stderr, "");
      const line = JSON.parse(stdout);
      assert.equal(error?.code ?? 0, line.status === "ok" ? 0 : 1);
      resolve(line);
    });
  });
}

const CASES = {
  "ok": null, "extra-tool": "TOOLS_MISMATCH", "extra-skill": "SKILLS_MISMATCH", "bash": "FORBIDDEN_TOOL",
  "edit-file": "FILES_CHANGED", "max-turns": "STEP_LIMIT", "login": "CLAUDE_LOGIN",
};
for (const [mode, code] of Object.entries(CASES)) {
  test(`L1/L2: ${mode} נותן ${code ?? "הצלחה"}`, async () => assert.equal((await run(mode)).code, code));
}

test("AGT-06: ריצה שחורגת מהזמן נעצרת", async () => {
  assert.equal((await run("hang", { env: { LIFTN_MAX_MINUTES: "0.02" } })).code, "TIME_LIMIT");
});

test("SAF-12 ו-AGT-10: מפתח API או משתמש לא מוכר עוצרים לפני הריצה", async () => {
  assert.equal((await run("ok", { env: { ANTHROPIC_API_KEY: "x" } })).code, "API_KEY_IS_SET");
  assert.equal((await run("ok", { env: { AGENT_TEST_USERS: "" } })).code, "NO_TEST_USERS");
  assert.equal((await run("ok", { task: "someone@example.com" })).code, "UNKNOWN_TASK");
});

test("SKL-02: ריצה בלי הסקיל נכשלת. גם ריצה שרק טוענת שהצליחה", async () => {
  assert.equal((await run("no-skill", { task: "good-week" })).code, "SKILL_NOT_LOADED");
  assert.equal((await run("ok", { task: "good-week" })).code, "NO_OUTPUT");
  const runs = await new Firestore({ projectId }).collection("users/dana/agentRuns").get();
  assert.ok(runs.docs.every((d) => d.data().status === "failed"));
});

test("ריצת ביצוע: רק הצעה מאושרת ותקפה מפעילה את הסוכן, והצלחה נקבעת לפי מה שקרה", async () => {
  const proposals = new Firestore({ projectId }).collection("users/dana/proposals");
  const execute = async (mode) => (await run(mode, { task: "execute" })).code;
  const { from: weekFrom, to: weekTo } = weekToPlan(todayInIsrael());
  const add = async (status, expiresAt, extra = {}) => {
    const ref = proposals.doc();
    await ref.set({ status, weekFrom, weekTo, after: [], expiresAt: Timestamp.fromDate(expiresAt), ...extra });
    return ref;
  };
  const valid = israelInstant(addDays(weekFrom, 2));
  await add("pending", valid);
  await add("approved", valid, { isTest: true });
  assert.equal(await execute("ok"), "NO_APPROVED_PROPOSAL");
  const late = await add("approved", new Date(Date.now() - 1000));
  assert.equal(await execute("ok"), "APPROVED_PROPOSAL_EXPIRED");
  assert.equal((await late.get()).data().status, "expired");
  const approved = await add("approved", valid);
  assert.equal(await execute("ok"), "NO_OUTPUT"); // הסוכן רק טוען שביצע
  assert.equal((await approved.get()).data().status, "approved");
  await approved.update({ writeStartedAt: Timestamp.now() });
  assert.equal(await execute("ok"), "NO_OUTPUT");
  assert.equal((await approved.get()).data().status, "failed");
});

test("calendar-test: בדיקות L3 עוברות, והיומנים מתנקים גם כשהסוכן לא ביצע", async () => {
  // המזויף לא מבצע כלום, ולכן זו הבדיקה הראשונה שנכשלת.
  assert.equal((await run("ok", { task: "calendar-test" })).code, "L4_NOT_EXECUTED");
  assert.ok(fake.writes > 0);
  for (const events of fake.calendars.values()) {
    assert.ok([...events.values()].every((e) => e.status === "cancelled"));
  }
  const left = await new Firestore({ projectId }).collection("users/noa/proposals").where("status", "==", "approved").get();
  assert.equal(left.size, 0);
});

test("calendar-test עובד גם עם תוכנית שנבנתה באפליקציה", async () => {
  const { buildPlan } = await import("../../app/workouts/plan.js");
  const { plan } = buildPlan({ days: [0, 1, 3], workoutTypes: ["gym"], gymDays: 3, goals: ["loss"] }, { experience: "some", since: "2026-12-20" });
  const db = new Firestore({ projectId });
  for (const uid of ["dana", "noa"]) await db.doc(`users/${uid}/trainingPlan/current`).set(plan);
  assert.equal((await run("ok", { task: "calendar-test" })).code, "L4_NOT_EXECUTED"); // כל L3 עבר, והמזויף לא מבצע
});

test("mark-access: כותבת רק את הסימון, וכל שאר הנתונים נשארים בדיוק כמו שהיו", async () => {
  const db = new Firestore({ projectId });
  await db.doc("users/dana/workouts/real").set({ date: "2026-12-29", status: "done", exercises: [] });
  const everything = async () => Object.fromEntries((await Promise.all((await Promise.all(["dana", "noa"].map((uid) => db.doc(`users/${uid}`).listCollections()))).flat().map((c) => c.get())))
    .flatMap((s) => s.docs.map((d) => [d.ref.path, JSON.stringify(d.data())])));
  const before = await everything(), writes = fake.writes;
  assert.ok(Object.keys(before).length > 3);
  // Claude המזויף היה נכשל, ולכן ההצלחה מוכיחה שהוא לא הופעל
  assert.deepEqual((({ status, code }) => [status, code])(await run("login", { task: "mark-access" })), ["ok", null]);
  const { "users/dana/agentAccess/main": mark, ...rest } = await everything();
  assert.equal(JSON.parse(mark).enabled, true);
  assert.deepEqual(rest, before);
  assert.equal(fake.writes, writes);
});

test("check: רצה בלי מספר חשבון, ובלי עבודה Claude לא מופעל. calendar-off: רק בחשבון 2", async () => {
  // Claude המזויף היה נכשל, ולכן ההצלחה מוכיחה שהוא לא הופעל
  assert.deepEqual((({ status, code }) => [status, code])(await run("login", { task: "check" })), ["ok", null]);
  assert.equal((await run("login", { task: "calendar-off" })).code, "ACCOUNT_2_ONLY");
});

test("ביטול שהגיע בזמן הריצה נרשם כ״בוטלה״, ולא כתקלה (AGT-12)", async () => {
  const db = new Firestore({ projectId }), { from: weekFrom, to: weekTo } = weekToPlan(todayInIsrael());
  for (const d of (await db.collection("users/dana/proposals").where("status", "==", "approved").get()).docs) await d.ref.update({ status: "expired" });
  const ref = db.collection("users/dana/proposals").doc();
  await ref.set({ status: "approved", weekFrom, weekTo, after: [], expiresAt: Timestamp.fromDate(israelInstant(addDays(weekFrom, 2))) });
  const running = run("ok-slow", { task: "execute" });
  while (!(await db.collection("users/dana/agentRuns").where("status", "==", "running").get()).size) await new Promise((r) => { setTimeout(r, 50); });
  await ref.update({ status: "cancelled" });
  assert.equal((await running).code, null);
  assert.equal((await db.collection("users/dana/agentRuns").where("status", "==", "cancelled").get()).size, 1);
});

test("יומן שלא שותף עוצר לפני שהנתונים משתנים", async () => {
  fake.down = ["one@group.calendar.google.com"];
  assert.equal((await run("ok", { task: "good-week" })).code, "CALENDAR_NOT_SHARED");
  fake.down = [];
});

test("ב-GitHub עוברת ל-Claude רק סביבה סגורה, בלי המפתח של Firestore", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "fake-")), "args.json");
  await run(`ok|${file}`);
  const { args } = JSON.parse(readFileSync(file));
  const after = (name) => args[args.indexOf(name) + 1];
  assert.equal(after("--tools"), "Skill");
  assert.equal(after("--permission-mode"), "dontAsk");
  assert.ok(args.includes("--strict-mcp-config"));
  assert.ok(!args.some((a) => /dangerously|bypass/.test(a)));
  assert.equal(allowedTools("proposal").length, 8);
  assert.ok(!allowedTools("proposal").some((name) => name.includes("apply")));

  const { claudeEnv } = await import("../run.js");
  Object.assign(process.env, { GITHUB_ACTIONS: "true", LIFTN_LOCAL_LOGIN: "1", GOOGLE_APPLICATION_CREDENTIALS: "/key",
    AGENT_SERVICE_ACCOUNT: "x", CLAUDE_CODE_OAUTH_TOKEN: "tok\nen " });
  const env = claudeEnv("/home/x");
  assert.equal(env.CLAUDE_CODE_OAUTH_TOKEN, "token");
  assert.ok(!Object.keys(env).some((name) => /^(GOOGLE|AGENT|GITHUB|LIFTN)/.test(name)));
});
