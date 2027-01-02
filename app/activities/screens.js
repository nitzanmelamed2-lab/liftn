// "הוספת פעילות" ועריכה שלה (WRK-07, WRK-13). בלי קלוריות, בלי ציון ובלי השוואה (SAF-04).
import { el, icon } from "../ui/dom.js";
import { choices, field, numberField, readNumber, showProblems } from "../ui/form.js";
import { backButton, me } from "../ui/parts.js";
import { speak } from "../onboarding/flow.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { count, offerUndo, painText } from "../workouts/screens.js";
import { withExtras } from "./extras.js";
import { EFFORTS, GROUPS, LIMITS, WITH_DISTANCE, addDays, dateAllowed, doneFor, inLine, isType, keyOf, marksOn, nameOf, planId, planned, typeName } from "./types.js";

export const PATH = "workouts/activity";
const QUICK = [15, 30, 45, 60];
// מבחן הדיבור, לפי Better Health Channel, ממשלת ויקטוריה (נבדק ב-30.12.2026)
const TALK = { easy: "אפשר לדבר ולשיר בלי להתנשף", medium: "אפשר לדבר בנוחות, אבל לא לשיר", hard: "קשה לומר יותר מכמה מילים בלי להתנשף" };
const SOURCE = "https://www.betterhealth.vic.gov.au/health/healthyliving/exercise-intensity";

const chip = (text, props) => el("label", { class: "chip" }, el("input", { type: "radio", ...props }), icon("check", 18), text);
export const typeField = (value, title = "מה עשית?") => el("div", { class: "stack !gap-3", role: "radiogroup", "aria-labelledby": "type-name", "aria-describedby": "type-problem" },
  el("h2", { id: "type-name" }, title),
  GROUPS.map(([group, types], i) => el("div", { role: "group", "aria-labelledby": `group-${i}` }, el("p", { class: "group-label mb-1.5", id: `group-${i}` }, group),
    el("div", { class: "chips" }, Object.entries(types).map(([type, text]) => chip(text, { name: "type", value: type, checked: type === value, "aria-label": typeName(type) }))))),
  el("p", { class: "problem", id: "type-problem" }));

// rest: מה שאחרי workouts/activity בכתובת. new, new/plan/<סוג בתוכנית, או מזהה של מה שנוסף ביד>/<תאריך>, new/<סוג>/<דקות>, או מזהה של רישום
function startOf(rest, { activities, store, extras }, today) {
  const [first, second, third, fourth] = rest;
  if (first !== "new") { const saved = rest.length === 1 && activities.item(first); return saved ? { saved, values: saved } : null; }
  if (rest.length === 1) return { values: { date: today } };
  if (second === "plan") {
    const extra = extras.item(third);
    if (rest.length !== 4 || !(extra || planned(third)) || !dateAllowed(fourth, today)) return null;
    // באותו יום יכולות להיות שתי פעילויות, וכל אחת נפתחת עם הרישום שלה
    const mine = (withExtras(store.plan(), extras.items())?.activities ?? []).filter((a) => a.weekday === new Date(fourth).getUTCDay()), item = mine.find((a) => keyOf(a) === third);
    const done = item ? marksOn(mine, activities.list(), fourth).get(item) : !extra && doneFor(activities.list(), third, fourth);
    return done ? { move: `${PATH}/${done.id}` } : { plan: third, values: { type: extra?.type ?? planned(third), date: fourth, label: extra?.label } };
  }
  return rest.length === 3 && isType(second) && /^\d{1,3}$/.test(third) ? { values: { type: second, date: today, minutes: Number(third) }, video: true } : null;
}

