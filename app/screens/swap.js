// החלפה באותן קלוריות (NUT-07). מראה גם את השינוי בחלבון, בלי שיפוט. כמות לא סבירה לא מוצעת.
import { el, icon } from "../ui/dom.js";
import { words } from "../ui/parts.js";
import { offerUndo } from "../workouts/screens.js";
import { amountText, partOf, valuesOf } from "../nutrition/diary.js";
import { foodIndex, foodOf, loadFoods, searchFoods } from "../nutrition/foods.js";
import { MINE } from "../nutrition/own.js";
import { matching } from "../nutrition/recipe-filter.js";
import { recipeOf } from "../nutrition/recipes.js";
import { prepare, search, tokens } from "../nutrition/search.js";
import { LEAST_KCAL, alikeOrder, amountFor, proteinChange, proteinText } from "../nutrition/swap.js";
import { MEALS } from "../nutrition/diary.js";
import { dayPath, valuesText } from "./diary.js";
import { art } from "./pictures.js";

const MOST = 8;
export const swapPath = (id) => `nutrition/item/${id}/swap`;
const idOf = ({ kind, recipe, food }) => `${kind}:${kind === "recipe" ? recipe.id : food.id ?? food.code}`;

export function swapScreen({ food, back, redraw }, { frame, foodsNotLoaded }, id) {
  const item = food.item(id);
  if (!item) return null;
  const { kcal } = valuesOf(item), home = dayPath(item.date), title = "החלפה באותן קלוריות", current = el("section", { class: "card stack !gap-1.5", "aria-labelledby": "now" }, el("h2", { id: "now" }, "עכשיו ביומן"), el("p", { class: "font-strong" }, item.name), el("p", {}, `${amountText(item)} · ${valuesText(item)}`));
  if (kcal === undefined || kcal < LEAST_KCAL) return frame(title, current, el("p", {}, kcal === undefined ? "חסר נתון על הקלוריות של המאכל הזה, ולכן אי אפשר לחשב החלפה." : "יש כאן מעט מאוד קלוריות, ולכן אין כמות דומה להציע."));
  const same = `${item.kind}:${item.ref}`, own = food.ownFoods(), ownIndex = prepare(own);
  const sourceOf = (key) => { const [kind, ref] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)]; const found = kind === "recipe" ? recipeOf(ref) : kind === "own" ? food.ownFood(ref) : foodOf(ref); return found && (kind === "recipe" ? { kind, recipe: found } : { kind, food: found }); };
  const fitting = (sources) => { const seen = new Set([same]); return sources.filter((source) => source && !seen.has(idOf(source)) && seen.add(idOf(source))).map((source) => ({ source, next: amountFor(source, kcal) })).filter(({ next }) => next); };
  let done = false;
  const choose = (next) => {
    if (done) return;
    done = true;
    // הערה היא על המאכל הקודם. "ביטול" מחזיר גם אותה
    const { kind, ref, name, unit, amount, per, ...rest } = item, undo = food.save({ ...rest, ...partOf(next), note: "" });
    back(home, id);
    offerUndo("הוחלף ביומן.", () => { undo(); if (location.hash === `#/${home}`) redraw(id); });
  };
  const row = ({ source, next }) => el("li", {}, el("button", { class: "row plain w-full text-start", type: "button", "data-key": idOf(source), onclick: () => choose(next) },
    art(next.kind, next.name, next.ref), words(next.name, `${amountText(next)} · ${valuesOf(next).kcal.toLocaleString("he-IL")} קל׳`, proteinText(proteinChange(item, next)), source.kind === "own" && MINE), el("span", { class: "go" }, icon("swap", 22))));
  const list = el("div", { class: "stack" }), status = el("p", { class: "font-strong", role: "status" });
  function ideas() {
    const type = MEALS.find(([key]) => key === item.meal)[2], first = item.kind === "food" ? tokens(item.name)[0] : "";
    const known = fitting([...own.map((x) => ({ kind: "own", food: x })), ...[...food.favorites(), ...food.recent(20).map((x) => x.id)].map(sourceOf)]).slice(0, 4);
    const alike = first ? fitting(alikeOrder(searchFoods(first).foods.filter((x) => tokens(x.name)[0] === first), item.name).map((x) => ({ kind: "food", food: x }))).slice(0, 4) : [];
    // המתכונים הקרובים ביותר בחלבון
    const far = ({ next }) => Math.abs(proteinChange(item, next) ?? 1e6), dishes = fitting(matching({ meal: [type] }).map((recipe) => ({ kind: "recipe", recipe }))).sort((a, b) => far(a) - far(b)).slice(0, 4);
    const seen = new Set();
    return [...known, ...alike, ...dishes].filter(({ source }) => !seen.has(idOf(source)) && seen.add(idOf(source)));
  }
  const show = (rows) => el("ul", { class: "stack !gap-2.5 wide-2" }, rows.map(row));
  function update() {
    const text = input.value;
    if (text.trim().length < 2) { const rows = ideas(); status.textContent = rows.length ? "אפשרויות" : "אין הצעות מוכנות. אפשר לחפש מאכל."; return list.replaceChildren(...(rows.length ? [show(rows)] : [])); }
    const dishes = search(DISHES(), text), mine = search(ownIndex, text), found = searchFoods(text), exact = (x) => (x.close ? [] : x.foods);
    const all = [...exact(mine).map((x) => ({ kind: "own", food: x })), ...exact(dishes).map((recipe) => ({ kind: "recipe", recipe })), ...found.foods.slice(0, 150).map((x) => ({ kind: "food", food: x }))], rows = fitting(all), shown = rows.slice(0, MOST * 2);
    status.textContent = !all.length ? "לא נמצא מאכל כזה." : rows.length ? (found.close && !exact(mine).length && !exact(dishes).length ? "לא נמצאה התאמה מדויקת. אולי התכוונת:" : "תוצאות") : "";
    list.replaceChildren(...(shown.length ? [show(shown)] : []), ...(all.length > rows.length ? [el("p", { class: "hint" }, rows.length ? "מאכלים שדורשים כמות לא סבירה לא מוצגים." : "נמצאו מאכלים, אבל אף אחד מהם לא נותן אותן קלוריות בכמות סבירה.")] : []));
  }
  const input = el("input", { class: "input", id: "swap", type: "text", inputmode: "search", autocomplete: "off", enterkeyhint: "search", maxlength: 60, "data-key": "swap", oninput: () => { if (foodIndex()) update(); } });
  function load() { status.textContent = "טוענים את מאגר המאכלים…"; loadFoods().then(update, () => { status.textContent = ""; list.replaceChildren(foodsNotLoaded(load)); }); }
  if (foodIndex()) update(); else load();
  return frame(title, current,
    el("form", { role: "search", class: "field", onsubmit: (event) => { event.preventDefault(); input.blur(); } }, el("label", { for: "swap" }, "במה להחליף"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("magnifying-glass", 24)), input)),
    status, list, el("p", { class: "hint" }, "הכמות מחושבת כך שההפרש בקלוריות הוא עד 5%. לחיצה על שורה מחליפה ביומן."));
}
let dishes = null;
const DISHES = () => (dishes ??= prepare(matching({})));
