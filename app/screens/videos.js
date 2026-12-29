// סרטונים ליוגה, פילאטיס וכוח בבית (WRK-06): רשימה עם סינון, וסרטון אחד בנגן הרשמי של YouTube.
// לא מורידים ולא שומרים סרטונים או תמונות, ולא מכסים את הנגן. עד ההסכמה שום דבר לא נטען מ-YouTube.
import { el, icon } from "../ui/dom.js";
import { backButton, backTo, me } from "../ui/parts.js";
import { speak } from "../onboarding/flow.js";
import { painNow, todayInIsrael } from "../workouts/log.js";
import { lightText, painText } from "../workouts/screens.js";
import { GROUPS, createFilter, isEmpty, labels, matching, ways } from "../workouts/video-filter.js";
import { imageUrl, playerUrl, videoOf, watchUrl } from "../workouts/videos.js";

export const VIDEO_TYPES = { yoga: "יוגה", "home-pilates": "פילאטיס" };
const LIST = "workouts/videos", SLOW_MS = 15000;

// ---- מצב: הסינון בזיכרון, וההסכמה בטלפון עד היציאה מהחשבון ----
const AGREED = "liftn-videos";
let state = createFilter(), agreedNow = false;
const agreed = () => { try { return agreedNow || localStorage.getItem(AGREED) === "1"; } catch { return agreedNow; } };
function agree() { agreedNow = true; try { localStorage.setItem(AGREED, "1"); } catch { /* הדפדפן חוסם שמירה. ההסכמה נשארת בזיכרון */ } }
export function forgetVideos() { state = createFilter(); agreedNow = false; try { localStorage.removeItem(AGREED); } catch { /* אין מה למחוק */ } }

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
const out = (href, ...content) => el("a", { href, target: "_blank", rel: "noopener" }, ...content, el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)"));
const credit = (video) => el("p", { class: "credit" }, el("span", {}, "הסרטון של ", el("bdi", {}, video.channel)),
  el("a", { class: "yt", href: watchUrl(video.youtubeId), target: "_blank", rel: "noopener", "aria-label": `${video.title}, לפתיחה ב-YouTube (נפתח בלשונית חדשה)` }, el("img", { src: "ui/brand/youtube-icon.svg", alt: "", width: 29, height: 20 }), "YouTube"));
const details = (video) => [`${video.minutes} דקות`, video.level, video.equipment, video.language].join(" · ");
const estimate = (video) => video.levelEstimated && el("span", {}, "הרמה: הערכה שלנו");
function picture(video, size) {
  const image = el("img", { src: imageUrl(video.youtubeId, size), alt: "", width: 320, height: 180, loading: size ? "eager" : "lazy", decoding: "async" });
  const box = el("span", { class: "shot" }, image);
  image.addEventListener("error", () => box.replaceChildren(icon("monitor-play", 32)));
  return box;
}

function consent(done) {
  return el("section", { class: "card stack", "aria-labelledby": "before" },
    el("h2", { id: "before" }, "לפני שממשיכים"),
    el("p", {}, "הסרטונים והתמונות שלהם מגיעים מ-YouTube, דרך השירותים של YouTube (YouTube API Services)."),
    el("ul", { class: "list-disc ps-5 stack !gap-1" },
      el("li", {}, "כשהרשימה נפתחת, Google מקבלת את כתובת הרשת ופרטים על הדפדפן שלך, כדי לשלוח את התמונות."),
      el("li", {}, "כשמפעילים סרטון, Google מקבלת גם מידע על הצפייה, עשויה לשמור מידע בדפדפן, ועשויה להציג פרסומות."),
      el("li", {}, "LiftN לא שולחת ל-YouTube את השם, האימייל, האימונים או דיווחי הכאב שלך, ולא שומרת במה צפית.")),
    el("p", {}, "בלחיצה על הכפתור מסכימים לזה, ל", out("https://www.youtube.com/t/terms", "תנאי השימוש של YouTube"), " ול", out("https://policies.google.com/privacy", "מדיניות הפרטיות של Google"), "."),
    el("p", { class: "hint" }, "ההסכמה נשמרת בטלפון הזה, ונמחקת ביציאה מהחשבון. הפירוט נמצא תמיד ב", el("a", { href: "credits.html#youtube" }, "מקורות ורישיונות"), "."),
    el("button", { class: "btn", type: "button", onclick: () => { agree(); done(); } }, "מסכימים, לסרטונים"));
}

