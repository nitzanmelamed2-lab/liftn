// תזונה: היומן והמים של היום, תפריט יומי, ארוחות שמורות (NUT-09), כתיבה חופשית (NUT-06), מוצרים אישיים ומועדפים (NUT-08), החלפה (NUT-07), מתכונים עם סינון (REC-01 עד REC-08), וחיפוש מאכלים במאגר "צמרת" (NUT-05, NUT-15).
// למי שבלי יעדים: רק מים, מתכונים ומאכלים, והערכים סגורים עד שלוחצים (SAF-02).
import { el, icon } from "../ui/dom.js";
import { numberField, readNumber } from "../ui/form.js";
import { backButton, backTo, facts, go, headline, me, words } from "../ui/parts.js";
import { syncStatus } from "../workouts/screens.js";
import { todayInIsrael } from "../workouts/log.js";
import { foodIndex, loadFoods, foodOf, searchFoods } from "../nutrition/foods.js";
import { GROUPS, KOSHER, ideas, isEmpty, labels, matching, mealAt, notKosher, ways } from "../nutrition/recipe-filter.js";
import { GRAM, amountProblem, fromFood, fromRecipe, mealNow, mealOfRecipe } from "../nutrition/diary.js";
import { MINE } from "../nutrition/own.js";
import { pictureOf } from "../nutrition/pictures.js";
import { recipeOf } from "../nutrition/recipes.js";
import { addForm, careful, dayCard, dayNav, dayPath, itemScreen, mealList, openDay, otherDay, targetOffer, valuesText, waterCard } from "./diary.js";
import { MEALS_PATH, NEW, draftOf, mealEditor, mealScreen, mealsScreen, partForm } from "./meals.js";
import { prepare, search } from "../nutrition/search.js";
import { menuPath, menuScreen } from "./menu.js";
import { NEW_OWN, OWN_PATH, favoriteButton, ownEditor, ownList, ownRow, ownScreen } from "./own.js";
import { swapScreen } from "./swap.js";
import { PHOTO_PATH, forgetPhoto, photoScreen } from "./photo.js";
import { WRITE_PATH, writeScreen } from "./write.js";
import { targetScreen } from "./target.js";

const HOME = "nutrition", RECIPES = "nutrition/recipes", FOODS = "nutrition/foods", PAGE = 30;
const ICONS = { בוקר: "coffee", צהריים: "bowl-food", ערב: "cooking-pot", נשנוש: "carrot", קינוח: "cookie", תוספת: "leaf" };
const NOT_CERTIFIED = "הכשרות לפי המרכיבים בלבד. זו לא תעודת כשרות.";

// menu, draft, into: התפריט המוצע, והארוחה השמורה שעורכים (menu.js, meals.js).
// write, ownName: הכתיבה החופשית שבודקים, ושם שהוקלד בחיפוש ומתאים למוצר חדש.
// photo: צילום ארוחה שבאמצע (photo.js). התמונה עצמה נמחקת ביציאה מהמסך.
// date, meal: לאן מוסיפים. ריק: היום, והארוחה לפי השעה. הסינון והחיפוש נשארים כשחוזרים ממתכון או ממאכל, ונמחקים ביציאה מהחשבון
const fresh = () => ({ filter: {}, open: false, query: "", limit: PAGE, date: null, meal: null, from: HOME, menu: null, draft: null, into: null, write: null, photo: null, ownName: "" });
let state = fresh();
export function forgetNutrition() { forgetPhoto(state); state = fresh(); }

