import { UNITS, round, gramsOf, macros, sum, equivalentQty, macroGoals, mealStatus, dayKey, parseDay, shiftDay, search, ACTIVITY, dailyTarget, dailySplit, PROTEIN_OLD, scaleMenu } from './calc.js';
import { FOODS, GROUPS } from './foods.js';
import { MENU, SANDWICH } from './menu.js';
import { RECIPES, CATS } from './recipes.js';
import { parseMeal } from './parse.js';
import { SWAPS } from './swaps.js';
import { GUIDE, TREATS } from './guide.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n0 = n => Math.round(n).toLocaleString('he-IL');
const n1 = n => String(round(n, 1));
const clone = x => JSON.parse(JSON.stringify(x));

// ---------- נתונים: נשמרים רק במכשיר הזה ----------
const KEY = 'anatomit-v1';
const fresh = () => ({ v: 1, goals: { kcal: 1300, p: 30, c: 45, f: 25, water: 2400 }, base: null, days: {}, favs: [], hist: [], custom: [], weights: [], rfavs: [], v2: true, v3: true, v4: true, v5: true, profile: null });
// בגרסה קודמת מי שכבר היו לו נתונים סומן אוטומטית כ"ענת". מבטלים את הסימון ושואלים פעם אחת; היומן נשאר.
const guessed = x => !x.v3 && x.profile?.name === 'ענת' && x.profile.by === 'own';
// גרסה 2: יעד המים הוא 12 כוסות, כמו בהנחיות. יעד ששונה ידנית נשאר.
// יעדים שהאפליקציה חישבה בגרסה קודמת מתעדכנים לחישוב הנוכחי. אחוזים ששונו ידנית נשארים.
const same = (g, s) => ['p', 'c', 'f'].every(k => g[k] === s[k]);
const resplit = x => {
  const g = x.goals, kg = x.weights?.at(-1)?.kg;
  if (x.v5 || x.profile?.by !== 'calc' || !kg) return;
  const d = { ...x.profile, kg };
  if ((!x.v4 && same(g, { p: 30, c: 45, f: 25 })) || same(g, dailySplit(d, g.kcal, PROTEIN_OLD))) x.goals = { ...g, ...dailySplit(d, g.kcal) };
};
const upgrade = x => { resplit(x); if (!x.v2 && x.goals.water === 2000) x.goals.water = 2400; return { ...fresh(), ...x, v2: true, v3: true, v4: true, v5: true, profile: guessed(x) ? null : x.profile || null }; };
let S = fresh(), storageOk = true;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) { S = upgrade(JSON.parse(raw)); }
} catch { storageOk = false; }

// לכל יום אפשר לבחור תפריט: בסיס או כריכים
const plan = () => S.days[V.day]?.plan === 'w' ? SANDWICH : MENU;
// הכמויות גדלות לפי היעד האישי. החטיף המתוק בתפריט הכריכים נשאר עד 150 קלוריות
let scaled = {};
const fitted = () => { const w = plan() === SANDWICH, p = macroGoals(S.goals).p, k = `${w}${S.goals.kcal}/${p}`; if (scaled.k !== k) scaled = { k, menu: scaleMenu(plan(), food, S.goals.kcal, w ? ['m4'] : [], p) }; return scaled.menu; };
const baseItems = m => (plan() === MENU && S.base?.[m.id]) || fitted().find(x => x.id === m.id).items;
const foods = () => [...FOODS, ...S.custom.filter(f => !f.hidden)];
const food = id => FOODS.find(f => f.id === id) || S.custom.find(f => f.id === id) || RECIPES.find(f => f.id === id);

const V = { tab: 'home', day: dayKey(new Date()), meal: null, seg: 'all', q: '', swap: null, target: null, rec: null, rcat: 'all', rq: '', sub: null, all: false };
let seenToday = V.day;

const itemsOf = id => S.days[V.day]?.meals?.[id] || baseItems(plan().find(m => m.id === id)).map(i => ({ ...i, done: false }));
const macrosOf = i => macros(food(i.fid), i.unit, i.q);
const treat = () => S.days[V.day]?.treat;
const eaten = () => { const e = sum(plan().flatMap(m => itemsOf(m.id)).filter(i => i.done).map(macrosOf)); return { ...e, kcal: e.kcal + (treat()?.kcal || 0) }; };
// השבוע מתחיל ביום ראשון
const treatDay = () => { const s = shiftDay(V.day, -parseDay(V.day).getDay()); for (let n = 0; n < 7; n++) { const k = shiftDay(s, n); if (S.days[k]?.treat) return k; } };
const water = () => S.days[V.day]?.water || 0;

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOk = true; } catch { storageOk = false; }
}
// כל שינוי עובר כאן, ולכן לכל שינוי יש ביטול
function change(fn, msg) {
  const before = clone(S);
  fn(); save(); render();
  if (msg) toast(storageOk ? msg : 'השינוי לא נשמר במכשיר', () => { S = before; save(); render(); });
  else $('#toast').className = ''; // ביטול ישן לא ימחק שינוי חדש
}
const editDay = fn => { fn(S.days[V.day] ||= {}); };
const editMeal = (id, fn) => editDay(d => { const items = clone(itemsOf(id)); (d.meals ||= {})[id] = fn(items) || items; });
const remember = i => { S.hist = [{ fid: i.fid, unit: i.unit, q: i.q }, ...S.hist.filter(h => h.fid !== i.fid)].slice(0, 40); };

let timer;
function toast(msg, undo) {
  const t = $('#toast'); t.textContent = '';
  const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (undo) { const b = document.createElement('button'); b.textContent = 'ביטול'; b.onclick = () => { t.className = ''; undo(); }; t.append(b); }
  t.className = 'on'; clearTimeout(timer); timer = setTimeout(() => t.className = '', 6000);
}

// ---------- רכיבים ----------
const P = {
  home: '<path d="M3 11 12 3l9 8M5 10v11h14V10M10 21v-6h4v6"/>',
  menu: '<path d="M6 3v7a2 2 0 0 0 4 0V3M8 3v18M17 21v-7h-3c0-6 1-10 3-11z"/>',
  food: '<path d="M12 7c-5-3-9 1-8 6 1 6 4 9 8 7 4 2 7-1 8-7 1-5-3-9-8-6zM12 7c0-2 1-4 3-4"/>',
  book: '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14"/>', gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-5 0-5-5-2-4 1 0 2 2 2 4zM12 7c5 0 5-5 2-4-1 0-2 2-2 4z"/>', more: '<circle cx="5" cy="12" r="1.500"/><circle cx="12" cy="12" r="1.500"/><circle cx="19" cy="12" r="1.500"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>', x: '<path d="M5 5l14 14M19 5 5 19"/>', ok: '<path d="m5 13 4 4L19 7"/>',
  prev: '<path d="m9 5 7 7-7 7"/>', next: '<path d="m15 5-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  star: '<path d="m12 3 2.8 5.8 6.2.9-4.500 4.400 1.100 6.300L12 17.400l-5.600 3 1.100-6.300L3 9.700l6.200-.9z"/>',
  drop: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>', swap: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
  rise: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 5v4M4 10l2 2M20 10l-2 2"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1"/>',
  moon: '<path d="M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z"/>' };
