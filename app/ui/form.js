// שדות טופס עם תווית, הסבר ושגיאה שמחוברים לשדה גם בקורא מסך.
import { badge, el, icon as drawIcon } from "./dom.js";

export function field({ name, label, hint, value, ltr, icon, type, ...props }) {
  const problem = el("p", { class: "problem", id: `${name}-problem` });
  const described = [hint && `${name}-hint`, `${name}-problem`].filter(Boolean).join(" ");
  const input = el("input", { class: type === "password" ? "input text-right" : "input", id: name, name, "aria-describedby": described, dir: ltr && "ltr", type, ...props });
  if (value !== undefined && value !== null) input.value = value;
  return el("div", { class: "field" },
    el("label", { for: name }, label), hint && el("p", { class: "hint", id: `${name}-hint` }, hint),
    // לחיצה בכל מקום בתיבה נכנסת לשדה. באימייל האייקון בצד שמאל, כמו הטקסט
    el("div", { class: "field-box", dir: ltr && type !== "password" && "ltr", onclick: () => input.focus() }, badge(icon), input), problem);
}

export const numberField = (props) => field({ type: "number", inputmode: "decimal", step: "any", autocomplete: "off", ...props });

// בחירה מרשימה קצרה, באותה תיבה כמו שדה. options: [[ערך, טקסט]]
export const selectField = ({ name, label, icon, options, value }) => el("div", { class: "field" }, el("label", { for: name }, label),
  el("div", { class: "field-box" }, badge(icon),
    el("select", { class: "input", id: name, name }, options.map(([key, text]) => el("option", { value: key, selected: key === value }, text))), drawIcon("caret-down", 20)));

const choiceInput = ({ name, key, chosen, multiple }) => el("input", { type: multiple ? "checkbox" : "radio", name, value: key, checked: chosen });

// תיבת בחירה. lead: אייקון בעיגול או תמונה. סימן ה-✓ מופיע כשנבחרה.
export const choice = ({ lead, text, ...input }) => el("label", { class: "choice" },
  choiceInput(input), typeof lead === "string" ? badge(lead) : lead, el("span", { class: "text" }, text), el("span", { class: "mark" }, drawIcon("check", 26)));

// עיגול מוארך: אות או מספר, ומתחתיו שם. קורא מסך שומע את השם המלא.
const pill = ({ letter, text, ...input }) => el("label", { class: "day" },
  choiceInput(input), el("span", { class: "pill", "aria-hidden": text ? "true" : undefined }, letter), text && el("span", {}, text));

// options: [[ערך, טקסט, אייקון]]. pills: [[ערך, אות, שם]]. value: ערך אחד, או מערך בבחירה מרובה. שום דבר לא מסומן מראש.
// onlyOne: ערכים בבחירה מרובה שרק אחד מהם יכול להיות מסומן. סימון אחד מבטל את הקודם, וקורא מסך שומע זאת.
export function choices({ name, legend, hint, options, value, multiple, pills, hideLegend, onlyOne }) {
  const chosen = [value].flat().map(String);
  const status = onlyOne && el("p", { class: "sr-only", role: "status" });
  const textOf = (key) => options.find(([k]) => k === key)[1];
  const release = ({ target, currentTarget }) => {
    status.textContent = "";
    if (!target.checked || !onlyOne.includes(target.value)) return;
    for (const other of currentTarget.querySelectorAll(":checked")) {
      if (other === target || !onlyOne.includes(other.value)) continue;
      other.checked = false;
      status.textContent = `נבחרה ${textOf(target.value)}. הסימון של ${textOf(other.value)} בוטל.`;
    }
  };
  return el("fieldset", { class: "field", "aria-describedby": `${hint ? `${name}-hint ` : ""}${name}-problem` },
    el("legend", { class: hideLegend ? "sr-only" : "group-label mb-2" }, legend),
    hint && el("p", { class: "hint mb-1", id: `${name}-hint` }, hint),
    el("div", { class: pills ? "days" : "choices", ...(onlyOne && { onchange: release }) }, options.map(([key, second, third]) => {
      const input = { name, key, multiple, chosen: chosen.includes(String(key)) };
      return pills ? pill({ letter: second, text: third, ...input }) : choice({ text: second, lead: third, ...input });
    })),
    status, el("p", { class: "problem", id: `${name}-problem` }));
}

// מחוון של צעדים עם שמות. steps: השמות. הלחיצה על שם היא רק קיצור למגע ולעכבר, ולכן קורא מסך לא שומע אותה.
export function stepField({ name, label, steps, value = 0 }) {
  const input = el("input", { type: "range", id: name, name, min: "0", max: steps.length - 1, step: "1", value, "aria-describedby": `${name}-problem` });
  const pick = (i) => { input.value = i; input.focus(); input.dispatchEvent(new Event("input", { bubbles: true })); };
  return el("div", { class: "field slider", style: `--steps: ${steps.length}` },
    el("div", { class: "flex flex-wrap justify-between gap-x-3" }, el("label", { class: "group-label", for: name }, label), el("span", { class: "now", "aria-hidden": "true" })),
    input, el("div", { class: "ticks", "aria-hidden": "true" }, steps.map((text, i) => el("span", { onclick: () => pick(i) }, text))),
    el("p", { class: "problem", id: `${name}-problem` }));
}
// text: מה נבחר, במילים. blocked: אילו צעדים לא זמינים עכשיו. chosen: הצעד המסומן, אם יש
export function showStep(input, { text, blocked, chosen }) {
  const box = input.closest(".slider");
  input.setAttribute("aria-valuetext", text);
  box.querySelector(".now").textContent = text;
  box.querySelectorAll(".ticks > span").forEach((tick, i) => { tick.toggleAttribute("data-blocked", Boolean(blocked[i])); tick.toggleAttribute("data-chosen", i === chosen); });
}

// ריק: undefined. טקסט שאינו מספר: NaN, כדי שלא ייחשב כדילוג.
export function readNumber(form, name) {
  const input = form.elements[name];
  if (input.validity.badInput) return NaN;
  return input.value.trim() === "" ? undefined : Number(input.value);
}

// problems: { שם שדה: הודעה }
export function markProblems(form, problems) {
  for (const p of form.querySelectorAll(".problem")) p.textContent = "";
  for (const input of form.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
  for (const name in problems) {
    form.querySelector(`#${name}-problem`).textContent = problems[name];
    for (const input of form.querySelectorAll(`[name="${name}"]`)) input.setAttribute("aria-invalid", "true");
  }
}
// מחזירה true אם אין שגיאות, ואחרת עוברת לשדה הראשון.
export function showProblems(form, problems) {
  markProblems(form, problems);
  const names = Object.keys(problems);
  if (names.length) form.querySelector(`[name="${names[0]}"]`).focus();
  return names.length === 0;
}

export async function busy(button, action) {
  button.disabled = true;
  try { return await action(); } finally { button.disabled = false; }
}
