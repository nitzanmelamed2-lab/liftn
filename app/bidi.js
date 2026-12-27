// UX-12: מספרים בתוך משפט בעברית. "80→82.5" מוצג הפוך, ואז עלייה נראית כמו ירידה.
// הסוכן מתבקש לכתוב "מ-80 ל-82.5", אבל התצוגה ברורה גם כשהוא לא עושה זאת.
const LTR = "\u2066"; // תחילת קטע משמאל לימין
const END = "\u2069";
const RTL_MARK = "\u200F";
const NUMBER = "\\d+(?:[.,:]\\d+)*%?";
const DATE = "\\d{1,2}[./]\\d{1,2}(?:[./]\\d{2,4})?";

const ARROW = /\s*(?:→|⟶|➔|➜|⇒|[-=]>)\s*/g;
// מקף עם רווחים הוא לרוב סימן פיסוק, חוץ מבין תאריכים.
const CHAIN = new RegExp(
  `(?<![\\d.,:])(?:${DATE}\\s+[-–—]\\s+${DATE}|${NUMBER}(?:(?:[-–—]|\\s*[×xX*]\\s*)${NUMBER})+)(?!\\d)`, "g");
const RANGE = /^([^\s–—×xX*-]+)\s*[-–—]\s*([^\s–—×xX*-]+)$/;

export function fixDirection(text) {
  return String(text)
    // בעברית קוראים מימין לשמאל, ולכן החץ מצביע שמאלה.
    .replace(ARROW, ` ${RTL_MARK}←${RTL_MARK} `)
    // טווח של שני מספרים נכתב במילה, כי גם בסדר הנכון הוא דו-משמעי. שאר הרצפים ("3×10") נשארים יחידה אחת.
    .replace(CHAIN, (chain) => {
      const range = RANGE.exec(chain);
      return range ? `${range[1]} עד ${range[2]}` : `${LTR}${chain}${END}`;
    });
}
