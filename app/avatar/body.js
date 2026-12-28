// AVA-02, AVA-05: מהמספרים למבנה הגוף, והבדיקות. בלי תצוגה ובלי שמירה.
// הגבולות של היעד בלבד, החלטה של ליה וניצן מ-28.12 [לאימות]. אותם ערכים גם ב-firestore.rules. הסיבות ב-PROCESS.md
export const MIN_BMI = 18;
export const MIN_GOAL_FAT = 18;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const bmi = ({ height, weight }) => weight / (height / 100) ** 2;
// מי שכבר היום מתחת לגבול יכולה להישאר איפה שהיא או לעלות. רק ירידה נוספת נחסמת.
// today: { weight, fat }, מה שהוזן על היום. מה שלא ידוע לא מוריד את הגבול
export const minFat = (today = {}) => Math.min(MIN_GOAL_FAT, today.fat ?? MIN_GOAL_FAT);
export const weightAllowed = (v, today = {}) => bmi(v) >= MIN_BMI || v.weight >= today.weight;
// משקל היעד הנמוך ביותר, בעשיריות. נבדק מול bmi עצמו, כדי שהמספר שכתוב בהסבר תמיד יתקבל
export function minWeight(height, today = {}) {
  let tenths = Math.floor(MIN_BMI * (height / 100) ** 2 * 10);
  while (bmi({ height, weight: tenths / 10 }) < MIN_BMI) tenths++;
  return Math.min(tenths / 10, today.weight ?? Infinity);
}

// מסת שריר השלד בק"ג, כשהיא לא ידועה: בערך חצי ממה שאינו שומן [לאימות]
export const estimateMuscle = ({ weight, fat }) => weight * (1 - fat / 100) * .5;

// גבולות סבירות. רחבים בכוונה, כדי לא לסמן גוף אמיתי. הבדיקה היא על המספרים, לא על הגוף [לאימות]
// מסה רזה חלקי גובה בריבוע: אצל 372 ספורטאיות האחוזון ה-97.5 היה 23.9, ואצל שחקניות רוגבי 25.8. Harty 2019: https://pubmed.ncbi.nlm.nih.gov/31238804/
// ב-BMI מעל 40 הגבול עולה, כי גם המסה הרזה גדלה עם המשקל. רבע מהתוספת הוא הערכה שלנו
export const maxLean = (v) => 26 + .25 * Math.max(0, bmi(v) - 40);
// חלק שריר השלד מהמסה הרזה. Abe 2003 מדדו אותו ב-MRI: https://bjsm.bmj.com/content/bjsports/37/5/436.full.pdf
// הטווח עצמו הוא הערכה שלנו סביב חצי, עם מרווח רחב
export const MUSCLE_PART = [.3, .65];

// true כשהמספרים לא מסתדרים יחד: יותר מדי מסה רזה לגובה, או מסת שריר שלא מתאימה למסה הרזה
export function contradicts(v) {
  const lean = v.weight * (1 - v.fat / 100);
  if (lean / (v.height / 100) ** 2 > maxLean(v)) return true;
  return v.muscle != null && (v.muscle < lean * MUSCLE_PART[0] || v.muscle > lean * MUSCLE_PART[1]);
}

// "היום" לא נחסם בגלל משקל או שומן. רק "המטרה" נחסמת.
export const checkToday = (v) => (contradicts(v) ? "contradiction" : null);
export function checkGoal(v, today) {
  if (!weightAllowed(v, today)) return "low-bmi";
  if (v.fat < minFat(today)) return "low-fat";
  return checkToday(v);
}

// לוח ה-BMI מתוך קובץ הדמות: { muscle: [מ, עד], fat: [מ, עד], grid }
const at = (row, x) => { const k = clamp(x) * (row.length - 1), i = Math.min(row.length - 2, Math.floor(k)); return row[i] + (row[i + 1] - row[i]) * (k - i); };
const place = (x, [a, b]) => (x - a) / (b - a);
export const bmiAt = (table, muscle, fat) => at(table.grid.map((row) => at(row, place(fat, table.fat))), place(muscle, table.muscle));

// כמה שומן צפוי ב-BMI הזה (Deurenberg 1991, לאישה בת 25)
const usualFat = (v) => 1.2 * bmi(v) + .35;
const step = (x, a, b) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// מהמספרים לצורת הדמות. קודם ההרכב, ורק אחריו הנפח: כך שומן ושריר נראים בכל משקל.
export function shapeFor(v, table) {
  // extra: כמה שריר יש מעבר לחצי מהמסה הרזה. dry: כמה פחות שומן מהצפוי, אחרי מה שהשריר עצמו מסביר.
  // כך תוספת שריר ממלאת כתפיים, זרועות וירכיים (strong), וירידה בשומן מצרה מותן ובטן (trim), בלי להגדיל את הזרועות (ONB-06).
  // שתי העקומות מתקרבות לקצה ולא נחתכות, ולכן כל שינוי נראה, בכל גיל ובכל נקודת התחלה. הגדלים כוילו לפי מראה [לאימות]
  const usual = estimateMuscle(v), extra = (v.muscle ?? usual) / usual - 1, x = extra / .123, y = (usualFat(v) - v.fat - 72 * extra) / 8;
  const strong = x > 0 ? 1.25 * (1 - Math.exp(-1.61 * x)) : .6 * Math.tanh(1.8 * x);
  const trim = (y > 0 ? 1.3 * Math.tanh(.92 * y) : .6 * Math.tanh(y / .6)) * (1 - .35 * clamp(strong));
  // בלי תוספת שריר, מעט שומן לא מגדיל זרועות. ככל שיש יותר שריר ההפחתה הזאת נעלמת.
  // כמה הגוף שרירי ביחס לצפוי, בנקודות אחוז שומן. המספרים כוילו לפי מבני הגוף שליה וניצן אישרו [לאימות]
  const lean = usualFat(v) - v.fat + 21 * extra - 5 * clamp((usualFat(v) - v.fat) / 8) * (1 - clamp(x / 1.8));
  let muscle = .15 + (lean > 0 ? .6 * Math.tanh(lean / (6 + .8 * Math.max(0, bmi(v) - 22))) + .02 * lean : .75 * Math.tanh(lean / 30));
  if (muscle > 1) muscle = 1 + .25 * Math.tanh((muscle - 1) / .25);      // תקרה רכה: מספרים לא אפשריים לא מעוותים את הדמות
  // שומן קל משריר (Siri 1961), ולכן באותו משקל הוא תופס יותר נפח. כשיש יותר שומן מהצפוי מוסיפים עד 5%, כדי שיראו שהגוף מלא יותר
  const target = bmi(v) * 1.03 * (v.fat / 100 + 4.5) / 4.95 * (1 + .05 * Math.tanh(Math.max(0, -lean) / 12));
  let [lo, hi] = table.fat;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (bmiAt(table, muscle, mid) < target) lo = mid; else hi = mid; }
  return { muscle, fat: (lo + hi) / 2, tone: Math.max(step(muscle, .55, .88) * (1 - step(v.fat, 16, 28)), .8 * step(usualFat(v) - v.fat, 0, 10)), strong, trim };
}
