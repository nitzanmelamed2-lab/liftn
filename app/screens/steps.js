// צעדים או דקות הליכה ביום (WRK-14): הכרטיס ב"היום", ההקלדה, והשורה בדף של יום.
// היעד מוצג רק כשידוע שמותר (SAF-02, SAF-05). בלי הערה, מחמאה או צבע אחר כשלא הגיעו אליו (SAF-04).
import { addDays } from "../activities/types.js";
import { UNITS, amountOf, amountProblem, estimate, goalOn, goalProblem, recordedOn, shownNumber, unitOn } from "../steps/logic.js";
import { ICONS } from "../ui/icons.js";
import { el, icon, svg } from "../ui/dom.js";
import { choices, numberField, readNumber, showProblems } from "../ui/form.js";
import { backButton, me, ring, words } from "../ui/parts.js";
import { iconThumb } from "../ui/thumbs.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { bigNumber, offerUndo, syncStatus } from "../workouts/screens.js";
import { careful, dayText } from "./diary.js";

const BACK = 30;
export const stepsDay = (date, today = todayInIsrael()) => /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && date <= today && date >= addDays(today, -BACK);
// כאב, "ללא יעדים", או כשעוד לא ידוע: בלי יעד ובלי קישור אליו
export const goalsShown = ({ profile, store, steps }) => !careful(profile) && store.loaded() && steps.loaded() && painNow(store.workouts(), todayInIsrael()).areas.length === 0;
// נעל צבועה, בשני צבעים
const shoe = (size) => svg("svg", { class: "shoe", viewBox: "0 0 256 256", width: size, height: size, "aria-hidden": "true" }, svg("path", { class: "in", d: ICONS["sneaker-move-fill"] }), svg("path", { class: "edge", d: ICONS["sneaker-move"] }));

export function stepsCard(context) {
  const today = todayInIsrael(), days = context.steps.days(), unit = unitOn(days, today), amount = days[today]?.[unit], goal = goalsShown(context) ? goalOn(days, today, unit) : 0;
  const open = (name, text) => el("a", { class: `${name} whole`, href: `#/steps/${today}`, "data-key": "steps" }, text), empty = amount === undefined || amount === null;
  const body = empty ? el("div", { class: "ask" }, el("p", {}, unit === "steps" ? "כמה צעדים היום?" : "כמה דקות הליכה היום?"), open("btn", unit === "steps" ? "להקלדת הצעדים" : "להקלדת הדקות"))
    : el("div", { class: "view" }, goal > 0 ? ring(amount / goal, el("span", {}, shoe(52))) : el("span", { class: "dial" }, el("span", {}, shoe(52))),
      el("div", { class: "value" }, goal > 0 && el("p", { class: "sr-only" }, `${shownNumber(amount)} מתוך ${amountOf(unit, goal)}`), el("span", { class: "big", "aria-hidden": goal > 0 && "true" }, shownNumber(amount)), " ",
        el("span", { "aria-hidden": goal > 0 && "true" }, goal > 0 ? `מתוך ${amountOf(unit, goal)}` : amount === 1 ? UNITS[unit].one.split(" ")[0] : UNITS[unit].many),
        el("div", { class: "links" }, open("btn-text", "לתיקון"), goalsShown(context) && !goal && el("a", { class: "btn-text", href: "#/steps/goal", "data-key": "steps-goal" }, "לקבוע יעד"))));
  return el("section", { class: "card show walk stack !gap-2", "aria-labelledby": "steps" }, el("h2", { id: "steps", class: "flex items-center gap-2" }, shoe(28), UNITS[unit].title), body);
}

// בדף של יום: המספר בלבד, בלי יעד, כמו הקלוריות שם
export function stepsRow({ steps }, date) {
  const found = recordedOn(steps.days(), date), unit = found?.unit ?? unitOn(steps.days(), date), { one, many } = UNITS[unit];
  return { found, view: found ? el("section", { class: "part", "aria-labelledby": "walked" }, el("h2", { id: "walked" }, "הליכה"), el("a", { class: "row", href: `#/steps/${date}`, "data-key": "to-steps" }, iconThumb(["sneaker-move", 2]), words(unit === "steps" ? "צעדים" : "דקות הליכה"), bigNumber(shownNumber(found.amount), one.split(" ")[0], many)))
    : el("a", { class: "btn btn-outline", href: `#/steps/${date}`, "data-key": "to-steps" }, unit === "steps" ? "להקלדת צעדים ליום הזה" : "להקלדת דקות הליכה ליום הזה") };
}

