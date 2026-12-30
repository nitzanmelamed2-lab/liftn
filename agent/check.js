// הריצה שהאפליקציה מפעילה, וגם התזמון (AGT-04, AGT-11, AGT-12, UX-08).
// עוברת על חשבונות הבדיקה, ובכל אחד: עריכה, הצעה שאושרה, בקשת שבוע. בלי עבודה, Claude לא מופעל.
import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "@google-cloud/firestore";
import { israelInstant, todayInIsrael, weekToPlan } from "../app/agent/dates.js";
import { ToolError } from "../app/agent/limits.js";
import { resolveAccount, testUserIds } from "./accounts.js";
import { listEvents } from "./calendar.js";
import { applyEdit } from "./edit.js";
import { isCalendarProblem, isLapsed, user } from "./tools.js";

export const DAILY_REQUESTS = 6; // [הצעה], אושר
export const MAX_ATTEMPTS = 3;
const STUCK_MS = 15 * 60_000; // כמו ב-app/agent/status.js וב-firestore.rules
// ריצה של Claude נמשכת עד 10 דקות, והמשימה כולה עד 30. מה שלא מתחיל בזמן מחכה לריצה הבאה.
const START_WITHIN_MS = 15 * 60_000;

const now = () => FieldValue.serverTimestamp();
const requestRef = (who) => user(who).collection("agentRequests").doc("current");

// מתי הביצוע האוטומטי התחיל לפעול בחשבון. נקבע פעם אחת, בריצה הראשונה.
// הצעה שאושרה לפני כן לא מבוצעת לבד. null: החשבון לא סומן כחשבון בדיקה.
function autoSince(who) {
  const ref = user(who).collection("agentAccess").doc("main");
  return who.db.runTransaction(async (tx) => {
    const access = (await tx.get(ref)).data();
    if (access?.enabled !== true) return null;
    if (access.autoSince) return access.autoSince;
    const since = Timestamp.now();
    tx.update(ref, { autoSince: since });
    return since;
  });
}

// לוקחת בקשה שמחכה. בקשה שבוטלה בינתיים לא נלקחת.
const claim = (who, runId) => who.db.runTransaction(async (tx) => {
  const request = (await tx.get(requestRef(who))).data();
  if (request?.status !== "waiting") return null;
  tx.update(requestRef(who), { status: "running", startedAt: now(), runId });
  return request;
});
// בקשה חדשה יכולה להחליף בקשה שנתקעה. ריצה ישנה לא סוגרת אותה.
async function close(who, runId, change) {
  await who.db.runTransaction(async (tx) => {
    const request = (await tx.get(requestRef(who))).data();
    if (request?.status === "running" && request.runId === runId) tx.update(requestRef(who), { ...change, finishedAt: now() });
  });
}

async function doEdit(who) {
  const runId = randomUUID(), request = await claim(who, runId);
  if (!request) return null;
  try {
    await applyEdit(who, request, (tx, change) => tx.update(requestRef(who), { status: "done", finishedAt: now(), ...change }));
    return null;
  } catch (error) {
    const known = error instanceof ToolError;
    // סירוב של הגבולות הוא תוצאה רגילה. ההצעה המקורית נשארת כמו שהיא.
    await close(who, runId, { status: "failed", code: known ? error.code : "EDIT_FAILED", at: known ? error.at : {} });
    return known ? null : "EDIT_FAILED";
  }
}

// האישור הראשון שאפשר לבצע לבד.
async function nextApproved(who, since) {
  const { docs } = await user(who).collection("proposals").where("status", "==", "approved").get();
  const mine = docs.filter((d) => !d.data().isTest && d.data().decidedAt?.toMillis() >= since.toMillis());
  let next = null;
  for (const d of mine.sort((a, b) => a.data().expiresAt.toMillis() - b.data().expiresAt.toMillis())) {
    const { writeStartedAt } = d.data();
    // ריצה שמתה באמצע הכתיבה: אולי חלק נכתב, ולכן לא מנסים שוב לבד.
    const change = writeStartedAt ? Date.now() - writeStartedAt.toMillis() > STUCK_MS && { status: "failed" }
      : isLapsed(d.data(), new Date()) && { status: "expired", expiredReason: "PAST_TIME" };
    if (change) await ifApproved(who, d.ref, change);
    else if (!writeStartedAt) next ??= d;
  }
  return next;
}
// ביטול שהגיע בינתיים נשאר ביטול.
const ifApproved = (who, ref, change) => who.db.runTransaction(async (tx) => {
  const current = (await tx.get(ref)).data();
  if (current?.status !== "approved") return false;
  tx.update(ref, change);
  return true;
});

