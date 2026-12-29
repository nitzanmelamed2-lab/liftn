// מסך השיחה (BOT-01, BOT-02). תשובה מוצגת כטקסט בלבד, ותמיד כתוב מי ענתה ושהיא נכתבה על ידי AI.
import { COACHES, coachFace } from "../coaches.js";
import { fixDirection } from "../bidi.js";
import { el, icon } from "../ui/dom.js";
import { choice, showProblems } from "../ui/form.js";
import { backButton, me } from "../ui/parts.js";
import { MAX_CHARS, errorText } from "./client.js";

const PRIVACY = "לא לכתוב פרטים אמיתיים, גם לא על בריאות.";

const bubble = ({ from, text, fixed, notes = [] }) => {
  const mine = from === "user";
  return el("div", { class: mine ? "bubble bubble-mine" : "bubble bubble-coach" },
    el("p", { class: "text-small font-strong mb-1" }, mine ? "ההודעה שלך" : fixed ? "הודעת בטיחות של LiftN" : `${COACHES[from].name}, נכתב על ידי AI`),
    el("p", { class: "whitespace-pre-line wrap-anywhere" }, mine ? text : fixDirection(text)),
    notes.map((note) => el("p", { class: "notice text-small mt-2" }, el("strong", {}, "הודעת בטיחות של LiftN: "), fixDirection(note.text))));
};

// מקלדת פתוחה בטלפון: התפריט יורד, והשדה יושב מיד מעליה. יש דפדפנים שמקטינים את החלון, ויש שלא
const KEYBOARD_PX = 120;
let tallest = 0, watched = null;
function fit() {
  const view = visualViewport, page = document.documentElement, typing = watched?.isConnected && document.activeElement === watched;
  const covered = view ? Math.max(0, innerHeight - view.height - view.offsetTop) : 0;
  if (!typing || innerHeight > tallest) tallest = innerHeight; // המסך יכול לגדול גם בזמן כתיבה
  const open = Boolean(typing) && (covered > KEYBOARD_PX || tallest - innerHeight > KEYBOARD_PX);
  page.classList.toggle("typing", open);
  page.style.setProperty("--keyboard", `${open ? Math.round(covered) : 0}px`);
}
function keyboard(field) {
  watched = field;
  for (const name of ["focus", "blur"]) field.addEventListener(name, () => requestAnimationFrame(fit));
}
visualViewport?.addEventListener("resize", fit);
visualViewport?.addEventListener("scroll", fit);
window.addEventListener("hashchange", () => requestAnimationFrame(fit));

