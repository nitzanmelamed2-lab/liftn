// "היום": שורת השבוע, ודף של יום אחד לקריאה (UX-15). מתקנים במסכים הקיימים. בלי יעד, השוואה או ציון (SAF-04).
import { withExtras } from "../activities/extras.js";
import { addDays } from "../activities/types.js";
import { trainingOn, weekOf } from "../day.js";
import { MEALS, amountText, totals, valuesOf } from "../nutrition/diary.js";
import { AI_ESTIMATE } from "../nutrition/photo.js";
import { el, icon } from "../ui/dom.js";
import { coachOf, go as goIcon, headline, words } from "../ui/parts.js";
import { iconThumb } from "../ui/thumbs.js";
import { todayInIsrael } from "../workouts/log.js";
import { DAYS, bigNumber, logRow, logRows, planRow, syncStatus } from "../workouts/screens.js";
import { sundayOf } from "../workouts/week.js";
import { LETTERS, dayNav } from "./dates.js";
import { careful, dayPath, openDay, otherDay } from "./diary.js";
import { art } from "./pictures.js";
import { stepsRow } from "./steps.js";

const MOST = { mostWorkouts: 60, mostActivities: 300 }; // WORKOUTS ו-MANY_ACTIVITIES ב-app/data.js. בדיקה מוודאת שהם זהים
const short = (date) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;
const pagePath = (date) => `day/${date}`;
const number = (n) => n.toLocaleString("he-IL");
const dataOf = ({ store, activities, extras }) => ({ plan: withExtras(store.plan(), extras.items()), weeks: store.weeks(), workouts: store.workouts(), activities: activities.list() });

// ---- שורת השבוע ב"היום" ----
let chosenWeek = null; // יום ראשון של השבוע שדפדפו אליו. null: השבוע הנוכחי
export const forgetWeek = () => { chosenWeek = null; };
const STATES = { done: "בוצע אימון", planned: "מתוכנן אימון" };

export function weekStrip(context) {
  const box = el("section", { class: "week-box", "aria-label": "ימי השבוע" }), label = el("p", { role: "status" });
  function draw(focus) {
    const today = todayInIsrael(), now = sundayOf(today), from = chosenWeek ?? now;
    const open = (sunday) => Array.from({ length: 7 }, (_, i) => addDays(sunday, i)).some((date) => openDay(date, today));
    const arrow = (by, name, text) => { const to = addDays(from, by), on = open(to); return el("button", { class: "btn-square", type: "button", "data-key": `week-${by}`, "aria-label": text, "aria-disabled": !on && "true", onclick: () => { if (on) { chosenWeek = to === now ? null : to; draw(`week-${by}`); } } }, icon(name, 22)); };
    label.textContent = `${short(from)} עד ${short(addDays(from, 6))}`;
    const day = ({ date, weekday, now: current, state }) => {
      const inside = [el("span", { class: "sr-only" }, [`יום ${DAYS[weekday]}, ${short(date)}`, current && "היום", STATES[state]].filter(Boolean).join(", ")),
        el("small", { "aria-hidden": "true" }, LETTERS[weekday]), el("span", { "aria-hidden": "true" }, String(Number(date.slice(8)))), el("span", { class: "dot" })];
      return el("li", { class: [current && "now", state].filter(Boolean).join(" ") }, openDay(date, today) ? el("a", { href: `#/${pagePath(date)}`, "data-key": `week-${date}`, "aria-current": current && "date" }, inside) : el("span", { class: "closed" }, inside));
    };
    box.replaceChildren(el("div", { class: "head" }, arrow(-7, "caret-right", "השבוע הקודם"), el("div", { class: "middle" }, label, from !== now && el("button", { class: "btn-text", type: "button", "data-key": "week-now", onclick: () => { chosenWeek = null; draw(`week-${today}`); } }, "חזרה להיום")), arrow(7, "caret-left", "השבוע הבא")),
      el("ul", { class: "week", "aria-label": from === now ? "השבוע" : `השבוע של ${label.textContent}` }, weekOf(dataOf(context), from, today).map(day)));
    if (focus) box.querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true });
  }
  draw();
  return box;
}

