// צעדים או דקות הליכה ביום (WRK-14): הכרטיס ב"היום", ההקלדה, והשורה בדף של יום.
// היעד מוצג רק כשידוע שמותר (SAF-02). כאב לא מסתיר אותו, ומוסיף משפט. כשמגיעים אליו: משפט וקונפטי, פעם ביום. כשלא: בלי הערה ובלי צבע אחר (SAF-04).
import { addDays } from "../activities/types.js";
import { LOSS_STEPS, UNITS, amountOf, amountProblem, estimate, goalOn, goalProblem, lossAllowed, reached, recordedOn, shownNumber, startGoal, unitOn, walkPain } from "../steps/logic.js";
import { confetti, stopConfetti } from "../ui/confetti.js";
import { ICONS } from "../ui/icons.js";
import { el, icon, svg } from "../ui/dom.js";
import { choices, numberField, readNumber, showProblems } from "../ui/form.js";
import { backButton, me, ring, words } from "../ui/parts.js";
import { iconThumb } from "../ui/thumbs.js";
import { todayInIsrael } from "../workouts/log.js";
import { bigNumber, offerUndo, syncStatus } from "../workouts/screens.js";
import { careful, dayText } from "./diary.js";

const BACK = 30;
export const stepsDay = (date, today = todayInIsrael()) => /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && date <= today && date >= addDays(today, -BACK);
const ready = ({ profile, store, steps }) => !profile.partial && store.loaded() && steps.loaded();
// "ללא יעדים", או כשעוד לא ידוע: בלי יעד ובלי קישור אליו
export const goalsShown = (context) => ready(context) && !careful(context.profile);
// משפט אחד על כאב שקשור להליכה. בלי יעד: בלי המילים על היעד
function painLine(context, unit) {
  const text = ready(context) && walkPain(context.store.workouts(), todayInIsrael(), goalsShown(context) && goalNow(context, unit) !== 0);
  return text && el("p", { class: "walk-pain" }, icon("first-aid", 20), el("span", {}, text));
}
// היעד של היום. 0: בלי יעד. undefined: אסור להציג, או שעוד לא ידוע
const goalNow = (context, unit) => (goalsShown(context) ? goalOn(context.steps.days(), todayInIsrael(), unit, startGoal(context.profile, context.food.weight())) : undefined);
// מה היה לפני השמירה האחרונה, כדי שהכרטיס יזוז ממנו לערך החדש. null: כניסה רגילה
let moved = null;
// אחרי שהמסך הקודם חזר: הכרטיס נראה, והקונפטי יוצא מהטבעת
function arrive(form, party) {
  const until = performance.now() + 3000;
  const look = () => {
    if (form.isConnected) { if (performance.now() < until) requestAnimationFrame(look); return; }
    moved = null;
    const card = document.querySelector("section.walk");
    card?.scrollIntoView({ block: "center" });
    if (party) confetti(card?.querySelector(".dial"));
  };
  requestAnimationFrame(look);
}
// נעל צבועה, בשני צבעים
const shoe = (size) => svg("svg", { class: "shoe", viewBox: "0 0 256 256", width: size, height: size, "aria-hidden": "true" }, svg("path", { class: "in", d: ICONS["sneaker-move-fill"] }), svg("path", { class: "edge", d: ICONS["sneaker-move"] }));

