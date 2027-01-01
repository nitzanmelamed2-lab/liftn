// הצעדים ודקות ההליכה בטלפון, וסנכרון (WRK-14, UX-05). כל שינוי נשמר קודם כאן, ונשלח כשיש חיבור.
// נשלחים רק השדות שהשתנו, ולכן מכשיר אחד לא מוחק יעד או מספר שנשמרו במכשיר אחר. null: נמחק.
import { chosenOn } from "./logic.js";

const KEY = "liftn-steps:", RETRY_MS = 20_000, EMPTY = { days: {}, loaded: false };

// remote: load, save (app/data.js)
export function createStepStore({ uid, remote, storage = globalThis.localStorage }) {
  const key = KEY + uid, listeners = new Set();
  let memory = null, running = null, again = false, problem = null, timer = null, closed = false;

  try { for (const name of Object.keys(storage)) if (name.startsWith(KEY) && name !== key) storage.removeItem(name); } catch { /* האחסון חסום */ }

  function read() {
    if (memory) return memory;
    try { return { ...EMPTY, ...JSON.parse(storage.getItem(key)) }; } catch { return { ...EMPTY }; }
  }
  function write(change) {
    if (closed) return;
    const next = { ...read(), ...change };
    try { storage.setItem(key, JSON.stringify(next)); memory = null; } catch { memory = next; }
  }
  const tell = () => { for (const listener of listeners) listener(); };
  const waiting = () => Object.values(read().days).filter((day) => day.pending).length;

  const noGoals = ({ stepsGoal, minutesGoal, ...rest } = {}) => rest;
  // עברו ל"ללא יעדים" לפני שהרישום נשלח: היעד נחסם, והמספר עצמו נשמר
  async function send(date, pending, base) {
    try { return await remote.save(date, pending, base); } catch (error) {
      if (error?.code !== "permission-denied" || !["stepsGoal", "minutesGoal"].some((name) => pending[name] || base?.[name])) throw error;
      return remote.save(date, noGoals(pending), noGoals(base));
    }
  }
  async function push() {
    let refused = null;
    for (const [date, { pending, base, rev }] of Object.entries(read().days)) {
      if (!pending) continue;
      let saved;
      // יום אחד שנדחה לא עוצר את האחרים
      try { saved = await send(date, pending, base); } catch (error) { if (error?.code !== "permission-denied") throw error; refused = error; continue; }
      const { days } = read(), now = days[date];
      if (!now) continue;
      write({ days: { ...days, [date]: now.rev === rev ? { ...saved, rev } : { ...saved, ...now.pending, pending: now.pending, base: now.base, rev: now.rev } } });
    }
    if (refused) throw refused;
  }
  function schedule() { clearTimeout(timer); if (!closed) timer = setTimeout(sync, RETRY_MS); timer?.unref?.(); }
  function sync() {
    if (closed) return Promise.resolve();
    if (running) { again = true; return running; }
    clearTimeout(timer);
    running = (async () => {
      do {
        again = false;
        try { await push(); problem = null; } catch (error) { problem = error?.code === "permission-denied" ? "refused" : "offline"; }
      } while (again && !problem && !closed);
      running = null;
      if (closed) return;
      if (waiting()) schedule();
      tell();
    })();
    return running;
  }

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    waiting, sync,
    status: () => (!waiting() ? "saved" : problem === "refused" ? "refused" : "waiting"),
    loaded: () => read().loaded,
    days: () => Object.fromEntries(Object.entries(read().days).map(([date, { pending, base, rev, ...day }]) => [date, day])),
    // פעם אחת ביום, גם אחרי "ביטול" או פתיחה מחדש. נשמר רק בטלפון
    firstTime(date) { if (read().celebrated === date) return false; write({ celebrated: date }); return true; },
    // goals: מותר לשמור יעד. מה שבתוקף נכתב גם ביום הזה אם הוא חסר בו, כדי שלא ייעלם כשהבחירה ישנה מהימים שנטענים.
    // מחזירה "ביטול" שמחזיר רק את השדות שהשתנו
    save(date, changes, { goals = false } = {}) {
      const { days } = read(), old = days[date] ?? {}, before = Object.fromEntries(Object.keys(changes).map((name) => [name, old[name] ?? null])), all = { ...days, [date]: { ...old, ...changes } };
      const chosen = read().loaded ? chosenOn(all, date) : {}, base = goals ? chosen : noGoals(chosen); // לא נטען: אולי בחשבון נבחר משהו אחר
      write({ days: { ...days, [date]: { ...old, ...changes, pending: { ...old.pending, ...changes }, base, rev: (old.rev ?? 0) + 1 } } });
      tell(); sync();
      return () => { this.save(date, before, { goals }); };
    },
    // מהשרת לטלפון. מה שעוד לא נשלח, או השתנה בזמן הטעינה, נשאר
    async refresh() {
      await sync();
      const before = read().days, loaded = await remote.load();
      if (closed) return;
      const { days } = read(), next = Object.fromEntries(loaded.map(({ date, ...day }) => [date, { ...day, rev: days[date]?.rev ?? 0 }]));
      for (const [date, day] of Object.entries(days)) {
        if (day.pending) next[date] = { ...next[date], ...day.pending, pending: day.pending, base: day.base, rev: day.rev };
        else if (day.rev !== before[date]?.rev) next[date] = day;
      }
      write({ loaded: true, days: next });
      tell();
    },
    async pause() { closed = true; clearTimeout(timer); await running; },
    resume() { closed = false; sync(); },
    async clear() { closed = true; clearTimeout(timer); memory = null; listeners.clear(); try { storage.removeItem(key); } catch { /* אין מה למחוק */ } await running; },
  };
}
