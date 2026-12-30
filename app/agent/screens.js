// המסכים של הסוכן: מצב, הצעה, שאלה, יומן ריצות וזיכרון (UX-07 עד UX-09, AGT-08, AGT-09, AGT-11, AGT-12).
// טקסט של הסוכן נכנס תמיד כטקסט, ועובר תיקון כיוון של מספרים (UX-12).
import { fixDirection } from "../bidi.js";
import { badge, el, icon } from "../ui/dom.js";
import { busy, showProblems } from "../ui/form.js";
import { backButton, go as goIcon, me, words } from "../ui/parts.js";
import { speak } from "../onboarding/flow.js";
import { todayInIsrael } from "../workouts/log.js";
import { DAYS, count, nameOf, offerUndo, painText, targetText } from "../workouts/screens.js";
import { MEDICAL } from "./medical.js";
import { refusedText } from "./edit.js";
import { STATES, canAsk, editOf, failedText, isOpen, isRunning, onToday, proposalState } from "./status.js";

const agentText = (text, props = {}) => el("p", { class: "agent-text", ...props }, fixDirection(text ?? ""));
export const short = (date) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;
export const dayOf = (date) => `יום ${DAYS[new Date(date).getUTCDay()]}, ${short(date)}`;
const moment = (ms) => `${dayOf(todayInIsrael(new Date(ms)))}, ${new Date(ms).toLocaleTimeString("he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit" })}`;
const weekText = (p) => `${short(p.weekFrom)} עד ${short(p.weekTo)}`;
const stateLine = (key) => el("p", { class: "state", "data-state": key, "data-key": "state", tabindex: "-1" }, icon(STATES[key][0], 22), STATES[key][1]);
export const page = ({ leave }, title, ...content) => el("main", { class: "page with-nav" }, el("div", { class: "topbar" }, backButton("חזרה", leave), me()), el("h1", { tabindex: "-1" }, title), ...content);
const link = (to, name, title, text) => el("a", { class: "row plain", href: `#/${to}` }, el("span", { class: "text-action" }, icon(name, 24)), words(title, text), goIcon());
export const alertLine = () => el("p", { class: "alert", role: "alert" });
export const OFFLINE = "הנתונים של הסוכן לא נטענו. צריך חיבור לאינטרנט.";
export const problemOf = (error, changed) => (error?.code === "permission-denied" ? changed : "לא נשמר. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.");

// ---- מה הסוכן עושה (UX-09) ----
const REGULAR = "בהדגמה הזאת הסוכן פועל רק בחשבונות הבדיקה, כי הוא מתחבר ליומן Google. בחשבון שלך הוא לא פועל ולא קורא נתונים. התוכנית, הרישום והשיחה עם המאמנות עובדים כרגיל.";
const list = (title, items) => [el("h3", { class: "font-strong mt-1" }, title), el("ul", { class: "list-disc ps-5 stack !gap-1" }, items.map((text) => el("li", {}, text)))];
const about = (open) => el("details", { class: "more", open, "data-key": "about" },
  el("summary", { class: "line" }, "מה הסוכן עושה ומה לא", el("span", { class: "turns" }, icon("caret-down", 18))),
  el("div", { class: "inside" },
    list("מה הוא עושה", ["מציע שבוע אימונים מותאם, עם הסבר קצר", "שואל שאלה אחת כשחסר לו פרט", "אחרי אישור שלך: מעדכן את יומן Google של חשבון הבדיקה ואת השבוע באפליקציה"]),
    list("מה הוא קורא", ["את תוכנית האימונים, הסטים ודיווחי הכאב", "שעות תפוסות ופנויות ביומן, בלי כותרות", "את זיכרון המאמן והתשובות שלך"]),
    list("מה הוא לא עושה", ["לא משנה כלום בלי אישור", "לא מעלה עומס באזור שדווח בו כאב", "לא רואה משקל גוף, יעדים או תשובות על בריאות", "לא מאבחן, לא מוחק ולא שולח הודעות"]),
    el("p", { class: "hint" }, "המידע נשלח ל-Claude של Anthropic. לכן מזינים כאן רק נתונים בדויים.")));

