// בחירת יום (UX-15): התאריך עם החצים, וחלון עם הימים שאפשר לפתוח. הגבולות של openDay, גם כאן.
import { addDays } from "../nutrition/diary.js";
import { DAYS_AHEAD, DAYS_BACK } from "../nutrition/store.js";
import { weeksBetween } from "../day.js";
import { el, icon } from "../ui/dom.js";
import { DIALOG } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { dayPath, dayText, openDay } from "./diary.js";

export const LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"];
const MONTHS = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];

// pathOf: לאן מוביל כל יום. "חזרה" של הטלפון סוגרת רק את החלון: לחלון יש צעד משלו בהיסטוריה, עם אותה כתובת
function pickDay(chosen, pathOf) {
  const today = todayInIsrael(), weeks = weeksBetween(addDays(today, -DAYS_BACK), addDays(today, DAYS_AHEAD));
  let stepped = true, seen = false;
  const cell = (date) => {
    const number = Number(date.slice(8)), month = !seen || number === 1;
    if (!openDay(date, today)) return el("span", { "aria-hidden": "true" });
    seen = true;
    return el("a", { href: `#/${pathOf(date)}`, class: date === today && "now", "aria-current": date === chosen && "date", onclick: (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (date !== chosen) { stepped = false; location.replace(event.currentTarget.href); } // במקום הצעד של החלון
      dialog.close();
    } }, el("span", { class: "sr-only" }, [dayText(date), date === today && "היום"].filter(Boolean).join(", ")), el("small", { class: "letter", "aria-hidden": "true" }, LETTERS[new Date(`${date}T00:00:00Z`).getUTCDay()]), el("span", { "aria-hidden": "true" }, String(number)), month && el("small", { "aria-hidden": "true" }, MONTHS[Number(date.slice(5, 7)) - 1]));
  };
  const dialog = el("dialog", { class: `${DIALOG} dates`, "aria-labelledby": "dates" }, el("h2", { id: "dates" }, "לאיזה יום?"),
    el("div", { class: "letters", "aria-hidden": "true" }, LETTERS.map((x) => el("span", {}, x))),
    el("ul", {}, weeks.map((days) => el("li", {}, days.map(cell)))),
    el("button", { class: "btn btn-outline", type: "button", onclick: () => dialog.close() }, "ביטול"));
  const onback = () => { stepped = false; dialog.close(); };
  dialog.addEventListener("click", (event) => { if (event.target === dialog) { const box = dialog.getBoundingClientRect(); if (event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right) dialog.close(); } });
  dialog.addEventListener("close", () => { removeEventListener("popstate", onback); dialog.remove(); if (stepped) history.back(); }, { once: true });
  history.pushState(null, "", location.href);
  addEventListener("popstate", onback);
  document.body.append(dialog);
  dialog.showModal();
  (dialog.querySelector("[aria-current]") ?? dialog.querySelector(".now")).focus();
}

export function dayNav(date, pathOf = dayPath) {
  const arrow = (by, name, text) => { const to = addDays(date, by); return openDay(to) ? el("a", { class: "btn-square", href: `#/${pathOf(to)}`, "aria-label": `${text}, ${dayText(to)}`, "data-key": `day-${by}` }, icon(name, 26)) : el("span", { class: "gap" }); };
  const text = date === todayInIsrael() ? `היום, ${dayText(date)}` : dayText(date);
  return el("div", { class: "day-nav" }, el("div", {}, arrow(-1, "caret-right", "היום הקודם"),
    el("button", { class: "pick", type: "button", "data-key": "pick-day", "aria-haspopup": "dialog", onclick: () => pickDay(date, pathOf) }, icon("calendar-check", 24), el("span", {}, text, el("span", { class: "sr-only" }, ". בחירת יום אחר")), icon("caret-down", 18)),
    arrow(1, "caret-left", "היום הבא")));
}
