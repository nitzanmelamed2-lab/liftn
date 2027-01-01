// הדמויות, המספרים והקישורים לעדכון (PRG-01, UX-14), וההצעות אחרי שינוי. משותף לפרופיל ול"התקדמות".
import { createViewer, describe, disclaimer } from "../avatar/viewer.js";
import { loadGoalAndWeight } from "../data.js";
import { avatarBodies, compositionProblem, toDraft } from "../onboarding/flow.js";
import { el, icon } from "../ui/dom.js";
import { facts } from "../ui/parts.js";
import { answersChanged } from "../workouts/plan.js";
import { targetOffer } from "./diary.js";

const EDIT = "אפשר להשלים ב\"עריכת התשובות\".";
// למה אין דמות. מה שכן ידוע מוצג במספרים
const NO_FIGURE = {
  male: "דמות של גבר עוד לא נבנתה. בינתיים מוצגים המספרים.",
  details: `כדי לראות את הדמות צריך משקל ומין לחישוב. ${EDIT}`,
  fat: `כדי לראות את הדמות צריך גם אחוז שומן. ${EDIT}`,
};

const link = (href, text) => el("a", { href: `#/${href}` }, text);
// UX-14: בלי לעבור את כל השאלון
const changes = () => el("div", { class: "duo" }, [["profile/weight", "scales", "עדכון משקל"], ["profile/goals", "target", "שינוי מטרות"]].map(([href, name, text]) => el("a", { class: "btn btn-outline !px-2", href: `#/${href}` }, icon(name, 22), text)));

function figures(answers) {
  // אחרי שקילה חדשה ההרכב השמור יכול לא להתאים. אז הדמות מוצגת לפי הערכה, והמספרים נשארים בחשבון
  const old = compositionProblem(answers), draft = old ? { ...answers, fatPercent: undefined, muscleKg: undefined } : answers;
  const { none, today, goal, issue } = avatarBodies(draft), target = issue ? undefined : goal;
  const numbers = facts([today.weight !== undefined && ["scales", `${today.weight} ק״ג`, "המשקל היום"], target && ["target", `${target.weight} ק״ג`, "משקל היעד"]]);
  numbers.classList.add("!grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))]"); // בגופן גדול אחד מתחת לשני
  const note = issue ? ["משקל היעד השמור לא מתאים למשקל ולמטרות של היום, ולכן הוא לא מוצג. אפשר לעדכן אותו ב", link("profile/goals", "שינוי מטרות"), "."] : !target && ["עוד לא נקבע יעד. אפשר להוסיף ב", link("profile/goals", "שינוי מטרות"), "."];
  const more = [changes(), numbers.children.length > 0 && numbers, note && el("p", { class: "hint" }, note),
    old && el("p", { class: "hint" }, "אחוז השומן או מסת השריר השמורים לא מסתדרים עם המשקל של היום, ולכן הדמות לפי הערכה. אפשר לעדכן ב", link("start/composition", "עריכת התשובות"), ".")];
  if (none) return [el("div", { class: "card stack" }, el("p", {}, NO_FIGURE[none]), Object.values(today).some((x) => typeof x === "number") && describe("today", today), target && describe("goal", target), disclaimer()), ...more];
  const viewer = createViewer({ look: { ...(draft.hair && { hair: draft.hair }), ...(draft.skin && { skin: draft.skin }) } });
  viewer.show({ today, goal: target });
  return [viewer.root, viewer.turning, ...more, el("details", {}, el("summary", {}, "תיאור הדמויות בטקסט"), viewer.description)];
}

// הצעות אחרי שינוי. שום דבר לא מתעדכן לבד (NUT-19, WRK-01)
export function offers({ profile, store, food }) {
  const slot = el("div", { class: "stack" });
  function draw() {
    const plan = store.plan(), old = plan?.basis?.light !== undefined && answersChanged(plan, profile);
    const kcal = targetOffer({ profile, food, redraw: () => { draw(); document.querySelector("h1")?.focus(); } });
    if (kcal) kcal.querySelector("h2").textContent = "לעדכן את יעד הקלוריות?"; // כאן יש גם משקל יעד
    const cards = [kcal,
      old && el("section", { class: "card lilac stack", "aria-labelledby": "plan-offer" }, el("h2", { id: "plan-offer" }, "לעדכן את תוכנית האימונים?"),
        el("p", {}, "התשובות השתנו מאז שהתוכנית נבנתה. התוכנית הנוכחית נשארת עד שמעדכנים אותה, ואימונים שבוצעו לא משתנים."),
        el("a", { class: "btn btn-outline", href: "#/workouts" }, "למסך האימונים"))].filter(Boolean);
    slot.hidden = !cards.length;
    slot.replaceChildren(...cards);
  }
  draw();
  for (const source of [food, store]) { const stop = source.subscribe(() => (slot.isConnected ? draw() : stop())); }
  return slot;
}

// נטען לבד, ושאר המסך לא מחכה. לא קוראים לזה ב"ללא יעדים" (SAF-02)
export function figurePlace({ user, profile }) {
  const place = el("div", { class: "stack" });
  async function load() {
    place.replaceChildren(el("p", { class: "card loading", role: "status" }, "טוענים את הדמויות…"));
    try {
      const { goal, weightKg } = await loadGoalAndWeight(user.uid);
      if (place.isConnected) place.replaceChildren(...figures(toDraft(profile, goal ?? null, weightKg)).filter(Boolean));
    } catch {
      place.replaceChildren(el("div", { class: "card stack", role: "alert" }, el("p", {}, "הדמויות לא נטענו. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."),
        el("button", { class: "btn btn-light", type: "button", onclick: load }, "ניסיון נוסף")));
    }
  }
  load();
  return place;
}