// ---- חלקים משותפים ----
const top = (...content) => el("div", { class: "topbar" }, ...content, me());
const thumb = (name, tone = 0) => el("span", { class: "thumb", "data-tone": tone % 3 }, icon(name, 30));
const out = (href, ...content) => el("a", { href, target: "_blank", rel: "noopener" }, ...content, el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)"));
// תמונה אם יש, ואייקון אם אין או אם היא לא נטענה. loading לפני src, אחרת חלק מהדפדפנים טוענים את כולן מיד
function dishThumb(recipe, tone) {
  const box = thumb(ICONS[recipe.meal], tone), src = pictureOf(recipe.id, "small");
  if (src) {
    const drawn = box.firstChild, image = el("img", { loading: "lazy", decoding: "async", src, alt: "", width: 62, height: 62 });
    image.addEventListener("error", () => image.replaceWith(drawn));
    drawn.replaceWith(image);
  }
  return box;
}
function dishPicture(recipe) {
  const src = pictureOf(recipe.id);
  if (!src) return null;
  const figure = el("figure", { class: "stack !gap-1.5" }, el("img", { class: "block w-full max-w-[501px] aspect-[4/3] object-cover rounded-card shadow-card", src, alt: "", width: 800, height: 600 }), el("figcaption", { class: "hint" }, "תמונת המחשה שנוצרה ב-AI"));
  figure.firstChild.addEventListener("error", () => figure.replaceWith(thumb(ICONS[recipe.meal])));
  return figure;
}
const minutes = (n) => `${n} דקות`;
const recipeRow = (recipe, i) => el("li", {}, el("a", { class: "row", href: `#/${RECIPES}/${recipe.id}`, "data-key": recipe.id }, dishThumb(recipe, i), words(recipe.name, `${minutes(recipe.minutes)} · ${recipe.kosher}`), go()));

const VALUES = [["kcal", "קלוריות", ""], ["protein", "חלבון", " ג׳"], ["carbs", "פחמימות", " ג׳"], ["fat", "שומן", " ג׳"], ["fiber", "סיבים תזונתיים", " ג׳"]];
const valueList = (values) => el("dl", { class: "stack !gap-1.5" }, VALUES.map(([key, name, unit]) => el("div", { class: "flex justify-between gap-4" }, el("dt", {}, name), el("dd", { class: "font-strong" }, typeof values[key] === "number" ? `${values[key]}${unit}` : "אין נתון"))));
// title: כותרת החלק. למי שבלי יעדים הוא נפתח רק בלחיצה
function valuesCard(profile, title, ...content) {
  if (!careful(profile)) return el("section", { class: "card stack !gap-2.5", "aria-labelledby": "values" }, el("h2", { id: "values" }, title), ...content);
  return el("details", { class: "more" }, el("summary", { class: "line" }, el("span", { class: "font-strong" }, "להצגת הערכים התזונתיים"), el("span", { class: "turns" }, icon("caret-down", 18))),
    el("div", { class: "inside" }, el("h2", {}, title), ...content));
}

// ---- הלשונית ----
const toHome = () => backTo(`#/${dayPath(state.date ?? todayInIsrael())}`, "לתזונה");
const frameWith = (link) => (title, ...content) => el("main", { class: "page with-nav" }, top(link()), el("h1", { tabindex: "-1" }, title), ...content);
const plainFrame = frameWith(toHome), mealsFrame = frameWith(() => backTo(`#/${MEALS_PATH}`, "לארוחות השמורות"));
// ברשימות: חזרה ליומן, או לארוחה שבונים
const plainFrameTo = (path) => frameWith(() => (path === FOODS ? backTo(`#/${FOODS}`, "חזרה לחיפוש") : path ? backTo(`#/${path}`, "למוצרים שלי") : listBack()));
const listBack = () => (state.into ? backTo(`#/${state.into}`, "לארוחה השמורה") : toHome());
const kit = (frame) => ({ frame, dishThumb, state, notCertified: NOT_CERTIFIED, addingTo, foodsNotLoaded: notLoaded });
function home(context, date) {
  const { profile, food } = context, isToday = date === todayInIsrael(), full = !careful(profile);
  const addTo = (meal) => { state.meal = meal; for (const open of [state.write, state.photo]) if (open) open.meal = meal; context.go(FOODS); };
  const saveMeal = (key) => { state.draft = draftOf(food.items(date).filter((item) => item.meal === key)); context.go(NEW); };
  const meal = mealAt(new Date().getHours());
  const link = (href, name, title, line, tone, key = href) => el("li", {}, el("a", { class: "row", href: `#/${href}`, "data-key": key }, thumb(name, tone), words(title, line), go()));
  return el("main", { class: "page with-nav" }, headline("תזונה"),
    full && [dayNav(date), otherDay(date), isToday && targetOffer(context), el("div", { class: "duo" }, dayCard(context, date), waterCard(context, { settings: true, date }))],
    !full && waterCard(context, { settings: true }),
    syncStatus(food),
    profile.partial && el("p", { class: "notice" }, "כדי לפתוח את יומן האכילה צריך חיבור לאינטרנט. מים אפשר לרשום גם עכשיו."),
    // לפני הארוחות, כדי שלא יהיו מתחת לכל מה שנרשם
    full && el("ul", { class: "stack !gap-3 wide-2" }, date >= todayInIsrael() && link(menuPath(date), "list-checks", "תפריט יומי", "הצעה לפי היעד, מהמתכונים", 0, "menu"), link(MEALS_PATH, "stack", "ארוחות שמורות", "ארוחות שחוזרים אליהן", 1), link(PHOTO_PATH, "camera", "צילום ארוחה", "מצלמים, בודקים ומוסיפים", 0), link(WRITE_PATH, "pencil-simple", "כתיבה חופשית", "כותבים מה אכלת, ומאשרים", 2)),
    full && mealList(context, date, addTo, saveMeal),
    el("ul", { class: "stack !gap-3 wide-2" }, link(FOODS, "magnifying-glass", "חיפוש מאכל", "ערכים ממאגר משרד הבריאות", 1), link(RECIPES, "book-open", "מתכונים", "102 מתכונים, עם סינון", 2)),
    isToday && el("section", { class: "part", "aria-labelledby": "ideas" }, el("h2", { id: "ideas" }, meal === "נשנוש" ? "רעיונות לנשנוש" : `רעיונות לארוחת ${meal}`), el("ul", { class: "stack !gap-3 wide-2" }, ideas(meal, todayInIsrael()).map(recipeRow))));
}

