// סרטונים ליוגה, פילאטיס וכוח בבית (WRK-06): רשימה עם סינון, וסרטון אחד בנגן הרשמי של YouTube.
// לא מורידים ולא שומרים סרטונים או תמונות, ולא מכסים את הנגן. עד ההסכמה שום דבר לא נטען מ-YouTube.
import { el, icon } from "../ui/dom.js";
import { backButton, backTo, me } from "../ui/parts.js";
import { speak } from "../onboarding/flow.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { hideToast, lightText, painText } from "../workouts/screens.js";
import { videoType } from "../activities/types.js";
import { GROUPS, createFilter, isEmpty, labels, matching, ways } from "../workouts/video-filter.js";
import { imageUrl, playerUrl, videoOf } from "../workouts/videos.js";
import { agreed, consent, credit, forgetConsent, openLink, player } from "../workouts/youtube.js";

export const VIDEO_TYPES = { yoga: "יוגה", "home-pilates": "פילאטיס" };
const LIST = "workouts/videos";

// ---- מצב: הסינון בזיכרון. ההסכמה ב-workouts/youtube.js ----
let state = createFilter();
export function forgetVideos() { state = createFilter(); forgetConsent(); }

// כאב פעיל או תוכנית קלה. כשהתשובות לא ידועות מתחילים בזהירות
function caution({ profile, store }) {
  const pain = painNow(store.workouts(), todayInIsrael()).areas, basis = store.plan()?.basis;
  const light = Boolean(basis?.light || (!profile.partial && (profile.noTargets || profile.pauseLoadChanges)));
  return { pain, light, careful: pain.length > 0 || light || (profile.partial && basis?.light === undefined) };
}
const notices = ({ pain, light }, say) => [pain.length > 0 && el("p", { class: "notice" }, painText(pain, say)), light && el("p", { class: "notice" }, lightText(say))];

export function startWith(context, activity) {
  state.care(caution(context).careful);
  if (VIDEO_TYPES[activity]) state.start(VIDEO_TYPES[activity]);
}

// ---- חלקים משותפים ----
const details = (video) => [`${video.minutes} דקות`, video.level, video.equipment, video.language].join(" · ");
const estimate = (video) => video.levelEstimated && el("span", {}, "הרמה: הערכה שלנו");
function picture(video, size) {
  const image = el("img", { src: imageUrl(video.youtubeId, size), alt: "", width: 320, height: 180, loading: size ? "eager" : "lazy", decoding: "async" });
  const box = el("span", { class: "shot" }, image);
  image.addEventListener("error", () => box.replaceChildren(icon("monitor-play", 32)));
  return box;
}

const ask = (done) => consent({ done, button: "מסכימים, לסרטונים" });

// ---- הרשימה ----
const card = (video) => el("li", { class: "video", "data-id": video.youtubeId },
  el("a", { class: "main", href: `#/${LIST}/${video.youtubeId}`, "data-key": video.youtubeId }, picture(video),
    el("span", { class: "words" }, el("strong", { class: "name" }, video.title), el("span", {}, details(video)), estimate(video))),
  el("p", { class: "original", dir: "auto" }, video.original), credit(video, video.title));