export function chatScreen({ profile, chat, back, saveChatCoach }) {
  const alert = el("p", { class: "alert", role: "alert" }), status = el("p", { class: "hint", role: "status" });
  const log = el("div", { class: "stack", role: "log", "aria-label": "השיחה" });
  const scroll = el("div", { class: "log" }), bar = el("div", { class: "composer" });
  const toEnd = () => { scroll.scrollTop = scroll.scrollHeight; };
  const title = el("h1", { tabindex: "-1" });
  const nameNow = () => COACHES[chat.coach].name;
  const top = el("div", { class: "stack !gap-2.5" });
  const setTitle = () => { title.replaceChildren("שיחה", el("span", { class: "with" }, ` עם ${nameNow()}`)); document.title = `${title.textContent} | LiftN`; };

  const picker = el("fieldset", { class: "coaches-box" }, el("legend", { class: "sr-only" }, "עם מי מדברים?"),
    el("div", { class: "coaches" }, Object.entries(COACHES).map(([key, { name }]) => choice({
      name: "chat-coach", key, chosen: key === chat.coach, text: name,
      lead: el("img", { src: coachFace(key), alt: "", class: "face" }),
    }))));
  picker.addEventListener("change", async ({ target }) => {
    alert.textContent = "";
    chat.coach = target.value;
    setTitle();
    status.textContent = `${nameNow()} עונה מההודעה הבאה.`;
    try { await saveChatCoach(target.value); } catch { status.textContent = `${nameNow()} עונה בשיחה הזאת, אבל הבחירה לא נשמרה בחשבון.`; }
  });

  let drawn = 0;
  function draw() {
    const messages = chat.messages(), all = chat.pending ? [...messages, { from: "user", text: chat.pending.text }] : messages;
    // מוסיפים רק מה שחדש, כדי שקורא מסך לא יקריא את כל השיחה שוב
    if (drawn > all.length || all.length - drawn > 2 || drawn === 0) { log.replaceChildren(...all.map(bubble)); } else log.append(...all.slice(drawn).map(bubble));
    drawn = all.length;
    again.hidden = !all.length;
    empty.hidden = Boolean(all.length);
    submit.disabled = Boolean(chat.pending);
    toEnd();
    if (chat.pending) status.textContent = `${COACHES[chat.pending.coach].name} כותבת…`;
  }
  // תשובה שמגיעה אחרי שעברו למסך אחר נשמרת, ותופיע בכניסה הבאה
  chat.onchange = () => { if (title.isConnected) draw(); };

  const submit = el("button", { class: "btn send", type: "submit", "aria-label": "שליחה" }, icon("paper-plane-tilt", 24));
  const again = el("button", { class: "btn-text again", type: "button", onclick: () => {
    chat.restart(); drawn = 0; draw();
    alert.textContent = ""; status.textContent = "השיחה הקודמת נמחקה.";
    form.elements.message.focus();
  } }, "שיחה חדשה");
  const empty = el("p", { class: "hint" }, "אפשר לשאול מה יש לך היום, על תרגילים, על התמדה, על תזונה באופן כללי ועל השימוש באפליקציה.");
  const text = el("textarea", { class: "input", id: "message", name: "message", rows: "1", maxlength: String(MAX_CHARS), "aria-describedby": "message-hint message-problem" });
  const form = el("form", { class: "stack !gap-1.5", novalidate: true, onsubmit: async (event) => {
    event.preventDefault();
    const message = text.value.trim();
    alert.textContent = "";
    if (chat.pending || !showProblems(form, message ? {} : { message: "צריך לכתוב הודעה." })) return;
    text.value = "";
    const result = await chat.ask(message, profile.address ?? "neutral");
    if (!result || !title.isConnected) return;
    if (!result.ok) {
      status.textContent = "";
      alert.textContent = errorText(result);
      if (!text.value) text.value = message; // הטקסט לא הולך לאיבוד
      return;
    }
    const left = result.remaining === undefined ? "" : `נשארו היום ${result.remaining} הודעות מתוך ${result.limit}.`;
    status.textContent = `${result.cut ? "התשובה ארוכה ונקטעה. " : ""}${left}`;
    log.lastElementChild.scrollIntoView({ block: "nearest" }); // תשובה ארוכה: מתחילים לקרוא מההתחלה שלה
  } },
  alert, status, el("div", { class: "field" }, el("label", { class: "sr-only", for: "message" }, "ההודעה שלך"),
    el("p", { class: "hint", id: "message-hint" }, `${PRIVACY} עד ${MAX_CHARS} תווים.`),
    el("div", { class: "field-box" }, text, submit), el("p", { class: "problem", id: "message-problem" })));

  const talk = () => { top.append(picker); for (const [name, value] of [["tabindex", "0"], ["role", "group"], ["aria-label", "הודעות"]]) scroll.setAttribute(name, value); scroll.replaceChildren(empty, log); bar.replaceChildren(form); draw(); keyboard(text); if (!chat.pending) status.textContent = ""; };
  const agree = el("section", { class: "card stack", "aria-labelledby": "before" },
    el("h2", { id: "before" }, "לפני שמתחילים"),
    el("p", { class: "font-strong" }, PRIVACY),
    el("p", {}, "ההודעות נשלחות ל-Google. היא רשאית להשתמש בהן כדי לשפר את המוצרים שלה, ובודקים אנושיים עשויים לקרוא אותן. בלי שם, אימייל, טלפון, מחלה או תרופה."),
    el("p", {}, "גם תוכנית האימונים שלך, ומה שביצעת השבוע, נשלחים ל-Google, בלי שם, משקל או דיווחי כאב."),
    el("p", {}, "התשובות נכתבות על ידי AI ועלולות לטעות. הן לא ייעוץ רפואי. המאמנות רואות את האימונים שלך, ולא משנות דבר באפליקציה."),
    el("p", {}, "השיחה נשמרת רק בלשונית הזאת, ונמחקת ביציאה."),
    el("button", { class: "btn", type: "button", onclick: () => { chat.accept(); talk(); text.focus(); } }, "הבנתי, אפשר להתחיל"));

  top.append(el("div", { class: "topbar" }, backButton("חזרה למאמנות", () => back("coaches")), title, again, me()));
  setTitle();
  again.hidden = true;
  if (chat.accepted()) { talk(); requestAnimationFrame(toEnd); } else scroll.replaceChildren(agree);
  return el("main", { class: "chat" }, top, scroll, bar);
}
