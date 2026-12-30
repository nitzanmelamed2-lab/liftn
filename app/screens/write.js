// כתיבה חופשית (NUT-06): כותבים, בודקים ומתקנים כל שורה, ורק "להוסיף ליומן" שומר. הטקסט לא נשמר ולא נשלח.
import { el, icon } from "../ui/dom.js";
import { numberField, readNumber, selectField, showProblems } from "../ui/form.js";
import { words } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { offerUndo } from "../workouts/screens.js";
import { GRAM, MEALS, amountProblem, fromFood, fromRecipe, mealNow, valuesOf } from "../nutrition/diary.js";
import { foodIndex, foodOf, loadFoods } from "../nutrition/foods.js";
import { MINE, fromOwn } from "../nutrition/own.js";
import { MAX_TEXT, createReader } from "../nutrition/parse.js";
import { RECIPES, recipeOf } from "../nutrition/recipes.js";
import { dayPath, valuesText } from "./diary.js";

export const WRITE_PATH = "nutrition/write";
const BIG = 2500;
const rowsText = (n) => (n === 1 ? "פריט אחד" : `${n} פריטים`);

export function writeScreen({ food, go, redraw }, { frame, state, addingTo, foodsNotLoaded, draw }) {
  state.write ??= { text: "", rows: null, meal: state.meal ?? mealNow(new Date().getHours()), next: 0, done: 0 };
  const mine = state.write, { date, note } = addingTo({ draw }), future = date > todayInIsrael(), here = location.hash;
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
        const rows = reader().read(mine.text);
        place.replaceChildren();
        if (!rows.length) { problem.textContent = "לא מצאנו כאן מאכל. אפשר לכתוב למשל: שתי ביצים וקפה."; text.setAttribute("aria-invalid", "true"); return text.focus(); }
        mine.rows = rows.map((row) => ({ ...row, id: mine.next++ }));
        again("rows");
      }, () => { if (location.hash === here) place.replaceChildren(foodsNotLoaded(read)); });
    };
    return frame(title, note, el("form", { class: "stack", novalidate: true, onsubmit: (event) => { event.preventDefault(); problem.textContent = ""; text.removeAttribute("aria-invalid"); mine.text = text.value; if (!mine.text.trim()) { problem.textContent = "צריך לכתוב מה אכלת."; return text.focus(); } read(); } },
      el("div", { class: "field" }, el("label", { for: "text" }, "מה אכלת?"), el("p", { class: "hint", id: "text-hint" }, "למשל: שתי ביצים, חצי אבוקדו וקפה עם חלב"), el("div", { class: "field-box" }, text), problem), send, place),
    el("p", { class: "hint" }, "בשלב הבא בודקים ומתקנים. שום דבר לא נשמר לפני אישור, והטקסט לא נשלח לשום מקום."));
  }

  // ---- שלב שני: בדיקה ----
  const itemOf = ({ pick, unit }) => {
    if (pick.recipe) return fromRecipe(recipeOf(pick.recipe));
    if (pick.own) { const own = food.ownFood(pick.own); return own && fromOwn(own); }
    const found = foodOf(pick.food);
    return found && fromFood(found, unit === "" ? undefined : found.units[Number(unit)]);
  };
  // כניסה חוזרת למסך אחרי שמוצר אישי נמחק: השורה חוזרת להיות לא מזוהה
  mine.rows = mine.rows.map((row) => (row.state === "ok" && foodIndex() && !itemOf(row) ? { ...row, state: "unknown", hint: row.text } : row));
  const ready = () => mine.rows.filter((row) => row.state === "ok"), open = () => mine.rows.filter((row) => row.state === "unknown");
  const change = (id, next, key = `row-${id}`) => { mine.rows = mine.rows.map((row) => (row.id === id ? { ...row, ...next } : row)); again(key); };
  function remove(row) {
    const before = mine.rows;
    mine.rows = before.filter((x) => x !== row && x.id !== row.id); again("rows");
    offerUndo("השורה הוסרה.", () => { mine.rows = before; again(`row-${row.id}`); });
  }
  const drop = (row) => el("button", { class: "btn-text self-start !px-1", type: "button", "data-key": `drop-${row.id}`, onclick: () => remove(row) }, icon("trash", 22), "הסרה", el("span", { class: "sr-only" }, ` של ${row.text}`));
  // בחירה של מאכל אחר, בתוך השורה
  function picker(row) {
    const list = el("ul", { class: "stack !gap-2" }), status = el("p", { class: "hint", role: "status" });
    const input = el("input", { class: "input", id: `find-${row.id}`, type: "text", inputmode: "search", autocomplete: "off", maxlength: 60, "data-key": `find-${row.id}`, value: row.hint ?? row.text, oninput: () => update(), onkeydown: (event) => { if (event.key === "Enter") event.preventDefault(); } });
    const choose = (found) => change(row.id, { state: "ok", choosing: false, ...reader().fill(found, { number: row.number ?? (row.unit !== "" ? row.amount : undefined), ...(row.unit === "" && row.pick?.food && { grams: row.amount }) }) });
    function update() {
      const options = reader().options(input.value);
      status.textContent = options.length ? "" : input.value.trim() ? "לא נמצא מאכל כזה. אפשר לנסות מילה אחרת." : "";
      list.replaceChildren(...options.map((found) => { const { own, recipe, food: base } = found; return el("li", {}, el("button", { class: "row plain w-full text-start", type: "button", onclick: () => choose(found) }, words((own ?? recipe ?? base).name, own ? MINE : recipe ? "מתכון" : ""))); }));
    }
    update();
    return el("div", { class: "stack !gap-2" }, el("div", { class: "field" }, el("label", { for: input.id }, "חיפוש מאכל לשורה הזאת"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("magnifying-glass", 24)), input)), status, list);
  }
  const wrote = (row) => el("p", { class: "hint" }, `כתבת: ${row.text}`);
  const heading = (row, text) => el("h3", { class: "font-strong text-lead", id: `row-${row.id}`, tabindex: "-1", "data-key": `row-${row.id}` }, text);
  const card = (row, ...content) => el("li", { class: "card stack !gap-2" }, ...content);
  function rowCard(row) {
    if (row.state === "skipped") return card(row, heading(row, "לא נוסיף"), wrote(row), el("p", {}, "כתבת שלא אכלת את זה."), el("button", { class: "btn-text self-start !px-1", type: "button", onclick: () => change(row.id, { state: "unknown" }) }, "בכל זאת אכלתי", el("span", { class: "sr-only" }, `: ${row.hint}`)), drop(row));
    if (row.state === "unknown") return card(row, heading(row, "לא זיהינו"), wrote(row), el("p", {}, "השורה לא תיכנס ליומן עד שבוחרים מאכל."), picker(row), drop(row));
    const item = itemOf(row), base = row.pick.food && foodOf(row.pick.food), name = `amount-${row.id}`, result = el("p", { class: "font-strong", role: "status" }), big = el("p", { class: "notice" });
    const show = () => {
      const now = itemOf(row), bad = amountProblem(row.amount, now.per);
      result.textContent = bad ? "" : valuesText({ ...now, amount: row.amount });
      big.textContent = !bad && (valuesOf({ ...now, amount: row.amount }).kcal ?? 0) > BIG ? "זו כמות גדולה. כדאי לבדוק את המספר." : "";
      total();
    };
    const amount = numberField({ name, icon: "scales", label: base ? "כמות" : `כמות (${item.unit})`, value: Number.isFinite(row.amount) ? row.amount : "", min: 0, oninput: () => { row.amount = readNumber(form, name); show(); } });
    const unit = base && selectField({ name: `unit-${row.id}`, label: "יחידה", icon: "bowl-food", options: [["", GRAM], ...base.units.map(([text, grams], i) => [String(i), `${text} (${Math.round(grams * 10) / 10} גרם)`])], value: row.unit });
    unit?.querySelector("select").addEventListener("change", ({ target }) => { row.unit = target.value; row.amount = row.unit === "" ? 100 : 1; form.elements[name].value = row.amount; show(); });
    shows.push(show);
    const other = !row.choosing && el("button", { class: "btn-text self-start !px-1", type: "button", "data-key": `other-${row.id}`, onclick: () => change(row.id, { choosing: true }, `find-${row.id}`) }, icon("swap", 22), "לבחור מאכל אחר", el("span", { class: "sr-only" }, ` במקום ${item.name}`));
    return card(row, heading(row, item.name), wrote(row), row.notes?.length > 0 && el("div", { class: "notice stack !gap-1" }, row.notes.map((text) => el("p", {}, text))), el("div", { class: "flex flex-wrap gap-2.5" }, [amount, unit].filter(Boolean).map((box) => el("div", { class: box === unit ? "grow-[3] basis-[11rem] min-w-0" : "grow basis-[5.5rem] min-w-0" }, box))), result, big,
      el("p", { class: "hint" }, row.pick.own ? `מקור: ${MINE}` : row.pick.recipe ? "מקור: המתכונים ב-LiftN, ערכים למנה" : "מקור: מאגר משרד הבריאות"),
      row.choosing && picker(row), el("div", { class: "flex flex-wrap gap-x-4" }, other, drop(row)));
  }
  const shows = [], sum = el("p", { class: "font-strong", role: "status" });
  const total = () => { const items = ready().map((row) => ({ ...itemOf(row), amount: row.amount })); sum.textContent = items.length && items.every((x) => !amountProblem(x.amount, x.per)) ? `סך הכול: ${items.reduce((all, x) => all + (valuesOf(x).kcal ?? 0), 0).toLocaleString("he-IL")} קלוריות` : ""; };
  let added = false;
  const add = (status) => {
    if (added || state.write !== mine) return;
    const rows = ready(), problems = {};
    for (const row of rows) { const bad = amountProblem(row.amount, itemOf(row).per); if (bad) problems[`amount-${row.id}`] = bad; }
    if (!showProblems(form, problems) || !rows.length) return;
    added = true;
    const meal = form.elements.meal.value, undo = food.save(...rows.map((row) => ({ ...itemOf(row), amount: row.amount, status, date, meal }))), before = mine.rows, left = open();
    if (left.length) {
      // מה שלא זוהה נשאר במסך
      mine.rows = left; mine.done += rows.length; again("rows");
      return offerUndo(`${rowsText(rows.length)} נוספו ליומן.`.replace("פריט אחד נוספו", "פריט אחד נוסף"), () => { undo(); if (state.write === mine) { mine.rows = before; mine.done -= rows.length; again("rows"); } });
    }
    state.write = null;
    const home = dayPath(date);
    go(home);
    offerUndo("נוסף ליומן.", () => { undo(); if (location.hash === `#/${home}`) redraw(`meal-${meal}`); });
  };
  const count = ready().length, waiting = open().length;
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => { event.preventDefault(); add(event.submitter?.value === "planned" || future ? "planned" : "eaten"); } });
  form.append(...[
    el("h2", { id: "rows", tabindex: "-1", "data-key": "rows" }, "מה זיהינו"),
    mine.done > 0 && el("p", { class: "notice" }, waiting ? "מה שזוהה כבר ביומן. נשאר לבדוק את מה שלא זוהה." : "מה שזוהה כבר ביומן."),
    el("p", { class: "hint" }, "כדאי לעבור על כל שורה. שום דבר עוד לא נשמר מהרשימה הזאת."),
    mine.rows.length ? el("ul", { class: "stack !gap-3" }, mine.rows.map(rowCard)) : el("p", {}, "לא נשארו שורות."),
    sum,
    count > 0 && selectField({ name: "meal", label: "לאיזו ארוחה", icon: "fork-knife", options: MEALS.map(([key, text]) => [key, text]), value: mine.meal }),
    count > 0 && waiting > 0 && el("p", { class: "notice" }, waiting === 1 ? "שורה אחת לא זוהתה. היא תישאר כאן ולא תיכנס ליומן." : `${waiting} שורות לא זוהו. הן יישארו כאן ולא ייכנסו ליומן.`),
    count > 0 && !future && el("button", { class: "btn", type: "submit", value: "eaten", "data-key": "write-add" }, `להוסיף ליומן: ${rowsText(count)}`),
    count > 0 && el("button", { class: `btn${future ? "" : " btn-outline"}`, type: "submit", value: "planned" }, "הוספה כמתוכנן"),
    el("button", { class: "btn-text", type: "button", onclick: () => { mine.rows = null; mine.done = 0; again("text"); } }, icon("pencil-simple", 22), "חזרה לטקסט"),
  ].filter(Boolean));
  form.elements.meal?.addEventListener("change", ({ target }) => { mine.meal = target.value; });
  for (const show of shows) show();
  return frame(title, note, form);
}
