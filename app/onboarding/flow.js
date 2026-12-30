// ההיגיון של השאלון, בלי מסך ובלי רשת: אילו צעדים, מה תקין ומה נשמר (ONB-01 עד ONB-11).
import { MIN_BMI, bmi, checkGoal, checkToday, estimateMuscle, weightAllowed } from "../avatar/body.js";
import { AXES, asToday, looksTyped, stepBody, suggestWeight, tenth } from "./body-steps.js";

export const LIMITS = { age: [18, 120], heightCm: [120, 230], weightKg: [30, 300], fatPercent: [3, 70], muscleKg: [5, 150] };
export const inRange = (name, x) => x >= LIMITS[name][0] && x <= LIMITS[name][1];

// שקילה שרחוקה מהקודמת ביותר מ-10%, לכל כיוון: שואלים אם המספר נכון. זו בדיקה של הקלדה, ולא של בריאות
export const farWeight = (before, now) => before !== undefined && Math.abs(now - before) > before * 0.1 + 1e-9;

export const GOALS = [
  ["loss", "ירידה במשקל", "trend-down"], ["keep", "שמירה על המשקל", "equals"], ["gain", "עלייה במשקל", "trend-up"],
  ["strength", "כוח", "barbell"], ["habit", "התמדה", "calendar-check"],
];
const GOALS_WITHOUT_TARGETS = ["strength", "habit"];
// ONB-05: מבין אלה אפשר לבחור אחת לכל היותר
export const WEIGHT_GOALS = ["loss", "keep", "gain"];
// חשבון או טיוטה מלפני הבחירה המרובה: goal אחד נקרא כרשימה עם ערך אחד
export function withGoals({ goal, ...rest }) {
  return rest.goals === undefined && goal !== undefined ? { ...rest, goals: [goal] } : rest;
}
export const goalsWithoutTargets = (goals) => goals?.filter((key) => GOALS_WITHOUT_TARGETS.includes(key));
// SAF-02: בלי יעדים לא מוצעת אף מטרה שקשורה למשקל
export const goalOptions = (draft) => GOALS.filter(([key]) => !draft.noTargets || GOALS_WITHOUT_TARGETS.includes(key));

export const STEPS = {
  age: { show: (d) => !d.ageFromSignup, required: ["age", "acceptedDemo"] },
  name: {},
  safety: { required: ["noTargets"] },
  body: {},
  composition: { show: (d) => !d.noTargets },
  goal: {},
  // בלי גובה אי אפשר לבדוק שהיעד בטווח בריא, ולכן לא שואלים
  target: { show: (d) => !d.noTargets && d.heightCm !== undefined },
  schedule: {},
  types: {},
  gym: { show: (d) => Boolean(d.workoutTypes?.includes("gym")) },
  pain: { required: ["pauseLoadChanges"] },
  coach: {},
};
export const stepsFor = (draft) => Object.keys(STEPS).filter((name) => STEPS[name].show?.(draft) ?? true);

const missing = (draft, name) => (STEPS[name].required ?? []).some((key) => draft[key] === undefined);
// הצעד שבו מותר להיות: לא קופצים מעל גיל ושאלות הבטיחות, גם לא דרך הכתובת.
export function allowedStep(draft, wanted) {
  const steps = stepsFor(draft), at = steps.indexOf(wanted);
  if (at === -1) return steps[0];
  return steps.slice(0, at).find((name) => missing(draft, name)) ?? wanted;
}

