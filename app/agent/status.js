// באיזה מצב הסוכן עכשיו (UX-07). בלי מסך ובלי רשת. הסטטוסים של הצעה: PRD 6.2.
export const STUCK_MS = 15 * 60_000; // ריצה נעצרת אחרי 10 דקות. אם אחרי 15 היא עדיין "פועלת", היא נתקעה
const DAY = 864e5;

export const STATES = {
  waiting: ["clock", "הבקשה נשמרה", "הסוכן יתחיל בקרוב. זה לוקח בדרך כלל כמה דקות, ואפשר לצאת מהאפליקציה."],
  checking: ["hourglass-medium", "העריכה נבדקת", "השרת בודק את הזמנים ביומן ואת גבולות הבטיחות. זה לוקח בדרך כלל כמה דקות."],
  planning: ["hourglass-medium", "מתכנן", "הסוכן קורא את הנתונים ומתכנן את השבוע. זה לוקח עד 10 דקות."],
  executing: ["hourglass-medium", "פועל", "הסוכן בודק שוב את היומן ומבצע את מה שאישרת."],
  question: ["question", "מחכה לתשובה שלך", "לסוכן חסר פרט, ולכן הוא שואל לפני שהוא מציע."],
  pending: ["calendar-check", "מבקש אישור", "יש הצעה לשבוע שמחכה להחלטה שלך."],
  approved: ["clock", "אושרה, ממתינה לביצוע", "האישור נשמר, והביצוע יתחיל לבד. היומן עוד לא עודכן, ואפשר עדיין לבטל."],
  done: ["check-circle", "בוצעה", "היומן והשבוע באפליקציה עודכנו לפי מה שאישרת."],
  failed: ["warning-circle", "נכשל", ""],
  expired: ["x-circle", "פג תוקף", "ההצעה כבר לא בתוקף, ושום דבר לא נכתב."],
  rejected: ["x-circle", "נדחתה", "התוכנית הרגילה נשארה."],
  cancelled: ["x-circle", "בוטלה", "ביטלת לפני הביצוע. התוכנית הרגילה נשארה."],
  idle: ["clock", "ממתין", "אין כרגע הצעה או שאלה."],
};

const FAILED = {
  CLAUDE_LIMIT: "מכסת הסוכן נגמרה לעכשיו. אפשר לנסות שוב מאוחר יותר.",
  DAILY_LIMIT: "הגעת למספר הבקשות היומי. אפשר לבקש שוב מחר.", NO_PLAN: "אין עדיין אימוני כוח בתוכנית, ולכן אין מה להתאים. את התוכנית בונים בלשונית האימונים.",
  STUCK: "הסוכן הפסיק באמצע. אפשר לבקש שוב.",
  TIME_LIMIT: "הסוכן לא סיים בזמן, ולכן נעצר.", STEP_LIMIT: "הסוכן לא סיים במספר הצעדים המותר, ולכן נעצר.",
};
export function failedText({ code, status } = {}) {
  if (status === "running") return "הריצה נעצרה באמצע ולא הסתיימה. כדאי לנסות שוב.";
  if (["DAILY_LIMIT", "NO_PLAN", "STUCK"].includes(code)) return FAILED[code];
  return `${FAILED[code] ?? "הריצה לא הסתיימה בהצלחה."} ${code === "NO_OUTPUT" || !code ? "לא נשמרה הצעה." : ""}`.trim();
}
const EXPIRED = {
  NOT_FREE: "הזמן נתפס ביומן לפני הביצוע, ולכן שום דבר לא נכתב.",
  PAST_TIME: "מועד האימון הראשון עבר לפני הביצוע, ולכן שום דבר לא נכתב.",
  PAIN_BLOCKS_INCREASE: "דווח כאב אחרי האישור, ולכן שום דבר לא נכתב.",
  EDITED: "ההצעה נערכה, והגרסה החדשה מחליפה אותה.",
};

// בקשה שעוד לא הסתיימה. אותו זמן כמו ב-firestore.rules
export const isOpen = (request, now) => request?.status === "waiting" || (request?.status === "running" && now - request.startedAt < STUCK_MS);
export const editOf = (request, proposal) => (request?.kind === "edit" && request.proposalId === proposal?.id ? request : null);
const LONG_WAIT = 45 * 60_000;

// מה קורה עם הצעה שאושרה ועוד לא בוצעה
function approvedText(p, { autoSince, run }) {
  if (!autoSince || !(p.decidedAt >= autoSince)) return "ההצעה אושרה לפני שהביצוע האוטומטי הופעל, ולכן לא תבוצע לבד. אפשר לבטל ולבקש הצעה חדשה.";
  if (p.calendarDownAt > p.decidedAt) return "היומן לא היה זמין, ולכן לא עודכן. ננסה שוב לבד, עד מועד האימון הראשון.";
  const failed = run && (run.status === "failed" || run.status === "running") && run.runType === "execute" && run.startedAt > p.decidedAt;
  if (failed) return run.code === "CLAUDE_LIMIT" ? "מכסת הסוכן נגמרה לעכשיו, והיומן לא עודכן. האישור שלך נשמר, וננסה שוב לבד." : "ניסיון הביצוע האחרון לא הצליח, והיומן לא עודכן. האישור שלך נשמר.";
  return STATES.approved[2];
}

