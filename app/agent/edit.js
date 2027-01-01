// בדיקת עריכה במסך, לפני השליחה (UX-08). אותן בדיקות כמו בשרת, מאותו קובץ. זו עזרה בלבד: רק השרת קובע.
import { daysBetween, israelTime } from "./dates.js";
import { PAIN_WINDOW_DAYS, REST_HOURS, checkLoad, checkRest, checkSchedule, ToolError } from "./limits.js";

// מחזירה { code, at }, או null כשלא נמצאה בעיה
export function checkEdit({ proposal, sessions, plan, workouts, profile, now = new Date() }) {
  const time = israelTime(now), noIncrease = profile.noTargets !== false || profile.pauseLoadChanges !== false;
  const painWorkouts = workouts.filter((w) => daysBetween(w.date, time.date) <= PAIN_WINDOW_DAYS);
  try {
    checkSchedule({ plan, events: proposal.busy ?? [], week: { from: proposal.weekFrom, to: proposal.weekTo }, sessions, now: time });
    checkRest({ plan, sessions });
    checkLoad({ plan, workouts, painWorkouts, sessions, noIncrease });
    return null;
  } catch (error) {
    if (error instanceof ToolError) return { code: error.code, at: error.at };
    throw error;
  }
}

const TEXT = {
  NOT_FREE: "הזמן הזה תפוס ביומן, חופף לאימון אחר, או לא בין 06:00 ל-22:00.",
  PAST_TIME: "המועד הזה כבר עבר.", OUTSIDE_WEEK: "אפשר לבחור רק יום בשבוע של ההצעה.",
  NO_CHANGE: "לא השתנה כלום.", NOT_PENDING: "ההצעה כבר לא מחכה לאישור.", EDIT_TOO_LATE: "מועד האימון הראשון כבר עבר, ואי אפשר לערוך.",
};
const limit = ({ sets, reps, weightKg }) => `הכי הרבה שאפשר: ${sets} סטים בשבוע, ${reps} חזרות ו-${weightKg} ק״ג.`;

// nameOf: שם של אימון או תרגיל לפי המזהה
export function editText({ code, at = {} }, nameOf) {
  if (code?.startsWith("CALENDAR_")) return "היומן לא זמין כרגע, ואי אפשר לבדוק את הזמנים. אפשר לנסות שוב מאוחר יותר.";
  if (code === "REST_TOO_SHORT") return `פחות מ-${at.hours ?? REST_HOURS} שעות אחרי "${nameOf(at.otherId)}", ושניהם עובדים על אותה קבוצת שרירים.`;
  if (code === "PAIN_BLOCKS_INCREASE") return `דווח כאב באזור הזה, ולכן אי אפשר להעלות עומס. ${limit(at)}`;
  if (code === "NO_INCREASE") return `לפי השאלון, העומס לא עולה כרגע. ${limit(at)}`;
  if (code === "INCREASE_TOO_LARGE") return at.both ? "אפשר להעלות משקל, או סטים וחזרות, אבל לא את שניהם באותו שבוע." : `העלייה גדולה מדי לשבוע אחד. ${limit(at)}`;
  return TEXT[code] ?? "העריכה לא עברה את הבדיקה.";
}
// כמו editText, עם שם האימון או התרגיל. למסך ההצעה, אחרי שהשרת דחה
export function refusedText(problem, nameOf) {
  const id = problem.at?.exerciseId ?? problem.at?.sessionId, name = id && nameOf(id);
  return `${name ? `${name}: ` : ""}${editText(problem, nameOf)}`;
}
