// מוצרים אישיים (NUT-08), בלי מסך. הערכים הם מה שהמשתמשת הזינה. בחשבון נשמרים ערכים של יחידה אחת, או של גרם אחד.
import { GRAM } from "./diary.js";

export const OWN_LIMITS = { name: 60, unit: 60, value: 5000 }; // כמו ב-firestore.rules
export const MINE = "ערכים שהזנת";
export const fromOwn = ({ id, name, unit, per }) => ({ kind: "own", ref: id, name, unit, per: { ...per } });

const fixed = (x, digits) => Number(x.toFixed(digits));
const each = (values, change) => Object.fromEntries(Object.entries(values).filter(([, x]) => Number.isFinite(x)).map(([key, x]) => [key, change(x)]));
// byGram: הערכים בטופס הם ל-100 גרם
export const toPer = (values, byGram) => each(values, (x) => fixed(byGram ? x / 100 : x, 5));
export const shownPer = ({ unit, per }) => each(per, (x) => (unit === GRAM ? fixed(x * 100, 2) : x));

// מזהירים ולא חוסמים: אלכוהול, סיבים וממתיקים יוצרים פער גם כשהמספרים נכונים.
// הסף נבדק על "צמרת": 1.4% מהמאכלים שם עוברים אותו, רובם אלכוהול ומוצרים בלי סוכר
export function warnings({ kcal, protein, fat, carbs }, byGram) {
  if (!Number.isFinite(kcal)) return [];
  const known = [[protein, 4], [carbs, 4], [fat, 9]].filter(([x]) => Number.isFinite(x)), found = [];
  const from = Math.round(known.reduce((sum, [x, by]) => sum + x * by, 0)), gap = from - kcal, far = Math.abs(gap) > Math.max(30, 0.25 * Math.max(from, kcal));
  // כשחסר ערך, ייתכן שהקלוריות שחסרות באות ממנו
  if (far && (known.length === 3 || gap > 0)) found.push(`לפי החלבון, הפחמימות והשומן יוצאות בערך ${from.toLocaleString("he-IL")} קלוריות, והזנת ${kcal.toLocaleString("he-IL")}. כדאי לבדוק מול האריזה. באלכוהול, בסיבים ובממתיקים פער כזה יכול להיות נכון.`);
  if (byGram && kcal > 900) found.push("ב-100 גרם יש עד 900 קלוריות בערך, גם בשמן. כדאי לבדוק את המספר.");
  if (byGram && known.reduce((sum, [x]) => sum + x, 0) > 101) found.push("החלבון, הפחמימות והשומן ביחד הם יותר מ-100 גרם. כדאי לבדוק את המספרים.");
  if (!byGram && kcal > 2000) found.push("אלה הרבה קלוריות ליחידה אחת. כדאי לבדוק שהמספר הוא ליחידה, ולא לכל האריזה.");
  return found;
}
