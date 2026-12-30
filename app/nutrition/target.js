// היעד היומי (NUT-17, NUT-18, SAF-01, SAF-04), בלי מסך ובלי רשת. המקור של כל מספר: PROCESS.md, "מספרי היעד".
// אותן הגנות נאכפות גם ב-firestore.rules, ובדיקה משווה ביניהן.
import { bmi } from "../avatar/body.js";
import { withGoals } from "../onboarding/flow.js";

export const MAX_AGE = 78; // הנוסחה נבנתה על גילאי 19 עד 78
export const FLOOR = { f: 1200, m: 1500 };
export const ACTIVITY = { low: 1.53, medium: 1.76, high: 2 }; // בלי האימונים, כמו בשאלון
export const DEFICIT = 500, SURPLUS = 360, DEFICIT_BMI = 25, LOW_BMI = 18.5, MANUAL_BELOW = 0.1, MAX_KCAL = 10000;
export const NEEDED = ["sex", "heightCm", "weightKg", "activity"];

const bmiOf = (d) => bmi({ height: d.heightCm, weight: d.weightKg });
const up = (kcal) => Math.ceil(kcal / 10 - 1e-9) * 10; // תמיד כלפי מעלה, כדי שהעיגול לא יוריד מתחת להגנה

// d: { sex, heightCm, weightKg, age, activity, goals, days, workoutTypes }
export const missingFor = (d) => NEEDED.filter((name) => d[name] === undefined || d[name] === null);
// Mifflin-St Jeor 1990
export const resting = ({ sex, heightCm, weightKg, age }) => 9.99 * weightKg + 6.25 * heightCm - 4.92 * age + (sex === "m" ? 5 : -161);
export const maintenance = (d) => resting(d) * ACTIVITY[d.activity];

// היעד הנמוך ביותר שמותר להזין ידנית, ולמה
export function lowest(d) {
  const floor = FLOOR[d.sex], stay = maintenance(d), index = bmiOf(d);
  const limit = index < LOW_BMI ? stay : index < DEFICIT_BMI ? stay * (1 - MANUAL_BELOW) : 0;
  return limit > floor ? { kcal: up(limit), why: index < LOW_BMI ? "low-bmi" : "ten" } : { kcal: floor, why: "floor" };
}

// חלבון, שומן ופחמימות בגרמים, לכל יעד. האחוזים: 10-35% חלבון, 20-35% שומן, 45-65% פחמימות
export function macros(kcal, d) {
  const goals = withGoals(d).goals ?? [], trains = Boolean(d.days?.length && d.workoutTypes?.length);
  const perKg = !trains ? 0.8 : goals.some((goal) => ["loss", "gain", "strength"].includes(goal)) ? 1.6 : 1.4;
  const proteinPart = Math.min(0.35, Math.max(0.1, (perKg * d.weightKg * 4) / kcal));
  const fatPart = Math.min(0.28, 1 - 0.45 - proteinPart); // לא יורד מ-20%, כי החלבון לא עולה על 35%
  const protein = Math.round((kcal * proteinPart) / 4), fat = Math.round((kcal * fatPart) / 9);
  return { protein, fat, carbs: Math.round((kcal - protein * 4 - fat * 9) / 4) };
}

// null: מעל גיל 78 לא מחשבים. notes: מה להסביר ליד היעד
export function calculate(d) {
  if (d.age > MAX_AGE) return null;
  const goals = withGoals(d).goals ?? [], index = bmiOf(d), stay = maintenance(d), notes = [];
  let kcal = stay;
  if (goals.includes("gain")) kcal += SURPLUS;
  else if (goals.includes("loss")) {
    if (index >= DEFICIT_BMI) kcal -= DEFICIT;
    else notes.push(index < LOW_BMI ? "low-bmi" : "in-range");
  }
  if (kcal < FLOOR[d.sex]) { kcal = FLOOR[d.sex]; notes.push("floor"); }
  kcal = up(kcal);
  return { kcal, ...macros(kcal, d), notes };
}

// יעד ידני: אותן הגנות. problem: number, high, floor, low-bmi, ten. min: מה כן אפשר
export function manual(kcal, d) {
  const { kcal: min, why } = lowest(d);
  if (!Number.isFinite(kcal)) return { problem: "number", min };
  if (kcal < min) return { problem: why, min };
  if (kcal > MAX_KCAL) return { problem: "high", min };
  const whole = Math.round(kcal);
  return { target: { kcal: whole, ...macros(whole, d) }, min };
}

// NUT-19: האם להציע חישוב חדש. weight: השקילה האחרונה, { id, weightKg }. מפתח יציב, כדי שאפשר יהיה לסרב פעם אחת
export function offerFor(target, d, weight) {
  if (!target || !weight || missingFor(d).length) return null;
  const fresh = calculate(d), weighed = target.weightId !== weight.id;
  if (target.source === "manual") {
    const low = target.kcal < lowest(d).kcal;
    return weighed || low ? { key: `${weight.id}:manual`, weighed } : null;
  }
  return fresh && fresh.kcal !== target.kcal ? { key: `${weight.id}:${fresh.kcal}`, weighed } : null;
}
