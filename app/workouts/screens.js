// מסכי האימונים: התוכנית, אימון, רישום, החלפה ודיווח כאב (WRK-01 עד WRK-05, WRK-08, WRK-09).
import { el, icon } from "../ui/dom.js";
import { busy, choices, readNumber, selectField, showProblems } from "../ui/form.js";
import { backTo, coachOf, facts, go as goIcon, headline, hero, me, minutesRing, screen as heroScreen, splitName, words } from "../ui/parts.js";
import { pop } from "../ui/motion.js";
import { coachThumb, iconThumb, thumb } from "../ui/thumbs.js";
import { speak } from "../onboarding/flow.js";
import { EXERCISES, GROUPS } from "./exercises.js";
import { equipment, focusOf } from "./facts.js";
import { answersChanged, buildPlan, canStepUp, exerciseMinutes, missingAnswers, needsExperience, rebuildPlan } from "./plan.js";
import {
  LIMITS, MIN_OPTIONS, PAIN_AREAS, PAIN_DAYS, alternatives, finishWorkout, hasContent, hurts, isIncrease, painNow, previousSet, previousSets,
  setCount, startWorkout, swapIn, todayInIsrael, weightChanges,
} from "./log.js";
import { GYM_LOOK, activityLook, areaOf, periodOf } from "./recent.js";
import { needsRest } from "./rest.js";
import { comingUp, isAdapted, sundayOf, thisWeek } from "./week.js";
import { leftOut, restLine, withExtras } from "../activities/extras.js";
import { EFFORTS, addDays, inLine, keyOf, marksOn, nameOf as activityName, planned } from "../activities/types.js";
import { restBox } from "./rest-box.js";
import { demoBox, leaveDemo, playingDemo } from "./demo.js";

