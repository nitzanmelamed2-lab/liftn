// הדגמה בלופ, בתוך "איך עושים" (WRK-11). הנגן נטען רק בלחיצה: על "לצפייה בהדגמה", ובפעם הראשונה על כפתור ההסכמה. רק אחד בכל פעם. ההנחיות הכתובות נשארות תמיד.
import { el, icon } from "../ui/dom.js";
import { EXERCISES } from "./exercises.js";
import { demoOf, demoUrl } from "./videos.js";
import { agreed, consent, credit, openLink, player } from "./youtube.js";

let playing = null; // { root, stop }: ההדגמה שמתנגנת עכשיו
export const playingDemo = () => (playing?.root.isConnected ? playing.root : null);

// onChange: אחרי שהנגן נוסף או הוסר
export function demoBox(exerciseId, onChange) {
  const video = demoOf(exerciseId);
  if (!video) return null;
  const title = `הדגמה: ${EXERCISES[exerciseId].name}`, place = el("div", { class: "stack" });
  const heard = el("p", { class: "notice", role: "alert" }), root = el("div", { class: "demo stack" }, place, heard, el("p", { class: "original", dir: "auto" }, video.original), credit(video, title));
  const start = el("button", { class: "btn btn-outline", type: "button", "data-key": `${exerciseId}-demo`, onclick: play }, icon("play", 24), "לצפייה בהדגמה");
  const idle = () => place.replaceChildren(start, el("p", { class: "hint" }, "סרטון מ-YouTube, בלי קול. נטען רק בלחיצה."));
  const say = (text) => { heard.textContent = text; heard.hidden = !text; };

  function stop() {
    if (playing?.root === root) playing = null;
    const inside = place.contains(document.activeElement);
    idle(); say("");
    if (inside) start.focus({ preventScroll: true });
    onChange();
  }
  function play() {
    say("");
    if (navigator.onLine === false) return say("אין חיבור לאינטרנט, ולכן ההדגמה לא נטענת. ההנחיות הכתובות מופיעות כאן למטה.");
    if (!agreed()) {
      const back = () => { idle(); start.focus(); };
      place.replaceChildren(consent({ done: () => { back(); play(); }, later: back, button: "מסכימים, לצפייה בהדגמה", next: "ההדגמה תיטען מ-YouTube ותתחיל מיד, בלי קול.", id: `${exerciseId}-before` }));
      return place.querySelector("h2").focus();
    }
    playing?.stop();
    const end = el("button", { class: "btn btn-outline", type: "button", "data-key": `${exerciseId}-demo-stop`, onclick: stop }, "עצירה");
    // הכפתורים מחוץ לנגן, כי אסור לכסות אותו
    place.replaceChildren(player({ src: demoUrl(exerciseId), title, slow: () => say("ההדגמה עוד לא נטענה. אפשר לחכות, או לפתוח אותה ב-YouTube."), loaded: () => say("") }),
      end, el("p", { class: "hint" }, "ההדגמה לא נטענה, או שמופיעה הודעה בתוך הנגן? אפשר לפתוח אותה ב-YouTube."), openLink(video.youtubeId));
    playing = { root, stop };
    onChange();
    end.focus({ preventScroll: true });
    place.scrollIntoView({ block: "nearest" });
  }
  idle(); say("");
  return root;
}

// ontoggle של "איך עושים": סגירה, או פתיחה של תרגיל אחר, מסירות את הנגן
export function leaveDemo({ currentTarget: guide }) {
  if (playing && guide.open !== guide.contains(playing.root)) playing.stop();
}
