// תזונה: מתכונים עם סינון (REC-01 עד REC-08), וחיפוש מאכלים במאגר "צמרת" (NUT-05, NUT-15).
// אין כאן יעד או סיכום קלוריות. למי שבלי יעדים הערכים סגורים עד שלוחצים (SAF-02).
import { el, icon } from "../ui/dom.js";
import { backButton, backTo, facts, go, headline, me, words } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { loadFoods, foodOf, searchFoods } from "../nutrition/foods.js";
import { GROUPS, KOSHER, ideas, isEmpty, labels, matching, mealAt, notKosher, ways } from "../nutrition/recipe-filter.js";
import { pictureOf } from "../nutrition/pictures.js";
import { recipeOf } from "../nutrition/recipes.js";

const HOME = "nutrition", RECIPES = "nutrition/recipes", FOODS = "nutrition/foods", PAGE = 30;
const ICONS = { בוקר: "coffee", צהריים: "bowl-food", ערב: "cooking-pot", נשנוש: "carrot", קינוח: "cookie", תוספת: "leaf" };
const NOT_CERTIFIED = "הכשרות לפי המרכיבים בלבד. זו לא תעודת כשרות.";

// הסינון והחיפוש נשארים כשחוזרים ממתכון או ממאכל, ונמחקים ביציאה מהחשבון
const fresh = () => ({ filter: {}, open: false, query: "", limit: PAGE });
let state = fresh();
export function forgetNutrition() { state = fresh(); }

// ---- חלקים משותפים ----
// התשובות לא ידועות (פרופיל חלקי): מתנהגים כמו "ללא יעדים"
const careful = (profile) => Boolean(profile.partial || profile.noTargets !== false);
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
function home() {
  const meal = mealAt(new Date().getHours());
  const link = (href, name, title, line, tone) => el("li", {}, el("a", { class: "row", href: `#/${href}`, "data-key": href }, thumb(name, tone), words(title, line), go()));
  return el("main", { class: "page with-nav" }, headline("תזונה"),
    el("ul", { class: "stack !gap-3 wide-2" }, link(FOODS, "magnifying-glass", "חיפוש מאכל", "ערכים ממאגר משרד הבריאות", 1), link(RECIPES, "book-open", "מתכונים", "102 מתכונים, עם סינון", 2)),
    el("section", { class: "part", "aria-labelledby": "ideas" }, el("h2", { id: "ideas" }, meal === "נשנוש" ? "רעיונות לנשנוש" : `רעיונות לארוחת ${meal}`), el("ul", { class: "stack !gap-3 wide-2" }, ideas(meal, todayInIsrael()).map(recipeRow))),
    el("p", { class: "hint" }, "יומן אכילה, תפריט יומי וצילום ארוחה עוד לא נבנו."));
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
  return el("main", { class: "page with-nav" }, top(backTo(`#/${HOME}`, "לתזונה")), el("h1", { tabindex: "-1" }, "מתכונים"), box,
    el("div", { class: "flex flex-wrap items-center justify-between gap-x-4" }, found, clear), chosen, nothing, list);
}

// הקרדיט של NHLBI מילה במילה. ערכים שחישבנו לא מיוחסים אליהם
const credit = (recipe) => el("section", { class: "card stack !gap-1.5", "aria-labelledby": "source" }, el("h2", { id: "source" }, "מקור"),
  recipe.source === "LiftN" ? el("p", {}, "מתכון של LiftN.") : [
    el("p", { lang: "en", dir: "ltr", class: "text-start" }, recipe.credit),
    el("p", {}, recipe.translated, "."),
    el("p", { class: "wrap-anywhere" }, "השם המקורי: ", el("bdi", { lang: "en" }, recipe.originalName)),
    el("p", {}, out(recipe.sourceUrl, "לספר המקורי באתר של NHLBI"), `, עמוד ${recipe.sourcePage}`)]);

function recipePage({ profile, back }, id) {
  const recipe = recipeOf(id);
  if (!recipe) return null;
  const adapted = recipe.source === "NHLBI" && !recipe.nutritionEstimated && recipe.translated.includes("הותאם"), warning = notKosher(recipe);
  return el("main", { class: "page with-nav" }, top(backButton("חזרה", () => back(state.from === HOME ? HOME : RECIPES, id))),
    dishPicture(recipe) ?? thumb(ICONS[recipe.meal]),
    el("h1", { tabindex: "-1" }, recipe.name),
    el("p", { class: "hint" }, [recipe.meal, ...recipe.styles].join(" · ")),
    facts([["timer", minutes(recipe.minutes), "זמן"], ["users", recipe.servings === 1 ? "מנה אחת" : `${recipe.servings} מנות`, "כמות"], ["fork-knife", recipe.kosher, "לפי המרכיבים"]]),
    warning && el("p", { class: "notice" }, warning),
    el("p", { class: "hint" }, NOT_CERTIFIED),
    el("section", { class: "card stack !gap-2", "aria-labelledby": "ingredients" }, el("h2", { id: "ingredients" }, "מרכיבים"), el("ul", { class: "list-disc ps-5 stack !gap-1" }, recipe.ingredients.map((x) => el("li", {}, x)))),
    el("section", { class: "card stack !gap-2", "aria-labelledby": "steps" }, el("h2", { id: "steps" }, "הכנה"), el("ol", { class: "list-decimal ps-5 stack !gap-1.5" }, recipe.steps.map((x) => el("li", {}, x)))),
    recipe.tips && el("section", { class: "card lilac stack !gap-2", "aria-labelledby": "tips" }, el("h2", { id: "tips" }, "אפשר גם"), el("ul", { class: "list-disc ps-5 stack !gap-1" }, recipe.tips.map((x) => el("li", {}, x)))),
    valuesCard(profile, "ערכים למנה", recipe.nutritionEstimated && el("p", { class: "font-strong" }, "ערכים משוערים"), valueList(recipe.perServing),
      el("p", { class: "hint" }, `מקור הערכים: ${recipe.nutritionSource}${adapted ? ", לפי המתכון המקורי" : ""}`)),
    credit(recipe));
}

