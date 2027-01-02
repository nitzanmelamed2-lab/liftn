// "להוסיף לשבוע שלי", והעברה ליום אחר (WRK-15). הפעילות חוזרת בכל שבוע, גם ביום שכבר יש בו אימון.
import { MOST, nearGym, taken, withExtras } from "../activities/extras.js";
import { typeField } from "../activities/screens.js";
import { LIMITS, inLine, isType, nameOf } from "../activities/types.js";
import { el, icon } from "../ui/dom.js";
import { field, showProblems } from "../ui/form.js";
import { backButton, me } from "../ui/parts.js";
import { speak } from "../onboarding/flow.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { DAYS, offerUndo, painText, planName } from "../workouts/screens.js";
import { thisWeek } from "../workouts/week.js";

// rest: new, new/<סוג>, או מזהה של פעילות שנוספה. null: אין מסך כזה
export function extraScreen({ profile, store, extras, leave, redraw }, rest) {
  const today = todayInIsrael(), base = thisWeek(store.plan(), store.weeks(), store.workouts(), today), [first, type] = rest, old = first !== "new" && rest.length === 1 ? extras.item(first) : null;
  if (!base || !(old || (first === "new" && (rest.length === 1 || (rest.length === 2 && isType(type)))))) return null;
  const full = withExtras(base, extras.items().filter((x) => x.id !== old?.id)), pain = painNow(store.workouts(), today).areas;
  const label = field({ name: "label", icon: "pencil-simple", label: "איך לקרוא לזה?", maxlength: LIMITS.label, autocomplete: "off" });
  const about = el("p", { class: "hint", role: "status" });
  const chosen = () => { const data = new FormData(form), day = data.get("weekday"); return { type: old?.type ?? data.get("type"), weekday: day === null ? null : Number(day), ...((old?.type ?? data.get("type")) === "other" && { label: old?.label ?? data.get("label").trim() }), ...(old && { id: old.id }) }; };

  function update() {
    const item = chosen();
    label.hidden = Boolean(old) || item.type !== "other";
    const there = item.weekday === null ? [] : [...full.sessions.map((s) => ({ ...s, title: s.name })), ...full.activities.map((a) => ({ ...a, title: inLine(planName(a)) }))].filter((x) => x.weekday === item.weekday);
    about.textContent = [there.length && `ביום ${DAYS[item.weekday]} כבר יש: ${there.map((x) => x.title).join(" וגם ")}. ${there.length > 1 ? "כולם" : "שניהם"} יופיעו ביחד.`,
      item.weekday !== null && nearGym(item, full.sessions) && "יש אימון חדר כושר באותו יום או ביום שלידו. כדאי להשאיר מנוחה לאותם שרירים."].filter(Boolean).join(" ");
  }
  const form = el("form", { class: "stack", novalidate: true,
    onchange: ({ target }) => { const problem = form.querySelector(`#${target.name}-problem`); if (problem) problem.textContent = ""; for (const x of form.querySelectorAll(`[name="${target.name}"]`)) x.removeAttribute("aria-invalid"); update(); },
    onsubmit: (event) => {
      event.preventDefault();
      const item = chosen(), problems = {};
      if (!item.type) problems.type = "צריך לבחור סוג.";
      if (item.type === "other" && !item.label) problems.label = "צריך לכתוב שם קצר.";
      if (item.weekday === null) problems.weekday = "צריך לבחור יום.";
      else if (item.type && taken(base, extras.items(), item)) problems.weekday = `${inLine(nameOf(item))}: כבר מופיע ביום הזה. אפשר לבחור יום אחר.`;
      else if (!old && extras.items().length >= MOST) problems.weekday = `אפשר להוסיף עד ${MOST} פעילויות. כדי להוסיף עוד אחת, צריך להסיר אחרת.`;
      if (!showProblems(form, problems)) return;
      const undo = extras.save(item);
      leave("add-extra");
      offerUndo(old ? `${inLine(nameOf(item))}: עבר ליום ${DAYS[item.weekday]}.` : `${inLine(nameOf(item))}: נוסף ליום ${DAYS[item.weekday]}, בכל שבוע.`, () => { undo(); if (location.hash === "#/workouts") redraw("add-extra"); });
    } },
  !old && typeField(type, "מה להוסיף?"), !old && label,
  el("div", { class: "stack !gap-3", role: "radiogroup", "aria-labelledby": "weekday-name", "aria-describedby": "weekday-problem" }, el("h2", { id: "weekday-name" }, "באיזה יום?"),
    el("div", { class: "chips" }, DAYS.map((name, i) => el("label", { class: "chip" }, el("input", { type: "radio", name: "weekday", value: i, checked: old?.weekday === i }), icon("check", 18), name))),
    el("p", { class: "problem", id: "weekday-problem" })),
  about, el("p", { class: "hint" }, "הפעילות תופיע בכל שבוע, גם אם התוכנית תיבנה מחדש. אין לה שעה, והיא לא נכתבת ליומן Google."),
  el("button", { class: "btn", type: "submit" }, old ? "להעביר" : "להוסיף"));
  update();
  return el("main", { class: "page with-nav" }, el("div", { class: "topbar" }, backButton("חזרה", () => leave()), me()),
    el("h1", { tabindex: "-1" }, old ? `להעביר ליום אחר: ${inLine(nameOf(old))}` : "להוסיף לשבוע שלי"),
    pain.length > 0 && el("p", { class: "notice" }, painText(pain, speak(profile.address))), form);
}
