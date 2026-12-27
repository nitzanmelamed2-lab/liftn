// ניסוי שלב 0: הודעה אחת ל-Gemini, דרך ה-Worker בלבד. אין כאן מפתח או הוראות מערכת (SAF-06).
import { fixDirection } from "./bidi.js";

// הכתובת ציבורית ולא סודית. ריקה עד שה-Worker מוקם לפי docs/setup-worker.md.
const WORKER_URL = "";

const $ = (id) => document.getElementById(id);
const time = (iso) => new Date(iso).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });

const ERRORS = {
  SIGN_IN: "הכניסה פגה. צריך לצאת ולהיכנס שוב.",
  BAD_MESSAGE: "אפשר לשלוח טקסט באורך של עד 500 תווים.",
  REGION: "ההדגמה פועלת בישראל, ולא זמינה באזור שממנו מתבצעת הגלישה.",
  USER_LIMIT: "המכסה היומית שלך נגמרה.",
  TOTAL_LIMIT: "המכסה היומית של האפליקציה נגמרה.",
  GEMINI_QUOTA: "המכסה היומית של Google נגמרה. שאר האפליקציה ממשיכה לעבוד.",
  GEMINI_BUSY: "יש עומס כרגע. כדאי לנסות שוב בעוד דקה.",
  GEMINI_DOWN: "Gemini לא ענה. כדאי לנסות שוב בעוד דקה.",
  BLOCKED: "Gemini לא עונה על הודעה כזאת. אפשר לנסח אחרת.",
  NETWORK: "אין חיבור לשירות. כדאי לבדוק את האינטרנט ולנסות שוב.",
  NO_REPLY: "לא התקבלה תשובה. אפשר לנסח אחרת.",
};

function errorText({ code, resetsAt }) {
  const text = ERRORS[code] ?? `השירות לא זמין כרגע (${code}).`;
  return resetsAt ? `${text} היא תתחדש בשעה ${time(resetsAt)}, ושאר האפליקציה ממשיכה לעבוד.` : text;
}

async function send(user, message) {
  let response;
  try {
    response = await fetch(`${WORKER_URL}/message`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(30_000),
    });
    return { ok: response.ok, ...await response.json() };
  } catch {
    // דף שגיאה של Cloudflare מגיע בלי JSON.
    return { ok: false, code: response ? `HTTP ${response.status}` : "NETWORK" };
  }
}

function clear() {
  $("ai-form").reset();
  $("ai-reply").hidden = true;
  $("ai-text").textContent = "";
  $("ai-status").textContent = WORKER_URL ? "" : "ה-Worker עוד לא מחובר לאתר.";
}

export function setUpAiTest(auth) {
  $("ai-button").disabled = !WORKER_URL;
  $("ai-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const user = auth.currentUser;
    const message = $("ai-message").value.trim();
    if (!user || !message) return;

    $("ai-button").disabled = true;
    $("ai-reply").hidden = true;
    $("ai-status").textContent = "ההודעה נשלחה, מחכים לתשובה…";
    const result = await send(user, message);
    $("ai-button").disabled = false;
    if (auth.currentUser?.uid !== user.uid) return; // התשובה שייכת למי ששאלה

    $("ai-text").textContent = result.ok ? fixDirection(result.reply) : "";
    $("ai-reply").hidden = !result.ok;
    const cut = result.cut ? "התשובה ארוכה ונקטעה. " : "";
    $("ai-status").textContent = result.ok
      ? `${cut}נשארו היום ${result.remaining} הודעות מתוך ${result.limit}.`
      : errorText(result);
  });
  return clear;
}
