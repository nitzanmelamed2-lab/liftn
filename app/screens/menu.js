// התפריט היומי המוצע. ההצעה רק בזיכרון, ושום דבר לא נכנס ליומן לפני "להוסיף ליומן". בלי שיפוט ובלי פיצוי (SAF-04).
import { el, icon } from "../ui/dom.js";
import { words } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { offerUndo } from "../workouts/screens.js";
import { amountText } from "../nutrition/diary.js";
import { MOST, STEP, buildMenu, goalOf, itemOf, occupied, openMeals, replaceRow, sumOf } from "../nutrition/menu.js";
import { pictureOf } from "../nutrition/pictures.js";
import { recipeOf } from "../nutrition/recipes.js";
import { dayPath, dayText, difference, mealName, otherDay, valuesText } from "./diary.js";

export const menuPath = (date) => (date === todayInIsrael() ? "nutrition/menu" : `nutrition/menu/${date}`);
const shown = (n) => n.toLocaleString("he-IL");
const SAMPLE_DAY = ["own-01", "own-10", "own-18", "nhlbi-33"]; // בוקר, צהריים, ערב ונשנוש. רק לתמונות, לפני שיש יעד
const TAKEN = "חלק מהארוחות כבר ביומן, ולכן הן ירדו מהתפריט. שום דבר לא נוסף פעמיים.";

