// גרף קו ב-SVG עם בחירת נקודה (WRK-10, PRG-02). בלי מגמה, יעד או צבע של טוב ורע. המספרים הם טקסט רגיל מחוץ ל-SVG, ולכן גדלים עם הגופן.
import { el, svg } from "./dom.js";

const DOTS = 30, LONG_DAYS = 300; // מעל זה הנקודות מכסות את הקו
const SIDE = 12; // השוליים בצדי הגרף (px-3 ב-ui.css). המספר ליד הנקודה יכול לגלוש אליהם
// טווח הציר, במספרים שלמים. min: טווח שלא יורדים ממנו, כדי שהבדל קטן לא ייראה כמו קפיצה
// round: קפיצות של הציר, למספרים גדולים
export function axisRange(values, min, round = 1) {
  const low = Math.min(...values), high = Math.max(...values), spare = Math.max(0, min - (high - low)) / 2;
  const from = Math.max(0, Math.floor((low - spare) / round) * round), to = Math.max(Math.ceil((high + spare) / round) * round, from + min);
  return [from, (to - from) / round % 2 ? to + round : to];
}
// x ו-y ב-0 עד 100. הישן משמאל, והמרחק לפי הזמן שעבר
export function place(points, [from, to]) {
  const start = points[0].at, span = points.at(-1).at - start;
  return points.map((p) => ({ x: span ? (p.at - start) / span * 100 : 50, y: 100 - (p.value - from) / (to - from) * 100 }));
}
const short = (date, year) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}${year ? `.${date.slice(0, 4)}` : ""}`;
export function rangeOf(points) {
  const year = points.at(-1).at - points[0].at > LONG_DAYS * 864e5, [from, to] = [points[0], points.at(-1)].map((p) => short(p.date, year));
  return { from, to, text: from === to ? `ב-${to}` : `מ-${from} עד ${to}` };
}

const round = (n) => n.toFixed(3), fullDate = (date) => short(date, true);

// קו מעוגל שעובר בנקודות ולא חורג מהן: Fritsch-Carlson. בין שתי נקודות הוא רק עולה, רק יורד או ישר
export function curve(at) {
  const gaps = at.slice(1).map((p, i) => ({ h: p.x - at[i].x, slope: p.x - at[i].x ? (p.y - at[i].y) / (p.x - at[i].x) : 0 }));
  const tilt = at.map((_, i) => {
    const [a, b] = [gaps[i - 1], gaps[i]];
    if (!a || !b) return (a ?? b)?.slope ?? 0;
    return a.slope * b.slope <= 0 ? 0 : 3 * (a.h + b.h) / ((2 * b.h + a.h) / a.slope + (b.h + 2 * a.h) / b.slope);
  });
  return `M${round(at[0].x)} ${round(at[0].y)}` + gaps.map(({ h }, i) => {
    const [p, q] = [at[i], at[i + 1]], end = `${round(q.x)} ${round(q.y)}`;
    return h ? `C${round(p.x + h / 3)} ${round(p.y + tilt[i] * h / 3)} ${round(q.x - h / 3)} ${round(q.y - tilt[i + 1] * h / 3)} ${end}` : `L${end}`;
  }).join("");
}
// הנקודה הקרובה למקום שנגעו בו. באותו מרחק לרוחב: הקרובה לגובה
export function nearest(at, x, y) {
  let best = 0;
  at.forEach((p, i) => { const by = Math.abs(p.x - x) - Math.abs(at[best].x - x); if (by < 0 || (by === 0 && Math.abs(p.y - y) < Math.abs(at[best].y - y))) best = i; });
  return best;
}

// בחירה במגע ובעכבר. גלילה למעלה ולמטה נשארת של הדף, ולכן באצבע בוחרים רק בהחלקה לצדדים או בסוף נגיעה
function touchable(area, image, choose, input) {
  let from, dragging = false;
  const pick = (event) => { const box = image.getBoundingClientRect(); choose((event.clientX - box.x) / box.width * 100, (event.clientY - box.y) / box.height * 100); };
  const stop = () => { from = undefined; dragging = false; };
  area.addEventListener("pointerdown", (event) => {
    if (from || event.button !== 0) return;
    from = event; dragging = event.pointerType === "mouse"; area.setPointerCapture(event.pointerId);
    if (dragging) pick(event);
  });
  area.addEventListener("pointermove", (event) => {
    if (event.pointerId !== from?.pointerId) return;
    const across = Math.abs(event.clientX - from.clientX);
    dragging ||= across > 6 && across > Math.abs(event.clientY - from.clientY);
    if (dragging) pick(event);
  });
  area.addEventListener("pointerup", (event) => {
    if (event.pointerId !== from?.pointerId) return;
    if (dragging || Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) < 10) pick(event);
    if (event.pointerType === "mouse") input.focus({ preventScroll: true }); // ואז החצים ממשיכים מהנקודה
    stop();
  });
  area.addEventListener("pointercancel", (event) => { if (event.pointerId === from?.pointerId) stop(); });
  // החלקה לצדדים לא חוזרת לדף הקודם
  area.addEventListener("touchmove", (event) => { if (dragging && event.cancelable) event.preventDefault(); }, { passive: false });
}

// הגרף עצמו. onpick נקרא בכל בחירה
function plot({ id, title, unit, points, min, step, chosen, onpick }) {
  const values = points.map((p) => p.value), range = axisRange(values, min, step), [from, to] = range, at = place(points, range), dates = rangeOf(points), line = curve(at);
  const stem = svg("path", { class: "stem" }), halo = svg("path", { class: "halo" }), dot = svg("path", { class: "dot" });
  const image = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", role: "img", "aria-label": `${title}. ${points.length} נקודות, ${dates.text}. הנמוך: ${Math.min(...values)} ${unit}. הגבוה: ${Math.max(...values)} ${unit}. הרשימה המלאה מתחת.` },
    svg("linearGradient", { id: `${id}-fade`, x1: 0, y1: 0, x2: 0, y2: 1 }, svg("stop", { offset: 0, class: "near" }), svg("stop", { offset: 1, class: "far" })),
    ...[0, 50, 100].map((y) => svg("path", { class: "grid-line", d: `M0 ${y}H100` })),
    svg("path", { class: "under", style: `fill:url(#${id}-fade)`, d: `${line}L${round(at.at(-1).x)} 100L${round(at[0].x)} 100Z` }), stem, svg("path", { class: "line", d: line }),
    ...(points.length <= DOTS ? [svg("path", { class: "dots", d: at.map((p) => `M${round(p.x)} ${round(p.y)}h0.001`).join("") })] : []), halo, dot);
  // המספר ליד הנקודה: מעליה, ובשקע של הקו מתחתיה
  const tags = points.map((p, i) => p.tag && el("span", { class: `tag${at[i - 1]?.y < at[i].y && at[i + 1]?.y < at[i].y && at[i].y < 75 ? " below" : ""}`, style: `top:${round(at[i].y)}%` }, p.tag)).filter(Boolean);
  const input = el("input", { id: `${id}-point`, type: "range", dir: "ltr", min: 0, max: points.length - 1, step: 1, "aria-label": `${title}: בחירת נקודה`, oninput: () => pick(Number(input.value)) });
  const canvas = el("div", { class: "canvas" }, image, tags.length > 0 && el("div", { "aria-hidden": "true" }, tags)), area = el("div", { class: "area" }, canvas, input);
  let now;
  // כל המספרים, או רק של הנקודה שנבחרה כשהם נוגעים זה בזה
  function fit() {
    if (!tags.length || !canvas.clientWidth) return;
    for (const tag of tags) tag.hidden = false;
    const wide = canvas.clientWidth, size = tags.map((tag) => tag.offsetWidth), left = tags.map((_, i) => Math.min(Math.max(at[i].x / 100 * wide - size[i] / 2, -SIDE), wide + SIDE - size[i]));
    const crowded = left.some((x, i) => i > 0 && x < left[i - 1] + size[i - 1] + 4);
    tags.forEach((tag, i) => { tag.style.left = `${left[i]}px`; tag.hidden = crowded && i !== now; tag.classList.toggle("now", i === now); });
  }
  function pick(i) {
    if (i === now) return;
    now = i;
    const p = `M${round(at[i].x)} ${round(at[i].y)}h0.001`;
    stem.setAttribute("d", `M${round(at[i].x)} 0V100`); halo.setAttribute("d", p); dot.setAttribute("d", p);
    input.value = i; input.setAttribute("aria-valuetext", `${points[i].text}, ${fullDate(points[i].date)}`);
    fit(); onpick(points[i]);
  }
  touchable(area, image, (x, y) => pick(nearest(at, x, y)), input);
  if (tags.length) new ResizeObserver(fit).observe(canvas);
  pick(chosen);
  return [el("div", { class: "plot", dir: "ltr" }, el("div", { class: "scale", "aria-hidden": "true" }, [to, (from + to) / 2, from].map((n) => el("span", {}, n.toLocaleString("he-IL")))), area,
    el("div", { class: "span", "aria-hidden": "true" }, el("span", {}, dates.from), el("span", {}, dates.to))), el("p", { class: "hint" }, `${dates.text}. הישן משמאל, החדש מימין.`)];
}

