// הבנת טקסט חופשי בעברית ("2 ביצים ופרוסת לחם") לפי מאגר המזון. פונקציות טהורות, הכול במכשיר.
const FINAL = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const fin = w => w.replace(/[ךםןףץ]/g, c => FINAL[c]).replace(/יי/g, 'י');
// צורת יחיד ורבים נפגשות: ביצה/ביצים, עגבנייה/עגבניות
const stem = w => { const x = fin(w), y = x.replace(/(ימ|ות|ה)$/, ''); return y.length >= 2 ? y : x; };
const clean = s => s.toLowerCase().replace(/["'׳״`’”“]/g, '').replace(/[\u0591-\u05c7]/g, '')
  .replace(/½/g, ' 1/2').replace(/¼/g, ' 1/4').replace(/¾/g, ' 3/4').replace(/(\d),(\d)/g, '$1.$2')
  .replace(/(\d)\s*(?:%|אחוזים|אחוז)/g, '$1% ').replace(/([\d.]+)\s*[-–]\s*([\d.]+)(?!%)/g, '$2')
  .replace(/(\d)(?=[א-ת])/g, '$1 ').replace(/([א-ת])-?(?=\d)/g, '$1 ').replace(/[-–־()[\]:!?*]/g, ' ');
const map = o => new Map(Object.entries(o).flatMap(([v, ws]) => ws.split(' ').map(w => [fin(w), v])));

const NUM = map({ 0.5: 'חצי', 0.25: 'רבע', 0.33: 'שליש', 1: 'אחד אחת', 2: 'שני שתי שניים שתיים', 3: 'שלוש שלושה', 4: 'ארבע ארבעה', 5: 'חמש חמישה', 6: 'שש שישה', 7: 'שבע שבעה', 8: 'שמונה', 9: 'תשע תשעה', 10: 'עשר עשרה' });
const UNIT = map({ g: 'גרם גרמים גר ג מל', kg: 'קג קילו', l: 'ליטר', tsp: 'כפית כפיות', tbsp: 'כף כפות', cup: 'כוס כוסות ספל', bowl: 'צלחת צלחות קערה קערת קערות', s: 'פרוסה פרוסת פרוסות', u: 'יחידה יחידת יחידות גביע גביעי גביעים קופסה קופסת קופסאות שקית שקיות כדור כדורי כדורים משולש משולשי משולשים', p: 'מנה מנת מנות' });
const SKIP = new Set('אכלתי שתיתי אכלנו היה היו גם עם של ו את קצת מעט כמה בערך בבוקר בצהריים בערב היום אחר כך ואז ארוחת בוקר צהריים ערב לארוחת על בתוך ליד מים סודה לי יחד עוד'.split(' ').map(fin));
const MOD = new Set('גדול גדולה גדולות גדולים קטן קטנה קטנות קטנים בינוני בינונית טרי טריה טרייה טריים מבושל מבושלת מבושלים אפוי אפויה בתנור בגריל על האש צלוי צלויה חתוך חתוכה חם חמה קר קרה רגיל רגילה ביתי ביתית טבעי מטוגן מטוגנת קשה רכה מקושקשת קלוי קלויה קלויים ירוק אדום צהוב טעים טעימה'.split(' ').map(fin));

// איך אנשים כותבים, ולאיזה מוצר זה מתאים
const ALIAS = `קוטג:1|גבינה לבנה,גבינה 5%:4|גבינה 3%:3|גבינה 9%:5|גבינה צהובה,גבינה צהובה 28%:6|גבינה צהובה 9%,גבינה צהובה לייט,גבינה צהובה קלה:7|בולגרית,גבינה בולגרית:8|צפתית,גבינה צפתית:9|פטה,גבינת פטה,גבינה פטה:10|מוצרלה:11|לבנה:13|יוגורט,יוגורט 3%,יוגורט לבן:15|יוגורט 1.5%:14|יוגורט חלבון,יוגורט יווני,יוגורט 0%:16|יוגורט פרו,יופלה פרו:266|מעדן חלבון,מעדן:17|חלב,חלב 3%:19|חלב 1%:18|חלב סויה,משקה סויה:20|חלב שקדים,משקה שקדים:21
ביצה,ביצת,ביצה קשה,ביצה רכה:22|חביתה,חביתת ביצה,ביצת עין,ביצה מקושקשת,מקושקשת,חביתת:272|חלבון ביצה:24|אבקת חלבון,סקופ חלבון:25|חזה עוף,עוף,חזה עוף בגריל:30|פרגית,פרגיות:31|כרעיים,שוק עוף,כרעי עוף,ירך עוף:32|שניצל,שניצל עוף:33|חזה הודו,הודו:35|פסטרמה:36|בשר טחון,בשר:37|סטייק,סינטה:38|אנטריקוט:296|קציצה,קציצת בשר,קציצות בשר:39|קבב,קבבים:40|טונה,טונה במים:41|טונה בשמן:42|סלמון:43|דניס:44|אמנון,מושט:45|דג,פילה דג,דג אפוי:297|נקניקיה:47|סלמי,נקניק:299
לחם קל:60|לחם,לחם לבן,לחם אחיד,טוסט:61|לחם מלא,לחם מחמצת,לחם חיטה מלאה,לחם דגנים:62|לחם שיפון:63|לחמנייה,לחמניה:65|פיתה:67|לאפה:69|טורטיה,טורטייה:70|פריכית,פריכיות,פריכיות אורז,פריכית אורז:71|פתית,פתיתיות,פתית כוסמין:72|אורז,אורז לבן:74|אורז מלא:75|פסטה,ספגטי,מקרוני:76|פסטה עם רוטב עגבניות,פסטה ברוטב עגבניות,פסטה ברוטב:279|פסטה עם שמנת,פסטה ברוטב שמנת,פסטה ברוטב עשיר:280|קוסקוס:77|פתיתים:78|קינואה:79|בורגול:80|כוסמת:81|תפוח אדמה,תפוחי אדמה,תפוא,תפוד:82|פירה,תפוחי אדמה פירה:284|בטטה:83|ציפס,צ׳יפס:84|תירס:85|שיבולת שועל,קוואקר,דייסת שיבולת שועל:86|קורנפלקס,דגני בוקר:87|עדשים:89|גרגירי חומוס:90|שעועית,שעועית לבנה:91|חומוס:93|בורקס:95|פיצה,משולש פיצה,משולשי פיצה,פיצה משולש:96|גחנון:98
שמן,שמן זית:110|טחינה:112|טחינה גולמית:111|אבוקדו:113|שקד:114|אגוז,אגוזי מלך,אגוז מלך:115|בוטן:117|זית,זיתים:119|מיונז:121|שמנת חמוצה,שמנת:125|גבינת שמנת,פילדלפיה:321|פלפל,גמבה:143|פלפל ממולא:320|חציל:150|קישוא:149|ברוקולי:147|כרובית:148|פטריה:152|שרי,עגבניות שרי,עגבניית שרי:142|סלט,ירקות,ירקות חתוכים,סלט ירקות,סלט ירוק,סלט ישראלי:154|סלט עם שמן זית,סלט ירקות עם שמן זית,סלט עם שמן,סלט ירקות עם שמן:302|סלט חצילים:305|מלפפון חמוץ,חמוצים:156|מרק,מרק ירקות:157
תמר,תמר מגהול:182|תות,תותים:179|רימון:183|קפה,קפה שחור,נס קפה,נס,אספרסו:200|קפה עם חלב,נס קפה עם חלב,נס עם חלב,קפה הפוך,הפוך,קפוצינו,לאטה:201|אייס קפה,אייס:315|תה:270|קפה קר:201|שוקולד,שוקולד חלב,קוביית שוקולד,קוביות שוקולד:207|שוקולד מריר,קוביית שוקולד מריר,קוביות שוקולד מריר:206|עוגיית,עוגיית שוקולד,עוגיות שוקולד,עוגיה,ביסקוויט:210|עוגה,עוגת שמרים:211|קולה,קוקה קולה:213|מיץ,מיץ תפוזים:214|יין,יין אדום:215|ארטיק:216|גלידה,כדור גלידה,כדורי גלידה,גלידת וניל:217|חטיף חלבון:218|תפוציפס,ציפס שקית,חטיף תפוחי אדמה:293|פופקורן:294|קרואסון:287|נוטלה,ממרח שוקולד,שוקולד למריחה,השחר:322|חלבה,חלווה:286|המבורגר,המבורגר בלחמנייה:273|קציצת המבורגר:285|שווארמה,שווארמה בפיתה:274|שווארמה בלאפה:325|סלט קיסר:326|בולונז,ספגטי בולונז,פסטה בולונז,פסטה עם בשר:323|ופל,וופל,ופלים:291|פלאפל בפיתה,מנת פלאפל:275|שניצל בפיתה:276|סושי:277|צולנט,חמין:319|מגדרה:317|סילאן:205`;

const words = s => clean(s).replace(/[,;.+/&](?!\d)/g, ' ').split(/\s+/).filter(Boolean);
const phrase = l => l.map(stem).join(' ');
function index(foods) {
  const m = new Map(), ids = new Map(foods.map(f => [f.id, f])), add = (s, f) => { const k = phrase(words(s)); if (k && f && !m.has(k)) m.set(k, f); };
  foods.filter(f => /^c/.test(f.id)).forEach(f => add(f.name, f)); // מוצרים אישיים קודמים
  for (const g of ALIAS.split(/[|\n]/)) { const [names, id] = g.split(/:(?=\d+$)/); names.split(',').forEach(n => add(n, ids.get(id))); }
  for (const f of foods) { add(f.name, f); add(f.name.replace(/[,(].*/, ''), f); add(f.name.replace(/[,(].*/, '').replace(/ (מבושל|מבושלת|מבושלים|מבושלות|אפוי|אפויה|צלוי|צלויה|קלוי)$/, ''), f); }
  return m;
}
const near = (a, b) => { // שגיאת הקלדה אחת
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0; while (a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};

// יחידה וכמות שיש למוצר. guess: הכמות לא נכתבה, או הומרה בקירוב
const G = { tsp: 5, tbsp: 15, cup: 240, bowl: 350, s: 30, u: 100, p: 150 };
export function portion(f, unit, q) {
  const x = amountFor(f, unit, q);
  return f.units[x.unit] ? x : { unit: 'p', q: x.q / f.units.p, guess: x.guess }; // למתכון יש רק מנות: ממירים מגרמים
}
function amountFor(f, unit, q) {
  const has = u => !!f.units[u], big = ['1', '2', '3', '4', '5'].includes(f.id);
  if (unit === 'kg' || unit === 'l') return { unit: 'g', q: (q ?? 1) * 1000 };
  if (unit === 'g') return { unit: 'g', q: q ?? 100, guess: q == null };
  if (!unit) {
    if (q >= 20 && !(f.units.u < 10)) return { unit: 'g', q };
    const small = f.units.u < 10 && has('tbsp'), whole = f.units.u >= 150 && has('tbsp') && !has('cup');
    const u = q == null ? (small || whole || big ? 'tbsp' : f.group === 'fat' && has('tsp') ? 'tsp' : null) : big ? 'tbsp' : null;
    const pick = u || (f.units.u === 1 ? 'cup' : ['u', 's', 'p', 'cup', 'tbsp', 'tsp'].find(has)) || 'g';
    return { unit: pick, q: q ?? (pick === 'g' ? 100 : pick === 'tbsp' ? 2 : 1), guess: q == null || !['u', 's', 'p'].includes(pick) };
  }
  const n = q ?? 1;
  if (unit === 'u' && f.units.u === 1 && has('cup')) return { unit: 'cup', q: n, guess: true }; // שקית במבה
  if (has(unit)) return { unit, q: n };
  if (unit === 'bowl' && has('cup')) return { unit: 'cup', q: n * 1.5, guess: true };
  if (unit === 'p' || unit === 'u' || unit === 's') { const u = ['p', 'u', 's', 'cup'].find(has); if (u) return { unit: u, q: n, guess: true }; }
  if (unit === 'tsp' && has('tbsp')) return { unit: 'tbsp', q: n / 3 };
  if (unit === 'tbsp' && has('tsp')) return { unit: 'tsp', q: n * 3 };
  if (unit === 'cup' && has('tbsp')) return { unit: 'tbsp', q: n * 16 };
  return { unit: 'g', q: Math.round(n * G[unit]), guess: true };
}

// מחזיר שורות: { fid, unit, q, guess, rest } למוצר שזוהה, או { text, q, unit } למה שלא
export function parseMeal(text, foods) {
  const idx = index(foods), keys = [...idx.keys()].filter(k => !k.includes(' ') && k.length >= 4), out = [];
  const src = clean(text).replace(/חבית(?:ה|ת)\s+(?:מ|של)\s*([\d.]+|[א-ת]+)\s+ביצ(?:ים|ה)/g, '$1 חביתות');
  for (const seg of src.split(/[\n,;+&]|\.(?!\d)|(?:^|\s)(?:וגם|ועם|ואז|פלוס)(?=\s)/)) out.push(...segment(seg.split(/\s+/).filter(Boolean), idx, keys));
  return out.map(({ f, unit, q, rest, text: t, typo }) => {
    if (!f) return { text: t, q: q ?? null, unit };
    const x = portion(f, unit, q);
    return { fid: f.id, unit: x.unit, q: Math.max(.1, Math.round(x.q * 100) / 100), guess: !!(x.guess || typo), ...(rest ? { rest } : {}) };
  });
}
function segment(t, idx, keys) {
  const items = []; let q = null, unit = null, linked = true; // linked: המילה הקודמת הייתה מוצר
  const number = w => { if (/^\d+\/\d+$/.test(w)) { const [a, b] = w.split('/'); return b > 0 ? a / b : null; } return /^\d*\.?\d+$/.test(w) ? +w : NUM.has(fin(w)) ? +NUM.get(fin(w)) : null; };
  const variants = w => [w, ...(/^ו../.test(w) ? [w.slice(1)] : []), ...(/^[בלה]../.test(w) ? [w.slice(1)] : [])];
  const find = i => {
    for (const v of variants(t[i])) for (let n = Math.min(6, t.length - i); n > 0; n--) {
      const f = idx.get(phrase([v, ...t.slice(i + 1, i + n)])); if (f) return { f, n };
    }
    return null;
  };
  const settle = () => { const l = items.at(-1); if (l && l.q == null && !l.unit && (q != null || unit)) { l.q = q; l.unit = unit; q = unit = null; } }; // "סטייק 200 גרם עם..."
  for (let i = 0; i < t.length;) {
    const w = t[i], bare = w.length > 2 && w[0] === 'ו' ? w.slice(1) : w;
    if (/%$/.test(w)) { i++; continue; }
    if (['בלי', 'ללא'].includes(w)) { i += 2; continue; }
    const m = find(i);
    if (m) { if (bare !== w && m.n && !idx.get(phrase(t.slice(i, i + m.n)))) settle(); items.push({ ...m, q, unit }); q = unit = null; linked = true; i += m.n; continue; }
    let num = number(w) ?? number(bare);
    if (num != null && num < 1 && q == null && number(w) == null && (unit || !t[i + 1] || !find(i + 1))) num += 1; // "כוס וחצי"
    if (num != null) {
      if (/^רבעי?$/.test(t[i + 1] || '') && num === 3 || (/^שלושת$/.test(w))) { q = .75; i += 2; }
      else { q = q != null && num < 1 ? q + num : num; i++; }
      linked = false; continue;
    }
    if (fin(w) === 'שלושת' && /^רבעי/.test(t[i + 1] || '')) { q = .75; i += 2; continue; }
    const u = UNIT.get(fin(w)) || UNIT.get(fin(bare));
    if (u) { unit = u; linked = false; i++; continue; }
    if (SKIP.has(fin(w)) || SKIP.has(fin(bare))) { if (/^מים|סודה$/.test(bare)) q = unit = null; linked = false; if (['עם', 'גם', 'ועם'].includes(w)) settle(); i++; continue; }
    if (linked && items.length && MOD.has(fin(w))) { i++; continue; }
    const k = stem(bare), typo = k.length >= 4 && keys.find(x => near(k, x));
    if (typo) { items.push({ f: idx.get(typo), q, unit, typo: true }); q = unit = null; linked = true; i++; continue; }
    const last = items.at(-1);
    if (linked && last) { if (last.f) last.rest = [last.rest, w].filter(Boolean).join(' '); else last.text += ' ' + w; }
    else { items.push({ text: bare, q, unit }); q = unit = null; linked = true; }
    i++;
  }
  if (q != null || unit) { // הכמות נכתבה אחרי המוצר: "חזה עוף 120 גרם"
    if (items.length > 1 && items[0].q == null && !items[0].unit && items.slice(1).every(x => x.q != null || x.unit)) items.forEach((x, n) => { const y = items[n + 1]; x.q = y ? y.q : q; x.unit = y ? y.unit : unit; });
    else { const l = items.at(-1); if (l && l.q == null) { l.q = q; l.unit ||= unit; } }
  }
  return items;
}
