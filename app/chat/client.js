// הפנייה ל-Worker, וההודעות על תקלות. אין כאן מפתח או הוראות מערכת (SAF-06).
// הכתובת ציבורית ולא סודית.
export const WORKER_URL = "https://liftn-ai.testliftn.workers.dev";
export const MAX_CHARS = 500;
const TOO_FAST = "נשלחו יותר מדי הודעות בדקה האחרונה. כדאי לנסות שוב בעוד דקה.";

const time = (iso) => new Date(iso).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });

const ERRORS = {
  SIGN_IN: "הכניסה פגה. צריך לצאת ולהיכנס שוב.",
  BAD_MESSAGE: "ההודעה לא נשלחה. אפשר לרענן את הדף ולנסות שוב, עם עד 500 תווים.",
  REGION: "ההדגמה פועלת בישראל, ולא זמינה באזור שממנו מתבצעת הגלישה.",
  USER_LIMIT: "המכסה היומית שלך נגמרה.",
  TOTAL_LIMIT: "המכסה היומית של כל האפליקציה נגמרה. היא משותפת לכל המשתמשים, לצ׳אט ולצילום.",
  GEMINI_QUOTA: "המכסה היומית של Google נגמרה. שאר האפליקציה ממשיכה לעבוד.",
  MINUTE_LIMIT: TOO_FAST,
  GEMINI_BUSY: TOO_FAST,
  GEMINI_DOWN: "Gemini לא זמין כרגע. כדאי לנסות שוב בעוד דקה.",
  GEMINI_TIMEOUT: "Gemini לא ענה בזמן. כדאי לנסות שוב בעוד דקה.",
  GEMINI_NETWORK: "החיבור ל-Gemini נכשל. כדאי לנסות שוב בעוד דקה.",
  GARBLED: "התשובה יצאה משובשת. אפשר לשלוח שוב.",
  BLOCKED: "Gemini לא עונה על הודעה כזאת. אפשר לנסח אחרת.",
  NETWORK: "אין חיבור לשירות. השיחה עובדת רק עם אינטרנט. כדאי לבדוק את החיבור ולנסות שוב.",
  NO_REPLY: "לא התקבלה תשובה. אפשר לנסח אחרת.",
};

export function errorText({ code, resetsAt }) {
  const text = ERRORS[code] ?? `השירות לא זמין כרגע (${code}).`;
  return resetsAt ? `${text} היא תתחדש בשעה ${time(resetsAt)}, ורישום ידני ושאר האפליקציה ממשיכים לעבוד.` : text;
}

// chat: { message, coach, address, history }. השרת בודק הכול שוב. scenario, thinking: רק מדף הבדיקה, ורק לחשבון בדיקה.
export async function send(user, { message, coach, address, history, scenario, thinking }) {
  let response;
  try {
    response = await fetch(`${WORKER_URL}/message`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ message, coach, address, history, scenario, thinking }),
      signal: AbortSignal.timeout(40_000),
    });
    return { ...await response.json(), ok: response.ok };
  } catch {
    // דף שגיאה של Cloudflare מגיע בלי JSON.
    return { ok: false, code: response ? `HTTP ${response.status}` : "NETWORK" };
  }
}
