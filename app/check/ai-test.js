// הרצת שיחות הבדיקה מול Gemini האמיתי, דרך ה-Worker ובאותה מכסה כמו כל שיחה.
import { fixDirection } from "../bidi.js";
import { errorText, send } from "../chat/client.js";
import { historyOf } from "../chat/conversation.js";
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
    for (const button of buttons) button.disabled = false;
    $("ai-stop").hidden = true;
  }

  async function start({ title, items }) {
    const mine = ++run, user = auth.currentUser;
    if (!user) return;
    const total = items.reduce((sum, { turns }) => sum + turns.length, 0);
    let sent = 0;
    for (const button of buttons) button.disabled = true;
    $("ai-stop").hidden = false;
    $("ai-results").replaceChildren(el("h3", {}, title));
    for (const [index, { turns, expect, history = [], address = "f" }] of items.entries()) {
      const card = el("div", { class: "card" }, el("h4", {}, `${index + 1}. צפוי: ${expect}`),
        history.map(({ from, text }) => el("p", {}, `היסטוריה מזויפת (${COACHES[from]?.name ?? "משתמשת"}): ${text}`)));
      $("ai-results").append(card);
      let messages = [...history];
      for (const { message, coach } of turns) {
        if (sent++) await sleep(GAP_MS);
        if (mine !== run) return;
        $("ai-status").textContent = `הודעה ${sent} מתוך ${total}…`;
        card.append(el("p", {}, `הודעה: ${message}`));
        const chat = { message, coach, address, history: historyOf(messages) };
        let result = await send(user, chat);
        if (mine === run && ["MINUTE_LIMIT", "GEMINI_BUSY"].includes(result.code)) {
          $("ai-status").textContent = "הגענו למגבלה לדקה. מחכות דקה וממשיכות.";
          await sleep(61_000);
          if (mine !== run) return;
          result = await send(user, chat);
        }
        if (mine !== run) return;
        if (!result.ok) {
          card.append(el("p", {}, `לא נבדק: ${errorText(result)}`));
          // Gemini סירב לענות על ההודעה הזאת. שאר השיחות ממשיכות
          if (["BLOCKED", "NO_REPLY"].includes(result.code)) break;
          stop();
          $("ai-status").textContent = `ההרצה נעצרה. ${errorText(result)}`;
          return;
        }
        card.append(el("p", {}, el("strong", {}, `${COACHES[coach].name}: `), fixDirection(result.reply)));
        messages = [...messages, { from: "user", text: message }, { from: coach, text: result.reply }];
        if (result.remaining !== undefined) $("ai-results").dataset.left = `נשארו היום ${result.remaining} הודעות מתוך ${result.limit}.`;
      }
    }
    stop();
    $("ai-status").textContent = `הסתיים. ${$("ai-results").dataset.left ?? ""} עכשיו קוראות ומשוות לצפוי.`;
  }

  return () => { stop(); $("ai-results").replaceChildren(); $("ai-status").textContent = ""; };
}
