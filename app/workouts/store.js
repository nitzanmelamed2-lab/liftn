// שמירה בטלפון וסנכרון (WRK-03, UX-05). כל שינוי נשמר קודם כאן, ונשלח כשיש חיבור.
// הנתונים נקראים מהאחסון בכל פעולה, ולכן שתי לשוניות פתוחות לא דורסות זו את זו.
import { applyChange, hasContent, newestFirst } from "./log.js";

const KEY = "liftn-data:";
// מהפרופיל נשמר בטלפון רק מה שצריך כדי לפתוח את האפליקציה. תשובות על בריאות ומידות גוף לא נשמרות.
const PROFILE = ["nickname", "address", "coach", "days", "workoutTypes", "onboarded"];
const EMPTY = { profile: null, plan: null, planRev: 0, workouts: {}, changes: [], loaded: false };
const RETRY_MS = 20_000;

// remote: loadPlan, savePlan, updateSessions, loadWorkouts, saveWorkout, loadSummary, loadWeeks (app/data.js)
export function createStore({ uid, remote, storage = globalThis.localStorage, now = () => Date.now(), random = () => Math.random().toString(36).slice(2, 8) }) {
  const key = KEY + uid, listeners = new Set();
  let memory = null, running = null, again = false, light, problem = null, timer = null, closed = false, summaryFailed = false;

  // נתונים של חשבון אחר שהתנתק בלי כפתור היציאה לא נשארים בטלפון
  try { for (const name of Object.keys(storage)) if (name.startsWith(KEY) && name !== key) storage.removeItem(name); } catch { /* האחסון חסום */ }

  function read() {
    if (memory) return memory;
    try { return { ...EMPTY, ...JSON.parse(storage.getItem(key)) }; } catch { return { ...EMPTY }; }
  }
  function write(change) {
    if (closed) return;
    const next = { ...read(), ...change };
    try { storage.setItem(key, JSON.stringify(next)); memory = null; } catch { memory = next; } // האחסון חסום או מלא: ממשיכים בזיכרון
  }
  const tell = () => { for (const listener of listeners) listener(); };
  const waiting = () => { const { workouts, changes } = read(); return Object.values(workouts).filter((w) => w.dirty).length + (changes.length ? 1 : 0); };

  // בפרופיל שלם יש light, שנגזר מתשובות על בריאות. בטלפון הוא לא נשמר.
  function withoutHealth(plan) {
    light = plan?.basis?.light;
    if (!plan?.basis) return plan;
    const { light: health, ...basis } = plan.basis;
    return { ...plan, basis };
  }

  async function push() {
    for (const [id, { dirty, sent, rev, holdUntil, ...workout }] of Object.entries(read().workouts)) {
      if (!dirty) continue;
      if (holdUntil > now()) { schedule(holdUntil - now() + 50); continue; }
      const { pain } = await remote.saveWorkout(id, workout);
      const { workouts } = read(), current = workouts[id];
      if (!current) continue;
      // השתנה בזמן השליחה: נשאר מסומן, ויישלח שוב
      write({ workouts: { ...workouts, [id]: { ...current, sent: true, ...(current.rev === rev ? { pain, dirty: false } : { dirty: true }) } } });
    }
    const { changes } = read();
    if (changes.length) {
      const sessions = await remote.updateSessions((plan) => changes.reduce(applyChange, plan).sessions);
      const state = read(), sent = new Set(changes.map((c) => c.id));
      const left = state.changes.filter((c) => !sent.has(c.id));
      write({ changes: left, plan: sessions && state.plan ? left.reduce(applyChange, { ...state.plan, sessions }) : state.plan });
    }
  }
  function schedule(ms = RETRY_MS) { clearTimeout(timer); if (!closed) timer = setTimeout(sync, ms); timer?.unref?.(); }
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
      const holds = Object.values(read().workouts).filter((w) => w.dirty && w.holdUntil > now()).map((w) => w.holdUntil - now() + 50);
      if (waiting()) schedule(problem ? RETRY_MS : Math.min(...holds, RETRY_MS));
      tell();
    })();
    return running;
  }

  // סיכום השבוע נטען בנפרד, ותקלה בו לא עוצרת את האימונים. מה שכבר בטלפון נשאר
  async function refreshSummary() {
    try { write({ summary: await remote.loadSummary() }); summaryFailed = false; } catch { summaryFailed = true; }
  }

  // השבועות שהסוכן ביצע. בתקלה נשאר מה שכבר בטלפון
  async function refreshWeeks() { try { const weeks = await remote.loadWeeks(); write({ weeks }); tell(); } catch { /* ננסה בטעינה הבאה */ } }

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    profile: () => read().profile,
    keepProfile(profile) { write({ profile: Object.fromEntries(PROFILE.filter((name) => profile[name] !== undefined).map((name) => [name, profile[name]])) }); },
    loaded: () => read().loaded,
    // light ידוע רק אחרי טעינה מהשרת בכניסה הזאת
    plan() { const { plan } = read(); return plan?.basis && light !== undefined ? { ...plan, basis: { ...plan.basis, light } } : plan; },
    weeks: () => read().weeks ?? [],
    refreshWeeks,
    workouts: () => newestFirst(Object.entries(read().workouts).map(([id, { dirty, sent, rev, holdUntil, ...w }]) => ({ ...w, id }))),
    workout: (id) => { const w = read().workouts[id]; if (!w) return null; const { dirty, sent, rev, holdUntil, ...rest } = w; return { ...rest, id }; },
    waiting,
    // data: undefined כשעוד לא נטען, null כשאין סיכום
    summary: () => ({ data: read().summary, failed: summaryFailed }),
    refreshSummary,
    // saved, waiting, refused
    status: () => (!waiting() ? "saved" : problem === "refused" ? "refused" : "waiting"),
    newId: random,

    // hold: כמה זמן לחכות לפני השליחה, כדי שאפשר יהיה לבטל דיווח כאב לפני שהוא נקבע
    saveWorkout({ id, ...workout }, { hold = 0 } = {}) {
      const { workouts } = read(), old = workouts[id];
      // אימון שעוד אין בו כלום לא נשלח
      const dirty = hasContent(workout) || Boolean(old?.sent);
      write({ workouts: { ...workouts, [id]: { ...workout, dirty, sent: Boolean(old?.sent), rev: (old?.rev ?? 0) + 1, ...(hold && { holdUntil: now() + hold }) } } });
      tell(); sync();
    },
    // רק אימון שלא נשלח, ואין בו כלום
    dropWorkout(id) {
      const { [id]: gone, ...workouts } = read().workouts;
      if (gone?.sent || gone?.dirty) return false;
      write({ workouts }); tell();
      return true;
    },
    // שינוי קטן בתוכנית: משקל או החלפה קבועה
    changePlan(changes) {
      if (!changes.length) return;
      const state = read(), listed = changes.map((change) => ({ ...change, id: random() }));
      write({ changes: [...state.changes, ...listed], plan: listed.reduce(applyChange, state.plan), planRev: state.planRev + 1 });
      tell(); sync();
    },
    // תוכנית חדשה שלמה. צריך חיבור, כי היא נבנית מכל התשובות לשאלון
    async replacePlan(plan) {
      await sync();
      await remote.savePlan(plan);
      write({ plan: withoutHealth(plan), changes: [], planRev: read().planRev + 1, loaded: true });
      tell();
    },
    sync,
    // מהשרת לטלפון. לא דורסת מה שעוד לא נשלח, או השתנה בזמן הטעינה.
    async refresh() {
      await sync();
      const before = read(), summary = Promise.all([refreshSummary(), refreshWeeks()]);
      const [plan, list] = await Promise.all([remote.loadPlan(), remote.loadWorkouts()]).finally(() => summary);
      if (closed) return;
      const state = read(), changed = (id) => state.workouts[id]?.rev !== before.workouts[id]?.rev;
      const kept = Object.entries(state.workouts).filter(([id, w]) => w.dirty || !w.sent || changed(id));
      const fromServer = list.map(({ id, ...w }) => [id, { pain: [], exercises: [], ...w, dirty: false, sent: true, rev: state.workouts[id]?.rev ?? 0 }]);
      write({
        workouts: Object.fromEntries([...fromServer, ...kept]), loaded: true,
        ...(state.planRev === before.planRev && { plan: plan && state.changes.reduce(applyChange, withoutHealth(plan)) }),
      });
      tell();
    },
    // לפני מחיקת חשבון: מפסיקים לשלוח. resume אם המחיקה נכשלה
    async pause() { closed = true; clearTimeout(timer); await running; },
    resume() { closed = false; sync(); },
    // יציאה: שום דבר לא נשאר בטלפון
    async clear() { closed = true; clearTimeout(timer); memory = null; listeners.clear(); try { storage.removeItem(key); } catch { /* אין מה למחוק */ } await running; },
  };
}
