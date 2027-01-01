// ארוחות שמורות (NUT-09): רשימה, הוספה ליומן, יצירה ועריכה. הכול מועתק, ולכן שינוי או מחיקה לא נוגעים ביומן (NUT-04).
import { el, icon } from "../ui/dom.js";
import { field, numberField, readNumber, selectField, showProblems } from "../ui/form.js";
import { go as arrow, words } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { offerUndo } from "../workouts/screens.js";
import { MEALS, MEAL_LIMITS, addDays, amountLabel, amountProblem, amountText, mealNow, partOf, totals } from "../nutrition/diary.js";
import { DAYS_AHEAD } from "../nutrition/store.js";
import { dayPath, dayText, valuesText } from "./diary.js";

export const MEALS_PATH = "nutrition/meals", NEW = `${MEALS_PATH}/new`;
const FULL = `אפשר לשמור עד ${MEAL_LIMITS.items} פריטים בארוחה.`;
const sumText = (items) => { const { missing, ...sum } = totals(items); return valuesText({ per: sum, amount: 1 }) + (missing ? ". לחלק מהמוצרים חסר ערך במאגר" : ""); };
const countText = (n) => (n === 1 ? "פריט אחד" : `${n} פריטים`);
const editPath = (id) => (id ? `${MEALS_PATH}/${id}/edit` : NEW);

// טיוטה מארוחה שכבר ביומן
export const draftOf = (items) => ({ id: null, name: "", items: items.slice(0, MEAL_LIMITS.items).map(partOf), notice: items.length > MEAL_LIMITS.items ? `${FULL} כאן ${MEAL_LIMITS.items} הראשונים.` : "" });

export function mealsScreen({ food }, { frame, state }) {
  state.draft = state.into = null;
  const list = food.meals();
  return frame("ארוחות שמורות",
    list.length ? el("ul", { class: "stack !gap-2.5 wide-2" }, list.map((meal) => el("li", {}, el("a", { class: "row plain", href: `#/${MEALS_PATH}/${meal.id}`, "data-key": meal.id }, words(meal.name, `${countText(meal.items.length)} · ${totals(meal.items).kcal.toLocaleString("he-IL")} קל׳`), arrow()))))
      : el("p", {}, food.loaded() ? "עוד אין ארוחות שמורות." : "הארוחות מהחשבון עוד לא נטענו. צריך חיבור לאינטרנט."),
    el("a", { class: "btn", href: `#/${NEW}` }, "ארוחה חדשה"),
    el("p", { class: "hint" }, "אפשר גם לשמור ארוחה שכבר ביומן: מתחת לארוחה לוחצים \"לשמור כארוחה שמורה\"."));
}

// הארוחה, והוספה שלה ליום
export function mealScreen({ food, go, back, redraw }, { frame, state }, id) {
  const saved = food.meal(id), today = todayInIsrael();
  if (!saved) return null;
  state.draft = state.into = null;
  const chosen = state.date ?? today, days = [...(chosen < today ? [chosen] : []), ...Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(today, i))];
  let added = false;
  function add(status) {
    if (added) return;
    added = true;
    const date = form.elements.date.value, meal = form.elements.meal.value, home = dayPath(date);
    const undo = food.save(...saved.items.map((item) => ({ ...partOf(item), date, meal, status })));
    go(home);
    offerUndo("הארוחה נוספה ליומן.", () => { undo(); if (location.hash === `#/${home}`) redraw(`meal-${meal}`); });
  }
  const eaten = el("button", { class: "btn", type: "submit", value: "eaten" }, "הוספה ליומן"), planned = el("button", { class: "btn btn-outline", type: "submit", value: "planned" }, "הוספה כמתוכנן");
  const update = () => { const future = form.elements.date.value > today; eaten.hidden = future; planned.classList.toggle("btn-outline", !future); };
  const form = el("form", { class: "stack", novalidate: true, onchange: () => update(), onsubmit: (event) => { event.preventDefault(); add(event.submitter?.value === "planned" || eaten.hidden ? "planned" : "eaten"); } },
    selectField({ name: "date", label: "לאיזה יום", icon: "calendar-check", options: days.map((date) => [date, date === today ? `היום, ${dayText(date)}` : dayText(date)]), value: chosen }),
    selectField({ name: "meal", label: "לאיזו ארוחה", icon: "fork-knife", options: MEALS.map(([key, title]) => [key, title]), value: state.meal ?? mealNow(new Date().getHours()) }),
    eaten, planned, el("p", { class: "hint" }, "מה שמתוכנן לא נספר עד שמסמנים שנאכל."));
  update();
  return frame(saved.name,
    el("section", { class: "card stack !gap-2", "aria-labelledby": "parts" }, el("h2", { id: "parts" }, "מה בארוחה"),
      el("ul", { class: "stack !gap-2" }, saved.items.map((item) => el("li", {}, el("p", { class: "font-strong" }, item.name), el("p", { class: "hint" }, `${amountText(item)} · ${valuesText(item)}`)))),
      el("p", {}, el("strong", {}, "סך הכול: "), sumText(saved.items))),
    el("section", { class: "card stack", "aria-labelledby": "add" }, el("h2", { id: "add" }, "הוספה ליומן"), form),
    el("a", { class: "btn btn-outline", href: `#/${editPath(id)}`, "data-key": "edit" }, "עריכה"),
    el("button", { class: "btn-text", type: "button", onclick: () => {
      const undo = food.dropMeal(id);
      back(MEALS_PATH);
      offerUndo("הארוחה השמורה נמחקה.", () => { undo(); if (location.hash === `#/${MEALS_PATH}`) redraw(id); });
    } }, icon("trash", 22), "מחיקת הארוחה השמורה"),
    el("p", { class: "hint" }, "שינוי או מחיקה כאן לא משנים את מה שכבר ביומן."));
}

