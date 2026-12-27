// תאריכים כטקסט YYYY-MM-DD ושעות כטקסט HH:MM, תמיד לפי שעון ישראל.
const ZONE = "Asia/Jerusalem";
const DAY_MS = 86_400_000;

export const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text)
  && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
export const addDays = (date, days) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const weekday = (date) => new Date(date).getUTCDay(); // 0 = יום ראשון
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const todayInIsrael = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: ZONE });

// השבוע הבא: מיום ראשון הקרוב שעוד לא התחיל, עד שבת.
export function nextWeek(today) {
  const from = addDays(today, 7 - weekday(today));
  return { from, to: addDays(from, 6) };
}

export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const toTime = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// הרגע שבו מתחיל תאריך בישראל. בחצות של יום ראשון אין מעבר שעון.
export function startOfDayInIsrael(date) {
  for (const offset of ["+02:00", "+03:00"]) {
    const instant = new Date(`${date}T00:00:00${offset}`);
    if (instant.toLocaleString("sv-SE", { timeZone: ZONE }) === `${date} 00:00:00`) return instant;
  }
  throw new Error("BAD_DATE");
}
