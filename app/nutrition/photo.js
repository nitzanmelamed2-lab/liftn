// צילום ארוחה (NUT-10 עד NUT-13), בלי מסך: הקטנה וניקוי של התמונה, הפנייה ל-Worker, והפיכת התשובה לשורות לבדיקה.
// התמונה לא נשמרת בשום מקום (SAF-10). התשובה היא קלט לא אמין (SAF-15): שום דבר ממנה לא נכנס ליומן בלי אישור.
import { WORKER_URL, errorText } from "../chat/client.js";
import { GRAM } from "./diary.js";
import { MAX_PHOTO, cleanJpeg } from "./jpeg.js";
import { warnings } from "./own.js";

export const AI_ESTIMATE = "הערכת AI";
// הצלע הארוכה בפיקסלים, והאיכות. עוברים הלאה רק כשהקובץ גדול מדי
const SIDES = [1024, 768, 512], QUALITIES = [0.8, 0.65, 0.5];
const WAIT = 60_000; // ה-Worker עונה תוך 32 שניות. השאר להעלאה ברשת איטית

// מחזירה קובץ JPEG קטן ונקי, או null אם הדפדפן לא פותח את הקובץ.
// הדפדפן מסובב לפי הסיבוב ששמור במידע הנלווה כבר בציור, ולכן אפשר למחוק אותו אחר כך
export async function preparePhoto(file) {
  const url = URL.createObjectURL(file), image = new Image();
  try {
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) return null;
    const canvas = document.createElement("canvas");
    for (const side of SIDES) {
      const by = Math.min(1, side / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * by)); canvas.height = Math.max(1, Math.round(height * by));
      const pen = canvas.getContext("2d");
      pen.fillStyle = "white"; pen.fillRect(0, 0, canvas.width, canvas.height); // תמונה עם רקע שקוף
      pen.imageSmoothingQuality = "high"; pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of QUALITIES) {
        const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", quality));
        const clean = blob && cleanJpeg(new Uint8Array(await blob.arrayBuffer()));
        if (clean && clean.length <= MAX_PHOTO) return new Blob([clean], { type: "image/jpeg" });
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function call(user, path, options, stop) {
  let response;
  try {
    response = await fetch(`${WORKER_URL}${path}`, { method: "POST", signal: stop, ...options, headers: { ...options.headers, authorization: `Bearer ${await user.getIdToken()}` } });
    return { ...await response.json(), ok: response.ok };
  } catch {
    return { ok: false, code: response ? `HTTP ${response.status}` : "NETWORK" };
  }
}
export const askQuota = (user) => call(user, "/quota", {}, AbortSignal.timeout(15_000));
// controller: מבטל את הפנייה, מהמסך או כשעבר הזמן
export async function sendPhoto(user, photo, controller) {
  const timer = setTimeout(() => controller.abort(), WAIT);
  try { return await call(user, "/photo", { body: photo, headers: { "content-type": "image/jpeg" } }, controller.signal); } finally { clearTimeout(timer); }
}

const PROBLEMS = {
  OFFLINE: "אין חיבור לאינטרנט, והצילום צריך אותו. התמונה לא נשלחה.",
  NETWORK: "החיבור נקטע לפני שהגיעה תשובה. ייתכן שהפנייה כבר נספרה.",
  FOODS: "מאגר המאכלים לא נטען. התמונה לא נשלחה.",
  BAD_REPLY: "התשובה מ-Gemini לא הייתה תקינה.",
  BLOCKED: "Gemini לא מנתח את התמונה הזאת. אפשר לצלם תמונה אחרת.",
  BAD_PHOTO: "התמונה לא התקבלה. אפשר לצלם תמונה אחרת.",
  BIG_PHOTO: "התמונה גדולה מדי. אפשר לצלם תמונה אחרת.",
  NO_TARGETS: "צילום ארוחה לא זמין בחשבון בלי יעדים.",
  NO_PROFILE: "לא הצלחנו לבדוק את החשבון, ולכן התמונה לא נשלחה ל-Google.",
};
export const photoProblem = (result) => PROBLEMS[result.code] ?? errorText(result);

// ערכי ה-AI נבדקים, כי אין מאחוריהם מקור: ארבעתם קיימים, ומתאימים זה לזה באותו סף של מוצר אישי
const KEYS = ["kcal", "protein", "carbs", "fat"];
const isPlausible = (values) => KEYS.every((key) => Number.isFinite(values?.[key]) && values[key] >= 0) && !warnings(values, true).length;
export const fromEstimate = ({ name, per100 }) => ({ kind: "free", name, unit: GRAM, per: Object.fromEntries(KEYS.map((key) => [key, Number((per100[key] / 100).toFixed(5))])) });

// match: שם למאכל מהמאגר, או null. מחזירה שורות, או null כשהארוחה לא זוהתה (NUT-12)
export function rowsOf({ status, items }, match) {
  if (status !== "food" || !Array.isArray(items) || !items.some(({ name, confidence }) => name && confidence !== "low")) return null;
  return items.map(({ name, grams, confidence, per100 }) => {
    const food = name ? match(name) : null, amount = Number.isFinite(grams) ? grams : undefined;
    const notes = [confidence === "low" && "לא בטוח, כדאי לבדוק.", amount === undefined && "לא זוהתה כמות. כמה גרם?"].filter(Boolean);
    const row = { text: name || "מאכל בלי שם", hint: name, confidence, grams: amount };
    if (food) return { ...row, state: "ok", pick: { food: food.code }, unit: "", amount, notes };
    if (name && isPlausible(per100)) return { ...row, state: "ok", pick: { free: { name, per100 } }, unit: "", amount, notes };
    return { ...row, state: "unknown" };
  });
}
