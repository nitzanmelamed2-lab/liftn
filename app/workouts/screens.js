// מסכי האימונים: התוכנית, אימון, רישום, החלפה ודיווח כאב (WRK-01 עד WRK-05, WRK-08, WRK-09).
import { el, icon } from "../ui/dom.js";
import { busy, choices, numberField, readNumber, selectField, showProblems } from "../ui/form.js";
import { speak } from "../onboarding/flow.js";
import { EXERCISES, GROUPS } from "./exercises.js";
import { answersChanged, buildPlan, canStepUp, missingAnswers, needsExperience, rebuildPlan } from "./plan.js";
import {
  LIMITS, MIN_OPTIONS, PAIN_AREAS, PAIN_DAYS, alternatives, finishWorkout, hasContent, hurts, isIncrease, painNow, previousSet, previousSets,
  setCount, startWorkout, swapIn, todayInIsrael, weightChanges,
} from "./log.js";

export const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const ACTIVITIES = { yoga: ["יוגה", "flower-lotus"], "home-pilates": ["פילאטיס בבית", "house-line"], machines: ["פילאטיס מכשירים", "person-simple-tai-chi"] };
const TODAY = () => todayInIsrael();
const showDate = (date) => new Date(date).toLocaleDateString("he-IL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "numeric" });

// ---- "ביטול" ל-6 שניות (UX-01) ----
const UNDO_MS = 6000, toast = el("div", { class: "toast", role: "status" });
let toastTimer;
export function hideToast() { clearTimeout(toastTimer); toast.replaceChildren(); }
function offerUndo(text, undo) {
  if (!toast.isConnected) document.body.append(toast);
  clearTimeout(toastTimer);
  toast.replaceChildren(el("span", { class: "grow" }, text), el("button", { class: "btn-text", type: "button", onclick: () => { hideToast(); undo(); } }, "ביטול"));
  toastTimer = setTimeout(hideToast, UNDO_MS);
}

// ---- טקסטים משותפים ----
export const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const amount = (exerciseId, n) => {
  const { unit, perSide } = EXERCISES[exerciseId] ?? {};
  const text = unit === "seconds" ? count(n, "שנייה אחת", "שניות") : unit === "steps" ? count(n, "צעד אחד", "צעדים") : count(n, "חזרה אחת", "חזרות");
  return perSide ? `${text} לכל צד` : text;
};
const setText = (exerciseId, { weightKg, reps }) => {
  const weight = weightKg ? `${weightKg} ק״ג` : EXERCISES[exerciseId]?.load || !EXERCISES[exerciseId] ? "בלי משקל" : "";
  return [weight, amount(exerciseId, reps)].filter(Boolean).join(", ");
};
export const nameOf = (e) => EXERCISES[e.exerciseId]?.name ?? e.name ?? "תרגיל";
const targetText = (e) => `${count(e.sets, "סט אחד", "סטים")} × ${amount(e.exerciseId, e.reps)}`;
const restText = (e) => `מנוחה ${e.restSec} שניות`;
const areaNames = (areas) => areas.map((area) => PAIN_AREAS[area]?.[0] ?? "אזור אחר").join(", ");
export const painText = (areas, say) => `דיווחת על כאב (${areaNames(areas)}). ${say("כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שאת ממשיכה.", "כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שאתה ממשיך.", "כדאי לעצור ולא לאמץ את האזור, ולפנות לאיש או אשת מקצוע לפני שממשיכים.")}`;

const back = (href, text) => el("a", { class: "btn-text self-start !px-0", href }, icon("arrow-right", 22), text);
const page = (title, ...content) => el("main", { class: "page with-nav" }, ...content.slice(0, 1), el("h1", { tabindex: "-1" }, title), ...content.slice(1));

const STATUS = {
  saved: ["cloud-check", "נשמר"], waiting: ["cloud-slash", "נשמר בטלפון, מחכה לחיבור"],
  refused: ["cloud-slash", "נשמר בטלפון, אבל השמירה בחשבון לא הצליחה. ננסה שוב."],
};
function syncStatus(store) {
  const line = el("p", { class: "flex items-center gap-2 text-small text-muted", role: "status" });
  let shown;
  const draw = () => { const now = store.status(); if (now === shown) return; shown = now; line.replaceChildren(icon(STATUS[now][0], 22), el("span", {}, STATUS[now][1])); };
  draw();
  const stop = store.subscribe(() => (line.isConnected ? draw() : stop()));
  return line;
}

const lines = (title, items, tag = "ul") => [el("h3", { class: "font-strong mt-2" }, title), el(tag, { class: `${tag === "ol" ? "list-decimal" : "list-disc"} ps-5 stack !gap-1` }, items.map((text) => el("li", {}, text)))];
export function guidance(exerciseId) {
  const e = EXERCISES[exerciseId];
  if (!e) return el("p", { class: "hint" }, "אין עוד הנחיות לתרגיל הזה.");
  return el("details", { "data-key": `${exerciseId}-guide` }, el("summary", {}, "איך עושים את התרגיל"),
    e.caution && el("p", { class: "notice" }, e.caution),
    lines("ביצוע", e.how, "ol"), el("h3", { class: "font-strong mt-2" }, "נשימה"), el("p", {}, e.breath), lines("דגשים", e.cues), lines("טעויות נפוצות", e.mistakes),
    el("p", { class: "hint mt-3" }, "מקורות: ", e.sources.flatMap(([name, url], i) => [i ? ", " : "", el("a", { href: url, target: "_blank", rel: "noopener" }, name, el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)"))])),
    el("p", { class: "hint" }, "הנחיה כללית. לא מחליפה איש מקצוע."));
}

const warmUp = (first) => el("section", { class: "card", "aria-labelledby": "warm-up" }, el("h2", { id: "warm-up" }, "חימום"),
  el("p", {}, `5 דקות של תנועה קלה, כמו הליכה או אופניים. אחר כך סט אחד קל של ${nameOf(first)}, לפני הסט הראשון. את החימום לא רושמים.`));

// ---- התוכנית השבועית ----
const NOTES = {
  "gym-days": "ביקשת יותר ימי חדר כושר ממספר הימים שבחרת, ולכן יש אימון בכל אחד מהם.",
  "types-left-out": "אין מספיק ימים לכל סוגי האימון שבחרת, ולכן חלק מהם לא מופיעים.",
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

export function week({ profile, store, topbar, draw }) {
  const say = speak(profile.address), plan = store.plan(), today = TODAY(), screen = (...content) => page("אימונים", topbar, ...content);
  if (!store.loaded() && !plan) return screen(el("p", { role: "status" }, "טוענים את התוכנית…"));

  const missing = profile.partial ? [] : missingAnswers(profile);
  const askAnswers = () => el("div", { class: "card stack" }, el("p", {}, `כדי לבנות תוכנית חסרים ${missing.length > 1 ? "ימי האימון וסוגי האימון" : missing[0] === "schedule" ? "ימי האימון" : "סוגי האימון"}.`),
    el("a", { class: "btn", href: `#/start/${missing[0]}` }, "להשלמה בשאלון"));
  const build = async (experience, old) => {
    const answers = { experience, since: today };
    await store.replacePlan(old ? rebuildPlan(old, profile, answers) : buildPlan(profile, answers).plan);
    draw();
    // החזרה לתוכנית הקודמת במדויק
    if (old) offerUndo("התוכנית עודכנה.", () => store.replacePlan(old).then(draw, () => offerUndo("הביטול לא הצליח. צריך חיבור לאינטרנט.", () => {})));
  };

  if (!plan) {
    if (missing.length) return screen(askAnswers());
    if (profile.partial) return screen(el("p", { class: "notice" }, "עוד אין תוכנית. כדי לבנות אותה צריך חיבור לאינטרנט."));
    if (needsExperience(profile)) return screen(el("div", { class: "stack" }, el("p", {}, "שאלה אחת לפני שהתוכנית נבנית."), experienceForm({ say, button: "בניית התוכנית", submit: (answer) => build(answer) })));
    const alert = el("p", { class: "alert", role: "alert" });
    const send = el("button", { class: "btn", type: "button", onclick: async () => { alert.textContent = ""; try { await busy(send, () => build(undefined)); } catch { alert.textContent = "התוכנית לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; } } }, "בניית התוכנית");
    return screen(el("p", {}, "התוכנית נבנית מהימים ומסוגי האימון שבחרת בשאלון."), alert, send);
  }

  const workouts = store.workouts(), pain = painNow(workouts, today), open = workouts.find((w) => w.status === "in_progress");
  const known = !profile.partial && plan.basis?.light !== undefined, changed = !profile.partial && (known ? answersChanged(plan, profile) : !plan.basis);
  const notes = known && !changed ? buildPlan(profile, plan.basis).notes : [];
  const alert = el("p", { class: "alert", role: "alert" });
  const renew = (text, experience) => { const button = el("button", { class: "btn btn-outline", type: "button", "data-key": "renew", onclick: async () => { alert.textContent = ""; try { await busy(button, () => build(experience, plan)); } catch { alert.textContent = "התוכנית לא התעדכנה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; } } }, text); return button; };
  // ניסיון שלא ידוע: לא בונים לפי ניחוש
  const experience = plan.basis?.experience, canRenew = !missing.length && (experience || !needsExperience(profile));

  const card = (item) => {
    const activity = item.type && ACTIVITIES[item.type], day = `יום ${DAYS[item.weekday]}`;
    if (activity) return el("div", { class: "box flex items-center gap-4 p-4" }, el("span", { class: "badge" }, icon(activity[1], 26)),
      el("span", { class: "grow" }, el("strong", { class: "block text-lead" }, `${day}: ${activity[0]}`), el("span", { class: "hint" }, item.type === "machines" ? "אימון בסטודיו" : "הסרטונים עוד לא חוברו")));
    return el("a", { class: "box flex items-center gap-4 p-4 no-underline !text-text", href: `#/workouts/session/${item.sessionId}` }, el("span", { class: "badge" }, icon("barbell", 26)),
      el("span", { class: "grow" }, el("strong", { class: "block text-lead" }, `${day}: ${item.name}`), el("span", { class: "hint font-body" }, `${item.exercises.length} תרגילים, בערך ${item.minutes} דקות`)), el("span", { class: "shrink-0" }, icon("caret-left", 22)));
  };
  const days = [...plan.sessions, ...(plan.activities ?? [])].sort((a, b) => a.weekday - b.weekday), past = workouts.filter((w) => w.status !== "in_progress").slice(0, 10);
  return screen(
    pain.areas.length > 0 && el("p", { class: "notice" }, painText(pain.areas, say)),
    known && plan.basis.light && el("p", { class: "notice" }, say("זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שאת מתחילה.", "זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שאתה מתחיל.", "זו גרסה קלה, לפי התשובות שלך בשאלון. כדאי להתייעץ עם איש או אשת מקצוע לפני שמתחילים.")),
    open && el("a", { class: "btn", href: `#/workouts/log/${open.id}` }, `להמשיך את האימון: ${open.name}`),
    changed && (missing.length ? askAnswers() : el("div", { class: "card stack" }, el("p", {}, plan.basis ? "התשובות בשאלון השתנו מאז שהתוכנית נבנתה. אפשר לעדכן אותה, והמשקלים שנרשמו יישארו." : "התוכנית הזאת לא נבנתה מהשאלון. אפשר להחליף אותה בתוכנית לפי התשובות שלך."),
      canRenew ? renew("עדכון התוכנית", experience) : experienceForm({ say, button: "עדכון התוכנית", submit: (answer) => build(answer, plan) }))),
    canStepUp(plan, profile, today, pain.areas.length > 0) && el("div", { class: "card stack" }, el("h2", {}, "לעבור ל-3 סטים?"),
      el("p", {}, "עברו שבועיים מאז שהתחלת עם 2 סטים בכל תרגיל. אם הולך טוב, אפשר לעלות. אפשר גם להישאר ככה, וההצעה תחכה כאן."), renew("מעבר ל-3 סטים", "some")),
    alert,
    el("section", { class: "stack", "aria-labelledby": "week" }, el("h2", { id: "week" }, "השבוע שלי"), el("ul", { class: "stack !gap-3 wide-2" }, days.map((item) => el("li", {}, card(item))))),
    notes.map((note) => el("p", { class: "hint" }, NOTES[note])),
    notes.some((note) => ["rest", "types-left-out", "gym-days", "few-focus"].includes(note)) && el("a", { class: "btn-text self-start !px-0", href: "#/start/schedule" }, "שינוי הימים"),
    experience && !changed && !profile.partial && el("details", { "data-key": "experience" }, el("summary", {}, `ניסיון: ${experience === "new" ? say("אני מתחילה", "אני מתחיל", "אני בתחילת הדרך") : "יש לי ניסיון"}. שינוי`),
      experienceForm({ say, value: experience, button: "שמירה", submit: (answer) => (answer === experience ? draw() : build(answer, plan)) })),
    past.length > 0 && el("section", { class: "stack", "aria-labelledby": "past" }, el("h2", { id: "past" }, "אימונים אחרונים"),
      el("ul", { class: "stack !gap-3" }, past.map((w) => el("li", {}, el("a", { class: "box flex items-center gap-3 p-4 no-underline !text-text", href: `#/workouts/log/${w.id}` },
        el("span", { class: "grow" }, el("strong", { class: "block" }, w.name), el("span", { class: "hint font-body" }, `${showDate(w.date)}, ${w.status === "missed" ? "לא בוצע" : count(setCount(w), "סט אחד", "סטים")}`)), icon("caret-left", 22)))))),
    syncStatus(store));
}

// ---- אימון מהתוכנית, לפני שמתחילים ----
export function session({ store, go }, sessionId) {
  const workouts = store.workouts(), plan = store.plan(), item = plan?.sessions.find((s) => s.sessionId === sessionId);
  if (!item) return null;
  const open = workouts.find((w) => w.status === "in_progress"), pain = painNow(workouts, TODAY());
  const start = () => {
    const workout = startWorkout(item, { today: TODAY(), now: Date.now(), random: store.newId() });
    store.saveWorkout(workout);
    go(`workouts/log/${workout.id}`);
  };
  return page(item.name, back("#/workouts", "לתוכנית"),
    el("p", {}, `יום ${DAYS[item.weekday]}${item.start ? `, ${item.start}` : ""}. בערך ${item.minutes} דקות, כולל חימום.`),
    open ? el("div", { class: "card stack" }, el("p", {}, open.sessionId === sessionId ? "האימון הזה פתוח." : `יש אימון פתוח: ${open.name}. קודם מסיימים אותו.`), el("a", { class: "btn", href: `#/workouts/log/${open.id}` }, "להמשיך את האימון"))
      : el("button", { class: "btn", type: "button", onclick: start }, icon("play", 22), "להתחיל את האימון"),
    warmUp(item.exercises[0]),
    el("ol", { class: "stack" }, item.exercises.map((e, i) => el("li", { class: "card" }, el("h2", {}, `${i + 1}. ${nameOf(e)}`),
      el("p", {}, targetText(e)), el("p", { class: "hint" }, `${restText(e)}${e.weightKg ? `. בפעם הקודמת: עד ${e.weightKg} ק״ג` : ""}`),
      hurts(e, pain) && el("p", { class: "notice mt-2" }, `דווח כאב באזור הזה (${areaNames(pain.areas)}). לא מעלים בו עומס.`), guidance(e.exerciseId)))));
}

// ---- רישום ----
export function logging({ profile, store, go, draw }, id) {
  const first = store.workout(id);
  if (!first) return null;
  const say = speak(profile.address), current = () => store.workout(id), today = TODAY();
  const cards = el("ol", { class: "stack" }), foot = el("div", { class: "stack" }), top = el("div", { class: "stack" });
  const editing = {}; // תרגיל: מספר הסט שעורכים

  // שמירה עם "ביטול" שמחזיר את האימון בדיוק למצב הקודם
  function change(next, text, focus) {
    const before = current();
    save(next); redraw(focus);
    offerUndo(text, () => { save(before); redraw(focus); });
  }
  function save(next) {
    store.saveWorkout(next);
    if (next.status === "done" && store.plan()) store.changePlan(weightChanges(store.plan(), next, painNow(store.workouts(), today)));
  }
  const editSets = (index, sets) => { const workout = current(); return { ...workout, exercises: workout.exercises.map((e, i) => (i === index ? { ...e, sets } : e)) }; };

  function setForm(e, index, previous) {
    const { exerciseId } = e, { load, unit } = EXERCISES[exerciseId] ?? { load: "המשקל" }, at = editing[index] ?? e.sets.length, old = e.sets[editing[index]];
    const weightName = `${exerciseId}-weight`, repsName = `${exerciseId}-reps`, last = previousSet(previous, at), lastId = `${exerciseId}-last`;
    const describe = (name) => ({ "aria-describedby": `${lastId} ${name}-problem`, "data-key": name });
    const kind = unit === "seconds" ? "seconds" : "reps", label = { seconds: "שניות", steps: "צעדים" }[unit] ?? "חזרות";
    const submit = (event) => {
      event.preventDefault();
      const form = event.target, weightKg = load ? readNumber(form, weightName) ?? 0 : 0, reps = readNumber(form, repsName), problems = {};
      if (!(weightKg >= LIMITS.weightKg[0] && weightKg <= LIMITS.weightKg[1])) problems[weightName] = `מספר בין 0 ל-${LIMITS.weightKg[1]}, או שדה ריק.`;
      if (!Number.isInteger(reps) || reps < LIMITS[kind][0] || reps > LIMITS[kind][1]) problems[repsName] = `מספר שלם בין ${LIMITS[kind][0]} ל-${LIMITS[kind][1]}.`;
      if (!showProblems(form, problems)) return;
      const set = { reps, weightKg: Math.round(weightKg * 100) / 100 }, fromField = document.activeElement?.tagName === "INPUT";
      const next = editSets(index, old ? e.sets.map((s, i) => (i === at ? set : s)) : [...e.sets, set]);
      delete editing[index];
      const risky = hurts(e, painNow(store.workouts(), today)) && isIncrease(set, previous);
      change(next, `${old ? "הסט עודכן" : `סט ${at + 1} נשמר`}.${risky ? " זה יותר מהפעם הקודמת, באזור שדווח בו כאב." : ""}`, fromField ? (load ? weightName : repsName) : `${exerciseId}-save`);
    };
    // המשקל מהסט הקודם היום נשאר בשדה. זה מספר שנרשם עכשיו, ולא הצעה.
    const weight = old ? old.weightKg || undefined : e.sets.at(-1)?.weightKg || undefined;
    return el("form", { class: "stack !gap-3 mt-3", novalidate: true, onsubmit: submit },
      el("h3", { class: "font-strong" }, old ? `תיקון סט ${at + 1}` : `סט ${at + 1}${e.target && at < e.target.sets ? ` מתוך ${e.target.sets}` : ""}`),
      el("p", { class: "hint", id: lastId }, last ? `בפעם הקודמת: ${setText(exerciseId, last)}` : `עוד אין רישום קודם.${load ? " כדאי לבחור משקל קל ונוח." : ""}`),
      el("div", { class: load ? "pair" : "" },
        load && numberField({ name: weightName, label: "משקל בק״ג", icon: "scales", value: weight, min: "0", ...describe(weightName) }),
        numberField({ name: repsName, label, icon: unit === "seconds" ? "timer" : "repeat", value: old?.reps, inputmode: "numeric", ...describe(repsName) })),
      load && el("p", { class: "hint" }, `רושמים: ${load}. שדה ריק: בלי משקל.`),
      el("button", { class: "btn", type: "submit", "data-key": `${exerciseId}-save` }, old ? "שמירת התיקון" : `שמירת סט ${at + 1}`),
      old && el("button", { class: "btn-text", type: "button", onclick: () => { delete editing[index]; redraw(`${exerciseId}-save`); } }, "בלי לשנות"));
  }

  function card(e, index) {
    const { exerciseId } = e, workout = current(), pain = painNow(store.workouts(), today), previous = previousSets(store.workouts(), exerciseId, workout);
    const active = workout.status === "in_progress" && !e.replacedBy, sore = hurts(e, pain), above = sore && e.sets.some((s) => isIncrease(s, previous));
    const row = (set, i) => el("li", { class: "flex items-center gap-1" }, el("span", { class: "grow" }, el("strong", {}, `סט ${i + 1}: `), el("span", {}, setText(exerciseId, set))),
      el("button", { class: "btn-round", type: "button", "data-key": `${exerciseId}-edit-${i}`, "aria-label": `תיקון סט ${i + 1}, ${nameOf(e)}`, onclick: () => { editing[index] = i; redraw(EXERCISES[exerciseId]?.load ? `${exerciseId}-weight` : `${exerciseId}-reps`); } }, icon("pencil-simple", 22)),
      el("button", { class: "btn-round", type: "button", "data-key": `${exerciseId}-delete-${i}`, "aria-label": `מחיקת סט ${i + 1}, ${nameOf(e)}`, onclick: () => { delete editing[index]; change(editSets(index, e.sets.filter((_, at) => at !== i)), `סט ${i + 1} נמחק.`, `${exerciseId}-title`); } }, icon("trash", 22)));
    return el("li", { class: "card", "data-exercise": exerciseId },
      el("h2", { tabindex: "-1", "data-key": `${exerciseId}-title` }, nameOf(e)),
      e.target && !e.replacedBy && el("p", {}, `${targetText({ exerciseId, ...e.target })}. ${restText(e.target)}.`),
      e.replacedBy && el("p", { class: "hint" }, `הוחלף ב${EXERCISES[e.replacedBy]?.name ?? "תרגיל אחר"}. הסטים שנרשמו נשמרו.`),
      sore && active && el("p", { class: "notice mt-2" }, `דווח כאב באזור הזה (${areaNames(pain.areas)}). לא מעלים בו עומס, ואפשר לדלג על התרגיל.`),
      e.sets.length > 0 && el("ol", { class: "mt-2" }, e.sets.map(row)),
      above && el("p", { class: "alert mt-2" }, "נרשם יותר מהפעם הקודמת, באזור שדווח בו כאב. הרישום נשמר. עדיף להוריד עומס, ולפנות לאיש או אשת מקצוע."),
      (active || editing[index] !== undefined) && setForm(e, index, previous),
      active && EXERCISES[exerciseId] && el("a", { class: "btn-text self-start !px-0 mt-1", href: `#/workouts/log/${id}/swap/${exerciseId}`, "data-key": `${exerciseId}-swap` }, icon("swap", 22), "החלפת התרגיל"),
      guidance(exerciseId));
  }

  function redraw(focus) {
    if (!cards.isConnected && focus) return draw(); // "ביטול" אחרי שעברו למסך אחר
    const workout = current(), opened = [...cards.querySelectorAll("details[open]")].map((d) => d.dataset.key);
    const typed = Object.fromEntries([...cards.querySelectorAll("input")].filter((x) => !focus?.startsWith(x.name.replace(/-(weight|reps)$/, "-"))).map((x) => [x.name, x.value]));
    const areas = [...new Set(workout.pain.map((p) => p.area))], active = workout.status === "in_progress";
    top.replaceChildren(...[el("p", {}, `${showDate(workout.date)}. ${active ? "האימון פתוח." : workout.status === "missed" ? "לא נרשמו סטים." : `בוצע. ${count(setCount(workout), "נרשם סט אחד", "סטים נרשמו")}.`}`),
      syncStatus(store), areas.length > 0 && el("p", { class: "notice", "data-key": "pain-notice", tabindex: "-1" }, painText(areas, say)),
      active && workout.exercises[0] && warmUp(workout.exercises[0])].filter(Boolean));
    cards.replaceChildren(...workout.exercises.map(card));
    for (const [name, value] of Object.entries(typed)) { const input = cards.querySelector(`[name="${name}"]`); if (input) input.value = value; }
    for (const key of opened) { const d = cards.querySelector(`details[data-key="${key}"]`); if (d) d.open = true; }
    const recent = (Date.parse(today) - Date.parse(workout.date)) / 864e5 <= PAIN_DAYS;
    foot.replaceChildren(...[
      recent && el("a", { class: "btn btn-outline", href: `#/workouts/log/${id}/pain` }, icon("first-aid", 22), "דיווח על כאב"),
      active && el("button", { class: "btn", type: "button", "data-key": "finish", onclick: finish }, hasContent(workout) ? "סיום האימון" : "ביטול האימון")].filter(Boolean));
    if (focus) (document.querySelector(`[data-key="${focus}"]`) ?? document.querySelector("h1"))?.focus({ preventScroll: focus !== "title" });
  }
  function finish() {
    const workout = current();
    if (!hasContent(workout) && store.dropWorkout(id)) { hideToast(); return go("workouts"); }
    const plan = store.plan(), changes = plan ? weightChanges(plan, workout, painNow(store.workouts(), today)) : [];
    for (const index of Object.keys(editing)) delete editing[index];
    store.saveWorkout(finishWorkout(workout)); if (plan) store.changePlan(changes);
    draw();
    // גם המשקלים בתוכנית חוזרים למה שהיו
    offerUndo("האימון נשמר.", () => { store.saveWorkout(workout); store.changePlan(changes.map(({ exerciseId, was }) => ({ type: "weight", exerciseId, weightKg: was }))); draw(); });
  }
  redraw();
  return page(first.name, back("#/workouts", "לתוכנית"), top, cards, foot);
}

// ---- החלפה (WRK-05) ----
export function swap({ profile, store, back: leave }, id, exerciseId) {
  const workout = store.workout(id), e = workout?.exercises.find((x) => x.exerciseId === exerciseId && !x.replacedBy);
  if (!e || workout.status !== "in_progress" || !EXERCISES[exerciseId]) return null;
  const pain = painNow(store.workouts(), TODAY()), planned = store.plan()?.sessions.find((s) => s.sessionId === workout.sessionId)?.exercises.map((x) => x.exerciseId) ?? [];
  const options = alternatives(exerciseId, workout.exercises.map((x) => x.exerciseId), { pain, profile });
  const home = `workouts/log/${id}`, link = back(`#/${home}`, "לאימון"), group = GROUPS[EXERCISES[exerciseId].group];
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
    leave(home, `${to}-title`);
    offerUndo(`${EXERCISES[to].name} במקום ${e.name}.`, () => {
      store.saveWorkout(workout);
      if (forever) store.changePlan([{ type: "swap", sessionId: workout.sessionId, from: to, to: exerciseId, weightKg: old }]);
      leave(home, `${exerciseId}-title`);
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
  return page("דיווח על כאב", back(`#/${home}`, "לאימון"),
    el("p", { class: "notice" }, say("אם כואב לך עכשיו, כדאי לעצור.", "אם כואב לך עכשיו, כדאי לעצור.", "אם כואב עכשיו, כדאי לעצור.")),
    !areas.length ? el("p", {}, "כל האזורים כבר דווחו באימון הזה.") : el("form", { class: "stack", novalidate: true, onsubmit: submit },
      choices({ name: "area", legend: "איפה כואב?", options: areas.map(([area, [name]]) => [area, name, "first-aid"]) }),
      selectField({ name: "exercise", label: "באיזה תרגיל? (לא חובה)", icon: "barbell", value: "", options: [["", "לא בתרגיל מסוים"], ...workout.exercises.map((e) => [e.exerciseId, nameOf(e)])] }),
      el("p", { class: "hint" }, `במשך ${PAIN_DAYS} יום לא נעלה את העומס באזור הזה, וגם הסוכן לא יציע להעלות. אפשר לבטל את הדיווח מיד אחרי השמירה, ולא אחר כך. זו לא אבחנה.`),
      el("button", { class: "btn", type: "submit" }, "שמירת הדיווח")));
}
