// מסך "התקדמות" (WRK-10, PRG-01 עד PRG-04): דמויות, שקילות, תרגילים, פעילויות וסיכומי שבוע. עובדות בלבד, בלי הערה ובלי השוואה (SAF-04).
// כל חלק נטען ומתעדכן לבד, כדי שתקלה באחד לא תעצור אחר, והדמויות לא ייטענו שוב.
import { addDays, typeName } from "../activities/types.js";
import { SUMMARIES, WEIGHTS, WORKOUTS, loadSummaries, loadWeights } from "../data.js";
import { speak } from "../onboarding/flow.js";
import { figurePlace, offers } from "../screens/figures.js";
import { summaryDates, summaryLines } from "../screens/summary.js";
import { chart } from "../ui/chart.js";
import { el, icon, svg } from "../ui/dom.js";
import { selectField } from "../ui/form.js";
import { headline } from "../ui/parts.js";
import { EXERCISES } from "../workouts/exercises.js";
import { hurts, painNow, todayInIsrael } from "../workouts/log.js";
import { amount, count, nameOf, painText, setText } from "../workouts/screens.js";
import { CHART_DAYS, UNITS as WALK_UNITS, amountOf, pointsOf, recentDays, unitOn } from "../steps/logic.js";
import { WEEKS, exerciseSeries, monthStart, recentActivities, recordedExercises } from "./series.js";

