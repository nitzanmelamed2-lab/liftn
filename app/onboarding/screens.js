// מסכי השאלון: צעד אחד בכל מסך, עם פס התקדמות וחזרה (ONB-01 עד ONB-11).
import { el, icon } from "../ui/dom.js";
import { busy, choice, choices, field, markProblems, numberField, readNumber, showProblems, showStep, stepField } from "../ui/form.js";
import { COACHES, coachPhoto } from "../coaches.js";
import { tooYoung } from "../account/screens.js";
import { ISSUES, LOOK, createViewer, describe, disclaimer } from "../avatar/viewer.js";
import {
  LIMITS, STEPS, WEIGHT_GOALS, avatarBodies, canTargetFat, canUseSteps, compositionProblem, estimates, goalOptions, goalsWithoutTargets, inRange, keepRange, speak, stepIssue, stepsFor, targetProblem,
} from "./flow.js";
import { MUSCLE_STEPS, TONE_STEPS } from "./body-steps.js";
import { MIN_GOAL_FAT, estimateMuscle } from "../avatar/body.js";

const DAYS = [["א", "ראשון"], ["ב", "שני"], ["ג", "שלישי"], ["ד", "רביעי"], ["ה", "חמישי"], ["ו", "שישי"], ["ש", "שבת"]];
const TYPES = [["machines", "פילאטיס מכשירים בסטודיו", "person-simple-tai-chi"], ["home-pilates", "פילאטיס בבית", "house-line"], ["yoga", "יוגה", "flower-lotus"], ["gym", "חדר כושר", "barbell"]];
const SEXES = [["f", "נקבה", "gender-female"], ["m", "זכר", "gender-male"]];
const YES_NO = [["yes", "כן", "check-circle"], ["no", "לא", "x-circle"]];
const PROFESSIONAL = "כדאי להתייעץ עם רופאה או עם איש או אשת מקצוע לפני שמתחילים.";
const PROBLEM_FIELD = { "low-bmi": "targetWeightKg", "low-fat": "targetFatPercent", contradiction: "targetMuscleKg" };
const CHANGE = "אפשר לשנות את משקל היעד, או לחזור ולשנות את המטרה.";
// משקל יעד שלא מתאים למטרת המשקל שנבחרה (ONB-05, ONB-06)
const CONFLICTS = {
  "not-loss": (d) => `נבחרה ירידה במשקל, אבל משקל היעד לא נמוך מהמשקל היום (${d.weightKg} ק״ג). ${CHANGE}`,
  "not-gain": (d) => `נבחרה עלייה במשקל, אבל משקל היעד לא גבוה מהמשקל היום (${d.weightKg} ק״ג). ${CHANGE}`,
  "not-keep": (d) => `נבחרה שמירה על המשקל, אבל משקל היעד רחוק מהמשקל היום (${d.weightKg} ק״ג). לשמירה מתאים יעד בין ${keepRange(d.weightKg).join(" ל-")} ק״ג. ${CHANGE}`,
};

