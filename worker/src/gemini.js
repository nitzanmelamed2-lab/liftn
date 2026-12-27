// הפנייה ל-Gemini. נשלחים רק הוראות המערכת והודעת המשתמש: בלי מזהה, שם או אימייל.
// Interactions API הוא הממשק ש-Google ממליצה עליו: https://ai.google.dev/gemini-api/docs/interactions
import { SYSTEM_INSTRUCTION } from "./prompt.js";

const URL = "https://generativelanguage.googleapis.com/v1/interactions";
const TIMEOUT_MS = 20_000;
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

export async function askGemini({ message, model, apiKey }) {
  let response;
  let body;
  try {
    response = await fetch(URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        model,
        system_instruction: SYSTEM_INSTRUCTION,
        input: message,
        store: false,
        generation_config: { max_output_tokens: 600 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch {
    return { ok: false, code: "GEMINI_DOWN" };
  }
  if (!response.ok || body.error) return { ok: false, code: errorCode(response.status, body.error) };

  const reply = (body.steps ?? [])
    .filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
  if (!reply) return { ok: false, code: "NO_REPLY" };
  return { ok: true, reply, cut: body.status === "incomplete" };
}
