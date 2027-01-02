// נקודת הכניסה: מצב הכניסה, כתובות (UX-02) והחלפת מסכים.
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { activityRemote, agentRemote, extrasRemote, loadGoalAndWeight, loadProfile, nutritionRemote, saveAnswers, saveCoach, saveNutritionTarget, saveWeight, stepsRemote, workoutsRemote } from "./data.js";
import { el } from "./ui/dom.js";
import { logo } from "./ui/logo.js";
import { enter as animateIn, placesIn } from "./ui/motion.js";
import * as account from "./account/screens.js";
import { deleteAccount, settings } from "./account/settings.js";
import * as tabs from "./screens/tabs.js";
import { dayScreen, forgetWeek } from "./screens/day.js";
import { profileScreen } from "./screens/profile.js";
import { weightScreen } from "./screens/weight.js";
import { forgetVideos, startWith, videoList, videoPage } from "./screens/videos.js";
import { forgetNutrition, nutritionScreen } from "./screens/nutrition.js";
import { createFoodStore } from "./nutrition/store.js";
import { createStore } from "./workouts/store.js";
import { createActivityStore } from "./activities/store.js";
import { createExtrasStore } from "./activities/extras-store.js";
import { extraScreen } from "./screens/extra.js";
import { activityScreen } from "./activities/screens.js";
import { todayInIsrael } from "./workouts/log.js";
import { createStepStore } from "./steps/store.js";
import { stepsDay, stepsScreen } from "./screens/steps.js";
import { clearRest } from "./workouts/rest.js";
import * as training from "./workouts/screens.js";
import { send } from "./chat/client.js";
import { createChat, forgetChat } from "./chat/conversation.js";
import { chatScreen } from "./chat/screen.js";
import { createAgent } from "./agent/state.js";
import { triggerAgent } from "./agent/trigger.js";
import { editScreen } from "./agent/editor.js";
import { agentHome, forgetAgent, memoryScreen, proposalScreen, runsScreen } from "./agent/screens.js";
import { step } from "./onboarding/screens.js";
import { allowedStep, forStorage, goalSteps, targetProblem, toDraft, toRecords, withGoalAnswers, withGoals } from "./onboarding/flow.js";

const DRAFT = "liftn-draft", FROM = "liftn-from";
const TAB_NAMES = ["today", "workouts", "nutrition", "progress", "coaches"];
const WEEK_PATHS = /^(today$|day\/|nutrition\/(day|item)\/|steps\/|workouts\/(log|session|activity)\/)/;
const root = document.getElementById("app");

let user = null, profile = null, store = null, food = null, activities = null, extras = null, steps = null, chat = null, agent = null, notice = "";
let state = "loading"; // loading, guest, failed, ready
let draft = null, editing = false, onlyGoals = false; // onlyGoals: "שינוי מטרות" מהפרופיל
let saved = null; // מה נשמר עכשיו, ובאיזה מסך להציג: { at, text }
const visited = []; // הכתובות שנפתחו, כדי ש"חזרה" במסך ובטלפון יעשו אותו דבר

// ---- טיוטת השאלון ----
function readDraft() { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } }
function keepDraft() { try { sessionStorage.setItem(DRAFT, JSON.stringify(forStorage(draft))); } catch { /* הדפדפן חוסם שמירה. ממשיכים בזיכרון */ } }
function dropDraft() { draft = null; editing = onlyGoals = false; try { sessionStorage.removeItem(DRAFT); } catch { /* אין מה למחוק */ } }

async function openDraft() {
  if (draft) return;
  if (profile?.partial) { profile = await loadProfile(user.uid); store.keepProfile(profile); } // בלי חיבור נטען רק חלק מהפרופיל
  if (profile?.onboarded) {
    const { goal, weightKg } = await loadGoalAndWeight(user.uid);
    draft = toDraft(profile, goal ?? null, weightKg);
    editing = true;
  } else {
    draft = { ...withGoals(readDraft() ?? {}), ...(profile && { age: profile.age, acceptedDemo: true, ageFromSignup: true }) };
  }
}

