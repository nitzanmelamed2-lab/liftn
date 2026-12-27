// AVA-02, AVA-05: מהמספרים למבנה הגוף, והבדיקות. בלי תצוגה ובלי שמירה.
export const MIN_BMI = 18.5;
// [לאימות] תחתית הטווח "normal" לנשים בגיל 20-39, לפי BMI של NIH ו-WHO ו-Gallagher ואחרים (2000).
// https://pmc.ncbi.nlm.nih.gov/articles/PMC5349253/table/table001
export const MIN_GOAL_FAT = 21;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const bmi = ({ height, weight }) => weight / (height / 100) ** 2;

// מסת שריר השלד בק"ג, כשהיא לא ידועה: בערך חצי ממה שאינו שומן [לאימות]
export const estimateMuscle = ({ weight, fat }) => weight * (1 - fat / 100) * .5;

// בדיקה מתמטית בלבד: שומן ושריר לא יכולים לשקול יחד יותר מהגוף כולו
export const contradicts = ({ weight, fat, muscle }) => muscle != null && weight * fat / 100 + muscle > weight;

// "היום" לא נחסם בגלל משקל או שומן. רק "המטרה" נחסמת.
export const checkToday = (v) => (contradicts(v) ? "contradiction" : null);
export function checkGoal(v) {
  if (bmi(v) < MIN_BMI) return "low-bmi";
  if (v.fat < MIN_GOAL_FAT) return "low-fat";
  return checkToday(v);
}

const at = (row, x) => { const k = x * (row.length - 1), i = Math.min(row.length - 2, Math.floor(k)); return row[i] + (row[i + 1] - row[i]) * (k - i); };
export const bmiAt = (grid, muscle, fat) => at(grid.map((row) => at(row, fat)), muscle);

// מחזירה שריר ושומן בין 0 ל-1 לדמות. grid: ה-BMI של כל שילוב, מתוך קובץ הדמות.
export function shapeFor(v, grid) {
  const target = bmi(v);
  // כמה שומן צפוי ב-BMI הזה (Deurenberg 1991, לאישה בת 25). פחות מהצפוי: גוף שרירי יותר.
  // .15 ו-.1 כוילו לפי מבני הגוף שליה וניצן אישרו [לאימות]
  let muscle = .15 + .1 * (1.2 * target + .35 - v.fat);
  if (v.muscle != null) { const usual = estimateMuscle(v); muscle += 3 * (v.muscle - usual) / usual; }
  muscle = clamp(muscle);
  // המשקל קובע: דמות שרירית מאוד לא מגיעה לכל BMI, ולכן יורדים בשריר עד שהנפח מתאים
  while (muscle > 0 && bmiAt(grid, muscle, 1) < target) muscle = Math.max(0, muscle - .005);
  while (muscle > 0 && bmiAt(grid, muscle, 0) > target) muscle = Math.max(0, muscle - .005);
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (bmiAt(grid, muscle, mid) < target) lo = mid; else hi = mid; }
  return { muscle, fat: (lo + hi) / 2 };
}
