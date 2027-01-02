// המסכים של הניווט התחתון (PRD 3.1).
import { el, icon } from "../ui/dom.js";
import { logo } from "../ui/logo.js";
import { busy } from "../ui/form.js";
import { coachOf, go as goIcon, headline, hero, me, screen, splitName, words } from "../ui/parts.js";
import { COACHES, coachFace, coachLine, coachPhoto } from "../coaches.js";
import { speak } from "../onboarding/flow.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { comingUp } from "../workouts/week.js";
import { todayCard } from "../agent/screens.js";
import { withExtras } from "../activities/extras.js";
import { keyOf, marksOn, stillAhead } from "../activities/types.js";
import { DAYS, planName, planRow, videosFor, week } from "../workouts/screens.js";
import { weekStrip } from "./day.js";
import { stepsCard } from "./steps.js";
import { careful, todayCalories, waterCard } from "./diary.js";
import { summaryCard } from "./summary.js";

const TABS = [["today", "house", "היום"], ["workouts", "barbell", "אימונים"], ["nutrition", "fork-knife", "תזונה"], ["progress", "chart-bar", "התקדמות"], ["coaches", "chats", "המאמנות"]];

// הלשונית הפעילה מתרחבת ומציגה את השם. לשאר יש שם לקורא מסך
export const nav = (current) => el("nav", { class: "nav", "aria-label": "ניווט ראשי" }, el("ul", {}, TABS.map(([path, name, text]) => el("li", {},
  el("a", { href: `#/${path}`, "aria-current": path === current && "page" }, path === current && el("span", { class: "spot" }), icon(name, 24), el("span", { class: "label" }, text))))));

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 17 ? "צהריים טובים" : hour < 21 ? "ערב טוב" : "לילה טוב";
}

// הפעילויות של היום שעוד לא נרשמו, ואם משהו מהן כבר נרשם
function activitiesToday(plan, activities, today) {
  const mine = (plan?.activities ?? []).filter((a) => a.weekday === new Date(today).getUTCDay()), marks = marksOn(mine, activities, today);
  return { left: mine.filter((a) => !marks.has(a)), some: marks.size > 0 };
}

// ראש המסך: האימון הבא מהתוכנית. בלי תוכנית: קישור לבנייה שלה. when: לפי מה המאמנת אומרת משפט
function nextUp(store, plan, activities, today) {
  const workouts = store.workouts(), open = workouts.find((w) => w.status === "in_progress");
  const link = (href, text) => ({ href, text });
  if (open) return { small: "אימון פתוח", name: open.name, lines: ["אפשר להמשיך מאיפה שעצרת."], button: link(`#/workouts/log/${open.id}`, "להמשיך את האימון"), when: "open" };
  if (!plan) return store.loaded() ? { small: "התוכנית שלך", name: "עוד לא נבנתה", lines: ["היא נבנית מהתשובות שלך בשאלון."], button: link("#/workouts", "לבניית התוכנית"), when: "none" } : { small: "התוכנית שלך", name: "טוענים…", lines: [] };
  const [next] = stillAhead(comingUp(plan, store.weeks(), workouts, today), activities, today);
  if (!next) return { small: "התוכנית שלך", name: "אין אימונים השבוע", lines: ["אפשר לעדכן את הימים בשאלון."], button: link("#/start/schedule", "עדכון הימים") };
  const done = workouts.some((w) => w.date === today && w.status === "done") || activitiesToday(plan, activities, today).some;
  const small = `האימון הבא: ${next.in === 0 ? "היום" : next.in === 1 ? "מחר" : `יום ${DAYS[next.weekday]}`}`, when = next.in === 0 ? "today" : done ? "done" : "rest";
  if (next.type) {
    const videos = videosFor(next), studio = next.type === "machines" || next.type.startsWith("studio-");
    return { small, name: planName(next), lines: videos ? ["אפשר לבחור סרטון."] : studio ? ["אימון בסטודיו."] : [], button: videos ? link(videos, "לסרטונים") : link("#/workouts", "לתוכנית השבועית"), when };
  }
  return { small, name: next.name, lines: [`בערך ${next.minutes} דקות`, next.exercises.length === 1 ? "תרגיל אחד" : `${next.exercises.length} תרגילים`], button: link(`#/workouts/session/${next.sessionId}`, next.in === 0 ? "להתחיל" : "לאימון"), when };
}

const LONG = 16; // תווים בכותרת. מעל זה היא קטנה יותר, כדי שלא תכסה את המאמנת
function todayHero(profile, { small, name, lines, button, when }) {
  const [title, sub] = splitName(name);
  return hero("today", coachOf(profile), logo("small", 5.6),
    el("div", { class: "words" }, el("p", { class: when === "today" && "sr-only" }, small), el("h1", { tabindex: "-1", class: title.length > LONG && "long" }, title),
      sub && el("p", {}, sub), lines.map((line) => el("p", {}, line)), button && el("a", { class: "btn btn-light", href: button.href }, button.text)), me());
}

