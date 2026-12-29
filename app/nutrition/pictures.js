// המקום היחיד שמחבר מתכון לתמונה. ליה וניצן יצרו את התמונות ב-Gemini, והן להמחשה בלבד.
// להוספה: שני קבצים בתיקייה app/nutrition/pictures, <מזהה>.webp (גדולה, יחס 4:3) ו-<מזהה>-small.webp (ריבוע), ואז המזהה כאן.
export const PICTURES = [
  "own-01", "own-02", "own-03", "own-04", "own-05", "own-06", "own-07", "own-08", "own-09", "own-10", "own-11", "own-12", "own-13",
  "own-14", "own-15", "own-16", "own-17", "own-18", "own-19", "own-20", "own-21", "own-22", "own-23", "own-24", "own-25", "own-26",
  "nhlbi-01", "nhlbi-02", "nhlbi-03", "nhlbi-04", "nhlbi-05", "nhlbi-06", "nhlbi-07", "nhlbi-08", "nhlbi-09", "nhlbi-10", "nhlbi-11", "nhlbi-12", "nhlbi-13",
  "nhlbi-14", "nhlbi-15", "nhlbi-16", "nhlbi-17", "nhlbi-18", "nhlbi-19", "nhlbi-20", "nhlbi-21", "nhlbi-22", "nhlbi-23", "nhlbi-24", "nhlbi-25", "nhlbi-26",
  "nhlbi-27", "nhlbi-28", "nhlbi-29", "nhlbi-30", "nhlbi-31", "nhlbi-32", "nhlbi-33", "nhlbi-34", "nhlbi-35", "nhlbi-36", "nhlbi-37", "nhlbi-38", "nhlbi-39",
  "nhlbi-40", "nhlbi-41", "nhlbi-42", "nhlbi-43", "nhlbi-44", "nhlbi-45", "nhlbi-46", "nhlbi-47", "nhlbi-48", "nhlbi-49", "nhlbi-50", "nhlbi-51", "nhlbi-52",
  "nhlbi-53", "nhlbi-54", "nhlbi-55", "nhlbi-56", "nhlbi-57", "nhlbi-58", "nhlbi-59", "nhlbi-60", "nhlbi-61", "nhlbi-62", "nhlbi-63", "nhlbi-64", "nhlbi-65",
  "nhlbi-66", "nhlbi-67", "nhlbi-68", "nhlbi-69", "nhlbi-70", "nhlbi-71", "nhlbi-72", "nhlbi-73", "nhlbi-74", "nhlbi-75", "nhlbi-76",
];

export function pictureOf(id, size = "large") {
  return PICTURES.includes(id) ? new URL(`./pictures/${id}${size === "small" ? "-small" : ""}.webp`, import.meta.url).href : null;
}
