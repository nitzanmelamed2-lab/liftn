// ONB-06: משמות של צעדים עם שמות לאחוז שומן ומסת שריר משוערים. בלי מסך ובלי שמירה.
import { bmi, contradicts, estimateMuscle, minFat } from "../avatar/body.js";

// שני צירים רציפים. muscleStep: אחוז המסה הרזה שנוסף, באותו משקל גוף. toneStep: כמה נקודות אחוז שומן פחות.
// הקצה של השרירים: לשחקניות נבחרת היו 14% יותר מאשר לנשים לא מאומנות, 50.4 מול 44.3 ק"ג, באותו משקל גוף.
// המקור: Jackman 2013, https://doi.org/10.1080/02640414.2013.796066. באותו מחקר הלא מאומנות הוסיפו 1.4 ק"ג (3%) ב-16 שבועות.
// הקצה של החיטוב נבחר לפי מראה [לאימות]. לקנה מידה: 2.6 נקודות אחרי 20 שבועות אימון כוח (Chilibeck 1996).
// press: לחיצה על פלוס, מינוס או חץ. names: מאיזה ערך מתחיל כל שם [לאימות]
export const AXES = {
  muscleStep: { max: 14, press: 1, names: [[0, "כמו היום"], [.1, "קצת יותר"], [6.5, "יותר"], [11, "הרבה יותר"]] },
  toneStep: { max: 8, press: .5, names: [[0, "כמו היום"], [.1, "קצת יותר חטובה"], [5, "יותר חטובה"]] },
};
export const nameOf = (axis, x) => AXES[axis].names.findLast(([from]) => x >= from)[1];
export const tenth = (x) => Math.round(x * 10) / 10;
// שני המחוונים יחד: עד הממוצע ועוד סטיית תקן אחת של אותן שחקניות, 53.7 מול 44.3 ק"ג [לאימות]
const MOST_LEAN = 1.21;
// בגירעון של בערך 500 קלוריות ביום לא צפויה עלייה במסה הרזה (Murphy 2022, https://pubmed.ncbi.nlm.nih.gov/34623696/).
// לכן ככל שיורדים יותר, המסה הרזה יכולה לעלות פחות מעל זו של היום: מ-14% בלי ירידה, ועד 0 בירידה של 15% במשקל [לאימות]
const MOST_LOSS = .15;
const roomToGrow = (loss) => AXES.muscleStep.max / 100 * Math.max(0, 1 - loss / MOST_LOSS);

export const looksTyped = (fat) => Number.isInteger(tenth(fat) * 2);
const leanOf = (weight, fat) => weight * (1 - fat / 100);

// "כמו היום" במשקל אחר: השומן משתנה לפי Deurenberg 1991 [לאימות], והשריר נשאר אותו חלק מהמסה הרזה.
// today: { height, weight, fat, muscle, measuredFat }. muscle חסר = לא ידוע. measuredFat: אחוז השומן שהוזן, ולא הוערך
// fat: אחוז שומן שכבר ידוע ביעד
export function asToday(today, weight, goalFat) {
  const drift = 1.2 * (bmi({ height: today.height, weight }) - bmi(today));
  const fat = goalFat ?? Math.max(minFat(today), Math.round(Math.min(60, today.fat + drift)));
  return { fat, muscle: today.muscle === undefined ? undefined : (today.muscle / estimateMuscle(today)) * estimateMuscle({ weight, fat }) };
}

// תוספת השריר היא כל המסה הרזה שנוספה [לאימות]. problem: למה הבחירה לא זמינה
export function stepBody(today, weight, muscleStep = 0, toneStep = 0) {
  const base = asToday(today, weight), fat = base.fat - toneStep, lean = leanOf(weight, fat);
  const share = today.muscle === undefined ? 1 : today.muscle / estimateMuscle(today);
  // לעשירית. השומן מעוגל למעלה, כדי שהעיגול לא יעביר אל מתחת לגבול
  const body = {
    height: today.height, weight,
    fat: Math.ceil(1000 * (1 - (lean * (1 + muscleStep / 100)) / weight) - 1e-6) / 10,
    muscle: Math.round(10 * (share * estimateMuscle({ weight, fat }) + lean * muscleStep / 100)) / 10,
  };
  const problem = !muscleStep && !toneStep ? null
    : body.fat < minFat({ fat: today.measuredFat }) ? "fat"
    : leanOf(weight, body.fat) > MOST_LEAN * leanOf(weight, base.fat) || contradicts(body) ? "lean"
    : weight < today.weight && leanOf(weight, body.fat) > (1 + roomToGrow(1 - weight / today.weight)) * leanOf(today.weight, today.fat) ? "loss" : null;
  // מספר שלם או חצי נראה כמו מספר שהוזן. עשירית יותר, כדי שאחרי שמירה נדע שזה בא מהמחוונים
  if (looksTyped(body.fat)) body.fat = tenth(body.fat + .1);
  return { ...body, problem };
}

// משקל היעד הקרוב ביותר, מעל זה שנבחר, שבו השילוב אפשרי. allowed: בדיקות נוספות על המשקל. null = אין כזה
export function suggestWeight(today, weight, muscleStep, toneStep, allowed = () => true) {
  const most = Math.max(weight, today.weight) * 1.15;
  for (let w = Math.floor(weight * 2 + 1) / 2; w <= most; w += .5) if (!stepBody(today, w, muscleStep, toneStep).problem && allowed(w)) return w;
  return null;
}