// ---- הכרטיס ב"היום" ----
const BUTTONS = { waiting: ["#/agent", "לפרטים ולביטול"], question: ["#/agent", "לשאלה"], pending: [null, "לצפייה בהצעה"], approved: [null, "לפרטים ולביטול"] };
function card(state, title, ...more) {
  const [href, text] = BUTTONS[state.key] ?? (state.proposal ? [null, "לפרטים"] : ["#/agent", "לפרטים"]);
  return el("section", { class: "card stack !gap-3", "aria-labelledby": "agent" },
    el("div", { class: "flex items-center gap-2" }, badge("magic-wand"), el("div", {}, el("h2", { id: "agent" }, title), state.proposal && el("p", { class: "hint" }, weekText(state.proposal)))),
    stateLine(state.key), el("p", {}, state.text), ...more,
    el("a", { class: ["pending", "question"].includes(state.key) ? "btn" : "btn btn-outline", href: href ?? `#/agent/proposal/${state.proposal.id}`, "data-key": "agent-open" }, text));
}
export function todayCard(agent, today) {
  if (!agent?.access()) return null;
  const state = agent.state();
  return onToday(state, Date.now(), today) && card(state, "התאמת השבוע", state.question && agentText(state.question.question, { class: "agent-text font-strong" }));
}

// ---- תשובה לשאלה (AGT-11) ----
const MAX = 300;
const textBox = (name, label, value, hint) => {
  const input = el("textarea", { class: "input", id: name, name, maxlength: MAX, rows: 3, "aria-describedby": `${hint ? `${name}-hint ` : ""}${name}-problem`, "data-key": name });
  input.value = value ?? "";
  return el("div", { class: "field" }, el("label", { for: name }, label), hint && el("p", { class: "hint", id: `${name}-hint` }, hint), el("div", { class: "field-box" }, input), el("p", { class: "problem", id: `${name}-problem` }));
};
function questionCard({ agent, redraw }, question) {
  const alert = alertLine(), send = el("button", { class: "btn", type: "submit" }, "שליחת התשובה");
  return el("section", { class: "card stack !gap-3", "aria-labelledby": "agent" }, el("h2", { id: "agent" }, "הסוכן שואל"), stateLine("question"),
    agentText(question.question, { class: "agent-text font-strong" }), agentText(question.why),
    el("form", { class: "stack !gap-3", novalidate: true, onsubmit: async (event) => {
      event.preventDefault();
      const text = event.target.elements.answer.value.trim();
      alert.textContent = "";
      if (!showProblems(event.target, text ? {} : { answer: "צריך לכתוב תשובה." })) return;
      try { await busy(send, () => agent.answer(question.id, text)); } catch (error) { alert.textContent = problemOf(error, "התשובה לא נשמרה. ייתכן שכבר ענית ממכשיר אחר."); return; }
      redraw("state");
    } }, textBox("answer", "התשובה שלך", "", "בלי פרטים אמיתיים, ובלי מידע על בריאות או תרופות. על כאב מדווחים במסך האימון."), alert, send));
}

