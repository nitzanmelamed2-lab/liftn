// הפעילויות בטלפון, וסנכרון (WRK-13, UX-05). כמו app/nutrition/store.js: כל שינוי נשמר קודם כאן, ונשלח כשיש חיבור.
// בנפרד מהאימונים, ולכן תקלה כאן לא עוצרת שמירה של סטים.
import { newestFirst, tidy } from "./types.js";

const KEY = "liftn-activity:", RETRY_MS = 20_000, EMPTY = { items: {}, loaded: false };

// remote: load, save, remove (app/data.js)
export function createActivityStore({ uid, remote, storage = globalThis.localStorage, now = () => Date.now(), random = () => Math.random().toString(36).slice(2, 12) }) {
  const key = KEY + uid, listeners = new Set(), removed = new Set();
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
  const waiting = () => Object.values(read().items).filter((x) => x.dirty).length;

  async function push() {
    let refused = null;
    for (const [id, { dirty, rev, gone, ...item }] of Object.entries(read().items)) {
      if (!dirty) continue;
      // רישום אחד שנדחה לא עוצר את האחרים
      try { await (gone ? remote.remove(id) : remote.save(id, item)); } catch (error) { if (error?.code !== "permission-denied") throw error; refused = error; continue; }
      const { items } = read(), current = items[id];
      if (!current || current.rev !== rev) continue; // השתנה בזמן השליחה, ויישלח שוב
      const { [id]: done, ...others } = items;
      write({ items: gone ? others : { ...items, [id]: { ...current, dirty: false } } });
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

  const bare = ([id, { dirty, rev, gone, ...item }]) => ({ ...item, id });
  const put = (id, item) => { const { items } = read(); write({ items: { ...items, [id]: { ...item, dirty: true, rev: (items[id]?.rev ?? 0) + 1 } } }); };
  const item = (id) => { const x = read().items[id]; return x && !x.gone ? bare([id, x]) : null; };
  const putBack = ({ id, ...old }) => { removed.delete(id); put(id, old); tell(); sync(); };
  function drop(id) {
    const old = item(id);
    if (!old) return () => {};
    const { id: same, ...rest } = old;
    removed.add(id); put(id, { ...rest, gone: true }); tell(); sync();
    return () => putBack(old);
  }

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    waiting, sync, item, drop,
    status: () => (!waiting() ? "saved" : problem === "refused" ? "refused" : "waiting"),
    loaded: () => read().loaded,
    list: () => newestFirst(Object.entries(read().items).filter(([, x]) => !x.gone).map(bare)),
    // id: רישום קיים. wish: מזהה קבוע לסימון מהתוכנית, כדי ששני מכשירים בלי חיבור ייצרו רישום אחד.
    // אם המזהה תפוס, למשל כי התאריך של הרישום שונה, נוצר מזהה חדש. מחזירה "ביטול" שמחזיר בדיוק את מה שהיה
    save({ id, wish, ...activity }) {
      const old = id ? item(id) : null, at = id ?? (wish && !item(wish) ? wish : random());
      removed.delete(at);
      put(at, { ...tidy(activity), createdAt: old?.createdAt ?? now() });
      tell(); sync();
      return () => (old ? putBack(old) : drop(at));
    },
    // מהשרת לטלפון. מה שעוד לא נשלח, או השתנה בזמן הטעינה, נשאר
    async refresh() {
      await sync();
      const before = read().items, loaded = await remote.load();
      if (closed) return;
      const { items } = read(), kept = Object.entries(items).filter(([id, x]) => x.dirty || x.rev !== before[id]?.rev);
      write({ loaded: true, items: Object.fromEntries([...loaded.filter(({ id }) => !removed.has(id)).map(({ id, ...x }) => [id, { ...x, dirty: false, rev: items[id]?.rev ?? 0 }]), ...kept]) });
      tell();
    },
    async pause() { closed = true; clearTimeout(timer); await running; },
    resume() { closed = false; sync(); },
    async clear() { closed = true; clearTimeout(timer); memory = null; listeners.clear(); try { storage.removeItem(key); } catch { /* אין מה למחוק */ } await running; },
  };
}