async function doExecute(who, since, runAgent) {
  const next = await nextApproved(who, since);
  if (!next) return null;
  try {
    await listEvents(who.calendarId, who.today, who.today, "items(id)");
  } catch (error) {
    if (!isCalendarProblem(error)) throw error;
    await ifApproved(who, next.ref, { calendarDownAt: now() });
    return null; // האישור נשמר, והריצה הבאה תנסה שוב
  }
  // סופרים לפני הריצה, כדי שגם ריצה שמתה תיספר.
  const started = Date.now();
  if (!await ifApproved(who, next.ref, { attempts: FieldValue.increment(1) })) return null;
  const code = await runAgent({ ...who, runId: randomUUID(), runType: "execute", proposalId: next.id });
  const after = (await next.ref.get()).data();
  if (after?.status !== "approved") return code;
  const calendarDown = after.calendarDownAt?.toMillis() >= started - 60_000;
  if (code === "CLAUDE_LIMIT" || calendarDown) await ifApproved(who, next.ref, { attempts: FieldValue.increment(-1) });
  else if (after.attempts >= MAX_ATTEMPTS) await ifApproved(who, next.ref, { status: "failed", failedReason: "NOT_WRITTEN" });
  return calendarDown ? null : code;
}

// למה לא להפעיל את Claude. null: אפשר להפעיל.
export async function refusal(who) {
  const root = user(who), week = weekToPlan(who.today);
  const [plan, proposals, runs] = await Promise.all([
    root.collection("trainingPlan").doc("current").get(),
    root.collection("proposals").where("weekFrom", "==", week.from).get(),
    root.collection("agentRuns").where("startedAt", ">=", Timestamp.fromDate(israelInstant(who.today))).get(),
  ]);
  if (!plan.data()?.sessions?.length) return "NO_PLAN";
  if (proposals.docs.some((d) => ["pending", "approved"].includes(d.data().status) && !isLapsed(d.data(), new Date()))) return "ACTIVE_PROPOSAL";
  // ריצה שנעצרה בגלל מכסת Claude לא נספרת.
  const used = runs.docs.filter((d) => d.data().requested && d.data().code !== "CLAUDE_LIMIT").length;
  return used >= DAILY_REQUESTS ? "DAILY_LIMIT" : null;
}

async function doWeek(who, runAgent) {
  const runId = randomUUID();
  if (!await claim(who, runId)) return null;
  let result = { status: "failed", code: "REQUEST_FAILED" };
  try {
    const no = await refusal(who);
    if (no) { result = { status: "failed", code: no }; return null; }
    const code = await runAgent({ ...who, runId, runType: "proposal", requested: true });
    result = code ? { status: "failed", code } : { status: "done" };
    return code;
  } finally {
    await close(who, runId, result);
  }
}

async function checkAccount(who, { runAgent, canStart }) {
  const since = await autoSince(who);
  if (!since) return null;
  const request = (await requestRef(who).get()).data();
  if (request?.status === "running" && Date.now() - request.startedAt.toMillis() > STUCK_MS) {
    await close(who, request.runId, { status: "failed", code: "STUCK" });
  }
  const waiting = request?.status === "waiting" ? request.kind : null;
  const codes = [];
  if (waiting === "edit") codes.push(await doEdit(who));
  if (canStart()) codes.push(await doExecute(who, since, runAgent));
  if (waiting === "week" && canStart()) codes.push(await doWeek(who, runAgent));
  return codes.find(Boolean) ?? null;
}

// מחזירה קוד של התקלה הראשונה, או null. תקלה בחשבון אחד לא עוצרת את השני.
export async function runCheck({ db, runAgent, env = process.env, started = Date.now() }) {
  const canStart = () => Date.now() - started < START_WITHIN_MS, today = todayInIsrael();
  let first = null;
  const accounts = testUserIds(env.AGENT_TEST_USERS).map((_, i) => String(i + 1));
  for (const account of accounts) {
    const who = { db, account, today, ...resolveAccount(env.AGENT_TEST_USERS, env.AGENT_CALENDARS, account) };
    let code;
    try { code = await checkAccount(who, { runAgent, canStart }); } catch { code = "ACCOUNT_FAILED"; }
    first ??= code;
  }
  return first;
}
