// צילום ארוחה (NUT-10 עד NUT-13): מצלמים, שולחים בלחיצה, בודקים כל שורה ורק אז מוסיפים ליומן. התמונה נשארת רק בזיכרון של המסך.
import { el, icon } from "../ui/dom.js";
import { offerUndo } from "../workouts/screens.js";
import { mealNow } from "../nutrition/diary.js";
import { foodIndex, loadFoods } from "../nutrition/foods.js";
import { createReader } from "../nutrition/parse.js";
import { askQuota, photoProblem, preparePhoto, rowsOf, sendPhoto } from "../nutrition/photo.js";
import { reviewForm } from "./review.js";

export const PHOTO_PATH = "nutrition/photo";
// ההודעה שלפני הצילום הראשון (SAF-10). כשהנוסח משתנה מעלים את המספר, והיא מוצגת שוב
const KEY = "liftn-photo", NOTICE = 1;
const SURE = { high: "ביטחון גבוה", medium: "ביטחון בינוני", low: "ביטחון נמוך" };
const accepted = (uid) => { try { return sessionStorage.getItem(KEY) === `${NOTICE} ${uid}`; } catch { return false; } };
let agreed = null; // כשהדפדפן חוסם שמירה, האישור נשאר עד הרענון

function dropPicture(mine) {
  mine.busy?.abort(); mine.busy = null;
  if (mine.url) URL.revokeObjectURL(mine.url);
  mine.photo = mine.url = null;
}
export function forgetPhoto(state) {
  if (state?.photo) dropPicture(state.photo);
  agreed = null;
  try { sessionStorage.removeItem(KEY); } catch { /* הדפדפן חוסם שמירה */ }
}

const others = () => el("ul", { class: "stack !gap-3 wide-2" }, [["nutrition/write", "pencil-simple", "כתיבה חופשית"], ["nutrition/foods", "magnifying-glass", "חיפוש מאכל"]].map(([href, name, text]) =>
  el("li", {}, el("a", { class: "btn btn-outline w-full", href: `#/${href}` }, icon(name, 22), text))));