export function agentHome(context) {
  const { agent } = context, access = agent.access(), title = "התאמת השבוע הבא";
  if (access === null) return page(context, title, el("p", { role: "status" }, agent.failed() ? OFFLINE : "טוענים…"), agent.failed() && retry(context));
  if (!access) return page(context, title, el("p", { class: "notice" }, REGULAR));
  const state = agent.state();
  return page(context, title,
    agent.failed() && el("p", { class: "notice" }, "אין חיבור כרגע. זה המצב האחרון שנטען."),
    state.key === "question" ? questionCard(context, state.question) : state.proposal || state.key !== "idle" ? card(state, state.proposal ? "ההצעה האחרונה" : "הסוכן")
      : el("section", { class: "card stack !gap-3", "aria-labelledby": "agent" }, el("h2", { id: "agent" }, "הסוכן"), stateLine("idle"), el("p", {}, state.text)),
    lateNote(agent), askWeek(context, state),
    about(!agent.proposals().length),
    link("agent/runs", "list-checks", "יומן הסוכן", "מה נבדק, מה נשקל ומה נבחר"), link("agent/memory", "brain", "זיכרון המאמן", "מה הסוכן זוכר. אפשר לתקן ולמחוק"));
}
// ---- בקשה מהאפליקציה (AGT-04, AGT-12) ----
const lateNote = (agent) => agent.late() && ["waiting", "checking", "approved"].includes(agent.state().key)
  && el("p", { class: "notice", role: "status" }, "ההפעלה המיידית לא הצליחה, אבל הכול שמור. הסוכן בודק לבד בערך פעמיים בשעה.");
function askWeek({ agent, redraw }, state) {
  const alert = alertLine(), waiting = state.key === "waiting";
  if (!waiting && !canAsk(state)) return null;
  const [name, action, changed] = waiting ? ["ביטול הבקשה", () => agent.cancelRequest(), "אי אפשר לבטל, כי הסוכן כבר התחיל. ההצעה תחכה להחלטה שלך."]
    : ["בקשת הצעה לשבוע", () => agent.askWeek(), "הבקשה לא נשמרה, כי כבר יש בקשה פתוחה."];
  return el("div", { class: "stack !gap-3" }, alert, el("button", { class: waiting ? "btn btn-outline" : "btn", type: "button", "data-key": "ask-week", onclick: async (event) => {
    alert.textContent = "";
    try { await busy(event.currentTarget, action); } catch (error) { alert.textContent = problemOf(error, changed); return; }
    redraw("state");
  } }, name), !waiting && el("p", { class: "hint" }, "הסוכן יקרא את האימונים, הכאב והשעות הפנויות ביומן, ויציע שבוע. שום דבר לא משתנה בלי אישור."));
}
const retry = ({ agent, redraw }) => el("button", { class: "btn btn-outline", type: "button", onclick: async (event) => { await busy(event.currentTarget, () => agent.refresh()); redraw(); } }, "ניסיון נוסף");

// ---- הצעה: לפני ואחרי (UX-08) ----
const loadText = (e) => `${targetText(e)}${e.weightKg ? `, ${e.weightKg} ק״ג` : ""}`;
function weekView(title, sessions, id, before) {
  const old = before && new Map(before.flatMap((s) => s.exercises).map((e) => [e.exerciseId, loadText(e)]));
  const gone = before?.filter((s) => !sessions.some((x) => x.sessionId === s.sessionId)) ?? [];
  return el("section", { class: `card stack !gap-3${before ? "" : " lilac"}`, "aria-labelledby": id }, el("h2", { id }, title),
    !sessions.length && el("p", {}, "אין אימונים בשבוע הזה."),
    sessions.map((s) => el("div", { class: "day-plan" }, el("h3", { class: "font-strong" }, `${dayOf(s.date)}${s.start ? `, ${s.start}` : ""}`), el("p", { class: "hint" }, `${s.name}, ${s.minutes} דקות`),
      el("ul", { class: "list-disc ps-5 stack !gap-1" }, s.exercises.map((e) => { const was = old?.get(e.exerciseId); return el("li", {}, `${nameOf(e)}: ${loadText(e)}`, was && was !== loadText(e) && el("span", { class: "hint block" }, `השתנה. לפני: ${was}`)); })))),
    gone.length > 0 && el("p", { class: "day-plan" }, `לא יתקיימו בשבוע הזה: ${gone.map((s) => s.name).join("; ")}`));
}
// מסך שהנתונים שלו נטענים אחרי שהוא מוצג
// now: הנתונים, אם הם כבר בזיכרון. אז המסך מצויר מיד, והמיקוד נשמר
function loading(load, draw, now) {
  const place = el("div", { class: "stack" });
  const run = async (key) => {
    if (!place.childElementCount) place.replaceChildren(el("p", { role: "status" }, "טוענים…"));
    try {
      const nodes = draw(await load(), run);
      place.replaceChildren(...nodes.flat(3).filter(Boolean));
      if (key) place.querySelector(`[data-key="${key}"]`)?.focus();
    } catch {
      place.replaceChildren(el("p", { class: "notice", role: "alert" }, OFFLINE), el("button", { class: "btn btn-outline", type: "button", onclick: () => run() }, "ניסיון נוסף"));
    }
  };
  if (now) place.replaceChildren(...draw(now, run).flat(3).filter(Boolean)); else run();
  return place;
}

