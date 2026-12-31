// היומן והמים (NUT-01 עד NUT-04, UX-01, UX-03). בלשון ניטרלית: "מעל היעד", בלי שיפוט ובלי פיצוי (SAF-04).
import { el, icon, svg } from "../ui/dom.js";
import { numberField, readNumber, selectField, showProblems } from "../ui/form.js";
import { still } from "../ui/motion.js";
import { ring, words } from "../ui/parts.js";
import { todayInIsrael } from "../workouts/log.js";
import { DAYS, offerUndo } from "../workouts/screens.js";
import { LIMITS, MEALS, WATER, addDays, amountLabel, amountProblem, amountText, toComplete, totals, valuesOf } from "../nutrition/diary.js";
import { AI_ESTIMATE } from "../nutrition/photo.js";
import { pictureOf } from "../nutrition/pictures.js";
import { DAYS_AHEAD, DAYS_BACK } from "../nutrition/store.js";
import { offerFor } from "../nutrition/target.js";
import { art } from "./pictures.js";

// התשובות לא ידועות (פרופיל חלקי): מתנהגים כמו "ללא יעדים" (SAF-02)
export const careful = (profile) => Boolean(profile.partial || profile.noTargets !== false);
export const mealName = (key) => MEALS.find(([name]) => name === key)[1];
export const dayPath = (date) => (date === todayInIsrael() ? "nutrition" : `nutrition/day/${date}`);
export const dayText = (date) => `יום ${DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;
export function openDay(date, today = todayInIsrael()) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && date >= addDays(today, -DAYS_BACK) && date <= addDays(today, DAYS_AHEAD);
}
const shownNumber = (n) => n.toLocaleString("he-IL");

// ---- מים ----
// first: גובה הנקודה הראשונה. לגל האחורי גובה הפוך, ולכן הוא מציץ מעל הקדמי
const wavePath = (first) => `M0 7Q12.5 ${first} 25 7${[50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300].map((x) => `T${x} 7`).join("")}V14H0Z`;
const wave = (name, first) => svg("svg", { class: name, viewBox: "0 0 300 14", preserveAspectRatio: "none" }, svg("path", { d: wavePath(first) }));
// המים זזים קצת אחרי לחיצה, ונעצרים. שני הגלים זזים לכיוונים הפוכים, ותמיד מסתיימים באותו מקום
const sway = (level) => { if (!still()) [["back", "-16.667%"], ["front", "16.667%"]].forEach(([name, by]) => level.querySelector(`.${name}`).animate([{ transform: `translateX(${by})` }, { transform: "none" }], { duration: 2000, easing: "ease-out" })); };
const drops = () => svg("svg", { class: "drops", viewBox: "0 0 66 28", width: 47, height: 20, "aria-hidden": "true" }, ...[1, 23, 45].map((x) => svg("path", { d: `M${x + 10} 2C${x + 14} 8 ${x + 19} 12 ${x + 19} 17.5A9 9 0 0 1 ${x + 1} 17.5C${x + 1} 12 ${x + 6} 8 ${x + 10} 2Z` })));
// settings: גם שינוי המספר היומי. המים ממלאים את כל הכרטיס
export function waterCard({ profile, food, draw }, { settings = false, date = todayInIsrael() } = {}) {
  const usual = careful(profile) ? undefined : WATER.usual;
  const today = date === todayInIsrael(), goalNow = () => food.goal(date) ?? usual;
  const level = el("div", { class: "level", "aria-hidden": "true" }, wave("back", 14), wave("front", 0), el("span", {}));
  const big = el("span", { class: "big" }), small = el("span", {}), live = el("p", { class: "sr-only", role: "status" });
  // האפליקציה נשארה פתוחה אחרי חצות: מציירים את היום החדש, ולא מוסיפים כוס לאתמול
  const change = (by) => { if (today && todayInIsrael() !== date) return draw(); food.addCups(date, by); sway(level); live.textContent = text(); };
  const add = el("button", { class: "water", type: "button", "data-key": "water", onclick: () => change(1) }, el("span", { class: "sr-only" }, "הוספת כוס מים. "), big, small);
  const less = el("button", { class: "btn-round", type: "button", "data-key": "water-less", "aria-label": "הורדת כוס מים", onclick: () => change(-1) }, icon("minus", 22));
  const plus = el("button", { class: "btn-round", type: "button", "data-key": "water-more", "aria-label": "הוספת כוס מים", onclick: () => change(1) }, icon("plus", 22));
  const cups = (n) => (n === 1 ? "כוס אחת" : `${n} כוסות`);
  const text = () => { const goal = goalNow(); return goal ? `${food.cups(date)} מתוך ${cups(goal)}` : cups(food.cups(date)); };

  const amount = el("p", { class: "font-strong", role: "status" }), fewer = el("button", { class: "btn-round", type: "button", "data-key": "goal-less", "aria-label": "פחות כוסות ביום", onclick: () => setGoal((goalNow() || 1) - 1) }, icon("minus", 22));
  const more = el("button", { class: "btn-round", type: "button", "data-key": "goal-more", "aria-label": "יותר כוסות ביום", onclick: () => setGoal((goalNow() || 0) + 1) }, icon("plus", 22));
  const none = el("button", { class: "btn-text !px-0 self-start", type: "button", onclick: () => { setGoal(0); more.focus(); } }, "בלי מספר קבוע");
  function setGoal(goal) {
    const before = food.goal(date);
    food.setGoal(date, Math.min(WATER.max, Math.max(careful(profile) ? 0 : 1, goal)));
    offerUndo("מספר הכוסות השתנה.", () => food.setGoal(date, before ?? usual ?? 0));
  }
  const box = settings && today && el("details", { class: "w-full" }, el("summary", { "data-key": "water-goal" }, "שינוי מספר הכוסות"),
    el("div", { class: "stack !gap-2" }, el("div", { class: "flex flex-wrap items-center gap-3" }, fewer, amount, more), none,
      el("p", { class: "hint" }, `השינוי חל מהיום והלאה. כוס היא ${WATER.cupMl} מ״ל.`),
      el("p", { class: "hint" }, usual ? "8 כוסות הן נקודת התחלה, לפי משרד הבריאות: 8 עד 10 כוסות ביום. " : "", "הכמות שמתאימה משתנה מאדם לאדם. אם קיבלת הנחיה רפואית אחרת על שתייה, היא קובעת. ", el("a", { href: "credits.html#nutrition" }, "המקורות"))));
  function update() {
    const goal = goalNow(), n = food.cups(date), part = goal ? Math.min(1, n / goal) : n ? 0.5 : 0;
    big.textContent = n;
    small.textContent = goal ? `מתוך ${cups(goal)}` : n === 1 ? "כוס" : "כוסות";
    level.style.transform = `translateY(${100 - part * 100}%)`;
    // לא disabled: המיקוד במקלדת היה נעלם (UX-04)
    less.setAttribute("aria-disabled", n === 0);
    amount.textContent = goal ? `${cups(goal)} ביום` : "בלי מספר קבוע";
    none.hidden = !careful(profile) || !goal;
  }
  update();
  const node = el("section", { class: "card drink show stack !gap-2 items-center", "aria-labelledby": "water" }, el("h2", { id: "water", class: "self-start flex items-center gap-2" }, drops(), "מים"), level,
    el("div", { class: "view" }, add, el("div", { class: "steps-pair" }, less, plus)), live, box);
  const stop = food.subscribe(() => (node.isConnected ? update() : stop()));
  return node;
}

// ---- קלוריות ----
const ESTIMATE = "היעד הוא הערכה, ולא מדידה.";
export function difference(eaten, target) {
  const left = target - eaten;
  return left > 0 ? `עוד ${shownNumber(left)} עד היעד` : left === 0 ? "בדיוק היעד" : `${shownNumber(-left)} מעל היעד`;
}
const BARS = [["protein", "חלבון"], ["carbs", "פחמימות"], ["fat", "שומן"]];
function meter(name, eaten, goal) {
  const bar = el("span", {});
  bar.style.transform = `scaleX(${Math.min(1, eaten / goal)})`;
  return el("div", { class: "meter" }, el("dt", {}, name), el("dd", {}, goal ? `${Math.round(eaten)} מתוך ${goal} ג׳` : `${Math.round(eaten)} ג׳`), goal && el("div", { class: "bar", "aria-hidden": "true" }, bar));
}
const bigRing = (eaten, target) => {
  const dial = ring(eaten / target, el("span", { class: "sr-only" }, `${shownNumber(eaten)} קלוריות מתוך ${shownNumber(target)}`),
    el("span", { "aria-hidden": "true", class: "big" }, shownNumber(eaten)), el("small", { "aria-hidden": "true" }, `מתוך ${shownNumber(target)}`));
  dial.classList.add("large");
  return dial;
};
const notLoaded = () => el("p", { class: "hint" }, "היומן מהחשבון עוד לא נטען. אפשר לרשום, והרישום יישמר.");

export function dayCard({ food }, date) {
  const target = food.target(date), sum = totals(food.items(date)), today = date === todayInIsrael();
  return el("section", { class: "card stack", "aria-labelledby": "sum" }, el("h2", { id: "sum" }, "מה נאכל"),
    target ? el("div", { class: "balance" }, el("div", { class: "flex flex-col items-center gap-1.5" }, bigRing(sum.kcal, target.kcal), el("p", { class: "font-strong" }, difference(sum.kcal, target.kcal))), el("dl", { class: "stack !gap-2.5 min-w-0" }, BARS.map(([key, name]) => meter(name, sum[key], target[key]))))
      : [el("p", { class: "text-heading font-strong" }, `${shownNumber(sum.kcal)} קלוריות`), el("dl", { class: "stack !gap-1.5" }, BARS.map(([key, name]) => meter(name, sum[key])))],
    sum.missing && el("p", { class: "hint" }, "לחלק מהמוצרים חסר ערך במאגר, ולכן הסיכום חלקי."),
    target && el("p", { class: "hint" }, ESTIMATE),
    !food.loaded() && notLoaded(),
    today && el("a", { class: target ? "btn-text !px-0 self-start" : "btn btn-outline", href: "#/nutrition/target", "data-key": "target" }, target ? "היעד שלי" : "לקביעת יעד"));
}
// ב"היום": המתכון האחרון שנוסף היום, ובלי מתכון תמונה קבועה. קישוט בלבד
const USUAL_DISH = "own-18";
function plate(items) {
  const { ref } = items.findLast((item) => item.kind === "recipe" && pictureOf(item.ref)) ?? { ref: USUAL_DISH };
  const image = el("img", { decoding: "async", src: pictureOf(ref, "small"), alt: "", width: 192, height: 192 });
  image.addEventListener("error", () => image.remove());
  return el("span", { class: "plate", "aria-hidden": "true" }, image);
}
export function todayCalories({ food }) {
  const date = todayInIsrael(), target = food.target(date), items = food.items(date), { kcal } = totals(items), picture = plate(items);
  const dial = target ? ring(kcal / target.kcal, picture) : el("span", { class: "dial" }, picture);
  dial.classList.add("large", "dish");
  const value = target ? [el("p", { class: "sr-only" }, `${shownNumber(kcal)} קלוריות מתוך ${shownNumber(target.kcal)}. ${difference(kcal, target.kcal)}.`),
    el("span", { "aria-hidden": "true", class: "big" }, shownNumber(kcal)), el("span", { "aria-hidden": "true" }, `מתוך ${shownNumber(target.kcal)}`), el("span", { "aria-hidden": "true", class: "spare font-strong mt-1" }, difference(kcal, target.kcal))]
    : [el("span", { class: "big" }, shownNumber(kcal)), " ", el("span", {}, "קלוריות נאכלו"), el("span", { class: "text-small" }, "אחרי קביעת יעד תופיע כאן טבעת התקדמות."), el("a", { class: "btn-text", href: "#/nutrition/target", "data-key": "target" }, "לקביעת יעד")];
  return el("section", { class: "card show stack !gap-2 items-center", "aria-labelledby": "calories" }, el("h2", { id: "calories", class: "self-start flex items-center gap-2" }, icon("fork-knife", 24), "קלוריות"),
    el("div", { class: "view" }, dial, el("div", { class: "value" }, value, el("a", { class: "btn-text underline underline-offset-4", href: "#/nutrition" }, "ליומן"))));
}

// NUT-19: הנתונים השתנו. היעד נשאר עד שמאשרים
export function targetOffer({ profile, food, redraw }) {
  const weight = food.weight(), target = food.target(todayInIsrael());
  const offer = offerFor(target, { ...profile, weightKg: weight?.weightKg }, weight);
  if (!offer || offer.key === food.refused()) return null;
  return el("section", { class: "card lilac stack", "aria-labelledby": "offer" }, el("h2", { id: "offer" }, "לעדכן את היעד?"),
    el("p", {}, `${offer.weighed ? "המשקל עודכן" : "הפרטים השתנו"} מאז שהיעד נקבע. היעד הנוכחי נשאר עד שמאשרים יעד חדש.`),
    el("a", { class: "btn", href: "#/nutrition/target" }, "לראות את היעד המעודכן"),
    el("button", { class: "btn-text", type: "button", onclick: () => { food.refuse(offer.key); redraw("target"); } }, "להשאיר כמו שהוא"));
}

// ---- יום ----
// UX-03: בכל מסך של יום אחר
export const otherDay = (date, toToday) => date !== todayInIsrael() && el("div", { class: "notice flex flex-wrap items-center justify-between gap-2" }, el("p", {}, el("strong", {}, dayText(date)), ". זה לא היום."),
  toToday ? el("button", { class: "btn-text", type: "button", "data-key": "to-today", onclick: toToday }, "להיום") : el("a", { class: "btn-text", href: "#/nutrition", "data-key": "to-today" }, "להיום"));
export function dayNav(date) {
  const arrow = (by, name, text) => { const to = addDays(date, by); return openDay(to) ? el("a", { class: "btn-square", href: `#/${dayPath(to)}`, "aria-label": `${text}, ${dayText(to)}`, "data-key": `day-${by}` }, icon(name, 22)) : el("span", { class: "size-11.5" }); };
  return el("div", { class: "flex items-center justify-between gap-2" }, arrow(-1, "caret-right", "היום הקודם"), el("p", { class: "font-strong text-lead text-center" }, date === todayInIsrael() ? `היום, ${dayText(date)}` : dayText(date)), arrow(1, "caret-left", "היום הבא"));
}