// אחוז שומן משוער: Deurenberg 1991, למבוגרים [לאימות]. בלי מין לחישוב אין הערכה.
export function estimateFat({ heightCm, weightKg, age, sex }) {
  if (!heightCm || !weightKg || !age || !sex) return undefined;
  const fat = 1.2 * bmi({ height: heightCm, weight: weightKg }) + 0.23 * age - 10.8 * (sex === "m" ? 1 : 0) - 5.4;
  return fat >= 5 && fat <= 60 ? Math.round(fat) : undefined;
}
export function estimates(draft) {
  const fat = draft.fatPercent ?? estimateFat(draft);
  const muscle = draft.muscleKg ?? (fat !== undefined && draft.weightKg ? Math.round(estimateMuscle({ weight: draft.weightKg, fat })) : undefined);
  return { fat, muscle };
}
// הגבול של מסה רזה לגובה נקבע לפי נתונים של נשים, ולכן הגובה נבדק רק כשהמין לחישוב הוא נקבה [לאימות]
export const compositionProblem = ({ weightKg, fatPercent, muscleKg, heightCm, sex }) =>
  (weightKg && fatPercent !== undefined ? checkToday({ weight: weightKg, fat: fatPercent, muscle: muscleKg, height: sex === "f" ? heightCm : undefined }) : null);

// AVA-05. מינימום השומן נבדק לנשים בלבד [לאימות], ולכן יעד שומן ושריר זמין רק להן.
export const canTargetFat = (draft) => draft.sex === "f";
export function targetProblem(d) {
  const draft = resolved(d), weight = draft.targetWeightKg;
  if (weight === undefined) return null;
  return healthProblem(draft, weight) ?? goalConflict(draft) ?? (stepProblem(d) && "steps");
}
// מה שהוזן על היום. לפיו נקבע הגבול של מי שכבר מתחתיו
export const measured = (d) => ({ height: d.heightCm, weight: d.weightKg, fat: d.fatPercent });
function healthProblem(draft, weight) {
  if (!canTargetFat(draft)) return weightAllowed({ height: draft.heightCm, weight }, measured(draft)) ? null : "low-bmi";
  return checkGoal({ height: draft.heightCm, weight, fat: draft.targetFatPercent, muscle: draft.targetMuscleKg }, measured(draft));
}

// ONB-06: בחירה לפי מראה. muscleStep ו-toneStep קיימים = המחוונים קובעים, ולא המספרים שהוזנו.
const todayOf = (d) => ({ height: d.heightCm, weight: d.weightKg, fat: estimates(d).fat, measuredFat: d.fatPercent, muscle: d.muscleKg });
export const canUseSteps = (d) => !d.noTargets && canTargetFat(d) && Boolean(d.heightCm && d.weightKg) && estimates(d).fat !== undefined;
const bySteps = (d) => d.muscleStep !== undefined && canUseSteps(d);
// בלי משקל יעד מחשבים לפי המשקל של היום, כדי שהדמות תשתנה מיד
const bodyOf = (d, muscle = d.muscleStep, tone = d.toneStep) => stepBody(todayOf(d), d.targetWeightKg ?? d.weightKg, muscle, tone);
// למה הבחירה לא זמינה במשקל הזה. null = הכול בסדר
export const stepProblem = (d) => (bySteps(d) ? bodyOf(d).problem : null);
// הסיבה, ומשקל יעד שבו הבחירה כן אפשרית
export function stepIssue(d) {
  const problem = stepProblem(d);
  const fits = (targetWeightKg) => weightAllowed({ height: d.heightCm, weight: targetWeightKg }, measured(d)) && !goalConflict({ ...d, targetWeightKg });
  return problem && { problem, weight: suggestWeight(todayOf(d), d.targetWeightKg ?? d.weightKg, d.muscleStep, d.toneStep, fits) };
}
// הבחירה הזמינה הקרובה: שני המחוונים יורדים יחד, באותו יחס
export function nearestSteps(d) {
  for (let k = 100; k > 0; k--) {
    const steps = { muscleStep: tenth(d.muscleStep * k / 100), toneStep: tenth(d.toneStep * k / 100) };
    if (!stepProblem({ ...d, ...steps })) return steps;
  }
  return { muscleStep: 0, toneStep: 0 };
}
// הטיוטה, כשהמחוונים מתורגמים למספרים. שניהם על "כמו היום": אין מספרים, וההערכה הרגילה חלה.
export function resolved(d) {
  if (!bySteps(d)) return d;
  const body = d.muscleStep || d.toneStep ? bodyOf(d) : {};
  // בחירה לא זמינה לא הופכת למספרים, ולכן גם לא יכולה להישמר
  return { ...d, targetFatPercent: body.problem ? undefined : body.fat, targetMuscleKg: body.problem ? undefined : body.muscle };
}
// מספרים שמורים שבאו מהמחוונים חוזרים למחוונים. מספר שלם או חצי הוא מספר שהוזן, ונשאר מספר.
// כמה מקומות קרובים נותנים אותם מספרים. מעדיפים את זה שבו רק מחוון אחד זז, ואחריו ערך עגול.
function toSteps(d) {
  if (!canUseSteps(d) || d.targetFatPercent === undefined || d.targetMuscleKg === undefined || d.targetWeightKg === undefined || looksTyped(d.targetFatPercent)) return d;
  let best, least = Infinity;
  for (let m = 0; m <= AXES.muscleStep.max * 10; m++) for (let t = 0; t <= AXES.toneStep.max * 10; t++) {
    const cost = (m && t ? 4 : 0) + (m % 10 ? 1 : 0) + (t % 5 ? 1 : 0);
    if (cost >= least || (!m && !t)) continue;
    const body = bodyOf(d, m / 10, t / 10);
    if (!body.problem && body.fat === d.targetFatPercent && body.muscle === d.targetMuscleKg) { best = { muscleStep: m / 10, toneStep: t / 10 }; least = cost; }
  }
  return best ? { ...d, ...best, targetFatPercent: undefined, targetMuscleKg: undefined } : d;
}

