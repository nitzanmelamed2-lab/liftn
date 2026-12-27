// הצפנה משותפת לבנייה (Node) ולדפדפן: PBKDF2 ואז AES-256-GCM.
// ה-salt אינו סוד. הוא קבוע כדי שהטלפון לא יבקש סיסמה אחרי כל עדכון.
const SALT = 'XSjPToHfW1uOJNivXrLpKQ==', ROUNDS = 600000;
const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
export const tidy = p => p.normalize('NFKC').trim();
export const importKey = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function deriveRaw(password) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(tidy(password)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(SALT), iterations: ROUNDS }, k, 256));
}
// מבנה הקובץ: 12 בתים של iv, ואחריהם התוכן המוצפן
export async function encrypt(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(12 + body.length); out.set(iv); out.set(body, 12); return out;
}
export const decrypt = async (key, data) =>
  new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12)));
