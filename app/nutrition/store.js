// היומן, המים והיעדים בטלפון, וסנכרון (UX-05). כל שינוי נשמר קודם כאן, ונשלח כשיש חיבור.
// כמו app/workouts/store.js: הנתונים נקראים מהאחסון בכל פעולה. המשקל לא נשמר בטלפון, אלא רק בזיכרון.
import { todayInIsrael } from "../workouts/log.js";
import { addDays, chosenGoal, clampCups, targetOn } from "./diary.js";

const KEY = "liftn-food:", RETRY_MS = 20_000;
const EMPTY = { items: {}, days: {}, targets: [], loaded: false, refused: "" };
export const DAYS_BACK = 30, DAYS_AHEAD = 7; // הימים שנשמרים בטלפון, ושאפשר לפתוח

// remote: loadItems, saveItem, deleteItem, loadDays, saveDay, loadTargets, loadWeight (app/data.js)
export function createFoodStore({ uid, remote, storage = globalThis.localStorage, now = () => new Date(), random = () => Math.random().toString(36).slice(2, 12) }) {
  const key = KEY + uid, listeners = new Set(), removed = new Set();
  let memory = null, running = null, again = false, problem = null, timer = null, closed = false, weight, newest = null;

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
  const dirtyDay = (day) => Boolean(day.delta || day.goalDirty);
  const waiting = () => { const { items, days } = read(); return Object.values(items).filter((x) => x.dirty).length + Object.values(days).filter(dirtyDay).length; };

  async function push() {
    let refused = null;
    // פריט אחד שנדחה לא עוצר את האחרים
    const attempt = async (action) => { try { return [await action()]; } catch (error) { if (error?.code !== "permission-denied") throw error; refused = error; return null; } };
    for (const [id, { dirty, rev, gone, ...item }] of Object.entries(read().items)) {
      if (!dirty) continue;
      if (!await attempt(() => (gone ? remote.deleteItem(id) : remote.saveItem(id, item)))) continue;
      const { items } = read(), current = items[id];
      if (!current || current.rev !== rev) continue; // השתנה בזמן השליחה, ויישלח שוב
      const { [id]: done, ...others } = items;
      write({ items: gone ? others : { ...items, [id]: { ...current, dirty: false } } });
    }
    for (const [date, day] of Object.entries(read().days)) {
      if (!dirtyDay(day)) continue;
      const goal = chosenGoal(read().days, date), delta = day.delta ?? 0;
      const answer = await attempt(() => remote.saveDay(date, { delta, goal, changed: Boolean(day.goalDirty) }));
      if (!answer) continue;
      const { days } = read(), current = days[date], [saved] = answer;
      if (!current) continue;
      const left = (current.delta ?? 0) - delta, same = current.goal === day.goal;
      write({ days: { ...days, [date]: { cups: saved.cups, ...(left && { delta: left }), ...(same ? saved.goal !== undefined && { goal: saved.goal } : { goal: current.goal, goalDirty: true }) } } });
    }
    if (refused) throw refused;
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
      if (waiting()) schedule();
      tell();
    })();
    return running;
  }

  async function load(food, isNewest) {
    if (food === false) { weight = null; write({ items: {}, targets: [], refused: "" }); }
    await sync();
    const today = todayInIsrael(now()), before = read();
    const [days, items, targets, latest] = await Promise.all([remote.loadDays(),
      ...(food ? [remote.loadItems(addDays(today, -DAYS_BACK)), remote.loadTargets(), remote.loadWeight()] : [])]);
    if (closed) return;
    if (!isNewest()) return newest; // התחילה טעינה חדשה יותר, אולי אחרי מעבר ל"ללא יעדים". מחכים לה
    const state = read(), next = { days: Object.fromEntries(days.map(({ date, ...day }) => [date, day])) };
    // מה שהשתנה כאן בזמן הטעינה, או עוד לא נשלח, נשאר
    for (const [date, day] of Object.entries(state.days)) if (dirtyDay(day) || JSON.stringify(day) !== JSON.stringify(before.days[date])) next.days[date] = dirtyDay(day) && next.days[date] ? { ...next.days[date], ...day, cups: next.days[date].cups } : day;
    if (food) {
      const kept = Object.entries(state.items).filter(([id, x]) => x.dirty || x.rev !== before.items[id]?.rev);
      next.items = Object.fromEntries([...items.filter(({ id }) => !removed.has(id)).map(({ id, ...item }) => [id, { ...item, dirty: false, rev: state.items[id]?.rev ?? 0 }]), ...kept]);
      if (state.targets === before.targets || JSON.stringify(state.targets) === JSON.stringify(before.targets)) { next.targets = targets; weight = latest; }
      next.loaded = true;
    }
    write(next);
    tell();
  }

  const put = (id, item) => { const { items } = read(); write({ items: { ...items, [id]: { ...item, dirty: true, rev: (items[id]?.rev ?? 0) + 1 } } }); };
  const bare = ([id, { dirty, rev, gone, ...item }]) => ({ ...item, id });
  const dayOf = (date) => read().days[date] ?? {};
  const setDay = (date, change) => { const { days } = read(); write({ days: { ...days, [date]: { ...days[date], ...change } } }); tell(); sync(); };
  const cups = (date) => { const { cups: known = 0, delta = 0 } = dayOf(date); return clampCups(known + delta); };

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    waiting, sync,
    status: () => (!waiting() ? "saved" : problem === "refused" ? "refused" : "waiting"),
    loaded: () => read().loaded,
    snapshot: () => JSON.stringify([read(), weight]),

    // ---- יומן ----
    items: (date) => Object.entries(read().items).filter(([, x]) => x.date === date && !x.gone).map(bare).sort((a, b) => a.createdAt - b.createdAt),
    item: (id) => { const x = read().items[id]; return x && !x.gone ? bare([id, x]) : null; },
    // מחזירה פעולת "ביטול" שמחזירה בדיוק את מה שהיה
    save(...list) {
      const before = read().items, saved = list.map(({ id = random(), ...item }) => [id, { createdAt: now().getTime(), note: "", ...item }]);
      for (const [id, item] of saved) { removed.delete(id); put(id, item); }
      tell(); sync();
      return () => {
        for (const [id] of saved) { const old = before[id]; if (old && !old.gone) { const { dirty, rev, ...rest } = old; put(id, rest); } else this.drop(id); }
        tell(); sync();
      };
    },
    drop(id) {
      const old = read().items[id];
      if (!old || old.gone) return () => {};
      removed.add(id);
      put(id, { ...old, gone: true });
      tell(); sync();
      return () => { const { dirty, rev, ...rest } = old; removed.delete(id); put(id, rest); tell(); sync(); };
    },

    // ---- מים. נשלח ההפרש, ולכן שני מכשירים באותו יום לא דורסים זה את זה ----
    cups,
    goal: (date) => chosenGoal(read().days, date),
    addCups(date, by) { const next = clampCups(cups(date) + by) - (dayOf(date).cups ?? 0); if (next !== (dayOf(date).delta ?? 0)) setDay(date, { delta: next }); },
    setGoal(date, goal) { setDay(date, { goal, goalDirty: true }); },

    // ---- יעד ----
    target: (date) => targetOn(read().targets, date),
    // נשמר בשרת, ולכן צריך חיבור. כאן רק מוסיפים אותו לרשימה
    addTarget(target, latest) { weight = latest; write({ targets: [target, ...read().targets] }); tell(); },
    // השקילה האחרונה. undefined: עוד לא נטענה. null: אין
    weight: () => weight,
    refuse(offer) { write({ refused: offer }); tell(); },
    refused: () => read().refused,

    // food: true, false ("ללא יעדים") או undefined כשהתשובה עוד לא ידועה. בלי יעדים נשארים בטלפון רק המים
    refresh({ food } = {}) {
      const mine = load(food, () => newest === mine);
      newest = mine;
      return mine;
    },
    async pause() { closed = true; clearTimeout(timer); await running; },
    resume() { closed = false; sync(); },
    async clear() { closed = true; clearTimeout(timer); memory = null; weight = undefined; listeners.clear(); try { storage.removeItem(key); } catch { /* אין מה למחוק */ } await running; },
  };
}