// ---- מתכונים ----
function recipeList() {
  const mine = state, list = el("ul", { class: "stack !gap-3 wide-2" }), nothing = el("div", { class: "stack" });
  const found = el("p", { class: "font-strong", role: "status" }), chosen = el("p", { class: "hint" });
  const clear = el("button", { class: "btn-text !px-0", type: "button", "data-key": "clear", onclick: () => { mine.filter = {}; update(); box.querySelector("summary").focus(); } }, "ניקוי הסינון");
  const group = ([key, name, options]) => el("fieldset", { class: "field" }, el("legend", { class: "group-label mb-1.5" }, name),
    el("div", { class: "chips" }, options.map((option) => el("label", { class: "chip" }, el("input", { type: "checkbox", name: key, value: option, "data-key": `${key}-${option}` }), icon("check", 18), option))),
    key === "kosher" && el("p", { class: "hint" }, NOT_CERTIFIED));
  const form = el("form", { class: "inside !gap-4", onsubmit: (event) => event.preventDefault(), onchange: ({ target }) => { mine.filter = { ...mine.filter, [target.name]: [...form.querySelectorAll(`[name=${target.name}]:checked`)].map((x) => x.value) }; update(); } }, GROUPS.map(group));
  const box = el("details", { class: "more", open: mine.open, ontoggle: () => { mine.open = box.open; } },
    el("summary", { class: "line", "data-key": "filter" }, el("span", { class: "flex items-center gap-2 font-strong" }, el("span", { class: "text-action" }, icon("funnel", 24)), "סינון"), el("span", { class: "turns" }, icon("caret-down", 18))), form);

  function update() {
    const { filter } = mine, recipes = matching(filter), less = recipes.length ? [] : ways(filter);
    for (const input of form.elements) if (input.type === "checkbox") input.checked = Boolean(filter[input.name]?.includes(input.value));
    found.textContent = recipes.length === 0 ? "אין מתכון שמתאים לכל הסינון" : recipes.length === 1 ? "מתכון אחד" : `${recipes.length} מתכונים`;
    chosen.textContent = isEmpty(filter) ? "" : `מסומן: ${labels(filter).join(", ")}${filter.kosher?.includes(KOSHER) ? `. ${NOT_CERTIFIED}` : ""}`;
    chosen.hidden = clear.hidden = isEmpty(filter);
    list.replaceChildren(...recipes.map(recipeRow));
    nothing.replaceChildren(...(recipes.length ? [] : [el("p", {}, less.length ? "אפשר להוריד סינון אחד:" : "אפשר לנקות את הסינון ולהתחיל מחדש."),
      ...less.map(({ key, name, count }) => el("button", { class: "btn btn-outline", type: "button", onclick: () => { mine.filter = { ...mine.filter, [key]: [] }; update(); box.querySelector("summary").focus(); } }, `בלי סינון לפי ${name} (${count})`))]));
    nothing.hidden = recipes.length > 0;
    list.hidden = !recipes.length;
  }
  update();
  return el("main", { class: "page with-nav" }, top(listBack()), el("h1", { tabindex: "-1" }, "מתכונים"), box,
    el("div", { class: "flex flex-wrap items-center justify-between gap-x-4" }, found, clear), chosen, nothing, list);
}

