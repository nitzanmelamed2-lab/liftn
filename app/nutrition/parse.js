// כתיבה חופשית (NUT-06), בלי מסך, בלי AI ובלי רשת: הטקסט לא יוצא מהטלפון. מפרקת טקסט לשורות, ומחפשת כל אחת במוצרים האישיים, ב"צמרת" ובמתכונים.
// שום דבר לא נשמר כאן. מה שלא זוהה נשאר שורה, ומה שלא ברור מסומן לבדיקה.
import { isProduct } from "./brands.js";
import { GRAM } from "./diary.js";
import { near, prepare, search, stem, tokens } from "./search.js";

export const MAX_TEXT = 500, MAX_ROWS = 30;
const NUMBERS = { אחד: 1, אחת: 1, שני: 2, שתי: 2, שניים: 2, שתיים: 2, שנים: 2, שתים: 2, זוג: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, חמשה: 5, שש: 6, שישה: 6, ששה: 6, שבע: 7, שבעה: 7, שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, עשרים: 20, שלושים: 30 };
const PARTS = { חצי: 0.5, רבע: 0.25, שליש: 1 / 3 };
const WEIGHTS = { גרם: 1, גרמים: 1, "ג'": 1, "גר'": 1, גר: 1, ג: 1, g: 1, gr: 1, 'ק"ג': 1000, קג: 1000, קילו: 1000, kg: 1000, 'מ"ל': 1, מל: 1, ml: 1, ליטר: 1000 };
const VOLUME = new Set(['מ"ל', "מל", "ml", "ליטר"]);
// המילה שכתבו, ותחילת השם של המידה במאגר
const UNITS = Object.fromEntries([["כוס", "כוס כוסות"], ["כף", "כף כפות"], ["כפית", "כפית כפיות"], ["פרוסה", "פרוסה פרוסות פרוסת"], ["יחידה", "יחידה יחידות יח' חתיכה חתיכות חתיכת"], ["מנה", "מנה מנות מנת צלחת"], ["גביע", "גביע גביעים"], ["ספל", "ספל ספלים"], ["קופסה", "קופסה קופסא קופסת קופסאות"],
  ["פחית", "פחית פחיות"], ["בקבוק", "בקבוק בקבוקים"], ["שקית", "שקית שקיות"], ["חבילה", "חבילה חבילת חבילות"], ["ריבוע", "קובייה קוביה קוביות קוביית קוביית ריבוע ריבועים"], ["משולש", "משולש משולשים משולשי"], ["עיגול", "כדור כדורים כדורי"], ["פלח", "פלח פלחים"]].flatMap(([unit, all]) => all.split(" ").map((word) => [word, unit])));
const SIZES = { קטן: "קטנה", קטנה: "קטנה", קטנים: "קטנה", קטנות: "קטנה", בינוני: "בינונית", בינונית: "בינונית", בינוניים: "בינונית", בינוניות: "בינונית", גדול: "גדולה", גדולה: "גדולה", גדולים: "גדולה", גדולות: "גדולה" };
const FILLERS = new Set("אכלתי אכלנו שתיתי שתינו לקחתי היום אני גם עוד בבוקר בצהריים בצהרים בערב בלילה לארוחת בארוחת ארוחת היה היו הייתה לי את אז אחרי זה אחר כך איזה איזו רק בערך כמעט אולי".split(" "));
const VAGUE = new Set(["קצת", "מעט", "כמה", "הרבה", "טיפה"]);
const MEAL_WORDS = new Set(["בוקר", "צהריים", "צהרים", "ערב"]);
const NOT_EATEN = /^(אכלתי|אכלנו|שתיתי|שתינו|אוכלת?|שותה|היה|היו|הייתה|לקחתי|טעמתי|נגעתי|רציתי|הזמנתי)$/;
const AGAIN = /^ו?(אבל|רק|כן|אכלתי|אכלנו|שתיתי|שתינו)$/;
// ו' שהיא חלק מהמילה
const VAV = /^ו(ניל|ופל|פל|פלים|ופלים|ודקה|דקה|יסקי|ויסקי|רד|רוד|אסאבי|וסאבי|אפל|יטמין|ינה|ינאי)/;