// ---- מאכלים ----
const SOURCE = "מקור: מאגר התזונה, משרד הבריאות, data.gov.il";
const notLoaded = (retry) => el("div", { class: "alert stack", role: "alert" }, el("p", {}, "מאגר המאכלים לא נטען. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."), el("button", { class: "btn btn-light", type: "button", onclick: retry }, "ניסיון נוסף"));

function foodList() {
  const mine = state, status = el("p", { class: "font-strong", role: "status" }), place = el("div", { class: "stack" });
  const input = el("input", { class: "input", id: "food", type: "text", inputmode: "search", autocomplete: "off", enterkeyhint: "search", maxlength: 60, value: mine.query, "data-key": "food", "aria-describedby": "food-hint", oninput: () => { mine.query = input.value; mine.limit = PAGE; update(); } });
  const row = (food, i) => el("li", {}, el("a", { class: "row plain", href: `#/${FOODS}/${food.code}`, "data-key": food.code }, words(food.name), go()));
  let ready = false;
  function update() {
    if (!ready) return;
    const { foods, close } = searchFoods(mine.query), shown = foods.slice(0, mine.limit);
    status.textContent = mine.query.trim().length < 2 ? "" : !foods.length ? "לא נמצא מאכל כזה. אפשר לנסות מילה אחת, או שם אחר." : close ? "לא נמצאה התאמה מדויקת. אולי התכוונת:" : foods.length === 1 ? "מאכל אחד" : `${foods.length} מאכלים`;
    place.replaceChildren(...(shown.length ? [el("ul", { class: "stack !gap-2.5 wide-2" }, shown.map(row))] : []),
      ...(foods.length > shown.length ? [el("button", { class: "btn btn-outline", type: "button", onclick: () => { const first = mine.limit; mine.limit += PAGE; update(); place.querySelectorAll("li > a")[first].focus(); } }, "להציג עוד")] : []));
  }
  function load() {
    status.textContent = "טוענים את מאגר המאכלים…"; place.replaceChildren();
    return loadFoods().then(() => { ready = true; update(); }, () => { status.textContent = ""; place.replaceChildren(notLoaded(() => { input.focus(); load(); })); });
  }
  load();
  return el("main", { class: "page with-nav" }, top(backTo(`#/${HOME}`, "לתזונה")), el("h1", { tabindex: "-1" }, "חיפוש מאכל"),
    el("form", { role: "search", class: "field", onsubmit: (event) => { event.preventDefault(); input.blur(); } }, el("label", { for: "food" }, "שם המאכל"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("magnifying-glass", 24)), input), el("p", { class: "hint", id: "food-hint" }, "למשל: עגבנייה, לחם מלא, יוגורט")),
    status, place, el("p", { class: "hint" }, SOURCE));
}

const round = (n) => Math.round(n * 10) / 10;
function foodPage({ profile, back, draw }, code) {
  const frame = (title, ...content) => el("main", { class: "page with-nav" }, top(backButton("חזרה לחיפוש", () => back(FOODS, code))), el("h1", { tabindex: "-1" }, title), ...content);
  const food = foodOf(code);
  if (food === undefined) {
    const here = location.hash, place = el("div", { class: "stack" }), redraw = () => { if (location.hash === here) draw(); };
    const load = () => { place.replaceChildren(el("p", { role: "status" }, "טוענים את מאגר המאכלים…")); loadFoods().then(redraw, () => place.replaceChildren(notLoaded(load))); };
    load();
    return frame("מאכל", place);
  }
  if (!food) return null;
  const result = el("div", { class: "stack !gap-2", role: "status" });
  const select = el("select", { class: "input", id: "unit", onchange: () => pick() }, el("option", { value: "" }, "100 גרם"), food.units.map(([name, grams], i) => el("option", { value: i }, `${name} (${round(grams)} גרם)`)));
  function pick() {
    const unit = food.units[select.value];
    const values = unit ? Object.fromEntries(VALUES.map(([key]) => [key, typeof food[key] === "number" ? (key === "kcal" ? Math.round(food[key] * unit[1] / 100) : round(food[key] * unit[1] / 100)) : null])) : food;
    result.replaceChildren(valueList(values), el("p", { class: "hint" }, unit ? "חישוב שלנו, לפי משקל היחידה במאגר." : "הערכים כמו שהם במאגר, ל-100 גרם."));
  }
  pick();
  return frame(food.name,
    valuesCard(profile, "ערכים תזונתיים", food.units.length > 0 && el("div", { class: "field" }, el("label", { for: "unit" }, "כמות"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("scales", 24)), select, icon("caret-down", 18))), result),
    el("section", { class: "card stack !gap-1.5", "aria-label": "מקור הנתונים" }, el("p", {}, SOURCE), el("p", {}, el("a", { href: "credits.html#foods" }, "על המאגר ותנאי השימוש"))));
}

// path: מה שאחרי nutrition/ בכתובת. null: אין מסך כזה
export function nutritionScreen(context, [section, id, ...rest]) {
  if (rest.length) return null;
  if (!section) { state.from = HOME; return home(); }
  if (section === "recipes") { if (!id) { state.from = RECIPES; return recipeList(); } return recipePage(context, id); }
  if (section === "foods") return id ? foodPage(context, id) : foodList();
  return null;
}