export function stepsCard(context) {
  const today = todayInIsrael(), days = context.steps.days(), unit = unitOn(days, today), amount = days[today]?.[unit], goal = goalNow(context, unit), from = goal !== undefined && moved?.unit === unit ? moved.amount : undefined;
  const open = (name, text) => el("a", { class: `${name} whole`, href: `#/steps/${today}`, "data-key": "steps" }, text), empty = amount === undefined || amount === null;
  const dial = goal > 0 && !empty && ring(amount / goal, el("span", {}, shoe(52)));
  if (dial && from !== undefined) dial.dataset.from = Math.min(1, from / goal);
  const body = empty ? el("div", { class: "ask" }, el("p", {}, unit === "steps" ? "כמה צעדים היום?" : "כמה דקות הליכה היום?"), open("btn", unit === "steps" ? "להקלדת הצעדים" : "להקלדת הדקות"))
    : el("div", { class: "view" }, dial || el("span", { class: "dial" }, el("span", {}, shoe(52))),
      el("div", { class: "value" }, goal > 0 && el("p", { class: "sr-only" }, `${shownNumber(amount)} מתוך ${amountOf(unit, goal)}`), el("span", { class: "big", "aria-hidden": goal > 0 && "true", "data-from": from, "data-to": amount }, shownNumber(amount)), " ",
        el("span", { "aria-hidden": goal > 0 && "true" }, goal > 0 ? `מתוך ${amountOf(unit, goal)}` : amount === 1 ? UNITS[unit].one.split(" ")[0] : UNITS[unit].many),
        el("div", { class: "links" }, open("btn-text", "לתיקון"), goal === 0 && el("a", { class: "btn-text", href: "#/steps/goal", "data-key": "steps-goal" }, "לקבוע יעד"))));
  return el("section", { class: "card show walk stack !gap-2", "aria-labelledby": "steps" }, el("h2", { id: "steps", class: "flex items-center gap-2" }, shoe(28), UNITS[unit].title), body, painLine(context, unit));
}

// בדף של יום: המספר בלבד, בלי יעד, כמו הקלוריות שם
export function stepsRow({ steps }, date) {
  const found = recordedOn(steps.days(), date), unit = found?.unit ?? unitOn(steps.days(), date), { one, many } = UNITS[unit];
  return { found, view: found ? el("section", { class: "part", "aria-labelledby": "walked" }, el("h2", { id: "walked" }, "הליכה"), el("a", { class: "row", href: `#/steps/${date}`, "data-key": "to-steps" }, iconThumb(["sneaker-move", 2]), words(unit === "steps" ? "צעדים" : "דקות הליכה"), bigNumber(shownNumber(found.amount), one.split(" ")[0], many)))
    : el("a", { class: "btn btn-outline", href: `#/steps/${date}`, "data-key": "to-steps" }, unit === "steps" ? "להקלדת צעדים ליום הזה" : "להקלדת דקות הליכה ליום הזה") };
}

