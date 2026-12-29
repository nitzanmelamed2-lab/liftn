// ציוד ומיקוד לריבועים בפרטי האימון. נגזר מהתרגילים שכבר בתוכנית. חסר מידע: null, והריבוע לא מוצג.
import { EXERCISES } from "./exercises.js";

const NO_LOAD = { "lateral-band-walk": "גומייה" };
const tool = (id) => {
  const { load } = EXERCISES[id];
  return !load ? NO_LOAD[id] : load.includes("המכונה") ? "מכונות" : load.includes("המוט") ? "מוט" : "משקולות";
};
const known = (exercises) => exercises.length > 0 && exercises.every((e) => EXERCISES[e.exerciseId]);

export const equipment = (exercises) => (known(exercises) ? [...new Set(exercises.map((e) => tool(e.exerciseId)).filter(Boolean))].join(", ") || "בלי ציוד" : null);

const UPPER = { chest: "חזה", back: "גב", shoulders: "כתפיים" };
export function focusOf(exercises) {
  if (!known(exercises)) return null;
  const groups = new Set(exercises.map((e) => EXERCISES[e.exerciseId].group)), upper = Object.keys(UPPER).filter((group) => groups.has(group)).map((group) => UPPER[group]);
  const lower = ["quads", "hinge", "abduction"].some((group) => groups.has(group));
  if (lower && upper.length) return "כל הגוף";
  if (lower) return "רגליים וישבן";
  return upper.length ? upper.join(", ") : "בטן";
}
