// מה שנוסף ביד לשבוע (WRK-15): חוזר בכל שבוע, ונשמר בנפרד מהתוכנית שנבנית מהשאלון. בלי מסך ובלי רשת.
import { inLine, nameOf, planned } from "./types.js";

export const MOST = 14; // כמו בכללים
export const EMPTY = { items: [], skipped: [] };
// בחשבון כל פעילות היא שורת טקסט: מזהה|סוג|יום, וב"אחר" גם |שם (ההסבר ב-firestore.rules)
export const pack = ({ id, type, weekday, label }) => [id, type, weekday, ...(type === "other" ? [label] : [])].join("|");
export function unpack(text) { const [id, type, weekday, ...label] = text.split("|"); return { id, type, weekday: Number(weekday), ...(type === "other" && { label: label.join("|") }) }; }
const same = (a, b) => a.type === b.type && a.weekday === b.weekday && a.label === b.label;

// שינוי אחד. חל גם על מה שכבר בשרת, ולכן מכשיר אחד לא מוחק מה שנוסף במכשיר אחר
export function applyChange(state, { kind, item, id, type }) {
  const { items, skipped } = state;
  if (kind === "put") {
    const known = items.some((x) => x.id === item.id);
    if (items.some((x) => x.id !== item.id && same(x, item)) || (!known && items.length >= MOST)) return state;
    return { items: known ? items.map((x) => (x.id === item.id ? item : x)) : [...items, item], skipped };
  }
  if (kind === "drop") return { items: items.filter((x) => x.id !== id), skipped };
  if (kind === "skip") return { items, skipped: [...new Set([...skipped, type])] };
  return { items, skipped: skipped.filter((x) => x !== type) };
}

// השבוע כולו: התוכנית ומה שנוסף. התוכנית השמורה עצמה לא משתנה
export const withExtras = (plan, items) => plan && { ...plan, activities: [...(plan.activities ?? []), ...items] };

// סוגים שנבחרו בשאלון ואין להם יום, חוץ ממה שנוסף ביד או שוויתרו עליו
const CHOSEN = ["yoga", "home-pilates", "machines"];
const covers = (type, x) => planned(type) === x.type || (type === "yoga" && x.type === "studio-yoga");
export const leftOut = (plan, { items, skipped }) => CHOSEN.filter((type) => plan?.basis?.types?.includes(type)
  && !(plan.activities ?? []).some((a) => a.type === type) && !items.some((x) => covers(type, x)) && !skipped.includes(type));
// כבר יש פעילות כזאת ביום הזה, מהתוכנית או מהוספה קודמת
export const taken = (plan, items, item) => items.some((x) => x.id !== item.id && same(x, item)) || (plan?.activities ?? []).some((a) => a.weekday === item.weekday && covers(a.type, item));

// פעילות עם משקולות ביום של חדר כושר, או ביום שלידו. גם שבת וראשון. הודעה בלבד, בלי חסימה
const HEAVY = ["studio-weights", "studio-full-body", "studio-trx", "studio-body-pump", "home-strength"];
export const nearGym = ({ type, weekday }, sessions) => HEAVY.includes(type) && sessions.some((s) => [0, 1, 6].includes(Math.abs(s.weekday - weekday)));
export function restLine(items, sessions) {
  const names = [...new Set(items.filter((x) => nearGym(x, sessions)).map((x) => inLine(nameOf(x))))];
  return names.length ? `${[names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" וגם ")}: יש אימון חדר כושר באותו יום או ביום שלידו. כדאי להשאיר מנוחה לאותם שרירים.` : null;
}