// addTo, saveMeal: הוספה לארוחה, ושמירה שלה כארוחה שמורה. שתיהן מקבלות את מפתח הארוחה
export function mealList({ food, redraw }, date, addTo, saveMeal) {
  const items = food.items(date), future = date > todayInIsrael();
  const act = (undo, text, key) => { redraw(key); offerUndo(text, () => { undo(); redraw(key); }); };
  const row = (item) => {
    const eaten = item.status === "eaten", { kcal } = valuesOf(item);
    return el("li", { class: "row plain !px-2" },
      !future && el("button", { class: "tick", type: "button", "data-key": `tick-${item.id}`, "aria-pressed": String(eaten), "aria-label": `${item.name}, נאכל`,
        onclick: () => act(food.save({ ...item, status: eaten ? "planned" : "eaten" }), eaten ? "סומן כמתוכנן." : "סומן כנאכל.", `tick-${item.id}`) }, icon("check", 22)),
      el("a", { class: "grow basis-[9rem] flex items-center gap-2 text-text no-underline font-body min-h-11", href: `#/nutrition/item/${item.id}`, "data-key": item.id },
        art(item.kind, item.name, item.ref), words(item.name, `${amountText(item)}${eaten ? "" : " · מתוכנן"}`, item.kind === "own" ? "ערכים שהזנת" : item.kind === "free" && AI_ESTIMATE, item.note), el("span", { class: "count" }, kcal === undefined ? "?" : shownNumber(kcal), el("span", {}, "קל׳"))));
  };
  return MEALS.map(([key, title]) => {
    const mine = items.filter((item) => item.meal === key), left = future ? [] : toComplete(mine), sum = totals(mine).kcal;
    return el("section", { class: "part", "aria-labelledby": `meal-${key}` },
      el("div", { class: "flex flex-wrap items-center justify-between gap-2" }, el("h2", { id: `meal-${key}`, tabindex: "-1", "data-key": `meal-${key}` }, title, sum > 0 && el("span", { class: "text-body font-medium" }, ` · ${shownNumber(sum)} קל׳`)),
        el("button", { class: "btn-round bg-surface text-action", type: "button", "data-key": `add-${key}`, "aria-label": `הוספה ל${title}`, onclick: () => addTo(key) }, icon("plus", 22))),
      mine.length > 0 && el("ul", { class: "stack !gap-2.5" }, mine.map(row)),
      left.length > 0 && el("button", { class: "btn btn-outline", type: "button", onclick: () => act(food.save(...left.map((item) => ({ ...item, status: "eaten" }))), `${title}: הכול סומן כנאכל.`, `meal-${key}`) }, left.length === mine.length ? "לסמן שהכול נאכל" : "לסמן שגם השאר נאכל"),
      mine.length > 0 && el("button", { class: "btn-text self-start !px-1", type: "button", "data-key": `keep-${key}`, onclick: () => saveMeal(key) }, "לשמור כארוחה שמורה", el("span", { class: "sr-only" }, `: ${title}`)));
  });
}

