// בניית רכיבים. טקסט נכנס תמיד כ-textContent, ולכן תוכן של משתמשת לא יכול להפוך לקוד בדף.
import { ICONS } from "./icons.js";

const SVG = "http://www.w3.org/2000/svg";

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== undefined && child !== null && child !== false));
  return node;
}

export function svg(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export const icon = (name, size = 28) =>
  svg("svg", { viewBox: "0 0 256 256", width: size, height: size, fill: "currentColor", "aria-hidden": "true" }, svg("path", { d: ICONS[name] }));

// הקו הזורם של הכרטיס הראשי, כמו בלוגו
export const flowLines = () => svg("svg", { viewBox: "0 0 505 300", preserveAspectRatio: "none", fill: "none", stroke: "var(--soft)", "aria-hidden": "true" },
  svg("path", { opacity: ".7", "stroke-width": "2", d: "M0 262C70 275 116 215 116 160S44 80 44 130 130 268 240 268 420 262 505 225" }),
  svg("path", { opacity: ".4", "stroke-width": "2", d: "M0 280C90 285 146 215 146 150S36 45 36 130 120 288 240 290 420 284 505 250" }));