// ---- מאיפה נכנסו לפרופיל. נשמר בלשונית, כדי ש"חזרה" תעבוד גם אחרי רענון באמצע אימון ----
let from = null;
function keepFrom(to) { from = to; try { if (to) sessionStorage.setItem(FROM, to); else sessionStorage.removeItem(FROM); } catch { /* הדפדפן חוסם שמירה. ממשיכים בזיכרון */ } }
function cameFrom() { try { return from ?? sessionStorage.getItem(FROM) ?? "today"; } catch { return from ?? "today"; } }

// ---- כתובות ----
const path = () => location.hash.replace(/^#\/?/, "");
const go = (to) => { location.hash = `#/${to}`; };
const redirect = (to) => { history.replaceState(null, "", `#/${to}`); return render(); };
function back(to) {
  if (visited.at(-2) === to) history.back();
  else redirect(to);
}

// שורת המצב של הטלפון בצבע של ראש המסך
const COLORS = { "hero-today": (coach) => `--${coach}-2`, "hero-details": () => "--details-2", "hero-exercise": () => "--exercise-2" };
function paintBar() {
  const head = root.querySelector(".hero"), name = head && Object.keys(COLORS).find((kind) => head.classList.contains(kind));
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue(name ? COLORS[name](head.dataset.coach) : "--bg").trim();
}

let shown = 0;
// quiet: אותו מסך עם נתונים חדשים. הגלילה והמיקוד נשארים (UX-04)
function show(screen, tab, { quiet, focus } = {}) {
  const active = quiet && document.activeElement, key = active?.dataset?.key, link = active?.getAttribute?.("href");
  const top = window.scrollY, places = quiet ? null : placesIn(root);
  root.replaceChildren(screen, ...(tab === undefined ? [] : [tabs.nav(tab)]));
  const title = root.querySelector("h1");
  training.placeToast();
  document.title = `${title?.textContent.trim() || "כניסה"} | LiftN`;
  window.scrollTo(0, quiet ? top : 0);
  paintBar();
  animateIn(root, places);
  const wanted = focus && root.querySelector(`[data-key="${focus}"]`);
  if (quiet) return (wanted || (root.querySelector(key ? `[data-key="${key}"]` : link ? `[href="${link}"]` : null) ?? (active !== document.body && !active?.isConnected ? title : null)))?.focus({ preventScroll: true });
  // המיקוד עובר לכותרת המסך החדש, אבל לא נחטף בטעינה הראשונה
  if (wanted) return wanted.focus();
  if (shown++) title?.focus({ preventScroll: true });
}

const waiting = () => el("main", { class: "page items-center justify-center" }, logo("small", 12), el("p", { role: "status" }, "טוענים…"));
const failed = () => el("main", { class: "page" }, logo("small", 9), el("h1", { tabindex: "-1" }, "הנתונים לא נטענו"),
  el("p", {}, "כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."),
  el("button", { class: "btn", type: "button", onclick: () => enter(user) }, "ניסיון נוסף"),
  el("button", { class: "btn-text", type: "button", onclick: () => signOut(auth) }, "יציאה"));

// ---- מהפרופיל או מ"התקדמות": משקל ומטרות בלי כל השאלון (UX-14) ----
const GOAL_PATHS = { goal: "profile/goals", target: "profile/goals/target" };
const NEAR = 2; // הטופס של המטרות הוא שני מסכים
const formHome = () => (visited.slice(-1 - NEAR).findLast((x) => ["profile", "progress"].includes(x)) ?? "profile");
const homeText = () => (formHome() === "progress" ? "חזרה להתקדמות" : "חזרה לפרופיל");
// חוזרים למסך שממנו יצאו, כדי שגם "חזרה" של הטלפון לא תפתח שוב את הטופס
function backHome(text) {
  const home = formHome(), steps = visited.length - 1 - visited.lastIndexOf(home);
  saved = { at: home, text }; nextFocus = "saved";
  if (steps > visited.length - 1 || steps > NEAR) return redirect(home);
  visited.length -= steps - 1;
  history.go(-steps);
}
async function keepWeight(weightKg) {
  const mine = food, latest = await saveWeight(user.uid, weightKg);
  if (mine !== food) return;
  mine.setWeight(latest);
  refreshFood();
  if (path() === "profile/weight") backHome("המשקל נשמר.");
}
async function goalsScreen(name, turn) {
  if (!onlyGoals) dropDraft(); // טיוטה פתוחה של השאלון לא נשמרת מכאן
  try { await openDraft(); } catch { if (turn === renders) show(failed()); return; }
  if (turn !== renders) return;
  onlyGoals = true;
  if (!goalSteps(draft).includes(name)) return redirect("profile/goals");
  remember();
  return show(step({
    name, draft, editing, show, stepsOf: goalSteps, done: "שמירה",
    more: draft.heightCm === undefined && el("p", { class: "hint" }, "כדי לקבוע גם משקל יעד צריך גובה. ", el("a", { href: "#/start/body" }, "להשלמת הגובה")),
    go: (to) => go(GOAL_PATHS[to]), back: (to) => back(GOAL_PATHS[to]), leave: () => back(formHome()), leaveText: homeText(),
    update: (values) => { draft = { ...draft, ...values }; return draft; },
    finish: async () => {
      // מה שהשתנה בינתיים במכשיר אחר נשאר, והיעד נבדק מולו
      const mine = user, current = await loadProfile(mine.uid), { goal, weightKg } = await loadGoalAndWeight(mine.uid);
      if (user !== mine) return;
      const next = withGoalAnswers(toDraft(current, goal ?? null, weightKg), draft), records = toRecords(next);
      if (records.goal && targetProblem(next)) { draft = next; return name === "target" ? render() : go(GOAL_PATHS.target); }
      await saveAnswers(mine.uid, records);
      if (user !== mine) return;
      profile = await loadProfile(mine.uid).catch(() => records.profile);
      store.keepProfile(profile);
      refreshFood();
      if (path().startsWith("profile/goals")) backHome("המטרות נשמרו.");
    },
  }));
}

let renders = 0, nextFocus;
async function render({ quiet } = {}) {
  const turn = ++renders, [first, second, ...rest] = path().split("/"), focus = nextFocus;
  nextFocus = undefined;
  if (state === "loading") return root.replaceChildren(waiting());
  if (state === "failed") return show(failed());

  if (state === "guest") {
    const screens = { welcome: account.welcome, login: account.login, signup: account.signup, reset: account.reset };
    if (!screens[first]) return redirect("welcome");
    remember();
    show(screens[first]({ notice, show, beginDraft }));
    notice = "";
    return;
  }

  if (saved?.at !== path()) saved = null;
  if (!profile?.onboarded && first !== "start") return redirect("start");
  if (first === "start") {
    if (onlyGoals) dropDraft(); // עברו לשאלון מאמצע "שינוי מטרות"
    try { await openDraft(); } catch { if (turn === renders) show(failed()); return; }
    if (turn !== renders) return; // בינתיים עברו למסך אחר
    const name = allowedStep(draft, second);
    if (name !== second) return redirect(`start/${name}`);
    remember();
    return show(step({
      name, draft, editing, show,
      go: (to) => go(`start/${to}`), back: (to) => back(`start/${to}`),
      update: (values) => { draft = { ...draft, ...values }; keepDraft(); return draft; },
      leave: () => { const wasEditing = editing; dropDraft(); return wasEditing ? back("profile") : signOut(auth); },
      finish: async () => {
        const skipped = allowedStep(draft, "coach");
        if (skipped !== "coach") return go(`start/${skipped}`);
        // הגובה השתנה, ואז קפצו לסוף דרך הכתובת: היעד נבדק שוב
        if (toRecords(draft).goal && targetProblem(draft)) return go("start/target");
        await saveAnswers(user.uid, toRecords(draft));
        profile = await loadProfile(user.uid).catch(() => toRecords(draft).profile);
        store.keepProfile(profile);
        dropDraft();
        refreshFood(); // המשקל או המטרה השתנו, או מעבר ל"ללא יעדים"
        await redirect("today");
      },
    }));
  }

  if (first === "profile" && second === "goals" && ["", "target"].includes(rest.join("/")) && !profile.partial && profile.noTargets === false) return goalsScreen(rest[0] ?? "goal", turn);

  dropDraft(); // יצאו מהשאלון באמצע עדכון: השינויים לא נשמרים
  remember();
  const context = {
    user, profile, store, food, activities, extras, steps, agent, go, saveTarget, redraw: (key) => { nextFocus = key; return render({ quiet: true }); }, chooseCoach, setNotice: (text) => { notice = text; }, draw: () => render(),
    back: (to, key) => { nextFocus = key; if (path() === to) render(); else back(to); },
  };
  if (first === "profile" && second === "weight" && !rest.length && !profile.partial && profile.noTargets === false) return show(weightScreen({ load: () => loadGoalAndWeight(user.uid), save: keepWeight, leave: () => back(formHome()), leaveText: homeText() }), null);
  if (first === "profile") return second ? redirect("profile") : show(profileScreen({ ...context, saved: saved?.text, leave: () => back(cameFrom()) }), null, { quiet, focus });
  // מהפרופיל לזיכרון ובחזרה: "חזרה" בפרופיל ממשיכה למסך שלפניו
  if (first !== "settings" && !(first === "agent" && visited.at(-2) === "profile")) keepFrom(path());
  if (first === "settings") return show(second === "delete" ? deleteAccount(context) : settings(context), null);
  if (first === "agent") {
    const before = visited.at(-2), leave = () => (before && /^(today|workouts|coaches|profile|agent)/.test(before) ? history.back() : redirect(second ? "agent" : "coaches"));
    const make = { undefined: agentHome, runs: runsScreen, memory: memoryScreen, proposal: rest.length === 1 ? proposalScreen : rest.length === 2 && rest[1] === "edit" && editScreen }[second];
    if (!make) return redirect("agent");
    if (second && agent.access() === false) return redirect("agent");
    return show(make({ ...context, leave, redraw: (key) => { nextFocus = key; return render(); } }, rest[0]), "coaches", { quiet, focus });
  }
  // השבוע שדפדפו אליו ב"היום" נשאר רק בדרך לדף של יום ולמה שנפתח ממנו, ובחזרה
  if (!WEEK_PATHS.test(path())) forgetWeek();
  if (first === "day") { const screen = !rest.length && second && dayScreen(context, second); return screen ? show(screen, "today", { quiet, focus }) : redirect("today"); }
  if (first === "steps") {
    // בלי הצעדים לא יודעים מה כבר נרשם. failed: אפשר לרשום גם כשהם לא נטענו
    if (!profile.partial && !steps.loaded() && !steps.failed) return show(waiting(), "today");
    const today = todayInIsrael(), toGoal = second === "goal";
    if (!second || rest.length || !(toGoal || stepsDay(second))) return redirect(`steps/${today}`);
    const before = visited.at(-2), leave = (key) => { nextFocus = key; if (before && /^(today|day\/|progress)/.test(before)) history.back(); else redirect("today"); };
    return show(stepsScreen({ ...context, leave }, toGoal ? today : second), "today", { quiet, focus: focus ?? (toGoal ? "goal" : undefined) });
  }
  if (!TAB_NAMES.includes(first)) return redirect("today");
  if (first === "workouts" && second === "videos") {
    // בלי האימונים לא יודעים אם יש דיווח כאב
    if (!store.loaded() && !profile.partial) return show(waiting(), first);
    const [id, activity] = rest;
    if (id === "type") { startWith(context, activity); return redirect("workouts/videos"); }
    if (!id) return show(videoList(context), first, { quiet, focus });
    const screen = rest.length === 1 && videoPage(context, id);
    return screen ? show(screen) : redirect("workouts/videos");
  }
  if (first === "workouts" && second === "activity") {
    // בלי האימונים לא יודעים אם יש דיווח כאב, ובלי הפעילויות לא יודעים מה כבר נרשם
    if (!profile.partial && !(store.loaded() && (activities.loaded() || activities.failed))) return show(waiting(), first);
    const before = visited.at(-2), leave = () => (before && /^(today|day\/|workouts)/.test(before) ? history.back() : redirect("workouts"));
    const screen = activityScreen({ ...context, leave }, rest);
    return !screen ? redirect("workouts") : screen.move ? redirect(screen.move) : show(screen, first, { focus });
  }
  if (first === "workouts" && second === "extra") {
    if (!profile.partial && !store.loaded()) return show(waiting(), first);
    const before = visited.at(-2), leave = (key) => { nextFocus = key; if (/^workouts$/.test(before)) history.back(); else redirect("workouts"); };
    const screen = extraScreen({ ...context, leave }, rest);
    return screen ? show(screen, first, { focus }) : redirect("workouts");
  }
  if (first === "nutrition") {
    const screen = nutritionScreen(context, [second, ...rest].filter((x) => x !== undefined));
    return screen ? show(screen, first, { quiet, focus }) : redirect((["recipes", "foods"].includes(second) || (["meals", "own"].includes(second) && !profile.partial && profile.noTargets === false)) && rest.length ? `nutrition/${second}` : "nutrition");
  }
  if (first === "workouts" && second) {
    const [id, action, exerciseId] = rest;
    const screen = second === "session" ? training.session(context, id)
      : second !== "log" ? null
        : action === "swap" ? training.swap(context, id, exerciseId) : action === "pain" ? training.painReport(context, id)
          : action === "exercise" ? training.exercise(context, id, exerciseId) : action ? null : training.logging(context, id);
    // התרגיל הוחלף או הוסר, למשל אחרי "ביטול": חוזרים לסקירת האימון
    if (!screen && action && second === "log" && store.workout(id)) return redirect(`workouts/log/${id}`);
    // אימון ממכשיר אחר, או רענון לפני שהנתונים נטענו
    if (!screen && !store.loaded()) return show(waiting(), first);
    // בפרטי אימון ובתרגיל יש כפתור קבוע למטה במקום התפריט
    return screen ? show(screen, screen.classList.contains("with-nav") ? first : undefined, { focus }) : redirect("workouts");
  }
  if (first === "coaches" && second) {
    if (second !== "chat" || rest.length) return redirect("coaches");
    chat ??= createChat({ uid: user.uid, coach: profile.coach ?? "nitzan", storage: sessionStorage, send: (message) => send(user, message) });
    return show(chatScreen({ ...context, chat, saveChatCoach }), first);
  }
  show(tabs[first]({ ...context, saved: saved?.text }), first, { quiet, focus });
}

// נתונים חדשים מהשרת. מסך של רישום פתוח לא נבנה מחדש, כדי לא לאבד הקלדה
const snapshot = (data) => JSON.stringify([data.plan(), data.workouts(), data.loaded(), data.summary(), data.weeks()]);
// המצב של הסוכן השתנה. לא בונים מחדש מסך שכותבים בו עכשיו
function agentChanged() {
  if (state !== "ready") return;
  store.refreshWeeks();
  const typing = [...root.querySelectorAll("textarea")].some((field) => field.value.trim() || field === document.activeElement);
  // הצעה: אחרי לחיצה המסך מתעדכן בעצמו. עריכה פתוחה לא נבנית מחדש
  const proposal = /^agent\/proposal\/[^/]+$/.test(path()) && !agent.acting();
  if (!typing && (proposal || ["today", "profile", "agent"].includes(path()))) render({ quiet: true });
}
const FOOD_PATHS = /^(today|day\/.*|nutrition(\/(day|menu)\/.*|\/menu|\/meals|\/own)?)$/;
// היומן, המים והיעד. תקלה לא עוצרת את שאר המסך: נשאר מה שבטלפון
async function refreshFood() {
  const mine = food, before = mine?.snapshot();
  if (!mine) return;
  try { await mine.refresh({ food: profile?.partial || profile?.noTargets === undefined ? undefined : !profile.noTargets }); } catch { return; }
  if (mine === food && state === "ready" && FOOD_PATHS.test(path()) && mine.snapshot() !== before) render({ quiet: true });
}
// הפעילויות (WRK-13). תקלה לא עוצרת את שאר המסך
async function refreshActivities() {
  const mine = activities, before = JSON.stringify(mine?.list());
  if (!mine) return;
  try { await mine.refresh(); mine.failed = false; } catch { mine.failed = true; } // failed: אפשר לרשום גם כשהרשימה לא נטענה
  if (mine !== activities || state !== "ready") return;
  redrawActivities(JSON.stringify(mine.list()) !== before);
}
// מה שנוסף ביד לשבוע (WRK-15)
async function refreshExtras() {
  const mine = extras, before = JSON.stringify([mine?.state(), mine?.loaded()]);
  if (!mine) return;
  try { await mine.refresh(); } catch { return; } // נשאר מה שבטלפון
  if (mine === extras && state === "ready" && JSON.stringify([mine.state(), mine.loaded()]) !== before && /^(today|day\/.*|workouts)$/.test(path())) render({ quiet: true });
}
function redrawActivities(changed) {
  if (path().startsWith("workouts/activity") && !root.querySelector("h1")) return render();
  if (changed && /^(today|day\/.*|workouts)$/.test(path())) render({ quiet: true });
}
// הצעדים (WRK-14). ההקלדה לא נבנית מחדש, כדי לא לאבד מספר
async function refreshSteps() {
  const mine = steps, before = JSON.stringify([mine?.days(), mine?.loaded()]);
  if (!mine) return;
  try { await mine.refresh(); mine.failed = false; } catch { mine.failed = true; }
  if (mine !== steps || state !== "ready") return;
  if (path().startsWith("steps/") && !root.querySelector("h1")) return render();
  if (JSON.stringify([mine.days(), mine.loaded()]) !== before && /^(today|day\/.*)$/.test(path())) render({ quiet: true });
}
// NUT-18: מהפרופיל משתנה רק מה שהיה חסר
async function saveTarget({ missing, target }) {
  const mine = food, { weightKg, ...details } = missing, saved = await saveNutritionTarget(user.uid, { missing, weight: mine.weight(), target });
  if (mine !== food) return;
  profile = { ...profile, ...details };
  mine.addTarget(saved.target, saved.weight);
}
async function refresh() {
  agent?.refresh();
  refreshFood();
  refreshActivities();
  refreshExtras();
  refreshSteps();
  const mine = store, before = mine && snapshot(mine);
  if (!mine) return;
  let failedNow = false;
  try { await mine.refresh(); } catch { failedNow = !mine.loaded(); }
  if (mine !== store || state !== "ready") return;
  if (failedNow && ["today", "workouts", "progress"].includes(path().split("/")[0])) return show(failed());
  const waitingFor = root.querySelector("h1") === null;
  if (waitingFor || (/^(today|day\/.*|workouts(\/videos)?)$/.test(path()) && snapshot(mine) !== before)) render({ quiet: !waitingFor });
}
// סיכום חדש שנוצר בזמן שהאפליקציה הייתה פתוחה ברקע
async function renewSummary() {
  const mine = store, before = JSON.stringify(mine.summary());
  await mine.refreshSummary();
  if (mine === store && state === "ready" && path() === "today" && JSON.stringify(mine.summary()) !== before) render({ quiet: true });
}
// החיבור חזר, או חזרו לאפליקציה
async function reconnect() {
  if (state !== "ready" || !store) return;
  if (!profile?.partial) { store.sync(); agent.refresh(); refreshFood(); refreshActivities(); refreshExtras(); refreshSteps(); return renewSummary(); }
  try { const full = await loadProfile(user.uid); if (full) { profile = full; store.keepProfile(full); } } catch { return; }
  if (["profile", "progress"].includes(path()) || FOOD_PATHS.test(path())) render({ quiet: true });
  refresh();
}

function remember() {
  if (path().startsWith("workouts/videos/type/")) return; // כתובת מעבר בלבד
  if (visited.at(-2) === path()) visited.pop();
  else if (visited.at(-1) !== path()) visited.push(path());
}

async function chooseCoach(coach) {
  await saveCoach(user.uid, coach);
  profile = { ...profile, coach };
  store.keepProfile(profile);
  if (chat) chat.coach = coach;
  show(tabs.coaches({ profile, chooseCoach }), "coaches");
  document.getElementById("my-coach").focus();
}

// החלפה באמצע שיחה (BOT-02). השיחה לא מחכה לשמירה. לפי הסדר, כדי שהבחירה האחרונה תישאר
let coachSaved = Promise.resolve();
function saveChatCoach(coach) {
  const mine = user;
  coachSaved = coachSaved.catch(() => {}).then(async () => {
    if (user !== mine) return;
    await saveCoach(mine.uid, coach);
    if (user !== mine) return;
    profile = { ...profile, coach };
    store.keepProfile(profile);
  });
  return coachSaved;
}

// ההרשמה שומרת גיל ואישור לפני שהחשבון נוצר, ומבטלת אם היצירה נכשלה
function beginDraft(values) { draft = values; keepDraft(); return dropDraft; }

const soon = (promise, ms) => Promise.race([promise, new Promise((_, reject) => { setTimeout(() => reject(new Error("timeout")), ms); })]);
async function enter(next) {
  user = next;
  state = "loading";
  store ??= createStore({ uid: next.uid, remote: workoutsRemote(next.uid) });
  food ??= createFoodStore({ uid: next.uid, remote: nutritionRemote(next.uid) });
  activities ??= createActivityStore({ uid: next.uid, remote: activityRemote(next.uid) });
  extras ??= createExtrasStore({ uid: next.uid, remote: extrasRemote(next.uid) });
  steps ??= createStepStore({ uid: next.uid, remote: stepsRemote(next.uid) });
  agent ??= createAgent({ remote: agentRemote(next.uid), trigger: () => triggerAgent(next), onChange: agentChanged, watching: () => !document.hidden && /^(today|agent)(\/proposal\/.*)?$/.test(path()) });
  render();
  // UX-05: בלי חיבור נכנסים עם מה ששמור בטלפון
  const kept = store.profile();
  try {
    profile = await (kept ? soon(loadProfile(next.uid), 6000) : loadProfile(next.uid));
    if (user !== next) return;
    if (profile) store.keepProfile(profile);
    state = "ready";
  } catch {
    if (user !== next) return;
    profile = kept && { ...kept, partial: true };
    state = kept?.onboarded ? "ready" : "failed";
  }
  render();
  if (state === "ready") refresh();
}

window.addEventListener("hashchange", () => render());
window.addEventListener("online", reconnect);
// חזרו לאפליקציה אחרי חצות: "היום" הוא היום החדש. מסך שכותבים בו לא נבנה מחדש
let openedOn = todayInIsrael();
function newDay() {
  if (document.hidden || openedOn === todayInIsrael()) return;
  openedOn = todayInIsrael();
  forgetWeek();
  document.querySelector("dialog.dates")?.close(); // הימים בחלון השתנו
  if (state === "ready" && /^(today|day\/.*|workouts|nutrition(\/day\/.*)?)$/.test(path())) render({ quiet: true });
}
for (const name of ["focus", "pageshow"]) window.addEventListener(name, newDay);
document.addEventListener("visibilitychange", () => { newDay(); if (!document.hidden) reconnect(); });
onAuthStateChanged(auth, (next) => {
  if (next) return enter(next);
  if (user) { dropDraft(); visited.length = 0; history.replaceState(null, "", "#/welcome"); }
  store?.clear(); food?.clear(); activities?.clear(); extras?.clear(); steps?.clear(); clearRest(); // יציאה: שום דבר לא נשאר בטלפון
  if (chat) chat.close(); else forgetChat(sessionStorage);
  training.hideToast(); training.forgetTyped(); forgetVideos(); forgetNutrition(); forgetWeek(); forgetAgent(); agent?.close(); keepFrom(null);
  user = profile = store = food = activities = extras = steps = chat = agent = null;
  state = "guest";
  render();
});
// האפליקציה נפתחת גם בלי אינטרנט (UX-05). שולחים לו אילו קבצים נטענו, כדי שהם יישמרו כבר בביקור הראשון
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).then(({ active }) => {
    active.postMessage([location.origin + location.pathname, ...performance.getEntriesByType("resource").map((entry) => entry.name)]);
  }).catch(() => { /* הדפדפן לא תומך או חוסם. האתר עובד כרגיל עם חיבור */ });
}