// שלושתם בשורה אחת, ובגופן גדול אחד מתחת לשני
function recipeFacts(recipe) {
  const list = facts([["timer", minutes(recipe.minutes), "זמן"], ["users", recipe.servings === 1 ? "מנה אחת" : `${recipe.servings} מנות`, "כמות"], ["fork-knife", recipe.kosher, "לפי המרכיבים"]]);
  list.classList.add("in-row");
  return list;
}

// הקרדיט של NHLBI מילה במילה. ערכים שחישבנו לא מיוחסים אליהם
const credit = (recipe) => el("section", { class: "card stack !gap-1.5", "aria-labelledby": "source" }, el("h2", { id: "source" }, "מקור"),
  recipe.source === "LiftN" ? el("p", {}, "מתכון של LiftN.") : [
    el("p", { lang: "en", dir: "ltr", class: "text-start" }, recipe.credit),
    el("p", {}, recipe.translated, "."),
    el("p", { class: "wrap-anywhere" }, "השם המקורי: ", el("bdi", { lang: "en" }, recipe.originalName)),
    el("p", {}, out(recipe.sourceUrl, "לספר המקורי באתר של NHLBI"), `, עמוד ${recipe.sourcePage}`)]);

// UX-03: המסך של יום אחר. "להיום" משאיר את המסך, ומוסיף להיום
const addingTo = ({ draw }) => { const date = state.date ?? todayInIsrael(); return { date, note: otherDay(date, () => { state.date = null; draw(); }) }; };
function recipeAdd(context, recipe) {
  const { date } = addingTo(context), result = el("p", { class: "font-strong", role: "status" }), item = fromRecipe(recipe);
  const show = () => { const amount = readNumber(form, "amount"); result.textContent = amountProblem(amount, item.per) ? "" : valuesText({ ...item, amount }); };
  const parts = { make: () => item, readAmount: (node) => readNumber(node, "amount"), fields: [numberField({ name: "amount", icon: "users", label: "כמה מנות", value: 1, min: 0, oninput: () => show() }), result] };
  const form = state.into ? partForm(context, kit(), parts) : addForm(context, { date, meal: state.meal ?? mealOfRecipe(recipe, new Date().getHours()), ...parts });
  show();
  return el("section", { class: "card stack", "aria-labelledby": "add" }, el("h2", { id: "add" }, state.into ? "הוספה לארוחה השמורה" : "הוספה ליומן"), form);
}