// state.draft: הטיוטה, גם כשיוצאים לחפש מאכל. state.into: לאן חוזרים אחרי הבחירה
export function mealEditor({ food, back, redraw }, { frame, state }, id) {
  const saved = id && food.meal(id);
  if (id && !saved) return null;
  if (!state.draft || state.draft.id !== (id ?? null)) state.draft = id ? { id, name: saved.name, items: saved.items.map(partOf) } : draftOf([]);
  state.into = null;
  const draft = state.draft, here = location.hash, draw = (key) => { if (location.hash === here) redraw(key); };
  const sum = el("p", { class: "font-strong", role: "status" }), total = () => { sum.textContent = draft.items.length && draft.items.every((item) => !amountProblem(item.amount, item.per)) ? `סך הכול: ${sumText(draft.items)}` : ""; };
  const setItems = (items, key, text) => { const before = draft.items; draft.items = items; draw(key); offerUndo(text, () => { draft.items = before; draw(key); }); };
  const pick = (path, name, text) => el("a", { class: "btn btn-outline", href: `#/${path}`, onclick: () => { state.into = editPath(id); } }, icon(name, 22), text);
  const row = (item, i) => el("li", { class: "card stack !gap-2" }, el("p", { class: "font-strong" }, item.name),
    numberField({ name: `amount-${i}`, icon: "scales", label: amountLabel(item.unit), value: Number.isFinite(item.amount) ? item.amount : "", min: 0, oninput: () => { draft.items = draft.items.map((old, at) => (at === i ? { ...old, amount: readNumber(form, `amount-${i}`) } : old)); total(); } }),
    el("button", { class: "btn-text self-start !px-1", type: "button", onclick: () => setItems(draft.items.filter((_, at) => at !== i), "parts", "הפריט הוסר מהארוחה.") }, icon("trash", 22), "הסרה", el("span", { class: "sr-only" }, ` של ${item.name}`)));
  const nothing = el("p", { class: "alert", role: "alert" });
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const name = form.elements.name.value.trim(), problems = name ? {} : { name: "צריך לתת שם לארוחה." };
    draft.items.forEach((item, i) => { const problem = amountProblem(item.amount, item.per); if (problem) problems[`amount-${i}`] = problem; });
    nothing.textContent = draft.items.length ? "" : "צריך להוסיף לפחות פריט אחד.";
    if (!showProblems(form, problems) || !draft.items.length || state.draft !== draft) return;
    const undo = food.saveMeal({ ...(id && { id }), name, items: draft.items });
    state.draft = null;
    back(MEALS_PATH, id);
    offerUndo("הארוחה נשמרה.", () => { undo(); if (location.hash === `#/${MEALS_PATH}`) redraw(id); });
  } },
  field({ name: "name", icon: "pencil-simple", label: "שם הארוחה", value: draft.name, maxlength: MEAL_LIMITS.name, autocomplete: "off", oninput: ({ target }) => { draft.name = target.value; } }),
  draft.notice && el("p", { class: "notice" }, draft.notice),
  el("h2", { id: "parts", tabindex: "-1", "data-key": "parts" }, "מה בארוחה"),
  draft.items.length ? el("ul", { class: "stack !gap-2.5" }, draft.items.map(row)) : el("p", { class: "hint" }, "עוד אין פריטים."), sum,
  draft.items.length < MEAL_LIMITS.items ? el("div", { class: "stack !gap-2.5 wide-2" }, pick("nutrition/foods", "magnifying-glass", "הוספת מאכל"), pick("nutrition/recipes", "book-open", "הוספת מתכון")) : el("p", { class: "hint" }, FULL),
  nothing, el("button", { class: "btn", type: "submit" }, "שמירת הארוחה"));
  total();
  return frame(id ? "עריכת ארוחה" : "ארוחה חדשה", form);
}

// במסך של מאכל או מתכון, כשבונים ארוחה: הפריט נכנס לטיוטה ולא ליומן
export function partForm({ go, redraw }, { state }, { make, readAmount, fields }) {
  const { draft, into } = state;
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const item = make(), amount = readAmount(form), problem = amountProblem(amount, item.per);
    if (!showProblems(form, problem ? { amount: problem } : {}) || state.into !== into) return;
    const before = draft.items;
    draft.items = [...before, partOf({ ...item, amount })];
    state.into = null;
    go(into);
    offerUndo("נוסף לארוחה.", () => { draft.items = before; if (location.hash === `#/${into}`) redraw("parts"); });
  } }, fields, el("button", { class: "btn", type: "submit" }, "הוספה לארוחה השמורה"));
  return form;
}
