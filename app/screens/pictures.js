// תמונה קטנה ליד מאכל או מתכון. תמיד קישוט: השם כתוב בשורה, ולכן alt ריק. הגודל קבוע, והתוכן לא קופץ כשהיא נטענת
import { DRAWINGS, PLATE, drawingOf, drawingUrl } from "../nutrition/drawings.js";
import { pictureOf } from "../nutrition/pictures.js";
import { recipeOf } from "../nutrition/recipes.js";
import { el, icon } from "../ui/dom.js";

const ICONS = { בוקר: "coffee", צהריים: "bowl-food", ערב: "cooking-pot", נשנוש: "carrot", קינוח: "cookie", תוספת: "leaf" };
export const mealIcon = (recipe) => ICONS[recipe.meal];
export const thumb = (name, tone = 0) => el("span", { class: "thumb", "data-tone": tone % 3 }, icon(name, 30));
// loading לפני src, אחרת חלק מהדפדפנים טוענים את כולן מיד
const lazy = (src, size) => el("img", { loading: "lazy", decoding: "async", src, alt: "", width: size, height: size });
// תמונה אם יש, ואייקון אם אין או אם היא לא נטענה
export function dishThumb(recipe, tone) {
  const box = thumb(mealIcon(recipe), tone), src = pictureOf(recipe.id, "small");
  if (src) {
    const drawn = box.firstChild, image = lazy(src, 62);
    image.addEventListener("error", () => image.replaceWith(drawn));
    drawn.replaceWith(image);
  }
  return box;
}

const TONES = 3;
function drawn(name) {
  const image = lazy(drawingUrl(name), 38);
  // בלי חיבור, ציור שעוד לא נטען: צלחת, שנשמרת מראש. גם היא חסרה: נשאר הריבוע הצבעוני
  image.addEventListener("error", () => { if (name !== PLATE && image.src !== drawingUrl(PLATE)) image.src = drawingUrl(PLATE); else image.remove(); });
  return el("span", { class: "art", "data-tone": DRAWINGS.indexOf(name) % TONES, "aria-hidden": "true" }, image);
}
// kind: כמו ביומן. food: מהמאגר, own: מוצר אישי, free: הערכת AI, recipe: מתכון
export function art(kind, name, ref) {
  const recipe = kind === "recipe" && recipeOf(ref), src = recipe && pictureOf(ref, "small");
  if (!src) return drawn(drawingOf(name, { sure: kind === "own" }));
  const image = lazy(src, 46);
  image.addEventListener("error", () => box.replaceWith(drawn(PLATE)));
  const box = el("span", { class: "art photo", "aria-hidden": "true" }, image);
  return box;
}
