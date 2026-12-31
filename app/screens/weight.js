// עדכון משקל מהפרופיל (UX-14, NUT-19). כל שמירה היא שקילה חדשה, ואי אפשר לבטל אותה. לכן שואלים כשהמספר רחוק מהקודם.
// בלי מחמאה ובלי נזיפה, ואותו נוסח לעלייה ולירידה (SAF-04).
import { el } from "../ui/dom.js";
import { busy, numberField, readNumber, showProblems } from "../ui/form.js";
import { DIALOG, backButton } from "../ui/parts.js";
import { LIMITS, farWeight, inRange } from "../onboarding/flow.js";

const showDay = (date) => date.toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", year: "numeric" });

// load: { weightKg, weighedAt } של השקילה האחרונה. save: שומרת וחוזרת למסך שממנו נכנסו
export function weightScreen({ load, save, leave, leaveText = "חזרה לפרופיל" }) {
  const place = el("div", { class: "stack" });
  function show({ weightKg: before, weighedAt }) {
    const alert = el("p", { class: "alert", role: "alert" }), send = el("button", { class: "btn", type: "submit" }, "שמירה");
    const question = el("p", { id: "sure-numbers" });
    const dialog = el("dialog", { class: DIALOG, "aria-labelledby": "sure", "aria-describedby": "sure-numbers" }, el("form", { method: "dialog", class: "stack" },
      el("h2", { id: "sure" }, "זה המספר הנכון?"), question,
      el("button", { class: "btn", value: "yes" }, "כן, לשמור"), el("button", { class: "btn btn-outline", value: "no" }, "תיקון המספר")));
    const sure = (now) => new Promise((resolve) => {
      question.textContent = `השקילה הקודמת הייתה ${before} ק״ג, ועכשיו הוזן ${now} ק״ג.`;
      dialog.returnValue = "";
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
      dialog.showModal();
    });
    const form = el("form", { class: "stack", novalidate: true, onsubmit: async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      alert.textContent = "";
      const now = readNumber(form, "weightKg"), [min, max] = LIMITS.weightKg;
      if (!showProblems(form, now === undefined || !inRange("weightKg", now) ? { weightKg: `צריך מספר בין ${min} ל-${max}.` } : {})) return;
      let fix = false;
      await busy(send, async () => {
        if (farWeight(before, now) && !await sure(now)) { fix = true; return; }
        try { await save(now); } catch { alert.textContent = "המשקל לא נשמר. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."; }
      });
      if (fix) form.elements.weightKg.select();
    } }, numberField({ name: "weightKg", icon: "scales", label: "משקל היום בק״ג", hint: before && `השקילה הקודמת: ${before} ק״ג${weighedAt ? `, ${showDay(weighedAt)}` : ""}.` }),
    alert, send, el("p", { class: "hint" }, "השקילות הקודמות נשארות. שאר התשובות לא משתנות."));
    place.replaceChildren(form, dialog);
  }
  async function open() {
    place.replaceChildren(el("p", { role: "status" }, "טוענים את השקילה הקודמת…"));
    try { const last = await load(); if (place.isConnected) show(last); } catch {
      place.replaceChildren(el("div", { class: "card stack", role: "alert" }, el("p", {}, "השקילה הקודמת לא נטענה. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."),
        el("button", { class: "btn btn-light", type: "button", onclick: open }, "ניסיון נוסף")));
    }
  }
  open();
  return el("main", { class: "page with-nav" }, el("div", { class: "headline" }, backButton(leaveText, leave), el("h1", { tabindex: "-1" }, "עדכון משקל")), place);
}
