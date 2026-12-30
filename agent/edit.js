// עריכה של הצעה שמחכה לאישור (UX-08). בלי Claude: רק בדיקות.
// הבקשה מגיעה מהדפדפן, ולכן כל שדה בה נחשב לא אמין. כאן נקבע מה מותר, ולא במסך.
import { randomUUID } from "node:crypto";
import { FieldValue } from "@google-cloud/firestore";
import { z } from "zod";
import { isDate, israelTime } from "../app/agent/dates.js";
import { checkLoad, checkRest, checkSchedule, ToolError } from "../app/agent/limits.js";
import { isLapsed, loadChecks, nowOf, proposalFields, user } from "./tools.js";

const id = z.string().min(1).max(60);
const SESSIONS = z.array(z.strictObject({
  sessionId: id,
  date: z.string().refine(isDate),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  exercises: z.array(z.strictObject({
    exerciseId: id,
    sets: z.int().min(1).max(10),
    reps: z.int().min(1).max(600),
    weightKg: z.number().min(0).max(300),
  })).min(1).max(12),
})).max(7);

// מותר לשנות או להוריד רק מה שכבר בהצעה. המשך נשאר מההצעה.
function editedSessions(proposal, raw) {
  const parsed = SESSIONS.safeParse(raw);
  if (!parsed.success) throw new ToolError("BAD_EDIT", "הנתונים לא תקינים.");
  const known = new Map(proposal.after.map((s) => [s.sessionId, s]));
  return parsed.data.map((session) => {
    const old = known.get(session.sessionId);
    if (!old || !session.exercises.every((e) => old.exercises.some((x) => x.exerciseId === e.exerciseId))) {
      throw new ToolError("BAD_EDIT", "אפשר לשנות רק אימונים ותרגילים שבהצעה.");
    }
    return { ...session, minutes: old.minutes };
  });
}

const essence = (sessions) => JSON.stringify(sessions
  .map((s) => [s.sessionId, s.date, s.start, s.exercises.map((e) => [e.exerciseId, e.sets, e.reps, e.weightKg]).sort()]).sort());

const stillPending = (proposal, now) => {
  if (proposal?.status !== "pending" || proposal.isTest) throw new ToolError("NOT_PENDING", "ההצעה כבר לא מחכה לאישור.");
  if (isLapsed(proposal, now)) throw new ToolError("EDIT_TOO_LATE", "מועד האימון הראשון כבר עבר.");
};

// base: { db, uid, calendarId, today }. finish(tx, change): סוגר את הבקשה באותה פעולה שיוצרת את הגרסה.
export async function applyEdit(base, { proposalId, sessions: raw }, finish) {
  const proposals = user(base).collection("proposals"), old = proposals.doc(proposalId);
  const proposal = (await old.get()).data();
  stillPending(proposal, nowOf(base));
  const ctx = { ...base, week: { from: proposal.weekFrom, to: proposal.weekTo } };
  const sessions = editedSessions(proposal, raw);
  if (essence(sessions) === essence(proposal.after)) throw new ToolError("NO_CHANGE", "לא השתנה כלום.");

  // כשהיומן לא זמין נזרקת שגיאה, והעריכה לא נשמרת: אי אפשר לבדוק את הזמנים.
  const checks = await loadChecks(ctx);
  checkSchedule({ ...checks, week: ctx.week, sessions, now: israelTime(nowOf(ctx)) });
  checkRest({ ...checks, sessions });
  checkLoad({ ...checks, sessions });

  const newId = randomUUID();
  await ctx.db.runTransaction(async (tx) => {
    // אישור, דחייה או עריכה אחרת שהגיעו בינתיים
    const current = (await tx.get(old)).data();
    stillPending(current, nowOf(ctx));
    tx.update(old, { status: "expired", expiredReason: "EDITED", replacedBy: newId });
    tx.create(proposals.doc(newId), {
      ...proposalFields(ctx, checks, sessions),
      runId: current.runId ?? null,
      summary: current.summary,
      reason: current.reason,
      alternatives: current.alternatives ?? [],
      editedFrom: proposalId,
    });
    finish(tx, { newProposalId: newId });
  });
  return newId;
}