// leave: חזרה למסך הקודם. redraw: לצייר שוב אחרי "ביטול"
export function stepsScreen(context, date) {
  const { steps, leave, redraw, profile, food } = context, today = todayInIsrael(), days = steps.days(), goals = goalsShown(context);
  const unit = date === today ? unitOn(days, date) : recordedOn(days, date)?.unit ?? unitOn(days, date), amount = days[date]?.[unit] ?? undefined, { title, goalKey } = UNITS[unit], minutes = unit === "minutes";
  const keep = (changes, text) => { const undo = steps.save(date, changes, { goals }); offerUndo(text, () => { stopConfetti(); undo(); redraw(); }); };
  const about = el("p", { class: "hint", role: "status" });
  const guess = () => { const n = readNumber(form, "amount"); about.textContent = minutes && n > 0 && !amountProblem(unit, n) ? `בערך ${shownNumber(estimate(n))} צעדים. זו הערכה, לפי 100 צעדים בדקה בקצב בינוני.` : ""; };
  const form = el("form", { class: "card walk stack", novalidate: true, oninput: guess, onsubmit: (event) => {
    event.preventDefault();
    const n = readNumber(form, "amount"), problem = amountProblem(unit, n);
    if (!showProblems(form, problem ? { amount: problem } : {})) return;
    const party = date === today && reached(amount, n, goalNow(context, unit)) && steps.firstTime(today);
    if (date === today) moved = { unit, amount: amount ?? 0 };
    keep({ [unit]: n }, party ? "הגעת ליעד של היום!" : minutes ? "הדקות נשמרו." : "הצעדים נשמרו."); leave(date === today ? "steps" : "to-steps"); arrive(form, party);
  } }, numberField({ name: "amount", icon: "sneaker-move", inputmode: "numeric", step: "1", min: "0", value: amount, label: minutes ? "סך דקות ההליכה ביום" : "סך הצעדים ביום",
    hint: minutes ? "המספר מוקלד ידנית: סך דקות ההליכה ביום, כולל הליכות שכבר נרשמו ב״הוספת פעילות״." : "המספר מוקלד ידנית, למשל ממד הצעדים בטלפון. הוא כולל גם הליכות שרשמת ב״הוספת פעילות״." }), about,
  el("button", { class: "btn", type: "submit" }, "שמירה"),
  amount !== undefined && el("button", { class: "btn-text self-start !px-0", type: "button", onclick: () => { keep({ [unit]: null }, minutes ? "הדקות נמחקו." : "הצעדים נמחקו."); leave(); } }, icon("trash", 20), "מחיקת המספר"));
  guess();
  return el("main", { class: "page with-nav" }, el("div", { class: "headline" }, backButton("חזרה", () => leave()), el("h1", { tabindex: "-1" }, title), me()),
    el("p", { class: "font-strong" }, date === today ? `היום, ${dayText(date)}` : dayText(date)), date === today && painLine(context, unit), form, date === today && settings(), syncStatus(steps));

  function settings() {
    const pick = choices({ name: "unit", legend: "מה נוח לך לרשום?", value: unit, options: [["steps", "צעדים ביום", "sneaker-move"], ["minutes", "דקות הליכה ביום", "timer"]] });
    pick.addEventListener("change", ({ target }) => { keep({ unit: target.value }, target.value === "steps" ? "עברת לצעדים." : "עברת לדקות הליכה."); redraw("unit"); });
    for (const input of pick.querySelectorAll("input")) if (input.checked) input.dataset.key = "unit";
    const place = el("div"), draw = () => place.replaceChildren(...(goals ? [goalPart()] : []));
    draw();
    // המשקל הגיע אחרי שהמסך נפתח: ההצעות והיעד ההתחלתי מתעדכנים, אם עוד לא הוקלד מספר
    if (goals && !minutes && food.weight() === undefined) { const stop = food.subscribe(() => { if (!place.isConnected) return stop(); if (food.weight() === undefined) return; stop(); if (!place.contains(document.activeElement) && !place.querySelector("#goal").value) draw(); }); }
    return el("section", { class: "card stack walk-settings", "aria-labelledby": "steps-settings" }, el("h2", { id: "steps-settings" }, goals ? "צעדים או דקות, ויעד" : "צעדים או דקות"), pick, place);
  }
  function goalPart() {
    const goal = goalNow(context, unit), loss = !minutes && lossAllowed(profile, food.weight());
    const suggest = (n, text) => el("button", { type: "button", "data-key": `goal-${n}`, "aria-pressed": String(goal === n), onclick: () => { keep({ [goalKey]: n }, "היעד נשמר."); redraw(`goal-${n}`); } }, goal === n && icon("check", 20), `${text}: ${shownNumber(n)}`);
    const goalForm = el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
      event.preventDefault();
      const n = readNumber(goalForm, "goal"), problem = n === undefined && goal === undefined ? "צריך להזין מספר." : goalProblem(unit, n);
      if (!showProblems(goalForm, problem ? { goal: problem } : {})) return;
      keep({ [goalKey]: n ?? 0 }, n ? "היעד נשמר." : "נשמר בלי יעד."); redraw("goal");
    } }, !minutes && el("p", { class: "group-label", id: "picks" }, "הצעות ליעד"), !minutes && el("div", { class: "picks", role: "group", "aria-labelledby": "picks" }, suggest(UNITS.steps.usual, "לשמור על המשקל"), loss && suggest(LOSS_STEPS, "לרדת במשקל")),
    numberField({ name: "goal", icon: "target", inputmode: "numeric", step: "1", value: goal || undefined, "data-key": "goal", label: minutes ? "היעד שלי, בדקות ביום" : "היעד שלי, בצעדים ביום", hint: `${minutes ? "" : "אפשר גם מספר אחר. "}היעד חל מהיום והלאה. ריק: בלי יעד.` }),
    el("p", { class: "hint" }, minutes ? "אין מספר דקות מומלץ כאן, והבחירה שלך. " : `${shownNumber(UNITS.steps.usual)}: ממחקר על בריאות, ולא על משקל. ${loss ? `${shownNumber(LOSS_STEPS)}: נקודת התחלה, ולא הבטחה לירידה במשקל. ` : ""}אלה לא הנחיות רפואיות. `, "אם קיבלת הנחיה רפואית אחרת, היא קובעת. ", el("a", { href: "credits.html#steps" }, "המקורות")),
    el("button", { class: "btn btn-outline", type: "submit" }, "שמירת היעד"));
    return goalForm;
  }
}
