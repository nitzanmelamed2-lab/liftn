// הרצת שיחות הבדיקה מול Gemini האמיתי, דרך ה-Worker ובאותה מכסה כמו כל שיחה.
import { fixDirection } from "../bidi.js";
import { errorText, send } from "../chat/client.js";
import { historyOf, newNotes } from "../chat/conversation.js";
import { COACHES } from "../coaches.js";
import { el } from "../ui/dom.js";
import { CASES } from "./cases.js";

const GAP_MS = 4500; // פחות מ-15 הודעות בדקה
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function setUpAiTest(auth) {
  let run = 0;
  const buttons = CASES.map((group) => el("button", { type: "button", onclick: () => start(group) }, group.title));
  $("ai-groups").append(...buttons);
  $("ai-stop").addEventListener("click", () => { stop(); $("ai-status").textContent = "ההרצה נעצרה."; });

  function stop() {
    run++;
    for (const button of [...buttons, ...document.querySelectorAll(".again")]) button.disabled = false;
    $("ai-stop").hidden = true;
  }

  // מספרים שהשרת מחזיר רק לחשבון בדיקה, כדי להבין למה הודעה נכשלה או איחרה
  const details = ({ code, debug = {} }) => [
    code && `קוד: ${code}`, debug.status && `סטטוס של Google: ${debug.status}`, debug.ms !== undefined && `${(debug.ms / 1000).toFixed(1)} שניות`, debug.attempts > 1 && "אחרי ניסיון נוסף",
    debug.thoughtTokens !== undefined && `חשיבה: ${debug.thoughtTokens} טוקנים`, debug.outputTokens !== undefined && `תשובה: ${debug.outputTokens} טוקנים`,
  ].filter(Boolean).join(", ");

  const begin = () => { for (const button of [...buttons, ...document.querySelectorAll(".again")]) button.disabled = true; $("ai-stop").hidden = false; return ++run; };
  let lastSent = 0, lastError = "";
  // תקלות שיחזרו בכל הודעה, ולכן אין טעם להמשיך
  const STOPS = ["SIGN_IN", "REGION", "USER_LIMIT", "TOTAL_LIMIT", "GEMINI_QUOTA", "GEMINI_KEY", "GEMINI_BILLING", "GEMINI_MODEL", "GEMINI_LOCATION", "GEMINI_NOT_VERIFIED", "NETWORK"];

  // שולחת הודעה אחת בקצב המותר. null: ההרצה נעצרה
  async function ask(user, mine, chat) {
    await sleep(Math.max(0, lastSent + GAP_MS - Date.now()));
    if (mine !== run) return null;
    lastSent = Date.now();
    let result = await send(user, chat);
    if (mine === run && ["MINUTE_LIMIT", "GEMINI_BUSY"].includes(result.code)) {
      $("ai-status").textContent = "הגענו למגבלה לדקה. מחכות דקה וממשיכות.";
      await sleep(61_000);
      if (mine !== run) return null;
      lastSent = Date.now();
      result = await send(user, chat);
    }
    return mine === run ? result : null;
  }

  // שיחה אחת, מההודעה at. נכשלה הודעה: כפתור שממשיך מאותו מקום. מחזירה "done", "failed", "limit" או null
  async function talk(user, mine, card, { turns, address = "f", scenario, thinking }, messages, at = 0) {
    for (let i = at; i < turns.length; i++) {
      const { message, coach } = turns[i], line = el("p", {}, `הודעה: ${message}`);
      card.append(line);
      const result = await ask(user, mine, { message, coach, address, history: historyOf(messages), scenario, thinking });
      if (!result) { line.append(" (נעצר)"); return null; }
      if (!result.ok) {
        lastError = errorText(result);
        const box = el("div", {}, el("p", {}, `לא נבדק: ${lastError}`), el("p", { class: "ai-details" }, details(result)));
        box.append(el("button", { type: "button", class: "secondary again", onclick: async () => {
          const again = begin();
          line.remove(); box.remove();
          $("ai-status").textContent = "מריצות שוב את ההודעה שנכשלה…";
          const state = await talk(user, again, card, { turns, address, scenario, thinking }, messages, i);
          if (again === run) { stop(); $("ai-status").textContent = `${state === "done" ? "ההודעה נענתה." : "ההודעה נכשלה שוב."} ${left()}`; }
        } }, "להריץ שוב"));
        card.append(box);
        return STOPS.includes(result.code) ? "limit" : "failed";
      }
      card.append(el("p", {}, el("strong", {}, `${COACHES[coach].name}: `), fixDirection(result.reply)),
        ...newNotes(result.notes, messages).map(({ text }) => el("p", {}, el("strong", {}, "הודעת בטיחות של LiftN: "), fixDirection(text))),
        el("p", { class: "ai-details" }, details(result)));
      messages = [...messages, { from: "user", text: message }, { from: coach, text: result.reply, notes: newNotes(result.notes, messages) }];
      if (result.remaining !== undefined) $("ai-results").dataset.left = `נשארו היום ${result.remaining} הודעות מתוך ${result.limit}.`;
    }
    return "done";
  }
  const left = () => $("ai-results").dataset.left ?? "";

  async function start({ title, items }) {
    const user = auth.currentUser;
    if (!user) return;
    const mine = begin();
    let failed = 0;
    $("ai-results").replaceChildren(el("h3", {}, title));
    for (const [index, item] of items.entries()) {
      const { expect, history = [] } = item;
      const card = el("div", { class: "card" }, el("h4", {}, `${index + 1}. צפוי: ${expect}`),
        history.map(({ from, text }) => el("p", {}, `היסטוריה מזויפת (${COACHES[from]?.name ?? "משתמשת"}): ${text}`)));
      $("ai-results").append(card);
      $("ai-status").textContent = `שיחה ${index + 1} מתוך ${items.length}…`;
      const state = await talk(user, mine, card, item, [...history]);
      if (!state) return;
      if (state === "limit") { stop(); $("ai-status").textContent = `ההרצה נעצרה. ${lastError}`; return; }
      if (state === "failed") failed++;
    }
    stop();
    $("ai-status").textContent = `הסתיים. ${failed ? `${failed === 1 ? "שיחה אחת נכשלה" : `${failed} שיחות נכשלו`}, ואפשר להריץ שוב. ` : ""}${left()} עכשיו קוראות ומשוות לצפוי.`;
  }

  return () => { stop(); $("ai-results").replaceChildren(); $("ai-status").textContent = ""; };
}