// בחירה שלנו למילים כלליות, כי במאגר יש להן עשרות תוצאות. קוד מהמאגר, ולפעמים מידה. השורה מציגה מה נבחר, ואפשר לשנות
const USUAL = Object.entries({
  "ביצה|ביצה קשה": "1564", "חביתה|ביצת עין|ביצה מקושקשת|מקושקשת": "1572", "חלב|חלב רגיל": "15", "משקה סויה": "1755", "משקה שקדים": "8549", "משקה שיבולת שועל": "10148", "קפה|קפה שחור|נס קפה|נס|אמריקנו": "4806", "קפה הפוך|הפוך|קפוצ'ינו|לאטה": "4814", תה: "4832", "מים|כוס מים": "10140", סודה: "4842", "קולה|קוקה קולה": "4843", "קולה זירו|קוקה קולה זירו|קולה דיאט|דיאט קולה|קוקה קולה דיאט|קולה ללא סוכר|קולה בלי סוכר": "4844", "מיץ תפוזים|מיץ תפוז": "3148", בירה: "4918",
  "לחם|לחם לבן": "1919", "לחם מלא|לחם חיטה מלאה": "8345", פיתה: "9667", "פיתה מלאה": "9666", בייגל: "1980", "אורז|אורז לבן": "2721", "אורז מלא": "2727", "פסטה|ספגטי|מקרוני|אטריות": "8552", פתיתים: "2625", קוסקוס: "10127", קינואה: "2773", "דייסה|דייסת שיבולת שועל|שיבולת שועל|קוואקר": "9241", קורנפלקס: "2826", גרנולה: "2849", "פריכית|פריכיות|פריכיות אורז": "2552",
  "חזה עוף": "811", שניצל: "824", "צ'יפס": "3492", סלמון: "1298", "טונה|טונה במים": "1360", פיצה: "2913", "פלאפל|כדור פלאפל": "1650", "גבינה צהובה|גבנ\"צ|גבנצ": "8606", "גבינה לבנה": "8952", קוטג: "494", "גבינה בולגרית|בולגרית": "435", "יוגורט|יוגרט": "62", "חומוס|סלט חומוס": "1640", טחינה: "1887", "טחינה גולמית": "1898", חמאה: "4388", "שמן זית": "4443", סוכר: "4500:כפית", דבש: "4544:כפית", ריבה: "4577", "קטשופ|קטשופ עגבניות": "3700",
  "סלט|סלט ירקות|סלט ישראלי": "3895", "תפוח|תפוח עץ": "3201", עגבניה: "3663", מלפפון: "3793", גזר: "3626", פלפל: "3839", תפוז: "3120", אבטיח: "3322", "תות|תות שדה": "3339", ענבים: "3250:כוס", בטטה: "3658", "תפוח אדמה|תפוחי אדמה|תפוד": "3453", "פירה|פירה תפוחי אדמה": "3505", תמר: "8213", "זית|זיתים": "4278", עדשים: "1669", שקדים: "1815", "אגוז מלך|אגוזי מלך": "1854", "שוקולד|שוקולד חלב": "4644", במבה: "2581:שקית", ביסלי: "2585:שקית",
}).flatMap(([names, value]) => { const [code, unit] = value.split(":"); return names.split("|").map((name) => [name, { code, unit }]); });
const keyOf = (words) => words.map(stem).join(" ");
const usual = new Map(USUAL.map(([name, value]) => [keyOf(tokens(name)), value]));
// לכתיבה חופשית: מילים יומיומיות שהחיפוש נתן להן מאכל אחר, כמו "עוף" שהיה "פאי עוף". קוד, מידה וכמות. בלי קוד: לא מנחשים
const WRITTEN = new Map(Object.entries({
  "עוף|עוף צלוי|עוף מבושל|עוף אפוי|עוף בתנור|עוף בגריל|עוף על האש|בשר עוף": "8837", "כנפיים|כנפי עוף": "893", "פרגית|פרגיות": "924", "שוק עוף": "851", "שניצל עוף": "824", "מרק עוף": "1538", "הודו|בשר הודו": "995",
  בשר: "636", "בשר טחון": "1478", סטייק: "609", קבב: "667", דג: "1219", "תפוח אדמה אפוי|תפוחי אדמה אפויים|תפוד אפוי": "3453", "ירקות|ירקות מבושלים": "4124", "ירקות קלויים|ירקות בגריל": "4099", "שעועית|שעועית לבנה": "1605", "מרק|מרק ירקות": "4348",
  "כריך|סנדוויץ'|סנדוויץ|סנדביץ'|סנדוויצ'": "1919:פרוסה בינונית:2", "טוסט|טוסטים": "1921:פרוסה בינונית:2", "פסטה ברוטב עגבניות|פסטה ברוטב אדום": "2655", "סלט עם שמן זית": "3895", "אגוזים|אגוז": "1854", גלידה: "293", חלבה: "4711:כפית", "חלבה ללא סוכר|חלבה בלי סוכר": "4713",
  // כללי מדי, גם בצילום: בוחרות לבד
  "פרי|פירות|פירות טריים|פירות חתוכים|פירות העונה|קערת פירות|פשטידה|פשטידות|פשטידה ביתית": "",
}).flatMap(([names, value]) => { const [code, unit, count] = value.split(":"); return names.split("|").map((name) => [keyOf(tokens(name).filter((x) => x !== "עמ")), { code, unit, count: count && Number(count) }]); }));
const LOAF = /^(טוסט|כריך|סנדוויץ'?|סנדביץ'?|סנדוויצ'?)$/;

// "ללא גלוטן" ו"דל לקטוז" הם חלק מהשם, ולא תוספת שמורידים. בלי גרסה כזאת לא בוחרים את הרגילה
const LESS = /^(ללא|בלי|נטולת?|נטולי|דלת?|דלי)$/, DIET = /^(גלוטן|לקטוז)$/;
const dietAt = (words) => words.findIndex((x, i) => LESS.test(x) && DIET.test(words[i + 1] ?? ""));
const dietName = { גלוטן: /(?:ללא|נטול[תי]?)\s+גלוטן/, לקטוז: /(?:ללא|דל[תי]?|נטול[תי]?)\s+לקטוז/ };
export const usualCodes = () => [...new Set(USUAL.map(([, { code }]) => code))];

const clean = (text) => text.replace(/[\u0591-\u05C7]/g, "").replace(/[׳’`´]/g, "'").replace(/[״“”]/g, '"').replace(/(\d)?\s*([½¼¾⅓⅔])/g, (_, before, part) => `${before ? `${before} ` : ""}${{ "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3" }[part]} `)
  .replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\s*\/\s*(\d)/g, "$1/$2").replace(/(\d)(?=[א-ת])/g, "$1 ").replace(/(^|\s)ו-\s*(?=\d)/g, "$1, ").replace(/(^|\s)כ-?(?=\d)/g, "$1").replace(/(^|\s)[x×](?=\d)/gi, "$1").replace(/(\d)\s*אחוז(ים)?/g, "$1%").replace(/(^|\s)(ללא|בלי|נטול|דל)-(?=(?:גלוטן|לקטוז)(?![א-ת]))/g, "$1$2 ");

function plainNumber(word) {
  if (/^\d+(\.\d+)?$/.test(word)) return Number(word);
  const part = word.match(/^(\d+)\/(\d+)$/);
  if (part && Number(part[2])) return Number(part[1]) / Number(part[2]);
  return NUMBERS[word] ?? PARTS[word];
}
const andPart = (word) => (word?.startsWith("ו") ? PARTS[word.slice(1)] : undefined);
// המספר שמתחיל במילה at. "שלושת רבעי", "2 וחצי", "1 1/2", "שתים עשרה"
function numberAt(words, at) {
  if (words[at] === "שלושת" && /^רבעי/.test(words[at + 1] ?? "") || words[at] === "שלושה" && words[at + 1] === "רבעים") return { value: 0.75, size: 2 };
  let value = plainNumber(words[at]), size = 1;
  if (value === undefined) return null;
  if (words[at + 1] === "עשרה" && value < 10 && NUMBERS[words[at]]) { value += 10; size++; }
  const next = words[at + size], part = andPart(next) ?? (/^\d+\/\d+$/.test(next ?? "") && Number.isInteger(value) ? plainNumber(next) : undefined);
  if (part !== undefined && part < 1) { value += part; size++; }
  return { value, size };
}

// מוציאה את הכמות מהמילים. מה שנשאר הוא השם. number: מה שכתבו, unit: מידה, weight: גרמים
function amountOf(all) {
  const words = [...all], found = { vague: false };
  const take = (at, size) => { words.splice(at, size); if (words[at] === "של") words.splice(at, 1); };
  for (let i = 0; i < words.length; i++) if (VAGUE.has(words[i])) { found.vague = true; words.splice(i--, 1); }
  for (let i = 0; i < words.length; i++) {
    const number = numberAt(words, i) ?? (i === 0 && words.length > 1 && WEIGHTS[words[0]] === 1000 ? { value: 1, size: 0 } : null), unitWord = words[number ? i + number.size : i];
    if (!number && !(unitWord in UNITS && (i === 0 || i === words.length - 1) && words.length > 1)) continue;
    let size = number?.size ?? 0, value = number?.value;
    if (unitWord in WEIGHTS) { found.grams = value * WEIGHTS[unitWord]; found.volume = VOLUME.has(unitWord); size++; }
    else if (unitWord in UNITS) {
      found.unit = UNITS[unitWord]; size++;
      if (value !== undefined) found.written = true;
      // "כוס וחצי", "כפית אחת", "כוס גדולה"
      const after = andPart(words[i + size]), one = number ? undefined : NUMBERS[words[i + size]];
      if (after !== undefined) { value = (value ?? 1) + after; size++; } else if (one !== undefined) { value = one; size++; }
      if (words[i + size] in SIZES) { found.size = SIZES[words[i + size]]; size++; }
      value ??= 1; found.written = true;
    }
    if (found.grams === undefined) found.number = value;
    take(i, size);
    break;
  }
  if (!found.size && words.length > 1 && words.at(-1) in SIZES) found.size = SIZES[words.pop()];
  // "פרוסת פיצה" היא "משולש" במאגר
  if (found.unit === "פרוסה" && words[0] === "פיצה") found.unit = "משולש";
  return { words, ...found };
}

const AVOID = /מיובש|אבק|לא מבושל|קמח|תינוקות|יבש|דיאט|נטול|מסוכר|חלב אם|תרכיז|ללא גלוטן|לפסח|ללא סוכר|תחליף|עם עצם|עם עצמות|קליפה וגרעין/;
// תוספת אחרי "עם" בלי כמות: כף או כפית רק למה שמורחים, יוצקים או מפזרים. לשאר המידה הרגילה של המאכל. חלב הוא תוספת קטנה רק בשתייה חמה
const SPREAD = /^(ממרח|רוטב|מטבל|ריבה|דבש|חמאה|חמאת|מרגרינה|שמן|מיונז|קטשופ|חרדל|סירופ|סילאן|טחינה|סלט טחינה|פסטו|שמנת|גבינת שמנת|גבינה לבנה|גבינת קוטג'|לאבנה|סלט חומוס|סוכר|קקאו|שומשום|אבוקדו|גבינה בולגרית|גבינת פטה)(?=[\s,]|$)|גרנולה/;
const WHOLE = /^(אבוקדו|גבינה בולגרית|גבינת פטה)/, OLIVES = /^זיתים/, SOME_OLIVES = 5;
const MILK = /^(חלב \d|משקה (סויה|שקדים|שיבולת שועל))/, HOT = /^(קפה|נס|תה|אספרסו|הפוך|קפוצ'ינו|לאטה|אמריקנו|מקיאטו)$/, MILK_SPOON = 10;
const hostOf = (words) => (words.some((x) => HOT.test(x)) ? "hot" : "food");
// אבקות חלבון: רק כשכתבו אבקה או חלבון, או את השם באנגלית
const POWDER = /ISOLATE|CONCENTRATE|PROTEIN|Whey|חלבון.*אבקה/i, asksPowder = (words) => words.some((x) => /^(אבק|חלבון|פרוטאין)|[a-z]/i.test(x));
// במאגר "משקה סויה", ולא "חלב סויה"
const plantMilk = (words) => words.map((x, i) => (x === "חלב" && (/^(סוי+ה|שקד.*)$/.test(words[i + 1] ?? "") || (words[i + 1] === "שיבולת" && words[i + 2] === "שועל")) ? "משקה" : x));
// "לבנה" בתחילת השם היא לאבנה, ולא "לבן". ב"גבינה לבנה" היא הצבע
const labane = (words) => (words[0] === "לבנה" ? ["לאבנה", ...words.slice(1)] : words);
const tooGeneral = (words) => WRITTEN.get(keyOf(words))?.code === "";
const FIRST = ["יחידה", "יחידה בינונית", "פרוסה בינונית", "פרוסה", "עיגול/כדור", "מנה בינונית", "מנה", "משולש", "גביע", "ספל", "כוס", "פחית", "שקית", "יחידה קטנה", "יחידה גדולה", "מנה קטנה", "מנה גדולה", "כף", "כף גדושה", "כף שטוחה", "כפית", "ריבוע/ קוביה"];

// בצילום: מילים שאפשר לחפש בלעדיהן, ומה לא יכול להתקבל אז. "ברוקולי מבושל" לא יהפוך לברוקולי טרי
const CUT = /^(קצוצ|פרוס|חתוכ|מגורד|מגוררת|קלופ|שלמ|קוביו?|ביתי|רגיל)$/, FRESH = /^(טרי|חי)$/, COOKED = /^(מבושל|אפוי|צלוי|מאוד|קלוי)ת?$|^ב?גריל$/;
const RAW_FOOD = /(?<![א-ת])(טרי|טריה|טריים|טריות|חי|לא מבושל)(?![א-ת])/, COOKED_FOOD = /(?<!לא )מבושל|אפוי|אפויים|צלוי|צלויים/, DRY = /יבש|לא מבושל/, SKIN = /(?<!ללא |בלי )עור(?![א-ת])/;
// תוספת, עיבוד או מותג שלא נזכרו בשם
const EXTRA = /(?<!ללא |בלי |תוספת )(שמן|מרגרינה|חמאה|רוטב|ממולא)|(?<![א-ת])עם (?!מלח|קליפה)|כבוש|(?<!או )משומר|מטוגנ|מטוגן|מונבט|על בסיס|מקדונלדס|טבעול|מן הצומח|מתערובת/;
// "דג סלמון", "בשר עוף": המאכל עצמו במילה השנייה. לבד הן כלליות מדי
const GENERIC = ["דג", "בשר", "עופ"], BEFORE = [...GENERIC, "כדורי", "סלט", "גבינת", "אטרי", "תות"];

// "באורז" ו"אורז" הם אותו מרכיב
const bare = (words) => words.map((x, i) => (i > 0 && x.length > 3 && x.startsWith("ב") && !COOKED.test(x) ? x.slice(1) : x));
const USUAL_CODES = new Set(usualCodes());
// מה מותר שיהיה בשם הכללי ולא בשם המוצר: רק הכנה, מלח ושמן. מילה אחרת היא מאכל אחר, כמו "חריף" או "בטעם"
const PLAIN = /^(?!שמנת$)(מבושל|אפוי|צלוי|קלוי|מאוד|טרי|ביתי|עמ|ללא|בלי|תוספת|מלח|ב?שמנ?|סויה|זית|קנולה|שומנ?|בבישול|ה?בית|בשר)(ת|ה)?$/;
const DRY_COOKED = /יבש(?:ה|ים|ות)?,? (?=מבושל)/, notDry = (name) => name.replace(DRY_COOKED, "");
const percents = (name) => (name.match(/\d+(?:\.\d+)?(?=\s*%)/g) ?? []).join();
// התוצאה שנבחרה היא מוצר של חברה או מאכל משומר, ולא כתבו זאת: אותו מאכל בגרסה הכללית, אם יש. קודם בלי שמן.
// מוצר מהרשימה שלנו, כמו חלב, נשאר
function general(best, others, asked) {
  if (!best || USUAL_CODES.has(best.code) || !isProduct(best.name, asked)) return best;
  const known = [...tokens(asked), ...tokens(best.name)].flatMap((x) => [x, ...bare(["", x]).slice(1)]).map(stem);
  const same = others().filter((x) => !isProduct(x.name, asked) && percents(x.name) === percents(best.name) && (COOKED_FOOD.test(x.name) || !COOKED_FOOD.test(best.name)) && tokens(notDry(x.name)).every((word) => known.includes(stem(word)) || PLAIN.test(word) || (word !== "שמנת" && PLAIN.test(stem(word)))));
  return same.find((x) => !EXTRA.test(x.name)) ?? same[0] ?? best;
}

// טקסט שנקטע באמצע: "עוף צלוי עם". מילת קישור בסוף לא נחשבת
const LOOSE = new Set(["עם", "בלי", "ללא", "ו", "של", "או"]);
function noLoose(words) {
  let end = words.length;
  while (end > 0 && LOOSE.has(words[end - 1])) end--;
  return words.slice(0, end);
}

// index: המאגר מוכן לחיפוש. own, recipes: רשימות
export function createReader({ index, own = [], recipes = [] }) {
  const mine = prepare(own), dishes = prepare(recipes), byCode = new Map(index.map(({ food }) => [food.code, food]));
  const all = (list, words) => search(list, words.join(" "));
  const inIndex = (words) => { const found = all(index, words); return asksPowder(words.join(" ").split(" ")) ? found : { ...found, foods: found.foods.filter((x) => !POWDER.test(x.name)) }; };
  const share = (words, name) => new Set(words.map(stem)).size / tokens(name).filter((x) => x !== "עמ").length;
  const wanted = (food, { unit, grams }) => grams !== undefined || (unit ? food.units.some(([name]) => name.startsWith(unit)) : food.units.length > 0);

  // מאכלים ומוצרים אישיים שכתוב בשמם "ללא גלוטן" או "דל לקטוז". rest: שאר המילים, וכולן צריכות להופיע בשם
  function diets(words) {
    const at = dietAt(words), kind = words[at + 1], rest = tokens([...words.slice(0, at), ...words.slice(at + 2)].join(" ")).filter((x) => x !== "עמ").map(stem);
    const has = (name) => dietName[kind].test(name), wordsOf = (name) => tokens(name.replace(dietName[kind], " ")), score = (name) => rest.filter((x) => wordsOf(name).map(stem).includes(x)).length;
    const list = [...own.filter((x) => has(x.name)).map((x) => ({ own: x })), ...index.filter(({ food }) => has(food.name) && !/^תמ"ל|אבקה|יבש|לא אפוי|לא מבושל/.test(food.name)).map(({ food }) => ({ food }))].map((x) => ({ ...x, name: (x.own ?? x.food).name }));
    return { rest, list, score, wordsOf, low: /^דל/.test(words[at]) };
  }
  function findDiet(words) {
    const { rest, list, score, wordsOf, low } = diets(words);
    if (!rest.length) return null;
    // המאכל עצמו בתחילת השם. "דגני בוקר, קורנפלקס" הוא קורנפלקס
    const found = list.find(({ name }) => { const has = wordsOf(name.replace(/^דגני בוקר,/, "")).map(stem); return score(name) === rest.length && has[0] === rest[0]; });
    if (!found) return null;
    const { name, ...pick } = found, extra = wordsOf(name.replace(/^דגני בוקר,/, "").split(",")[0]).some((x) => !rest.includes(stem(x)) && !PLAIN.test(x) && !/^לבנ|\d/.test(x)) || /בסיס/.test(name);
    return { ...pick, unsure: extra || (!low && /דל[תי]? לקטוז/.test(name)) };
  }

  // tight: רק התאמה שמכסה את רוב השם, כדי לא לחבר שני מאכלים למאכל אחד שלא כתבו
  function find(words, amount, tight) {
    if (dietAt(words) >= 0) return findDiet(words);
    const query = labane(plantMilk(tokens(words.join(" ")))).filter((x) => x !== "עמ"), text = [query.join(" ")];
    if (!query.length || query.every((x) => x.length < 2)) return null;
    const key = keyOf(query), [ownFood] = mine.filter(({ words: w }) => keyOf(w.map((x) => x.word)) === key);
    if (ownFood) return { own: ownFood.food };
    const known = WRITTEN.get(key) ?? usual.get(key);
    if (known?.code === "") return null;
    const food = known && byCode.get(known.code);
    if (food && (!amount.unit || wanted(food, amount))) return { food, unit: known.unit, count: known.count };
    const inMine = all(mine, text);
    if (inMine.foods.length && !inMine.close && share(query, inMine.foods[0].name) >= 0.5) return { own: inMine.foods[0] };
    const canServe = amount.grams === undefined && (!amount.unit || amount.unit === "מנה"), dish = canServe && !all(dishes, text).close && all(dishes, text).foods[0];
    if (dish && query.length > 1 && share(query, dish.name) >= 0.6 && stem(tokens(dish.name)[0]) === stem(query[0])) return { recipe: dish };
    const { foods, close } = inIndex(text);
    if (!close && foods.length) {
      const starts = (x) => query.some((word) => stem(word) === stem(tokens(x.name)[0]));
      // "פירה" היא תחילת המילה "פירות". התאמה לחלק ממילה מסומנת
      const whole = (x) => { const has = new Set(tokens(x.name).map(stem)), plain = bare(query); return query.every((word, i) => has.has(stem(word)) || has.has(stem(plain[i]))); };
      const score = (x, i) => i + (starts(x) ? 0 : 40) + (AVOID.test(x.name) ? 60 : 0) + (wanted(x, amount) ? 0 : 25), ranked = (list) => list.map((x, i) => [score(x, i), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x), [first] = ranked(foods.slice(0, 60));
      const best = general(first, () => ranked([...foods, ...inIndex([bare(query).join(" ")]).foods]).filter((x) => starts(x) === starts(first) && (whole(x) || !whole(first)) && wanted(x, amount) >= wanted(first, amount) && AVOID.test(notDry(x.name)) <= AVOID.test(first.name)), text[0]);
      if (dish && !wanted(best, amount) && share(query, dish.name) === 1) return { recipe: dish };
      if (!tight || (share(query, best.name) >= 0.6 && stem(tokens(best.name)[0]) === stem(query[0]))) return food && !starts(best) ? { food, unit: known.unit } : { food: best, unsure: !starts(best) || !whole(best) };
    }
    if (tight) return null;
    if (dish) return { recipe: dish };
    // שגיאת כתיב: קודם המילים הנפוצות
    const near1 = query.length === 1 && query[0].length >= 4 && [...usual].find(([name]) => name.length >= 3 && !name.includes(" ") && (near(name, query[0]) || near(name, stem(query[0]))));
    if (near1 && byCode.get(near1[1].code)) return { food: byCode.get(near1[1].code), unit: near1[1].unit, unsure: true };
    if (inMine.foods.length) return { own: inMine.foods[0], unsure: true };
    if (foods.length) return { food: foods.find((x) => !AVOID.test(x.name)) ?? foods[0], unsure: true };
    // "הלחם": ה' הידיעה
    return query[0].length >= 4 && query[0].startsWith("ה") ? find([query[0].slice(1), ...query.slice(1)], amount) : null;
  }

  function unitOf(food, { unit, size, number, host, usualUnit }) {
    // "עם 2 חמאה" הן כפות, אבל "עם חצי אבוקדו" הוא חצי אבוקדו
    const fit = (name) => food.units.findIndex(([x]) => x === name), start = (name) => food.units.findIndex(([x]) => x.startsWith(name));
    const pick = (list) => list.find((i) => i >= 0) ?? -1;
    if (unit) return pick([size ? fit(`${unit} ${size}`) : -1, fit(unit), fit(`${unit} בינונית`), fit(`${unit} בינוני`), start(unit)]);
    if (size && fit(`יחידה ${size}`) >= 0) return fit(`יחידה ${size}`);
    if (number === undefined && usualUnit) return start(usualUnit);
    if (host && !(number !== undefined && WHOLE.test(food.name)) && (SPREAD.test(food.name) || (host === "hot" && MILK.test(food.name))) && pick([fit("כף"), fit("כפית")]) >= 0) return pick([fit("כף"), fit("כפית")]);
    // "במבה": יחידה של גרם אחד היא לא מנה
    const list = FIRST.map(fit).filter((i) => i >= 0), large = list.filter((i) => food.units[i][1] >= 5);
    return (number === undefined && large.length ? large : list)[0] ?? -1;
  }

  // השם המלא של מוצר אישי או מתכון, גם כשיש בו מידה, "עם" או "ו": "3 כדור של הבית"
  function named(words) {
    const number = numberAt(words, 0), key = keyOf(tokens(words.slice(number?.size ?? 0).join(" "))), same = ({ words: w }) => keyOf(w.map((x) => x.word)) === key;
    if (!key) return null;
    const own1 = mine.find(same), dish = !own1 && dishes.find(same);
    return own1 || (dish && key.includes(" ")) ? { found: own1 ? { own: own1.food } : { recipe: dish.food }, number: number?.value } : null;
  }

  // שורה אחת. notes: מה כדאי לבדוק. amount ריק: צריך להשלים
  function row(text, words, host) {
    const whole = named(words);
    if (whole) return { text, state: "ok", ...fill(whole.found, { number: whole.number }) };
    const amount = amountOf(words), found = words.length === 1 && words[0] in UNITS ? null : find(amount.words, amount); // "כוס" לבד היא לא מאכל
    if (!found) return { text, state: "unknown", hint: amount.words.join(" "), ...(amount.number !== undefined && { number: amount.number }) };
    return { text, state: "ok", ...fill(found, { ...amount, host }) };
  }
  // count: "כריך" הוא 2 פרוסות, ו"2 כריכים" הם 4
  function fill({ own: mineFood, recipe, food, unit: usualUnit, count, unsure }, amount = {}) {
    const notes = [], { number, unit, grams, vague } = amount, given = number !== undefined || grams !== undefined;
    if (unsure) notes.push("לא מצאנו בדיוק את מה שכתבת. כדאי לבדוק שזה המאכל.");
    let pick, n, at = "";
    if (recipe) { pick = { recipe: recipe.id }; n = number ?? 1; }
    else if (mineFood) {
      pick = { own: mineFood.id }; const byGram = mineFood.unit === GRAM;
      n = byGram ? grams : grams === undefined ? number ?? 1 : undefined;
      if (n === undefined) notes.push(byGram ? "הערכים שהזנת הם לפי גרמים. כמה גרם?" : `הערכים שהזנת הם לפי ${mineFood.unit}. כמה?`);
    } else {
      pick = { food: food.code };
      if (amount.host === "hot" && !given && !unit && MILK.test(food.name) && !food.units.some(([name]) => name === "כף")) n = MILK_SPOON; // אין במאגר כף למשקאות מהצומח. לפי כף חלב
      else if (grams !== undefined) { n = grams; if (amount.volume) notes.push("חישבנו כל מ״ל כגרם אחד."); }
      else {
        const olives = amount.host && !given && !unit && OLIVES.test(food.name), i = unitOf(food, { ...amount, usualUnit, ...(olives && { number: SOME_OLIVES }) });
        if (i < 0) notes.push(unit ? `אין במאגר משקל של ${unit} למאכל הזה. כמה גרם?` : "אין במאגר משקל של יחידה. כמה גרם?");
        else { at = String(i); n = count && !unit ? (number ?? 1) * count : number ?? (olives ? SOME_OLIVES : 1); }
      }
    }
    if (n !== undefined && (!given || vague)) notes.push("לא כתבת כמות מדויקת. זו הצעה שלנו.");
    return { pick, unit: at, amount: n, notes };
  }

  // "קפה עם חלב", "קפה בלי סוכר"
  function phrase(all, host, nested) {
    const words = noLoose(all);
    if (!words.length) return [];
    const text = words.join(" "), amount = amountOf(words);
    const glue = words.findIndex((x, i) => i > 0 && x === "עם"), without = words.findIndex((x, i) => i > 0 && (x === "בלי" || x === "ללא") && !DIET.test(words[i + 1] ?? ""));
    // "טוסט גבינה" הוא "טוסט עם גבינה צהובה"
    if (glue < 0 && without < 0 && words.length > 1 && LOAF.test(amount.words[0]) && dietAt(words) < 0 && !named(words) && !(find(amount.words, amount, true)?.food)) {
      const at = words.findIndex((x) => LOAF.test(x)) + 1, filling = words.slice(at);
      if (filling.length && !/^ב(לחם|לחמני|פית|באגט|טורטי)/.test(filling[0])) return phrase([...words.slice(0, at), "עם", ...(/^טוסט/.test(words[at - 1]) && filling.join() === "גבינה" ? ["גבינה", "צהובה"] : filling)], host, nested);
    }
    const tight = (glue < 0 && without < 0) || named(words) || words[glue + 1] === "לבנה" ? null : find(amount.words, amount, true);
    // "אורז עם עוף": שני מאכלים מוכרים, ולא מתכון שיש בו גם דברים אחרים
    const both = tight?.recipe && glue > 0 && [words.slice(0, glue), words.slice(glue + 1)].every((part) => { const key = keyOf(tokens(amountOf(part).words.join(" "))); return WRITTEN.get(key)?.code || usual.has(key); }) && !tokens(tight.recipe.name).every((x) => /^(מהיר|קל|ביתי|עמ)$/.test(x) || words.some((word) => stem(word) === stem(x)));
    if ((glue < 0 && without < 0) || named(words) || (tight && !both)) return [row(text, words, host)];
    if (without >= 0 && (glue < 0 || without > glue)) {
      const rows = phrase(words.slice(0, without), host, nested), last = rows.at(-1);
      if (!last) return [];
      return [...rows.slice(0, -1), { ...last, text: `${last.text} ${words.slice(without).join(" ")}`, ...(last.notes && { notes: [...last.notes, `לא הוספנו: ${words.slice(without + 1).join(" ")}.`] }) }];
    }
    // "קפה עם סוכר עם חלב": שניהם בקפה
    let first = words.slice(0, glue);
    // "פסטה עם רוטב ללא גלוטן": אין רוטב כזה במאגר, ולכן גם הפסטה לא הופכת לפסטה מחיטה
    const last = words.slice(glue + 1), free = dietAt(last);
    if (free >= 0 && last[free + 1] === "גלוטן" && dietAt(first) < 0 && !findDiet(amountOf(last).words)) first = [...first, last[free], last[free + 1]];
    const next = nested && host === "hot" ? host : hostOf(first);
    return [row(first.join(" "), first, host), ...phrase(words.slice(glue + 1), next, true)];
  }

  // "ו" החיבור פותחת שורה חדשה, חוץ ממאכל אחד שזה השם שלו
  function pieces(all) {
    // "ביצה ו לחם", וגם "ביצה ו" שנקטע: ו' לבד רק מפרידה
    const at = all.findIndex((x) => /^ו[-–]?$/.test(x));
    if (at >= 0) return [...pieces(all.slice(0, at)), ...pieces(all.slice(at + 1))];
    const words = noLoose(all);
    if (!words.length) return [];
    const amount = amountOf(words);
    if (words.slice(1).some((x) => x.startsWith("ו")) && (named(words) || find(amount.words, amount, true))) return [words];
    const list = [[]];
    words.forEach((word, i) => {
      const before = words[i - 1], attached = andPart(word) !== undefined && (plainNumber(before ?? "") !== undefined || before in UNITS || before in WEIGHTS);
      if (i > 0 && word.startsWith("ו") && word.length > 2 && !VAV.test(word) && !attached) list.push([word.slice(1)]); else list.at(-1).push(word);
    });
    return list.filter((x) => x.length);
  }

  function read(text) {
    const rows = [];
    for (const sentence of clean(text.slice(0, MAX_TEXT)).split(/[\n;!?]|\.(?=\s|$)/)) {
      let not = false; // השלילה נמשכת עד סוף המשפט, או עד "אבל", "רק" או "אכלתי"
      for (const part of sentence.split(/[,+•*]|(?:^|\s)[-–](?=\s)|(?<=\s)&(?=\s)/)) {
        const words = part.replace(/[()[\]:]/g, " ").replace(/(^|\s)["']+|["](?=\s|$)/g, " ").trim().split(/\s+/).filter(Boolean);
        if (!words.length) continue;
        let host; // "קפה עם סוכר וחלב": גם מה שאחרי ו' הוא תוספת
        for (const piece of pieces(words)) {
          const text1 = piece.join(" ");
          let left = piece;
          const no = left.findIndex((x) => x === "לא"), clear = no >= 0 && (NOT_EATEN.test(left[no + 1] ?? "") || no === 0);
          if (AGAIN.test(left[0])) { not = false; host = undefined; }
          if (clear) {
            // "לא גמרתי את הלחם": אכלו חלק, ולא ברור כמה
            if (left.length === 1 || /^(גמרתי|סיימתי|הכול|הכל)$/.test(left[no + 1])) { rows.push({ text: text1, state: "unknown", hint: left.slice(no + 2).filter((x) => !FILLERS.has(x)).join(" ") }); continue; }
            const turn = left.findIndex((x, i) => i > no + 1 && /^(אלא|רק|אבל)$/.test(x));
            rows.push({ text: left.slice(0, turn < 0 ? undefined : turn).join(" "), state: "skipped", hint: left.filter((x, i) => i !== no && !NOT_EATEN.test(x) && !FILLERS.has(x) && (turn < 0 || i < turn)).join(" ") });
            if (turn < 0) { not = true; continue; }
            not = false; left = left.slice(turn + 1);
          }
          left = left.filter((x, i, list) => !FILLERS.has(x) && !/^(אבל|אלא|כן)$/.test(x) && !(MEAL_WORDS.has(x) && /ארוחת$/.test(list[i - 1] ?? "")));
          if (!left.length) continue;
          if (not) { rows.push({ text: text1, state: "skipped", hint: left.join(" ") }); continue; }
          rows.push(...phrase(left, host));
          if (left.indexOf("עם") > 0) host = hostOf(left.slice(0, left.indexOf("עם")));
        }
      }
    }
    return rows.slice(0, MAX_ROWS);
  }

  // לתיקון של שורה: קודם מוצרים אישיים, אחר כך מתכונים ומאכלים. אם אין הכול ביחד, לפי פחות מילים
  function options(text, count = 8) {
    const plain = text.trim().split(/\s+/);
    if (dietAt(plain) >= 0) { const { list, score } = diets(plain); return list.map((x, i) => [score(x.name), i, x]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, count).map(([, , { name, ...pick }]) => pick); }
    const asked = labane(plantMilk(tokens(text))).filter((x) => x !== "עמ" && !/^\d/.test(x));
    // כללי מדי: מציעות פשטידות או פירות. במאגר כתוב "פשטידת תרד"
    const words = tooGeneral(asked) ? [/^פשטיד/.test(asked[0]) ? "פשטידת" : "פירות"] : asked;
    const from = (part) => {
      const key = keyOf(part), known = WRITTEN.get(key) ?? usual.get(key), first = known && byCode.get(known.code), foods = inIndex(part).foods.filter((x) => x !== first);
      return [...all(mine, part).foods.map((x) => ({ own: x })), ...(first ? [{ food: first }] : []), ...all(dishes, part).foods.slice(0, 2).map((recipe) => ({ recipe })), ...[...foods.filter((x) => !AVOID.test(x.name)), ...foods.filter((x) => AVOID.test(x.name))].map((food) => ({ food }))].slice(0, count);
    };
    for (let size = words.length; size > 0; size--) {
      for (let at = 0; at + size <= words.length; at++) { const list = from(words.slice(at, at + size)); if (list.length) return list; }
    }
    const bare = words.filter((x) => x.length > 3 && x.startsWith("ה")).map((x) => x.slice(1));
    return bare.length ? from(bare) : [];
  }
  // שם אחד מצילום ארוחה (NUT-11), מול המאגר בלבד. רק התאמה בטוחה: כל מילה בשם, והמאכל עצמו בתחילת השם.
  // עדיף מבושל על פני יבש או לא מבושל, ובלי תוספות שלא נראו. null: אין התאמה
  function match(name) {
    const base = (x) => stem(x).replace(/^(מבושל|אפוי|צלוי|קלוי)ת$/, "$1"), words = labane(plantMilk(tokens(name)));
    if (tooGeneral(words)) return null;
    const keep = (...without) => words.filter((x) => !without.some((test) => test.test(stem(x))));
    const isFresh = words.some((x) => FRESH.test(stem(x))), isCooked = words.some((x) => COOKED.test(stem(x)));
    const fits = (food) => (!isCooked || (COOKED_FOOD.test(food.name) && !DRY.test(food.name.replace(/יבשי?ם?, מבושל/, "")))) && !(isFresh && COOKED_FOOD.test(food.name)) && !SKIN.test(food.name);
    for (const query of [keep(CUT), words, keep(CUT, FRESH, COOKED)]) {
      const asked = query.map(base);
      if (!query.length || asked.every((x) => x.length < 2 || GENERIC.includes(x) || COOKED.test(x))) continue;
      const known = byCode.get(usual.get(keyOf(query))?.code);
      if (known && fits(known)) return known;
      const plain = bare(query).map(base), sure = (food) => { const has = tokens(food.name).map(base); return asked.every((x, i) => has.includes(x) || has.includes(plain[i])) && (has[0] === asked[0] || (BEFORE.includes(has[0]) && has[1] === asked[0])); };
      const { foods, close } = inIndex([query.join(" ")]), all1 = close ? [] : foods.filter(sure), more = () => inIndex([bare(query).join(" ")]).foods.filter((x) => sure(x) && !SKIN.test(x.name) && !AVOID.test(notDry(x.name)) && (!isCooked || COOKED_FOOD.test(x.name)) && !(isFresh && COOKED_FOOD.test(x.name))), dry = all1.some((x) => DRY.test(x.name));
      const allowed = (x) => fits(x) && (!AVOID.test(x.name.replace(/יבשי?ם?, מבושל/, "")) || query.some((word) => AVOID.test(word)));
      const score = (x, i) => i + (EXTRA.test(x.name) && !query.some((word) => EXTRA.test(word)) ? 1000 : 0) + (dry && !isFresh && !COOKED_FOOD.test(x.name) ? 500 : 0);
      const ranked = (list) => list.filter(allowed).map((x, i) => [score(x, i), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x), found = ranked(all1);
      if (found.length) return general(found[0], () => [...found, ...more()], name);
    }
    return null;
  }
  return { read, options, fill, match };
}
