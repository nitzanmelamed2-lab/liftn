// הפנייה ל-Gemini. נשלחים רק הוראות המערכת, והשיחה או התמונה: בלי מזהה, שם או אימייל, ובלי כלים (BOT-05).
// Interactions API הוא הממשק ש-Google ממליצה עליו: https://ai.google.dev/gemini-api/docs/interactions

const URL = "https://generativelanguage.googleapis.com/v1/interactions";
export const TIMEOUT_MS = 20_000;
// כולל שלבי החשיבה: https://ai.google.dev/gemini-api/docs/thinking#token-limits . אורך התשובה מוגבל בהוראות.
const MAX_OUTPUT_TOKENS = 1500;
const BLOCKED = new Set(["safety", "recitation", "language", "prohibited_content", "spii", "blocklist", "content_blocked"]);

// הטקסט של Google לא מועבר לאתר, רק קוד משלנו.
function errorCode(status, { code, message = "" } = {}) {
  if (/location is not supported/i.test(message)) return "GEMINI_LOCATION";
  if (/must be verified|VERIFICATION_REQUIRED/i.test(message)) return "GEMINI_NOT_VERIFIED";
  if (BLOCKED.has(code)) return "BLOCKED";
  if (code === "quota_exceeded") return "GEMINI_QUOTA";
  if (status === 429) return "GEMINI_BUSY";
  if (status === 401 || status === 403 || /api key/i.test(message)) return "GEMINI_KEY";
  if (status === 402) return "GEMINI_BILLING";
  if (status === 404) return "GEMINI_MODEL";
  if (status >= 500) return "GEMINI_DOWN";
  return "GEMINI_FAILED";
}

// thinking: ברירת המחדל של המודל היא minimal, ונתמכים גם low, medium ו-high: https://ai.google.dev/gemini-api/docs/thinking
// format: מבנה קבוע לתשובה, רק בצילום ארוחה (photo.js).
// debug: מספרים בלבד, בלי טקסט. index.js מחזיר אותם רק לחשבונות בדיקה.
export async function askGemini({ instruction, input, model, apiKey, format, thinking = "minimal", maxTokens = MAX_OUTPUT_TOKENS, timeoutMs = TIMEOUT_MS }) {
  let response;
  let body;
  try {
    response = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model,
        system_instruction: instruction,
        input,
        store: false,
        ...(format && { response_format: format }),
        generation_config: { max_output_tokens: maxTokens, thinking_level: thinking },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    body = await response.json();
  } catch (error) {
    // שלוש סיבות שונות, ולכל אחת קוד משלה: עבר הזמן, אין חיבור, או דף שגיאה בלי JSON
    if (error?.name === "TimeoutError") return { ok: false, code: "GEMINI_TIMEOUT", debug: {} };
    if (!response) return { ok: false, code: "GEMINI_NETWORK", debug: {} };
    return { ok: false, code: "GEMINI_DOWN", debug: { status: response.status } };
  }
  const debug = { status: response.status, thoughtTokens: body.usage?.total_thought_tokens, outputTokens: body.usage?.total_output_tokens };
  if (!response.ok || body.error) return { ok: false, code: errorCode(response.status, body.error), debug };

  const reply = (body.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
  if (!reply) return { ok: false, code: "NO_REPLY", debug };
  return { ok: true, reply, cut: body.status === "incomplete", debug };
}
