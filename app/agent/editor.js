// מסך העריכה של הצעה שמחכה לאישור (UX-08). השמירה היא בקשה: השרת בודק הכול שוב, ורק אז נוצרת גרסה חדשה.
import { el } from "../ui/dom.js";
import { busy, choice, field, selectField, showProblems } from "../ui/form.js";
import { EXERCISES } from "../workouts/exercises.js";
import { nameOf } from "../workouts/screens.js";
import { addDays } from "./dates.js";
import { checkEdit, editText } from "./edit.js";
import { alertLine, dayOf, page, problemOf } from "./screens.js";
import { editOf, isOpen, proposalState } from "./status.js";

const UNITS = { seconds: "שניות", steps: "צעדים" };
const RANGE = { sets: [1, 10, "סטים"], reps: [1, 600, "חזרות"], weightKg: [0, 300, "משקל בק״ג"] };

const number = (name, label, value, key) => {
  const input = el("input", { class: "input", id: name, name, type: "number", inputmode: key === "weightKg" ? "decimal" : "numeric", step: key === "weightKg" ? "any" : "1", min: RANGE[key][0], max: RANGE[key][1], autocomplete: "off", "aria-describedby": `${name}-problem` });
  input.value = value;
  return el("div", { class: "field grow basis-24 min-w-0 max-w-full" }, el("label", { for: name }, label), el("div", { class: "field-box" }, input), el("p", { class: "problem", id: `${name}-problem` }));
};
// תיבת סימון שמסתירה את מה שמורידים
const keep = (name, text, checked, body) => [choice({ name, key: "on", text, multiple: true, chosen: checked }), body];

