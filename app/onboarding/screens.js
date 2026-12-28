// מסכי השאלון: צעד אחד בכל מסך, עם פס התקדמות וחזרה (ONB-01 עד ONB-11).
import { el, icon } from "../ui/dom.js";
import { busy, choice, choices, field, numberField, readNumber, showProblems } from "../ui/form.js";
import { COACHES, coachPhoto } from "../coaches.js";
import { tooYoung } from "../account/screens.js";
import {
  LIMITS, STEPS, canTargetFat, compositionProblem, estimates, goalOptions, inRange, speak, stepsFor, targetProblem,
} from "./flow.js";

const DAYS = [["א", "ראשון"], ["ב", "שני"], ["ג", "שלישי"], ["ד", "רביעי"], ["ה", "חמישי"], ["ו", "שישי"], ["ש", "שבת"]];
const TYPES = [["machines", "פילאטיס מכשירים בסטודיו", "person-simple-tai-chi"], ["home-pilates", "פילאטיס בבית", "house-line"], ["yoga", "יוגה", "flower-lotus"], ["gym", "חדר כושר", "barbell"]];
const SEXES = [["f", "נקבה", "gender-female"], ["m", "זכר", "gender-male"]];
const YES_NO = [["yes", "כן", "check-circle"], ["no", "לא", "x-circle"]];
const PROFESSIONAL = "כדאי להתייעץ עם רופאה או עם איש או אשת מקצוע לפני שמתחילים.";
const TARGET_PROBLEMS = {
  "low-bmi": ["targetWeightKg", "המשקל הזה נמוך מהטווח שנחשב בריא לגובה שלך (BMI מתחת ל-18.5), ולכן אי אפשר לקבוע אותו כיעד. אפשר לבחור משקל אחר, ובשאלות כדאי להתייעץ עם רופאה או דיאטנית."],
  "low-fat": ["targetFatPercent", "אחוז השומן הזה נמוך מהטווח המקובל, ולכן אי אפשר לקבוע אותו כיעד. אפשר לבחור אחוז אחר."],
  contradiction: ["targetMuscleKg", "המספרים האלה לא מסתדרים יחד, כדאי לבדוק אותם."],
};

const picked = (form, name) => form.querySelector(`[name="${name}"]:checked`)?.value;
const pickedAll = (form, name) => [...form.querySelectorAll(`[name="${name}"]:checked`)].map((input) => input.value);
const yesNo = { yes: true, no: false };
const asYesNo = (value) => (value === undefined ? undefined : value ? "yes" : "no");

// קוראת שדות מספר רשות. ערך לא תקין נכנס ל-problems.
function numbers(form, limits) {
  const values = {}, problems = {};
  for (const [name, limit, whole] of limits) {
    if (!form.elements[name]) continue;
    const x = readNumber(form, name), [min, max] = LIMITS[limit];
    if (x !== undefined && !(inRange(limit, x) && (!whole || Number.isInteger(x)))) problems[name] = `צריך מספר${whole ? " שלם" : ""} בין ${min} ל-${max}. אפשר גם להשאיר ריק.`;
    values[name] = x;
  }
  return { values, problems };
}

