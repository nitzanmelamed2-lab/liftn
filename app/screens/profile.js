// הפרופיל האישי: כינוי, הדמויות, המטרות, ימי האימון והמאמנת (UX-14). משקל ומטרות נערכים מכאן, ושאר התשובות בשאלון.
import { el, icon } from "../ui/dom.js";
import { backButton, facts, go, words } from "../ui/parts.js";
import { COACHES, coachFace } from "../coaches.js";
import { loadGoalAndWeight } from "../data.js";
import { createViewer, describe, disclaimer } from "../avatar/viewer.js";
import { avatarBodies, compositionProblem, goalOptions, toDraft, withGoals } from "../onboarding/flow.js";
import { DAYS } from "../workouts/screens.js";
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
function offers({ profile, store, food }) {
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

// saved: מה נשמר עכשיו
export function profileScreen({ user, profile, store, food, agent, saved, leave }) {
  const { noTargets, partial, nickname, days = [], coach } = profile;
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
  // SAF-02: ב"ללא יעדים" לא נטענים ולא מוצגים יעד, משקל או דמות
  if (partial) place.append(el("p", { class: "notice" }, "כדי לראות את הדמויות והמטרות צריך חיבור לאינטרנט."));
  else if (noTargets !== false) place.append(el("p", { class: "notice" }, "החשבון עובד בלי יעדי משקל וקלוריות, ולכן אין כאן דמויות ומספרים."));
  else load();

  const goals = partial ? null : goalOptions({ noTargets: noTargets !== false }).filter(([key]) => withGoals(profile).goals?.includes(key)).map(([, name]) => name);
  const line = (name, title, value) => el("div", { class: "row plain" }, el("dt", { class: "flex items-center gap-2 font-strong" }, el("span", { class: "text-action" }, icon(name, 24)), title), el("dd", { class: "grow basis-[9rem] text-end wrap-anywhere" }, value));
  return el("main", { class: "page with-nav" },
    el("div", { class: "headline" }, backButton("חזרה", leave), el("h1", { tabindex: "-1" }, "הפרופיל שלי")),
    el("p", { class: "text-heading font-strong wrap-anywhere" }, nickname ? el("bdi", {}, nickname) : "עוד לא נבחר כינוי"),
    saved && el("p", { class: "notice", tabindex: "-1", "data-key": "saved" }, saved),
    place,
    !partial && noTargets === false && offers({ profile, store, food }),
    el("dl", { class: "stack !gap-3" },
      goals && line("target", "המטרות", goals.join(", ") || "עוד לא נבחרו"),
      line("calendar-check", "ימי האימון", [...days].sort((a, b) => a - b).map((day) => DAYS[day]).join(", ") || "עוד לא נבחרו")),
    el("a", { class: "row", href: "#/coaches" }, COACHES[coach] ? el("img", { class: "face", src: coachFace(coach), alt: "" }) : el("span", { class: "badge" }, icon("chats", 24)),
      words(COACHES[coach]?.name ?? "עוד לא נבחרה מאמנת", COACHES[coach] ? "המאמנת שלך" : "לבחירה בין ניצן לליה"), go()),
    agent.access() && [["agent/memory", "brain", "זיכרון המאמן", "מה הסוכן זוכר. אפשר לתקן ולמחוק"], ["agent/runs", "list-checks", "יומן הסוכן", "מה נבדק, מה נשקל ומה נבחר"]]
      .map(([to, name, title, text]) => el("a", { class: "row plain", href: `#/${to}` }, el("span", { class: "text-action" }, icon(name, 24)), words(title, text), go())),
    el("a", { class: "btn", href: "#/start/name" }, "עריכת התשובות"),
    el("a", { class: "row plain", href: "#/settings" }, el("span", { class: "text-action" }, icon("gear", 24)), words("הגדרות", "חשבון, מקורות, יציאה ומחיקה"), go()));
}
