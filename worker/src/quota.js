// המכסה היומית (SAF-07, SAF-08). היום מתחלף בחצות שעון פסיפיק, יחד עם המכסה של Gemini.
const pacific = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
});

function pacificTime(ms) {
  const { year, month, day, hour } = Object.fromEntries(pacific.formatToParts(ms).map((p) => [p.type, p.value]));
  return { day: `${year}-${month}-${day}`, hour: Number(hour) };
}

export const quotaDay = (now) => pacificTime(now).day;

export function nextReset(now) {
  const [year, month, day] = quotaDay(now).split("-").map(Number);
  // חצות בפסיפיק היא 07:00 או 08:00 לפי UTC, תלוי בשעון הקיץ.
  const summer = Date.UTC(year, month - 1, day + 1, 7);
  return new Date(pacificTime(summer).hour === 0 ? summer : summer + 3_600_000).toISOString();
}

export function createTable(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS usage (day TEXT, who TEXT, count INTEGER, PRIMARY KEY (day, who))");
  sql.exec("CREATE TABLE IF NOT EXISTS recent (at INTEGER)");
}

// כמה נשאר, בלי לספור. code: למה אין יותר היום
export function peek(sql, { uid, isTest, limits, now }) {
  const day = quotaDay(now), count = (who) => sql.exec("SELECT count FROM usage WHERE day = ? AND who = ?", day, who).toArray()[0]?.count ?? 0;
  const limit = isTest ? limits.testUser : limits.user, regular = count("all:regular");
  const remaining = Math.max(0, limit - count(`user:${uid}`)), full = !(regular + count("all:test") < limits.total) || (!isTest && !(regular < limits.regular));
  const code = remaining === 0 ? "USER_LIMIT" : full ? "TOTAL_LIMIT" : null;
  return { remaining: code ? 0 : remaining, limit, ...(code && { code, resetsAt: nextReset(now) }) };
}

// בודק וסופר בפעולה אחת, בלי await באמצע. לכן שתי פניות יחד לא יכולות לעקוף את המכסה.
// isRetry: ניסיון נוסף שלנו על אותה הודעה. נספר במכסה הכללית ובמגבלה לדקה, ולא במכסה האישית.
export function take(sql, { uid, isTest, isRetry = false, limits, now }) {
  const day = quotaDay(now);
  const count = (who) => sql.exec("SELECT count FROM usage WHERE day = ? AND who = ?", day, who).toArray()[0]?.count ?? 0;
  const user = `user:${uid}`;
  const group = isTest ? "all:test" : "all:regular";
  const userLimit = isTest ? limits.testUser : limits.user;
  const usedByUser = count(user);
  const regular = count("all:regular");
  const refuse = (code) => ({ ok: false, code, resetsAt: nextReset(now) });

  // הניסוח "לא קטן מ" חוסם גם כשהגדרה חסרה.
  if (!isRetry && !(usedByUser < userLimit)) return refuse("USER_LIMIT");
  if (!(regular + count("all:test") < limits.total)) return refuse("TOTAL_LIMIT");
  if (!isTest && !(regular < limits.regular)) return refuse("TOTAL_LIMIT");

  // המגבלה לדקה, לכל המשתמשים יחד. פנייה שנדחית כאן לא יורדת מהמכסה היומית.
  sql.exec("DELETE FROM recent WHERE at <= ?", now - 60_000);
  const lastMinute = sql.exec("SELECT COUNT(*) AS count FROM recent").toArray()[0].count;
  if (!(lastMinute < limits.minute)) return { ok: false, code: "MINUTE_LIMIT" };
  sql.exec("INSERT INTO recent VALUES (?)", now);

  for (const who of isRetry ? [group] : [user, group]) {
    sql.exec("INSERT INTO usage VALUES (?, ?, 1) ON CONFLICT (day, who) DO UPDATE SET count = count + 1", day, who);
  }
  sql.exec("DELETE FROM usage WHERE day < ?", day);
  return { ok: true, remaining: userLimit - usedByUser - 1, limit: userLimit };
}
