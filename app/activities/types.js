// פעילות שנרשמה ביד (WRK-07, WRK-13): הסוגים, הגבולות, וההתאמה לתוכנית ולסרטונים. בלי מסך ובלי רשת.
// הרשימה כאן ובכללים (firestore.rules) זהה, ובדיקה משווה ביניהן.
export const GROUPS = [
  ["אירובי", { walk: "הליכה", run: "ריצה", bike: "אופניים", swim: "שחייה" }],
  ["עצימות גבוהה", { intervals: "אינטרוולים", hiit: "HIIT" }],
  ["סטודיו", { "studio-machines": "פילאטיס מכשירים", "studio-yoga": "יוגה", "studio-barre": "באר", "studio-weights": "אימון משקולות", "studio-full-body": "פול באדי" }],
  ["בבית", { "home-yoga": "יוגה", "home-pilates": "פילאטיס", "home-strength": "כוח" }],
  ["אחר", { other: "פעילות אחרת" }],
];
export const TYPES = GROUPS.flatMap(([, types]) => Object.keys(types));
export const isType = (type) => TYPES.includes(type);
// השם מחוץ לטופס, כשהקבוצה לא כתובה מעליו
const FULL = { "studio-yoga": "יוגה בסטודיו", "home-yoga": "יוגה בבית", "home-pilates": "פילאטיס בבית", "home-strength": "כוח בבית" };
const SHORT = Object.assign({}, ...GROUPS.map(([, types]) => types));
export const typeName = (type) => FULL[type] ?? SHORT[type] ?? "פעילות";
export const nameOf = (activity) => (activity.type === "other" && activity.label) || typeName(activity.type);

export const EFFORTS = { easy: "קל", medium: "בינוני", hard: "קשה" };
export const WITH_DISTANCE = ["walk", "run", "bike", "swim"];
export const LIMITS = { minutes: [1, 600], distanceKm: [0.1, 300], label: 40, daysBack: 30 };

export const addDays = (date, days) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10);
const isDate = (date) => /^\d{4}-\d\d-\d\d$/.test(date) && !Number.isNaN(Date.parse(date)) && addDays(date, 0) === date;
// kept: התאריך שכבר שמור. בעריכה הוא מותר גם אם עברו 30 יום
export const dateAllowed = (date, today, kept) => date === kept || (isDate(date) && date <= today && date >= addDays(today, -LIMITS.daysBack));

// ---- התוכנית השבועית ----
// רק יוגה ופילאטיס. אימון משקולות או פול באדי בסטודיו לא מסמן אימון חדר כושר מהתוכנית: אין בו תרגילים וסטים (WRK-13)
const FITS = { yoga: ["home-yoga", "studio-yoga"], "home-pilates": ["home-pilates"], machines: ["studio-machines"] };
export const planned = (planType) => (Object.hasOwn(FITS, planType) ? FITS[planType][0] : null);
// הרישום שמסמן את הפעילות מהתוכנית ביום הזה
export const doneFor = (list, planType, date) => list.find((x) => x.date === date && Object.hasOwn(FITS, planType) && FITS[planType].includes(x.type));
// מה שמתוכנן להיום וכבר נרשם לא מוצג כמשהו שעוד מחכה. all: מ-comingUp
export const stillAhead = (all, list, today) => all.filter((x) => !(x.type && x.in === 0 && doneFor(list, x.type, today)));
// יום עם פעילות הוא "בוצע אימון". אם מתוכנן בו משהו שעוד לא נעשה, למשל חדר כושר, הוא נשאר "מתוכנן"
export const markDays = (days, list, { sessions = [], activities = [] } = {}) => days.map((day) => {
  const waiting = day.state === "planned" && (sessions.some((s) => s.weekday === day.weekday) || activities.some((a) => a.weekday === day.weekday && !doneFor(list, a.type, day.date)));
  return !waiting && list.some((x) => x.date === day.date) ? { ...day, state: "done" } : day;
});
export const planId = (planType, date) => `${date}-${planType}`;

// ---- סרטון ----
export const videoType = (type) => ({ יוגה: "home-yoga", פילאטיס: "home-pilates" }[type] ?? "home-strength");

// רק השדות שמתאימים לסוג
export const tidy = ({ type, date, minutes, effort, distanceKm, label }) => ({ type, date, minutes, effort,
  ...(WITH_DISTANCE.includes(type) && distanceKm !== undefined && { distanceKm }), ...(type === "other" && { label }) });
export const newestFirst = (list) => [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
