// כניסה, הרשמה ואיפוס סיסמה (ACC-01 עד ACC-06, SAF-03).
import {
  createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { auth } from "../firebase.js";
import { saveSignup } from "../data.js";
import { coachPhoto } from "../coaches.js";
import { el } from "../ui/dom.js";
import { logo } from "../ui/logo.js";
import { busy, choice, field, numberField, readNumber, showProblems } from "../ui/form.js";
import { backTo } from "../ui/parts.js";
import { inRange } from "../onboarding/flow.js";
import { loginError, resetError, signupError } from "./errors.js";

const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function welcome({ notice }) {
  return el("main", { class: "screen welcome" },
    el("div", { class: "hero hero-today", "data-coach": "lia" }, el("div", { class: "in" }, ["lia", "nitzan"].map((coach) => el("img", { class: "cut", src: coachPhoto(coach), alt: "", "data-coach": coach })))),
    el("div", { class: "sheet items-center text-center" },
      el("h1", { tabindex: "-1", class: "flex justify-center w-full" }, logo("full", 16)),
      el("p", { class: "text-heading font-title" }, "להתחזק בקצב שלך"),
      el("p", { class: "notice w-full", role: "status" }, notice),
      el("div", { class: "w-full max-w-[24rem] flex flex-col gap-2" },
        el("a", { class: "btn", href: "#/signup" }, "יצירת חשבון"),
        el("a", { class: "btn-text", href: "#/login" }, "כבר יש לי חשבון")),
      el("p", { class: "hint" }, "התמונות נוצרו ב-AI. זו הדגמה, לא להזין פרטים אמיתיים.")));
}

const accountPage = (title, ...content) => el("main", { class: "page" },
  el("div", { class: "topbar" }, backTo("#/welcome", "חזרה"), logo("small", 5.6)),
  el("h1", { tabindex: "-1" }, title), ...content);

const emailField = () => field({ name: "email", icon: "envelope-simple", label: "אימייל", type: "email", ltr: true, autocomplete: "username", inputmode: "email", autocapitalize: "none", spellcheck: "false" });
const passwordField = (autocomplete, hint) => field({ name: "password", icon: "lock-simple", label: "סיסמה", hint, type: "password", ltr: true, autocomplete });

function accountForm(button, submit, ...fields) {
  const alert = el("p", { class: "alert", role: "alert" });
  const send = el("button", { class: "btn", type: "submit" }, button);
  return el("form", { class: "stack fill", method: "post", novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    alert.textContent = "";
    await busy(send, () => submit(event.target, (text) => { alert.textContent = text; }));
  } }, ...fields, alert, el("div", { class: "actions" }, send));
}

export function login() {
  return accountPage("כניסה", accountForm("כניסה", async (form, fail) => {
    const email = form.elements.email.value.trim(), password = form.elements.password.value;
    const problems = { ...(!EMAIL.test(email) && { email: "צריך כתובת כמו name@example.com." }), ...(!password && { password: "צריך להזין סיסמה." }) };
    if (!showProblems(form, problems)) return;
    try { await signInWithEmailAndPassword(auth, email, password); } catch (error) { fail(loginError(error)); }
  }, emailField(), passwordField("current-password")),
  el("div", { class: "flex flex-wrap justify-between" },
    el("a", { class: "btn-text", href: "#/reset" }, "שכחתי סיסמה"), el("a", { class: "btn-text", href: "#/signup" }, "יצירת חשבון")));
}

export function tooYoung(...actions) {
  return el("main", { class: "page" }, logo("small", 9),
    el("h1", { tabindex: "-1" }, "LiftN מיועדת לגיל 18 ומעלה"),
    el("div", { class: "card stack" },
      el("p", {}, "תודה על ההתעניינות. התוכניות כאן נבנו למבוגרים, ולכן אי אפשר להירשם בגיל הזה."),
      el("p", {}, "לא שמרנו שום פרט. למי שרוצה להתאמן, מורה לחינוך גופני או מאמנת מוסמכת הן כתובת טובה.")), ...actions);
}

export function signup({ show, beginDraft }) {
  const read = choice({ name: "acceptedDemo", key: "yes", multiple: true, lead: "shield-check", text: "קראתי, ולא אזין פרטים אמיתיים" });
  return accountPage("יצירת חשבון", el("p", { class: "text-muted -mt-2" }, "כמה פרטים, ומתחילות."), accountForm("יצירת חשבון", async (form, fail) => {
    const age = readNumber(form, "age"), email = form.elements.email.value.trim(), password = form.elements.password.value;
    // הגיל נבדק ראשון. מתחת ל-18 לא נוצר חשבון, ושום פרט לא נשמר או נשלח.
    if (Number.isInteger(age) && age >= 0 && age < 18) return show(tooYoung(el("a", { class: "btn-text", href: "#/welcome" }, "חזרה למסך הראשי")));
    const problems = {
      ...(!(Number.isInteger(age) && inRange("age", age)) && { age: "צריך להזין גיל בשנים שלמות." }),
      ...(!EMAIL.test(email) && { email: "צריך כתובת כמו name@example.com." }),
      ...(password.length < MIN_PASSWORD && { password: `צריך לפחות ${MIN_PASSWORD} תווים.` }),
      ...(!form.elements.acceptedDemo.checked && { acceptedDemo: "כדי להמשיך צריך לסמן שקראת." }),
    };
    if (!showProblems(form, problems)) return;
    const undo = beginDraft({ age, acceptedDemo: true, ageFromSignup: true });
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      // אם השמירה נכשלת לא נתקעים: השאלון ישמור הכול בסופו
      await saveSignup(user.uid, age).catch(() => {});
    } catch (error) { undo(); fail(signupError(error)); }
  },
  numberField({ name: "age", icon: "cake", label: "גיל", inputmode: "numeric", step: "1" }),
  emailField(), passwordField("new-password", `לפחות ${MIN_PASSWORD} תווים. לא סיסמה שבשימוש במקום אחר.`),
  el("div", { class: "field" },
    el("p", { class: "notice" }, el("strong", {}, "זו הדגמה לימודית. "), "לא להזין פרטים אמיתיים. אפשר להמציא."),
    read, el("p", { class: "problem", id: "acceptedDemo-problem" }))),
  el("a", { class: "btn-text self-center", href: "#/login" }, "כבר יש לי חשבון"));
}

export function reset() {
  const done = el("p", { class: "notice", role: "status" });
  return accountPage("איפוס סיסמה", el("p", {}, "נשלח קישור לבחירת סיסמה חדשה."), accountForm("שליחת קישור", async (form, fail) => {
    done.textContent = "";
    const email = form.elements.email.value.trim();
    if (!showProblems(form, EMAIL.test(email) ? {} : { email: "צריך כתובת כמו name@example.com." })) return;
    try { await sendPasswordResetEmail(auth, email); } catch (error) { const text = resetError(error); if (text) return fail(text); }
    done.textContent = "אם יש חשבון עם הכתובת הזאת, נשלח אליה קישור. כדאי לבדוק גם בדואר הזבל.";
  }, emailField()), done, el("a", { class: "btn-text self-start", href: "#/login" }, "חזרה לכניסה"));
}
