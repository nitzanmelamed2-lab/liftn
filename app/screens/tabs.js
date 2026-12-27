// המסכים של הניווט התחתון (PRD 3.1). מסך שעוד לא נבנה אומר זאת, בלי נתונים לדוגמה.
import { el, flowLines, icon } from "../ui/dom.js";
import { logo } from "../ui/logo.js";
import { busy } from "../ui/form.js";
import { COACHES, coachPhoto } from "../coaches.js";

const TABS = [["today", "house", "היום"], ["workouts", "barbell", "אימונים"], ["nutrition", "bowl-food", "תזונה"], ["progress", "chart-line-up", "התקדמות"], ["coaches", "chats-circle", "המאמנות"]];
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

export const nav = (current) => el("nav", { class: "nav", "aria-label": "ניווט ראשי" },
  TABS.map(([path, name, text]) => el("a", { href: `#/${path}`, "aria-current": path === current && "page" }, icon(name), el("span", {}, text))));

const topbar = () => el("div", { class: "topbar" }, logo("small", 9.5), el("a", { class: "btn-round", href: "#/settings", "aria-label": "הגדרות" }, icon("gear-six")));
const page = (title, ...content) => el("main", { class: "page with-nav" }, topbar(), el("h1", { tabindex: "-1" }, title), ...content);

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "לילה טוב" : hour < 12 ? "בוקר טוב" : hour < 17 ? "צהריים טובים" : hour < 21 ? "ערב טוב" : "לילה טוב";
}

export function today({ profile }) {
  const days = [...(profile.days ?? [])].sort().map((day) => DAYS[day]), coach = COACHES[profile.coach];
  return page(profile.nickname ? el("span", {}, `${greeting()}, `, el("bdi", {}, profile.nickname)) : greeting(),
    el("div", { class: "stack wide-2" },
      el("section", { class: "hero", "aria-labelledby": "next" }, flowLines(), el("div", {},
        el("p", {}, "ימי האימון שלך"),
        el("h2", { id: "next", class: "!text-title" }, days.length ? days.join(", ") : "עוד לא נבחרו"),
        el("p", { class: "mb-2" }, "התוכנית השבועית עוד לא נבנתה."),
        el("a", { class: "btn btn-light", href: "#/start/schedule" }, days.length ? "עדכון הימים" : "בחירת ימים"))),
      el("a", { class: "flex items-center gap-4 rounded-card shadow-card bg-soft p-5 no-underline !text-text", href: "#/coaches" },
        coach && el("img", { src: coachPhoto(profile.coach), alt: "", class: "size-16 rounded-button object-cover object-[50%_12%] shrink-0" }),
        el("span", { class: "grow" }, el("strong", { class: "block text-lead" }, coach ? `${coach.name} מאמנת אותך` : "עוד לא נבחרה מאמנת"),
          el("span", { class: "font-body text-muted" }, coach ? "אפשר להחליף בכל רגע" : "לבחירה בין ניצן לליה")), icon("caret-left", 22))));
}

const notBuilt = (title) => () => page(title, el("div", { class: "card" }, el("p", {}, "המסך הזה עוד לא נבנה.")));
export const workouts = notBuilt("אימונים");
export const nutrition = notBuilt("תזונה");
export const progress = notBuilt("התקדמות");

export function coaches({ profile, chooseCoach }) {
  const alert = el("p", { class: "alert", role: "alert" });
  const card = ([key, { name, text, look }]) => {
    const mine = profile.coach === key, dark = key === "lia";
    return el("section", { class: `coach ${look}`, "aria-labelledby": `coach-${key}` },
      el("img", { src: coachPhoto(key), alt: "" }),
      el("div", {}, el("h2", { id: `coach-${key}`, class: "!text-title" }, name), el("p", {}, text),
        mine ? el("p", { class: "font-strong border-b-2 pb-1", tabindex: "-1", id: "my-coach" }, "המאמנת שלך")
          : el("button", { class: `btn !px-5 ${dark ? "btn-light" : ""}`, type: "button", onclick: async (event) => {
            alert.textContent = "";
            try { await busy(event.currentTarget, () => chooseCoach(key)); } catch { alert.textContent = "הבחירה לא נשמרה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; }
          } }, `לבחור ב${name}`)));
  };
  return page("המאמנות שלך", el("p", { class: "text-muted -mt-3" }, "אפשר להחליף בכל רגע. השיחה איתן עוד לא נבנתה."), alert,
    el("div", { class: "stack wide-2" }, Object.entries(COACHES).map(card)),
    el("p", { class: "hint" }, "התמונות נוצרו ב-AI."));
}