const day = (date) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}.${date.slice(0, 4)}`;
const section = (id, title, ...content) => el("section", { class: "card stack", "aria-labelledby": id }, el("h2", { id }, title), ...content);
const button = (href, text) => el("a", { class: "btn btn-outline", href }, text);

// רשימה ארוכה: first שורות, ו"להציג עוד". המיקוד עובר לשורה החדשה הראשונה
function longList(items, first, row, name) {
  let shown = first;
  const list = el("ul", { class: "lines", "aria-label": name }), more = el("button", { class: "btn-text self-start !px-0", type: "button", onclick: () => { const from = shown; shown += first; draw(); list.children[from].focus(); } }, "להציג עוד", el("span", { class: "sr-only" }, `: ${name}`));
  const draw = () => { for (const item of items.slice(list.children.length, shown)) list.append(el("li", { tabindex: "-1" }, row(item))); more.hidden = items.length <= shown; };
  draw();
  return [list, more];
}
const line = (title, ...texts) => [el("span", { class: "font-strong" }, title), el("span", { class: "values" }, texts.map((text) => el("span", {}, text)))];

// טעינה מהשרת, עם "ניסיון נוסף". meanwhile: מה שאפשר להציג גם בתקלה
function loading({ load, show, what, meanwhile = () => [] }) {
  const place = el("div", { class: "stack" });
  async function run() {
    place.replaceChildren(el("p", { role: "status" }, "טוענים…"));
    try { const data = await load(); place.replaceChildren(...show(data).flat().filter(Boolean)); } catch {
      place.replaceChildren(...meanwhile(), el("p", { role: "status" }, `${what} לא נטענו. כדאי לבדוק את החיבור לאינטרנט.`), el("button", { class: "btn btn-light", type: "button", onclick: run }, "ניסיון נוסף", el("span", { class: "sr-only" }, `: ${what}`)));
    }
  }
  run();
  return place;
}
// חלק שמתעדכן מהנתונים בטלפון. נבנה מחדש רק כשהם השתנו, והמיקוד נשאר
function live(source, data, build) {
  const place = el("div", { class: "stack" });
  let before;
  const draw = () => {
    const now = JSON.stringify(data());
    if (now === before) return;
    before = now;
    const focused = place.contains(document.activeElement) && document.activeElement.id;
    place.replaceChildren(...build().flat().filter(Boolean));
    if (focused) document.getElementById(focused)?.focus();
  };
  draw();
  const stop = source.subscribe(() => (place.isConnected ? draw() : stop()));
  return place;
}

// ---- שקילות (PRG-02). לא נשמרות בטלפון ----
function weighings(list) {
  if (!list.length) return [el("p", {}, "עוד לא נרשמה שקילה."), button("#/profile/weight", "להוספת שקילה")];
  if (list.length === 1) return [el("p", {}, el("strong", { class: "text-heading font-strong" }, `${list[0].weightKg} ק״ג`), ` ב-${day(list[0].date)}`), el("p", { class: "hint" }, "הגרף יופיע אחרי שקילה נוספת.")];
  return [chart({ id: "weight-chart", title: "המשקל שלי, בק״ג", unit: "ק״ג", what: "שקילות", since: monthStart(todayInIsrael()), state: {}, points: [...list].reverse().map((x) => ({ ...x, value: x.weightKg, text: `${x.weightKg} ק״ג` })) }),
    longList(list, 10, (x) => line(day(x.date), `${x.weightKg} ק״ג`), "שקילות"), list.length >= WEIGHTS && el("p", { class: "hint" }, `מוצגות ${WEIGHTS} השקילות האחרונות.`)];
}

// ---- תרגילים (WRK-10) ----
const UNITS = { seconds: ["הסט הארוך, בשניות", "שניות"], steps: ["הכי הרבה צעדים בסט אחד", "צעדים"] };
function exerciseView(workouts, exerciseId, pain, state) {
  const { loaded, entries, points, unweighted } = exerciseSeries(workouts, exerciseId), about = EXERCISES[exerciseId], side = about?.perSide ? " לכל צד" : "";
  const [most, unit] = UNITS[about?.unit] ?? ["הכי הרבה חזרות בסט אחד", "חזרות"], bare = unweighted > 0 && `${count(unweighted, "אימון אחד", "אימונים")} בלי משקל ${unweighted === 1 ? "מופיע" : "מופיעים"} רק ברשימה.`;
  return [
    hurts({ exerciseId }, pain) && el("p", { class: "notice" }, "דווח כאב באזור הזה. לא מעלים בו עומס."),
    about?.load && el("p", { class: "hint" }, `המספר בק״ג: ${about.load}.`),
    // הגובה הוא המשקל, והחזרות של אותו סט כתובות ליד הנקודה
    points.length > 1 && chart({ id: "exercise-chart", title: loaded ? "המשקל הגבוה באימון, בק״ג" : `${most}${side}`, unit: loaded ? "ק״ג" : unit, what: loaded ? "אימונים עם משקל" : "אימונים", since: monthStart(todayInIsrael()), state,
      points: points.map(({ date, at, weightKg, reps }) => (loaded ? { date, at, value: weightKg, text: `${weightKg} ק״ג, ${amount(exerciseId, reps)}`, tag: String(reps) } : { date, at, value: reps, text: amount(exerciseId, reps) })),
      notes: [loaded && `כל נקודה היא סט אחד: הסט עם המשקל הגבוה באימון. המספר ליד הנקודה: ${unit}${side} באותו סט.`, bare] }),
    points.length === 1 && el("p", { class: "hint" }, unweighted ? "הגרף יופיע אחרי אימון נוסף עם משקל." : "הגרף יופיע אחרי אימון נוסף עם התרגיל."),
    points.length === 1 && bare && el("p", { class: "hint" }, bare),
    longList([...entries].reverse(), 5, (x) => line(day(x.date), ...x.sets.map((s) => setText(exerciseId, s))), "כל הסטים"),
  ];
}
function exercises({ store, profile }) {
  let chosen, state = {}; // state: הטווח והנקודה בגרף
  return live(store, () => [store.workouts(), store.loaded()], () => {
    const workouts = store.workouts(), list = recordedExercises(workouts), pain = painNow(workouts, todayInIsrael());
    const note = pain.areas.length > 0 && el("p", { class: "notice" }, painText(pain.areas, speak(profile.address)));
    if (!list.length) return [note, el("p", {}, store.loaded() ? "עוד לא נרשמו סטים. אחרי אימון ראשון הם יופיעו כאן." : "טוענים…"), store.loaded() && button("#/workouts", "לאימונים")];
    if (!list.some((x) => x.exerciseId === chosen)) chosen = list[0].exerciseId;
    const view = el("div", { class: "stack" }), draw = () => view.replaceChildren(...exerciseView(workouts, chosen, pain, state).flat().filter(Boolean));
    const select = selectField({ name: "exercise", label: "איזה תרגיל?", icon: "barbell", options: list.map((e) => [e.exerciseId, nameOf(e)]), value: chosen });
    select.addEventListener("change", ({ target }) => { chosen = target.value; state = { range: state.range }; draw(); });
    draw();
    return [note, select, view, workouts.length >= WORKOUTS && el("p", { class: "hint" }, `לפי ${WORKOUTS} האימונים האחרונים.`)];
  });
}

// ---- פעילויות (PRG-03). סכום אחד, בלי שורה לכל שבוע, כדי לא להשוות בין שבועות ----
const minutes = (n) => count(n, "דקה אחת", "דקות");
// פס מימין לשמאל, מאפס. הארוך הוא הסוג עם הכי הרבה דקות
const bar = (part) => svg("svg", { class: "bar", viewBox: "0 0 100 1", preserveAspectRatio: "none", "aria-hidden": "true" }, svg("rect", { x: 100 - part, width: part, height: 1 }));
const activityList = ({ activities }) => live(activities, () => [activities.list(), activities.loaded()], () => {
  const sum = recentActivities(activities.list(), todayInIsrael()), range = el("p", { class: "hint" }, `${WEEKS} השבועות האחרונים, מ-${day(sum.from)} ועד היום. אימוני חדר כושר לא נספרים כאן.`);
  if (!sum.count) return [range, el("p", {}, activities.loaded() ? "אין פעילויות רשומות בשבועות האלה." : "הפעילויות עוד לא נטענו מהחשבון."), button("#/workouts/activity/new", "הוספת פעילות")];
  return [range, el("p", { class: "font-strong" }, `${count(sum.count, "פעילות אחת", "פעילויות")}, ${minutes(sum.minutes)} בסך הכול`),
    el("figure", { class: "tint" }, el("figcaption", { class: "font-strong" }, "דקות לפי סוג פעילות"), el("ul", { class: "bars" }, sum.types.map((x) => el("li", {},
      line(x.type === "other" ? "פעילות אחרת" : typeName(x.type), `${count(x.count, "פעם אחת", "פעמים")}, ${minutes(x.minutes)}`), bar(x.minutes / sum.types[0].minutes * 100)))))];
});

// ---- צעדים או דקות הליכה (PRG-05). נקודה לכל יום שנרשם, בלי יעד, ממוצע או השוואה בין שבועות ----
function walking({ steps }) {
  const state = { range: "week" };
  return live(steps, () => [steps.days(), steps.loaded()], () => {
    const today = todayInIsrael(), days = steps.days(), unit = unitOn(days, today), points = pointsOf(days, today, unit), { many } = WALK_UNITS[unit], open = button(`#/steps/${today}`, unit === "steps" ? "להקלדת הצעדים" : "להקלדת הדקות");
    const list = recentDays(days, today).reverse().map((date) => [date, ...["steps", "minutes"].filter((x) => (days[date][x] ?? null) !== null).map((x) => amountOf(x, days[date][x]))]).filter((x) => x.length > 1);
    if (!list.length) return [el("p", {}, steps.loaded() ? `לא נרשמו צעדים או דקות הליכה ב-${CHART_DAYS} הימים האחרונים.` : "הצעדים עוד לא נטענו מהחשבון."), open];
    return [el("p", { class: "hint" }, "מספרים שהוקלדו ביד. יום שלא נרשם לא מופיע."),
      points.length > 1 ? chart({ id: "steps-chart", tone: "walk", title: `${unit === "steps" ? "צעדים" : "דקות הליכה"} בכל יום`, unit: many, what: many, points, state, min: unit === "steps" ? 1000 : 10, round: unit === "steps" ? 100 : 1,
        ranges: [["week", "שבוע אחרון", addDays(today, -6), "ב-7 הימים האחרונים"], ["month", "חודש אחרון", addDays(today, 1 - CHART_DAYS), `ב-${CHART_DAYS} הימים האחרונים`]] }) : el("p", { class: "hint" }, "הגרף יופיע אחרי יום נוסף."),
      longList(list, 7, ([date, ...values]) => line(day(date), ...values), "הימים שנרשמו"), open];
  });
}

