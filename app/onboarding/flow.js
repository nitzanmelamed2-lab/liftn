// ההיגיון של השאלון, בלי מסך ובלי רשת: אילו צעדים, מה תקין ומה נשמר (ONB-01 עד ONB-11).
import { MIN_BMI, MIN_GOAL_FAT, bmi, checkGoal, checkToday, estimateMuscle } from "../avatar/body.js";

export const LIMITS = { age: [18, 120], heightCm: [120, 230], weightKg: [30, 300], fatPercent: [3, 70], muscleKg: [5, 150] };
export const inRange = (name, x) => x >= LIMITS[name][0] && x <= LIMITS[name][1];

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
export function targetProblem(draft) {
  const weight = draft.targetWeightKg;
  if (weight === undefined) return null;
  return healthProblem(draft, weight) ?? goalConflict(draft);
}
function healthProblem(draft, weight) {
  if (!canTargetFat(draft)) return bmi({ height: draft.heightCm, weight }) < MIN_BMI ? "low-bmi" : null;
  return checkGoal({ height: draft.heightCm, weight, fat: draft.targetFatPercent, muscle: draft.targetMuscleKg });
}

// AVA-01: המספרים של שתי הדמויות. none: למה אין דמות. guess: ערכים שחושבו ולא הוזנו.
// יעד בלי אחוז שומן: השינוי בשומן מוערך לפי השינוי במשקל, באותה נוסחה כמו למעלה [לאימות], ולא מתחת לגבול של AVA-05.
export function avatarBodies(d) {
  if (d.noTargets) return { none: "no-targets" };
  const known = estimates(d), height = d.heightCm, weight = d.targetWeightKg;
  const guess = (fat, muscle) => [fat === undefined && "fat", muscle === undefined && "muscle"].filter(Boolean);
  const today = { height, weight: d.weightKg, fat: known.fat, muscle: d.muscleKg, guess: guess(d.fatPercent, d.muscleKg) };
  const none = d.sex === "m" ? "male" : d.sex !== "f" || !d.weightKg ? "details" : known.fat === undefined ? "fat" : undefined;
  if (weight === undefined) return { none, today };
  const issue = targetProblem(d);
  if (none) return { none, today, issue, goal: { height, weight, ...(canTargetFat(d) && { fat: d.targetFatPercent, muscle: d.targetMuscleKg }) } };
  const drift = 1.2 * (bmi({ height, weight }) - bmi({ height, weight: d.weightKg }));
  const fat = d.targetFatPercent ?? Math.round(Math.min(60, Math.max(MIN_GOAL_FAT, known.fat + drift)));
  // מסת שריר ידועה היום: אותו חלק מהמסה הרזה נשאר גם ביעד
  const muscle = d.targetMuscleKg ?? (d.muscleKg && (d.muscleKg / estimateMuscle({ weight: d.weightKg, fat: known.fat })) * estimateMuscle({ weight, fat }));
  return { today, issue, goal: { height, weight, fat, muscle, guess: guess(d.targetFatPercent, d.targetMuscleKg) } };
}

// שמירה: עד 3% לכל כיוון, מעוגל פנימה לעשירית [לאימות]
export const keepRange = (weight) => [Math.ceil(weight * 9.7 - 1e-6) / 10, Math.floor(weight * 10.3 + 1e-6) / 10];
// משקל היעד צריך להתאים למטרת המשקל. בלי משקל נוכחי אין מול מה לבדוק.
export function goalConflict({ goals = [], weightKg, targetWeightKg }) {
  if (weightKg === undefined || targetWeightKg === undefined) return null;
  const [low, high] = keepRange(weightKg);
  if (goals.includes("loss") && targetWeightKg >= weightKg) return "not-loss";
  if (goals.includes("gain") && targetWeightKg <= weightKg) return "not-gain";
  if (goals.includes("keep") && (targetWeightKg < low || targetWeightKg > high)) return "not-keep";
  return null;
}

const clean = (object) => Object.fromEntries(Object.entries(object).filter(([, x]) => x !== undefined && x !== "" && !(Array.isArray(x) && !x.length)));

// מה נשמר. ב"ללא יעדים" לא נשמרים משקל, הרכב גוף או יעד, גם אם הוזנו לפני כן.
export function toRecords(draft) {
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

// מפרופיל קיים לתשובות, כדי לעדכן
export const toDraft = (profile, goal, weightKg) => ({
  ...withGoals(profile), ageFromSignup: true, weightKg,
  targetWeightKg: goal?.weightKg, targetFatPercent: goal?.fatPercent, targetMuscleKg: goal?.muscleKg,
});

// טיוטה בלשונית הדפדפן. תשובות על בריאות לא נכתבות, ואחרי רענון שואלים אותן שוב.
const PRIVATE = ["noTargets", "pauseLoadChanges"];
export const forStorage = (draft) => Object.fromEntries(Object.entries(draft).filter(([key]) => !PRIVATE.includes(key)));

// לשון הפנייה. מי שלא בחרה מקבלת ניסוח ניטרלי.
export const speak = (address) => (f, m, neutral) => ({ f, m })[address] ?? neutral;