function recipePage(context, id) {
  const { profile, back } = context;
  const recipe = recipeOf(id);
  if (!recipe) return null;
  const adapted = recipe.source === "NHLBI" && !recipe.nutritionEstimated && recipe.translated.includes("הותאם"), warning = notKosher(recipe);
  return el("main", { class: "page with-nav" }, top(backButton("חזרה", () => back(state.from === RECIPES ? RECIPES : state.from, id))),
    !careful(profile) && !state.into && addingTo(context).note,
    dishPicture(recipe) ?? thumb(ICONS[recipe.meal]),
    el("h1", { tabindex: "-1" }, recipe.name),
    el("p", { class: "hint" }, [recipe.meal, ...recipe.styles].join(" · ")),
    !careful(profile) && favoriteButton(context, `recipe:${id}`),
    recipeFacts(recipe),
    warning && el("p", { class: "notice" }, warning),
    el("p", { class: "hint" }, NOT_CERTIFIED),
    el("section", { class: "card stack !gap-2", "aria-labelledby": "ingredients" }, el("h2", { id: "ingredients" }, "מרכיבים"), el("ul", { class: "list-disc ps-5 stack !gap-1" }, recipe.ingredients.map((x) => el("li", {}, x)))),
    el("section", { class: "card stack !gap-2", "aria-labelledby": "steps" }, el("h2", { id: "steps" }, "הכנה"), el("ol", { class: "list-decimal ps-5 stack !gap-1.5" }, recipe.steps.map((x) => el("li", {}, x)))),
    recipe.tips && el("section", { class: "card lilac stack !gap-2", "aria-labelledby": "tips" }, el("h2", { id: "tips" }, "אפשר גם"), el("ul", { class: "list-disc ps-5 stack !gap-1" }, recipe.tips.map((x) => el("li", {}, x)))),
    valuesCard(profile, "ערכים למנה", recipe.nutritionEstimated && el("p", { class: "font-strong" }, "ערכים משוערים"), valueList(recipe.perServing),
      el("p", { class: "hint" }, `מקור הערכים: ${recipe.nutritionSource}${adapted ? ", לפי המתכון המקורי" : ""}`)),
    !careful(profile) && recipeAdd(context, recipe),
    credit(recipe));
}

// ---- מאכלים ----
const SOURCE = "מקור: מאגר התזונה, משרד הבריאות, data.gov.il";
const notLoaded = (retry) => el("div", { class: "alert stack", role: "alert" }, el("p", {}, "מאגר המאכלים לא נטען. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."), el("button", { class: "btn btn-light", type: "button", onclick: retry }, "ניסיון נוסף"));

const FEW = 8;
function foodList({ profile, food: diary }) {
  state.from = FOODS;
  const full = !careful(profile), own = full ? prepare(diary.ownFoods()) : [];
  const mine = state, status = el("p", { class: "font-strong", role: "status" }), place = el("div", { class: "stack" });
  const input = el("input", { class: "input", id: "food", type: "text", inputmode: "search", autocomplete: "off", enterkeyhint: "search", maxlength: 60, value: mine.query, "data-key": "food", "aria-describedby": "food-hint", oninput: () => { mine.query = input.value; mine.limit = PAGE; update(); } });
  const row = (food, i) => el("li", {}, el("a", { class: "row plain", href: `#/${FOODS}/${food.code}`, "data-key": food.code }, words(food.name), go()));
  let ready = false;
  // לפני שמקלידים: מועדפים ואחרונים (NUT-08)
  const PATHS = { food: FOODS, recipe: RECIPES, own: OWN_PATH }, KINDS = { food: "", recipe: "מתכון", own: MINE };
  function known(id, name) {
    const [kind, ref] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    const text = kind === "food" ? foodOf(ref)?.name ?? name : kind === "recipe" ? recipeOf(ref)?.name : diary.ownFood(ref)?.name;
    return text && PATHS[kind] && ((group) => el("li", {}, el("a", { class: "row plain", href: `#/${PATHS[kind]}/${ref}`, "data-key": group === "favorites" ? ref : `${group}-${ref}` }, words(text, KINDS[kind]), go())));
  }
  function before() {
    const stars = diary.favorites(), group = (key, title, list) => { const rows = list.map((make) => make && make(key)).filter(Boolean); return rows.length > 0 && el("section", { class: "part", "aria-labelledby": key }, el("h2", { id: key }, title), el("ul", { class: "stack !gap-2.5 wide-2" }, rows)); };
    return [group("favorites", "מועדפים", [...stars].reverse().map((id) => known(id))), group("recent", "אחרונים", diary.recent(FEW + stars.length).filter(({ id }) => !stars.includes(id)).slice(0, FEW).map(({ id, name }) => known(id, name)))].filter(Boolean);
  }
  function update() {
    if (full && mine.query.trim().length < 2) { status.textContent = ready ? "" : status.textContent; return place.replaceChildren(...before()); }
    if (!ready) return;
    const typed = mine.query.trim(), ownFound = search(own, typed), mineFirst = ownFound.close ? [] : ownFound.foods;
    const { foods, close } = searchFoods(mine.query), shown = foods.slice(0, mine.limit);
    status.textContent = typed.length < 2 ? "" : mineFirst.length && (close || !foods.length) ? "" : !foods.length ? "לא נמצא מאכל כזה. אפשר לנסות מילה אחת, או שם אחר." : close ? "לא נמצאה התאמה מדויקת. אולי התכוונת:" : foods.length === 1 ? "מאכל אחד" : `${foods.length} מאכלים`;
    place.replaceChildren(...(mineFirst.length ? [el("section", { class: "part", "aria-labelledby": "mine" }, el("h2", { id: "mine" }, "המוצרים שלי"), el("ul", { class: "stack !gap-2.5 wide-2" }, mineFirst.map(ownRow)))] : []), ...(shown.length && !(mineFirst.length && close) ? [el("ul", { class: "stack !gap-2.5 wide-2" }, shown.map(row))] : []),
      ...(foods.length > shown.length ? [el("button", { class: "btn btn-outline", type: "button", onclick: () => { const first = mine.limit; mine.limit += PAGE; update(); place.querySelectorAll("li > a")[mineFirst.length + first].focus(); } }, "להציג עוד")] : []),
      ...(full && typed.length >= 2 && (close || !foods.length) ? [el("a", { class: "btn btn-outline", href: `#/${NEW_OWN}`, onclick: () => { state.ownName = typed; } }, "ליצור מוצר אישי")] : []));
  }
  function load() {
    status.textContent = "טוענים את מאגר המאכלים…"; place.replaceChildren(); update();
    return loadFoods().then(() => { ready = true; update(); }, () => { status.textContent = ""; place.replaceChildren(notLoaded(() => { input.focus(); load(); })); });
  }
  if (foodIndex()) { ready = true; update(); } else load();
  return el("main", { class: "page with-nav" }, top(listBack()), el("h1", { tabindex: "-1" }, "חיפוש מאכל"),
    el("form", { role: "search", class: "field", onsubmit: (event) => { event.preventDefault(); input.blur(); } }, el("label", { for: "food" }, "שם המאכל"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("magnifying-glass", 24)), input), el("p", { class: "hint", id: "food-hint" }, "למשל: עגבנייה, לחם מלא, יוגורט")),
    status, place,
    full && el("div", { class: "stack !gap-2.5 wide-2" }, el("a", { class: "btn btn-outline", href: `#/${OWN_PATH}`, "data-key": "own" }, icon("cookie", 22), "המוצרים שלי"), !state.into && el("a", { class: "btn btn-outline", href: `#/${WRITE_PATH}`, "data-key": "write" }, icon("pencil-simple", 22), "כתיבה חופשית")),
    el("p", { class: "hint" }, SOURCE));
}