export const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const ACTIVITIES = { yoga: ["יוגה", "flower-lotus"], "home-pilates": ["פילאטיס בבית", "house-line"], machines: ["פילאטיס מכשירים", "person-simple-tai-chi"] };
// פעילות מהתוכנית, או כזאת שנוספה ביד ויש לה id (WRK-15)
export const planName = (item) => (item.id ? activityName(item) : ACTIVITIES[item.type][0]);
export const videosFor = ({ id, type }) => { const kind = id ? { "home-yoga": "yoga", "home-pilates": "home-pilates" }[type] : type !== "machines" && type; return kind && `#/workouts/videos/type/${kind}`; };
const TODAY = () => todayInIsrael();
const showDate = (date) => new Date(date).toLocaleDateString("he-IL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "numeric" });

// ---- "ביטול" ל-6 שניות (UX-01) ----
const UNDO_MS = 6000, toast = el("div", { class: "toast", role: "status" });
let toastTimer;
export function hideToast() { clearTimeout(toastTimer); toast.replaceChildren(); }
// כשמתנגנת הדגמה ההודעה יושבת בתוך הדף, כי אסור לכסות את הנגן. main.js קורא לזה בכל החלפת מסך
export function placeToast() {
  const demo = playingDemo(), home = demo ? document.querySelector(".toast-spot") ?? demo : document.body;
  if (toast.parentElement !== home) home.append(toast);
}
export function offerUndo(text, undo) {
  placeToast();
  clearTimeout(toastTimer);
  toast.replaceChildren(el("span", { class: "grow" }, text), el("button", { class: "btn-text", type: "button", onclick: () => { hideToast(); undo(); } }, "ביטול"));
  toastTimer = setTimeout(hideToast, UNDO_MS);
}

// ---- טקסטים משותפים ----
export const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
export const amount = (exerciseId, n) => {
  const { unit, perSide } = EXERCISES[exerciseId] ?? {};
  const text = unit === "seconds" ? count(n, "שנייה אחת", "שניות") : unit === "steps" ? count(n, "צעד אחד", "צעדים") : count(n, "חזרה אחת", "חזרות");
  return perSide ? `${text} לכל צד` : text;
};
export const setText = (exerciseId, { weightKg, reps }) => {
  const weight = weightKg ? `${weightKg} ק״ג` : EXERCISES[exerciseId]?.load || !EXERCISES[exerciseId] ? "בלי משקל" : "";
  return [weight, amount(exerciseId, reps)].filter(Boolean).join(weightKg ? " × " : ", ");
};
export const nameOf = (e) => EXERCISES[e.exerciseId]?.name ?? e.name ?? "תרגיל";
export const targetText = (e) => `${count(e.sets, "סט אחד", "סטים")} × ${amount(e.exerciseId, e.reps)}`;
const restText = (e) => `מנוחה ${e.restSec} שניות`;
export const areaNames = (areas) => areas.map((area) => PAIN_AREAS[area]?.[0] ?? "אזור אחר").join(", ");
export const painText = (areas, say) => `דיווחת על כאב (${areaNames(areas)}). ${say("כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שאת ממשיכה.", "כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שאתה ממשיך.", "כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שממשיכים.")}`;
export const lightText = (say) => say("זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שאת מתחילה.", "זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שאתה מתחיל.", "זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שמתחילים.");

const page = (title, back, ...content) => el("main", { class: "page with-nav" }, el("div", { class: "topbar" }, back, me()), el("h1", { tabindex: "-1" }, title), ...content);

const STATUS = {
  saved: ["cloud-check", "נשמר"], waiting: ["cloud-slash", "נשמר בטלפון, מחכה לחיבור"],
  refused: ["cloud-slash", "נשמר בטלפון, אבל השמירה בחשבון לא הצליחה. ננסה שוב."],
};
// כמה מאגרים: מוצג המצב שהכי דורש תשומת לב
export function syncStatus(...stores) {
  const store = { status: () => ["refused", "waiting", "saved"].find((x) => stores.some((s) => s.status() === x)), subscribe: (listener) => { const stops = stores.map((s) => s.subscribe(listener)); return () => stops.forEach((stop) => stop()); } };
  const line = el("p", { class: "sync", role: "status" });
  let shown;
  const draw = () => { const now = store.status(); if (now === shown) return; shown = now; line.replaceChildren(icon(STATUS[now][0], 22), el("span", {}, STATUS[now][1])); };
  draw();
  const stop = store.subscribe(() => (line.isConnected ? draw() : stop()));
  return line;
}

const lines = (title, items, tag = "ul") => [el("h3", { class: "font-strong mt-2" }, title), el(tag, { class: `${tag === "ol" ? "list-decimal" : "list-disc"} ps-5 stack !gap-1` }, items.map((text) => el("li", {}, text)))];
function guidance(exerciseId) {
  const e = EXERCISES[exerciseId];
  if (!e) return [el("p", { class: "hint" }, "אין עוד הנחיות לתרגיל הזה.")];
  return [e.caution && el("p", { class: "notice" }, e.caution), demoBox(exerciseId, placeToast),
    lines("ביצוע", e.how, "ol"), el("h3", { class: "font-strong mt-2" }, "נשימה"), el("p", {}, e.breath), lines("דגשים", e.cues), lines("טעויות נפוצות", e.mistakes),
    el("p", { class: "hint mt-3" }, "מקורות: ", e.sources.flatMap(([name, url], i) => [i ? ", " : "", el("a", { href: url, target: "_blank", rel: "noopener" }, name, el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)"))])),
    el("p", { class: "hint" }, "הנחיה כללית. לא מחליפה איש מקצוע.")].flat(2).filter(Boolean);
}
// שורה שנפתחת להסבר. key: כדי שתישאר פתוחה כשהמסך מתעדכן
const opens = () => el("span", { class: "turns" }, icon("caret-down", 18));
const more = (key, title, ...content) => el("details", { class: "more", "data-key": key, ontoggle: leaveDemo }, el("summary", { class: "line" }, title, opens()), el("div", { class: "inside" }, ...content));

const warmUp = (first) => more("warm-up", "חימום של 5 דקות",
  el("p", {}, `5 דקות של תנועה קלה, כמו הליכה או אופניים. אחר כך סט אחד קל של ${nameOf(first)}, לפני הסט הראשון. את החימום לא רושמים.`));

// ---- התוכנית השבועית ----
const NOTES = {
  "gym-days": "ביקשת יותר ימי חדר כושר ממספר הימים שבחרת, ולכן יש אימון בכל אחד מהם.",
  "free-days": "בחלק מהימים שבחרת אין אימון. הם נשארים למנוחה.",
  rest: "בימים שבחרת אין 48 שעות מנוחה בין כל שני אימונים של אותם שרירים. כדאי לבחור פחות ימים, או ימים מרוחקים יותר.",
  "few-sets": "במספר הסטים הזה חלק מקבוצות השרירים מקבלות פחות מ-4 סטים בשבוע. זה בסדר להתחלה או לשבוע קל.",
  "few-focus": "בימים רצופים אפשר לאמן את האזור שבחרת פעם אחת בלבד, ולכן הוא מקבל פחות סטים. ימים מרוחקים יותר יאפשרו עוד.",
};

function experienceForm({ say, value, button, submit }) {
  const alert = el("p", { class: "alert", role: "alert" }), send = el("button", { class: "btn", type: "submit" }, button);
  return el("form", { class: "stack", novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    const answer = new FormData(event.target).get("experience");
    alert.textContent = "";
    if (!showProblems(event.target, answer ? {} : { experience: "צריך לבחור תשובה." })) return;
    try { await busy(send, () => submit(answer)); } catch { alert.textContent = "התוכנית לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; }
  } }, choices({ name: "experience", legend: "יש לך ניסיון באימוני כוח?", value, options: [["new", say("אני מתחילה", "אני מתחיל", "אני בתחילת הדרך"), "flower-lotus"], ["some", "יש לי ניסיון", "barbell"]] }),
  el("p", { class: "hint" }, "בתחילת הדרך יש 2 סטים בכל תרגיל, כדי להתרגל בהדרגה. אפשר לשנות בכל רגע."), alert, send);
}

// שורה של אימון או פעילות מהתוכנית. גם ב"היום". לפעילות אין משך ידוע, ולכן גם אין טבעת
// bare: היום כבר כתוב מעל השורה
const picture = (item, i) => (item.id ? iconThumb(activityLook(item.type)) : thumb([], i));
export function planRow(item, i, { bare } = {}) {
  const day = !bare && `יום ${DAYS[item.weekday]}`, line = (...parts) => parts.filter(Boolean).join(", ");
  if (item.type) {
    const videos = videosFor(item), name = planName(item);
    return videos ? el("a", { class: "row", href: videos }, picture(item, i), words(name, line(day, "לבחירת סרטון")), goIcon()) : el("div", { class: "row" }, picture(item, i), words(name, line(day, item.type === "machines" && "אימון בסטודיו")));
  }
  const [title, sub] = splitName(item.name);
  return el("a", { class: "row", href: `#/workouts/session/${item.sessionId}` }, thumb(item.exercises, i), words(title, line(day, sub)), minutesRing(item.minutes));
}

// פעילות מיום ראשון ועד היום: אפשר לסמן, או לפתוח את מה שנרשם. יום שלא סומן נשאר בלי הערה (WRK-07).
// מה שנוסף ביד אפשר גם להעביר ולהסיר (WRK-15)
function weekRow(item, i, { marks, today, bare, remove }) {
  if (!item.type) return planRow(item, i, { bare });
  const date = addDays(sundayOf(today), item.weekday), name = planName(item), day = `יום ${DAYS[item.weekday]}`, key = keyOf(item), done = marks.get(item), more = el("span", { class: "sr-only" }, `: ${name}, ${day}`);
  const row = done ? el("a", { class: "row", href: `#/workouts/activity/${done.id}`, "data-key": `plan-${key}-${item.weekday}` }, picture(item, i), words(name, [!bare && day, "בוצע"].filter(Boolean).join(", ")), el("span", { class: "go text-action" }, icon("check-circle", 24))) : planRow(item, i, { bare });
  const actions = [!done && date <= today && el("a", { class: "btn-text", href: `#/workouts/activity/new/plan/${key}/${date}`, "data-key": `plan-${key}-${item.weekday}` }, icon("check", 22), "לסמן כבוצע", more),
    item.id && el("a", { class: "btn-text", href: `#/workouts/extra/${item.id}`, "data-key": `move-${item.id}` }, "להעביר", more.cloneNode(true)),
    item.id && el("button", { class: "btn-text", type: "button", onclick: () => remove(item) }, "להסיר", more.cloneNode(true))].filter(Boolean);
  return actions.length ? el("div", {}, row, el("div", { class: "row-actions" }, actions)) : row;
}
// יום עם שני אימונים: כותרת אחת, והשורות מתחתיה
function weekList(items, options) {
  const days = new Map();
  for (const item of items) days.set(item.weekday, [...(days.get(item.weekday) ?? []), item]);
  let i = 0;
  return el("ul", { class: "stack !gap-3 wide-2" }, [...days].map(([weekday, mine]) => {
    if (mine.length === 1) return el("li", {}, weekRow(mine[0], i++, options));
    const id = `day-${weekday}`;
    return el("li", { class: "day-group" }, el("div", { class: "head" }, el("h3", { id }, `יום ${DAYS[weekday]}`), el("span", {}, mine.length === 2 ? "שני אימונים" : `${mine.length} אימונים`)),
      el("ul", { class: "stack !gap-2.5", "aria-labelledby": id }, mine.map((item) => el("li", {}, weekRow(item, i++, { ...options, bare: true })))));
  }));
}

// מה נבחר בשאלון ולא נכנס, ולמה (WRK-15)
function whyOut(type, plan) {
  const gym = plan.sessions.length, others = [...new Set((plan.activities ?? []).map(planName))], fell = type === "yoga" ? "לא נכנסה" : "לא נכנס";
  const why = plan.basis.days.length <= gym ? (gym === 1 ? "יום חדר הכושר תפס את היום היחיד שבחרת" : `${gym} ימי חדר כושר תפסו את כל הימים שבחרת`) : `הימים שנשארו כבר תפוסים: ${others.join(", ")}`;
  return `${ACTIVITIES[type][0]} ${fell}, כי ${why}.`;
}

// אימונים ופעילויות ביחד, מהחדש לישן, תחת כותרות זמן. בלי סכום לשבוע, כדי לא להשוות
const MORE = 10;
let shown = MORE;
export const bigNumber = (n, one, many) => el("span", { class: "count big" }, String(n), el("span", {}, n === 1 ? one : many));
// שורות של מה שנרשם, מהחדש לישן. גם בדף של יום
export function logRows({ workouts, activities, plan }, coach) {
  const gym = (w) => { const area = areaOf(w, plan); return area ? coachThumb(coach, area) : iconThumb(GYM_LOOK); }, STATE = { missed: "לא בוצע", in_progress: "אימון פתוח" };
  return [
    ...workouts.map((w) => ({ date: w.date, at: w.startedAt ?? 0, href: `#/workouts/log/${w.id}`, name: w.name, picture: () => gym(w), more: [STATE[w.status]], number: w.status !== "missed" && [setCount(w), "סט", "סטים"] })),
    ...activities.map((a) => ({ date: a.date, at: a.createdAt, href: `#/workouts/activity/${a.id}`, name: activityName(a), picture: () => iconThumb(activityLook(a.type)), more: [a.distanceKm !== undefined && `${a.distanceKm} ק״מ`, `מאמץ ${EFFORTS[a.effort]}`], number: [a.minutes, "דקה", "דקות"] })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
}
export const logRow = (r, when) => el("li", {}, el("a", { class: "row", href: r.href }, r.picture(), words(r.name, [when, ...r.more].filter(Boolean).join(", ")), r.number && bigNumber(...r.number)));
function recent(workouts, activities, plan, coach) {
  const today = TODAY(), rows = logRows({ workouts: workouts.filter((w) => w.status !== "in_progress"), activities, plan }, coach);
  if (!rows.length) return null;
  const row = (r) => logRow(r, showDate(r.date));
  const lists = el("div", { class: "stack" }), button = el("button", { class: "btn-text self-start !px-0", type: "button", "data-key": "more-past", onclick: () => { const from = shown; shown += MORE; draw(); lists.querySelectorAll("a")[from].focus(); } }, "להציג עוד");
  const draw = () => {
    const groups = new Map();
    for (const r of rows.slice(0, shown)) { const title = periodOf(r.date, today); groups.set(title, [...(groups.get(title) ?? []), r]); }
    lists.replaceChildren(...[...groups].map(([title, items], i) => el("div", { class: "stack !gap-2" }, el("h3", { id: `past-${i}`, class: "font-strong" }, title), el("ul", { class: "stack !gap-3", "aria-labelledby": `past-${i}` }, items.map(row)))));
    button.hidden = rows.length <= shown;
  };
  draw();
  return el("section", { class: "stack", "aria-labelledby": "past" }, el("h2", { id: "past" }, "אימונים אחרונים"), lists, button);
}

// שתי הכניסות מעל "השבוע שלי", גם כשעוד אין תוכנית: סרטונים (WRK-06) והוספת פעילות (WRK-13). קישורים בלבד, ושום דבר לא נטען מ-YouTube
const tile = (href, look, name, text, key) => el("a", { class: "card tile", href, "data-key": key }, iconThumb(look), words(name, text));
const entries = () => el("div", { class: "duo" }, tile("#/workouts/videos", ["monitor-play", 1], "סרטונים", "יוגה, פילאטיס וכוח", "videos"), tile("#/workouts/activity/new", ["plus", 2], "הוספת פעילות", "הליכה, ריצה ועוד", "add-activity"));

export function week({ profile, store, activities, extras, draw, redraw }) {
  const say = speak(profile.address), plan = store.plan(), today = TODAY(), screen = (...content) => el("main", { class: "page with-nav" }, headline("אימונים"), ...content);
  const past = () => [recent(store.workouts(), activities.list(), plan, coachOf(profile)), syncStatus(store, activities, extras)], noPlan = (...content) => screen(...content, entries(), ...past());
  if (!store.loaded() && !plan) return screen(el("p", { role: "status" }, "טוענים את התוכנית…"), entries());

  const missing = profile.partial ? [] : missingAnswers(profile);
  const askAnswers = () => el("div", { class: "card stack" }, el("p", {}, `כדי לבנות תוכנית חסרים ${missing.length > 1 ? "ימי האימון וסוגי האימון" : missing[0] === "schedule" ? "ימי האימון" : "סוגי האימון"}.`),
    el("a", { class: "btn", href: `#/start/${missing[0]}` }, "להשלמה בשאלון"));
  const build = async (experience, old) => {
    const answers = { experience, since: today };
    await store.replacePlan(old ? rebuildPlan(old, profile, answers) : buildPlan(profile, answers).plan);
    extras.keepSkips(profile.workoutTypes ?? []);
    draw();
    // החזרה לתוכנית הקודמת במדויק
    if (old) offerUndo("התוכנית עודכנה.", () => store.replacePlan(old).then(draw, () => offerUndo("הביטול לא הצליח. צריך חיבור לאינטרנט.", () => {})));
  };

  if (!plan) {
    if (missing.length) return noPlan(askAnswers());
    if (profile.partial) return noPlan(el("p", { class: "notice" }, "עוד אין תוכנית. כדי לבנות אותה צריך חיבור לאינטרנט."));
    if (needsExperience(profile)) return noPlan(el("div", { class: "stack" }, el("p", {}, "שאלה אחת לפני שהתוכנית נבנית."), experienceForm({ say, button: "בניית התוכנית", submit: (answer) => build(answer) })));
    const alert = el("p", { class: "alert", role: "alert" });
    const send = el("button", { class: "btn", type: "button", onclick: async () => { alert.textContent = ""; try { await busy(send, () => build(undefined)); } catch { alert.textContent = "התוכנית לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; } } }, "בניית התוכנית");
    return noPlan(el("p", {}, "התוכנית נבנית מהימים ומסוגי האימון שבחרת בשאלון."), alert, send);
  }

  const workouts = store.workouts(), pain = painNow(workouts, today), open = workouts.find((w) => w.status === "in_progress");
  const known = !profile.partial && plan.basis?.light !== undefined, changed = !profile.partial && (known ? answersChanged(plan, profile) : !plan.basis);
  const notes = known && !changed ? buildPlan(profile, plan.basis).notes : [];
  const alert = el("p", { class: "alert", role: "alert" });
  const renew = (text, experience) => { const button = el("button", { class: "btn btn-outline", type: "button", "data-key": "renew", onclick: async () => { alert.textContent = ""; try { await busy(button, () => build(experience, plan)); } catch { alert.textContent = "התוכנית לא התעדכנה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; } } }, text); return button; };
  // ניסיון שלא ידוע: לא בונים לפי ניחוש
  const experience = plan.basis?.experience, canRenew = !missing.length && (experience || !needsExperience(profile));

  const { sessions } = thisWeek(plan, store.weeks(), workouts, today), added = extras.items(), full = withExtras(plan, added), log = activities.list(), sunday = sundayOf(today);
  const days = [...sessions, ...full.activities].sort((a, b) => a.weekday - b.weekday), marks = new Map(DAYS.flatMap((_, weekday) => [...marksOn(full.activities.filter((a) => a.weekday === weekday), log, addDays(sunday, weekday))]));
  const again = (undo, key) => () => { undo(); if (location.hash === "#/workouts") redraw(key); };
  const remove = (item) => { const undo = extras.drop(item.id); redraw("add-extra"); offerUndo(`הפעילות הוסרה מהשבוע: ${inLine(planName(item))}.`, again(undo, `move-${item.id}`)); };
  const skip = (type) => { const undo = extras.skip(type); redraw("add-extra"); offerUndo(`${ACTIVITIES[type][0]}: הוויתור נשמר.`, again(undo, `skip-${type}`)); };
  const out = known && !changed ? leftOut(plan, extras.state()) : [], rest = restLine(added, sessions);
  return screen(
    pain.areas.length > 0 && el("p", { class: "notice" }, painText(pain.areas, say)),
    known && plan.basis.light && el("p", { class: "notice" }, lightText(say)),
    open && el("a", { class: "btn", href: `#/workouts/log/${open.id}` }, `להמשיך את האימון: ${open.name}`),
    changed && (missing.length ? askAnswers() : el("div", { class: "card stack" }, el("p", {}, plan.basis ? "התשובות בשאלון השתנו מאז שהתוכנית נבנתה. אפשר לעדכן אותה, והמשקלים שנרשמו יישארו." : "התוכנית הזאת לא נבנתה מהשאלון. אפשר להחליף אותה בתוכנית לפי התשובות שלך."),
      canRenew ? renew("עדכון התוכנית", experience) : experienceForm({ say, button: "עדכון התוכנית", submit: (answer) => build(answer, plan) }))),
    canStepUp(plan, profile, today, pain.areas.length > 0) && el("div", { class: "card stack" }, el("h2", {}, "לעבור ל-3 סטים?"),
      el("p", {}, "עברו שבועיים מאז שהתחלת עם 2 סטים בכל תרגיל. אם הולך טוב, אפשר לעלות. אפשר גם להישאר ככה, וההצעה תחכה כאן."), renew("מעבר ל-3 סטים", "some")),
    alert, entries(),
    el("section", { class: "stack", "aria-labelledby": "week" }, el("h2", { id: "week" }, "השבוע שלי"), isAdapted(plan, store.weeks(), today) && el("p", { class: "hint" }, "השבוע הזה מותאם לפי הצעה שאישרת. ", el("a", { href: "#/agent" }, "להצעה")), weekList(days, { marks, today, remove }),
      rest && el("p", { class: "hint" }, rest), el("a", { class: "btn btn-outline", href: "#/workouts/extra/new", "data-key": "add-extra" }, icon("plus", 22), "להוסיף לשבוע שלי")),
    out.length > 0 && el("section", { class: "stack", "aria-labelledby": "left-out" }, el("h2", { id: "left-out" }, "מה לא נכנס"), out.map((type) => el("div", { class: "card stack" }, el("p", {}, whyOut(type, plan)),
      el("div", { class: "out-actions" }, el("a", { class: "btn btn-outline", href: `#/workouts/extra/new/${planned(type)}` }, "להוסיף ליום", el("span", { class: "sr-only" }, `: ${ACTIVITIES[type][0]}`)),
        el("button", { class: "btn-text", type: "button", "data-key": `skip-${type}`, onclick: () => skip(type) }, "לוותר", el("span", { class: "sr-only" }, ` על ${ACTIVITIES[type][0]}`)))))),
    notes.map((note) => NOTES[note] && el("p", { class: "hint" }, NOTES[note])),
    (out.length > 0 || notes.some((note) => ["rest", "gym-days", "few-focus"].includes(note))) && el("a", { class: "btn-text self-start !px-0", href: "#/start/schedule" }, "שינוי הימים"),
    experience && !changed && !profile.partial && more("experience", `ניסיון: ${experience === "new" ? say("אני מתחילה", "אני מתחיל", "אני בתחילת הדרך") : "יש לי ניסיון"}. שינוי`,
      experienceForm({ say, value: experience, button: "שמירה", submit: (answer) => (answer === experience ? draw() : build(answer, plan)) })),
    ...past());
}

// ---- אימון מהתוכנית, לפני שמתחילים ----
// שם האימון, והשורה שמתחתיו
const intro = (name, ...rest) => { const [title, sub] = splitName(name); return [el("h1", { tabindex: "-1", "data-key": "title" }, title), el("p", { class: "text-muted font-medium -mt-2.5" }, [sub && `${sub}.`, ...rest].filter(Boolean).join(" "))]; };

export function session({ profile, store, go }, sessionId) {
  const workouts = store.workouts(), plan = store.plan(), item = plan && (comingUp(plan, store.weeks(), workouts, TODAY()).find((s) => s.sessionId === sessionId) ?? plan.sessions.find((s) => s.sessionId === sessionId));
  if (!item) return null;
  const open = workouts.find((w) => w.status === "in_progress"), pain = painNow(workouts, TODAY()), tools = equipment(item.exercises), focus = focusOf(item.exercises);
  const start = () => {
    const workout = startWorkout(item, { today: TODAY(), now: Date.now(), random: store.newId() });
    store.saveWorkout(workout);
    go(`workouts/log/${workout.id}/exercise/${workout.exercises[0].exerciseId}`);
  };
  const row = (e, i) => el("li", { class: "more" },
    el("details", { "data-key": `${e.exerciseId}-guide`, ontoggle: leaveDemo }, el("summary", { class: "row" }, thumb([e], i),
      words(nameOf(e), targetText(e), el("span", {}, `${restText(e)} `, el("span", { class: "how" }, "איך עושים", el("span", { class: "sr-only" }, " את התרגיל"), "?", opens()))), minutesRing(exerciseMinutes(e))),
    el("div", { class: "inside" }, guidance(e.exerciseId))),
    e.weightKg > 0 && el("p", { class: "hint px-4 pb-3" }, `${item.adapted ? "המשקל שאישרת לשבוע הזה" : "בפעם הקודמת"}: עד ${e.weightKg} ק״ג`),
    hurts(e, pain) && el("p", { class: "notice mx-2 mb-2" }, `דווח כאב באזור הזה (${areaNames(pain.areas)}). לא מעלים בו עומס.`));
  return heroScreen({ head: hero("details", coachOf(profile), backTo("#/workouts", "לתוכנית"), me()) },
    intro(item.name, `יום ${DAYS[item.weekday]}${item.start ? `, ${item.start}` : ""}.`, "מתחילים ב-5 דקות חימום."),
    facts([["clock", `${item.minutes} דקות`, "משך משוער"], ["stack", count(item.exercises.reduce((sum, e) => sum + e.sets, 0), "סט אחד", "סטים"), "סך הכול"], tools && ["barbell", tools, "ציוד"], focus && ["target", focus, "מיקוד"]]),
    warmUp(item.exercises[0]),
    el("section", { class: "part", "aria-labelledby": "exercises" }, el("h2", { id: "exercises" }, "התרגילים"), el("ol", { class: "stack !gap-3" }, item.exercises.map(row))),
    open && open.sessionId !== sessionId && el("p", { class: "notice" }, `יש אימון פתוח: ${open.name}. קודם מסיימים אותו.`),
    el("div", { class: "dock" }, open ? el("a", { class: "btn", href: `#/workouts/log/${open.id}` }, "להמשיך את האימון")
      : el("button", { class: "btn", type: "button", onclick: start }, "להתחיל את האימון")));
}

// ---- אימון שהתחיל: הסקירה, ומסך לכל תרגיל ----
// שמירה, ו"ביטול" שמחזיר את האימון בדיוק למצב הקודם
function editor({ store, id, today, redraw }) {
  const current = () => store.workout(id);
  function save(next) {
    store.saveWorkout(next);
    if (next.status === "done" && store.plan()) store.changePlan(weightChanges(store.plan(), next, painNow(store.workouts(), today)));
  }
  return {
    current,
    change(next, text, focus, undone) {
      const before = current();
      save(next);
      offerUndo(text, () => { undone?.(); save(before); redraw(focus); });
      redraw(focus); // אחרי ההודעה, כדי שהגלילה תתחשב במקום שלה
    },
  };
}
const recentEnough = (workout, today) => (Date.parse(today) - Date.parse(workout.date)) / 864e5 <= PAIN_DAYS;
const painLink = (id) => el("a", { class: "btn btn-outline", href: `#/workouts/log/${id}/pain` }, icon("first-aid", 22), "דיווח על כאב");
const painNotice = (workout, say) => { const areas = [...new Set(workout.pain.map((p) => p.area))]; return areas.length > 0 && el("p", { class: "notice", "data-key": "pain-notice", tabindex: "-1" }, painText(areas, say)); };

export function logging({ profile, store, go, draw }, id) {
  const workout = store.workout(id);
  if (!workout) return null;
  const say = speak(profile.address), today = TODAY(), active = workout.status === "in_progress", rest = active && restBox(id);
  function finish() {
    const plan = store.plan();
    rest.stop();
    if (!hasContent(workout) && store.dropWorkout(id)) { hideToast(); return go("workouts"); }
    const changes = plan ? weightChanges(plan, workout, painNow(store.workouts(), today)) : [];
    store.saveWorkout(finishWorkout(workout)); if (plan) store.changePlan(changes);
    draw();
    // גם המשקלים בתוכנית חוזרים למה שהיו
    offerUndo("האימון נשמר.", () => { store.saveWorkout(workout); store.changePlan(changes.map(({ exerciseId, was }) => ({ type: "weight", exerciseId, weightKg: was }))); draw(); });
  }
  const row = (e, i) => {
    const target = !e.replacedBy && e.target?.sets, sets = e.sets.length;
    const detail = e.replacedBy ? `הוחלף ב${EXERCISES[e.replacedBy]?.name ?? "תרגיל אחר"}. הסטים שנרשמו נשמרו.` : active && e.target ? targetText({ exerciseId: e.exerciseId, ...e.target }) : null;
    return el("li", { "data-exercise": e.exerciseId }, el("a", { class: "row", href: `#/workouts/log/${id}/exercise/${e.exerciseId}` }, thumb([e], i),
      words(nameOf(e), detail, !active && e.sets.map((set) => setText(e.exerciseId, set))),
      el("span", { class: "count" }, target ? `${sets} מתוך ${target}` : String(sets), el("span", {}, sets === 1 && !target ? "סט" : "סטים"))));
  };
  return heroScreen({ head: hero("details", coachOf(profile), backTo("#/workouts", "לתוכנית"), me()) },
    intro(workout.name, `${showDate(workout.date)}.`, active ? "האימון פתוח." : workout.status === "missed" ? "לא נרשמו סטים." : `בוצע. ${count(setCount(workout), "נרשם סט אחד", "סטים נרשמו")}.`),
    syncStatus(store), painNotice(workout, say), rest && rest.root,
    active && workout.exercises[0] && warmUp(workout.exercises[0]),
    workout.exercises.length > 0 && el("section", { class: "part", "aria-labelledby": "exercises" }, el("h2", { id: "exercises" }, "התרגילים"), el("ol", { class: "stack !gap-3" }, workout.exercises.map(row))),
    recentEnough(workout, today) && painLink(id),
    active && el("div", { class: "dock" }, el("button", { class: "btn", type: "button", "data-key": "finish", onclick: finish }, hasContent(workout) ? "סיום האימון" : "ביטול האימון")));
}

const STEP_KG = 2.5;
// מה שהוקלד ועוד לא נשמר, כדי שיציאה לפרופיל או לתרגיל אחר לא תמחק אותו. בזיכרון בלבד
const typed = new Map();
export const forgetTyped = () => { typed.clear(); shown = MORE; };
export function exercise({ profile, store, draw }, id, exerciseId) {
  if (!store.workout(id)?.exercises.some((e) => e.exerciseId === exerciseId)) return null;
  const today = TODAY(), rest = restBox(id), top = el("div", { class: "contents" }), end = el("div", { class: "contents" }), foot = el("div", { class: "dock" });
  const { load, unit } = EXERCISES[exerciseId] ?? { load: "המשקל" }, weightName = `${exerciseId}-weight`, repsName = `${exerciseId}-reps`, saveName = `${exerciseId}-save`, titleName = `${exerciseId}-title`;
  const kind = unit === "seconds" ? "seconds" : "reps", label = { seconds: "שניות", steps: "צעדים" }[unit] ?? "חזרות";
  // ההסבר נבנה פעם אחת, ולכן הדגמה שמתנגנת לא נעצרת כששומרים סט
  const guide = more(`${exerciseId}-guide`, "איך עושים את התרגיל", guidance(exerciseId));
  const body = el("div", { class: "stack" }, top, el("div", { class: "contents toast-spot" }), guide, end);
  let editing = null, extra = false; // הסט שמתקנים, וסט מעבר ליעד
  const { current, change } = editor({ store, id, today, redraw });
  const withSets = (sets) => { const workout = current(); return { ...workout, exercises: workout.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, sets } : e)) }; };

  const typedKey = (at) => `${id}/${exerciseId}/${at}`;
  const keepTyped = (form, at) => { if (editing === null) typed.set(typedKey(at), [weightName, repsName].map((name) => form.elements[name]?.value)); };

  function submit(event, e, at, previous) {
    event.preventDefault();
    const form = event.target, old = editing !== null, weightKg = load ? readNumber(form, weightName) ?? 0 : 0, reps = readNumber(form, repsName), problems = {};
    if (!(weightKg >= LIMITS.weightKg[0] && weightKg <= LIMITS.weightKg[1])) problems[weightName] = `מספר בין 0 ל-${LIMITS.weightKg[1]}, או שדה ריק.`;
    if (!Number.isInteger(reps) || reps < LIMITS[kind][0] || reps > LIMITS[kind][1]) problems[repsName] = `מספר שלם בין ${LIMITS[kind][0]} ל-${LIMITS[kind][1]}.`;
    if (!showProblems(form, problems)) return;
    const set = { reps, weightKg: Math.round(weightKg * 100) / 100 }, fromField = document.activeElement?.tagName === "INPUT";
    const next = withSets(old ? e.sets.map((s, i) => (i === at ? set : s)) : [...e.sets, set]);
    if (!old) typed.delete(typedKey(at));
    editing = null; extra = false;
    const risky = hurts(e, painNow(store.workouts(), today)) && isIncrease(set, previous);
    // נשארו סטים: המיקוד נשאר ברישום. הסתיימו: עובר לכפתור שלמטה
    const left = !e.target || next.exercises.find((x) => x.exerciseId === exerciseId).sets.length < e.target.sets;
    change(next, `${old ? "הסט עודכן" : `סט ${at + 1} נשמר`}.${risky ? " זה יותר מהפעם הקודמת, באזור שדווח בו כאב." : ""}`, !left ? "onward" : fromField ? (load ? weightName : repsName) : saveName, () => rest.forget(exerciseId, at));
    if (old) return;
    pop(body.querySelector(`[data-key="${exerciseId}-edit-${at}"] .tick`));
    if (needsRest(current(), exerciseId)) rest.start({ exerciseId, set: at, sec: e.target.restSec }); else rest.stop();
    showNow(); // הטיימר שהופיע הזיז את השורה
  }
  function remove(e, at) {
    editing = null;
    rest.forget(exerciseId, at);
    change(withSets(e.sets.filter((_, i) => i !== at)), `סט ${at + 1} נמחק.`, titleName);
  }

  // המשקל: שדה גדול, ופלוס ומינוס. לא מציעים מספר. המשקל מהסט הקודם היום נשאר, כי הוא נרשם עכשיו
  function weightBox(value, lastId) {
    const input = el("input", { class: "input", type: "number", inputmode: "decimal", step: "any", min: "0", autocomplete: "off", id: weightName, name: weightName, placeholder: "0", "aria-describedby": `${lastId} ${weightName}-problem`, "data-key": weightName });
    input.value = value ?? "";
    const heard = el("p", { class: "sr-only", role: "status" });
    const press = (by) => {
      const now = input.valueAsNumber || 0;
      input.value = Math.round(Math.min(LIMITS.weightKg[1], Math.max(0, now + by)) * 100) / 100 || "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      heard.textContent = input.value ? `${input.value} ק״ג` : "בלי משקל";
    };
    const button = (name, by, text) => el("button", { class: "btn-square", type: "button", "aria-label": text, "data-key": `${exerciseId}-${name}`, onclick: () => press(by) }, icon(name, 24));
    return el("div", { class: "weigh stack !gap-1.5" }, el("div", { class: "kg" }, button("minus", -STEP_KG, `פחות ${STEP_KG} ק״ג`),
      el("div", { class: "field" }, el("div", { class: "field-box" }, input), el("label", { for: weightName }, el("span", { class: "sr-only" }, "משקל ב"), "ק״ג")),
      button("plus", STEP_KG, `עוד ${STEP_KG} ק״ג`)), heard,
    el("p", { class: "problem", id: `${weightName}-problem` }), el("p", { class: "hint text-center" }, `רושמים: ${load}. שדה ריק: בלי משקל.`));
  }

  function setsForm(e, active, previous) {
    const at = editing ?? e.sets.length, old = e.sets[editing], wanted = e.target?.sets ?? Infinity, goal = e.target && amount(exerciseId, e.target.reps);
    const kept = old ? undefined : typed.get(typedKey(at));
    const writing = old || (active && (e.sets.length < wanted || extra)), lastId = `${exerciseId}-last`;
    const no = (i) => el("span", { class: "no" }, el("span", { class: "sr-only" }, "סט "), String(i + 1));
    const done = (set, i) => el("li", {}, el("button", { class: "set set-done", type: "button", "data-key": `${exerciseId}-edit-${i}`, onclick: () => { editing = i; redraw(load ? weightName : repsName); } },
      no(i), el("span", { class: "what" }, setText(exerciseId, set)), el("span", { class: "sr-only" }, " בוצע. תיקון"), el("span", { class: "tick" }, icon("check", 26))));
    const now = () => {
      const input = el("input", { class: "input", type: "number", inputmode: "numeric", step: "any", autocomplete: "off", id: repsName, name: repsName, "aria-describedby": `${lastId} ${goal ? `${repsName}-goal ` : ""}${repsName}-problem`, "data-key": repsName });
      input.value = old?.reps ?? kept?.[1] ?? "";
      return el("li", {}, el("div", { class: "set set-now" }, no(at),
        el("div", { class: "field-box" }, input), el("span", { class: "what" }, el("label", { for: repsName }, label), goal && el("span", { class: "goal", id: `${repsName}-goal` }, `היעד: ${goal}`)),
        el("button", { class: "btn", type: "submit", "data-key": saveName }, old ? "שמירת התיקון" : ["שמירה", el("span", { class: "sr-only" }, ` של סט ${at + 1}`)])),
      el("p", { class: "problem mt-1", id: `${repsName}-problem` }),
      old && el("div", { class: "flex flex-wrap" }, el("button", { class: "btn-text", type: "button", onclick: () => remove(e, at) }, icon("trash", 22), "מחיקת הסט"),
        el("button", { class: "btn-text", type: "button", onclick: () => { editing = null; redraw(`${exerciseId}-edit-${at}`); } }, "בלי לשנות")));
    };
    const rows = e.sets.map((set, i) => (i === editing ? now() : done(set, i)));
    if (writing && !old) rows.push(now());
    if (active && e.target) for (let i = rows.length; i < wanted; i++) rows.push(el("li", { class: "set set-next" }, no(i), el("span", { class: "what" }, `היעד: ${goal}`)));
    return el("form", { class: "stack !gap-3", novalidate: true, oninput: (event) => keepTyped(event.currentTarget, at), onsubmit: (event) => submit(event, e, at, previous) },
      writing && load && weightBox(old ? old.weightKg || undefined : kept?.[0] ?? (e.sets.at(-1)?.weightKg || undefined), lastId),
      rows.length > 0 && el("ol", { class: "sets" }, rows),
      active && !writing && el("button", { class: "btn-text self-start", type: "button", "data-key": `${exerciseId}-extra`, onclick: () => { extra = true; redraw(load ? weightName : repsName); } }, icon("plus", 22), "עוד סט"));
  }

  // ההודעה עם "ביטול" יושבת למטה. השורה שרושמים בה נשארת מעליה
  const showNow = () => { body.querySelector(".set-now, .sets > :last-child")?.scrollIntoView({ block: "nearest" }); if (body.contains(toast)) toast.scrollIntoView({ block: "nearest" }); };

  function redraw(focus) {
    if (!body.isConnected && focus) return draw(); // "ביטול" אחרי שעברו למסך אחר
    const workout = current(), e = workout?.exercises.find((x) => x.exerciseId === exerciseId);
    if (!e) return draw();
    const list = workout.exercises.filter((x) => !x.replacedBy || x === e), place = list.indexOf(e), active = workout.status === "in_progress" && !e.replacedBy;
    const pain = painNow(store.workouts(), today), previous = previousSets(store.workouts(), exerciseId, workout), last = previousSet(previous, editing ?? e.sets.length);
    const sore = hurts(e, pain), above = sore && e.sets.some((s) => isIncrease(s, previous));
    const none = `עוד אין רישום קודם.${load ? " כדאי לבחור משקל קל ונוח." : ""}`;
    top.replaceChildren(...[
      el("div", { class: "exercise-title" },
        el("div", {}, el("p", { class: "hint" }, e.replacedBy ? "תרגיל שהוחלף" : `תרגיל ${place + 1} מתוך ${list.length}`), el("h1", { tabindex: "-1", "data-key": titleName }, nameOf(e))),
        last && el("p", { class: "last", id: `${exerciseId}-last` }, el("span", { class: "hint block" }, "בפעם הקודמת: "), el("strong", {}, setText(exerciseId, last)))),
      e.target && !e.replacedBy && el("p", { class: "text-muted font-medium -mt-2" }, `${targetText({ exerciseId, ...e.target })}. ${restText(e.target)}.`),
      !last && el("p", { class: "hint -mt-2", id: `${exerciseId}-last` }, none),
      e.replacedBy && el("p", { class: "notice" }, `הוחלף ב${EXERCISES[e.replacedBy]?.name ?? "תרגיל אחר"}. הסטים שנרשמו נשמרו.`),
      sore && active && el("p", { class: "notice" }, `דווח כאב באזור הזה (${areaNames(pain.areas)}). לא מעלים בו עומס, ואפשר לדלג על התרגיל.`),
      above && el("p", { class: "alert" }, "נרשם יותר מהפעם הקודמת, באזור שדווח בו כאב. הרישום נשמר. עדיף להוריד עומס, ולפנות לאיש או אשת מקצוע."),
      // מעל הרישום, כדי שהכפתור שלמטה לא יסתיר אותו (WRK-12)
      workout.status === "in_progress" && rest.root,
      setsForm(e, active, previous), syncStatus(store)].filter(Boolean));
    end.replaceChildren(...[active && EXERCISES[exerciseId] && el("a", { class: "btn btn-outline", href: `#/workouts/log/${id}/swap/${exerciseId}`, "data-key": `${exerciseId}-swap` }, icon("swap", 22), "החלפת התרגיל"),
      recentEnough(workout, today) && painLink(id)].filter(Boolean));
    const to = (x) => `#/workouts/log/${id}/exercise/${x.exerciseId}`, before = list[place - 1], after = list[place + 1];
    foot.replaceChildren(...[before && el("a", { class: "btn-square", href: to(before), "aria-label": `לתרגיל הקודם: ${nameOf(before)}` }, icon("arrow-right", 24)),
      el("a", { class: "btn", "data-key": "onward", href: after ? to(after) : `#/workouts/log/${id}` }, after ? "לתרגיל הבא" : "לסקירת האימון")].filter(Boolean));
    if (focus) showNow();
    if (focus) (document.querySelector(`[data-key="${focus}"]`) ?? document.querySelector("h1"))?.focus({ preventScroll: focus !== "title" && focus !== weightName && focus !== repsName });
  }
  redraw();
  return heroScreen({ head: hero("exercise", coachOf(profile), backTo(`#/workouts/log/${id}`, "חזרה לסקירת האימון"), me()) }, body, foot);
}

// ---- החלפה (WRK-05) ----
export function swap({ profile, store, back: leave }, id, exerciseId) {
  const workout = store.workout(id), e = workout?.exercises.find((x) => x.exerciseId === exerciseId && !x.replacedBy);
  if (!e || workout.status !== "in_progress" || !EXERCISES[exerciseId]) return null;
  const pain = painNow(store.workouts(), TODAY()), planned = store.plan()?.sessions.find((s) => s.sessionId === workout.sessionId)?.exercises.map((x) => x.exerciseId) ?? [];
  const options = alternatives(exerciseId, workout.exercises.map((x) => x.exerciseId), { pain, profile });
  const home = `workouts/log/${id}/exercise/`, link = backTo(`#/${home}${exerciseId}`, "לאימון"), group = GROUPS[EXERCISES[exerciseId].group];
  const lasting = planned.includes(exerciseId);
  const submit = (event) => {
    event.preventDefault();
    const answers = new FormData(event.target), to = answers.get("to"), scope = answers.get("scope"), problems = {};
    if (!to) problems.to = "צריך לבחור תרגיל.";
    if (lasting && !scope) problems.scope = "צריך לבחור לכמה זמן.";
    if (!showProblems(event.target, problems)) return;
    const next = swapIn(workout, exerciseId, to), forever = scope === "always" && !planned.includes(to);
    const lastTime = previousSets(store.workouts(), to, workout), weightKg = lastTime ? Math.max(...lastTime.sets.map((s) => s.weightKg)) : 0;
    const old = store.plan()?.sessions.find((s) => s.sessionId === workout.sessionId)?.exercises.find((x) => x.exerciseId === exerciseId)?.weightKg ?? 0;
    store.saveWorkout(next);
    if (forever) store.changePlan([{ type: "swap", sessionId: workout.sessionId, from: exerciseId, to, weightKg }]);
    leave(home + to, `${to}-title`);
    offerUndo(`${EXERCISES[to].name} במקום ${e.name}.`, () => {
      store.saveWorkout(workout);
      if (forever) store.changePlan([{ type: "swap", sessionId: workout.sessionId, from: to, to: exerciseId, weightKg: old }]);
      leave(home + exerciseId, `${exerciseId}-title`);
    });
  };
  const describe = (to) => el("span", {}, EXERCISES[to].name, EXERCISES[to].caution && el("span", { class: "block text-small font-body" }, EXERCISES[to].caution));
  return page(`החלפת ${e.name}`, link, el("p", {}, `תרגילים לאותם שרירים: ${group}.${e.sets.length ? " הסטים שכבר נרשמו נשארים." : ""}`),
    options.length < MIN_OPTIONS && el("p", { class: "notice" }, options.length ? "יש רק חלופה אחת שמתאימה לאימון הזה. שאר התרגילים כבר באימון, או לא מתאימים עכשיו." : "אין חלופה שמתאימה לאימון הזה. אפשר לדלג על התרגיל."),
    options.length > 0 && el("form", { class: "stack", novalidate: true, onsubmit: submit },
      choices({ name: "to", legend: "במקומו", options: options.map((to) => [to, describe(to), "barbell"]) }),
      lasting && choices({ name: "scope", legend: "לכמה זמן", options: [["today", "רק היום", "calendar-check"], ["always", "גם בפעמים הבאות", "repeat"]] }),
      el("button", { class: "btn", type: "submit" }, "החלפה")));
}

// ---- דיווח כאב (WRK-09, SAF-05). בלי אבחנה ובלי טקסט חופשי ----
export function painReport({ profile, store, back: leave }, id) {
  const workout = store.workout(id), say = speak(profile.address);
  if (!workout) return null;
  const reported = new Set(workout.pain.map((p) => p.area)), areas = Object.entries(PAIN_AREAS).filter(([area]) => !reported.has(area)), home = `workouts/log/${id}`;
  const submit = (event) => {
    event.preventDefault();
    const answers = new FormData(event.target), area = answers.get("area"), exerciseId = answers.get("exercise");
    if (!showProblems(event.target, area ? {} : { area: "צריך לבחור אזור." })) return;
    const now = store.workout(id);
    // השליחה מחכה עד שהזמן ל"ביטול" עובר, כי דיווח שהגיע לשרת כבר לא נמחק
    store.saveWorkout({ ...now, pain: [...now.pain, { area, ...(exerciseId && { exerciseId }) }] }, { hold: UNDO_MS + 1000 });
    leave(home, "pain-notice");
    offerUndo("הדיווח נשמר.", () => { const latest = store.workout(id); store.saveWorkout({ ...latest, pain: latest.pain.filter((p) => p.area !== area) }); leave(home, "title"); });
  };
  return page("דיווח על כאב", backTo(`#/${home}`, "לאימון"),
    el("p", { class: "notice" }, say("אם כואב לך עכשיו, כדאי לעצור.", "אם כואב לך עכשיו, כדאי לעצור.", "אם כואב עכשיו, כדאי לעצור.")),
    !areas.length ? el("p", {}, "כל האזורים כבר דווחו באימון הזה.") : el("form", { class: "stack", novalidate: true, onsubmit: submit },
      choices({ name: "area", legend: "איפה כואב?", options: areas.map(([area, [name]]) => [area, name, "first-aid"]) }),
      selectField({ name: "exercise", label: "באיזה תרגיל? (לא חובה)", icon: "barbell", value: "", options: [["", "לא בתרגיל מסוים"], ...workout.exercises.map((e) => [e.exerciseId, nameOf(e)])] }),
      el("p", { class: "hint" }, `במשך ${PAIN_DAYS} יום לא נעלה את העומס באזור הזה, וגם הסוכן לא יציע להעלות. אפשר לבטל את הדיווח מיד אחרי השמירה, ולא אחר כך. זו לא אבחנה.`),
      el("button", { class: "btn", type: "submit" }, "שמירת הדיווח")));
}
