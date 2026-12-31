// מסך "התקדמות" (WRK-10, PRG-01 עד PRG-04): דמויות, שקילות, תרגילים, פעילויות וסיכומי שבוע. עובדות בלבד, בלי הערה ובלי השוואה (SAF-04).
// כל חלק נטען ומתעדכן לבד, כדי שתקלה באחד לא תעצור אחר, והדמויות לא ייטענו שוב.
import { typeName } from "../activities/types.js";
import { SUMMARIES, WEIGHTS, WORKOUTS, loadSummaries, loadWeights } from "../data.js";
import { speak } from "../onboarding/flow.js";
import { figurePlace, offers } from "../screens/figures.js";
import { summaryDates, summaryLines } from "../screens/summary.js";
import { chart } from "../ui/chart.js";
import { el, icon } from "../ui/dom.js";
import { selectField } from "../ui/form.js";
import { headline } from "../ui/parts.js";
import { EXERCISES } from "../workouts/exercises.js";
import { hurts, painNow, todayInIsrael } from "../workouts/log.js";
import { amount, count, nameOf, painText, setText } from "../workouts/screens.js";
import { WEEKS, exerciseSeries, recentActivities, recordedExercises } from "./series.js";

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
  return [chart({ title: "המשקל שלי, בק״ג", unit: "ק״ג", points: [...list].reverse().map((x) => ({ ...x, value: x.weightKg })) }),
    longList(list, 10, (x) => line(day(x.date), `${x.weightKg} ק״ג`), "שקילות"), list.length >= WEIGHTS && el("p", { class: "hint" }, `מוצגות ${WEIGHTS} השקילות האחרונות.`)];
}

// ---- תרגילים (WRK-10) ----
const UNITS = { seconds: ["הסט הארוך, בשניות", "שניות"], steps: ["הכי הרבה צעדים בסט אחד", "צעדים"] };
function exerciseView(workouts, exerciseId, pain) {
  const { loaded, entries } = exerciseSeries(workouts, exerciseId), about = EXERCISES[exerciseId], side = about?.perSide ? " לכל צד" : "";
  const [most, unit] = UNITS[about?.unit] ?? ["הכי הרבה חזרות בסט אחד", "חזרות"], points = (key) => entries.map(({ date, at, [key]: value }) => ({ date, at, value }));
  return [
    hurts({ exerciseId }, pain) && el("p", { class: "notice" }, "דווח כאב באזור הזה. לא מעלים בו עומס."),
    about?.load && el("p", { class: "hint" }, `המספר בק״ג: ${about.load}.`),
    entries.length > 1 && loaded && chart({ title: "המשקל הגבוה באימון, בק״ג", unit: "ק״ג", points: points("weightKg") }),
    entries.length > 1 && chart({ title: loaded ? `כמה חזרות בסט הזה${side}` : `${most}${side}`, unit, points: points("reps") }),
    entries.length === 1 && el("p", { class: "hint" }, "הגרף יופיע אחרי אימון נוסף עם התרגיל."),
    longList([...entries].reverse(), 5, (x) => line(day(x.date), ...x.sets.map((s) => setText(exerciseId, s))), "כל הסטים"),
  ];
}
function exercises({ store, profile }) {
  let chosen;
  return live(store, () => [store.workouts(), store.loaded()], () => {
    const workouts = store.workouts(), list = recordedExercises(workouts), pain = painNow(workouts, todayInIsrael());
    const note = pain.areas.length > 0 && el("p", { class: "notice" }, painText(pain.areas, speak(profile.address)));
    if (!list.length) return [note, el("p", {}, store.loaded() ? "עוד לא נרשמו סטים. אחרי אימון ראשון הם יופיעו כאן." : "טוענים…"), store.loaded() && button("#/workouts", "לאימונים")];
    if (!list.some((x) => x.exerciseId === chosen)) chosen = list[0].exerciseId;
    const view = el("div", { class: "stack" }), draw = () => view.replaceChildren(...exerciseView(workouts, chosen, pain).flat().filter(Boolean));
    const select = selectField({ name: "exercise", label: "איזה תרגיל?", icon: "barbell", options: list.map((e) => [e.exerciseId, nameOf(e)]), value: chosen });
    select.addEventListener("change", ({ target }) => { chosen = target.value; draw(); });
    draw();
    return [note, select, view, workouts.length >= WORKOUTS && el("p", { class: "hint" }, `לפי ${WORKOUTS} האימונים האחרונים.`)];
  });
}

// ---- פעילויות (PRG-03). סכום אחד, בלי שורה לכל שבוע, כדי לא להשוות בין שבועות ----
const minutes = (n) => count(n, "דקה אחת", "דקות");
const activityList = ({ activities }) => live(activities, () => [activities.list(), activities.loaded()], () => {
  const sum = recentActivities(activities.list(), todayInIsrael()), range = el("p", { class: "hint" }, `${WEEKS} השבועות האחרונים, מ-${day(sum.from)} ועד היום. אימוני חדר כושר לא נספרים כאן.`);
  if (!sum.count) return [range, el("p", {}, activities.loaded() ? "אין פעילויות רשומות בשבועות האלה." : "הפעילויות עוד לא נטענו מהחשבון."), button("#/workouts/activity/new", "הוספת פעילות")];
  return [range, el("p", { class: "font-strong" }, `${count(sum.count, "פעילות אחת", "פעילויות")}, ${minutes(sum.minutes)} בסך הכול`),
    el("ul", { class: "lines" }, sum.types.map((x) => el("li", {}, line(x.type === "other" ? "פעילות אחרת" : typeName(x.type), `${count(x.count, "פעם אחת", "פעמים")}, ${minutes(x.minutes)}`))))];
});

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
      section("summaries", "סיכומי שבוע קודמים", summaries(context))));
}
