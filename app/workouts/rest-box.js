// תיבת המנוחה במסכי האימון הפתוח (WRK-12). לא חוסמת רישום. קורא מסך שומע רק התחלה וסיום.
import { el } from "../ui/dom.js";
import { ring, turnRing } from "../ui/parts.js";
import { pop } from "../ui/motion.js";
import { MORE_SEC, addTime, clearRest, clock, keepRest, partLeft, readRest, secondsLeft, startRest } from "./rest.js";

let lock = null, wanted = false;
async function stayAwake(on) {
  wanted = on;
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock || document.hidden || !navigator.wakeLock) return;
  const mine = await navigator.wakeLock.request("screen").catch(() => null); // סוללה חלשה או דפדפן שלא מרשה: ממשיכים בלי
  if (!wanted) return mine?.release().catch(() => {});
  lock = mine;
  mine?.addEventListener("release", () => { if (lock === mine) lock = null; });
}

export function restBox(workoutId) {
  const status = el("p", { class: "sr-only", role: "status" }), place = el("div"), root = el("div", { class: "contents" }, status, place);
  let rest = readRest(workoutId), timer = null, view = null, ended = false;

  function build() {
    const time = el("span", { role: "timer", "aria-label": "הזמן שנשאר" }), dial = ring(1, time), title = el("strong"), text = el("span", { class: "block text-small font-medium" });
    dial.classList.add("live");
    const skip = el("button", { type: "button", "data-key": "rest-skip", onclick: stop }, "לדלג");
    const more = el("button", { type: "button", "data-key": "rest-more", onclick: () => { rest = addTime(rest, Date.now()); ended = false; keepRest(rest); run(); } }, `עוד ${MORE_SEC} שניות`);
    view = { time, dial, title, text, skip };
    place.replaceChildren(el("section", { class: "rest", "aria-label": "מנוחה" }, dial, el("p", { class: "words" }, title, text), more, skip));
  }
  function draw() {
    const now = Date.now(), left = secondsLeft(rest, now);
    view.time.textContent = clock(left);
    turnRing(view.dial, partLeft(rest, now));
    if (left > 0) { view.title.textContent = "מנוחה"; view.text.textContent = "לנשום ולהתרווח"; view.dial.hidden = false; view.skip.textContent = "לדלג"; return; }
    clearInterval(timer); timer = null;
    view.title.textContent = "אפשר להמשיך לסט הבא"; view.text.textContent = "המנוחה הסתיימה"; view.dial.hidden = true; view.skip.textContent = "לסגור";
    if (ended) return;
    ended = true;
    stayAwake(false);
    status.textContent = "אפשר להמשיך לסט הבא";
    navigator.vibrate?.(200);
  }
  function run() {
    if (!view) build();
    clearInterval(timer);
    timer = setInterval(() => { if (root.isConnected) draw(); else { clearInterval(timer); stayAwake(false); } }, 250);
    if (rest.endsAt > Date.now()) stayAwake(true);
    draw();
  }
  function stop() {
    const inside = place.contains(document.activeElement);
    clearInterval(timer); timer = null; view = null; rest = null;
    clearRest(); stayAwake(false); place.replaceChildren(); status.textContent = "";
    if (inside) document.querySelector("h1")?.focus({ preventScroll: true });
  }
  // חזרו למסך: הזמן מתעדכן מיד, והמסך נשאר דולק שוב
  const wake = () => { if (!root.isConnected) return document.removeEventListener("visibilitychange", wake); if (!document.hidden && rest && timer) { draw(); if (timer) stayAwake(true); } };
  document.addEventListener("visibilitychange", wake);

  // מנוחה שהסתיימה לפני שהמסך נפתח: בלי רטט ובלי הכרזה
  if (rest) { ended = rest.endsAt <= Date.now(); requestAnimationFrame(() => rest && root.isConnected && run()); build(); draw(); }
  return {
    root, stop,
    start(details) {
      rest = startRest({ workoutId, ...details }, Date.now()); ended = false;
      keepRest(rest); run(); pop(place.firstElementChild, 0.96);
      place.firstElementChild.scrollIntoView({ block: "nearest" });
      status.textContent = `מנוחה, ${details.sec} שניות`;
    },
    // הסט שהתחיל את המנוחה בוטל או נמחק
    forget(exerciseId, set) { if (rest?.exerciseId === exerciseId && rest.set === set) stop(); },
  };
}
