// מה שנוסף ביד לשבוע, בטלפון, וסנכרון (WRK-15, UX-05). כל שינוי נשמר קודם כאן, ונשלח כשיש חיבור.
import { EMPTY, applyChange } from "./extras.js";

const KEY = "liftn-extras:", RETRY_MS = 20_000, FIRST = { ...EMPTY, changes: [], rev: 0, loaded: false };

// remote: load, change (app/data.js)
export function createExtrasStore({ uid, remote, storage = globalThis.localStorage, random = () => Math.random().toString(36).slice(2, 12) }) {
  const key = KEY + uid, listeners = new Set();
  let memory = null, running = null, again = false, problem = null, timer = null, closed = false;

  try { for (const name of Object.keys(storage)) if (name.startsWith(KEY) && name !== key) storage.removeItem(name); } catch { /* האחסון חסום */ }

  function read() {
    if (memory) return memory;
    try { return { ...FIRST, ...JSON.parse(storage.getItem(key)) }; } catch { return { ...FIRST }; }
  }
  function write(change) {
    if (closed) return;
    const next = { ...read(), ...change };
    try { storage.setItem(key, JSON.stringify(next)); memory = null; } catch { memory = next; }
  }
  const tell = () => { for (const listener of listeners) listener(); };
  const waiting = () => (read().changes.length ? 1 : 0);

  async function push() {
    const { changes } = read();
    if (!changes.length) return;
    const saved = await remote.change((state) => changes.reduce(applyChange, state)), sent = new Set(changes.map((c) => c.n)), now = read(), left = now.changes.filter((c) => !sent.has(c.n));
    write({ ...left.reduce(applyChange, saved), changes: left, rev: now.rev + 1 });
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
  function edit(change) {
    const state = read();
    write({ ...applyChange(state, change), changes: [...state.changes, { ...change, n: random() }], rev: state.rev + 1 });
    tell(); sync();
  }
  const item = (id) => read().items.find((x) => x.id === id) ?? null;

  return {
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    waiting, sync, item,
    status: () => (!waiting() ? "saved" : problem === "refused" ? "refused" : "waiting"),
    loaded: () => read().loaded,
    items: () => read().items,
    state: () => { const { items, skipped } = read(); return { items, skipped }; },
    // id: העברה של פעילות קיימת. כל הפעולות מחזירות "ביטול"
    save({ id, type, weekday, label }) {
      const old = id && item(id), next = { id: id ?? `x${random()}`, type, weekday, ...(type === "other" && { label }) };
      edit({ kind: "put", item: next });
      return () => edit(old ? { kind: "put", item: old } : { kind: "drop", id: next.id });
    },
    drop(id) {
      const old = item(id);
      if (!old) return () => {};
      edit({ kind: "drop", id });
      return () => edit({ kind: "put", item: old });
    },
    skip(type) { edit({ kind: "skip", type }); return () => edit({ kind: "unskip", type }); },
    // סוג שכבר לא בשאלון: אם יבחרו בו שוב, שואלים שוב
    keepSkips(types) { for (const type of read().skipped) if (!types.includes(type)) edit({ kind: "unskip", type }); },
    // מהשרת לטלפון. מה שעוד לא נשלח נשאר. השתנה בזמן הטעינה: טוענים שוב
    async refresh() {
      await sync();
      const { rev } = read(), loaded = await remote.load();
      if (closed) return;
      const now = read();
      if (now.rev !== rev) return this.refresh();
      write({ ...now.changes.reduce(applyChange, loaded), loaded: true });
      tell();
    },
    async pause() { closed = true; clearTimeout(timer); await running; },
    resume() { closed = false; sync(); },
    async clear() { closed = true; clearTimeout(timer); memory = null; listeners.clear(); try { storage.removeItem(key); } catch { /* אין מה למחוק */ } await running; },
  };
}