// points: [{ date, at, value, text, tag }] מהישן לחדש, לפחות שתיים. text: מה כתוב למעלה. tag: מה כתוב ליד הנקודה.
// unit: לתיאור בקורא מסך. what: של מה הנקודות, ברבים. since: היום הראשון ב"חודש אחרון". ranges: [שם, כותרת, יום ראשון, "ב-30 הימים"], במקום שני הטווחים הרגילים. tone: גוון אחר. state: { range, chosen }, נשמר אצל מי שקורא
export function chart({ id, title, unit, what, points, since, state, notes = [], min = 6, round: step, tone, ranges = [["month", "חודש אחרון", since, "ב-30 הימים האחרונים"], ["all", "הכול"]] }) {
  const number = el("strong", { class: "number" }), date = el("span", { class: "date" }), body = el("div", { class: "body" }), message = el("p", { role: "status" });
  const show = (p) => { number.textContent = p?.text ?? ""; date.textContent = p ? fullDate(p.date) : ""; };
  const now = () => ranges.find(([name]) => name === state.range) ?? ranges.at(-1);
  const buttons = ranges.map(([name, text]) => el("button", { id: `${id}-${name}`, type: "button", onclick: () => { if (now()[0] !== name) { state.range = name; draw(); } } }, text));
  function draw() {
    const [name, , from, within] = now(), shown = from ? points.filter((p) => p.date >= from) : points;
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(ranges[i][0] === name)));
    // הנקודה שנבחרה נשארת אם היא מוצגת. אחרת האחרונה
    let chosen = shown.indexOf(state.chosen);
    if (chosen < 0 && state.chosen) chosen = shown.findLastIndex((p) => p.at === state.chosen.at);
    if (chosen < 0) { state.chosen = undefined; chosen = shown.length - 1; }
    show(shown[chosen]);
    message.textContent = shown.length > 1 ? "" : shown.length ? `${within} יש רק נקודה אחת. הגרף מופיע משתי נקודות.` : `אין ${what} ${within}.`;
    let ready = false; // הבחירה הראשונה היא ברירת מחדל, ולא של המשתמשת
    body.replaceChildren(...(shown.length > 1 ? plot({ id, title, unit, points: shown, min, step, chosen, onpick: (p) => { show(p); if (ready) state.chosen = p; } }) : []));
    ready = true;
  }
  draw();
  return el("figure", { class: `chart tint${tone ? ` ${tone}` : ""}` }, el("figcaption", { class: "font-strong" }, title), el("p", { class: "readout" }, number, date),
    el("div", { class: "ranges", role: "group", "aria-label": `${title}: איזה טווח להציג` }, buttons), message, body, notes.filter(Boolean).map((text) => el("p", { class: "hint" }, text)));
}
