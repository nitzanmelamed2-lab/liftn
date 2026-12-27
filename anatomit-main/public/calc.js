// פונקציות חישוב טהורות: בלי DOM ובלי אחסון.
export const UNITS = { g: 'גרם', u: 'יחידות', s: 'פרוסות', tsp: 'כפיות', tbsp: 'כפות', cup: 'כוסות', p: 'מנות' };

export const round = (n, d = 1) => { const k = 10 ** d; return Math.round((n + Number.EPSILON) * k) / k; };
export const gramsOf = (food, unit, q) => (food.units[unit] || 0) * q;

export function macros(food, unit, q) {
  const k = gramsOf(food, unit, q) / 100;
  return { kcal: food.kcal * k, p: food.p * k, c: food.c * k, f: food.f * k };
}
export const sum = list => list.reduce(
  (a, m) => ({ kcal: a.kcal + m.kcal, p: a.p + m.p, c: a.c + m.c, f: a.f + m.f }),
  { kcal: 0, p: 0, c: 0, f: 0 });

// כמה מהמוצר החלופי צריך כדי להגיע לאותן קלוריות. null כשלמוצר אין קלוריות.
export function equivalentQty(food, unit, kcal) {
  const per = macros(food, unit, 1).kcal;
  if (!(per > 0) || !(kcal > 0)) return null;
  const q = kcal / per;
  return unit === 'g' ? Math.max(1, Math.round(q)) : Math.max(0.1, round(q, 1));
}

// יעדים בגרמים לפי אחוזים מהקלוריות
export const macroGoals = g => ({
  p: g.kcal * g.p / 400, c: g.kcal * g.c / 400, f: g.kcal * g.f / 900 });

const key = items => JSON.stringify(items.map(i => [i.fid, i.unit, i.q]));
export function mealStatus(items, base) {
  const done = items.filter(i => i.done).length;
  if (!done) return 'none';
  if (done < items.length) return 'partial';
  return key(items) === key(base) ? 'eaten' : 'changed';
}

export const dayKey = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const shiftDay = (k, n) => { const d = parseDay(k); d.setDate(d.getDate() + n); return dayKey(d); };