// kit: { frame, dishThumb, state, notCertified } מ-nutrition.js. state.menu: ההצעה הנוכחית
export function menuScreen({ food, go, redraw }, { frame, dishThumb, state, notCertified }, date) {
  const page = (...content) => frame("תפריט יומי", otherDay(date), ...content), target = food.target(date), prefs = food.prefs(), here = location.hash;
  if (!target) return page(!food.loaded() ? el("p", { class: "notice" }, "הנתונים מהחשבון עוד לא נטענו. צריך חיבור לאינטרנט.")
    : el("section", { class: "card stack items-center text-center", "aria-labelledby": "whole-day" }, el("div", { class: "plates", "aria-hidden": "true" }, SAMPLE_DAY.map((id) => el("span", {}, el("img", { decoding: "async", src: pictureOf(id, "small"), alt: "", width: 192, height: 192, onerror: ({ target: image }) => image.remove() })))),
      el("h2", { id: "whole-day" }, "יום שלם של ארוחות, לפי היעד שלך"), el("p", {}, "ההצעות מהמתכונים שלנו. אפשר להחליף כל מנה."), el("a", { class: "btn w-full", href: "#/nutrition/target" }, "לקביעת יעד")));
  if (!food.loaded()) return page(el("p", { class: "notice" }, "היומן מהחשבון עוד לא נטען, ולכן לא יודעים אילו ארוחות כבר רשומות. צריך חיבור לאינטרנט."));

  const items = food.items(date), open = openMeals(items, date === todayInIsrael() ? new Date().getHours() : undefined);
  const used = items.filter(({ kind }) => kind === "recipe").map(({ ref }) => ref), basis = JSON.stringify([date, target.kcal, target.protein, prefs]);
  const build = (turn) => ({ basis, turn, meals: open, seen: {}, edited: false, ...buildMenu({ target, meals: open, prefs, used, seed: Date.parse(`${date}T00:00:00Z`) / 864e5 + turn * 31 }) });
  // ארוחה שנתפסה ביומן, או שהשעה שלה עברה, יורדת מההצעה
  const current = state.menu, left = (current?.meals ?? []).filter((meal) => open.includes(meal));
  if (current?.basis !== basis || (!left.length && open.length)) state.menu = build(0);
  else if (left.length < current.meals.length) state.menu = { ...current, meals: left, rows: current.rows.filter(({ meal }) => left.includes(meal)) };
  const menu = state.menu, notice = menu.notice && el("p", { class: "notice", role: "status" }, menu.notice);
  if (!open.length) return page(notice, el("section", { class: "card stack" }, el("p", {}, "אין ארוחה פנויה להציע: הארוחות כבר ביומן, או שהשעה שלהן עברה."), el("a", { class: "btn", href: `#/${dayPath(date)}` }, "ליומן")));

  const draw = (key) => { if (location.hash === here) redraw(key); };
  function change(next, key, undoText) {
    state.menu = { ...menu, notice: "", ...next };
    draw(key);
    if (undoText) offerUndo(undoText, () => { state.menu = menu; draw(key); });
  }
  const setRow = (meal, row) => menu.rows.map((old) => (old.meal === meal ? row : old));
  const pref = (key, text) => el("label", { class: "chip" }, el("input", { type: "checkbox", name: key, checked: prefs[key], "data-key": `pref-${key}`, onchange: ({ target: box }) => { food.setPrefs({ [key]: box.checked }); draw(`pref-${key}`); } }), icon("check", 18), text);

  const rowCard = (row) => {
    const { meal, id, amount } = row, recipe = recipeOf(id), item = itemOf(row);
    const step = (by, name, text) => {
      const next = amount + by, off = next < STEP || next > MOST;
      return el("button", { class: "btn-round edge bg-surface text-action", type: "button", "data-key": `${meal}-${name}`, "aria-label": `${text}: ${recipe.name}`, "aria-disabled": String(off), onclick: () => { if (!off) change({ rows: setRow(meal, { ...row, amount: next }), edited: true }, `${meal}-${name}`); } }, icon(name, 22));
    };
    return el("section", { class: "card stack !gap-2.5", "aria-labelledby": `menu-${meal}` },
      el("h2", { id: `menu-${meal}` }, mealName(meal)),
      el("div", { class: "row !p-0 !bg-none !shadow-none" }, dishThumb(recipe), words(recipe.name, `${recipe.minutes} דקות · ${recipe.kosher}`)),
      el("div", { class: "flex flex-wrap items-center gap-3" }, step(-STEP, "minus", "פחות"), el("span", { class: "font-strong min-w-18 text-center" }, amountText(item)), step(STEP, "plus", "יותר")),
      el("p", { class: "text-small" }, valuesText(item)),
      el("div", { class: "flex flex-wrap gap-x-2" },
        el("a", { class: "btn-text !px-1", href: `#/nutrition/recipes/${id}`, "data-key": id }, "למרכיבים", el("span", { class: "sr-only" }, ` של ${recipe.name}`)),
        el("button", { class: "btn-text !px-1", type: "button", "data-key": `${meal}-swap`, onclick: () => {
          const seen = [...(menu.seen[meal] ?? []), id], next = replaceRow({ target, meals: menu.meals, prefs, rows: menu.rows, meal, used, seen });
          if (next) change({ rows: setRow(meal, next), seen: { ...menu.seen, [meal]: seen }, edited: true }, `${meal}-swap`, "המנה הוחלפה.");
        } }, icon("swap", 22), "החלפה", el("span", { class: "sr-only" }, ` של ${recipe.name}`)),
        el("button", { class: "btn-text !px-1", type: "button", onclick: () => change({ rows: menu.rows.filter((old) => old !== row), edited: true }, "menu-sum", "המנה הוסרה מהתפריט.") }, icon("trash", 22), "הסרה", el("span", { class: "sr-only" }, ` של ${recipe.name}`))));
  };

  let added = false;
  function add() {
    if (added) return; // לחיצה כפולה
    const taken = occupied(food.items(date)), { rows } = menu;
    if (rows.some(({ meal }) => taken.has(meal))) return change({ notice: TAKEN }, "menu-sum");
    added = true;
    const undo = food.save(...rows.map((row) => ({ ...itemOf(row), date, meal: row.meal, status: "planned" }))), back = dayPath(date);
    state.menu = null;
    go(back);
    offerUndo("התפריט נוסף ליומן.", () => { undo(); if (location.hash === `#/${back}`) redraw("menu"); });
  }

  const goal = goalOf(target, menu.meals), sum = sumOf(menu.rows), whole = menu.meals.length === 4;
  return page(notice,
    el("section", { class: "card stack !gap-2", "aria-labelledby": "prefs" }, el("h2", { id: "prefs" }, "מה מתאים לך"),
      el("div", { class: "chips" }, pref("kosher", "כשר לפי המרכיבים"), pref("vegetarian", "צמחוני")), el("p", { class: "hint" }, notCertified)),
    !whole && el("p", { class: "hint" }, `התפריט כולל רק ארוחות פנויות: ${menu.meals.map(mealName).join(", ")}. הגודל שלהן רגיל, ולא תלוי במה שכבר נאכל.`),
    !menu.fits && !menu.edited && el("p", { class: "notice" }, `לא מצאנו שילוב שמגיע ליעד עם עד ${MOST} מנות מכל מתכון. זה הכי קרוב. אפשר להוסיף עוד מאכלים ביומן.`),
    menu.rows.map(rowCard),
    el("section", { class: "card lilac stack !gap-2", "aria-labelledby": "menu-sum" }, el("h2", { id: "menu-sum", tabindex: "-1", "data-key": "menu-sum" }, "סך הכול"),
      el("div", { role: "status", class: "stack !gap-1" }, el("p", { class: "font-strong text-lead" }, `${shown(sum.kcal)} קלוריות. ${difference(sum.kcal, goal.kcal)}`),
        el("p", {}, `חלבון ${Math.round(sum.protein)} מתוך ${Math.round(goal.protein)}\u00a0ג׳`)),
      el("p", { class: "hint" }, whole ? `היעד: ${shown(goal.kcal)} קלוריות. ` : `היעד לארוחות האלה: ${shown(goal.kcal)} קלוריות, החלק שלהן ביעד היומי. `, "היעד הוא הערכה, ולא מדידה."),
      menu.rows.length > 0 && [el("p", { class: "notice" }, el("strong", {}, "התפריט לא בודק אלרגיות."), " כדאי לעבור על המרכיבים של כל מנה."),
        el("button", { class: "btn", type: "button", "data-key": "menu-add", onclick: add }, "להוסיף ליומן"),
        el("p", { class: "hint" }, `${date === todayInIsrael() ? "" : `ליומן של ${dayText(date)}. `}הכול נכנס כמתוכנן, ולא נספר עד שמסמנים שנאכל.`)],
      el("button", { class: "btn btn-outline", type: "button", "data-key": "menu-again", onclick: () => {
        const same = () => JSON.stringify(state.menu.rows) === JSON.stringify(menu.rows);
        for (let i = 1; i <= 6 && (i === 1 || same()); i++) state.menu = build(menu.turn + i); // לא מחזירים את אותה הצעה
        draw("menu-again"); offerUndo("זו הצעה חדשה.", () => { state.menu = menu; draw("menu-again"); }); } }, "הצעה אחרת")));
}
