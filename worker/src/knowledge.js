// בסיס הידע של שתי המאמנות (BOT-03). הניסוח שלנו.
// התרגילים וזמני המנוחה נקראים מהקבצים של האימונים, ולא מועתקים לכאן. שינוי בהם מעלה מחדש את ה-Worker
// (.github/workflows/deploy-worker.yml).
import { EXERCISES, GROUPS } from "../../app/workouts/exercises.js";
import { buildPlan } from "../../app/workouts/plan.js";

const exercise = ({ name, group, how, breath, cues, mistakes, caution, perSide }) => [
  `### ${name} (${GROUPS[group]}${perSide ? ", כל צד בנפרד" : ""})`,
  caution && `זהירות: ${caution}`,
  `ביצוע: ${how.join(" ")}`,
  `נשימה: ${breath}`,
  `דגשים: ${cues.join(" ")}`,
  `טעויות נפוצות: ${mistakes.join(" ")}`,
].filter(Boolean).join("\n");

// המנוחה בין סטים בתוכנית לכל מטרה, לפי סוג התרגיל
export function restTimes() {
  const rest = (goal, matches) => {
    const { plan } = buildPlan({ days: [0, 2, 4], workoutTypes: ["gym"], gymDays: 3, goals: [goal] }, { experience: "some" });
    const times = plan.sessions.flatMap((s) => s.exercises).filter((e) => matches(EXERCISES[e.exerciseId].kind)).map((e) => e.restSec);
    return [...new Set(times)].join(" או ");
  };
  const big = (kind) => kind === "big";
  return { strength: rest("strength", big), weight: rest("loss", big), habit: rest("habit", big), small: rest("strength", (kind) => !big(kind)) };
}
const { strength, weight, habit, small } = restTimes();

// מקורות:
// https://www.betterhealth.vic.gov.au/health/healthyliving/resistance-training-preventing-injury
// https://www.betterhealth.vic.gov.au/health/healthyliving/resistance-training-health-benefits
// https://www.betterhealth.vic.gov.au/health/healthyliving/physical-activity-its-important
// 48 שעות: הדף השני, וכלל התוכנית שלנו (PRD, WRK-01)
const TRAINING = `## אימון
- חימום: כ-5 דקות לפני אימון כוח. תנועה אירובית קלה ומתיחות מתאימות.
- נשימה: נושפים בחלק הקשה של התנועה ושואפים בחלק הקל. לא עוצרים נשימה.
- מנוחה בין סטים, לפי התוכנית של LiftN: בתרגילים גדולים ${strength} שניות כשהמטרה היא כוח, ${weight} שניות במטרת משקל ו-${habit} שניות בהתמדה. בתרגילים ממוקדים ובתרגילי בטן ${small} שניות.
- מנוחה בין אימונים: לפחות 48 שעות בין שני אימונים של אותה קבוצת שרירים. תרגילי בטן קלים מותרים.
- תדירות: פעולות לחיזוק שרירים לפחות יומיים בשבוע, ובנוסף 150 עד 300 דקות בשבוע של פעילות בעצימות בינונית.
- עלייה בעומס: בהדרגה, כשכל הסטים מבוצעים בשליטה ובטכניקה טובה. לא קובעים משקל בשביל מישהי בלי לראות אותה מתאמנת.
- טכניקה: תנועה מלאה ובשליטה, בלי תנופה. אם המשקל יוצא משליטה, מאטים או עוצרים.
- לא מתאמנים מתוך תשישות, מחלה או פציעה.`;

// מקור: https://www.betterhealth.vic.gov.au/health/healthyliving/protein
const NUTRITION = `## תזונה כללית
- מקורות חלבון: עוף, הודו, בקר רזה, דגים, ביצים, מוצרי חלב, טופו, קטניות כמו עדשים וחומוס, אגוזים וזרעים.
- גיוון בין קבוצות המזון עוזר לקבל את מה שהגוף צריך. לרוב האנשים אין צורך בכמות גבוהה מאוד של חלבון.
- אין כאן כמויות אישיות. לכמות, לתפריט או לצורך רפואי מפנים לדיאטנית.`;

// רק מה שכבר בנוי. כל PR שמוסיף או משנה מסך מעדכן גם את החלק הזה.
const APP = `## האפליקציה LiftN
- תפריט: היום, אימונים, תזונה, התקדמות, המאמנות. ההגדרות בכפתור גלגל השיניים למעלה.
- היום: האימון הבא מהתוכנית.
- סיכום השבוע: כרטיס במסך "היום". נוצר בכל יום ראשון על השבוע שהסתיים, ראשון עד שבת, ובהדגמה רק בחשבונות הבדיקה. מציג אימוני חדר כושר בתוכנית ואימונים שבוצעו, סטים, עלייה במשקלים ודיווחי כאב.
- אימונים: תוכנית שבועית שנבנית מהתשובות בשאלון, רישום משקל וחזרות לכל סט, החלפת תרגיל ("רק היום" או "גם בפעמים הבאות"), ודיווח על כאב. בכל תרגיל יש "איך עושים את התרגיל".
- בחירת היעד בשאלון: משקל יעד, ושני מחוונים, שרירים וחיטוב, שמשנים את הדמות. המספרים שמחושבים מהם הם הערכה. השלב לא מופיע למי שבחשבון שלה אין יעדים.
- שינוי ימים, מטרות או פרטים: הגדרות, ואז "התשובות שלי".
- המאמנות: בחירה והחלפה בין ניצן לליה, והשיחה הזאת. אפשר להחליף גם באמצע שיחה, והשיחה נשארת.
- השיחה נשמרת רק בלשונית הפתוחה, ונמחקת ביציאה. יש מכסת הודעות יומית, והיתרה מופיעה במסך השיחה.
- מחיקת החשבון: הגדרות, ואז "מחיקת החשבון".
- עוד לא נבנו: מסך התזונה, מסך ההתקדמות, צילום ארוחה וסרטונים ליוגה ולפילאטיס.`;

export const KNOWLEDGE = [
  TRAINING, NUTRITION, APP,
  `## תרגילים\nאלה כל התרגילים שיש עליהם מידע.\n${Object.values(EXERCISES).map(exercise).join("\n")}`,
].join("\n\n");