export function proposalScreen(context, id) {
  const { agent, profile } = context, say = speak(profile.address), title = "ההצעה לשבוע";
  const draw = (p, again) => {
    if (!p) return [el("p", {}, "ההצעה לא נמצאה."), el("a", { class: "btn btn-outline", href: "#/agent" }, "להתאמת השבוע")];
    const now = Date.now(), { key, text } = proposalState(p, now, { autoSince: agent.autoSince() }), alert = alertLine(), actions = el("div", { class: "stack !gap-3" });
    const request = editOf(agent.request(), p), checking = key === "pending" && isOpen(request, now), refused = key === "pending" && request?.status === "failed" && request;
    const names = new Map([...(p.before ?? []), ...(p.after ?? [])].flatMap((s) => [[s.sessionId, s.name], ...s.exercises.map((e) => [e.exerciseId, nameOf(e)])]));
    const button = (name, style, action, changed) => el("button", { class: `btn${style}`, type: "button", "data-key": name, onclick: async () => {
      const all = [...actions.querySelectorAll("button")];
      alert.textContent = "";
      all.forEach((b) => { b.disabled = true; });
      try { await action(); await again("state"); } catch (error) { alert.textContent = problemOf(error, changed); all.forEach((b) => { b.disabled = false; }); if (error?.code === "permission-denied") { await agent.refresh(); await again("state"); place.prepend(alert); } }
    } }, name);
    const lost = "ההחלטה לא נשמרה, כי ההצעה כבר השתנתה או שפג תוקפה.";
    if (checking) actions.append(...(request.status === "waiting" ? [button("ביטול העריכה", " btn-outline", () => agent.cancelRequest(), "אי אפשר לבטל, כי הבדיקה כבר התחילה.")] : []));
    else if (key === "pending") actions.append(el("p", { class: "hint" }, `אפשר לאשר עד ${moment(p.expiresAt)}. האישור הוא לשבוע הזה בלבד, ואחריו היומן מתעדכן לבד.`),
      button("אישור ההצעה", "", () => agent.decide(p.id, "approved"), lost), el("a", { class: "btn btn-outline", href: `#/agent/proposal/${p.id}/edit`, "data-key": "edit" }, "עריכת ההצעה"), button("דחיית ההצעה", " btn-outline", () => agent.decide(p.id, "rejected"), lost));
    if (key === "approved") actions.append(button("ביטול האישור", " btn-outline", () => agent.cancel(p.id), "אי אפשר לבטל, כי הביצוע כבר התחיל."));
    if (p.replacedBy) actions.append(el("a", { class: "btn", href: `#/agent/proposal/${p.replacedBy}`, "data-key": "next" }, "לגרסה החדשה"));
    const areas = p.painAreas ?? [];
    return [el("p", { class: "text-muted font-medium" }, weekText(p)), stateLine(checking ? "checking" : key), el("p", {}, checking ? STATES.checking[2] : text), lateNote(agent),
      refused && el("p", { class: "notice", role: "alert" }, `העריכה לא נשמרה, וההצעה המקורית נשארה. ${fixDirection(refusedText(refused, (x) => names.get(x)))}`),
      agentText(p.summary, { class: "agent-text text-lead font-strong" }),
      p.calendarChecked === false && ["pending", "approved"].includes(key) && el("p", { class: "notice" }, "היומן לא נבדק, כי הוא לא היה זמין. ייתכן שהזמנים תפוסים. השרת יבדוק אותם לפני הביצוע, ולא יכתוב על זמן תפוס."),
      areas.length > 0 && el("p", { class: "notice" }, painText(areas, say), " העומס באזור לא עולה."),
      el("section", { class: "part", "aria-labelledby": "why" }, el("h2", { id: "why" }, "למה"), p.editedFrom && el("p", { class: "hint" }, "ההצעה נערכה על ידך. ההסבר והסיכום נכתבו לגרסה שלפני העריכה."), agentText(p.reason)),
      el("div", { class: "stack wide-2" }, weekView("לפני: התוכנית הקבועה", p.before ?? [], "before"), weekView("אחרי: ההצעה", p.after ?? [], "after", p.before ?? [])),
      alert, actions, link("agent/runs", "list-checks", "יומן הסוכן", "מה נבדק ואילו חלופות נשקלו")];
  };
  const place = loading(() => agent.find(id), draw, agent.proposals().find((p) => p.id === id));
  return page(context, title, place);
}

