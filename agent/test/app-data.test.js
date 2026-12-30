// נתונים שהאפליקציה שומרת, דרך שרת ה-MCP: הסוכן קורא אותם ושומר הצעה, והגבולות עובדים (WRK-01, WRK-09, SAF-05).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Firestore } from "@google-cloud/firestore";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { applyChange, finishWorkout, startWorkout, weightChanges } from "../../app/workouts/log.js";
import { buildPlan } from "../../app/workouts/plan.js";
import { addDays, todayInIsrael, weekToPlan } from "../../app/agent/dates.js";
import { startFakeCalendar } from "./fake-calendar.js";

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, "הבדיקות רצות רק מול אמולטור");
const projectId = "demo-app-data-test", db = new Firestore({ projectId });
const today = todayInIsrael(), week = weekToPlan(today), fake = await startFakeCalendar(), clients = [];

async function connect() {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../server.js", import.meta.url))],
    env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST, GOOGLE_CLOUD_PROJECT: projectId,
      AGENT_TEST_USERS: "dana noa", AGENT_CALENDARS: "one@group.calendar.google.com\ntwo@group.calendar.google.com", LIFTN_CALENDAR_URL: fake.url,
      LIFTN_ACCOUNT: "1", LIFTN_RUN_ID: randomUUID(), LIFTN_RUN_TYPE: "proposal" },
  }));
  clients.push(client);
  await client.callTool({ name: "get_coach_memory", arguments: {} });
  return async (name, args = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    return isError ? { error: content[0].text.split(":")[0] } : JSON.parse(content[0].text);
  };
}
const calm = { areas: [], regions: [] };
let plan;
before(async () => {
  ({ plan } = buildPlan({ days: [0, 1, 3], workoutTypes: ["gym", "yoga"], gymDays: 2, goals: ["loss"], noTargets: false, pauseLoadChanges: false }, { experience: "some", since: today }));
  const session = plan.sessions[0], started = startWorkout(session, { today: addDays(today, -1), now: 1, random: "a" });
  // סקוואט גביע ודד באג נרשמו, השאר לא. דווח כאב בברך.
  const done = finishWorkout({ ...started, exercises: started.exercises.map((e) => (e.exerciseId === "goblet-squat" ? { ...e, sets: [{ reps: 10, weightKg: 12 }] } : e.exerciseId === "dead-bug" ? { ...e, sets: [{ reps: 8, weightKg: 0 }] } : e)), pain: [{ area: "knee", exerciseId: "goblet-squat" }] });
  plan = weightChanges(plan, done, calm).reduce(applyChange, plan);
  const { id, ...workout } = done;
  await db.doc("users/dana/trainingPlan/current").set({ ...plan, updatedAt: new Date() });
  await db.doc(`users/dana/workouts/${id}`).set({ ...workout, updatedAt: new Date() });
});
after(async () => { await Promise.all(clients.map((c) => c.close())); await fake.stop(); });

const proposal = (change = {}) => ({
  summary: "s", reason: "r", alternatives: [{ option: "o", whyNot: "w" }],
  sessions: plan.sessions.map(({ sessionId, minutes, exercises }, i) => ({ sessionId, minutes, date: addDays(week.from, 2 + 2 * i), start: "18:00",
    exercises: exercises.map(({ exerciseId, sets, reps, weightKg }) => ({ exerciseId, sets, reps, weightKg, ...(exerciseId === change.exerciseId && change) })) })),
});

test("הסוכן קורא תוכנית ואימון מהאפליקציה", async () => {
  const data = await (await connect())("get_training_data", { weeksBack: 1 });
  assert.equal(data.plan.sessions[0].exercises.find((e) => e.exerciseId === "goblet-squat").weightKg, 12);
  assert.deepEqual(data.workouts.items.map((w) => [w.status, w.exercises.length, w.pain[0].area]), [["done", 2, "knee"]]);
});

test("כאב בברך מהאפליקציה: העלאה בסקוואט גביע נדחית, ואותו עומס מתקבל", async () => {
  const call = await connect();
  assert.equal((await call("save_proposal", proposal({ exerciseId: "goblet-squat", weightKg: 13 }))).error, "PAIN_BLOCKS_INCREASE");
  assert.equal((await call("save_proposal", proposal())).status, "pending");
  const [saved] = (await db.collection("users/dana/proposals").get()).docs.map((d) => d.data());
  assert.deepEqual(saved.painAreas, ["knee"]);
  assert.equal(saved.before.length, 2); // יוגה לא נכנסת להצעה, ולכן גם לא נמחקת בה
  assert.ok(saved.after.every((s) => s.name && s.exercises.every((e) => e.name)));
});
