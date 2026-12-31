// המקום היחיד שמחבר אימון או תרגיל לתמונה קטנה. בינתיים לפי אזור בגוף. כשתהיה תמונה לכל תרגיל, מוסיפים אותה ל-OWN.
import { EXERCISES } from "../workouts/exercises.js";
import { el, icon } from "./dom.js";

const OWN = {}; // exerciseId: שם קובץ ב-ui/photos
const COACH = ["lia", "nitzan"], TONES = 3;
const file = (name) => new URL(`photos/${name}.webp`, import.meta.url).href;

export const regionOf = ({ exerciseId, region }) => EXERCISES[exerciseId]?.region ?? region;
const legs = (exercises) => exercises.length > 0 && exercises.filter((e) => regionOf(e) === "lower").length > exercises.length / 2;

// index: המקום ברשימה. לפיו מתחלפים הצבע והמאמנת. exercises: תרגיל אחד, או כל התרגילים של אימון
export function thumb(exercises, index = 0) {
  const own = exercises.length === 1 && OWN[exercises[0].exerciseId];
  return el("span", { class: "thumb", "data-tone": index % TONES }, el("img", { src: file(own || `thumb-${COACH[index % COACH.length]}-${legs(exercises) ? "legs" : "upper"}`), alt: "" }));
}
// ב"אימונים אחרונים": תמונה של המאמנת שנבחרה (area: legs או upper), או אייקון. הצבע קבוע לכל סוג
export const coachThumb = (coach, area) => el("span", { class: "thumb", "data-tone": 0 }, el("img", { src: file(`thumb-${coach}-${area}`), alt: "" }));
export const iconThumb = ([name, tone]) => el("span", { class: "thumb", "data-tone": tone }, icon(name, 32));