// ---- דף של יום ----
function eaten({ food }, date, future) {
  const items = food.items(date), sum = totals(items);
  if (!items.length) return null;
  const row = (item) => { const { kcal } = valuesOf(item); return el("li", { class: "row plain !px-2" }, art(item.kind, item.name, item.ref),
    words(item.name, `${amountText(item)}${item.status === "eaten" ? "" : " · מתוכנן"}`, item.kind === "own" ? "ערכים שהזנת" : item.kind === "free" && AI_ESTIMATE, item.note), el("span", { class: "count" }, kcal === undefined ? "?" : number(kcal), el("span", {}, "קל׳"))); };
  const value = (name, grams) => el("div", { class: "fact" }, el("dt", {}, name), el("dd", {}, `${Math.round(grams)} ג׳`));
  return el("section", { class: "part", "aria-labelledby": "eaten" }, el("h2", { id: "eaten" }, future ? "אוכל מתוכנן" : "מה נאכל"),
    !future && el("div", { class: "card stack !gap-2.5" }, el("p", { class: "text-heading font-strong" }, `${number(sum.kcal)} קלוריות`),
      el("dl", { class: "facts in-row" }, value("חלבון", sum.protein), value("פחמימות", sum.carbs), value("שומן", sum.fat)), sum.missing && el("p", { class: "hint" }, "לחלק מהמוצרים חסר ערך במאגר, ולכן הסיכום חלקי.")),
    MEALS.map(([key, title]) => { const mine = items.filter((item) => item.meal === key); return mine.length > 0 && el("div", { class: "stack !gap-2" }, el("h3", { id: `eaten-${key}`, class: "font-strong" }, title), el("ul", { class: "stack !gap-2.5", "aria-labelledby": `eaten-${key}` }, mine.map(row))); }),
    el("a", { class: "btn btn-outline", href: `#/${dayPath(date)}`, "data-key": "to-diary" }, "ליומן של היום הזה"));
}
// ב"ללא יעדים" אין מסך שמתקן מים של יום קודם, ולכן שם זו שורה בלי קישור
function water({ food }, date, full) {
  const cups = food.cups(date), inside = [iconThumb(["drop", 1]), words("מים"), bigNumber(cups, "כוס", "כוסות")];
  const to = full || date === todayInIsrael();
  return cups > 0 && el("section", { class: "part", "aria-labelledby": "drunk" }, el("h2", { id: "drunk" }, "שתייה"), to ? el("a", { class: "row", href: `#/${dayPath(date)}`, "data-key": "to-water" }, inside) : el("div", { class: "row" }, inside));
}

const NAMES = { [-1]: "אתמול", 0: "היום", 1: "מחר" };
export function dayScreen(context, date) {
  if (!openDay(date)) return null;
  const { profile, store, food, activities, steps, extras } = context, today = todayInIsrael(), future = date > today, full = !careful(profile);
  const name = NAMES[(Date.parse(date) - Date.parse(today)) / 864e5] ?? `יום ${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}`;
  const data = dataOf(context), on = trainingOn(data, date, today, MOST), rows = logRows({ ...data, workouts: on.workouts, activities: on.activities }, coachOf(profile));
  const meals = full && eaten(context, date, future), cups = !future && water(context, date, full), walked = future ? {} : stepsRow(context, date);
  const loaded = store.loaded() && activities.loaded() && steps.loaded() && extras.loaded() && food.daysLoaded() && (!full || food.loaded()), empty = !meals && !cups && !walked.found && !rows.length && !on.planned.length;
  // רק כשבטוח. אחרת כתוב מה עוד לא ידוע
  const unsure = [profile.partial && "חלק מהמידע צריך חיבור לאינטרנט.", !loaded && "לא כל הנתונים נטענו מהחשבון, ולכן ייתכן שמשהו חסר כאן.", on.cut && "בטלפון נשמרים רק האימונים האחרונים, ולכן ייתכן שאימון מהיום הזה לא מופיע כאן."].filter(Boolean);
  return el("main", { class: "page with-nav" }, headline(name), dayNav(date, pagePath), otherDay(date, { href: "#/today" }),
    meals, cups, walked.found && walked.view,
    rows.length > 0 && el("section", { class: "part", "aria-labelledby": "moved" }, el("h2", { id: "moved" }, "אימונים ופעילויות"), el("ul", { class: "stack !gap-3 wide-2" }, rows.map((r) => logRow(r)))),
    on.planned.length > 0 && el("section", { class: "part", "aria-labelledby": "planned" }, el("h2", { id: "planned" }, future ? "אימונים מתוכננים" : "מתוכנן להיום"), el("ul", { class: "stack !gap-3 wide-2" }, on.planned.map((item, i) => el("li", {}, planRow(item, i))))),
    empty && !unsure.length && el("div", { class: "card stack" }, el("p", {}, future ? "לא מתוכנן כלום ביום הזה." : "לא נרשם כלום ביום הזה.")),
    unsure.map((text) => el("p", { class: "notice" }, text)),
    full && !meals && el("a", { class: "btn btn-outline", href: `#/${dayPath(date)}`, "data-key": "to-diary" }, "ליומן של היום הזה"),
    !walked.found && walked.view,
    syncStatus(store, activities, extras, food, steps));
}