// ---- סיכומי שבוע (PRG-04). כמו שנשמרו, בלי חישוב מחדש ----
function summaries({ store, profile, user }) {
  const say = speak(profile.address), inPain = () => painNow(store.workouts(), todayInIsrael()).areas.length > 0;
  const rows = (list) => list.map((data) => el("details", { class: "more" }, el("summary", { class: "line" }, `שבוע ${summaryDates(data)}`, icon("caret-down", 20)),
    // בכאב פעיל לא מציגים איפה המשקל עלה. מתעדכן גם כשהדיווח מגיע אחרי הסיכומים
    el("div", { class: "inside" }, live(store, inPain, () => summaryLines(data, say, { past: true, hideIncreases: inPain() })))));
  return loading({ load: () => loadSummaries(user.uid), what: "הסיכומים", meanwhile: () => { const { data } = store.summary(); return data ? rows([data]) : []; },
    show: (list) => (list.length ? [...rows(list), list.length >= SUMMARIES && el("p", { class: "hint" }, `מוצגים ${SUMMARIES} השבועות האחרונים.`)]
      : [el("p", {}, "עוד אין סיכומים. סיכום נוצר בכל יום ראשון על השבוע שהסתיים, ובהדגמה רק בחשבונות הבדיקה.")]) });
}

// saved: מה נשמר עכשיו, אחרי "עדכון משקל" או "שינוי מטרות" שנפתחו מכאן
export function progress(context) {
  const { user, profile, saved } = context, { noTargets, partial } = profile, numbers = !partial && noTargets === false;
  return el("main", { class: "page with-nav" }, headline("התקדמות"),
    saved && el("p", { class: "notice", tabindex: "-1", "data-key": "saved" }, saved),
    saved && numbers && offers(context),
    partial && el("p", { class: "notice" }, "חלק מהמסך צריך חיבור לאינטרנט."),
    // SAF-02: ב"ללא יעדים" הדמויות והשקילות לא מוצגות ולא נטענות
    numbers && figurePlace(context),
    el("div", { class: "progress-parts" },
      numbers && section("weights", "שקילות", loading({ load: () => loadWeights(user.uid), show: weighings, what: "השקילות" })),
      section("exercises", "תרגילים", exercises(context)),
      section("activities", "פעילויות", activityList(context)),
      section("walking", "צעדים והליכה", walking(context)),
      section("summaries", "סיכומי שבוע קודמים", summaries(context))));
}
