// גרף קו פשוט ב-SVG (WRK-10, PRG-02). בלי מגמה, יעד או צבע של טוב ורע. המספרים הם טקסט רגיל מחוץ ל-SVG, ולכן גדלים עם הגופן.
import { el, svg } from "./dom.js";

const DOTS = 30, LONG_DAYS = 300; // מעל זה הנקודות מכסות את הקו
// טווח הציר, במספרים שלמים. min: טווח שלא יורדים ממנו, כדי שהבדל קטן לא ייראה כמו קפיצה
export function axisRange(values, min) {
  const low = Math.min(...values), high = Math.max(...values), spare = Math.max(0, min - (high - low)) / 2;
  const from = Math.max(0, Math.floor(low - spare)), to = Math.max(Math.ceil(high + spare), from + min);
  return [from, (to - from) % 2 ? to + 1 : to];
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

// points: [{ date, at, value }] מהישן לחדש, לפחות שתיים. unit: לתיאור בקורא מסך
export function chart({ title, unit, points, min = 6 }) {
  const values = points.map((p) => p.value), range = axisRange(values, min), at = place(points, range), dates = rangeOf(points), round = (n) => n.toFixed(2);
  const line = `M${at.map((p) => `${round(p.x)} ${round(p.y)}`).join("L")}`;
  const image = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", role: "img", "aria-label": `${title}. ${points.length} נקודות, ${dates.text}. הנמוך: ${Math.min(...values)} ${unit}. הגבוה: ${Math.max(...values)} ${unit}. הרשימה המלאה מתחת.` },
    ...[0, 50, 100].map((y) => svg("path", { class: "grid-line", d: `M0 ${y}H100` })), svg("path", { class: "line", d: line }),
    ...(points.length <= DOTS ? [svg("path", { class: "dots", d: at.map((p) => `M${round(p.x)} ${round(p.y)}h0.001`).join("") })] : []));
  const [from, to] = range;
  return el("figure", { class: "chart" }, el("figcaption", {}, el("strong", { class: "block font-strong" }, title), el("span", { class: "hint" }, `${dates.text}. הישן משמאל, החדש מימין.`)),
    el("div", { class: "plot", dir: "ltr" }, el("div", { class: "scale", "aria-hidden": "true" }, [to, (from + to) / 2, from].map((n) => el("span", {}, String(n)))), el("div", { class: "area" }, image),
      el("div", { class: "span", "aria-hidden": "true" }, el("span", {}, dates.from), el("span", {}, dates.to))));
}
