// ציור לכל מאכל, לפי השם. קוד קבוע, בלי AI ובלי רשת. הציור הוא קישוט, ולכן בספק מוצגת צלחת.
// הציורים: Fluent Emoji 3D של Microsoft, רישיון MIT. הקבצים ב-drawings/, ונוצרים עם tools/ui/drawings.mjs.
import { tokens } from "./search.js";

export const PLATE = "plate";
// ציור: תחילת שם המאכל, במילים שלמות. ההתאמה הארוכה ביותר קובעת
const NAMES = {
  egg: "ביצה|ביצים|ביצת חופש", omelette: "ביצה או חביתה|חביתה|חביתת|ביצת עין|ביצה מקושקשת|ביצים מקושקשות|מקושקשת|שקשוקה",
  bread: "לחם|חלה|טוסט|לחמניה|לחמניות", flatbread: "פיתה|פיתות|טורטיה|לאפה|מלאווח|לחוח", pretzel: "בייגלה", pancakes: "פנקייק|פנקייקים|פנקייקס",
  cheese: "גבינה|גבינת|מוצרלה|פרמזן", butter: "חמאה", milk: "חלב|משקה חלב|מילקשייק|שוקו",
  // קערה ריקה עם כף: לא מראה מרכיב
  bowl: "יוגורט|גבינה לבנה|קוטג'|גבינת קוטג'|גבינת שמנת|לבנה|לאבנה|גבינת לאבנה|לבן|דגני בוקר|קורנפלקס|גרנולה|מוזלי|דייסה|דייסת|קוואקר|שיבולת שועל|מרק|תבשיל|נזיד|חמין|צ'ולנט|קדרה|קוסקוס|עדשים",
  coffee: "קפה|נס קפה|אספרסו|אמריקנו", tea: "תה", drink: "משקה|קולה|קוקה קולה|לימונדה|נקטר|מיץ", "apple-juice": "מיץ תפוחים|מיץ תפוחי עץ|מיץ תפוח", water: "מים",
  rice: "אורז", pasta: "פסטה|ספגטי|מקרוני|אטריות", salad: "סלט ירקות|סלט ישראלי|סלט ערבי|סלט קצוץ|סלט עגבניות ומלפפונים|סלט עגבניות מלפפונים",
  meat: "בשר|סטייק|אנטריקוט", chicken: "עוף|בשר עוף|חזה עוף|כרעי עוף|שוקי עוף|שוק עוף|ירך עוף|כנפי עוף|פרגית|פרגיות|הודו|בשר הודו|חזה הודו|סטייק עוף|סטייק בשר עוף|סטייק הודו|סטייק בשר הודו|סטייק פרגית",
  hamburger: "המבורגר", "hot-dog": "נקניקיה בלחמניה|נקניקיה בלחמנייה", pizza: "פיצה", fries: "צ'יפס|תפוחי אדמה מטוגנים צ'יפס", falafel: "פלאפל|כדורי פלאפל", sushi: "סושי", dumpling: "כיסוני|כיסונים|קרפלך|סמבוסק",
  fish: "דג|דגים|סלמון|טונה|אמנון|דניס|לברק|בורי|בקלה|סרדינים|קרפיון|נסיכת הנילוס|מושט|פילה סלמון|פילה דג|סלט טונה",
  tomato: "עגבניה|עגבניות", cucumber: "מלפפון|מלפפונים", carrot: "גזר", potato: "תפוח אדמה|תפוחי אדמה|תפוד", "sweet-potato": "בטטה|בטטות", broccoli: "ברוקולי", leaves: "חסה|עלי חסה|תרד|מנגולד|עלי סלק|קייל|כרוב|סלט חסה|סלט ירוק",
  eggplant: "חציל|חצילים", corn: "תירס", pepper: "פלפל|פלפלים|גמבה", onion: "בצל", garlic: "שום", mushroom: "פטריות|פטריה", avocado: "אבוקדו", olive: "זיתים|זית", peas: "אפונה", beans: "שעועית", peanuts: "בוטנים|חמאת בוטנים",
  apple: "תפוח|תפוח עץ|תפוחים|תפוחי עץ", banana: "בננה|בננות", pear: "אגס|אגסים", peach: "אפרסק|אפרסקים", cherries: "דובדבנים|דובדבן", strawberry: "תות|תותים|תות שדה|תותי שדה", blueberries: "אוכמניות", grapes: "ענבים", melon: "מלון", watermelon: "אבטיח",
  orange: "תפוז|תפוזים|קלמנטינה|קלמנטינות|מנדרינה", lemon: "לימון", pineapple: "אננס", mango: "מנגו", kiwi: "קיווי",
  chocolate: "שוקולד|חטיף שוקולד|ממרח שוקולד", cookie: "עוגיות|עוגיה|עוגיית|ביסקוויט", candy: "סוכריות|סוכריה|סוכרית", cake: "עוגה|עוגת", pie: "פאי", "ice-cream": "גלידה|גלידת|שלגון|קרטיב|ארטיק", honey: "דבש", popcorn: "פופקורן",
};
export const DRAWINGS = [PLATE, ...Object.keys(NAMES)];
// מתחיל באותן מילים, אבל זה מאכל אחר
const OTHERS = "חלב אם|חלב קוקוס|ביצה תרנגול הודו|ביצי דגים|מים חיים|שום דבר|עוגת אורז|עוגות אורז|פלפל שחור|פלפל לבן|פלפל אנגלי|פלפל גרוס|תות עץ|תות גוג'י|כרוב ניצנים|בצל ירוק|אפונה וגזר|שעועית ירוקה|שעועית צהובה|דבש תמרים|תה קר|קפה קר|אטריות אורז|אטריות שעועית|אטריות זכוכית|תפוחי אדמה חטיף|תפוח אדמה חטיף|פאי תפוחי אדמה|בשר עוף המבורגר|מרק אבקה|משקה חלבון|חביתת חומוס";