// null: אין מסך כזה. { move }: הפעילות מהתוכנית כבר נרשמה, ופותחים אותה
export function activityScreen({ profile, store, activities, extras, leave, redraw }, rest) {
  const today = todayInIsrael(), start = startOf(rest, { activities, store, extras }, today);
  if (!start || start.move) return start;
  const { saved, values, plan, video } = start, pain = painNow(store.workouts(), today).areas;
  const send = el("button", { class: "btn", type: "submit" }), twice = el("p", { class: "notice", role: "status", hidden: true });
  const distance = numberField({ name: "distanceKm", icon: "person-simple-walk", label: "מרחק בק״מ, לא חובה", value: values.distanceKm });
  const label = field({ name: "label", icon: "pencil-simple", label: "איך לקרוא לזה?", maxlength: LIMITS.label, autocomplete: "off", value: values.label });
  const minutes = numberField({ name: "minutes", icon: "clock", label: "כמה דקות?", inputmode: "numeric", value: values.minutes, ...(video && { hint: "לפי אורך הסרטון. אפשר לתקן." }) });
  const quick = el("div", { class: "chips", role: "group", "aria-label": "משך בלחיצה" }, QUICK.map((n) => chip(String(n), { name: "quick", value: n, checked: n === values.minutes, "aria-label": `${n} דקות` })));
  const date = field({ name: "date", icon: "calendar-check", label: "מתי?", type: "date", min: saved && saved.date < addDays(today, -LIMITS.daysBack) ? saved.date : addDays(today, -LIMITS.daysBack), max: today, required: true, value: values.date });
  const get = (name) => form.elements[name].value;

  function update() {
    const type = get("type");
    distance.hidden = !WITH_DISTANCE.includes(type);
    if (distance.hidden) form.elements.distanceKm.value = "";
    label.hidden = type !== "other";
    // אותו סוג באותו יום כבר נרשם: לא חוסמים, כי אפשר לעשות שניים, אבל אומרים
    const same = !saved && type && activities.list().find((x) => x.type === type && x.date === get("date") && x.type !== "other");
    twice.hidden = !same;
    twice.replaceChildren(...(same ? [`כבר נרשם ביום הזה: ${inLine(nameOf(same))}, ${count(same.minutes, "דקה אחת", "דקות")}. `, el("a", { href: `#/${PATH}/${same.id}` }, "לרישום הקיים")] : []));
    send.textContent = same ? "לשמור כפעילות נוספת" : "שמירה";
  }

  const form = el("form", { class: "stack", novalidate: true,
    onchange: ({ target }) => {
      if (target.name === "quick") form.elements.minutes.value = target.value;
      const name = target.name === "quick" ? "minutes" : target.name; // השדה תוקן: ההודעה שלו נעלמת
      form.querySelector(`#${name}-problem`).textContent = "";
      for (const input of form.querySelectorAll(`[name="${name}"]`)) input.removeAttribute("aria-invalid");
      update();
    },
    oninput: ({ target }) => { if (target.name === "minutes") for (const x of form.querySelectorAll("[name=quick]")) x.checked = x.value === target.value; },
    onsubmit: async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      const type = get("type"), on = get("date"), long = readNumber(form, "minutes"), far = distance.hidden ? undefined : readNumber(form, "distanceKm"), name = get("label").trim();
      const [least, most] = LIMITS.minutes, [near, away] = LIMITS.distanceKm, problems = {};
      if (!type) problems.type = "צריך לבחור סוג.";
      if (type === "other" && !name) problems.label = "צריך לכתוב שם קצר.";
      if (!dateAllowed(on, today, saved?.date)) problems.date = `אפשר לבחור את היום, או עד ${LIMITS.daysBack} יום אחורה.`;
      if (!Number.isInteger(long) || long < least || long > most) problems.minutes = `צריך מספר שלם בין ${least} ל-${most}.`;
      if (far !== undefined && !(far >= near && far <= away)) problems.distanceKm = `צריך מספר בין ${near} ל-${away}, או להשאיר ריק.`;
      if (!get("effort")) problems.effort = "צריך לבחור מאמץ.";
      if (!showProblems(form, problems)) return;
      send.disabled = true; // לחיצה כפולה שומרת פעם אחת
      const same = plan && values.type === type && values.date === on;
      const undo = activities.save({ id: saved?.id, ...(same && { wish: planId(plan, on) }), type, date: on, minutes: long, effort: get("effort"), distanceKm: far, label: name });
      finish(saved ? "הפעילות עודכנה." : "הפעילות נשמרה.", undo);
    } },
  twice, typeField(values.type), label, date,
  el("div", { class: "stack !gap-2" }, minutes, quick), distance,
  el("div", {}, choices({ name: "effort", legend: "כמה מאמץ?", value: values.effort, options: Object.entries(EFFORTS).map(([key, text]) => [key, [el("strong", { class: "block font-strong" }, text), el("span", { class: "block text-small font-medium" }, TALK[key])]]) }),
    el("p", { class: "hint mt-2" }, "לפי ", el("a", { href: SOURCE, target: "_blank", rel: "noopener" }, "מבחן הדיבור", el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)")), ". זו תחושה, ולא מדידה.")),
  video && el("p", { class: "hint" }, "נשמרים רק הפרטים שבטופס, ולא איזה סרטון זה היה."), send,
  saved && el("button", { class: "btn-text text-error", type: "button", onclick: (event) => { event.currentTarget.disabled = true; finish("הפעילות נמחקה.", activities.drop(saved.id)); } }, icon("trash", 22), "מחיקת הפעילות"));

  function finish(text, undo) {
    leave();
    offerUndo(text, () => { undo(); if (/^#\/(today|workouts)$/.test(location.hash)) redraw("add-activity"); });
  }
  update();
  return el("main", { class: "page with-nav" }, el("div", { class: "topbar" }, backButton("חזרה", leave), me()),
    el("h1", { tabindex: "-1" }, saved ? "עריכת פעילות" : "הוספת פעילות"),
    pain.length > 0 && el("p", { class: "notice" }, painText(pain, speak(profile.address))), form);
}
