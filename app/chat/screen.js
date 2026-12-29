// מסך השיחה (BOT-01, BOT-02). תשובה מוצגת כטקסט בלבד, ותמיד כתוב מי ענתה ושהיא נכתבה על ידי AI.
import { COACHES, coachPhoto } from "../coaches.js";
import { fixDirection } from "../bidi.js";
import { el, icon } from "../ui/dom.js";
import { choice, showProblems } from "../ui/form.js";
import { MAX_CHARS, errorText } from "./client.js";

const PRIVACY = "לא לכתוב פרטים אמיתיים, גם לא על בריאות.";

const bubble = ({ from, text, fixed }) => {
  const mine = from === "user";
  return el("div", { class: mine ? "rounded-field bg-soft p-4 ms-8" : "card me-8" },
    el("p", { class: "text-small font-strong mb-1" }, mine ? "ההודעה שלך" : fixed ? "הודעת בטיחות של LiftN" : `${COACHES[from].name}, נכתב על ידי AI`),
    el("p", { class: "whitespace-pre-line wrap-anywhere" }, mine ? text : fixDirection(text)));
};

export function chatScreen({ profile, chat, back, saveChatCoach }) {
  const alert = el("p", { class: "alert", role: "alert" }), status = el("p", { class: "hint", role: "status" });
  const log = el("div", { class: "stack", role: "log", "aria-label": "השיחה" });
  const area = el("div", { class: "stack" });
  const title = el("h1", { tabindex: "-1" });
  const nameNow = () => COACHES[chat.coach].name;
  const setTitle = () => { title.textContent = `שיחה עם ${nameNow()}`; document.title = `${title.textContent} | LiftN`; };

  const picker = el("fieldset", {}, el("legend", { class: "group-label mb-2" }, "עם מי מדברים?"),
    el("div", { class: "grid grid-cols-2 gap-3" }, Object.entries(COACHES).map(([key, { name }]) => choice({
      name: "chat-coach", key, chosen: key === chat.coach, text: name,
      lead: el("img", { src: coachPhoto(key), alt: "", class: "size-11 rounded-button object-cover object-[50%_12%] shrink-0" }),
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
    if (chat.pending) status.textContent = `${COACHES[chat.pending.coach].name} כותבת…`;
  }
  // תשובה שמגיעה אחרי שעברו למסך אחר נשמרת, ותופיע בכניסה הבאה
  chat.onchange = () => { if (title.isConnected) draw(); };

  const submit = el("button", { class: "btn", type: "submit" }, "שליחה");
  const again = el("button", { class: "btn-text self-start", type: "button", onclick: () => {
    chat.restart(); drawn = 0; draw();
    alert.textContent = ""; status.textContent = "השיחה הקודמת נמחקה.";
    form.elements.message.focus();
  } }, "שיחה חדשה");
  const empty = el("p", { class: "hint" }, "אפשר לשאול על תרגילים, על התמדה, על תזונה באופן כללי ועל השימוש באפליקציה.");
  const text = el("textarea", { class: "input block w-full py-3 px-2 resize-none", id: "message", name: "message", rows: "3", maxlength: String(MAX_CHARS), "aria-describedby": "message-hint message-problem" });
  const form = el("form", { class: "stack", novalidate: true, onsubmit: async (event) => {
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
    log.lastElementChild.scrollIntoView({ block: "nearest" });
  } },
  el("div", { class: "field" }, el("label", { for: "message" }, "ההודעה שלך"),
    el("p", { class: "hint", id: "message-hint" }, `${PRIVACY} עד ${MAX_CHARS} תווים.`),
    el("div", { class: "field-box" }, text), el("p", { class: "problem", id: "message-problem" })), alert, status, submit, again);

  const talk = () => { area.replaceChildren(picker, empty, log, form); draw(); if (!chat.pending) status.textContent = ""; };
  const agree = el("section", { class: "card stack", "aria-labelledby": "before" },
    el("h2", { id: "before" }, "לפני שמתחילים"),
    el("p", { class: "font-strong" }, PRIVACY),
    el("p", {}, "ההודעות נשלחות ל-Google. היא רשאית להשתמש בהן כדי לשפר את המוצרים שלה, ובודקים אנושיים עשויים לקרוא אותן. בלי שם, אימייל, טלפון, מחלה או תרופה."),
    el("p", {}, "התשובות נכתבות על ידי AI ועלולות לטעות. הן לא ייעוץ רפואי. המאמנות לא רואות את האימונים שלך, ולא משנות דבר באפליקציה."),
    el("p", {}, "השיחה נשמרת רק בלשונית הזאת, ונמחקת ביציאה."),
    el("button", { class: "btn", type: "button", onclick: () => { chat.accept(); talk(); text.focus(); } }, "הבנתי, אפשר להתחיל"));

  setTitle();
  if (chat.accepted()) talk(); else area.replaceChildren(agree);
  return el("main", { class: "page with-nav" },
    el("div", { class: "topbar" }, el("button", { class: "btn-round", type: "button", "aria-label": "חזרה למאמנות", onclick: () => back("coaches") }, icon("arrow-right"))),
    title, area);
}
