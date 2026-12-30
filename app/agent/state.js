// מה שידוע על הסוכן: הרשאה, ההצעות, השאלה והריצה האחרונה. בזיכרון בלבד, ונמחק ביציאה.
import { agentState, pollEvery } from "./status.js";

// remote: app/data.js. trigger: מפעילה את הסוכן, ומחזירה אם זה הצליח. watching: האם מוצג עכשיו מסך שהמצב מופיע בו. onChange: משהו השתנה
export function createAgent({ remote, trigger = async () => true, watching = () => true, onChange = () => {}, now = () => Date.now() }) {
  let data = { access: null, proposals: [], question: null, run: null, request: null }, acting = 0, late = false, failed = false, closed = false, timer = null, loading = null;
  const state = () => agentState({ proposal: data.proposals[0] ?? null, question: data.question, run: data.run, request: data.request, autoSince: data.access?.autoSince }, now());
  const seen = () => JSON.stringify([data, failed, late, state()]);

  function plan() {
    clearTimeout(timer);
    const every = data.access?.enabled ? pollEvery(state()) : 0;
    if (closed || !every) return;
    timer = setTimeout(() => (watching() ? refresh() : plan()), every);
    timer?.unref?.();
  }
  async function load() {
    const before = seen();
    try {
      const access = await remote.loadAccess();
      const [proposals, question, runs, request] = access.enabled ? await Promise.all([remote.loadProposals(), remote.loadQuestion(), remote.loadRuns(6), remote.loadRequest()]) : [[], null, [], null];
      if (closed) return;
      data = { access, proposals, question, request, run: runs.find((r) => !r.isTest) ?? null };
      failed = false;
    } catch { if (closed) return; failed = true; }
    plan();
    if (seen() !== before) onChange();
  }
  // בקשות שמגיעות יחד מקבלות את אותה טעינה
  function refresh() { loading ??= load().finally(() => { loading = null; }); return loading; }
  // אחרי שינוי טוענים מחדש גם אם המצב הישן בדיוק נטען
  const after = async (action) => { acting++; try { await action; } finally { try { await loading; await refresh(); } finally { acting--; } } };
  // מה שנשמר כבר בטוח. ההפעלה קורית ברקע, והמסך לא מחכה לה
  async function start() {
    late = false;
    const ok = await trigger().catch(() => false);
    if (!closed && !ok) { late = true; onChange(); }
  }
  const started = async (action) => { await action; start(); };

  return {
    remote, state, refresh,
    // access: true, false, או null כשעוד לא ידוע
    access: () => (data.access ? data.access.enabled : null), failed: () => failed, proposals: () => data.proposals,
    find: async (id) => data.proposals.find((p) => p.id === id) ?? remote.loadProposal(id),
    request: () => data.request, autoSince: () => data.access?.autoSince ?? null,
    // late: ההפעלה המיידית לא הצליחה, והבקשה מחכה לריצה המתוזמנת. acting: שומרים עכשיו פעולה מהמסך
    late: () => late, acting: () => acting > 0,
    decide: (id, status) => after(status === "approved" ? started(remote.decide(id, status)) : remote.decide(id, status)),
    cancel: (id) => after(remote.cancel(id)),
    // התשובה מפעילה תכנון חדש. אם הבקשה לא נשמרה, התשובה עדיין שמורה, ואפשר לבקש מהמסך
    answer: (id, text) => after((async () => { await remote.answer(id, text); await started(remote.request({ kind: "week" })).catch(() => {}); })()),
    askWeek: () => after(started(remote.request({ kind: "week" }))),
    edit: (proposalId, sessions) => after(started(remote.request({ kind: "edit", proposalId, sessions }))),
    cancelRequest: () => after(remote.cancelRequest()),
    close() { closed = true; clearTimeout(timer); },
  };
}
