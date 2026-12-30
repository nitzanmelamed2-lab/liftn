// מה שמשותף לסרטוני האימון ולהדגמות של התרגילים (WRK-06, WRK-11): ההסכמה, הקרדיט והנגן הרשמי.
import { el } from "../ui/dom.js";
import { watchUrl } from "./videos.js";

// ההסכמה נשמרת בטלפון עד היציאה מהחשבון. 2: הנוסח שכולל גם הדגמות. מי שהסכימה לנוסח הקודם נשאלת שוב
const AGREED = "liftn-videos", WORDING = "2", SLOW_MS = 15000;
let agreedNow = false;
export const agreed = () => { try { return agreedNow || localStorage.getItem(AGREED) === WORDING; } catch { return agreedNow; } };
function agree() { agreedNow = true; try { localStorage.setItem(AGREED, WORDING); } catch { /* הדפדפן חוסם שמירה. ההסכמה נשארת בזיכרון */ } }
export function forgetConsent() { agreedNow = false; try { localStorage.removeItem(AGREED); } catch { /* אין מה למחוק */ } }

const newTab = () => el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)");
const out = (href, text) => el("a", { href, target: "_blank", rel: "noopener" }, text, newTab());
// next: מה קורה מיד אחרי ההסכמה. later: מה קורה ב"לא עכשיו". בלי later אין כפתור כזה
export function consent({ done, button, next, later, id = "before" }) {
  return el("section", { class: "card stack", "aria-labelledby": id },
    el("h2", { id, tabindex: "-1" }, "לפני שממשיכים"),
    el("p", {}, "סרטוני האימון, התמונות שלהם וההדגמות של התרגילים מגיעים מ-YouTube, דרך השירותים של YouTube (YouTube API Services). ההסכמה כאן היא לכולם."),
    el("ul", { class: "list-disc ps-5 stack !gap-1" },
      el("li", {}, "כשרשימת הסרטונים נפתחת, Google מקבלת את כתובת הרשת ופרטים על הדפדפן שלך, כדי לשלוח את התמונות."),
      el("li", {}, "כשמפעילים סרטון או הדגמה, Google מקבלת גם מידע על הצפייה, עשויה לשמור מידע בדפדפן, ועשויה להציג פרסומות."),
      el("li", {}, "LiftN לא שולחת ל-YouTube את השם, האימייל, האימונים או דיווחי הכאב שלך, ולא שומרת במה צפית.")),
    el("p", {}, "בלחיצה על הכפתור מסכימים לזה, ל", out("https://www.youtube.com/t/terms", "תנאי השימוש של YouTube"), " ול", out("https://policies.google.com/privacy", "מדיניות הפרטיות של Google"), ".", next && ` ${next}`),
    el("p", { class: "hint" }, "ההסכמה נשמרת בטלפון הזה, ונמחקת ביציאה מהחשבון. הפירוט נמצא תמיד ב", el("a", { href: "credits.html#youtube" }, "מקורות ורישיונות"), "."),
    el("button", { class: "btn", type: "button", onclick: () => { agree(); done(); } }, button),
    later && el("button", { class: "btn-text", type: "button", onclick: later }, "לא עכשיו"));
}

export const credit = ({ youtubeId, channel }, title) => el("p", { class: "credit" }, el("span", {}, "הסרטון של ", el("bdi", {}, channel)),
  el("a", { class: "yt", href: watchUrl(youtubeId), target: "_blank", rel: "noopener", "aria-label": `${title}, לפתיחה ב-YouTube (נפתח בלשונית חדשה)` }, el("img", { src: "ui/brand/youtube-icon.svg", alt: "", width: 29, height: 20 }), "YouTube"));
export const openLink = (id) => el("a", { class: "btn btn-outline", href: watchUrl(id), target: "_blank", rel: "noopener" }, "לפתיחה ב-YouTube", newTab());

// slow: הנגן עוד לא נטען אחרי 15 שניות. loaded: הוא נטען
export function player({ src, title, slow, loaded }) {
  // referrerpolicy: בלי כתובת האתר YouTube חוסם את הנגן (שגיאה 153)
  const frame = el("iframe", { class: "player", title: `נגן YouTube: ${title}`, allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin", src });
  const timer = setTimeout(() => { if (frame.isConnected) slow(); }, SLOW_MS);
  frame.addEventListener("load", () => { clearTimeout(timer); loaded(); });
  return frame;
}