// ציור שמראה מרכיב לא מוצג כשהשם אומר שהמרכיב לא שם, או שיש אחר במקומו (אלרגיות)
const VEGAN = "סויה|טופו|טבעוני|טבעונית|טבעוניות|צמחי|צמחית|צמחוני|צמחונית|צמחוניות|טבעול|צומח|הצומח|מהצומח";
const NO_MILK = `${VEGAN}|שקד|שקדים|שיבולת|קוקוס|קשיו|אגוז|אגוזים|אגוזי|פיסטוק|אורז|פרווה|ללא חלב|נטול חלב|בלי חלב|ללא גבינה|בלי גבינה`;
const NOT_WHEAT = "תירס|אורז|כוסמת|שקד|שקדים|קטניות|קינואה|עדשים|חומוס|טפיוקה|קוקוס|מתירס|מאורז|מכוסמת|משקדים|לפסח|שיראטאקי|קונג'אק|מקמח חמניות";
const FILLED = "ממולא|ממולאת|ממולאים|ממולאות|במילוי";
const UNLESS = {
  ...all("milk cheese butter ice-cream pizza pancakes", NO_MILK),
  ...all("egg omelette meat chicken hamburger hot-dog fish", VEGAN), sushi: `${VEGAN}|אבוקדו|מלפפון|בטטה|ירקות`.split("|").map(keyOf),
  ...all("bread flatbread pasta", NOT_WHEAT),
  ...all("tomato potato eggplant pepper onion leaves mushroom", FILLED),
};
function all(drawings, text) { return Object.fromEntries(drawings.split(" ").map((name) => [name, text.split("|").map(keyOf)])); }
// בכל ציור
const NEVER = "גלוטן|תינוקות|אבקה|אבקת|תחליף|תרכיז|תחליפי|דמוי|במקום|חרובים".split("|").map(keyOf);
// "בשמן סויה" הוא שמן, ולא משקה סויה
const OIL = /(^| )[ובמ]*(?:שמנ|שומנ|רוטב|מיצ) (?:סויה|קוקוס|צמחי|צמחית|תירס|שקדימ|אגוזימ)(?= |$)/g;

// פונקציות רגילות, כי הטבלאות למעלה משתמשות בהן. "עגבנייה" ו"עגבניה" זהות
function wordsOf(text) { return tokens(text).map((word) => word.replace(/יי/g, "י")); }
function keyOf(text) { return wordsOf(text).join(" "); }
const has = (key, list) => list.some((part) => ` ${key} `.includes(` ${part} `));

const known = new Map(Object.entries(NAMES).flatMap(([drawing, names]) => names.split("|").map((name) => [keyOf(name), drawing])));
for (const name of OTHERS.split("|")) known.set(keyOf(name), null);
const LONGEST = Math.max(...[...known.keys()].map((key) => key.split(" ").length));

// תיאור שלא משנה את המאכל. במוצר אישי כל מילה אחרת היא ספק
const PLAIN = new Set(wordsOf("טרי טריה טריים טריות מבושל מבושלת מבושלים אפוי אפויה אפויים קלוי קלויה קלויים ביתי ביתית גדול גדולה קטן קטנה בינוני בינונית פרוס פרוסה קפוא קפואה קפואים אורגני אורגנית לבן לבנה מלא מלאה קל קלה רגיל רגילה שומן קשה רכה צהובה בולגרית של הבית"));
const plain = (word) => PLAIN.has(word) || /^[\d.]+%?$/.test(word);

// sure: מוצר אישי. השם חופשי, ולכן ציור רק כשכל השם מוכר
export function drawingOf(name, { sure = false } = {}) {
  const words = wordsOf(name), key = words.join(" ").replace(OIL, " "), first = words[0] === "FFQ" ? [] : words;
  if (has(words.join(" "), NEVER)) return PLATE;
  for (let size = Math.min(LONGEST, first.length); size > 0; size--) {
    const start = first.slice(0, size).join(" ");
    if (!known.has(start)) continue;
    const drawing = known.get(start);
    if (!drawing || has(key, UNLESS[drawing] ?? []) || (sure && !first.slice(size).every(plain))) return PLATE;
    // "משקה סויה" הוא לא "משקה קל", ונקניקיות או המבורגר בלי לחמנייה לא מקבלים ציור עם לחמנייה
    if (drawing === "drink" && has(key, UNLESS.milk)) return PLATE;
    if (drawing === "hamburger" && size < first.length && !/(^| )ב?לחמני/.test(key)) return PLATE;
    return drawing;
  }
  return PLATE;
}
export const drawingUrl = (drawing) => new URL(`./drawings/${drawing}.webp`, import.meta.url).href;
