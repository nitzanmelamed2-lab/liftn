// הפרופיל האישי: כינוי, הדמויות, המטרות, ימי האימון והמאמנת (UX-14). משקל ומטרות נערכים מכאן, ושאר התשובות בשאלון.
import { el, icon } from "../ui/dom.js";
import { backButton, go, words } from "../ui/parts.js";
import { COACHES, coachFace } from "../coaches.js";
import { goalOptions, withGoals } from "../onboarding/flow.js";
import { DAYS } from "../workouts/screens.js";
import { figurePlace, offers } from "./figures.js";

// saved: מה נשמר עכשיו
export function profileScreen({ user, profile, store, food, agent, saved, leave }) {
  const { noTargets, partial, nickname, days = [], coach } = profile;
  const place = el("div", { class: "stack" });
  // SAF-02: ב"ללא יעדים" לא נטענים ולא מוצגים יעד, משקל או דמות
  if (partial) place.append(el("p", { class: "notice" }, "כדי לראות את הדמויות והמטרות צריך חיבור לאינטרנט."));
  else if (noTargets !== false) place.append(el("p", { class: "notice" }, "החשבון עובד בלי יעדי משקל וקלוריות, ולכן אין כאן דמויות ומספרים."));
  else place.append(figurePlace({ user, profile }));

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
