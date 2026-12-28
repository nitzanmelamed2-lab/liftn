// דף הבדיקה של הדמויות, עם מחוונים. המספרים נשארים בדף: לא נשמרים ולא נשלחים.
import { MIN_GOAL_FAT, checkGoal, checkToday, estimateMuscle } from "./body.js";
import { createViewer, issueText } from "./viewer.js";
import { el } from "../ui/dom.js";

const $ = (id) => document.getElementById(id);
const KG = ["ק״ג", "קילוגרם"], CM = ["ס״מ", "סנטימטר"], PERCENT = ["%", "אחוז"];
const FIELDS = {
  height: { label: "גובה", min: 140, max: 200, step: 1, unit: CM },
  weight: { label: "משקל", min: 35, max: 150, step: 0.5, unit: KG },
  fat: { label: "אחוז שומן", min: 8, max: 55, step: 1, unit: PERCENT },
  muscle: { label: "מסת שריר השלד", min: 10, max: 60, step: 0.5, unit: KG },
};

const state = { height: 165, today: { weight: 68, fat: 32, muscle: null }, goal: { weight: 62, fat: 26, muscle: null } };
const values = (who) => ({ height: state.height, ...state[who] });
const viewer = createViewer();

const round = (x) => Math.round(x * 2) / 2;
const say = (name, x, long) => { const u = FIELDS[name].unit; return name === "fat" && !long ? `${x}%` : `${x} ${u[long ? 1 : 0]}`; };
const refresh = [];

function field(box) {
  const { name } = box.dataset, who = box.closest("[data-who]")?.dataset.who, f = FIELDS[name], id = who ? `${who}-${name}` : name;
  const target = who ? state[who] : state;
  const described = [who && `${who}-issue`, who === "goal" && name === "fat" && "goal-fat-hint"].filter(Boolean).join(" ");
  const input = el("input", { type: "range", id, min: who === "goal" && name === "fat" ? MIN_GOAL_FAT : f.min, max: f.max, step: f.step, "aria-describedby": described || undefined });
  const out = el("output", { for: id });
  input.addEventListener("input", () => { target[name] = Number(input.value); update(); });
  box.append(el("div", { class: "top" }, el("label", { for: id }, f.label, name === "muscle" && " (רשות)"), out), input);

  if (name === "muscle") {
    const known = el("input", { type: "checkbox", id: `${id}-known` });
    known.addEventListener("change", () => { target.muscle = known.checked ? Number(input.value) : null; update(); });
    box.append(el("label", { class: "know", for: known.id }, known, "אני יודעת את מסת השריר"));
  }

  refresh.push(() => {
    const estimate = name === "muscle" && target.muscle === null, x = estimate ? round(estimateMuscle(target)) : target[name];
    input.disabled = estimate; input.value = x;
    out.textContent = (estimate ? "הערכה: כ-" : "") + say(name, estimate ? Math.round(x) : x);
    input.setAttribute("aria-valuetext", (estimate ? "הערכה, " : "") + say(name, x, true));
  });
}

function update() {
  refresh.forEach((f) => f());
  const today = values("today"), goal = values("goal"), issue = checkGoal(goal);
  for (const [who, found] of [["today", checkToday(today)], ["goal", issue]]) {
    const text = found ? (who === "goal" ? "המטרה לא עודכנה. " : "") + issueText(found, state.height) : "";
    if ($(`${who}-issue`).textContent !== text) $(`${who}-issue`).textContent = text;   // רק שינוי מוקרא
  }
  viewer.show({ today, goal, issue });
}

viewer.root.append(viewer.turning);
$("figures").replaceChildren(viewer.root);
$("look").append(viewer.lookFields);
$("text").append(viewer.description);
$("controls").addEventListener("submit", (e) => e.preventDefault());
document.querySelectorAll("[data-name]").forEach(field);
update();

// בטלפון הדמויות נשארות למעלה. שדה שמגיעים אליו במקלדת לא יוסתר מאחוריהן.
new ResizeObserver(() => {
  const over = getComputedStyle($("figures")).position === "sticky" && matchMedia("(max-width: 59.99rem)").matches;
  document.documentElement.style.scrollPaddingTop = over ? `${$("figures").offsetHeight + 40}px` : "";
}).observe($("figures"));
