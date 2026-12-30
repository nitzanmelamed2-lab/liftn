// אומרת ל-Worker שיש משהו חדש בשביל הסוכן. הבקשה עצמה כבר שמורה, ולכן כאן לא נשלח שום תוכן.
// אם זה לא מצליח, הריצה המתוזמנת תטפל בבקשה.
import { WORKER_URL } from "../chat/client.js";

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function triggerAgent(user, { pause = wait } = {}) {
  for (let attempt = 1; ; attempt++) {
    let answer = {};
    try {
      const response = await fetch(`${WORKER_URL}/agent`, { method: "POST", headers: { authorization: `Bearer ${await user.getIdToken()}` }, signal: AbortSignal.timeout(20_000) });
      if (response.ok) return true;
      answer = await response.json();
    } catch { /* אין חיבור, או דף שגיאה */ }
    // שתי פעולות צמודות: מחכים כמה שה-Worker ביקש, ומנסים שוב פעם אחת
    if (attempt === 2 || answer.code !== "TOO_SOON") return false;
    await pause(Math.min(Number(answer.retryAfter) || 20, 60) * 1000 + 500);
  }
}