const norm = s => s.replace(/["'׳״`’]/g, '').toLowerCase().trim();
export function search(foods, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return foods.map(f => {
    const n = norm(f.name);
    if (!words.every(w => n.includes(w))) return null;
    return { f, score: n.startsWith(words[0]) ? 0 : n.includes(' ' + words[0]) ? 1 : 2 };
  }).filter(Boolean).sort((a, b) => a.score - b.score).map(x => x.f);
}

// יעד קלוריות יומי למבוגרים: נוסחת Mifflin-St Jeor כפול רמת פעילות.
// בירידה: עד 500 קלוריות ועד 20% פחות מהשמירה, והיעד אף פעם לא מתחת לרצפה.
export const ACTIVITY = { low: ['בעיקר ישיבה', 1.2], light: ['פעילות קלה, 1-3 פעמים בשבוע', 1.375], mid: ['פעילות בינונית, 3-5 פעמים בשבוע', 1.55], high: ['פעילות רבה, 6-7 פעמים בשבוע', 1.725] };
export function dailyTarget({ sex, age, cm, kg, act, goal }) {
  const keep = (10 * kg + 6.25 * cm - 5 * age + (sex === 'm' ? 5 : -161)) * ACTIVITY[act][1];
  const thin = kg / (cm / 100) ** 2 < 18.5, floor = sex === 'm' ? 1500 : 1200;
  const t = goal === 'gain' ? keep + 300 : goal === 'loss' && !thin ? Math.max(keep - 500, keep * 0.8) : keep;
  return { kcal: Math.max(floor, Math.round(t / 50) * 50), thin };
}

// חלבון לפי משקל הגוף ורמת הפעילות (גרם לק"ג), ולא כאחוז קבוע מהקלוריות.
// במשקל גבוה מחשבים לפי BMI 27.5, כדי שלא ייצא יעד מוגזם. מחזיר אחוזים שלמים, סכומם 100.
const PROTEIN = { low: 1.2, light: 1.4, mid: 1.8, high: 2 };
export const PROTEIN_OLD = { ...PROTEIN, mid: 1.6, high: 1.8 }; // רק לזיהוי יעדים שחושבו בגרסה קודמת
export function dailySplit({ cm, kg, act }, kcal, table = PROTEIN) {
  const g = Math.min(kg, 27.5 * (cm / 100) ** 2) * table[act];
  const p = Math.min(35, Math.max(12, Math.round(g * 400 / kcal))), f = 28;
  return { p, c: 100 - p - f, f };
}

// התאמת התפריט ליעד גבוה יותר: מגדילים כמויות ומעגלים לכמות שנוח למדוד.
// ירקות ומה שב-keep נשארים כמו שהם. לא מקטינים אף פעם, ולא יותר מפי 3.5.
const STEP = { g: 10, u: 1, s: 1, tbsp: 0.5, tsp: 0.5, cup: 0.5 };
export function scaleMenu(menu, foodOf, goal, keep = [], protein = null) {
  const kcal = i => macros(foodOf(i.fid), i.unit, i.q).kcal;
  const total = l => l.flatMap(m => m.items).reduce((a, i) => a + kcal(i), 0);
  const base = total(menu);
  if (goal - base <= 200) return menu;
  const free = (m, i) => !keep.includes(m.id) && foodOf(i.fid).group !== 'veg';
  const still = menu.flatMap(m => m.items.filter(i => !free(m, i))).reduce((a, i) => a + kcal(i), 0);
  const isP = i => ['dairy', 'meat'].includes(foodOf(i.fid).group), lim = x => Math.min(3.5, Math.max(1, x));
  const prot = i => macros(foodOf(i.fid), i.unit, i.q).p, add = (l, fn) => l.reduce((a, i) => a + fn(i), 0);
  const moving = menu.flatMap(m => m.items.filter(i => free(m, i))), P = moving.filter(isP), O = moving.filter(i => !isP(i));
  const even = (goal - still) / (base - still);
  let kp = even, ko = even;
  if (protein) { // שתי משוואות: קלוריות וחלבון. מקדם אחד למוצרי חלבון ומקדם אחד לכל השאר
    const A = add(P, kcal), B = add(O, kcal), a = add(P, prot), b = add(O, prot), K = goal - still;
    const R = protein - menu.flatMap(m => m.items.filter(i => !free(m, i))).reduce((s, i) => s + prot(i), 0);
    kp = lim((R * B - K * b) / (a * B - A * b)); ko = lim((K - kp * A) / B); kp = lim((K - ko * B) / A);
  } else kp = ko = Math.min(2.5, even);
  const capped = kp >= 3.5 && ko >= 3.5 || !protein && even > 2.5;
  const out = menu.map(m => ({ ...m, items: m.items.map(i => ({ ...i, q: free(m, i) ? Math.max(i.q, round(Math.round(i.q * (isP(i) ? kp : ko) / STEP[i.unit]) * STEP[i.unit], 1)) : i.q })) }));
  if (capped) return out;
  // העיגול מזיז קצת את הסכום: מתקנים צעד אחד, לכל היותר, בכל מוצר
  const left = out.flatMap((m, a) => m.items.map((i, b) => ({ i, min: menu[a].items[b].q, ok: free(m, i) }))).filter(x => x.ok);
  for (let diff = goal - total(out); left.length;) {
    let best = null;
    for (const x of left) { const q = x.i.q + Math.sign(diff) * STEP[x.i.unit], d = diff - kcal({ ...x.i, q }) + kcal(x.i);
      if (q >= x.min && Math.abs(d) < Math.abs(best ? best.d : diff)) best = { x, q, d }; }
    if (!best) break;
    best.x.i.q = round(best.q, 1); diff = best.d; left.splice(left.indexOf(best.x), 1);
  }
  return out;
}
