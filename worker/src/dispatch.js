// מפעיל את הסוכן ב-GitHub (PRD 9.2). תמיד אותה פעולה קבועה, בלי משתמש, תוכן או הוראה.
// מה לעשות נקבע ב-agent/check.js, לפי מה ששמור ב-Firestore.
const DISPATCH_URL = "https://api.github.com/repos/nitzanmelamed2-lab/liftn/actions/workflows/agent-proposal.yml/dispatches";
const BODY = JSON.stringify({ ref: "main", inputs: { task: "check" } });

export function createDispatchTable(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS dispatches (who TEXT PRIMARY KEY, day TEXT, count INTEGER, last INTEGER)");
}

// בודק וסופר בפעולה אחת, בלי await באמצע. הניסוח "לא קטן מ" חוסם גם כשהגדרה חסרה.
export function takeDispatch(sql, { uid, now, limits }) {
  const day = new Date(now).toISOString().slice(0, 10);
  const row = sql.exec("SELECT day, count, last FROM dispatches WHERE who = ?", uid).toArray()[0];
  const used = row?.day === day ? row.count : 0;
  if (!(used < limits.daily)) return { ok: false, code: "AGENT_DAY_LIMIT" };
  const wait = row ? row.last + limits.gapSeconds * 1000 - now : 0;
  if (!(wait <= 0)) return { ok: false, code: "TOO_SOON", retryAfter: Math.ceil(wait / 1000) };
  sql.exec("INSERT INTO dispatches VALUES (?, ?, 1, ?) ON CONFLICT (who) DO UPDATE SET day = excluded.day, count = ?, last = excluded.last", uid, day, now, used + 1);
  return { ok: true };
}

// התשובה של GitHub לא מוחזרת לאתר, כדי שפרט על הטוקן לא ידלוף.
export async function dispatch(token) {
  try {
    const response = await fetch(DISPATCH_URL, {
      method: "POST", body: BODY, signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": "liftn-ai", "x-github-api-version": "2022-11-28" },
    });
    return response.ok;
  } catch {
    return false;
  }
}
