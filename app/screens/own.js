// מוצרים אישיים (NUT-08): רשימה, מוצר, יצירה, עריכה ומחיקה. הערכים מועתקים ליומן, ולכן שינוי או מחיקה לא משנים ימים קודמים.
import { el, icon } from "../ui/dom.js";
import { choices, field, numberField, readNumber, showProblems } from "../ui/form.js";
import { go as arrow, words } from "../ui/parts.js";
import { offerUndo } from "../workouts/screens.js";
import { GRAM, MOST_FAVORITES, amountLabel, amountProblem, mealNow } from "../nutrition/diary.js";
import { MINE, OWN_LIMITS, fromOwn, shownPer, toPer, warnings } from "../nutrition/own.js";
import { addForm, valuesText } from "./diary.js";
import { partForm } from "./meals.js";
import { art } from "./pictures.js";

export const OWN_PATH = "nutrition/own", NEW_OWN = `${OWN_PATH}/new`;
const perText = ({ unit }) => (unit === GRAM ? "ל-100 גרם" : `ל${unit === "מנה" ? "מנה" : `יחידה: ${unit}`}`);
const kcalText = (food) => { const { kcal } = shownPer(food); return `${Math.round(kcal ?? 0).toLocaleString("he-IL")} קל׳ ${perText(food)}`; };
export const ownRow = (food) => el("li", {}, el("a", { class: "row plain", href: `#/${OWN_PATH}/${food.id}`, "data-key": food.id }, art("own", food.name), words(food.name, kcalText(food), MINE), arrow()));

// כפתור אחד למאכל, למתכון ולמוצר אישי
export function favoriteButton({ food, redraw }, id) {
  const on = food.favorites().includes(id), here = location.hash, draw = () => { if (location.hash === here) redraw("favorite"); };
  return el("button", { class: "btn-text self-start !px-1", type: "button", "data-key": "favorite", onclick: () => {
    if (!food.setFavorite(id, !on)) return offerUndo(`אפשר לשמור עד ${MOST_FAVORITES} מועדפים. כדאי להסיר אחד קודם.`, () => {});
    draw();
    offerUndo(on ? "הוסר מהמועדפים." : "נוסף למועדפים.", () => { food.setFavorite(id, on); draw(); });
  } }, icon("star", 22), on ? "הסרה מהמועדפים" : "הוספה למועדפים");
}

export function ownList({ food }, { frame, state }) {
  state.from = OWN_PATH; state.ownName = "";
  const list = food.ownFoods();
  return frame("המוצרים שלי",
    list.length ? el("ul", { class: "stack !gap-2.5 wide-2" }, list.map(ownRow)) : el("p", {}, food.loaded() ? "עוד אין מוצרים אישיים." : "המוצרים מהחשבון עוד לא נטענו. צריך חיבור לאינטרנט."),
    el("a", { class: "btn", href: `#/${NEW_OWN}` }, "מוצר חדש"),
    el("p", { class: "hint" }, "למוצר שלא נמצא במאגר, עם הערכים מהאריזה. המוצרים שלך מופיעים גם בחיפוש."));
}

export function ownScreen(context, kit, id) {
  const { food, back, redraw } = context, { frame, state } = kit, mine = food.ownFood(id);
  if (!mine) return null;
  const { date, note } = kit.addingTo(context), item = fromOwn(mine), result = el("p", { class: "font-strong", role: "status" });
  const show = () => { const amount = readNumber(form, "amount"); result.textContent = amountProblem(amount, item.per) ? "" : valuesText({ ...item, amount }); };
  const parts = { make: () => item, readAmount: (node) => readNumber(node, "amount"), fields: [numberField({ name: "amount", icon: "scales", label: amountLabel(mine.unit), value: mine.unit === GRAM ? 100 : 1, min: 0, oninput: () => show() }), result] };
  const form = state.into ? partForm(context, kit, parts) : addForm(context, { date, meal: state.meal ?? mealNow(new Date().getHours()), ...parts });
  show();
  return frame(mine.name, !state.into && note,
    el("section", { class: "card stack !gap-2", "aria-labelledby": "own-values" }, el("h2", { id: "own-values" }, `ערכים ${perText(mine)}`), el("p", {}, valuesText({ per: shownPer(mine), amount: 1 })), el("p", { class: "notice" }, `${MINE}. הם לא מהמאגר, ולא נבדקו.`), favoriteButton(context, `own:${id}`)),
    el("section", { class: "card stack", "aria-labelledby": "add" }, el("h2", { id: "add" }, state.into ? "הוספה לארוחה השמורה" : "הוספה ליומן"), form),
    el("a", { class: "btn btn-outline", href: `#/${OWN_PATH}/${id}/edit`, "data-key": "edit" }, "עריכה"),
    el("button", { class: "btn-text", type: "button", onclick: () => {
      const undo = food.dropOwn(id);
      back(OWN_PATH);
      offerUndo("המוצר נמחק.", () => { undo(); if (location.hash === `#/${OWN_PATH}`) redraw(id); });
    } }, icon("trash", 22), "מחיקת המוצר"),
    el("p", { class: "hint" }, "שינוי או מחיקה כאן לא משנים את מה שכבר ביומן."));
}