// הברכה, ומתחתיה המשפט של המאמנת בכתב יד. מי שצריכה להיזהר לא מקבלת משפט (coaches.js)
function hello(profile, when, hasPain) {
  const chosen = COACHES[profile.coach], line = chosen && when && coachLine(profile.coach, when, { profile, hasPain, say: speak(profile.address) });
  return el("div", { class: "say" }, el("img", { class: "face", src: coachFace(coachOf(profile)), alt: "" }), el("div", { class: "min-w-0" },
    el("p", { class: line ? "hint" : "font-strong" }, greeting(), profile.nickname && [", ", el("bdi", {}, profile.nickname)]),
    line && el("p", { class: "hand" }, line),
    !chosen && el("a", { class: "inline-block py-1", href: "#/coaches" }, "לבחירה בין ניצן לליה")));
}

const AHEAD = 3;
// שורה אחת בלבד, גם כשמתוכננות שתי פעילויות: המסך מלא. אחרי שהראשונה נרשמה מופיעה הבאה (WRK-07, WRK-13)
function addRow(plan, activities, today) {
  const [next] = activitiesToday(plan, activities, today).left;
  return el("a", { class: "row plain", "data-key": "add-activity", href: `#/workouts/activity/new${next ? `/plan/${keyOf(next)}/${today}` : ""}` }, el("span", { class: "text-action" }, icon(next ? "check-circle" : "plus", 24)),
    words(next ? `לסמן כבוצע: ${planName(next)}` : "הוספת פעילות"), goIcon());
}

function ahead(store, plan, activities, today) {
  const open = store.workouts().find((w) => w.status === "in_progress"), all = plan ? stillAhead(comingUp(plan, store.weeks(), store.workouts(), today), activities, today) : [];
  const items = (open ? all.filter((x) => x.sessionId !== open.sessionId) : all.slice(1)).slice(0, AHEAD);
  const left = 6 - new Date(`${today}T00:00:00Z`).getUTCDay();
  return items.length > 0 && el("section", { class: "part", "aria-labelledby": "ahead" }, el("h2", { id: "ahead" }, items.every((x) => x.in <= left) ? "בהמשך השבוע" : "האימונים הבאים"),
    el("ul", { class: "stack !gap-3 wide-2" }, items.map((item, i) => el("li", {}, planRow(item, i)))));
}

export function today(context) {
  const { profile, store, agent } = context;
  const date = todayInIsrael(), activities = context.activities.list(), plan = withExtras(store.plan(), context.extras.items()), next = nextUp(store, plan, activities, date), workouts = store.workouts();
  return screen({ head: todayHero(profile, next), nav: true },
    hello(profile, next.when, painNow(workouts, date).areas.length > 0),
    todayCard(agent, date),
    weekStrip(context),
    addRow(plan, activities, date),
    el("div", { class: "duo" }, !careful(profile) && todayCalories(context), waterCard(context)),
    stepsCard(context),
    summaryCard({ profile, store }),
    ahead(store, plan, activities, date));
}

export const workouts = (context) => week(context);
export { progress } from "../progress/screen.js";

export function coaches({ profile, chooseCoach }) {
  const alert = el("p", { class: "alert", role: "alert" });
  const card = (key) => {
    const { name, text } = COACHES[key];
    return el("section", { class: "coach", "data-coach": key, "aria-labelledby": `coach-${key}` },
      el("img", { src: coachPhoto(key), alt: "" }),
      el("div", {}, el("h2", { id: `coach-${key}` }, name), el("p", {}, text),
        el("div", { class: "choose" }, profile.coach === key ? [el("a", { class: "btn btn-light", href: "#/coaches/chat" }, `לשיחה עם ${name}`), el("p", { class: "mine", tabindex: "-1", id: "my-coach" }, icon("check", 22), "המאמנת שלך")]
          : el("button", { class: "btn btn-light", type: "button", onclick: async (event) => {
            alert.textContent = "";
            try { await busy(event.currentTarget, () => chooseCoach(key)); } catch { alert.textContent = "הבחירה לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; }
          } }, `לבחור ב${name}`))));
  };
  return el("main", { class: "page with-nav" }, headline("המאמנות שלך"), alert,
    el("div", { class: "stack wide-2" }, ["lia", "nitzan"].map(card)),
    el("a", { class: "row plain", href: "#/agent" }, el("span", { class: "text-action" }, icon("magic-wand", 24)), words("התאמת השבוע הבא", "הסוכן מציע שבוע לפי מה שביצעת, וההחלטה שלך"), goIcon()),
    el("p", { class: "hint" }, "אפשר להחליף בכל רגע, גם באמצע שיחה. התשובות והתמונות נוצרו ב-AI."));
}