// ---- הרשימה ----
const card = (video) => el("li", { class: "video", "data-id": video.youtubeId },
  el("a", { class: "main", href: `#/${LIST}/${video.youtubeId}`, "data-key": video.youtubeId }, picture(video),
    el("span", { class: "words" }, el("strong", { class: "name" }, video.title), el("span", {}, details(video)), estimate(video))),
  el("p", { class: "original", dir: "auto" }, video.original), credit(video));

export function videoList(context) {
  const { profile, draw } = context, say = speak(profile.address), care = caution(context);
  state.care(care.careful);
  const mine = state, main = el("main", { class: "page with-nav" }), cards = new Map();
  const head = [el("div", { class: "topbar" }, backTo("#/workouts", "לאימונים"), me()), el("h1", { tabindex: "-1" }, "סרטונים")];
  if (!agreed()) { main.append(...head, consent(draw)); return main; }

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
  if (!agreed()) { main.append(el("h1", { tabindex: "-1" }, video.title), consent(draw)); return main; }

  const open = (text) => el("a", { class: "btn btn-outline", href: watchUrl(id), target: "_blank", rel: "noopener" }, text, el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)"));
  const failed = (text) => el("div", { class: "alert stack", role: "alert" }, el("p", {}, text), el("button", { class: "btn btn-light", type: "button", onclick: play }, "ניסיון נוסף"));
  function play() {
    if (navigator.onLine === false) { place.replaceChildren(failed("הסרטון לא נטען, כי אין חיבור לאינטרנט.")); place.querySelector("button").focus(); return; }
    const note = el("div", {});
    // referrerpolicy: בלי כתובת האתר YouTube חוסם את הנגן (שגיאה 153)
    const player = el("iframe", { class: "player", title: `נגן YouTube: ${video.title}`, allow: "autoplay; encrypted-media; fullscreen; picture-in-picture", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin", src: playerUrl(id) });
    const slow = setTimeout(() => { if (player.isConnected) note.replaceChildren(failed("הסרטון עוד לא נטען. אפשר לחכות, לנסות שוב או לפתוח אותו ב-YouTube.")); }, SLOW_MS);
    player.addEventListener("load", () => { clearTimeout(slow); note.replaceChildren(); });
    place.replaceChildren(player, note, el("p", { class: "hint" }, "הסרטון לא נטען, או שמופיעה הודעה בתוך הנגן? אפשר לפתוח אותו ב-YouTube."));
    player.scrollIntoView({ block: "nearest" });
    player.focus();
  }
  place.append(picture(video, "hq720"), el("p", {}, "בלחיצה הסרטון נטען מ-YouTube, ו-Google מקבלת מידע על הצפייה."),
    el("button", { class: "btn", type: "button", onclick: play }, icon("play", 24), "הפעלת הסרטון"));
  main.append(el("h1", { tabindex: "-1" }, video.title), ...notices(care, speak(profile.address)).filter(Boolean), place, open("לפתיחה ב-YouTube"),
    el("section", { class: "card stack !gap-1.5", "aria-label": "פרטי הסרטון" }, el("p", { class: "font-strong" }, details(video)), el("p", {}, `אזור: ${video.area}`), video.levelEstimated && el("p", { class: "hint" }, "הרמה: הערכה שלנו"),
      el("p", { class: "original !px-0", dir: "auto" }, video.original), credit(video)));
  return main;
}
