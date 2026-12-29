// סינון הסרטונים (WRK-06), בלי מסך. בכל קבוצה אפשר לסמן כמה ערכים. קבוצה בלי סימון לא מסננת.
import { VIDEOS } from "./videos.js";

const TIMES = [["עד 15 דקות", 0, 15], ["16 עד 25 דקות", 16, 25], ["26 עד 35 דקות", 26, 35], ["36 דקות ומעלה", 36, Infinity]];
export const timeOf = ({ minutes }) => TIMES.find(([, from, to]) => minutes >= from && minutes <= to)[0];
const LEVELS = ["מתחילות", "כל הרמות", "בינוני", "מתקדם"];
export const CAUTIOUS = ["מתחילות", "כל הרמות"];

const values = (key) => [...new Set(VIDEOS.map((video) => video[key]))];
// [מפתח, שם, "בלי סינון לפי...", הערכים, הערך של סרטון]
export const GROUPS = [
  ["type", "סוג", "סוג", values("type"), (v) => v.type],
  ["time", "זמן", "זמן", TIMES.map(([name]) => name), timeOf],
  ["level", "רמה", "רמה", LEVELS, (v) => v.level],
  ["area", "אזור בגוף", "אזור", values("area"), (v) => v.area],
  ["equipment", "ציוד", "ציוד", values("equipment"), (v) => v.equipment],
  ["language", "שפה", "שפה", values("language"), (v) => v.language],
];

export const isEmpty = (filter) => GROUPS.every(([key]) => !filter[key]?.length);
export const labels = (filter) => GROUPS.flatMap(([key]) => filter[key] ?? []);

// careful: כאב או תוכנית קלה. קודם סרטונים שהרמה שלהם לפי הכותרת, ואחריהם אלה שהרמה בהם היא הערכה שלנו
export function matching(filter, { careful = false } = {}) {
  const found = VIDEOS.filter((video) => GROUPS.every(([key, , , , valueOf]) => !filter[key]?.length || filter[key].includes(valueOf(video))));
  return careful ? [...found.filter((v) => !v.levelEstimated), ...found.filter((v) => v.levelEstimated)] : found;
}

// אין תוצאות: אילו קבוצות אפשר לבטל, וכמה סרטונים יופיעו אז
export const ways = (filter) => GROUPS.filter(([key]) => filter[key]?.length)
  .map(([key, , name]) => ({ key, name, count: matching({ ...filter, [key]: [] }).length })).filter(({ count }) => count > 0);

// הסינון נשאר כשחוזרים מסרטון, ונמחק ביציאה. זהירות שהתחילה עכשיו מפעילה שוב את הסינון הזהיר, פעם אחת
export function createFilter() {
  let filter = {}, careful = false;
  return {
    open: false,
    get: () => filter,
    set(key, chosen) { filter = { ...filter, [key]: chosen }; },
    clear() { filter = {}; },
    // כניסה מפעילות בתוכנית: הסוג מסומן, ושאר הסינון מתחיל מחדש
    start(type) { filter = { type: [type], ...(careful && { level: CAUTIOUS }) }; },
    care(now) { if (now && !careful) filter = { ...filter, level: CAUTIOUS }; careful = now; },
  };
}
