// שתי המאמנות: שם, תיאור, תמונות ומשפטים. התמונות נוצרו ב-AI.
export const COACHES = {
  nitzan: { name: "ניצן", text: "רגועה ומעודדת. חוגגת איתך כל צעד." },
  lia: { name: "ליה", text: "קשוחה ועקבית. לא תיתן לך לוותר על עצמך." },
};
export const USUAL = "nitzan"; // מי מוצגת כשעוד לא נבחרה מאמנת, כמו בשיחה
export const coachPhoto = (key) => new URL(`ui/photos/${key}-cutout.webp`, import.meta.url).href;
export const coachFace = (key) => new URL(`ui/photos/thumb-${key}-upper.webp`, import.meta.url).href;

// המשפט ב"היום", בכתב יד. אושר על ידי ליה וניצן ב-29.12.2026. בלי הערות על גוף, משקל או אוכל (BOT-06).
const LINES = {
  lia: {
    today: (say) => say("קבענו להיום, ואת סוגרת את זה.", "קבענו להיום, ואתה סוגר את זה.", "קבענו להיום, וסוגרים את זה."),
    rest: () => "היום נחים. נתראה באימון הבא.", open: () => "התחלת, אז מסיימים.",
    done: () => "יפה. סיימת את מה שקבענו.", none: () => "קודם בונים תוכנית.",
  },
  nitzan: {
    today: () => "צעד אחד בכל פעם, אני איתך.", rest: () => "גם מנוחה היא חלק מהדרך.", open: () => "אפשר להמשיך בקצב שלך.",
    done: () => "איזה יופי, סיימת להיום.", none: () => "נתחיל בתוכנית, לאט ובנוח.",
  },
};
// אין משפט כשדווח כאב, ב"ללא יעדים" או כשיש כאב בשאלון, וגם כשהתשובות האלה לא ידועות: לא דוחפים מי שצריכה להיזהר.
export function coachLine(coach, when, { profile, hasPain, say }) {
  const careful = hasPain || profile.partial || profile.noTargets !== false || profile.pauseLoadChanges !== false;
  return careful ? null : LINES[coach]?.[when]?.(say) ?? null;
}