const round = (n) => Math.round(n * 10) / 10;
function foodPage(context, code) {
  const { profile, back, draw } = context;
  const frame = (title, ...content) => el("main", { class: "page with-nav" }, top(backButton("חזרה לחיפוש", () => back(FOODS, code))), el("h1", { tabindex: "-1" }, title), ...content);
  const food = foodOf(code);
  if (food === undefined) {
    const here = location.hash, place = el("div", { class: "stack" }), redraw = () => { if (location.hash === here) draw(); };
    const load = () => { place.replaceChildren(el("p", { role: "status" }, "טוענים את מאגר המאכלים…")); loadFoods().then(redraw, () => place.replaceChildren(notLoaded(load))); };
    load();
    return frame("מאכל", place);
  }
  if (!food) return null;
  const result = el("div", { class: "stack !gap-2", role: "status" }), amount = numberField({ name: "amount", icon: "scales", label: "כמות", value: 100, min: 0, oninput: () => show() });
  const input = amount.querySelector("input"), unitOf = () => food.units[select.value];
  const select = el("select", { class: "input", id: "unit", onchange: () => { input.value = unitOf() ? 1 : 100; show(); } }, el("option", { value: "" }, GRAM), food.units.map(([name, grams], i) => el("option", { value: i }, `${name} (${round(grams)} גרם)`)));
  const read = () => (input.validity.badInput || input.value.trim() === "" ? undefined : Number(input.value));
  function show() {
    const unit = unitOf(), n = read(), asIs = !unit && n === 100, item = fromFood(food, unit);
    if (amountProblem(n, item.per)) return result.replaceChildren(el("p", { class: "hint" }, "הערכים יופיעו אחרי הזנת כמות."));
    const by = n * (unit ? unit[1] : 1) / 100;
    const values = asIs ? food : Object.fromEntries(VALUES.map(([key]) => [key, typeof food[key] === "number" ? (key === "kcal" ? Math.round(food[key] * by) : round(food[key] * by)) : null]));
    result.replaceChildren(valueList(values), el("p", { class: "hint" }, asIs ? "הערכים כמו שהם במאגר, ל-100 גרם." : unit ? "חישוב שלנו, לפי משקל היחידה במאגר." : "חישוב שלנו, לפי הערכים ל-100 גרם."));
  }
  const pick = [amount, el("div", { class: "field" }, el("label", { for: "unit" }, "יחידה"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("bowl-food", 24)), select, icon("caret-down", 18)))];
  show();
  const parts = { make: () => fromFood(food, unitOf()), readAmount: read, fields: [...pick, result] };
  const { date, note } = addingTo(context), full = !careful(profile);
  return frame(food.name, full && !state.into && note, full && favoriteButton(context, `food:${code}`),
    full ? el("section", { class: "card stack", "aria-labelledby": "values" }, el("h2", { id: "values" }, "ערכים תזונתיים"),
      state.into ? partForm(context, kit(), parts) : addForm(context, { date, meal: state.meal ?? mealNow(new Date().getHours()), ...parts }))
      : valuesCard(profile, "ערכים תזונתיים", ...pick, result),
    el("section", { class: "card stack !gap-1.5", "aria-label": "מקור הנתונים" }, el("p", {}, SOURCE), el("p", {}, el("a", { href: "credits.html#foods" }, "על המאגר ותנאי השימוש"))));
}