export function videoList(context) {
  const { profile, draw } = context, say = speak(profile.address), care = caution(context);
  state.care(care.careful);
  const mine = state, main = el("main", { class: "page with-nav" }), cards = new Map();
  const head = [el("div", { class: "topbar" }, backTo("#/workouts", "לאימונים"), me()), el("h1", { tabindex: "-1" }, "סרטונים")];
  if (!agreed()) { main.append(...head, ask(draw)); return main; }

  const found = el("p", { class: "font-strong", role: "status" }), chosen = el("p", { class: "hint" }), list = el("ul", { class: "stack !gap-3 wide-2 videos" }), nothing = el("div", { class: "stack" });
  const clear = el("button", { class: "btn-text !px-0", type: "button", "data-key": "clear", onclick: () => { mine.clear(); update(); found.scrollIntoView({ block: "nearest" }); box.querySelector("summary").focus(); } }, "ניקוי הסינון");
  const group = ([key, name, , options]) => el("fieldset", { class: "field" }, el("legend", { class: "group-label mb-1.5" }, name),
    el("div", { class: "chips" }, options.map((option) => el("label", { class: "chip" }, el("input", { type: "checkbox", name: key, value: option, "data-key": `${key}-${option}` }), icon("check", 18), option))));
  const form = el("form", { class: "inside !gap-4", onsubmit: (event) => event.preventDefault(), onchange: ({ target }) => { mine.set(target.name, [...form.querySelectorAll(`[name=${target.name}]:checked`)].map((x) => x.value)); update(); } }, GROUPS.map(group));
  const box = el("details", { class: "more", open: mine.open, ontoggle: () => { mine.open = box.open; } },
    el("summary", { class: "line", "data-key": "filter" }, el("span", { class: "flex items-center gap-2 font-strong" }, el("span", { class: "text-action" }, icon("funnel", 24)), "סינון"), el("span", { class: "turns" }, icon("caret-down", 18))), form);

  function update() {
    const filter = mine.get(), videos = matching(filter, care);
    for (const input of form.elements) if (input.type === "checkbox") input.checked = Boolean(filter[input.name]?.includes(input.value));
    found.textContent = videos.length === 0 ? "אין סרטון שמתאים לכל הסינון" : videos.length === 1 ? "סרטון אחד" : `${videos.length} סרטונים`;
    chosen.textContent = isEmpty(filter) ? "" : `מסומן: ${labels(filter).join(", ")}`;
    clear.hidden = isEmpty(filter);
    // כרטיס נבנה פעם אחת, והתמונה שלו נטענת רק כשמתקרבים אליו
    list.replaceChildren(...videos.map((v) => { if (!cards.has(v.youtubeId)) cards.set(v.youtubeId, card(v)); return cards.get(v.youtubeId); }));
    const less = videos.length ? [] : ways(filter);
    nothing.replaceChildren(...(videos.length ? [] : [el("p", {}, less.length ? "אפשר להוריד סינון אחד:" : "אפשר לנקות את הסינון ולהתחיל מחדש."),
      ...less.map(({ key, name, count }) => el("button", { class: "btn btn-outline", type: "button", onclick: () => { mine.set(key, []); update(); box.querySelector("summary").focus(); } }, `בלי סינון לפי ${name} (${count})`))]));
    nothing.hidden = videos.length > 0;
  }
  update();
  main.append(...head, ...notices(care, say).filter(Boolean),
    el("p", { class: "hint" }, "הסרטונים והתמונות מ-YouTube, ונבחרו על ידי ליה וניצן. השם בעברית, הרמה, האזור והציוד נכתבו ב-LiftN."),
    box, el("div", { class: "flex flex-wrap items-center justify-between gap-x-4" }, found, clear), chosen, nothing, list);
  return main;
}

// ---- סרטון אחד. בלי תפריט, כדי ששום דבר לא יכסה את הנגן ----
export function videoPage(context, id) {
  const video = videoOf(id);
  if (!video) return null;
  const { profile, draw, back } = context, care = caution(context), place = el("div", { class: "stack" });
  const main = el("main", { class: "page" }, el("div", { class: "topbar" }, backButton("חזרה לסרטונים", () => back(LIST, id)), me()));
  if (!agreed()) { main.append(el("h1", { tabindex: "-1" }, video.title), ask(draw)); return main; }

  const failed = (text) => el("div", { class: "alert stack", role: "alert" }, el("p", {}, text), el("button", { class: "btn btn-light", type: "button", onclick: play }, "ניסיון נוסף"));
  function play() {
    hideToast(); // הודעה עם "ביטול" לא מכסה את הנגן
    if (navigator.onLine === false) { place.replaceChildren(failed("הסרטון לא נטען, כי אין חיבור לאינטרנט.")); place.querySelector("button").focus(); return; }
    const note = el("div", {});
    const frame = player({ src: playerUrl(id), title: video.title, loaded: () => note.replaceChildren(),
      slow: () => note.replaceChildren(failed("הסרטון עוד לא נטען. אפשר לחכות, לנסות שוב או לפתוח אותו ב-YouTube.")) });
    place.replaceChildren(frame, note, el("p", { class: "hint" }, "הסרטון לא נטען, או שמופיעה הודעה בתוך הנגן? אפשר לפתוח אותו ב-YouTube."));
    frame.scrollIntoView({ block: "nearest" });
    frame.focus();
  }
  place.append(picture(video, "hq720"), el("p", {}, "בלחיצה הסרטון נטען מ-YouTube, ו-Google מקבלת מידע על הצפייה."),
    el("button", { class: "btn", type: "button", onclick: play }, icon("play", 24), "הפעלת הסרטון"));
  main.append(el("h1", { tabindex: "-1" }, video.title), ...notices(care, speak(profile.address)).filter(Boolean), place, openLink(id),
    // תמיד גלוי: אין דרך לדעת שהסרטון נגמר. רק סוג ודקות עוברים לטופס, ולא איזה סרטון זה (WRK-13)
    el("a", { class: "btn btn-outline", href: `#/workouts/activity/new/${videoType(video.type)}/${video.minutes}`, "data-key": "log" }, icon("check", 22), "סיימתי, לרשום כאימון"),
    el("p", { class: "hint" }, "נשמרים רק הפרטים שבטופס, ולא איזה סרטון זה היה."),
    el("section", { class: "card stack !gap-1.5", "aria-label": "פרטי הסרטון" }, el("p", { class: "font-strong" }, details(video)), el("p", {}, `אזור: ${video.area}`), video.levelEstimated && el("p", { class: "hint" }, "הרמה: הערכה שלנו"),
      el("p", { class: "original !px-0", dir: "auto" }, video.original), credit(video, video.title)));
  return main;
}