export function photoScreen({ user, food, go, redraw }, { frame, state, addingTo, draw }) {
  const here = `#/${PHOTO_PATH}`, title = "צילום ארוחה";
  if (!state.photo) {
    // busy: הפנייה הפתוחה. problem: למה אין תוצאה. nothing: Gemini ענה, והארוחה לא זוהתה
    const made = state.photo = { photo: null, url: null, busy: null, problem: null, nothing: false, quota: null, rows: null, meal: state.meal ?? mealNow(new Date().getHours()), next: 0, done: 0 };
    // יציאה מהמסך: התמונה נמחקת והפנייה מתבטלת. רשימה שבאמצע בדיקה נשארת
    addEventListener("hashchange", function leave() {
      if (state.photo !== made) return removeEventListener("hashchange", leave);
      if (location.hash === here) return;
      dropPicture(made); made.quota = null;
      if (!made.rows) { state.photo = null; removeEventListener("hashchange", leave); }
    });
  }
  const mine = state.photo, { date, note } = addingTo({ draw });
  const alive = () => state.photo === mine, again = (key) => { if (location.hash === here && alive()) redraw(key); };

  if (!accepted(user.uid) && agreed !== user.uid) return frame(title, el("section", { class: "card stack", "aria-labelledby": "before" }, el("h2", { id: "before" }, "לפני שמצלמים"),
    el("p", {}, "התמונה נשלחת ל-Google. היא רשאית להשתמש בה כדי לשפר את המוצרים שלה, ובודקים אנושיים עשויים לראות אותה."),
    el("p", {}, el("strong", {}, "לא לצלם אנשים, מסמכים או פרטים אישיים.")),
    el("p", {}, "התמונה לא נשמרת אצלנו. לפני השליחה היא מוקטנת, והמיקום ופרטי הטלפון נמחקים ממנה."),
    el("button", { class: "btn", type: "button", onclick: () => { agreed = user.uid; try { sessionStorage.setItem(KEY, `${NOTICE} ${user.uid}`); } catch { /* הדפדפן חוסם שמירה */ } again("take"); } }, "הבנתי, אפשר לצלם")),
  el("p", {}, "אפשר גם בלי צילום:"), others());

  // ---- בדיקה ----
  const restart = () => { dropPicture(mine); Object.assign(mine, { problem: null, nothing: false, rows: null, done: 0 }); again("take"); };
  if (mine.rows && foodIndex()) return frame(title, note, mine.url && picture(), reviewForm({ food, go, redraw }, {
    mine, date, again, alive, finish: () => { dropPicture(mine); state.photo = null; },
    said: (row) => `זוהה בתמונה: ${row.text} · ${SURE[row.confidence]}`,
    fromIndex: "מהמאגר של משרד הבריאות",
    notesOf: (found, { amount }) => [amount === undefined ? "צריך להזין כמות." : "כדאי לבדוק את הכמות."],
    more: (addRow) => [el("p", {}, "שמן, רטבים וסוכר לא תמיד נראים בתמונה. אפשר להוסיף אותם."), el("button", { class: "btn btn-outline", type: "button", "data-key": "add-row", onclick: addRow }, icon("plus", 22), "הוספת שורה"), el("p", { class: "hint" }, "הכמויות הן הערכה מהתמונה.")],
    leave: el("button", { class: "btn-text", type: "button", onclick: () => { const { rows, done } = mine; restart(); offerUndo("הרשימה נמחקה.", () => { if (!alive() || mine.busy) return; dropPicture(mine); Object.assign(mine, { rows, done, problem: null, nothing: false }); again("rows"); }); } }, icon("camera", 22), "צילום חדש"),
  }), left());

  // ---- צילום ושליחה ----
  function picture() { return el("img", { class: "block w-full max-w-[501px] max-h-[45vh] object-contain rounded-card bg-surface", src: mine.url, alt: "התמונה שבחרת" }); }
  // כמה נשאר, לשיחה ולצילום ביחד. כשזה לא נטען לא מוצג מספר, והצילום לא נחסם
  function left() {
    const place = el("p", { class: "hint", role: "status" }), { quota } = mine;
    if (quota?.remaining !== undefined) place.textContent = quota.remaining === 1 ? "נשארה היום פנייה אחת, לצ׳אט ולצילום ביחד." : `נשארו היום ${quota.remaining} פניות, לצ׳אט ולצילום ביחד.`;
    return place;
  }
  // אחרי הפנייה האחרונה שואלים שוב, כדי לדעת מתי המכסה מתחדשת
  if (!mine.quota || (mine.quota.remaining === 0 && !mine.quota.code)) {
    const asked = mine.quota = {};
    askQuota(user).then((result) => { if (result.ok && mine.quota === asked) { mine.quota = result; if (!mine.busy) again(); } });
  }
  const isOut = mine.quota?.remaining === 0;

  async function choose(input) {
    const [file] = input.files; input.value = "";
    if (!file || !alive() || mine.busy) return;
    const photo = await preparePhoto(file);
    if (!alive() || location.hash !== here || mine.busy) return;
    dropPicture(mine);
    Object.assign(mine, photo ? { photo, url: URL.createObjectURL(photo), problem: null } : { problem: "לא הצלחנו לפתוח את הקובץ. צריך תמונה, למשל JPEG או PNG. שום דבר לא נשלח." }, { nothing: false });
    again(photo ? "send" : "problem");
  }
  // השדות נשמרים עם המצב, כי המסך יכול להיבנות מחדש בזמן שהמצלמה פתוחה
  const field = (name, props) => { mine[name] ??= el("input", { type: "file", accept: "image/*", hidden: true, "aria-hidden": "true", tabindex: "-1", id: name, onchange: ({ target }) => choose(target), ...props }); return mine[name]; };
  const fields = () => [field("camera", { capture: "environment" }), field("gallery")];
  const pick = (second) => [
    el("button", { class: `btn${second ? " btn-outline" : ""}`, type: "button", "data-key": "take", onclick: () => mine.camera.click() }, icon("camera", 22), second ? "צילום חדש" : "לצלם"),
    el("button", { class: "btn btn-outline", type: "button", "data-key": "pick", onclick: () => mine.gallery.click() }, icon("image", 22), second ? "תמונה אחרת" : "לבחור תמונה"), ...fields()];

  async function send() {
    if (mine.busy || !mine.photo) return;
    const controller = mine.busy = new AbortController();
    Object.assign(mine, { problem: null, nothing: false }); again("cancel");
    const result = await loadFoods().then(() => (controller.signal.aborted ? {} : navigator.onLine ? sendPhoto(user, mine.photo, controller) : { code: "OFFLINE" }), () => ({ code: navigator.onLine ? "FOODS" : "OFFLINE" }));
    if (mine.busy !== controller || !alive()) return; // ביטלו או יצאו: תשובה מאוחרת נזרקת
    mine.busy = null;
    // שגיאה בלי מספר: אולי נספרה, ולכן שואלים שוב כמה נשאר
    mine.quota = result.remaining !== undefined ? { remaining: result.remaining } : result.code === "USER_LIMIT" || result.code === "TOTAL_LIMIT" ? { ...result, remaining: 0 } : null;
    if (!result.ok) { mine.problem = photoProblem(result); return again("problem"); }
    const rows = rowsOf(result, createReader({ index: foodIndex() }).match);
    if (rows) mine.rows = rows.map((row) => ({ ...row, id: mine.next++ })); else { mine.nothing = true; }
    again(rows ? "rows" : "nothing");
  }

  if (mine.busy) return frame(title, note, picture(), el("p", { role: "status" }, "מזהים מה יש בתמונה. זה לוקח כמה שניות…"),
    el("button", { class: "btn btn-outline", type: "button", "data-key": "cancel", onclick: () => { mine.busy.abort(); mine.busy = null; mine.quota = null; again("send"); } }, "ביטול"), el("p", { class: "hint" }, "ביטול לא מחזיר פנייה שכבר נשלחה."));

  // NUT-12: בלי רשימה ובלי כפתור הוספה. היומן לא משתנה
  if (mine.nothing) return frame(title, note, mine.url && picture(), el("section", { class: "card stack", "aria-labelledby": "nothing" },
    el("h2", { id: "nothing", tabindex: "-1", "data-key": "nothing" }, "לא הצלחנו לזהות את הארוחה"), el("p", {}, "שום דבר לא נוסף ליומן. אפשר לצלם שוב מקרוב, באור טוב, או לרשום בלי צילום."), !isOut && pick(true)), others(), left());

  const wall = isOut && el("div", { class: "notice stack !gap-1" }, el("p", {}, photoProblem(mine.quota)), el("p", {}, "כתיבה חופשית וחיפוש מאכל לא תלויים במכסה."));
  return frame(title, note,
    mine.url ? picture() : el("p", {}, "מצלמים את הצלחת מלמעלה, באור טוב. אחרי הזיהוי בודקים ומתקנים כל שורה, ורק אז מוסיפים ליומן."),
    mine.problem && el("div", { class: "notice stack !gap-1" }, el("p", { role: "alert", tabindex: "-1", "data-key": "problem" }, mine.problem)),
    wall,
    !isOut && mine.photo && el("button", { class: "btn", type: "button", "data-key": "send", onclick: send }, mine.problem ? "לנסות שוב" : "לשלוח לזיהוי"),
    !isOut && el("div", { class: "stack !gap-3" }, pick(Boolean(mine.photo))),
    left(),
    el("p", { class: "hint" }, "התמונה נשלחת ל-Google ולא נשמרת אצלנו. לא לצלם אנשים, מסמכים או פרטים אישיים."),
    (isOut || mine.problem) && el("p", {}, "אפשר גם בלי צילום:"), (isOut || mine.problem) && others());
}
