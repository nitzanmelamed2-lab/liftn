// המקום היחיד שמחבר מתכון לתמונה. התמונות נוצרו ב-AI, ונשמרות באתר שלנו.
// להוספה: שני קבצים בתיקייה app/nutrition/pictures, <מזהה>.webp (גדולה, יחס 4:3) ו-<מזהה>-small.webp (ריבוע), ואז המזהה כאן.
export const PICTURES = [];

export function pictureOf(id, size = "large") {
  return PICTURES.includes(id) ? new URL(`./pictures/${id}${size === "small" ? "-small" : ""}.webp`, import.meta.url).href : null;
}