// למה אין דמות. בכל מקרה אפשר לקבוע יעד במספרים ולהמשיך
const NO_FIGURE = {
  male: "דמות של גבר עוד לא נבנתה. בינתיים היעד מוצג במספרים.",
  details: "כדי לראות את הדמויות צריך גם משקל ומין לחישוב. אפשר לחזור ולהוסיף, או להמשיך בלי הדמויות.",
  fat: "כדי לראות את הדמויות צריך גם אחוז שומן. אפשר לחזור ולהוסיף, או להמשיך בלי הדמויות.",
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

const TARGET_FIELDS = [["targetWeightKg", "weightKg"], ["targetFatPercent", "fatPercent"], ["targetMuscleKg", "muscleKg"]];
function targetIssue(d) {
  const issue = targetProblem(d);
  if (!issue) return {};
  if (issue === "steps") return { [d.muscleStep ? "muscleStep" : "toneStep"]: "השילוב הזה לא זמין. אפשר לבחור צעד אחר או משקל יעד אחר." };
  if (CONFLICTS[issue]) return { targetWeightKg: CONFLICTS[issue](d) };
  const name = PROBLEM_FIELD[issue];
  return { [name === "targetMuscleKg" && d.targetMuscleKg === undefined ? "targetFatPercent" : name]: ISSUES[issue] };
}

// ONB-06: שני המחוונים. בלי data-on קובעים המספרים שהוזנו, ואם אין כאלה, ההערכה הרגילה
const sliders = (form) => [form.elements.muscleStep, form.elements.toneStep];
const readSteps = (form) => {
  const [muscle, tone] = sliders(form);
  return muscle ? { muscleStep: muscle.dataset.on ? Number(muscle.value) : undefined, toneStep: muscle.dataset.on ? Number(tone.value) : undefined } : {};
};
function readTarget(form) {
  const { values, problems } = numbers(form, TARGET_FIELDS), steps = readSteps(form);
  // המחוונים קובעים: מה שנשאר בשדות המספרים לא נבדק ולא עוצר
  if (steps.muscleStep !== undefined) for (const key of ["targetFatPercent", "targetMuscleKg"]) if (problems[key]) { delete problems[key]; values[key] = undefined; }
  return { values: { ...values, ...steps }, problems };
}
const WHY = {
  fat: `אחוז השומן היה יורד מתחת ל-${MIN_GOAL_FAT}%, הגבול שלנו לטווח בריא.`,
  lean: "זה יותר שריר ממה שסביר במשקל הזה.",
  loss: "בירידה כזאת במשקל קשה לשמור על השריר ולבנות עוד.",
};
const atWeight = (d) => d.targetWeightKg === undefined ? "במשקל של היום" : `במשקל יעד ${d.targetWeightKg} ק״ג`;
const stepNames = ({ muscleStep, toneStep }) => [muscleStep && `שרירים "${MUSCLE_STEPS[muscleStep]}"`, toneStep && `חיטוב "${TONE_STEPS[toneStep]}"`].filter(Boolean).join(" עם ");
// הצעד הזמין הקרוב, שקטן מזה שלא זמין. קודם באותו מחוון, ואם אין בו, במחוון השני
function smallerStep(d, name) {
  for (const key of [name, name === "muscleStep" ? "toneStep" : "muscleStep"])
    for (let i = d[key] - 1; i >= 0; i--) if (!stepIssue({ ...d, [key]: i })) return { ...d, [key]: i };
}
const FAR_KG = 3;                                                 // מעל המרחק הזה מציעים קודם צעד קטן יותר, ורק אחר כך משקל אחר
const whyBlocked = (d, { problem, weight }, step) => step
  ? `${stepNames(d)}: לא זמין ${atWeight(d)}. ${WHY[problem]} הצעד הקרוב שמתאים: ${stepNames(step) || `"${MUSCLE_STEPS[0]}"`}.${weight ? ` אפשר גם לבחור משקל יעד של ${weight} ק״ג.` : ""}`
  :  `${stepNames(d)}: לא זמין ${atWeight(d)}. ${WHY[problem]} אפשר לבחור צעד קטן יותר${weight ? `, או משקל יעד של ${weight} ק״ג` : ""}.`;

// מחברת את המחוונים לטופס. changed נקראת אחרי כל שינוי. מחזירה פונקציה שמציירת את המצב
function wireSteps(form, d, changed) {
  const [muscle, tone] = sliders(form), both = [muscle, tone], last = new Map(both.map((x) => [x, Number(x.value)]));
  const result = form.querySelector("#steps-result");
  // לכל מחוון הסבר משלו, מיד מתחתיו, כדי שיראו אותו גם בטלפון
  const notes = new Map(both.map((input) => {
    const text = el("p", { role: "status" }), actions = [0, 1].map(() => el("button", { class: "btn-text -ms-3 block", type: "button", hidden: true }));
    const box = el("div", { class: "steps-note" }, text, ...actions);
    input.closest(".slider").append(box);
    return [input, { box, text, actions }];
  }));
  let refused;                                                     // צעד שניסו ולא זמין
  const weight = () => { const { values, problems } = numbers(form, TARGET_FIELDS.slice(0, 1)); return problems.targetWeightKg ? undefined : values.targetWeightKg; };
  const at = (m, t) => ({ ...d, targetWeightKg: weight(), muscleStep: m, toneStep: t });
  const typed = () => ["targetFatPercent", "targetMuscleKg"].some((name) => form.elements[name].value !== "");
  const say = (where, message, ...buttons) => notes.forEach(({ box, text, actions }, input) => {   // buttons: [כיתוב, פעולה]
    const mine = input === where, words = mine ? message : "";
    if (text.textContent !== words) text.textContent = words;      // רק שינוי מוקרא
    box.classList.toggle("notice", Boolean(words));
    actions.forEach((action, i) => { const [label, onclick] = (mine && buttons[i]) || []; action.hidden = !label; action.textContent = label ?? ""; action.onclick = onclick ?? null; });
  });
  for (const input of both) input.addEventListener("input", () => {
    const issue = (x) => stepIssue(input === muscle ? at(x, Number(tone.value)) : at(Number(muscle.value), x));
    const wanted = Number(input.value);
    muscle.dataset.on = "1"; refused = undefined;
    if (issue(wanted)) {
      refused = { ...at(Number(muscle.value), Number(tone.value)), input };
      let best = wanted;
      while (best > 0 && issue(best)) best--;
      input.value = issue(best) ? Math.min(last.get(input), wanted) : best;
    }
    last.set(input, Number(input.value));
    changed();
  });
  const back = () => { delete muscle.dataset.on; for (const x of both) { x.value = 0; last.set(x, 0); } refused = undefined; };
  form.addEventListener("input", (event) => {
    if (event.target.name === "targetWeightKg") refused = undefined;
    if (["targetFatPercent", "targetMuscleKg"].includes(event.target.name)) back();
  }, true);

  return (next, goal, health) => {
    const on = Boolean(muscle.dataset.on), own = !on && typed(), m = Number(muscle.value), t = Number(tone.value);
    const blocked = (steps, make) => steps.map((_, i) => Boolean(stepIssue(make(i))));
    showStep(muscle, { text: own ? "לפי המספרים שלך" : MUSCLE_STEPS[m], chosen: own ? -1 : m, blocked: blocked(MUSCLE_STEPS, (i) => at(i, t)) });
    showStep(tone, { text: own ? "לפי המספרים שלך" : TONE_STEPS[t], chosen: own ? -1 : t, blocked: blocked(TONE_STEPS, (i) => at(m, i)) });
    const now = stepIssue(next);
    result.textContent = !goal || now || health ? "" : own
      ? `לפי המספרים שלך: ${[next.targetFatPercent !== undefined && `${next.targetFatPercent}% שומן`, next.targetMuscleKg !== undefined && `${next.targetMuscleKg} ק״ג שריר`].filter(Boolean).join(", ")}.`
      : `משוער: כ-${Math.round(goal.fat)}% שומן, כ-${Math.round(goal.muscle ?? estimateMuscle(goal))} ק״ג שריר${goal.guess.includes("weight") ? ", במשקל של היום" : ""}.`;
    const wish = refused ?? (now && { ...next, input: m ? muscle : tone }), issue = wish && stepIssue(wish);
    if (health) return say(muscle, next.targetWeightKg === undefined ? ISSUES[health] : "");   // כשיש משקל יעד, ההסבר ליד השדה שלו
    if (issue) {
      const far = !issue.weight || Math.abs(issue.weight - (wish.targetWeightKg ?? d.weightKg)) > FAR_KG, step = far ? smallerStep(wish, wish.input.name) : undefined;
      const choose = (steps, message) => {
        muscle.value = steps.muscleStep; tone.value = steps.toneStep;
        for (const x of both) last.set(x, Number(x.value));
        refused = undefined; wish.input.focus(); changed(); say(wish.input, message);
      };
      const lighter = step && [`לבחור ${stepNames(step) || `"${MUSCLE_STEPS[0]}"`}`, () => choose(step, `נבחר ${stepNames(step) || `"${MUSCLE_STEPS[0]}"`}. משקל היעד לא השתנה.`)];
      const other = issue.weight && [`לשנות את משקל היעד ל-${issue.weight} ק״ג`, () => { form.elements.targetWeightKg.value = issue.weight; choose(wish, `משקל היעד עכשיו ${issue.weight} ק״ג.`); }];
      return say(wish.input, whyBlocked(wish, issue, step), ...[lighter, other].filter(Boolean));
    }
    if (on && typed()) return say(tone, "עכשיו קובעים המחוונים, ולא המספרים שהזנת.", ["לחזור למספרים שלי", () => { back(); muscle.focus(); changed(); }]);
    say(muscle, "");
  };
}

// שגיאה בשדה שנמצא בחלק הסגור: פותחים אותו, כדי שיראו אותה
function openNumbers(form, problems) {
  if (problems.targetFatPercent || problems.targetMuscleKg) form.querySelector("#own-numbers").open = true;
}

// לכל צעד: כותרת, תוכן, וקריאה של התשובות. ready רצה אחרי שהטופס נבנה. read מחזירה { values, problems }.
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
    read: (form, d) => {
      const noTargets = yesNo[picked(form, "safety")];
      // בלי יעדים: מה שהוזן קודם על משקל והרכב גוף נמחק גם מהטיוטה
      const cleared = noTargets && Object.fromEntries(["weightKg", "sex", "fatPercent", "muscleKg", "targetWeightKg", "targetFatPercent", "targetMuscleKg", "muscleStep", "toneStep"].map((key) => [key, undefined]));
      return { values: { noTargets, ...cleared, ...(noTargets && { goals: goalsWithoutTargets(d.goals) }) }, problems: noTargets === undefined ? { safety: "כדי להמשיך צריך לבחור תשובה." } : {} };
    },
  },
  body: {
    title: (d) => (d.noTargets ? "גובה" : "גובה ומשקל"),
    body: (d) => [
      el("p", {}, d.noTargets ? "לא משמש לחישוב יעדים. אפשר לדלג." : "משמש לחישובים ולהצגת הדמות. אפשר להמציא."),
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
        el("p", {}, "לא חייבים לדעת את המספרים. אפשר לדלג, או להשאיר ריק. ", el("strong", {}, guess.fat === undefined ? "כדי שהאפליקציה תעריך לבד, צריך גם גובה, משקל ומין לחישוב." : "האפליקציה תעריך לבד.")),
        numberField({ name: "fatPercent", icon: "percent", label: "אחוז שומן (רשות)", value: d.fatPercent, hint: guess.fat === undefined ? undefined : `הערכה לפי מה שהזנת: כ-${guess.fat}%` }),
        numberField({ name: "muscleKg", icon: "barbell", label: "מסת שריר בק״ג (רשות)", value: d.muscleKg, hint: guess.muscle === undefined ? undefined : `הערכה לפי מה שהזנת: כ-${guess.muscle} ק״ג` }),
        guess.fat !== undefined && el("p", { class: "hint" }, "הערכה היא חישוב כללי, ולא מדידה."),
      ];
    },
    read: (form, d) => {
      const { values, problems } = numbers(form, [["fatPercent", "fatPercent"], ["muscleKg", "muscleKg"]]);
      if (!Object.keys(problems).length && compositionProblem({ ...d, ...values })) problems[values.muscleKg === undefined ? "fatPercent" : "muscleKg"] = ISSUES.contradiction;
      return { values, problems };
    },
  },
  goal: {
    title: () => "מה המטרות?",
    body: (d) => [choices({
      name: "goals", legend: "המטרות שלי", hideLegend: true, options: goalOptions(d), value: d.goals ?? [], multiple: true, onlyOne: WEIGHT_GOALS,
      hint: d.noTargets ? "אפשר לבחור כמה." : "אפשר לבחור כמה. מבין שלוש מטרות המשקל, בוחרים אחת.",
    })],
    read: (form) => ({ values: { goals: pickedAll(form, "goals") } }),
  },
  target: {
    title: () => "לאן רוצים להגיע?",
    body: (d) => [
      el("div", { id: "figures" }),
      numberField({ name: "targetWeightKg", icon: "target", label: "משקל יעד בק״ג", value: d.targetWeightKg }),
      ...(canUseSteps(d) ? [
        stepField({ name: "muscleStep", label: "שרירים", steps: MUSCLE_STEPS, value: d.muscleStep }),
        stepField({ name: "toneStep", label: "חיטוב", steps: TONE_STEPS, value: d.toneStep }),
        el("p", { class: "hint", id: "steps-result" }),
      ] : []),
      canTargetFat(d) && el("details", { id: "own-numbers" }, el("summary", {}, `${speak(d.address)("אני יודעת", "אני יודע", "אני יודעת")} את המספרים`),
        el("div", { class: "stack pb-2" },
          numberField({ name: "targetFatPercent", icon: "percent", label: "אחוז שומן (רשות)", value: d.targetFatPercent }),
          numberField({ name: "targetMuscleKg", icon: "barbell", label: "מסת שריר בק״ג (רשות)", value: d.targetMuscleKg }))),
      el("p", { class: "hint" }, "זו שאיפה, לא הבטחה. אפשר לשנות בכל רגע."),
      el("div", { class: "stack", id: "figures-more" }),
    ],
    // ONB-06, AVA-01: הדמויות משתנות עם ההקלדה. מספר שעוד לא הושלם לא משנה כלום
    ready: (form, d) => {
      const slot = form.querySelector("#figures"), { none } = avatarBodies(d);
      let show;
      if (none) {
        const numbersOnly = el("div", { class: "stack" });
        slot.append(el("div", { class: "card stack" }, el("p", {}, NO_FIGURE[none]), numbersOnly, disclaimer()));
        let goal;
        show = (bodies) => { if (!bodies.issue) goal = bodies.goal; numbersOnly.replaceChildren(describe("today", bodies.today), ...(goal ? [describe("goal", goal)] : [])); };
      } else {
        const viewer = createViewer({ look: { ...(d.hair && { hair: d.hair }), ...(d.skin && { skin: d.skin }) } });
        slot.append(viewer.root); slot.classList.add("pinned");
        form.querySelector("#figures-more").append(viewer.turning, viewer.lookFields, el("details", {}, el("summary", {}, "תיאור הדמויות בטקסט"), viewer.description));
        show = viewer.show;
      }
      let drawSteps;
      const update = () => {
        const { values, problems } = readTarget(form), next = { ...d, ...values };
        if (Object.keys(problems).length) return;
        const issue = targetIssue(next), bodies = avatarBodies(next);
        markProblems(form, bodies.issue === "steps" ? {} : issue);   // לצעד לא זמין יש הסבר ליד המחוונים
        openNumbers(form, issue);
        show(bodies);
        drawSteps?.(next, bodies.goal, bodies.issue !== "steps" && bodies.issue);
      };
      if (canUseSteps(d)) {
        if (d.muscleStep !== undefined) form.elements.muscleStep.dataset.on = "1";
        drawSteps = wireSteps(form, d, update);
      }
      form.addEventListener("input", (event) => { if (event.target.type === "number") update(); });
      update();
    },
    read: (form, d) => {
      const { values, problems } = readTarget(form);
      if (values.targetWeightKg === undefined && (values.muscleStep === undefined ? values.targetFatPercent !== undefined || values.targetMuscleKg !== undefined : values.muscleStep || values.toneStep)) problems.targetWeightKg ??= "כדי לקבוע יעד צריך גם משקל.";
      if (!Object.keys(problems).length) Object.assign(problems, targetIssue({ ...d, ...values }));
      openNumbers(form, problems);
      // נשמר רק מראה שנבחר, ולא ברירת המחדל (AVA-03)
      for (const [name, usual] of Object.entries(LOOK)) if (form.elements[name]) values[name] = form.elements[name].value === usual ? undefined : form.elements[name].value;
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
  view.ready?.(form, draft);

  return el("main", { class: "page" },
    el("div", { class: "topbar min-h-12" },
      at > 0 || editing ? el("button", { class: "btn-round -ms-3", type: "button", "aria-label": at > 0 ? "חזרה לשאלה הקודמת" : "חזרה להגדרות", onclick: () => (at > 0 ? back(steps[at - 1]) : leave()) }, icon("arrow-right")) : el("span", { class: "size-12" }),
      el("p", { class: "hint", id: "step-count" }, `שלב ${at + 1} מתוך ${steps.length}`)),
    el("div", { class: "steps", role: "progressbar", "aria-label": "התקדמות בשאלון", "aria-valuemin": "0", "aria-valuemax": steps.length, "aria-valuenow": at + 1, "aria-valuetext": `שלב ${at + 1} מתוך ${steps.length}` },
      el("span", { style: `width: ${((at + 1) / steps.length) * 100}%` })),
    el("h1", { tabindex: "-1" }, view.title(draft)), form);
}