P.set = P.rise;
const icon = (k, x = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true" ${x}>${P[k]}</svg>`;
const ring = (frac, color, track, inner, label) => {
  const L = 2 * Math.PI * 45, v = Math.min(1, Math.max(0, frac));
  return `<div class="ring" role="img" aria-label="${label}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" stroke="${track}"/>${v ? `<circle cx="50" cy="50" r="45" stroke="${color}" stroke-linecap="round" stroke-dasharray="${v * L} ${L}"/>` : ''}</svg><div>${inner}</div></div>`;
};
const ONE = { u: 'יחידה אחת', s: 'פרוסה אחת', tsp: 'כפית אחת', tbsp: 'כף אחת', cup: 'כוס אחת', p: 'מנה אחת' };
const amount = i => `${i.q === 1 && ONE[i.unit] || `${n1(i.q)} ${UNITS[i.unit]}`}${i.unit === 'g' || food(i.fid).recipe ? '' : ` (${n0(gramsOf(food(i.fid), i.unit, i.q))} גרם)`}`;
const vals = m => `<div class="vals"><span><b class="k">${n0(m.kcal)}</b> קלוריות</span><span><b class="p">${n1(m.p)}</b> חלבון</span><span><b class="c">${n1(m.c)}</b> פחמימות</span><span><b class="f">${n1(m.f)}</b> שומן</span></div>`;
const four = m => `<div class="four"><div><b class="k">${n0(m.kcal)}</b><span>קלוריות</span></div><div><b class="p">${n1(m.p)}</b><span>חלבון</span></div><div><b class="c">${n1(m.c)}</b><span>פחמימות</span></div><div><b class="f">${n1(m.f)}</b><span>שומן</span></div></div>`;
const STATUS = { get none() { return S.profile?.sex === 'm' ? 'סמן כנאכל' : 'סמני כנאכל'; }, partial: 'נאכל חלקית', eaten: 'נאכל', changed: 'נאכל עם שינויים' };
const dayName = () => {
  const t = dayKey(new Date());
  if (V.day === t) return 'היום'; if (V.day === shiftDay(t, -1)) return 'אתמול'; if (V.day === shiftDay(t, 1)) return 'מחר';
  return parseDay(V.day).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
};
const dayNav = () => `<div class="row sp"><button class="round" data-a="day" data-n="-1" aria-label="היום הקודם">${icon('prev')}</button><button class="plain" data-a="today"><h2>${dayName()}</h2></button><button class="round" data-a="day" data-n="1" aria-label="היום הבא">${icon('next')}</button></div>`;

function mealCard(m) {
  const items = itemsOf(m.id), st = mealStatus(items, baseItems(m));
  return `<article class="card meal"><button class="open" data-a="meal" data-id="${m.id}"><span class="ic ${m.icon}">${icon(m.icon)}</span><span class="g"><time>${m.time}</time><h3>${m.name}</h3><span class="m">${m.desc}<br>${n0(sum(items.map(macrosOf)).kcal)} קלוריות</span></span></button><hr>
  <div class="wrap"><button class="chip ${st}" data-a="mark" data-id="${m.id}">${STATUS[st]}</button><button class="chip" data-a="meal" data-id="${m.id}">שינוי בארוחה</button></div></article>`;
}

// ---------- מסכים ----------
function home() {
  const e = eaten(), g = S.goals, mg = macroGoals(g), left = g.kcal - e.kcal, w = water();
  const next = plan().find(m => mealStatus(itemsOf(m.id), baseItems(m)) === 'none');
  const bar = (k, name, color) => `<div class="card"><div>${name}</div><div><b>${n0(e[k])}</b> <small>מתוך ${n0(mg[k])} גרם</small></div><div class="bar"><i style="width:${mg[k] ? Math.min(100, e[k] / mg[k] * 100) : 0}%;background:${color}"></i></div></div>`;
  return `<header class="hero"><div class="row"><img src="logo.svg" alt=""><div class="g"><b class="brand" lang="en">AnaTNT</b><h1 style="overflow-wrap:anywhere">שלום, ${esc(S.profile.name)}</h1><p>${parseDay(V.day).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div></div></header>
  <div class="pad up">
  <section class="cal" aria-label="צריכת קלוריות"><div class="card dark">${ring(e.kcal / g.kcal, '#ff52bf', '#ffffff40', `<b>${n0(Math.abs(left))}</b><span>${left >= 0 ? 'קלוריות נותרו' : 'קלוריות מעל היעד'}</span>`, `נאכלו ${n0(e.kcal)} מתוך ${n0(g.kcal)} קלוריות`)}<span>נאכלו ${n0(e.kcal)} מתוך ${n0(g.kcal)}</span></div>
  <div class="macros">${bar('p', 'חלבון', 'var(--p)')}${bar('c', 'פחמימות', 'var(--c)')}${bar('f', 'שומן', 'var(--f)')}</div></section>
  <section class="card"><div class="row"><span class="ic rise">${icon('drop')}</span><div class="g"><h3>${w === 200 ? 'כוס מים אחת' : `${n1(w / 200)} כוסות מים`}</h3><small>יעד: ${n1(g.water / 200)} כוסות של 200 מ"ל</small></div><button class="round" data-a="water" data-n="-200" aria-label="הפחתת כוס מים" ${w ? '' : 'disabled style="opacity:.35"'}>${icon('minus')}</button><button class="round" style="background:#0b78b8;color:#fff" data-a="water" data-n="200" aria-label="הוספת כוס מים, 200 מיליליטר">${icon('plus')}</button></div><div class="bar"><i style="width:${Math.min(100, w / g.water * 100)}%;background:#1a9ae0"></i></div></section>
  <section class="card" style="display:grid;gap:12px"><div><h2>מה אכלת?</h2><p class="m">כותבים חופשי, והאפליקציה מחשבת את הקלוריות.</p></div><button class="btn" data-a="write">כתיבת מה שאכלתי</button></section>
  ${treatCard()}
  <h2>${next ? 'הארוחה הבאה' : 'סימנת את כל הארוחות'}</h2>${next ? mealCard(next) : ''}
  <button class="chip" data-a="tab" data-id="menu">לתפריט המלא</button></div>`;
}

function treatCard() {
  const t = treat(), k = treatDay();
  const text = t ? `${esc(t.name)}, ${n0(t.kcal)} קלוריות. זה מתוכנן.` : k ? `נוצלה ב${parseDay(k).toLocaleDateString('he-IL', { weekday: 'long' })}` : 'עוד לא נוצלה השבוע';
  return `<section class="card row"><span class="ic set">${icon('gift')}</span><div class="g"><h3>מנה מותרת שבועית</h3><small>${text}</small></div>${t ? '<button class="chip" data-a="untreat">הסרה</button>' : k ? '' : '<button class="chip" data-a="treat">הוספה</button>'}</section>`;
}

function recipes() {
  if (V.rec) return recipe();
  return `<div class="pad"><h1 style="font-size:28px">מתכונים</h1>
  <div class="search">${icon('search')}<input id="rq" type="search" value="${esc(V.rq)}" placeholder="חיפוש לפי שם או מרכיב" aria-label="חיפוש מתכון לפי שם או מרכיב" autocomplete="off"></div>
  <div class="wrap">${[['all', 'הכול'], ...Object.entries(CATS), ['fav', 'מועדפים']].map(([k, t]) => `<button class="chip ${V.rcat === k ? 'on' : ''}" aria-pressed="${V.rcat === k}" data-a="rcat" data-id="${k}">${t}</button>`).join('')}</div>
  <div id="rlist">${recipeList()}</div></div>`;
}
const star = (on, a, id, name) => `<button class="round plain" data-a="${a}" data-id="${id}" aria-pressed="${on}" aria-label="מועדף: ${esc(name)}" style="color:var(--pink)">${icon('star', on ? 'style="fill:currentColor"' : '')}</button>`;
function recipeList() {
  const pool = RECIPES.filter(x => V.rcat === 'all' || (V.rcat === 'fav' ? S.rfavs.includes(x.id) : x.cats.includes(V.rcat)));
  const byName = search(pool, V.rq), byText = V.rq.trim() ? search(pool.map(x => ({ name: x.text, x })), V.rq).map(y => y.x) : [];
  const list = V.rq.trim() ? [...new Set([...byName, ...byText])] : pool;
  if (!list.length) return `<p class="note">${V.rq.trim() ? 'לא נמצא מתכון מתאים בקטגוריה הזאת.' : 'עוד אין מועדפים. לחיצה על הכוכב ליד מתכון תשמור אותו כאן.'}</p>`;
  return `<div class="card list">${list.map(x => `<div><button class="pick" data-a="rec" data-id="${x.id}"><b>${esc(x.name)}</b><small>${x.n ? `כ-${n0(macros(x, 'p', 1).kcal)} קלוריות למנה` : x.cats.map(c => CATS[c]).join(', ')}</small></button>${star(S.rfavs.includes(x.id), 'rfav', x.id, x.name)}</div>`).join('')}</div>`;
}
function recipe() {
  const x = RECIPES.find(y => y.id === V.rec);
  return `<div class="pad"><div class="row"><button class="round" data-a="recback" aria-label="חזרה למתכונים">${icon('prev')}</button><h1 class="g" style="font-size:24px;line-height:1.25">${esc(x.name)}</h1>${star(S.rfavs.includes(x.id), 'rfav', x.id, x.name)}</div>
  ${x.portion ? `<p class="note"><b>מנה:</b> ${esc(x.portion)}</p>` : ''}
  ${x.n ? `<div class="card">${four(macros(x, 'p', 1))}<p class="m" style="text-align:center;margin-top:8px">${x.given ? 'הקלוריות והחלבון לפי הדף של הסדנה' : 'למנה אחת, הערכה לפי המרכיבים'}</p></div><button class="btn" data-a="recadd" data-id="${x.id}">הוספה לארוחה</button>` : '<p class="m">אין חישוב קלוריות למתכון הזה, כי הכמות למנה לא ברורה מהמתכון.</p>'}
  ${x.note ? `<p class="note">${esc(x.note)}</p>` : ''}
  <div class="card text">${x.text.split('\n').map(l => /[:：]\s*$/.test(l) && l.length < 60 ? `<h3>${esc(l)}</h3>` : `<p>${esc(l)}</p>`).join('')}</div></div>`;
}

const subHead = t => `<div class="row"><button class="round" data-a="sub" data-id="" aria-label="חזרה">${icon('prev')}</button><h1 style="font-size:28px">${t}</h1></div>`;
function more() {
  if (V.sub) return { goals: settings, weight, guide, swaps, profile: () => `<div class="pad">${subHead('הפרופיל שלי')}${profileForm()}</div>` }[V.sub]();
  return `<div class="pad"><h1 style="font-size:28px">עוד</h1><div class="card list">${[['profile', 'הפרופיל שלי', esc(S.profile.name)], ['weight', 'משקל והתקדמות', S.weights.length ? `${n1(S.weights.at(-1).kg)} ק"ג בשקילה האחרונה` : 'עוד אין שקילות'], ['guide', 'הנחיות התפריט', 'החלפות, שתייה ומנה מותרת'], ['swaps', 'תחליפים', 'כמה זו מנה, ובמה אפשר להחליף'], ['goals', 'יעדים וגיבוי', `${n0(S.goals.kcal)} קלוריות ביום`]].map(([k, t, d]) => `<div><button class="pick" data-a="sub" data-id="${k}"><b>${t}</b><small>${d}</small></button>${icon('next')}</div>`).join('')}</div></div>`;
}
// ---------- פרופיל: נשאר רק במכשיר הזה ----------
const GOAL = { loss: 'ירידה במשקל', keep: 'שמירה על המשקל', gain: 'עלייה במשקל' };
const opts = (o, on) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === on ? 'selected' : ''}>${t}</option>`).join('');
function profileForm() {
  const p = S.profile || {}, by = p.by || 'calc', kg = S.weights.at(-1)?.kg ?? '';
  const num = (id, t, v = '') => `<label>${t}<input id="${id}" inputmode="decimal" autocomplete="off" value="${v}"></label>`;
  return `<form class="card" id="pform" style="display:grid;gap:14px">
  <label>שם או כינוי<input id="pn" maxlength="20" autocomplete="off" value="${esc(p.name || '')}"></label>
  <label>פנייה וחישוב<select id="ps">${opts({ f: 'אישה', m: 'גבר' }, p.sex)}</select></label>
  <label>יעד הקלוריות<select id="pby">${opts({ calc: 'חישוב לפי הנתונים שלי', own: 'יש לי יעד מאיש מקצוע' }, by)}</select></label>
  <div id="pown" ${by === 'own' ? '' : 'hidden'}>${num('pk', 'קלוריות ביום', S.goals.kcal)}</div>
  <div id="pcalc" style="display:grid;gap:14px" ${by === 'calc' ? '' : 'hidden'}><div class="two">${num('pa', 'גיל', p.age)}${num('ph', 'גובה בס"מ', p.cm)}</div>${num('pw', 'משקל בק"ג', kg)}
  <label>רמת פעילות<select id="pact">${opts(Object.fromEntries(Object.entries(ACTIVITY).map(([k, v]) => [k, v[0]])), p.act)}</select></label>
  <label>מטרה<select id="pgoal">${opts(GOAL, p.goal)}</select></label>
  <p class="note" id="pres" aria-live="polite" hidden></p>
  <p class="m">החישוב הוא הערכה כללית למבוגרים. בהיריון, בהנקה, עם מצב רפואי או מחלת כליות, עבר של הפרעת אכילה, היעד צריך להגיע מאיש מקצוע.</p></div>
  <p class="danger" id="perr2" role="alert"></p><button class="btn">${S.profile ? 'שמירת הפרופיל' : 'מתחילים'}</button></form>`;
}
function welcome() {
  return `<div class="pad"><div style="text-align:center"><img src="logo.svg" alt="" width="120" height="120" style="border-radius:50%"><h1 style="font-size:28px">ברוכים הבאים ל-AnaTNT</h1><p class="m">כמה פרטים קצרים, ומתחילים. הם נשמרים רק במכשיר הזה.</p></div>
  ${profileForm()}
  <details class="card"><summary style="min-height:48px;display:flex;align-items:center;cursor:pointer;font-weight:500">יש לי גיבוי מטלפון אחר</summary><div style="display:grid;gap:14px"><label>הגיבוי<textarea id="restore" rows="3" placeholder="להדביק כאן את הגיבוי" dir="ltr"></textarea></label><button type="button" class="chip" data-a="restore">שחזור</button></div></details></div>`;
}
// קורא את הטופס. מחזיר שגיאה, או פרופיל, משקל ויעד
function readProfile() {
  const v = id => $('#' + id).value.trim(), num = id => v(id) === '' ? NaN : Number(v(id).replace(',', '.'));
  const p = { name: v('pn'), sex: v('ps'), by: v('pby') }, bad = (id, err) => ({ id, err });
  if (p.by === 'own') return !p.name ? bad('pn', 'איך לקרוא לך?') : num('pk') >= 800 && num('pk') <= 6000 ? { p, kcal: num('pk') } : bad('pk', 'יעד הקלוריות צריך להיות בין 800 ל-6000.');
  Object.assign(p, { age: num('pa'), cm: num('ph'), act: v('pact'), goal: v('pgoal') });
  const kg = num('pw');
  const e = !(p.age > 0 && p.age <= 110) ? bad('pa', 'צריך להזין גיל.') : p.age < 18 ? bad('pa', 'החישוב מתאים מגיל 18. בגיל צעיר יותר היעד צריך להגיע מאיש מקצוע.')
    : !(p.cm >= 120 && p.cm <= 220) ? bad('ph', 'צריך להזין גובה בין 120 ל-220 ס"מ.') : !(kg >= 30 && kg <= 300) ? bad('pw', 'צריך להזין משקל בין 30 ל-300 ק"ג.') : null;
  if (e) return e;
  const t = dailyTarget({ ...p, kg });
  t.split = dailySplit({ ...p, kg }, t.kcal);
  return p.name ? { p, kg, ...t } : { ...bad('pn', 'איך לקרוא לך?'), ...t };
}
function showTarget() {
  const own = $('#pby').value === 'own'; $('#pown').hidden = !own; $('#pcalc').hidden = own; $('#perr2').textContent = '';
  const x = own ? {} : readProfile(), el = $('#pres'); el.hidden = !x.kcal;
  if (x.kcal) el.textContent = `היעד המחושב: ${n0(x.kcal)} קלוריות ביום, מהן כ-${n0(macroGoals({ kcal: x.kcal, ...x.split }).p)} גרם חלבון.${x.thin && $('#pgoal').value === 'loss' ? ' המשקל כבר נמוך ביחס לגובה, ולכן היעד הוא לשמירה ולא לירידה. כדאי להתייעץ עם איש מקצוע.' : ''}`;
}
function swaps() {
  return `<div class="pad">${subHead('תחליפים')}<p class="note">כל שורה היא מנה אחת. כמויות עם ✓ הן מהקבצים של הסדנה, והשאר חושבו לכמות קלוריות דומה.</p>
  ${Object.values(SWAPS).map(g => `<section class="card"><h2>${g.title}</h2>${g.kcal ? `<small>בערך ${g.kcal} קלוריות</small>` : ''}<div class="list" style="padding:0">${g.items.map(i => `<div style="min-height:52px"><span class="g">${esc(food(i.fid).name)}</span><span style="text-align:end">${g.kcal ? `<b>${amount(i)}</b>${i.w ? ' ✓' : ''}` : ''}</span></div>`).join('')}</div></section>`).join('')}</div>`;
}
function guide() {
  return `<div class="pad">${subHead('הנחיות התפריט')}${GUIDE.map(([t, l]) => `<section class="card text"><h2>${t}</h2>${l.map(x => `<p>${x}</p>`).join('')}</section>`).join('')}</div>`;
}
const kgText = d => d < 0 ? `ירידה של ${n1(-d)} ק"ג` : d > 0 ? `עלייה של ${n1(d)} ק"ג` : 'ללא שינוי';
function weight() {
  const w = S.weights;
  return `<div class="pad">${subHead('משקל והתקדמות')}
  ${w.length > 1 ? `<div class="card dark"><b style="font-size:36px;line-height:1.1">${n1(w.at(-1).kg)} ק"ג</b><span>${kgText(round(w.at(-1).kg - w[0].kg, 1))} מאז ${parseDay(w[0].d).toLocaleDateString('he-IL')}</span></div>` : ''}
  <form class="card" id="wform" style="display:grid;gap:14px"><h2>שקילה חדשה</h2><div class="two"><label>תאריך<input id="wd" type="date" value="${dayKey(new Date())}" max="${dayKey(new Date())}"></label><label>משקל בק"ג<input id="wk" inputmode="decimal" autocomplete="off"></label></div><p class="danger" id="werr" role="alert"></p><button class="btn">שמירה</button></form>
  ${w.length ? `<div class="card list">${w.map((x, i) => `<div><div class="g"><b>${n1(x.kg)} ק"ג</b><br><small>${parseDay(x.d).toLocaleDateString('he-IL')}${i ? `, ${kgText(round(x.kg - w[i - 1].kg, 1))}` : ', שקילה ראשונה'}</small></div><button class="round plain" data-a="wdel" data-id="${x.d}" aria-label="מחיקת השקילה מ-${parseDay(x.d).toLocaleDateString('he-IL')}">${icon('x')}</button></div>`).reverse().join('')}</div>` : '<p class="note">אפשר להזין גם שקילות קודמות: בוחרים את התאריך שלהן.</p>'}</div>`;
}