// לכל צעד: כותרת, תוכן, וקריאה של התשובות. read מחזירה { values, problems }.
const VIEWS = {
  age: {
    title: () => "לפני שמתחילים",
    body: (d) => [
      numberField({ name: "age", icon: "cake", label: "גיל", inputmode: "numeric", step: "1", value: d.age }),
      el("div", { class: "field" },
        el("p", { class: "notice" }, el("strong", {}, "זו הדגמה לימודית. "), "לא להזין פרטים אמיתיים. אפשר להמציא."),
        choice({ name: "acceptedDemo", key: "yes", multiple: true, chosen: d.acceptedDemo, lead: "shield-check", text: "קראתי, ולא אזין פרטים אמיתיים" }),
        el("p", { class: "problem", id: "acceptedDemo-problem" })),
    ],
    read: (form) => {
      const age = readNumber(form, "age"), ok = form.elements.acceptedDemo.checked;
      return {
        tooYoung: Number.isInteger(age) && age >= 0 && age < 18,
        values: { age, acceptedDemo: ok || undefined },
        problems: { ...(!(Number.isInteger(age) && inRange("age", age)) && { age: "צריך להזין גיל בשנים שלמות." }), ...(!ok && { acceptedDemo: "כדי להמשיך צריך לסמן שקראת." }) },
      };
    },
  },
  name: {
    title: () => "נעים להכיר",
    body: (d) => [
      field({ name: "nickname", icon: "user", label: "איך לקרוא לך?", hint: "כינוי, לא שם מלא.", maxlength: "20", autocomplete: "off", value: d.nickname }),
      choices({ name: "address", legend: "לשון הפנייה", hint: "משפיעה רק על הניסוח.", options: SEXES, value: d.address }),
    ],
    read: (form) => ({ values: { nickname: form.elements.nickname.value.trim() || undefined, address: picked(form, "address") } }),
  },
  safety: {
    title: () => "רגע של בטיחות",
    body: (d) => [
      el("div", { class: "card stack" }, el("p", { class: "font-strong" }, "האם לפחות אחד מאלה נכון לגבייך?".replace("לגבייך", speak(d.address)("לגבייך", "לגביך", "לגביך"))),
        el("ul", { class: "list-disc ps-5" }, ["הריון או הנקה", "מצב רפואי שמשפיע על אימונים או על תזונה", "הפרעת אכילה, היום או בעבר"].map((text) => el("li", {}, text)))),
      choices({ name: "safety", legend: "התשובה שלך", options: YES_NO, value: asYesNo(d.noTargets) }),
      el("p", { class: "hint" }, "לא שואלים איזה מהם, ולא שומרים את הסיבה. בתשובה \"כן\" האפליקציה עובדת בלי יעדי משקל וקלוריות."),
      el("p", { class: "notice", "data-when": "safety" }, PROFESSIONAL),
    ],
    read: (form) => {
      const noTargets = yesNo[picked(form, "safety")];
      // בלי יעדים: מה שהוזן קודם על משקל והרכב גוף נמחק גם מהטיוטה
      const cleared = noTargets && Object.fromEntries(["weightKg", "sex", "fatPercent", "muscleKg", "goal", "targetWeightKg", "targetFatPercent", "targetMuscleKg"].map((key) => [key, undefined]));
      return { values: { noTargets, ...cleared }, problems: noTargets === undefined ? { safety: "כדי להמשיך צריך לבחור תשובה." } : {} };
    },
  },
  body: {
    title: (d) => (d.noTargets ? "גובה" : "גובה ומשקל"),
    body: (d) => [
      el("p", {}, d.noTargets ? "משמש רק להצגת הדמות." : "משמש לחישובים ולהצגת הדמות. אפשר להמציא."),
      numberField({ name: "heightCm", icon: "ruler", label: "גובה בס״מ", value: d.heightCm }),
      !d.noTargets && numberField({ name: "weightKg", icon: "scales", label: "משקל בק״ג", value: d.weightKg }),
      !d.noTargets && choices({ name: "sex", legend: "מין לחישוב", hint: "נוסחאות של שומן וקלוריות שונות לנשים ולגברים. לא משפיע על לשון הפנייה.", options: SEXES, value: d.sex }),
    ],
    read: (form, d) => {
      const { values, problems } = numbers(form, [["heightCm", "heightCm"], ["weightKg", "weightKg"]]);
      return { values: { ...values, ...(!d.noTargets && { sex: picked(form, "sex") }) }, problems };
    },
  },
  composition: {
    title: () => "הרכב הגוף",
    body: (d) => {
      const guess = estimates({ ...d, fatPercent: undefined, muscleKg: undefined });
      return [
        el("p", {}, "אם לא ידוע, משאירים ריק."),
        numberField({ name: "fatPercent", icon: "percent", label: "אחוז שומן", value: d.fatPercent, hint: guess.fat === undefined ? undefined : `הערכה לפי מה שהזנת: כ-${guess.fat}%` }),
        numberField({ name: "muscleKg", icon: "barbell", label: "מסת שריר בק״ג (רשות)", value: d.muscleKg, hint: guess.muscle === undefined ? undefined : `הערכה לפי מה שהזנת: כ-${guess.muscle} ק״ג` }),
        guess.fat !== undefined && el("p", { class: "hint" }, "הערכה היא חישוב כללי, ולא מדידה."),
      ];
    },
    read: (form, d) => {
      const { values, problems } = numbers(form, [["fatPercent", "fatPercent"], ["muscleKg", "muscleKg"]]);
      if (!Object.keys(problems).length && compositionProblem({ ...d, ...values })) problems[values.muscleKg === undefined ? "fatPercent" : "muscleKg"] = TARGET_PROBLEMS.contradiction[1];
      return { values, problems };
    },
  },
  goal: {
    title: () => "מה המטרה?",
    body: (d) => [choices({ name: "goal", legend: "המטרה שלי", hideLegend: true, options: goalOptions(d), value: d.goal })],
    read: (form) => ({ values: { goal: picked(form, "goal") } }),
  },
  target: {
    title: () => "לאן רוצים להגיע?",
    body: (d) => [
      // כאן יתחבר האווטאר (AVA-01): "היום" ו"המטרה" זו לצד זו, לפי השדות שלמטה.
      el("div", { id: "avatar-slot", hidden: true }),
      numberField({ name: "targetWeightKg", icon: "target", label: "משקל יעד בק״ג", value: d.targetWeightKg }),
      canTargetFat(d) && numberField({ name: "targetFatPercent", icon: "percent", label: "אחוז שומן (רשות)", value: d.targetFatPercent }),
      canTargetFat(d) && numberField({ name: "targetMuscleKg", icon: "barbell", label: "מסת שריר בק״ג (רשות)", value: d.targetMuscleKg }),
      el("p", { class: "hint" }, "זו שאיפה, לא הבטחה. אפשר לשנות בכל רגע."),
    ],
    read: (form, d) => {
      const { values, problems } = numbers(form, [["targetWeightKg", "weightKg"], ["targetFatPercent", "fatPercent"], ["targetMuscleKg", "muscleKg"]]);
      if (values.targetWeightKg === undefined && (values.targetFatPercent !== undefined || values.targetMuscleKg !== undefined)) problems.targetWeightKg ??= "כדי לקבוע יעד צריך גם משקל.";
      const issue = !Object.keys(problems).length && TARGET_PROBLEMS[targetProblem({ ...d, ...values })];
      if (issue) problems[issue[0] === "targetMuscleKg" && values.targetMuscleKg === undefined ? "targetFatPercent" : issue[0]] = issue[1];
      return { values, problems };
    },
  },
  schedule: {
    title: () => "מתי נוח להתאמן?",
    body: (d) => [
      choices({ name: "days", legend: "ימי אימון", options: DAYS.map((day, i) => [i, ...day]), value: d.days ?? [], multiple: true, pills: true }),
      choices({ name: "activity", legend: "כמה פעילות יש ביום רגיל?", hint: "בלי האימונים.", options: [["low", "רוב היום בישיבה", "armchair"], ["medium", "הולכים ועומדים לא מעט", "person-simple-walk"], ["high", "יום פעיל או עבודה פיזית", "person-simple-run"]], value: d.activity }),
    ],
    read: (form) => ({ values: { days: pickedAll(form, "days").map(Number), activity: picked(form, "activity") } }),
  },
  types: {
    title: () => "אילו אימונים אוהבים?",
    body: (d) => [choices({ name: "workoutTypes", legend: "סוגי אימון", hint: "אפשר לבחור כמה.", options: TYPES, value: d.workoutTypes ?? [], multiple: true })],
    read: (form) => ({ values: { workoutTypes: pickedAll(form, "workoutTypes") } }),
  },
  gym: {
    title: () => "חדר כושר",
    body: (d) => {
      const most = d.days?.length || 7;
      return [
        choices({ name: "gymDays", legend: "כמה ימים בשבוע?", hint: d.days?.length ? `מתוך ${most === 1 ? "יום אחד שנבחר" : `${most} ימים שנבחרו`}.` : undefined, options: Array.from({ length: most }, (_, i) => [i + 1, String(i + 1)]), value: d.gymDays, pills: true }),
        choices({ name: "gymFocus", legend: "מיקוד", options: [["upper", "פלג גוף עליון", "arrow-up"], ["lower", "פלג גוף תחתון", "arrow-down"], ["both", "שילוב", "arrows-down-up"]], value: d.gymFocus }),
      ];
    },
    read: (form) => ({ values: { gymDays: picked(form, "gymDays") && Number(picked(form, "gymDays")), gymFocus: picked(form, "gymFocus") } }),
  },
  pain: {
    title: () => "כאב או מגבלה",
    body: (d) => [
      choices({ name: "pain", legend: "יש כאב, פציעה או מגבלה שמשפיעים על אימון?", options: YES_NO, value: asYesNo(d.pauseLoadChanges) }),
      el("p", { class: "notice", "data-when": "pain" }, `${PROFESSIONAL} בינתיים האפליקציה לא תתאים עומסים לבד. לא שומרים מה הכאב או איפה.`),
    ],
    read: (form) => {
      const pauseLoadChanges = yesNo[picked(form, "pain")];
      return { values: { pauseLoadChanges }, problems: pauseLoadChanges === undefined ? { pain: "כדי להמשיך צריך לבחור תשובה." } : {} };
    },
  },
  coach: {
    title: () => "מי תאמן אותך?",
    body: (d) => [
      el("fieldset", { class: "stack", "aria-describedby": "coach-hint" }, el("legend", { class: "sr-only" }, "המאמנת שלי"),
        Object.entries(COACHES).map(([key, { name, text }]) => choice({ name: "coach", key, chosen: d.coach === key,
          lead: el("img", { src: coachPhoto(key), alt: "", width: "88", height: "102", class: "w-22 h-25.5 rounded-[1.125rem] object-cover object-top" }),
          text: [el("strong", { class: "block text-heading" }, name), el("span", { class: "font-body" }, text)] }))),
      el("p", { class: "hint", id: "coach-hint" }, "אפשר להחליף בכל רגע. התמונות נוצרו ב-AI."),
    ],
    read: (form) => ({ values: { coach: picked(form, "coach") } }),
  },
};

