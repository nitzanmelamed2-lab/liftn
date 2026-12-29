// חיפוש מאכלים (NUT-05), בלי מסך: צורות רבים, כתיב מלא וחסר ושגיאת הקלדה אחת.
const FINALS = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
export const tokens = (text) => text.normalize("NFKC").toLowerCase().replace(/[\u0591-\u05C7'"׳״`’]/g, "").replace(/[ךםןףץ]/g, (c) => FINALS[c])
  .split(/[^\p{L}\p{N}%.]+/u).map((x) => x.replace(/^\.+|\.+$/g, "")).filter(Boolean);

// "עגבניות", "עגבנייה" ו"עגבניה" מגיעות לאותו בסיס
export function stem(word) {
  const short = word.replace(/יי/g, "י").replace(/וו/g, "ו"), base = short.replace(/(?:ימ|ות|ה)$/, "");
  return base.length >= 2 ? base : short;
}

// הבדל של אות אחת: חסרה, מיותרת, אחרת, או שתי אותיות שהתחלפו
export function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

const LEAST = 4; // אורך המילה שממנו מחפשים גם שגיאות
export const prepare = (foods) => foods.map((food) => ({ food, words: tokens(food.name).map((word) => ({ word, base: stem(word) })) }));

// ציון למילה אחת. נמוך יותר מתאים יותר, ו-null: לא מתאים
function fit(query, { word, base }, loose) {
  if (word === query.word) return 0;
  // "חלבה" היא לא צורה של "חלב"
  if (base === query.base) return (word === `${base}ה`) !== (query.word === `${base}ה`) && [word, query.word].includes(base) ? 20 : 0.5;
  if (query.word.length >= 2 && word.startsWith(query.word)) return 20;
  if (query.base.length >= 3 && /^[והבלמכש]/.test(word) && stem(word.slice(1)) === query.base) return 30;
  if (loose && query.word.length >= LEAST && (near(query.base, base) || near(query.word, word))) return 40;
  return null;
}

function find(index, query, loose) {
  const found = [];
  for (const { food, words } of index) {
    let score = 0;
    for (const part of query) {
      // מילה בתחילת השם חשובה יותר: "בננה, טריה" לפני "עוגת בננות"
      score += Math.min(...words.map((word, place) => { const points = fit(part, word, loose); return points === null ? Infinity : points + Math.min(place, 9); }));
    }
    if (score < Infinity) found.push({ food, score, words: words.length });
  }
  return found.sort((a, b) => a.score - b.score || a.words - b.words || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name, "he")).map((x) => x.food);
}

// close: לא נמצאה התאמה מדויקת, ואלה תוצאות דומות
export function search(index, text) {
  const query = tokens(text).map((word) => ({ word, base: stem(word) }));
  if (!query.length || query.every(({ word }) => word.length < 2)) return { foods: [], close: false };
  const exact = find(index, query, false);
  return exact.length ? { foods: exact, close: false } : { foods: find(index, query, true), close: true };
}