function menu() {
  if (V.meal) return meal();
  const e = eaten();
  return `<div class="pad"><h1 style="font-size:28px;text-align:center;color:var(--deep)">תפריט תזונה</h1>${dayNav()}
  <div class="wrap" style="justify-content:center">${[['b', 'תפריט בסיס'], ['w', 'תפריט כריכים']].map(([k, t]) => { const on = (k === 'w') === (plan() === SANDWICH); return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-a="plan" data-id="${k}">${t}</button>`; }).join('')}</div>
  <div class="card">${four(e)}<p class="m" style="text-align:center;margin-top:8px">נאכלו ${n0(e.kcal)} מתוך ${n0(S.goals.kcal)} קלוריות</p></div>
  ${plan() === SANDWICH ? '<p class="note">תפריט הכריכים מוגבל ל-3 ימים בלבד. אפשר להוסיף ירקות באופן חופשי לכל ארוחה.</p>' : S.base || fitted() !== plan() ? '' : '<p class="note">השעות והמנות הן של תפריט 1300. המוצרים עצמם הם הצעה, ואפשר להחליף אותם או לבחור מתכון.</p>'}
  ${gapNote()}${plan().map(mealCard).join('')}</div>`;
}
// התפריט קבוע, והיעד אישי: מראים את ההפרש
function gapNote() {
  const grown = fitted() !== plan() ? `<p class="note">הכמויות הוגדלו כדי להתאים ליעד שלך, ${n0(S.goals.kcal)} קלוריות. מבנה הארוחות הוא של תפריט 1300, ואפשר להחליף כל מוצר או לבחור מתכון.</p>` : '';
  return grown + gapText();
}
function gapText() {
  const k = sum(plan().flatMap(baseItems).map(macrosOf)).kcal, d = S.goals.kcal - k;
  if (Math.abs(d) <= 200) return '';
  return `<p class="note">התפריט הזה הוא כ-${n0(k)} קלוריות, והיעד שלך ${n0(S.goals.kcal)}. ${d > 0 ? `נשארות כ-${n0(d)} קלוריות להוספה: אפשר להגדיל כמויות או להוסיף מוצרים ומתכונים.` : `הוא גבוה מהיעד בכ-${n0(-d)} קלוריות, אז כדאי להקטין כמויות.`}</p>`;
}

function meal() {
  const m = plan().find(x => x.id === V.meal), items = itemsOf(m.id), st = mealStatus(items, baseItems(m));
  return `<div class="pad"><div class="row"><button class="round" data-a="back" aria-label="חזרה לתפריט">${icon('prev')}</button><div class="g"><time>${m.time}</time> <span class="m">${dayName()}</span><h2>${m.name}</h2></div></div>
  <p class="m">${m.desc}</p><div class="card">${four(sum(items.map(macrosOf)))}</div>
  <div class="wrap"><button class="chip ${st}" data-a="mark" data-id="${m.id}">${STATUS[st]}</button><button class="chip" data-a="add" data-id="${m.id}">הוספת מוצר</button><button class="chip" data-a="torec" data-id="${m.id}">בחירת מתכון</button></div>
  ${items.map((i, n) => itemCard(i, n)).join('') || '<p class="note">אין מוצרים בארוחה הזאת.</p>'}
  ${plan() === MENU ? '<button class="chip" data-a="base">שמירה כתפריט הקבוע לארוחה הזאת</button>' : ''}</div>`;
}
function itemCard(i, n) {
  const f = food(i.fid), open = V.swap === n;
  return `<article class="card item"><div class="row"><button class="tick" role="checkbox" aria-checked="${!!i.done}" aria-label="נאכל: ${esc(f.name)}" data-a="tick" data-n="${n}"><i>${icon('ok')}</i></button><h3 class="g">${esc(f.name)}</h3></div>
  <div><button class="amt" data-a="edit" data-n="${n}" aria-label="שינוי כמות: ${amount(i)}">${amount(i)}</button></div>${vals(macrosOf(i))}${i.note ? `<p class="m">${esc(i.note)}</p>` : ''}
  <button class="chip row" data-a="swap" data-n="${n}" aria-expanded="${open}">${icon('swap')} החלפה במוצר אחר</button>
  ${open ? `<div class="search">${icon('search')}<input id="swapq" type="search" placeholder="חיפוש מוצר להחלפה" aria-label="חיפוש מוצר להחלפה" autocomplete="off"></div><div id="swaplist">${swapList(i, '')}</div>` : ''}</article>`;
}
function swapList(i, q) {
  const f = food(i.fid), k = macrosOf(i).kcal;
  const ids = SWAPS[f.group]?.items.map(x => x.fid) || foods().filter(x => x.group === f.group).map(x => x.id);
  const full = (q.trim() ? search(foods(), q).slice(0, 20) : ids.map(food)).filter(x => x.id !== f.id);
  const list = q.trim() || V.all ? full : full.slice(0, 6);
  if (!list.length) return '<p class="m">לא נמצא מוצר כזה. אפשר להוסיף אותו במסך המוצרים.</p>';
  return `<p class="m">${q.trim() ? 'תוצאות' : `${f.recipe ? 'הצעות' : `תחליפים מ${GROUPS[f.group]}`}`}, בכמות עם אותן קלוריות</p><div class="list" style="padding:0">${list.map(x => {
    const u = unitFor(x), e = equivalentQty(x, u, k);
    return `<div><button class="pick" data-a="choose" data-id="${x.id}"><b>${esc(x.name)}</b><small>${e ? amount({ fid: x.id, unit: u, q: e }) : 'כמות לבחירה'}</small></button></div>`;
  }).join('')}</div>${list.length < full.length ? '<button class="chip" data-a="allswaps">עוד תחליפים</button>' : ''}`;
}
const unitFor = f => ['p', 'tbsp', 'u', 's', 'cup', 'tsp'].find(u => f.units[u]) || 'g';

function products() {
  const tabs = [['all', 'כל המוצרים'], ['fav', 'מועדפים'], ['hist', 'היסטוריה'], ['mine', 'שלי']];
  return `<div class="pad"><h1 style="font-size:28px">מוצרים</h1>
  <button class="btn" data-a="write">כתיבת מה שאכלתי</button>
  <label>להוסיף אל<select id="target">${plan().map(m => `<option value="${m.id}" ${m.id === target() ? 'selected' : ''}>${m.time} ${m.name}, ${dayName()}</option>`).join('')}</select></label>
  <div class="search">${icon('search')}<input id="q" type="search" value="${esc(V.q)}" placeholder="חיפוש מוצר במאגר" aria-label="חיפוש מוצר במאגר" autocomplete="off"></div>
  <div class="wrap">${tabs.map(([k, t]) => `<button class="chip ${V.seg === k ? 'on' : ''}" aria-pressed="${V.seg === k}" data-a="seg" data-id="${k}">${t}</button>`).join('')}</div>
  <div id="results">${results()}</div><button class="chip" data-a="new">מוצר שלא נמצא במאגר? הוספה ידנית</button></div>`;
}
// ברירת מחדל: הארוחה האחרונה שהשעה שלה כבר הגיעה
const target = () => {
  if (V.target) return V.target;
  const t = new Date().toTimeString().slice(0, 5);
  return (plan().filter(m => m.time <= t).pop() || plan()[0]).id;
};
function results() {
  const pool = { all: foods(), fav: S.favs.map(food), hist: S.hist.map(h => food(h.fid)), mine: S.custom }[V.seg].filter(f => f && !f.hidden);
  const list = V.q.trim() ? search(pool, V.q) : pool;
  const empty = { all: 'לא נמצא מוצר כזה. אפשר להוסיף אותו ידנית.', fav: 'עוד אין מועדפים. לחיצה על הכוכב ליד מוצר תשמור אותו כאן.', hist: 'מוצרים שיתווספו לארוחות יופיעו כאן.', mine: 'מוצרים שיתווספו ידנית יופיעו כאן.' };
  if (!list.length) return `<p class="note">${V.q.trim() ? empty.all : empty[V.seg]}</p>`;
  return `<div class="card list">${list.map(f => `<div><button class="pick" data-a="pick" data-id="${f.id}"><b>${esc(f.name)}</b><small>${f.recipe ? `${n0(macros(f, 'p', 1).kcal)} קלוריות למנה` : `${n0(f.kcal)} קלוריות ל-100 גרם`}</small></button><button class="round plain" data-a="fav" data-id="${f.id}" aria-pressed="${S.favs.includes(f.id)}" aria-label="מועדף: ${esc(f.name)}" style="color:var(--pink)">${icon('star', S.favs.includes(f.id) ? 'style="fill:currentColor"' : '')}</button></div>`).join('')}</div>`;
}

function settings() {
  const g = S.goals, num = (id, t, v) => `<label>${t}<input id="${id}" inputmode="numeric" value="${v}"></label>`;
  return `<div class="pad">${subHead('יעדים וגיבוי')}
  <form class="card" id="goals" style="display:grid;gap:14px"><h2>היעדים היומיים</h2><p class="m">אם יש יעדים מאיש מקצוע, כאן מזינים אותם.</p>
  <div class="two">${num('gk', 'קלוריות', g.kcal)}${num('gw', 'מים (מ"ל)', g.water)}</div>
  <h3>חלוקת הקלוריות באחוזים</h3><div class="four" style="gap:10px;grid-template-columns:repeat(3,minmax(0,1fr));text-align:start">${num('gp', 'חלבון', g.p)}${num('gc', 'פחמימות', g.c)}${num('gf', 'שומן', g.f)}</div>
  <p class="danger" id="gerr" role="alert"></p><button class="btn">שמירת היעדים</button></form>
  <section class="card" style="display:grid;gap:14px"><h2>גיבוי</h2><p class="m">הנתונים נשמרים רק במכשיר הזה. ניקוי נתוני הדפדפן מוחק אותם, אז כדאי להעתיק גיבוי מדי פעם ולשמור אותו בהודעה או בפתק.</p>
  <button class="chip" data-a="copy">העתקת גיבוי</button><label>שחזור מגיבוי<textarea id="restore" rows="3" placeholder="להדביק כאן את הגיבוי" dir="ltr"></textarea></label><button class="chip" data-a="restore">שחזור</button></section>
  ${S.base ? '<section class="card" style="display:grid;gap:14px"><h2>התפריט הקבוע</h2><button class="chip" data-a="resetbase">חזרה לתפריט המקורי</button></section>' : ''}
  <p class="m">ערכי המזון במאגר מקורבים. כשיש תווית על האריזה, היא המדויקת יותר.</p></div>`;
}

const TABS = [['home', 'בית', 'home'], ['menu', 'תפריט', 'menu'], ['rec', 'מתכונים', 'book'], ['food', 'מוצרים', 'food'], ['more', 'עוד', 'more']];
let last = '';
function render() {
  $('#nav').hidden = !S.profile;
  if (!S.profile) { $('#fab').hidden = true; last = ''; return void ($('#view').innerHTML = welcome()); }
  const v = $('#view'), here = V.tab + V.meal + V.rec + V.sub, top = v.scrollTop;
  v.innerHTML = (storageOk ? '' : '<p class="note" role="alert" style="border-radius:0;max-width:none">הדפדפן חוסם שמירה, ולכן השינויים לא יישמרו אחרי סגירה.</p>') + { home, menu, food: products, rec: recipes, more }[V.tab]();
  v.scrollTop = here === last ? top : 0; last = here;
  $('#nav').innerHTML = TABS.map(([k, t, i]) => `<button data-a="tab" data-id="${k}" ${V.tab === k ? 'aria-current="page"' : ''}>${icon(i)}${t}</button>`).join('');
  $('#fab').hidden = V.tab !== 'home' && !(V.tab === 'menu' && !V.meal);
}

// ---------- חלון כמות ----------
const KEEP = { v: ['veg', 'ירקות'], f: ['fat', 'שומן'], c: ['carb', 'פחמימה'], d: ['dairy', 'חלבון חלבי'], m: ['meat', 'חלבון בשרי'], r: ['fruit', 'פרי'] };
let D = null; // הפריט שנערך כרגע
const sheet = $('#sheet');
function openSheet(d) {
  D = d; const f = food(d.fid);
  sheet.innerHTML = `<form class="sheet" id="qty"><div class="row"><h2 class="g" id="sheet-title">${esc(f.name)}</h2><button type="button" class="round plain" data-a="close" aria-label="סגירה">${icon('x')}</button></div>
  ${d.kcal ? `<p class="note">הכמות חושבה אוטומטית כדי להתאים ל-${n0(d.kcal)} הקלוריות של ${esc(food(d.from).name)}. אפשר לשנות אותה.</p>` : ''}
  <div class="two"><label>יחידת מידה<select id="unit">${Object.keys(UNITS).filter(u => f.units[u]).map(u => `<option value="${u}" ${u === d.unit ? 'selected' : ''}>${UNITS[u]}</option>`).join('')}</select></label>
  <label>כמות<input id="amount" inputmode="decimal" autocomplete="off" value="${n1(d.q)}"></label></div>
  ${d.mode === 'recipe' ? `<p class="m">מנה אחת: ${esc(f.portion)}</p><label>לאיזו ארוחה, ${dayName()}<select id="rmeal">${plan().map(m => `<option value="${m.id}" ${m.id === d.meal ? 'selected' : ''}>${m.time} ${m.name}</option>`).join('')}</select></label>
  <label class="check"><input type="checkbox" id="rreplace" ${f.keep === '*' ? '' : 'checked'}><span>במקום המוצרים שבתפריט${f.keep && f.keep !== '*' ? ` (${Object.entries(KEEP).filter(([k]) => f.keep.includes(k)).map(([, x]) => x[1]).join(', ')}: נשארים)` : ''}</span></label>` : ''}
  <label>הערות<textarea id="note" rows="2" maxlength="200" placeholder="הערות או פרטים נוספים">${esc(d.note || '')}</textarea></label>
  <hr><div id="calc" aria-live="polite"></div><button class="btn">${{ add: 'הוספה לארוחה', edit: 'שמירה', swap: 'החלפה', recipe: 'הוספה לארוחה' }[d.mode]}</button>
  ${d.mode === 'edit' ? '<button type="button" class="danger" data-a="remove">הסרה מהארוחה</button>' : ''}</form>`;
  calc(); if (!sheet.open) sheet.showModal();
}
const qty = () => { const q = parseFloat($('#amount').value.replace(',', '.')); return q > 0 && q <= 5000 ? q : 0; };
function calc() {
  const q = qty();
  $('#calc').innerHTML = q ? `<p class="m" style="text-align:center">ערכים ל-${n1(q)} ${UNITS[$('#unit').value]}</p>${four(macros(food(D.fid), $('#unit').value, q))}` : '<p class="danger">צריך להזין כמות גדולה מאפס.</p>';
}
function openTreat() {
  D = null;
  sheet.innerHTML = `<form class="sheet" id="tform"><div class="row"><h2 class="g" id="sheet-title">מנה מותרת שבועית</h2><button type="button" class="round plain" data-a="close" aria-label="סגירה">${icon('x')}</button></div>
  <p class="note">פעם אחת בשבוע, עד 500 קלוריות, בנוסף לכל הארוחות של היום.</p><div class="wrap">${TREATS.map(t => `<button type="button" class="chip" data-a="tpick" data-id="${esc(t)}">${t}</button>`).join('')}</div>
  <label>מה אכלת?<input id="tn" maxlength="60" autocomplete="off"></label><label>קלוריות, עד 500<input id="tk" inputmode="numeric" value="500"></label><p class="danger" id="terr" role="alert"></p><button class="btn">הוספה</button></form>`;
  sheet.showModal();
}
function openNew() {
  D = null;
  const num = (id, t) => `<label>${t}<input id="${id}" inputmode="decimal" autocomplete="off"></label>`;
  sheet.innerHTML = `<form class="sheet" id="newfood"><div class="row"><h2 class="g" id="sheet-title">מוצר חדש</h2><button type="button" class="round plain" data-a="close" aria-label="סגירה">${icon('x')}</button></div>
  <label>שם המוצר<input id="nn" maxlength="60" autocomplete="off"></label><label>קבוצה<select id="ng">${Object.entries(GROUPS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
  <h3>ערכים ל-100 גרם, מהתווית</h3><div class="two">${num('nk', 'קלוריות')}${num('np', 'חלבון')}${num('nc', 'פחמימות')}${num('nf', 'שומן')}</div>${num('nu', 'משקל יחידה אחת בגרמים (לא חובה)')}
  <p class="danger" id="nerr" role="alert"></p><button class="btn">שמירת המוצר</button></form>`;
  if (!sheet.open) sheet.showModal();
}

// ---------- כתיבה חופשית ----------
let W = null; // { text, rows }
function openWrite() {
  D = null; W = { text: '', rows: [] };
  sheet.innerHTML = `<form class="sheet" id="eat"><div class="row"><h2 class="g" id="sheet-title">מה אכלת?</h2><button type="button" class="round plain" data-a="close" aria-label="סגירה">${icon('x')}</button></div>
  <label>לאיזו ארוחה, ${dayName()}<select id="emeal">${plan().map(m => `<option value="${m.id}" ${m.id === target() ? 'selected' : ''}>${m.time} ${m.name}</option>`).join('')}</select></label>
  <label>כותבים מה אכלת וכמה<textarea id="etext" rows="4" maxlength="1000" placeholder="למשל: 2 ביצים, פרוסת לחם מלא, 3 כפות קוטג' וסלט"></textarea></label>
  <div id="erows"></div><p class="danger" id="eerr" role="alert"></p><button class="btn" id="ego">חישוב קלוריות</button></form>`;
  sheet.showModal(); $('#etext').focus();
}
const rowMacros = x => x.fid ? macrosOf(x) : { kcal: x.kcal > 0 ? x.kcal : 0, p: 0, c: 0, f: 0 };
const rowKcal = x => x.fid || x.kcal > 0 ? `${n0(rowMacros(x).kcal)} קלוריות` : 'חסרות קלוריות';
const eTotal = () => `<h3>סך הכול</h3>${four(sum(W.rows.map(rowMacros)))}`;
function eatRows() {
  const near = x => [...new Set(x.text.split(' ').filter(w => w.length > 2).flatMap(w => search([...foods(), ...RECIPES.filter(y => y.n)], w.replace(/(ים|ות|ה)$/, '')).slice(0, 3)))].slice(0, 4);
  $('#erows').innerHTML = W.rows.length ? `<div style="display:grid;gap:12px">${W.rows.map((x, n) => `<div class="card" style="display:grid;gap:10px;padding:14px"><div class="row"><div class="g"><h3>${esc(x.fid ? food(x.fid).name : x.text)}</h3><small id="ek${n}">${rowKcal(x)}</small></div><button type="button" class="round plain" data-a="edel" data-n="${n}" aria-label="הסרה: ${esc(x.fid ? food(x.fid).name : x.text)}">${icon('x')}</button></div>
  ${x.fid ? `<div class="two"><label>כמות<input data-eq="${n}" inputmode="decimal" autocomplete="off" value="${n1(x.q)}"></label><label>יחידה<select data-eu="${n}">${Object.keys(UNITS).filter(u => food(x.fid).units[u]).map(u => `<option value="${u}" ${u === x.unit ? 'selected' : ''}>${UNITS[u]}</option>`).join('')}</select></label></div>${x.rest ? `<p class="changed" style="border-radius:12px;padding:6px 12px">לא הבנתי את "${esc(x.rest)}", אז זה לא נכלל בחישוב.</p>` : ''}${x.guess ? '<p class="m">הכמות משוערת. כדאי לבדוק אותה.</p>' : ''}`
    : `<p class="m">לא מצאתי את זה במאגר. אפשר לכתוב כמה קלוריות היו${near(x).length ? ', או לבחור מוצר דומה' : ''}.</p><label>קלוריות<input data-ec="${n}" inputmode="numeric" autocomplete="off" value="${x.kcal || ''}"></label><div class="wrap">${near(x).map(f => `<button type="button" class="chip" data-a="epick" data-n="${n}" data-id="${f.id}">${esc(f.name)}</button>`).join('')}</div>`}</div>`).join('')}
  <div class="card" id="etotal" aria-live="polite">${eTotal()}</div>
  <label class="check"><input type="checkbox" id="erep" checked><span>להוריד מהארוחה מוצרים שתוכננו ולא סומנו כנאכלו</span></label></div>` : '';
  $('#ego').textContent = W.rows.length ? 'הוספה לארוחה' : 'חישוב קלוריות';
}
function saveEat() {
  const id = $('#emeal').value, replace = $('#erep').checked, rows = W.rows, now = Date.now();
  sheet.close(); V.swap = null; V.target = null;
  change(() => {
    const items = rows.map((x, n) => {
      if (x.fid) return { fid: x.fid, unit: x.unit, q: x.q, note: '', done: true };
      const f = { id: `c${now}${n}`, name: x.text.slice(0, 60), group: 'other', kcal: x.kcal, p: 0, c: 0, f: 0, units: { g: 1, u: 100 } };
      S.custom.unshift(f); return { fid: f.id, unit: 'u', q: 1, note: 'קלוריות שהוזנו ידנית', done: true };
    });
    editMeal(id, l => [...(replace ? l.filter(i => i.done) : l), ...items]); items.forEach(remember); V.tab = 'menu'; V.meal = id; V.rec = V.sub = null;
  }, added(id, true));
}

const added = (id, done) => `נוסף אל ${plan().find(m => m.id === id).name}${done ? ' וסומן כנאכל' : ''}`;

// ---------- פעולות ----------
const go = (tab, meal = null) => { V.tab = tab; V.meal = meal; V.swap = V.rec = V.sub = null; render(); };
const CATMEAL = { b: 'm1', k: 'm2', l: 'm3', s: 'm4', d: 'm5', w: 'm1' }, MEALCAT = { m1: 'b', m2: 'k', m3: 'l', m4: 's', m5: 'd' };
const A = {
  tab: d => { V.target = null; if (d.id === 'rec') { V.rq = ''; V.rcat = 'all'; } go(d.id); },
  torec: d => { V.target = d.id; V.rcat = MEALCAT[d.id]; V.rq = ''; go('rec'); },
  rcat: d => { V.rcat = d.id; render(); }, rec: d => { V.rec = d.id; render(); }, recback: () => { V.rec = null; render(); },
  rfav: d => change(() => { S.rfavs = S.rfavs.includes(d.id) ? S.rfavs.filter(x => x !== d.id) : [d.id, ...S.rfavs]; }),
  recadd: d => openSheet({ fid: d.id, unit: 'p', q: 1, mode: 'recipe', meal: V.target || CATMEAL[food(d.id).cats.find(c => CATMEAL[c])] || target() }),
  sub: d => { V.sub = d.id || null; render(); },
  wdel: d => change(() => { S.weights = S.weights.filter(x => x.d !== d.id); }, 'השקילה נמחקה'),
  treat: openTreat, tpick: d => { $('#tn').value = d.id; $('#tk').focus(); },
  untreat: () => change(() => editDay(x => { delete x.treat; }), 'המנה המותרת הוסרה'),
  meal: d => go('menu', d.id), back: () => go('menu'),
  day: d => { V.day = shiftDay(V.day, +d.n); render(); }, today: () => { V.day = dayKey(new Date()); render(); },
  water: d => change(() => editDay(x => { x.water = Math.max(0, (x.water || 0) + +d.n); })),
  mark: d => { const on = mealStatus(itemsOf(d.id), []) === 'none';
    if (!itemsOf(d.id).length) return toast('אין מוצרים בארוחה הזאת');
    change(() => editMeal(d.id, l => l.map(i => ({ ...i, done: on }))), on ? 'הארוחה סומנה כנאכלה' : 'הסימון הוסר'); },
  tick: d => change(() => editMeal(V.meal, l => { l[d.n].done = !l[d.n].done; })),
  allswaps: () => { V.all = true; $('#swaplist').innerHTML = swapList(itemsOf(V.meal)[V.swap], $('#swapq').value); },
  plan: d => { if ((d.id === 'w') !== (plan() === SANDWICH)) change(() => editDay(x => {
    for (const [k, l] of Object.entries(x.meals || {})) if (!l.some(i => i.done)) delete x.meals[k]; // ארוחות שכבר נאכלו נשארות
    if (d.id === 'w') x.plan = 'w'; else delete x.plan; }), 'התפריט של היום הזה הוחלף'); },
  swap: d => { V.all = false; V.swap = V.swap === +d.n ? null : +d.n; render(); },
  edit: d => { const i = itemsOf(V.meal)[d.n]; openSheet({ ...i, mode: 'edit', n: +d.n, meal: V.meal }); },
  choose: d => { const i = itemsOf(V.meal)[V.swap], f = food(d.id), k = macrosOf(i).kcal, unit = unitFor(f);
    openSheet({ fid: f.id, unit, q: equivalentQty(f, unit, k) || 1, mode: 'swap', n: V.swap, meal: V.meal, kcal: equivalentQty(f, unit, k) ? k : 0, from: i.fid }); },
  pick: d => { const f = food(d.id), h = S.hist.find(x => x.fid === d.id), unit = h?.unit || unitFor(f);
    openSheet({ fid: f.id, unit, q: h?.q || (unit === 'g' ? 100 : 1), mode: 'add', meal: target() }); },
  add: d => { V.target = d.id || null; V.seg = 'all'; V.q = ''; go('food'); },
  seg: d => { V.seg = d.id; render(); },
  fav: d => { change(() => { S.favs = S.favs.includes(d.id) ? S.favs.filter(x => x !== d.id) : [d.id, ...S.favs]; }); },
  write: openWrite, edel: d => { W.rows.splice(+d.n, 1); $('#eerr').textContent = ''; eatRows(); },
  epick: d => { const f = food(d.id), x = W.rows[d.n], unit = f.units[x.unit] ? x.unit : unitFor(f); W.rows[d.n] = { fid: f.id, unit, q: x.q || (unit === 'g' ? 100 : 1), guess: true }; eatRows(); },
  new: openNew, close: () => sheet.close(),
  remove: () => { const { n, meal } = D; sheet.close(); V.swap = null; change(() => editMeal(meal, l => { l.splice(n, 1); }), 'המוצר הוסר'); },
  base: () => { const id = V.meal; change(() => { (S.base ||= {})[id] = itemsOf(id).map(({ fid, unit, q }) => ({ fid, unit, q })); }, 'נשמר בתפריט הקבוע'); },
  resetbase: () => change(() => { S.base = null; }, 'התפריט המקורי חזר'),
  copy: async () => { const t = JSON.stringify(S);
    try { await navigator.clipboard.writeText(t); toast('הגיבוי הועתק'); }
    catch { const r = $('#restore'); r.value = t; r.select(); toast('אפשר להעתיק את הטקסט המסומן'); } },
  restore: () => { let x; try { x = check(JSON.parse($('#restore').value)); } catch { return toast('הטקסט הזה אינו גיבוי תקין'); }
    change(() => { S = x; }, 'הנתונים שוחזרו'); },
};
// גיבוי שבור לא יחליף נתונים תקינים
function check(x) {
  const num = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const id = v => typeof v === 'string' && /^\w+$/.test(v);
  if (x?.v !== 1 || !Object.values(x.goals).every(num) || !['kcal', 'p', 'c', 'f', 'water'].every(k => num(x.goals[k]))) throw 0;
  const all = new Map([...FOODS, ...RECIPES].map(f => [f.id, f])), isDay = k => /^\d{4}-\d\d-\d\d$/.test(k);
  const pr = x.profile;
  if (pr && !(typeof pr.name === 'string' && pr.name && pr.name.length <= 20 && ['f', 'm'].includes(pr.sex) && ['own', 'calc'].includes(pr.by) && (pr.by === 'own' || (num(pr.age) && num(pr.cm) && Object.hasOwn(ACTIVITY, pr.act) && Object.hasOwn(GOAL, pr.goal))))) throw 0;
  for (const w of x.weights || []) if (!isDay(w.d) || !num(w.kg)) throw 0;
  if (!(x.rfavs || []).every(id)) throw 0;
  for (const f of x.custom) {
    if (!id(f.id) || typeof f.name !== 'string' || !GROUPS[f.group] || ![f.kcal, f.p, f.c, f.f, ...Object.values(f.units)].every(num) || !f.units.g) throw 0;
    all.set(f.id, f);
  }
  const items = l => l.forEach(i => { if (!all.get(i.fid)?.units[i.unit] || !num(i.q)) throw 0; });
  Object.values(x.base || {}).forEach(items); items(x.hist);
  for (const [k, d] of Object.entries(x.days)) { if (!isDay(k) || !num(d.water || 0) || ![undefined, 'w'].includes(d.plan) || (d.treat && !(num(d.treat.kcal) && typeof d.treat.name === 'string'))) throw 0; Object.values(d.meals || {}).forEach(items); }
  if (!x.favs.every(f => all.has(f))) throw 0;
  return upgrade(x);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a](b.dataset); });
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { V.q = t.value; $('#results').innerHTML = results(); }
  if (t.id === 'rq') { V.rq = t.value; $('#rlist').innerHTML = recipeList(); }
  if (t.id === 'swapq') $('#swaplist').innerHTML = swapList(itemsOf(V.meal)[V.swap], t.value);
  if (t.closest('#pform')) showTarget();
  if (t.id === 'etext' && W.rows.length) { W.rows = []; $('#eerr').textContent = ''; eatRows(); } // הטקסט השתנה: מחשבים מחדש
  const en = t.dataset.eq ?? t.dataset.ec ?? t.dataset.eu;
  if (en !== undefined) {
    const x = W.rows[en], q = parseFloat(t.value.replace(',', '.'));
    if (t.dataset.eu) x.unit = t.value; else if (t.dataset.eq) x.q = q > 0 && q <= 5000 ? q : 0; else x.kcal = q > 0 && q <= 5000 ? q : 0;
    $('#ek' + en).textContent = rowKcal(x); $('#etotal').innerHTML = eTotal(); $('#eerr').textContent = '';
  }
  if (t.id === 'amount') { D.typed = true; calc(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'target') V.target = e.target.value;
  if (e.target.id === 'unit') { // מעבר יחידה שומר על אותה כמות אוכל
    const f = food(D.fid), u = e.target.value, q = qty();
    const nq = D.kcal && !D.typed ? equivalentQty(f, u, D.kcal) : gramsOf(f, D.unit, q) / f.units[u];
    if (q) $('#amount').value = u === 'g' ? Math.max(1, Math.round(nq)) : Math.max(.1, round(nq, 1));
    D.unit = u; calc();
  }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const v = id => $('#' + id).value.trim(), num = id => v(id) === '' ? NaN : Number(v(id).replace(',', '.'));
  if (e.target.id === 'eat') {
    const err = t => { $('#eerr').textContent = t; };
    if (!W.rows.length) {
      if (!v('etext')) { err('צריך לכתוב מה אכלת.'); return $('#etext').focus(); }
      W.rows = parseMeal(v('etext'), [...S.custom.filter(f => !f.hidden), ...FOODS, ...RECIPES.filter(x => x.n)]);
      eatRows(); if (!W.rows.length) return err('לא מצאתי אוכל בטקסט. אפשר לנסח אחרת.');
      err(''); $('#etext').blur(); return $('#erows').scrollIntoView({ block: 'start' });
    }
    const bad = W.rows.findIndex(x => x.fid ? !x.q : !(x.kcal > 0));
    if (bad >= 0) { err(`חסר מספר ליד "${W.rows[bad].fid ? food(W.rows[bad].fid).name : W.rows[bad].text}". אפשר להשלים אותו או להסיר את השורה.`); return $(`[data-eq="${bad}"],[data-ec="${bad}"]`).focus(); }
    return saveEat();
  }
  if (e.target.id === 'pform') {
    const x = readProfile(); if (x.err) { $('#perr2').textContent = x.err; return $('#' + x.id).focus(); }
    const first = !S.profile, d = dayKey(new Date());
    change(() => {
      S.profile = x.p; S.goals = { ...S.goals, kcal: x.kcal, ...x.split }; V.sub = null;
      if (x.kg && S.weights.at(-1)?.kg !== x.kg) S.weights = [...S.weights.filter(w => w.d !== d), { d, kg: x.kg }].sort((a, b) => a.d < b.d ? -1 : 1);
    }, first ? '' : 'הפרופיל נשמר');
    return;
  }
  if (e.target.id === 'qty') {
    const q = qty(); if (!q) return $('#amount').focus();
    const d = D, i = { fid: d.fid, unit: v('unit'), q, note: v('note'), done: ['add', 'recipe'].includes(d.mode) ? V.day <= dayKey(new Date()) : !!itemsOf(d.meal)[d.n].done };
    if (d.mode === 'recipe') d.meal = v('rmeal');
    const replace = d.mode === 'recipe' && $('#rreplace').checked, keep = food(d.fid).keep;
    sheet.close(); V.swap = null;
    change(() => { editMeal(d.meal, l => { if (replace) return [i, ...l.filter(x => keep !== '*' && Object.entries(KEEP).some(([k, [g]]) => keep.includes(k) && food(x.fid).group === g))]; if (['add', 'recipe'].includes(d.mode)) l.push(i); else l[d.n] = i; }); if (d.mode !== 'edit') remember(i); if (d.mode === 'recipe') { V.tab = 'menu'; V.meal = d.meal; V.rec = null; } },
      { add: added(d.meal, i.done), recipe: added(d.meal, i.done), edit: 'הכמות עודכנה', swap: 'המוצר הוחלף' }[d.mode]);
  }
  if (e.target.id === 'newfood') {
    const f = { id: 'c' + Date.now(), name: v('nn'), group: v('ng'), kcal: num('nk'), p: num('np'), c: num('nc'), f: num('nf'), units: { g: 1 } };
    const err = !f.name ? 'חסר שם למוצר.' : ![f.kcal, f.p, f.c, f.f].every(x => x >= 0) ? 'צריך להזין מספר בכל ארבעת הערכים.' : f.kcal > 900 || f.p + f.c + f.f > 101 ? 'הערכים גבוהים מדי ל-100 גרם. כדאי לבדוק שוב בתווית.' : v('nu') && !(num('nu') > 0) ? 'משקל היחידה צריך להיות מספר גדול מאפס.' : '';
    if (err) return $('#nerr').textContent = err;
    if (v('nu')) f.units.u = num('nu');
    sheet.close(); V.seg = 'mine'; V.q = ''; change(() => S.custom.unshift(f), 'המוצר נשמר');
  }
  if (e.target.id === 'wform') {
    const kg = num('wk'), d = v('wd'), err = !(kg >= 30 && kg <= 300) ? 'צריך להזין משקל בין 30 ל-300 ק"ג.' : !d || d > dayKey(new Date()) ? 'צריך לבחור תאריך עד היום.' : '';
    if (err) return $('#werr').textContent = err;
    change(() => { S.weights = [...S.weights.filter(x => x.d !== d), { d, kg }].sort((a, b) => a.d < b.d ? -1 : 1); }, 'השקילה נשמרה');
  }
  if (e.target.id === 'tform') {
    const kcal = num('tk'), err = !v('tn') ? 'מה הייתה המנה?' : !(kcal > 0 && kcal <= 500) ? 'צריך להזין בין 1 ל-500 קלוריות.' : '';
    if (err) return $('#terr').textContent = err;
    const name = v('tn'); sheet.close(); change(() => editDay(x => { x.treat = { name, kcal }; }), 'המנה המותרת נוספה');
  }
  if (e.target.id === 'goals') {
    const g = { kcal: num('gk'), water: num('gw'), p: num('gp'), c: num('gc'), f: num('gf') };
    const err = !(g.kcal >= 800 && g.kcal <= 6000) ? 'יעד הקלוריות צריך להיות בין 800 ל-6000.' : !(g.water > 0) ? 'יעד המים צריך להיות גדול מאפס.' : ![g.p, g.c, g.f].every(x => x > 0) || Math.abs(g.p + g.c + g.f - 100) > .01 ? 'שלושת האחוזים צריכים להסתכם ב-100.' : '';
    if (err) return $('#gerr').textContent = err;
    change(() => { if (g.kcal !== S.goals.kcal) S.profile = { name: S.profile.name, sex: S.profile.sex, by: 'own' }; S.goals = g; }, 'היעדים נשמרו');
  }
});
// אחרי חצות עוברים ליום החדש, רק אם המסך היה על "היום"
document.addEventListener('visibilitychange', () => {
  const t = dayKey(new Date());
  if (!document.hidden && t !== seenToday) { if (V.day === seenToday) V.day = t; seenToday = t; if (!sheet.open) render(); }
});
render();
if (window.top === window && location.protocol === 'https:') {
  navigator.storage?.persist?.();
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}
