// תנועה, עם Motion מהמאגר. רק transform ו-opacity. עם "הפחתת תנועה" שום דבר לא זז, והמסך מוצג מיד.
import { animate } from "../vendor/motion.js";
import { ringTurns, turnRing } from "./parts.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const still = () => calm.matches;
const EASE = [0.22, 0.8, 0.3, 1], MOVE = 0.4;
const moving = [".cut[data-move]", ".nav .spot"];

// לפני החלפת מסך: איפה היו המאמנת והסימון בתפריט
export function placesIn(root) {
  if (still()) return null;
  return Object.fromEntries(moving.map((selector) => { const node = root.querySelector(selector); return [selector, node && { who: node.dataset.move, box: node.getBoundingClientRect() }]; }));
}
const run = (node, frames, options = {}) => animate(node, frames, { duration: MOVE, ease: EASE, ...options }).finished.then(() => { for (const name of Object.keys(frames)) node.style[name] = options.keep?.[name] ?? ""; }).catch(() => {});

export function enter(root, before) {
  if (still() || !before) return;
  const zoom = Number(getComputedStyle(document.body).zoom) || 1; // במחשב הכול מוגדל, וגם המרחק
  for (const [selector, old] of Object.entries(before)) {
    const node = old && root.querySelector(selector);
    if (!node || node.dataset.move !== old.who || !old.box.width) continue;
    const box = node.getBoundingClientRect();
    if (box.width) run(node, { transform: [`translate(${(old.box.x - box.x) / zoom}px, ${(old.box.y - box.y) / zoom}px) scale(${old.box.width / box.width}, ${selector === ".nav .spot" ? old.box.height / box.height : old.box.width / box.width})`, "none"] });
  }
  const sheet = root.querySelector(".sheet") ?? root.querySelector("main:not(.chat)");
  if (sheet) run(sheet, { opacity: [0, 1], ...(sheet.matches(".sheet") && { transform: ["translateY(24px)", "none"] }) });
  fill(root);
}

// טבעות מתמלאות ומספרים עולים, פעם אחת בכניסה למסך
function fill(root) {
  for (const node of root.querySelectorAll(".dial[data-part]:not(.live, [data-from])")) {
    const angles = ringTurns(Number(node.dataset.part)), total = angles[0] + angles[1];
    let delay = 0;
    node.querySelectorAll(".arc").forEach((arc, i) => {
      if (!angles[i]) return;
      const duration = 0.7 * angles[i] / total, end = `rotate(${-angles[i]}deg)`;
      if (i) { arc.style.opacity = 0; setTimeout(() => { arc.style.opacity = 1; }, delay * 1000); }
      run(arc, { transform: ["rotate(0deg)", end] }, { duration, delay, ease: "linear", keep: { transform: end } });
      delay += duration;
    });
  }
  climb([...root.querySelectorAll("[data-from]")]);
  const numbers = [...root.querySelectorAll("[data-count]")], from = performance.now();
  if (!numbers.length) return;
  const tick = (now) => {
    const part = Math.min(1, Math.max(0, (now - from) / 700));
    for (const node of numbers) node.textContent = Math.round(Number(node.dataset.count) * part);
    if (part < 1 && numbers[0].isConnected) requestAnimationFrame(tick);
    else for (const node of numbers) node.textContent = node.dataset.count;
  };
  tick(from);
}

// טבעת או מספר שהשתנו עכשיו: מהערך הקודם (data-from) לחדש (data-part או data-to)
function climb(nodes) {
  if (!nodes.length) return;
  const start = performance.now(), ends = nodes.map(({ dataset: { from, part, to } }) => [Number(from), Number(part ?? to)]);
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / 700)), part = 1 - (1 - t) ** 3;
    nodes.forEach((node, i) => { const [from, to] = ends[i], x = from + (to - from) * part; if (node.dataset.part) turnRing(node, x); else node.textContent = Math.round(x).toLocaleString("he-IL"); });
    if (t < 1 && nodes[0].isConnected) requestAnimationFrame(tick);
    else for (const node of nodes) delete node.dataset.from;
  };
  tick(start);
}

// סימון שהופיע עכשיו: ה-✓ של סט, או הטיימר
export function pop(node, from = 0.5) { if (node && !still()) run(node, { transform: [`scale(${from})`, "none"], opacity: [0, 1] }, { duration: 0.25 }); }