// ---- יומן ריצות (AGT-08) ----
const TYPES = { proposal: "תכנון שבוע", execute: "ביצוע הצעה" };
function runView(run, i) {
  const running = isRunning(run, Date.now()), key = running ? (run.runType === "execute" ? "executing" : "planning") : ["done", "cancelled"].includes(run.status) ? run.status : "failed", { log } = run;
  const bullets = (items) => el("ul", { class: "list-disc ps-5 stack !gap-1" }, items.map((text) => el("li", { class: "agent-text" }, fixDirection(text)))), head = (text) => el("h3", { class: "font-strong mt-1" }, text);
  return el("li", {}, el("details", { class: "more", open: i === 0, "data-key": run.id }, el("summary", { class: "line" }, el("span", { class: "words" }, el("strong", { class: "block" }, TYPES[run.runType] ?? "ריצה"),
    el("span", { class: "hint block" }, `${moment(run.startedAt)}. ${key === "done" ? "הסתיימה" : key === "cancelled" ? "בוטלה לפני הכתיבה ליומן" : STATES[key][1]}`)), el("span", { class: "turns" }, icon("caret-down", 18))),
  el("div", { class: "inside" }, key === "failed" && el("p", { class: "notice" }, failedText(run)),
    log ? [head("מה נבדק"), bullets(log.checked), head("אילו חלופות נשקלו"), bullets(log.alternatives.map((a) => `${a.option}. לא נבחרה: ${a.whyNot}`)), head("מה נבחר"), agentText(log.choice), head("למה"), agentText(log.reason)]
      : el("p", {}, running ? "היומן נכתב בסוף הריצה." : "לא נשמר יומן לריצה הזאת."))));
}
export const runsScreen = (context) => page(context, "יומן הסוכן", el("p", {}, "כאן רואים מה הסוכן בדק, אילו חלופות שקל, מה בחר ולמה."),
  loading(async () => (await context.agent.remote.loadRuns(20)).filter((run) => !run.isTest), (runs) => [runs.length ? el("ul", { class: "stack !gap-3" }, runs.map(runView)) : el("p", {}, "עוד לא היו ריצות.")]));

// ---- זיכרון המאמן (AGT-09) ----
const KINDS = { preference: "העדפה", decision: "החלטה" }, WAIT = 6500;
const removing = new Map(); // רשומות ש"ביטול" עוד אפשרי עליהן
export function forgetAgent() { for (const timer of removing.values()) clearTimeout(timer); removing.clear(); }