// ---- כמות וארוחה, בהוספה ובעריכה ----
const mealField = (value) => selectField({ name: "meal", label: "לאיזו ארוחה", icon: "fork-knife", options: MEALS.map(([key, title]) => [key, title]), value });
// make: מחזירה פריט בלי כמות. amountBox: שדה הכמות, כשהוא כבר במסך
export function addForm({ food, go, redraw }, { date, meal, make, readAmount, fields = [] }) {
  const future = date > todayInIsrael();
  const add = (form, status) => {
    const item = make(), amount = readAmount(form), problem = amountProblem(amount, item.per);
    if (!showProblems(form, problem ? { amount: problem } : {})) return;
    const undo = food.save({ ...item, amount, status, date, meal: form.elements.meal.value });
    const back = dayPath(date);
    go(back);
    offerUndo("נוסף ליומן.", () => { undo(); if (location.hash === `#/${back}`) redraw(`meal-${form.elements.meal.value}`); });
  };
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => { event.preventDefault(); add(form, event.submitter?.value === "planned" || future ? "planned" : "eaten"); } },
    fields, mealField(meal),
    !future && el("button", { class: "btn", type: "submit", value: "eaten" }, "הוספה ליומן"),
    el("button", { class: `btn${future ? "" : " btn-outline"}`, type: "submit", value: "planned" }, "הוספה כמתוכנן"),
    el("p", { class: "hint" }, "מה שמתוכנן לא נספר עד שמסמנים שנאכל."));
  return form;
}

