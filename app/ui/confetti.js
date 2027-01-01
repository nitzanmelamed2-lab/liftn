// קונפטי על כל המסך, פעם אחת (WRK-14). ציור אחד ב-canvas, ולכן קל לטלפון. המיקום מחושב לפי הזמן, ולא לפי מספר הפריימים.
// לא חוסם לחיצות ומוסתר מקורא מסך. עם "הפחתת תנועה" לא מופיע.
import { still } from "./motion.js";

const PIECES = 110, LIFE = 2.2, DRAG = 3.4;
const COLORS = ["action", "chart-line", "confetti-pink", "thumb-pink-2", "thumb-peach-2", "thumb-lilac-2", "confetti-lilac", "water-to"];
let stop = () => {};
export const stopConfetti = () => stop();

const between = (low, high) => low + Math.random() * (high - low);
// כל צורה מצוירת סביב האפס, בגודל s
const SHAPES = [
  (c, s) => c.fillRect(-s / 2, -s * 0.3, s, s * 0.6),
  (c, s) => c.fillRect(-s * 0.4, -s * 0.4, s * 0.8, s * 0.8),
  (c, s) => { c.beginPath(); c.arc(0, 0, s * 0.42, 0, 7); c.fill(); },
  (c, s) => { c.beginPath(); c.moveTo(0, -s / 2); c.lineTo(s / 2, s * 0.4); c.lineTo(-s / 2, s * 0.4); c.fill(); },
  (c, s) => { c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(-s / 2, -s * 0.7, 0, 0); c.quadraticCurveTo(s / 2, s * 0.7, s, 0); c.lineWidth = s * 0.28; c.stroke(); }, // סרט
];

// from: ממה הקונפטי מתפרץ. מחוץ למסך, או בלי רכיב: מהמקום הקרוב שנראה
export function confetti(from) {
  stop();
  if (still() || document.hidden) return;
  const width = innerWidth, height = innerHeight, box = from?.getBoundingClientRect() ?? { left: width / 2, right: width / 2, top: height * 0.6, bottom: height * 0.6 };
  const x0 = Math.min(width, Math.max(0, (box.left + box.right) / 2)), y0 = Math.min(height, Math.max(0, (box.top + box.bottom) / 2));
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d"), sharp = Math.min(2, devicePixelRatio || 1), style = getComputedStyle(document.documentElement);
  if (!c) return;
  const colors = COLORS.map((name) => style.getPropertyValue(`--${name}`).trim());
  canvas.className = "confetti"; canvas.setAttribute("aria-hidden", "true"); canvas.width = width * sharp; canvas.height = height * sharp;
  const fall = height * 0.27, pieces = Array.from({ length: PIECES }, (_, i) => ({
    color: colors[i % colors.length], draw: SHAPES[i % SHAPES.length], size: between(10, 20), side: between(-0.05, 1.05) * width - x0, rise: between(0.1, 1.3) * Math.max(y0, height * 0.5),
    fall: fall * between(0.75, 1.25), angle: between(0, 6.3), turn: between(-7, 7), flip: between(4, 11), phase: between(0, 6.3), sway: between(4, 16), end: LIFE * between(0.8, 1),
  }));
  let frame, start;
  const draw = (now) => {
    start ??= now;
    const t = (now - start) / 1000, out = 1 - Math.exp(-DRAG * t);
    if (t > LIFE) return stop();
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      if (t > p.end) continue;
      const angle = p.angle + p.turn * t, cos = Math.cos(angle) * sharp, sin = Math.sin(angle) * sharp, flip = Math.cos(p.phase + p.flip * t); // flip: הנייר מתהפך
      c.setTransform(cos, sin, -sin * flip, cos * flip, (x0 + p.side * out + Math.sin(p.phase + t * 4) * p.sway * out) * sharp, (y0 - p.rise * out + p.fall * t * t) * sharp);
      c.globalAlpha = Math.min(1, (p.end - t) / 0.45); c.fillStyle = c.strokeStyle = p.color;
      p.draw(c, p.size);
    }
    frame = requestAnimationFrame(draw);
  };
  const hide = () => { if (document.hidden) stop(); };
  stop = () => { cancelAnimationFrame(frame); canvas.remove(); removeEventListener("hashchange", stop); document.removeEventListener("visibilitychange", hide); stop = () => {}; };
  addEventListener("hashchange", stop); document.addEventListener("visibilitychange", hide);
  document.body.append(canvas);
  frame = requestAnimationFrame(draw);
}
