// הבקשה מהאתר היא קלט לא אמין (SAF-15): רק ארבעה שדות, ו-scenario ו-thinking לחשבונות בדיקה (index.js), רק הסוגים והערכים האלה. כל דבר אחר נדחה.
import { SCENARIOS } from "./training.js";

export const MAX_CHARS = 500;
export const MAX_BYTES = 24_000;
export const MAX_HISTORY = 8;
export const MAX_HISTORY_CHARS = 1000;
const COACHES = ["nitzan", "lia"];
const ADDRESSES = ["f", "m", "neutral"];

const isPlain = (x) => typeof x === "object" && x !== null && !Array.isArray(x);
const hasExactly = (x, keys) => isPlain(x) && Object.keys(x).sort().join() === keys;

// SAF-16: אימייל, טלפון ותעודת זהות שנכתבו בטעות לא נשלחים ל-Google.
export const redact = (text) => text
  .replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[^\s@<>"'(),;:]+/g, "[הוסר]")
  .replace(/(?<!\d)(?:\+?972|0)(?:[\s-]?\d){8,9}(?!\d)/g, "[הוסר]")
  .replace(/(?<!\d)\d{9}(?!\d)/g, "[הוסר]");

function cleanText(text, max) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  return trimmed && trimmed.length <= max ? redact(trimmed) : null;
}

// מחזירה בקשה נקייה, או null
export function parseInput(body) {
  if (!isPlain(body)) return null;
  const { scenario, thinking, ...rest } = body;
  if (!hasExactly(rest, "address,coach,history,message")) return null;
  if (Object.hasOwn(body, "scenario") && !SCENARIOS.includes(scenario)) return null;
  if (Object.hasOwn(body, "thinking") && thinking !== "low") return null;
  const { coach, address, history } = rest;
  if (!COACHES.includes(coach) || !ADDRESSES.includes(address)) return null;
  if (!Array.isArray(history) || history.length > MAX_HISTORY) return null;
  const message = cleanText(body.message, MAX_CHARS);
  if (!message) return null;
  const lines = [];
  for (const line of history) {
    if (!hasExactly(line, "from,text") || !["user", ...COACHES].includes(line.from)) return null;
    const text = cleanText(line.text, MAX_HISTORY_CHARS);
    if (!text) return null;
    lines.push({ from: line.from, text });
  }
  return { message, coach, address, history: lines, ...(scenario && { scenario }), ...(thinking && { thinking }) };
}