export function step({ name, draft, editing, update, go, back, finish, show, leave }) {
  const steps = stepsFor(draft), at = steps.indexOf(name), view = VIEWS[name], last = at === steps.length - 1;
  const alert = el("p", { class: "alert", role: "alert" });
  const next = el("button", { class: "btn", type: "submit" }, last ? "סיום" : "המשך");
  const canSkip = !STEPS[name].required && !editing;

  async function advance(values) {
    const now = update(values), then = stepsFor(now), place = then.indexOf(name);
    if (place < then.length - 1) return go(then[place + 1]);
    alert.textContent = "";
    try { await busy(next, finish); } catch (error) {
      alert.textContent = error.code === "permission-denied"
        ? "התשובות לא נשמרו, כי אחת מהן לא התקבלה. כדאי לחזור ולבדוק את המספרים."
        : "התשובות לא נשמרו. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב. התשובות עדיין כאן.";
    }
  }

  const form = el("form", { class: "stack fill", method: "post", novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const { values, problems = {}, tooYoung: young } = view.read(form, draft);
    if (young) return show(tooYoung(el("button", { class: "btn-text", type: "button", onclick: leave }, "יציאה")));
    if (showProblems(form, problems)) advance(values);
  } }, ...view.body(draft).filter(Boolean), alert,
  el("div", { class: "actions" }, next,
    canSkip && el("button", { class: "btn-text", type: "button", onclick: () => {
      form.reset();
      const blank = Object.fromEntries(Object.keys(view.read(form, draft).values).map((key) => [key, undefined]));
      advance(blank);
    } }, "דילוג")));

  // הסבר שמופיע רק אחרי תשובה חיובית
  const reveal = () => { for (const p of form.querySelectorAll("[data-when]")) p.hidden = picked(form, p.dataset.when) !== "yes"; };
  form.addEventListener("change", reveal);
  reveal();

  return el("main", { class: "page" },
    el("div", { class: "topbar min-h-12" },
      at > 0 || editing ? el("button", { class: "btn-round -ms-3", type: "button", "aria-label": at > 0 ? "חזרה לשאלה הקודמת" : "חזרה להגדרות", onclick: () => (at > 0 ? back(steps[at - 1]) : leave()) }, icon("arrow-right")) : el("span", { class: "size-12" }),
      el("p", { class: "hint", id: "step-count" }, `שלב ${at + 1} מתוך ${steps.length}`)),
    el("div", { class: "steps", role: "progressbar", "aria-label": "התקדמות בשאלון", "aria-valuemin": "0", "aria-valuemax": steps.length, "aria-valuenow": at + 1, "aria-valuetext": `שלב ${at + 1} מתוך ${steps.length}` },
      el("span", { style: `width: ${((at + 1) / steps.length) * 100}%` })),
    el("h1", { tabindex: "-1" }, view.title(draft)), form);
}
