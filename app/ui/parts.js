// הרכיבים שחוזרים בכל המסכים: ראש עם מאמנת, גיליון, שורה, טבעת וריבועים. המידות ב-tools/ui/ui.css.
import { COACHES, USUAL, coachPhoto } from "../coaches.js";
import { el, icon, svg } from "./dom.js";
import { logo } from "./logo.js";

export const coachOf = (profile) => (COACHES[profile?.coach] ? profile.coach : USUAL);
// הכניסה לפרופיל, בפינה השמאלית העליונה של כל מסך אחרי הכניסה
export const me = () => el("a", { class: "me", href: "#/profile", "aria-label": "הפרופיל שלי" }, icon("user", 24));
export const DIALOG = "card m-auto max-w-[24rem] w-[calc(100%-2.5rem)] text-text";
export const backTo = (href, text) => el("a", { class: "btn-square", href, "aria-label": text }, icon("arrow-right", 24));
export const backButton = (text, onclick) => el("button", { class: "btn-square", type: "button", "aria-label": text, onclick }, icon("arrow-right", 24));

// kind: today, details, exercise. המאמנת היא קישוט, ולכן בלי טקסט חלופי
export const hero = (kind, coach, ...content) => el("div", { class: `hero hero-${kind}`, "data-coach": coach },
  el("div", { class: "in" }, el("img", { class: "cut", src: coachPhoto(coach), alt: "", width: coach === "lia" ? 504 : 434, height: 1400, "data-move": coach }), ...content));
export const screen = ({ head, nav }, ...content) => el("main", { class: `screen${nav ? " with-nav" : ""}` }, head, el("div", { class: "sheet" }, ...content));

// ראש של לשונית בלי מאמנת גדולה
export const headline = (title) => el("div", { class: "headline" }, el("h1", { tabindex: "-1", class: title.length > 10 && "long" }, title), logo("small", 5), me());

// "פלג גוף תחתון, דגש על סקוואט": הכותרת, והשורה שמתחתיה. רק בתצוגה
export function splitName(name) {
  const [title, ...rest] = name.split(", ");
  return [title, rest.join(", ")];
}

// ---- טבעת ----
const HALF = { left: "M18 2A16 16 0 0 1 18 34", right: "M18 34A16 16 0 0 1 18 2" };
// part: כמה מהטבעת מלא, 0 עד 1. מתמלאת מלמעלה שמאלה, כמו שקוראים
export function ring(part, ...content) {
  const half = (side, x) => svg("svg", { x, width: 18, height: 36, viewBox: `${x} 0 18 36` }, svg("path", { class: "arc", d: HALF[side] }));
  const node = el("span", { class: "dial" }, svg("svg", { viewBox: "0 0 36 36", "aria-hidden": "true" }, svg("circle", { class: "track", cx: 18, cy: 18, r: 16 }), half("left", 0), half("right", 18)), ...content);
  node.dataset.part = part;
  turnRing(node, part);
  return node;
}
// הזווית של שני החצאים
export const ringTurns = (part) => { const p = Math.min(1, Math.max(0, part)); return [Math.min(p, .5) * 360, Math.max(0, p - .5) * 360]; };
export function turnRing(node, part) {
  ringTurns(part).forEach((angle, i) => {
    const arc = node.querySelectorAll(".arc")[i];
    arc.style.transform = `rotate(${-angle}deg)`;
    arc.style.opacity = angle > 0 ? 1 : 0;
  });
}
// דקות: הטבעת המלאה היא שעה. קורא מסך שומע "בערך 46 דקות"
export const minutesRing = (minutes) => minutes > 0 && ring(minutes / 60, el("span", { class: "sr-only" }, `בערך ${minutes} דקות`),
  el("span", { "aria-hidden": "true", "data-count": minutes }, minutes), el("small", { "aria-hidden": "true" }, "דק׳"));

// ---- שורה ----
export const words = (title, ...lines) => el("span", { class: "words" }, el("strong", { class: "name" }, title), lines.flat().filter(Boolean).map((line) => (typeof line === "string" ? el("span", {}, line) : line)));
export const go = () => el("span", { class: "go" }, icon("caret-left", 22));

export const facts = (items) => el("dl", { class: "facts" }, items.filter(Boolean).map(([name, value, label]) => el("div", { class: "fact" }, el("dt", {}, label), el("dd", {}, icon(name, 24), value))));
