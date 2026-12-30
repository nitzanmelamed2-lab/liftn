// תאריכים כטקסט YYYY-MM-DD ושעות כטקסט HH:MM, תמיד לפי שעון ישראל.
export const ZONE = "Asia/Jerusalem";
const DAY_MS = 86_400_000;

export const isDate = (text) => /^\d{4}-\d{2}-\d{2}$/.test(text)
  && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
export const addDays = (date, days) =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
export const weekday = (date) => new Date(date).getUTCDay(); // 0 = יום ראשון
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const todayInIsrael = (now = new Date()) => israelTime(now).date;

// השבוע שמתכננים: ביום ראשון, השבוע שמתחיל היום. בשאר הימים, מיום ראשון הבא.
export function weekToPlan(today) {
  const from = addDays(today, (7 - weekday(today)) % 7);
  return { from, to: addDays(from, 6) };
}

// השבוע המלא האחרון שהסתיים, ראשון עד שבת (AUT-01). נכון גם כשהריצה מתעכבת ליום אחר.
export function lastFullWeek(today) {
  const from = addDays(today, -weekday(today) - 7);
  return { from, to: addDays(from, 6) };
}

export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const toTime = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

// תאריך ושעה בישראל של רגע נתון, ולהפך.
export function israelTime(instant) {
  const [date, time] = instant.toLocaleString("sv-SE", { timeZone: ZONE }).split(" ");
  return { date, time: time.slice(0, 5) };
}
export function israelInstant(date, time = "00:00") {
  for (const offset of ["+02:00", "+03:00"]) {
    const instant = new Date(`${date}T${time}:00${offset}`);
    const local = israelTime(instant);
    if (local.date === date && local.time === time) return instant;
  }
  throw new Error("BAD_DATE");
}
