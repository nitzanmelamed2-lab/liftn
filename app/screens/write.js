// כתיבה חופשית (NUT-06): כותבים, בודקים ומתקנים כל שורה, ורק "להוסיף ליומן" שומר. הטקסט לא נשמר ולא נשלח.
import { el, icon } from "../ui/dom.js";
import { mealNow } from "../nutrition/diary.js";
import { foodIndex, loadFoods } from "../nutrition/foods.js";
import { MAX_TEXT, createReader } from "../nutrition/parse.js";
import { RECIPES } from "../nutrition/recipes.js";
import { reviewForm } from "./review.js";

export const WRITE_PATH = "nutrition/write";

export function writeScreen({ food, go, redraw }, { frame, state, addingTo, foodsNotLoaded, draw }) {
  state.write ??= { text: "", rows: null, meal: state.meal ?? mealNow(new Date().getHours()), next: 0, done: 0 };
  const mine = state.write, { date, note } = addingTo({ draw }), here = location.hash;
  const again = (key) => { if (location.hash === here && state.write === mine) redraw(key); };
  const reader = () => createReader({ index: foodIndex(), own: food.ownFoods(), recipes: RECIPES });
  const title = "כתיבה חופשית";

  // ---- שלב ראשון: הטקסט ----
  if (!mine.rows) {
    const problem = el("p", { class: "problem", id: "text-problem" }), place = el("div", { class: "stack" });
    const text = el("textarea", { class: "input", id: "text", name: "text", rows: 4, maxlength: MAX_TEXT, "data-key": "text", "aria-describedby": "text-hint text-problem", oninput: () => { mine.text = text.value; } });
    text.value = mine.text;
    const send = el("button", { class: "btn", type: "submit" }, "להמשיך לבדיקה");
    const read = () => {
      place.replaceChildren(el("p", { role: "status" }, "טוענים את מאגר המאכלים…"));
      loadFoods().then(() => {
        if (state.write !== mine || mine.rows || location.hash !== here) return;
        // הטקסט נשאר בשדה, ואפשר לתקן אותו ולנסות שוב
        const fix = (message) => { place.replaceChildren(); problem.textContent = message; text.setAttribute("aria-invalid", "true"); text.focus(); };
        let rows;
        try { rows = reader().read(mine.text); } catch { return fix("לא הצלחנו לקרוא את הטקסט. הוא נשאר כאן. אפשר לשנות אותו ולנסות שוב, או לחזור ולחפש מאכל."); }
        if (!rows.length) return fix("לא מצאנו כאן מאכל. אפשר לכתוב למשל: שתי ביצים וקפה.");
        place.replaceChildren();
        mine.rows = rows.map((row) => ({ ...row, id: mine.next++ }));
        again("rows");
      }, () => { if (location.hash === here) place.replaceChildren(foodsNotLoaded(read)); });
    };
    return frame(title, note, el("form", { class: "stack", novalidate: true, onsubmit: (event) => { event.preventDefault(); problem.textContent = ""; text.removeAttribute("aria-invalid"); mine.text = text.value; if (!mine.text.trim()) { problem.textContent = "צריך לכתוב מה אכלת."; return text.focus(); } read(); } },
      el("div", { class: "field" }, el("label", { for: "text" }, "מה אכלת?"), el("p", { class: "hint", id: "text-hint" }, "למשל: שתי ביצים, חצי אבוקדו וקפה עם חלב"), el("div", { class: "field-box" }, text), problem), send, place),
    el("p", { class: "hint" }, "בשלב הבא בודקים ומתקנים. שום דבר לא נשמר לפני אישור, והטקסט לא נשלח לשום מקום."));
  }

  // ---- שלב שני: בדיקה ----
  return frame(title, note, reviewForm({ food, go, redraw }, {
    mine, date, again, alive: () => state.write === mine, finish: () => { state.write = null; }, said: (row) => `כתבת: ${row.text}`,
    leave: el("button", { class: "btn-text", type: "button", onclick: () => { mine.rows = null; mine.done = 0; again("text"); } }, icon("pencil-simple", 22), "חזרה לטקסט"),
  }));
}
