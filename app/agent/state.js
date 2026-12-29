// מה שידוע על הסוכן: הרשאה, ההצעות, השאלה והריצה האחרונה. בזיכרון בלבד, ונמחק ביציאה.
import { agentState, pollEvery } from "./status.js";

// remote: app/data.js. watching: האם מוצג עכשיו מסך שהמצב מופיע בו. onChange: משהו השתנה
export function createAgent({ remote, watching = () => true, onChange = () => {}, now = () => Date.now() }) {
  let data = { access: null, proposals: [], question: null, run: null }, failed = false, closed = false, timer = null, loading = null;
  const state = () => agentState({ proposal: data.proposals[0] ?? null, question: data.question, run: data.run }, now());
  const seen = () => JSON.stringify([data, failed, state()]);

  function plan() {
    clearTimeout(timer);
    const every = data.access ? pollEvery(state()) : 0;
    if (closed || !every) return;
    timer = setTimeout(() => (watching() ? refresh() : plan()), every);
    timer?.unref?.();
  }
  async function load() {
    const before = seen();
    try {
      const access = await remote.hasAccess();
      const [proposals, question, runs] = access ? await Promise.all([remote.loadProposals(), remote.loadQuestion(), remote.loadRuns(6)]) : [[], null, []];
      if (closed) return;
      data = { access, proposals, question, run: runs.find((r) => !r.isTest) ?? null };
      failed = false;
    } catch { if (closed) return; failed = true; }
    plan();
    if (seen() !== before) onChange();
  }
  // בקשות שמגיעות יחד מקבלות את אותה טעינה
  function refresh() { loading ??= load().finally(() => { loading = null; }); return loading; }
  // אחרי שינוי טוענים מחדש גם אם המצב הישן בדיוק נטען
  const after = async (action) => { try { await action; } finally { await loading; await refresh(); } };

  return {
    remote, state, refresh,
    // access: true, false, או null כשעוד לא ידוע
    access: () => data.access, failed: () => failed, proposals: () => data.proposals,
    find: async (id) => data.proposals.find((p) => p.id === id) ?? remote.loadProposal(id),
    decide: (id, status) => after(remote.decide(id, status)),
    cancel: (id) => after(remote.cancel(id)),
    answer: (id, text) => after(remote.answer(id, text)),
    close() { closed = true; clearTimeout(timer); },
  };
}