export function itemScreen(frame, { food, back, redraw }, id) {
  const item = food.item(id);
  if (!item) return null;
  const home = dayPath(item.date), future = item.date > todayInIsrael();
  const result = el("p", { class: "font-strong", role: "status" });
  const draw = () => { const amount = readNumber(form, "amount"); result.textContent = amountProblem(amount, item.per) ? "" : valuesText({ ...item, amount }); };
  const leave = (undo, text, key) => {
    back(home, key);
    offerUndo(text, () => { undo(); if (location.hash === `#/${home}`) redraw(id); });
  };
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const amount = readNumber(form, "amount"), problem = amountProblem(amount, item.per);
    if (!showProblems(form, problem ? { amount: problem } : {})) return;
    const next = { ...item, amount, meal: form.elements.meal.value, note: form.elements.note.value.trim(), status: future ? "planned" : form.elements.status.value };
    if (["amount", "meal", "note", "status"].every((key) => next[key] === (item[key] ?? ""))) return back(home, id);
    leave(food.save(next), "השינוי נשמר.", id);
  } },
  numberField({ name: "amount", icon: "scales", label: amountLabel(item.unit), value: item.amount, min: 0, oninput: () => draw() }), result, mealField(item.meal),
  !future && selectField({ name: "status", label: "מצב", icon: "check-circle", options: [["eaten", "נאכל"], ["planned", "מתוכנן"]], value: item.status }),
  el("div", { class: "field" }, el("label", { for: "note" }, "הערה, לא חובה"), el("div", { class: "field-box" }, el("span", { class: "badge" }, icon("pencil-simple", 24)), el("input", { class: "input", id: "note", name: "note", type: "text", maxlength: LIMITS.note, autocomplete: "off", value: item.note ?? "" }))),
  el("button", { class: "btn", type: "submit" }, "שמירה"));
  draw();
  return frame(item.name, item.kind === "own" ? el("p", { class: "hint" }, "ערכים שהזנת במוצר אישי.") : item.kind === "free" && el("p", { class: "hint" }, `${AI_ESTIMATE}, מתוך צילום. אין למאכל הזה התאמה במאגר.`), form, el("a", { class: "btn btn-outline", href: `#/nutrition/item/${id}/swap`, "data-key": "swap" }, "החלפה באותן קלוריות"), el("button", { class: "btn-text", type: "button", onclick: () => leave(food.drop(id), "הוסר מהיומן.", `meal-${item.meal}`) }, icon("trash", 22), "הסרה מהיומן"));
}
const NAMES = [["protein", "חלבון"], ["carbs", "פחמימות"], ["fat", "שומן"]];
// כל ערך נשאר שלם, וגם הנקודה שאחריו. השורה נשברת רק בין ערך לערך
export function valuesText(item) {
  const values = valuesOf(item);
  return [values.kcal === undefined ? "אין נתון על קלוריות" : `${shownNumber(values.kcal)}\u00a0קלוריות`, ...NAMES.filter(([key]) => values[key] !== undefined).map(([key, name]) => `${name}\u00a0${values[key]}\u00a0ג׳`)].join("\u00a0· ");
}