export function editScreen(context, id) {
  const { agent, store, profile, go } = context, title = "עריכת ההצעה", now = Date.now();
  const p = agent.proposals().find((x) => x.id === id), request = p && editOf(agent.request(), p);
  if (!p || proposalState(p, now).key !== "pending" || isOpen(request, now)) {
    return page(context, title, el("p", {}, agent.access() === null ? "טוענים…" : "אפשר לערוך רק הצעה שמחכה לאישור."), el("a", { class: "btn btn-outline", href: `#/agent/proposal/${id}` }, "להצעה"));
  }
  // אחרי עריכה שנדחתה ממשיכים מהערכים שלה, ולא מתחילים מחדש
  const tried = request?.status === "failed" && Array.isArray(request.sessions) ? request.sessions : null;
  const names = new Map(p.after.flatMap((s) => [[s.sessionId, s.name], ...s.exercises.map((e) => [e.exerciseId, nameOf(e)])]));
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(p.weekFrom, n)).map((date) => [date, dayOf(date)]);
  const alert = alertLine(), send = el("button", { class: "btn", type: "submit" }, "שמירת העריכה");

  const cards = p.after.map((s, i) => {
    const now_ = tried ? tried.find((x) => x.sessionId === s.sessionId) : s, shown = now_ ?? s, key = `s${i}`;
    const exercises = s.exercises.map((e, j) => {
      const mine = `${key}e${j}`, value = shown.exercises.find((x) => x.exerciseId === e.exerciseId), kept = value ?? e, { unit, load } = EXERCISES[e.exerciseId] ?? { load: true };
      const numbers = el("div", { class: "flex flex-wrap gap-2", hidden: !value }, number(`${mine}-sets`, "סטים", kept.sets, "sets"), number(`${mine}-reps`, UNITS[unit] ?? "חזרות", kept.reps, "reps"),
        (load || kept.weightKg > 0) && number(`${mine}-weightKg`, "ק״ג", kept.weightKg, "weightKg"));
      return el("fieldset", { class: "day-plan stack !gap-2 min-w-0" }, el("legend", { class: "sr-only" }, nameOf(e)), keep(`${mine}-on`, nameOf(e), Boolean(value), numbers));
    });
    const body = el("div", { class: "stack !gap-3", hidden: !now_ }, selectField({ name: `${key}-date`, label: "יום", icon: "calendar-check", options: days, value: shown.date }),
      field({ name: `${key}-start`, label: "שעת התחלה", icon: "clock", type: "time", value: shown.start }), el("p", { class: "hint" }, `${s.minutes} דקות`), exercises);
    return el("section", { class: "card stack !gap-3", "aria-labelledby": `${key}-title` }, el("h2", { id: `${key}-title` }, s.name), keep(`${key}-on`, "האימון מתקיים בשבוע הזה", Boolean(now_), body));
  });

  // הערכים מהטופס, ושגיאות של שדות
  function read(form) {
    const problems = {}, sessions = [], place = new Map(), is = (name) => form.elements[name].checked;
    p.after.forEach((s, i) => {
      const key = `s${i}`;
      if (!is(`${key}-on`)) return;
      const start = form.elements[`${key}-start`].value, exercises = [];
      place.set(s.sessionId, `${key}-start`);
      if (!/^\d\d:\d\d$/.test(start)) problems[`${key}-start`] = "צריך לבחור שעה.";
      s.exercises.forEach((e, j) => {
        const mine = `${key}e${j}`, values = {};
        if (!is(`${mine}-on`)) return;
        for (const [name, [low, high, label]] of Object.entries(RANGE)) {
          const input = form.elements[`${mine}-${name}`], value = input ? Number(input.value) : e[name];
          if (input && (input.value.trim() === "" || !Number.isFinite(value) || value < low || value > high || (name !== "weightKg" && !Number.isInteger(value)))) problems[`${mine}-${name}`] = `${label}: מ-${low} עד ${high}.`;
          values[name] = value;
        }
        if (!place.has(e.exerciseId)) place.set(e.exerciseId, mine);
        exercises.push({ exerciseId: e.exerciseId, ...values });
      });
      if (!exercises.length) problems[`${key}-start`] ??= "צריך להשאיר לפחות תרגיל אחד, או להוריד את כל האימון.";
      sessions.push({ sessionId: s.sessionId, date: form.elements[`${key}-date`].value, start, exercises });
    });
    return { problems, sessions, place };
  }
  // בעיה של אימון מופיעה ליד השעה, ובעיה של תרגיל ליד מה שחורג
  function where({ at }, { place, sessions }) {
    if (!at.exerciseId) return place.get(at.sessionId);
    const e = sessions.flatMap((s) => s.exercises).find((x) => x.exerciseId === at.exerciseId), over = ["weightKg", "reps", "sets"].find((name) => at[name] !== undefined && e[name] > at[name]);
    const name = `${place.get(at.exerciseId)}-${over ?? "sets"}`;
    return document.getElementById(name) ? name : `${place.get(at.exerciseId)}-sets`;
  }

  return page(context, title, el("p", {}, "אפשר לשנות מועד, סטים, חזרות ומשקל, או להוריד אימון ותרגיל. אחרי השמירה השרת בודק הכול שוב, והגרסה החדשה תחכה לאישור שלך."),
    p.calendarChecked === false && el("p", { class: "notice" }, "היומן לא היה זמין כשההצעה נכתבה. עריכה נשמרת רק אם היומן זמין."),
    el("form", { class: "stack", novalidate: true,
      onchange: ({ target }) => { if (target.name.endsWith("-on")) target.closest("label").nextElementSibling.hidden = !target.checked; },
      onsubmit: async (event) => {
        event.preventDefault();
        alert.textContent = "";
        const form = event.target, found = read(form);
        if (!showProblems(form, found.problems)) return;
        if (!found.sessions.length) { alert.textContent = "לא נשאר אף אימון. אם ההצעה לא מתאימה, אפשר לדחות אותה."; return; }
        // המשך נשאר מההצעה, גם בשרת
        const plan = store.plan(), minutes = new Map(p.after.map((s) => [s.sessionId, s.minutes]));
        const problem = plan && checkEdit({ proposal: p, sessions: found.sessions.map((s) => ({ ...s, minutes: minutes.get(s.sessionId) })), plan, workouts: store.workouts(), profile });
        if (problem) {
          const name = problem.at.sessionId || problem.at.exerciseId ? where(problem, found) : null, text = editText(problem, (x) => names.get(x));
          if (name) showProblems(form, { [name]: text }); else alert.textContent = text;
          return;
        }
        try { await busy(send, () => agent.edit(p.id, found.sessions)); } catch (error) { alert.textContent = problemOf(error, "העריכה לא נשמרה, כי כבר יש בקשה פתוחה או שההצעה השתנתה."); return; }
        go(`agent/proposal/${p.id}`);
      } }, cards, alert, send, el("a", { class: "btn btn-outline", href: `#/agent/proposal/${p.id}` }, "בלי לשמור")));
}