// AVA-01: המספרים של שתי הדמויות. none: למה אין דמות. guess: ערכים שחושבו ולא הוזנו.
export function avatarBodies(draft) {
  if (draft.noTargets) return { none: "no-targets" };
  const d = resolved(draft), known = estimates(d), height = d.heightCm;
  const early = d.targetWeightKg === undefined && bySteps(d) && Boolean(d.muscleStep || d.toneStep);
  const weight = early ? d.weightKg : d.targetWeightKg;
  const guess = (fat, muscle) => [fat === undefined && "fat", muscle === undefined && "muscle"].filter(Boolean);
  const today = { height, weight: d.weightKg, fat: known.fat, muscle: d.muscleKg, guess: guess(d.fatPercent, d.muscleKg) };
  const none = d.sex === "m" ? "male" : d.sex !== "f" || !d.weightKg ? "details" : known.fat === undefined ? "fat" : undefined;
  if (weight === undefined) return { none, today };
  const issue = targetProblem(early ? { ...draft, goals: [], targetWeightKg: weight } : draft);
  if (none) return { none, today, issue, goal: { height, weight, ...(canTargetFat(d) && { fat: d.targetFatPercent, muscle: d.targetMuscleKg }) } };
  const usual = asToday(todayOf(d), weight, d.targetFatPercent);
  const steps = bySteps(d);
  return { today, issue, goal: {
    height, weight, fat: d.targetFatPercent ?? usual.fat, muscle: d.targetMuscleKg ?? usual.muscle,
    guess: [early && "weight", ...(steps ? ["fat", "muscle"] : guess(d.targetFatPercent, d.targetMuscleKg))].filter(Boolean),
  } };
}