// המצב של הצעה אחת, ומה קרה איתה
export function proposalState(p, now, about = {}) {
  const open = ["pending", "approved"].includes(p.status);
  const key = open && p.writeStartedAt ? "executing" : open && p.expiresAt <= now ? "expired" : Object.hasOwn(STATES, p.status) ? p.status : "expired";
  const text = key === "done" ? (p.eventCount ? `היומן עודכן ונבדק. מספר האימונים ביומן: ${p.eventCount}.` : "היומן עודכן ונבדק: שבוע מנוחה.")
    : key === "approved" ? approvedText(p, about)
    : key === "failed" && p.failedReason === "NOT_WRITTEN" ? "הביצוע לא הצליח אחרי שלושה ניסיונות, ושום דבר לא נכתב ביומן. אפשר לבקש הצעה חדשה."
    : key === "failed" ? "העדכון של היומן לא הושלם, וייתכן שחלק מהאימונים נכתבו. כדאי לבדוק ביומן ולבקש הצעה חדשה."
      : key === "expired" ? (p.status !== "expired" ? "מועד האימון הראשון כבר עבר." : p.expiredReason ? EXPIRED[p.expiredReason] ?? "הנתונים השתנו לפני הביצוע, ולכן שום דבר לא נכתב." : STATES.expired[2]) : STATES[key][2];
  return { key, text, proposal: p };
}
export const isRunning = (run, now) => run?.status === "running" && now - run.startedAt < STUCK_MS;

// proposal, question ו-run: האחרונים שנשמרו, או null. request: הבקשה האחרונה מהאפליקציה
export function agentState({ proposal, question, run, request, autoSince }, now) {
  if (isRunning(run, now)) { const key = run.runType === "execute" ? "executing" : "planning"; return { key, text: STATES[key][2], ...(key === "executing" && proposal && { proposal }) }; }
  const failed = run && (run.status === "failed" || run.status === "running");
  const saved = Math.max(proposal?.createdAt ?? 0, question?.createdAt ?? 0);
  if (isOpen(request, now)) {
    if (request.kind === "edit") return { key: "checking", text: STATES.checking[2], ...(proposal && { proposal }) };
    if (request.status === "running") return { key: "planning", text: STATES.planning[2] };
    return { key: "waiting", text: now - request.createdAt > LONG_WAIT ? "הסוכן עוד לא התחיל. אפשר לחכות, או לבטל ולבקש שוב." : STATES.waiting[2] };
  }
  // הבקשה האחרונה נכשלה, ומאז לא נשמר שום דבר חדש. "כבר יש הצעה": מציגים אותה
  if (request?.kind === "week" && request.code !== "ACTIVE_PROPOSAL" && (request.status === "failed" || request.status === "running")) {
    const at = request.finishedAt ?? request.startedAt;
    if (at > saved) return { key: "failed", text: failedText(request.status === "running" ? { code: "STUCK" } : request), at };
  }
  if (question && question.createdAt > (proposal?.createdAt ?? 0)) {
    if (!question.answer) return { key: "question", text: STATES.question[2], question };
    if (!failed || run.startedAt < question.answeredAt) return { key: "idle", text: "התשובה שלך נשמרה. הסוכן ישתמש בה בפעם הבאה שהוא מתכנן.", question };
  } else if (proposal) {
    const state = proposalState(proposal, now, { autoSince, run });
    if (state.key === "pending" && editOf(request, proposal)?.status === "failed") return { ...state, text: "העריכה לא נשמרה. ההצעה המקורית עדיין מחכה להחלטה שלך." };
    if (["pending", "done", "approved"].includes(state.key)) return state;
    // הצעה מריצה שנכשלה סומנה "פג תוקף". מה שקרה הוא הכישלון
    if (!failed || state.key === "failed" || (run.startedAt < saved && proposal.runId !== run.id)) return state;
  }
  if (failed) return { key: "failed", text: failedText(run), at: run.startedAt };
  return { key: "idle", text: STATES.idle[2] };
}

// ב"היום" מופיע רק מה שעדיין רלוונטי
export function onToday(state, now, today) {
  if (["waiting", "checking", "planning", "executing", "question", "pending", "approved"].includes(state.key)) return true;
  if (state.key === "failed" && !state.proposal) return now - state.at < 2 * DAY;
  return ["done", "failed", "expired"].includes(state.key) && state.proposal.weekTo >= today;
}
// כל כמה זמן לבדוק שוב. 0: אין למה לחכות
export const pollEvery = (state) => (["waiting", "checking", "planning", "executing"].includes(state.key) ? 15_000 : state.key === "approved" ? 30_000 : 0);
// אפשר לבקש שבוע רק כשאין משהו פתוח
export const canAsk = (state) => ["idle", "done", "failed", "expired", "rejected", "cancelled"].includes(state.key);
