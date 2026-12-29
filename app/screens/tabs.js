// המסכים של הניווט התחתון (PRD 3.1). מסך שעוד לא נבנה אומר זאת, בלי נתונים לדוגמה.
import { el, icon } from "../ui/dom.js";
import { logo } from "../ui/logo.js";
import { busy } from "../ui/form.js";
import { COACHES, coachPhoto } from "../coaches.js";
import { nextUp, todayInIsrael } from "../workouts/log.js";
import { ACTIVITIES, DAYS, week } from "../workouts/screens.js";
import { summaryCard } from "./summary.js";

const TABS = [["today", "house", "היום"], ["workouts", "barbell", "אימונים"], ["nutrition", "bowl-food", "תזונה"], ["progress", "chart-line-up", "התקדמות"], ["coaches", "chats", "המאמנות"]];

export const nav = (current) => el("nav", { class: "nav", "aria-label": "ניווט ראשי" },
  TABS.map(([path, name, text]) => el("a", { href: `#/${path}`, "aria-current": path === current && "page" }, el("span", { class: "tab" }, icon(name)), el("span", {}, text))));

const topbar = () => el("div", { class: "topbar" }, logo("small", 8.75), el("a", { class: "btn-round", href: "#/settings", "aria-label": "הגדרות" }, icon("gear")));
const page = (title, ...content) => el("main", { class: "page with-nav" }, topbar(), el("h1", { tabindex: "-1" }, title), ...content);

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 17 ? "צהריים טובים" : hour < 21 ? "ערב טוב" : "לילה טוב";
}

// הכרטיס הראשי: האימון הבא מהתוכנית. בלי תוכנית: קישור לבנייה שלה
function nextCard(store) {
  const plan = store.plan(), workouts = store.workouts(), open = workouts.find((w) => w.status === "in_progress");
  const card = (small, title, text, href, button) => el("section", { class: "hero", "aria-labelledby": "next" }, el("div", {},
    el("p", {}, small), el("h2", { id: "next" }, title), el("p", { class: "mb-2" }, text), href && el("a", { class: "btn btn-light", href }, button)));
  if (open) return card("אימון פתוח", open.name, "אפשר להמשיך מאיפה שעצרת.", `#/workouts/log/${open.id}`, "להמשיך את האימון");
  if (!plan) return store.loaded() ? card("התוכנית שלך", "עוד לא נבנתה", "היא נבנית מהתשובות שלך בשאלון.", "#/workouts", "לבניית התוכנית") : card("התוכנית שלך", "טוענים…", "", null);
  const next = nextUp(plan, workouts, todayInIsrael());
  if (!next) return card("התוכנית שלך", "אין אימונים השבוע", "אפשר לעדכן את הימים בשאלון.", "#/start/schedule", "עדכון הימים");
  const when = next.in === 0 ? "היום" : next.in === 1 ? "מחר" : `יום ${DAYS[next.weekday]}`;
  if (next.type) return card(`האימון הבא: ${when}`, ACTIVITIES[next.type][0], next.type === "machines" ? "אימון בסטודיו." : "הסרטונים עוד לא חוברו.", "#/workouts", "לתוכנית השבועית");
  return card(`האימון הבא: ${when}`, next.name, `${next.exercises.length} תרגילים, בערך ${next.minutes} דקות`, `#/workouts/session/${next.sessionId}`, "לאימון");
}

export function today({ profile, store }) {
  const coach = COACHES[profile.coach];
  return page(profile.nickname ? el("span", {}, `${greeting()}, `, el("bdi", {}, profile.nickname)) : greeting(),
    el("div", { class: "stack wide-2" }, nextCard(store), summaryCard({ profile, store }),
      el("a", { class: "flex items-center gap-4 box p-4 no-underline !text-text", href: "#/coaches" },
        coach && el("img", { src: coachPhoto(profile.coach), alt: "", class: "size-16 rounded-button object-cover object-[50%_12%] shrink-0" }),
        el("span", { class: "grow" }, el("strong", { class: "block text-lead" }, coach ? `${coach.name} מאמנת אותך` : "עוד לא נבחרה מאמנת"),
          el("span", { class: "font-body text-muted" }, coach ? "אפשר להחליף בכל רגע" : "לבחירה בין ניצן לליה")), icon("caret-left", 22))));
}

const notBuilt = (title) => () => page(title, el("div", { class: "card" }, el("p", {}, "המסך הזה עוד לא נבנה.")));
export const workouts = (context) => week({ ...context, topbar: topbar() });
export const nutrition = notBuilt("תזונה");
export const progress = notBuilt("התקדמות");

export function coaches({ profile, chooseCoach }) {
  const alert = el("p", { class: "alert", role: "alert" });
  const card = ([key, { name, text, look }]) => {
    const mine = profile.coach === key, dark = key === "lia";
    return el("section", { class: `coach ${look}`, "aria-labelledby": `coach-${key}` },
      el("img", { src: coachPhoto(key), alt: "" }),
      el("div", {}, el("h2", { id: `coach-${key}`, class: "!text-title" }, name), el("p", {}, text),
        mine ? [el("p", { class: "font-strong border-b-2 pb-1", tabindex: "-1", id: "my-coach" }, "המאמנת שלך"),
          el("a", { class: `btn !px-5 ${dark ? "btn-light" : ""}`, href: "#/coaches/chat" }, `לשיחה עם ${name}`)]
          : el("button", { class: `btn !px-5 ${dark ? "btn-light" : ""}`, type: "button", onclick: async (event) => {
            alert.textContent = "";
            try { await busy(event.currentTarget, () => chooseCoach(key)); } catch { alert.textContent = "הבחירה לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; }
          } }, `לבחור ב${name}`)));
  };
  return page("המאמנות שלך", alert,
    el("div", { class: "stack wide-2" }, Object.entries(COACHES).map(card)),
    el("p", { class: "hint" }, "אפשר להחליף בכל רגע, גם באמצע שיחה. התשובות והתמונות נוצרו ב-AI."));
}
