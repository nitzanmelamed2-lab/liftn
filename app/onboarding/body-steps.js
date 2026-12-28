// ONB-06: משמות של צעדים עם שמות לאחוז שומן ומסת שריר משוערים. בלי מסך ובלי שמירה.
import { MIN_GOAL_FAT, bmi, contradicts, estimateMuscle } from "../avatar/body.js";

export const MUSCLE_STEPS = ["כמו היום", "קצת יותר", "יותר", "הרבה יותר"];
export const TONE_STEPS = ["כמו היום", "קצת יותר חטובה", "יותר חטובה"];

// כמה מסה רזה נוספת, באותו משקל גוף. המקור: Jackman 2013, https://doi.org/10.1080/02640414.2013.796066
// הצעד האחרון: לשחקניות נבחרת היו 14% יותר מאשר לנשים לא מאומנות, 50.4 מול 44.3 ק"ג, באותו משקל גוף.
// לקנה מידה: הנשים הלא מאומנות הוסיפו 1.4 ק"ג (3%) ב-16 שבועות אימון. הצעדים שבאמצע נבחרו כך שהדמות משתנה באופן אחיד [לאימות]
const LEAN = [0, .045, .08, .14];
// כמה נקודות אחוז שומן פחות. לקנה מידה: 2.6 נקודות אחרי 20 שבועות אימון כוח (Chilibeck 1996).
// גודל הצעדים נבחר כדי שיראו אותם בדמות [לאימות]
const FAT = [0, 4, 8];
// שני המחוונים יחד: עד הממוצע ועוד סטיית תקן אחת של אותן שחקניות, 53.7 מול 44.3 ק"ג [לאימות]
const MOST_LEAN = 1.21;
// בגירעון של בערך 500 קלוריות ביום לא צפויה עלייה במסה הרזה (Murphy 2022, https://pubmed.ncbi.nlm.nih.gov/34623696/).
// לכן ככל שיורדים יותר, המסה הרזה יכולה לעלות פחות מעל זו של היום: מ-14% בלי ירידה, ועד 0 בירידה של 15% במשקל [לאימות]
const MOST_LOSS = .15;
const roomToGrow = (loss) => LEAN.at(-1) * Math.max(0, 1 - loss / MOST_LOSS);

const leanOf = (weight, fat) => weight * (1 - fat / 100);

// "כמו היום" במשקל אחר: השומן משתנה לפי Deurenberg 1991 [לאימות], והשריר נשאר אותו חלק מהמסה הרזה.
// today: { height, weight, fat, muscle }. muscle חסר = לא ידוע
// fat: אחוז שומן שכבר ידוע ביעד
export function asToday(today, weight, goalFat) {
  const drift = 1.2 * (bmi({ height: today.height, weight }) - bmi(today));
  const fat = goalFat ?? Math.round(Math.min(60, Math.max(MIN_GOAL_FAT, today.fat + drift)));
  return { fat, muscle: today.muscle === undefined ? undefined : (today.muscle / estimateMuscle(today)) * estimateMuscle({ weight, fat }) };
}

// תוספת השריר היא כל המסה הרזה שנוספה [לאימות]. problem: למה הצעד לא זמין
export function stepBody(today, weight, muscleStep = 0, toneStep = 0) {
  const base = asToday(today, weight), fat = base.fat - FAT[toneStep], lean = leanOf(weight, fat);
  const share = today.muscle === undefined ? 1 : today.muscle / estimateMuscle(today);
  // לעשירית. השומן מעוגל למעלה, כדי שהעיגול לא יעביר אל מתחת לגבול
  const body = {
    height: today.height, weight,
    fat: Math.ceil(1000 * (1 - (lean * (1 + LEAN[muscleStep])) / weight) - 1e-6) / 10,
    muscle: Math.round(10 * (share * estimateMuscle({ weight, fat }) + lean * LEAN[muscleStep])) / 10,
  };
  const problem = !muscleStep && !toneStep ? null
    : body.fat < MIN_GOAL_FAT ? "fat"
    : leanOf(weight, body.fat) > MOST_LEAN * leanOf(weight, base.fat) || contradicts(body) ? "lean"
    : weight < today.weight && leanOf(weight, body.fat) > (1 + roomToGrow(1 - weight / today.weight)) * leanOf(today.weight, today.fat) ? "loss" : null;
  return { ...body, problem };
}

// משקל היעד הקרוב ביותר, מעל זה שנבחר, שבו השילוב אפשרי. allowed: בדיקות נוספות על המשקל. null = אין כזה
export function suggestWeight(today, weight, muscleStep, toneStep, allowed = () => true) {
  const most = Math.max(weight, today.weight) * 1.15;
  for (let w = Math.floor(weight * 2 + 1) / 2; w <= most; w += .5) if (!stepBody(today, w, muscleStep, toneStep).problem && allowed(w)) return w;
  return null;
}