const NUMBERS = [["kcal", "קלוריות", "fork-knife"], ["protein", "חלבון בגרמים, לא חובה", "scales"], ["carbs", "פחמימות בגרמים, לא חובה", "scales"], ["fat", "שומן בגרמים, לא חובה", "scales"], ["fiber", "סיבים בגרמים, לא חובה", "scales"]];
export function ownEditor({ food, go, back, redraw }, { frame, state }, id) {
  const saved = id && food.ownFood(id);
  if (id && !saved) return null;
  const before = saved ? shownPer(saved) : {}, notes = el("div", { class: "stack !gap-2", role: "status" });
  const byGram = () => form.querySelector("[name=basis]:checked")?.value !== "unit";
  const read = () => Object.fromEntries(NUMBERS.map(([key]) => [key, readNumber(form, key)]));
  let done = false;
  const unitField = field({ name: "unit", icon: "bowl-food", label: "שם היחידה", hint: "למשל: פרוסה, כדור, חטיף", value: saved && saved.unit !== GRAM ? saved.unit : "", maxlength: OWN_LIMITS.unit, autocomplete: "off" });
  const save = el("button", { class: "btn", type: "submit" });
  function update() {
    unitField.hidden = byGram();
    const found = warnings(read(), byGram());
    // רק כשהטקסט השתנה, כדי שקורא מסך לא יחזור עליו בכל הקלדה
    if (notes.textContent !== found.join("")) notes.replaceChildren(...found.map((text) => el("p", { class: "notice" }, text)));
    save.textContent = found.length ? "לשמור בכל זאת" : "שמירה";
  }
  const form = el("form", { class: "stack", novalidate: true, oninput: () => update(), onsubmit: (event) => {
    event.preventDefault();
    if (done) return;
    const name = form.elements.name.value.trim(), gram = byGram(), unit = gram ? GRAM : form.elements.unit.value.trim(), values = read(), problems = {};
    if (!name) problems.name = "צריך לתת שם למוצר.";
    if (!unit) problems.unit = "צריך לכתוב מה היחידה.";
    else if (!gram && /^(גרם|גרמים|ג'|ג׳|גר'|גר׳)$/.test(unit)) problems.unit = "בשביל גרמים בוחרים \"ל-100 גרם\".";
    for (const [key] of NUMBERS) {
      const x = values[key];
      if (x === undefined) { if (key === "kcal") problems.kcal = "צריך להזין קלוריות."; } else if (!(x >= 0)) problems[key] = "צריך להזין מספר, 0 או יותר."; else if (x > OWN_LIMITS.value) problems[key] = "המספר גדול מדי.";
    }
    if (!showProblems(form, problems)) return;
    done = true;
    const kept = food.saveOwn({ ...(id && { id }), name, unit, per: toPer(values, gram) }), path = `${OWN_PATH}/${kept.id}`;
    state.ownName = "";
    if (id) back(path, "edit"); else go(path);
    offerUndo("המוצר נשמר.", () => { kept.undo(); if (location.hash === `#/${path}`) { if (id) redraw("edit"); else back(OWN_PATH); } });
  } },
  field({ name: "name", icon: "pencil-simple", label: "שם המוצר", value: saved?.name ?? state.ownName, maxlength: OWN_LIMITS.name, autocomplete: "off" }),
  choices({ name: "basis", legend: "הערכים הם", options: [["gram", "ל-100 גרם"], ["unit", "ליחידה אחת"]], value: saved && saved.unit !== GRAM ? "unit" : "gram" }),
  unitField, NUMBERS.map(([name, label, badge]) => numberField({ name, icon: badge, label, value: before[name], min: 0 })),
  el("p", { class: "hint" }, "מה שנשאר ריק יופיע כערך חסר, ולא כ-0."), notes, save);
  update();
  return frame(id ? "עריכת מוצר" : "מוצר חדש", form, id && el("p", { class: "hint" }, "השינוי חל רק על מה שמוסיפים מעכשיו."));
}