// שמירה: עד 3% לכל כיוון, מעוגל פנימה לעשירית [לאימות]
export const keepRange = (weight) => [Math.ceil(weight * 9.7 - 1e-6) / 10, Math.floor(weight * 10.3 + 1e-6) / 10];
// משקל היעד צריך להתאים למטרת המשקל. בלי משקל נוכחי אין מול מה לבדוק.
export function goalConflict({ goals = [], heightCm, weightKg, targetWeightKg }) {
  if (weightKg === undefined || targetWeightKg === undefined) return null;
  const [low, high] = keepRange(weightKg);
  // מתחת לגבול ירידה נוספת חסומה, ולכן גם מי שבחרה "ירידה" יכולה לשמור או לעלות
  const stay = bmi({ height: heightCm, weight: weightKg }) < MIN_BMI;
  if (goals.includes("loss") && !stay && targetWeightKg >= weightKg) return "not-loss";
  if (goals.includes("gain") && targetWeightKg <= weightKg) return "not-gain";
  if (goals.includes("keep") && (targetWeightKg < low || targetWeightKg > high)) return "not-keep";
  return null;
}

const clean = (object) => Object.fromEntries(Object.entries(object).filter(([, x]) => x !== undefined && x !== "" && !(Array.isArray(x) && !x.length)));

// מה נשמר. ב"ללא יעדים" לא נשמרים משקל, הרכב גוף או יעד, גם אם הוזנו לפני כן.
export function toRecords(answers) {
  const draft = resolved(answers);
  const d = draft.noTargets
    ? { ...draft, weightKg: undefined, fatPercent: undefined, muscleKg: undefined, sex: undefined, goals: goalsWithoutTargets(draft.goals) }
    : draft;
  const gym = Boolean(d.workoutTypes?.includes("gym"));
  const profile = clean({
    age: d.age, acceptedDemo: true, onboarded: true, noTargets: d.noTargets, pauseLoadChanges: d.pauseLoadChanges,
    nickname: d.nickname, address: d.address, sex: d.sex, heightCm: d.heightCm, fatPercent: d.fatPercent, muscleKg: d.muscleKg, goals: d.goals,
    days: d.days, activity: d.activity, workoutTypes: d.workoutTypes, gymDays: gym ? d.gymDays : undefined, gymFocus: gym ? d.gymFocus : undefined, coach: d.coach,
    hair: d.hair, skin: d.skin,
  });
  const goal = !d.noTargets && d.heightCm !== undefined && d.targetWeightKg !== undefined
    ? clean({ weightKg: d.targetWeightKg, ...(canTargetFat(d) && { fatPercent: d.targetFatPercent, muscleKg: d.targetMuscleKg }) }) : null;
  return { profile, goal, weightKg: d.weightKg };
}

// "שינוי מטרות" מהפרופיל: רק הצעדים האלה, ורק התשובות שלהם. כל השאר נשאר כמו שהוא עכשיו בחשבון (UX-14)
export const goalSteps = (draft) => stepsFor(draft).filter((name) => ["goal", "target"].includes(name));
const GOAL_ANSWERS = ["goals", "targetWeightKg", "targetFatPercent", "targetMuscleKg", "muscleStep", "toneStep", "hair", "skin"];
export const withGoalAnswers = (current, edited) => ({ ...current, ...Object.fromEntries(GOAL_ANSWERS.map((key) => [key, edited[key]])) });

// מפרופיל קיים לתשובות, כדי לעדכן
export const toDraft = (profile, goal, weightKg) => toSteps({
  ...withGoals(profile), ageFromSignup: true, weightKg,
  targetWeightKg: goal?.weightKg, targetFatPercent: goal?.fatPercent, targetMuscleKg: goal?.muscleKg,
});

// טיוטה בלשונית הדפדפן. תשובות על בריאות לא נכתבות, ואחרי רענון שואלים אותן שוב.
const PRIVATE = ["noTargets", "pauseLoadChanges"];
export const forStorage = (draft) => Object.fromEntries(Object.entries(draft).filter(([key]) => !PRIVATE.includes(key)));

// לשון הפנייה. מי שלא בחרה מקבלת ניסוח ניטרלי.
export const speak = (address) => (f, m, neutral) => ({ f, m })[address] ?? neutral;
