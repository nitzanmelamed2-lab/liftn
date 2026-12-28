// שדות טופס עם תווית, הסבר ושגיאה שמחוברים לשדה גם בקורא מסך.
import { el } from "./dom.js";

export function field({ name, label, hint, value, ltr, ...props }) {
  const problem = el("p", { class: "problem", id: `${name}-problem` });
  const described = [hint && `${name}-hint`, `${name}-problem`].filter(Boolean).join(" ");
  const input = el("input", { class: "input", id: name, name, "aria-describedby": described, dir: ltr && "ltr", ...props });
  if (value !== undefined && value !== null) input.value = value;
  return el("div", { class: "field" },
    el("label", { for: name }, label), hint && el("p", { class: "hint", id: `${name}-hint` }, hint), input, problem);
}

export const numberField = (props) => field({ type: "number", inputmode: "decimal", step: "any", autocomplete: "off", ...props });

// options: [[ערך, טקסט]]. value: ערך אחד, או מערך בבחירה מרובה. שום דבר לא מסומן מראש.
export function choices({ name, legend, hint, options, value, multiple, className = "choices", hideLegend }) {
  const chosen = [value].flat().map(String);
  return el("fieldset", { class: "field", "aria-describedby": `${hint ? `${name}-hint ` : ""}${name}-problem` },
    el("legend", { class: hideLegend ? "sr-only" : "group-label mb-2" }, legend),
    hint && el("p", { class: "hint mb-1", id: `${name}-hint` }, hint),
    el("div", { class: className }, options.map(([key, text]) => el("label", { class: "choice" },
      el("input", { type: multiple ? "checkbox" : "radio", name, value: key, checked: chosen.includes(String(key)) }), el("span", {}, text)))),
    el("p", { class: "problem", id: `${name}-problem` }));
}

// ריק: undefined. טקסט שאינו מספר: NaN, כדי שלא ייחשב כדילוג.
export function readNumber(form, name) {
  const input = form.elements[name];
  if (input.validity.badInput) return NaN;
  return input.value.trim() === "" ? undefined : Number(input.value);
}

// problems: { שם שדה: הודעה }. מחזירה true אם אין שגיאות, ואחרת עוברת לשדה הראשון.
export function showProblems(form, problems) {
  for (const p of form.querySelectorAll(".problem")) p.textContent = "";
  for (const input of form.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
  const names = Object.keys(problems);
  for (const name of names) {
    form.querySelector(`#${name}-problem`).textContent = problems[name];
    for (const input of form.querySelectorAll(`[name="${name}"]`)) input.setAttribute("aria-invalid", "true");
  }
  if (names.length) form.querySelector(`[name="${names[0]}"]`).focus();
  return names.length === 0;
}

export async function busy(button, action) {
  button.disabled = true;
  try { return await action(); } finally { button.disabled = false; }
}
