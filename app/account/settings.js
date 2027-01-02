// הגדרות ומחיקת חשבון (ACC-04).
import {
  EmailAuthProvider, deleteUser, reauthenticateWithCredential, signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { auth } from "../firebase.js";
import { deleteAllData } from "../data.js";
import { el } from "../ui/dom.js";
import { busy, field, showProblems } from "../ui/form.js";
import { DIALOG, backButton, backTo, go, me, words } from "../ui/parts.js";
import { passwordError } from "./errors.js";

const row = (href, title, text) => el("a", { class: "row plain", href }, words(title, text), go());

export function settings({ user, profile, store, food, activities, extras, steps, back }) {
  const alert = el("p", { class: "alert", role: "alert" }), leave = async (button) => {
    try { await busy(button, async () => { await signOut(auth); }); } catch { alert.textContent = "היציאה לא הצליחה. אפשר לנסות שוב."; }
  };
  // רישום שעוד לא נשלח נמחק ביציאה, ולכן שואלים קודם
  const dialog = el("dialog", { class: DIALOG, "aria-labelledby": "unsent" },
    el("form", { method: "dialog", class: "stack" }, el("h2", { id: "unsent" }, "יש רישום שעוד לא נשלח"),
      el("p", {}, "חלק מהרישומים שמורים רק בטלפון הזה, ויימחקו ביציאה. כדאי להתחבר לאינטרנט ולנסות שוב."),
      el("button", { class: "btn", value: "stay" }, "להישאר"), el("button", { class: "btn btn-outline", value: "leave" }, "לצאת ולמחוק את הרישום")));
  return el("main", { class: "page with-nav" },
    el("div", { class: "headline" }, backButton("חזרה לפרופיל", () => back("profile")), el("h1", { tabindex: "-1" }, "הגדרות"), me()),
    el("p", {}, "מחובר החשבון ", el("bdi", { class: "font-strong wrap-anywhere" }, user.email)),
    profile.noTargets && el("p", { class: "notice" }, "החשבון עובד בלי יעדי משקל וקלוריות."),
    el("div", { class: "stack" },
      row("#/start/name", "התשובות שלי", "עדכון השאלון: פרטים, מטרה, ימים וסוגי אימון"),
      row("#/coaches", "המאמנת שלי", "החלפה בכל רגע"),
      row("credits.html", "מקורות ורישיונות", "מי יצר את הגופן, האייקונים והדמויות"),
      row("check/", "דף הבדיקה", "הרשאות ושיחות בדיקה עם ה-AI"),
      row("#/settings/delete", "מחיקת החשבון", "עם כל הנתונים")),
    alert,
    el("button", { class: "btn btn-outline", type: "button", onclick: async (event) => {
      const button = event.currentTarget;
      const stores = [store, food, activities, extras, steps], unsent = () => stores.reduce((sum, x) => sum + x.waiting(), 0);
      if (unsent()) await busy(button, () => Promise.race([Promise.all(stores.map((x) => x.sync())), new Promise((resolve) => { setTimeout(resolve, 5000); })]));
      if (!unsent()) return leave(button);
      dialog.returnValue = "";
      dialog.addEventListener("close", () => { if (dialog.returnValue === "leave") leave(button); }, { once: true });
      dialog.showModal();
    } }, "יציאה"), dialog);
}

export function deleteAccount({ user, store, food, activities, extras, steps, setNotice }) {
  const alert = el("p", { class: "alert", role: "alert" }), status = el("p", { class: "hint", role: "status" });
  const send = el("button", { class: "btn", type: "submit" }, "המשך למחיקה");
  const dialog = el("dialog", { class: DIALOG, "aria-labelledby": "sure" },
    el("form", { method: "dialog", class: "stack" },
      el("h2", { id: "sure" }, "למחוק את החשבון?"), el("p", {}, "אי אפשר לשחזר אחרי המחיקה."),
      el("button", { class: "btn btn-outline", value: "no" }, "להשאיר את החשבון"),
      el("button", { class: "btn", value: "yes" }, "למחוק הכול")));
  const confirmed = () => new Promise((resolve) => {
    dialog.returnValue = "";
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
    dialog.showModal();
  });

  return el("main", { class: "page with-nav" },
    el("div", { class: "topbar" }, backTo("#/settings", "חזרה להגדרות"), me()), el("h1", { tabindex: "-1" }, "מחיקת החשבון"),
    el("div", { class: "card stack" },
      el("p", {}, "יימחקו החשבון וכל מה ששמור בו: התשובות לשאלון, יעדים, שקילות, יומן האכילה והמים, אימונים ופעילויות, צעדים, הצעות וזיכרון המאמן."),
      el("p", {}, "אירועים שכבר נכתבו ליומן Google של חשבון בדיקה לא נמחקים.")),
    el("form", { class: "stack", novalidate: true, onsubmit: async (event) => {
      event.preventDefault();
      const form = event.target, password = form.elements.password.value;
      alert.textContent = "";
      if (!showProblems(form, password ? {} : { password: "צריך להזין את הסיסמה." })) return;
      await busy(send, async () => {
        try { await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password)); } catch (error) { alert.textContent = passwordError(error); return; }
        if (!await confirmed()) return;
        try {
          status.textContent = "מוחקים את הנתונים…";
          await Promise.all([store.pause(), food.pause(), activities.pause(), extras.pause(), steps.pause()]); // שום רישום לא נשלח אחרי שהנתונים נמחקו
          await deleteAllData(user.uid);
          setNotice("החשבון וכל הנתונים נמחקו.");
          await deleteUser(user);
        } catch {
          store.resume(); food.resume(); activities.resume(); extras.resume(); steps.resume();
          setNotice("");
          status.textContent = "";
          alert.textContent = "המחיקה לא הושלמה. החשבון עדיין קיים, וייתכן שחלק מהנתונים כבר נמחקו. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.";
        }
      });
    } },
    // מנהל הסיסמאות צריך לדעת לאיזה חשבון שייכת הסיסמה
    el("input", { type: "email", name: "email", autocomplete: "username", value: user.email, readonly: true, hidden: true }),
    field({ name: "password", icon: "lock-simple", label: "הסיסמה שלך, לאישור", type: "password", ltr: true, autocomplete: "current-password" }), alert, status, send),
    el("a", { class: "btn-text self-start", href: "#/settings" }, "ביטול"), dialog);
}