export function memoryScreen(context) {
  const { remote } = context.agent;
  let editing = null;
  const load = async () => {
    const all = await remote.loadMemory();
    // נמחקו קודם, והאפליקציה נסגרה לפני שהמחיקה הסתיימה
    for (const item of all) if (!item.active && item.editedAt && !removing.has(item.id)) remote.deleteMemory(item.id).catch(() => {});
    return all.filter((item) => item.active).sort((a, b) => b.date.localeCompare(a.date));
  };
  const draw = (items, again) => {
    const alert = alertLine(), done = el("p", { class: "sr-only", role: "status" });
    const remove = async (item) => {
      alert.textContent = "";
      try { await remote.editMemory(item.id, { active: false }); } catch (error) { alert.textContent = problemOf(error, "הרשומה כבר השתנתה. כדאי לפתוח את המסך מחדש."); return; }
      removing.set(item.id, setTimeout(() => { removing.delete(item.id); remote.deleteMemory(item.id).catch(() => {}); }, WAIT));
      await again("memory-title");
      offerUndo("הרשומה נמחקה.", async () => {
        clearTimeout(removing.get(item.id));
        try { await remote.editMemory(item.id, { active: true }); removing.delete(item.id); await again(`edit-${item.id}`); } catch { offerUndo("הביטול לא הצליח.", () => {}); }
      });
    };
    const editor = (item) => {
      const send = el("button", { class: "btn", type: "submit" }, "שמירת התיקון");
      return el("form", { class: "stack !gap-3", novalidate: true, onsubmit: async (event) => {
        event.preventDefault();
        const text = event.target.elements.memory.value.trim();
        alert.textContent = "";
        if (!showProblems(event.target, !text ? { memory: "צריך לכתוב משהו. למחיקה יש כפתור נפרד." } : MEDICAL.test(text) ? { memory: "בזיכרון לא שומרים מידע רפואי או כאב. על כאב מדווחים במסך האימון." } : {})) return;
        try { await busy(send, () => remote.editMemory(item.id, { text })); } catch (error) { alert.textContent = problemOf(error, "הרשומה כבר השתנתה או נמחקה. כדאי לפתוח את המסך מחדש."); return; }
        editing = null; await again(`edit-${item.id}`);
      } }, textBox("memory", "תיקון הרשומה", item.text), send, el("button", { class: "btn-text", type: "button", onclick: () => { editing = null; again(`edit-${item.id}`); } }, "בלי לשנות"));
    };
    const name = (text) => el("span", { class: "sr-only" }, text);
    const row = (item) => el("li", { class: "card stack !gap-2" }, el("p", { class: "hint" }, `${KINDS[item.kind] ?? "רשומה"}, ${short(item.date)}${item.editedAt ? ". תוקן על ידך" : ""}`),
      editing === item.id ? editor(item) : [agentText(item.text), el("div", { class: "flex flex-wrap" },
        el("button", { class: "btn-text !ps-0", type: "button", "data-key": `edit-${item.id}`, onclick: () => { editing = item.id; again("memory"); } }, icon("pencil-simple", 22), "תיקון", name(item.text)),
        el("button", { class: "btn-text", type: "button", onclick: () => remove(item) }, icon("trash", 22), "מחיקה", name(item.text)))]);
    return [el("h2", { tabindex: "-1", "data-key": "memory-title" }, items.length ? count(items.length, "רשומה אחת", "רשומות") : "הזיכרון ריק"), alert, done,
      items.length ? el("ul", { class: "stack !gap-3" }, items.map(row)) : el("p", {}, "הסוכן שומר כאן החלטות והעדפות, כדי להשתמש בהן בפעם הבאה.")];
  };
  return page(context, "זיכרון המאמן", el("p", {}, "מה שהסוכן זוכר בין ריצות. תיקון ומחיקה משפיעים כבר על הריצה הבאה."), loading(load, draw));
}