// path: מה שאחרי nutrition/ בכתובת. null: אין מסך כזה
export function nutritionScreen(context, [section, id, ...rest]) {
  const full = !careful(context.profile);
  if (section === "meals" && full) {
    if (!id) return mealsScreen(context, kit(plainFrame));
    if (id === "new" && !rest.length) return mealEditor(context, kit(mealsFrame));
    return rest.length === 0 ? mealScreen(context, kit(mealsFrame), id) : rest.length === 1 && rest[0] === "edit" ? mealEditor(context, kit(mealsFrame), id) : null;
  }
  if (section === "own" && full) {
    const mine = kit((title, ...content) => plainFrameTo(state.from === FOODS && id !== undefined ? FOODS : id ? OWN_PATH : null)(title, ...content));
    if (!id) return ownList(context, mine);
    if (id === "new" && !rest.length) return ownEditor(context, mine);
    return rest.length === 0 ? ownScreen(context, mine, id) : rest.length === 1 && rest[0] === "edit" ? ownEditor(context, mine, id) : null;
  }
  if (section === "item" && full && id && rest.length === 1 && rest[0] === "swap") return swapScreen(context, kit(frameWith(() => backTo(`#/nutrition/item/${id}`, "למאכל ביומן"))), id);
  if (rest.length) return null;
  if (section === "write" && full && !id) { state.into = null; return writeScreen(context, { ...kit(plainFrame), draw: context.draw }); }
  if (section === "photo" && full && !id) { state.into = null; return photoScreen(context, { ...kit(plainFrame), draw: context.draw }); }
  if (!section || (section === "day" && full && id && openDay(id) && id !== todayInIsrael())) {
    state.from = section ? `${HOME}/day/${id}` : HOME; state.date = id ?? null; state.meal = null; state.draft = state.into = null; state.ownName = "";
    return home(context, id ?? todayInIsrael());
  }
  if (section === "menu" && full && (!id || (openDay(id) && id > todayInIsrael()))) {
    const date = id ?? todayInIsrael();
    state.from = menuPath(date); state.date = id ?? null; state.meal = null; state.into = null;
    return menuScreen(context, kit(plainFrame), date);
  }
  if (section === "recipes") { if (!id) { state.from = RECIPES; return recipeList(); } return recipePage(context, id); }
  if (section === "foods") return id ? foodPage(context, id) : foodList(context);
  if (section === "target" && full && !id) return targetScreen(plainFrame, context);
  if (section === "item" && full && id) return itemScreen(plainFrame, context, id);
  return null;
}
