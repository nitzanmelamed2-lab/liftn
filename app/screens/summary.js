// הכרטיס "סיכום השבוע" (AUT-01, AUT-04). את המספרים מחשבת האוטומציה. כאן רק מציגים, בלי הערות על גוף או משקל גוף.
import { badge, el } from "../ui/dom.js";
import { speak } from "../onboarding/flow.js";
import { lastFullWeekStart, todayInIsrael } from "../workouts/log.js";
import { areaNames, count, nameOf, painText } from "../workouts/screens.js";

const short = (date) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;

function updatedText({ trigger, updatedAt }) {
  const at = new Date(updatedAt), part = (options) => at.toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", ...options });
  const when = `${part({ weekday: "long" })}, ${short(todayInIsrael(at))}, ${part({ hour: "2-digit", minute: "2-digit" })}`;
  return trigger === "schedule" ? `עודכן אוטומטית ב${when}` : `עודכן בהפעלה ידנית ב${when}`;
}

export const summaryDates = ({ weekFrom, weekTo }) => `${short(weekFrom)} עד ${short(weekTo)}`;
// past: ברשימת השבועות הקודמים. "כדאי לעצור" נכתב לכאב של עכשיו, ולכן שם מופיע רק מה שדווח
export function summaryLines({ planned, planChanged, otherActivities, done, open, sets, increases, painAreas, activities }, say, { past, hideIncreases } = {}) {
  const plan = planned === null ? "לא ידוע כמה אימונים היו בתוכנית באותו שבוע."
    : planned === 0 ? "אין אימוני חדר כושר בתוכנית השבועית." : `בתוכנית השבועית: ${count(planned, "אימון אחד", "אימונים")}.`;
  // activities חסר בכרטיסים שנוצרו לפני שהפעילויות נספרו
  const moved = activities?.count > 0;
  return [
    el("p", {}, done || open || sets ? `${done === 1 ? "בוצע אימון אחד" : `בוצעו ${done} אימונים`}. ${plan}` : `לא נרשמו ${moved ? "אימוני חדר כושר" : "אימונים"} בשבוע הזה. ${plan}`),
    open > 0 && el("p", {}, `${count(open, "אימון אחד נשאר פתוח", "אימונים נשארו פתוחים")}.`),
    sets > 0 && el("p", {}, `${sets === 1 ? "נרשם סט אחד" : `נרשמו ${sets} סטים`}.`),
    moved && el("p", {}, `${activities.count === 1 ? "נרשמה פעילות אחת" : `נרשמו ${activities.count} פעילויות`}, ${count(activities.minutes, "דקה אחת", "דקות")}${activities.count === 1 ? "" : " בסך הכול"}.`),
    !hideIncreases && increases.length > 0 && el("div", {}, el("p", { class: "font-strong" }, "משקל גבוה מהפעם הקודמת"),
      el("ul", { class: "list-disc ps-5" }, increases.map((e) => el("li", {}, `${nameOf(e)}: מ-${e.fromKg} ק״ג ל-${e.toKg} ק״ג`)))),
    painAreas.length > 0 && el("p", { class: !past && "notice" }, past ? `דווח כאב: ${areaNames(painAreas)}.` : painText(painAreas, say)),
    planChanged && el("p", { class: "hint" }, "התוכנית נבנתה או השתנתה באמצע השבוע. המספר הוא לשבוע מלא לפי התוכנית החדשה."),
    otherActivities && !activities && el("p", { class: "hint" }, "פעילויות שרשמת עוד לא נספרות כאן."),
  ].filter(Boolean);
}

export function summaryCard({ profile, store }) {
  const { data, failed } = store.summary();
  const card = (...content) => el("section", { class: "card lilac stack !gap-3", "aria-labelledby": "summary" },
    el("div", { class: "flex items-center gap-2" }, badge("calendar-check"), el("div", {}, el("h2", { id: "summary" }, "סיכום השבוע"),
      data && el("p", { class: "hint" }, summaryDates(data)))), ...content.flat());
  if (data) {
    return card(data.weekFrom < lastFullWeekStart(todayInIsrael()) && el("p", { class: "notice" }, "זה סיכום קודם. הסיכום של השבוע האחרון עוד לא נוצר, או שעוד לא נטען."),
      summaryLines(data, speak(profile.address)), el("p", { class: "hint" }, updatedText(data)));
  }
  if (data === null) return card(el("p", {}, "עוד אין סיכום. הוא נוצר בכל יום ראשון על השבוע שהסתיים, ובהדגמה רק בחשבונות הבדיקה."));
  return card(el("p", {}, failed ? "הסיכום לא נטען. כדאי לבדוק את החיבור לאינטרנט." : "טוענים…"));
}