// leave: חזרה למסך הקודם. redraw: לצייר שוב אחרי "ביטול"
export function stepsScreen(context, date) {
  const { steps, leave, redraw } = context, today = todayInIsrael(), days = steps.days(), goals = goalsShown(context);
  const unit = date === today ? unitOn(days, date) : recordedOn(days, date)?.unit ?? unitOn(days, date), amount = days[date]?.[unit] ?? undefined, { title, goalKey, usual } = UNITS[unit], minutes = unit === "minutes";
  const keep = (changes, text) => { const undo = steps.save(date, changes, { goals }); offerUndo(text, () => { undo(); redraw(); }); };
  const about = el("p", { class: "hint", role: "status" });
  const guess = () => { const n = readNumber(form, "amount"); about.textContent = minutes && n > 0 && !amountProblem(unit, n) ? `בערך ${shownNumber(estimate(n))} צעדים. זו הערכה, לפי 100 צעדים בדקה בקצב בינוני.` : ""; };
  const form = el("form", { class: "card walk stack", novalidate: true, oninput: guess, onsubmit: (event) => {
    event.preventDefault();
    const n = readNumber(form, "amount"), problem = amountProblem(unit, n);
    if (!showProblems(form, problem ? { amount: problem } : {})) return;
    keep({ [unit]: n }, minutes ? "הדקות נשמרו." : "הצעדים נשמרו."); leave();
  } }, numberField({ name: "amount", icon: "sneaker-move", inputmode: "numeric", step: "1", min: "0", value: amount, label: minutes ? "סך דקות ההליכה ביום" : "סך הצעדים ביום",
    hint: minutes ? "המספר מוקלד ידנית: סך דקות ההליכה ביום, כולל הליכות שכבר נרשמו ב״הוספת פעילות״." : "המספר מוקלד ידנית, למשל ממד הצעדים בטלפון. הוא כולל גם הליכות שרשמת ב״הוספת פעילות״." }), about,
  el("button", { class: "btn", type: "submit" }, "שמירה"),
  amount !== undefined && el("button", { class: "btn-text self-start !px-0", type: "button", onclick: () => { keep({ [unit]: null }, minutes ? "הדקות נמחקו." : "הצעדים נמחקו."); leave(); } }, icon("trash", 20), "מחיקת המספר"));
  guess();
  return el("main", { class: "page with-nav" }, el("div", { class: "headline" }, backButton("חזרה", leave), el("h1", { tabindex: "-1" }, title), me()),
    el("p", { class: "font-strong" }, date === today ? `היום, ${dayText(date)}` : dayText(date)), form, date === today && settings(), syncStatus(steps));

  function settings() {
    const pick = choices({ name: "unit", legend: "מה נוח לך לרשום?", value: unit, options: [["steps", "צעדים ביום", "sneaker-move"], ["minutes", "דקות הליכה ביום", "timer"]] });
    pick.addEventListener("change", ({ target }) => { keep({ unit: target.value }, target.value === "steps" ? "עברת לצעדים." : "עברת לדקות הליכה."); redraw("unit"); });
    const goalForm = goals && el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
      event.preventDefault();
      const n = readNumber(goalForm, "goal"), problem = goalProblem(unit, n);
      if (!showProblems(goalForm, problem ? { goal: problem } : {})) return;
      keep({ [goalKey]: n ?? 0 }, n ? "היעד נשמר." : "נשמר בלי יעד."); redraw("goal");
    } }, numberField({ name: "goal", icon: "target", inputmode: "numeric", step: "1", value: goalOn(days, today, unit) || undefined, "data-key": "goal", label: minutes ? "היעד שלי, בדקות ביום" : "היעד שלי, בצעדים ביום", hint: "היעד חל מהיום והלאה. אפשר להשאיר ריק, בלי יעד." }),
    el("p", { class: "hint" }, minutes ? "אין מספר דקות מומלץ כאן, והבחירה שלך. " : `${shownNumber(usual)} צעדים הם נקודת התחלה ממחקר, ולא הנחיה רפואית. `, "אם קיבלת הנחיה רפואית אחרת, היא קובעת. ", el("a", { href: "credits.html#steps" }, "המקורות")),
    el("button", { class: "btn btn-outline", type: "submit" }, "שמירת היעד"));
    for (const input of pick.querySelectorAll("input")) if (input.checked) input.dataset.key = "unit";
    return el("section", { class: "card stack walk-settings", "aria-labelledby": "steps-settings" }, el("h2", { id: "steps-settings" }, goals ? "צעדים או דקות, ויעד" : "צעדים או דקות"), pick, goalForm);
  }
}
