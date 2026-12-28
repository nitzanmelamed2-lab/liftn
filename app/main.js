// נקודת הכניסה: מצב הכניסה, כתובות (UX-02) והחלפת מסכים.
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { auth } from "./firebase.js";
import { loadGoalAndWeight, loadProfile, saveAnswers, saveCoach } from "./data.js";
import { el } from "./ui/dom.js";
import { logo } from "./ui/logo.js";
import * as account from "./account/screens.js";
import { deleteAccount, settings } from "./account/settings.js";
import * as tabs from "./screens/tabs.js";
import { step } from "./onboarding/screens.js";
import { allowedStep, forStorage, targetProblem, toDraft, toRecords, withGoals } from "./onboarding/flow.js";

const DRAFT = "liftn-draft";
const TAB_NAMES = ["today", "workouts", "nutrition", "progress", "coaches"];
const root = document.getElementById("app");

let user = null, profile = null, notice = "";
let state = "loading"; // loading, guest, failed, ready
let draft = null, editing = false;
const visited = []; // הכתובות שנפתחו, כדי ש"חזרה" במסך ובטלפון יעשו אותו דבר

// ---- טיוטת השאלון ----
function readDraft() { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } }
function keepDraft() { try { sessionStorage.setItem(DRAFT, JSON.stringify(forStorage(draft))); } catch { /* הדפדפן חוסם שמירה. ממשיכים בזיכרון */ } }
function dropDraft() { draft = null; editing = false; try { sessionStorage.removeItem(DRAFT); } catch { /* אין מה למחוק */ } }

async function openDraft() {
  if (draft) return;
  if (profile?.onboarded) {
    const { goal, weightKg } = await loadGoalAndWeight(user.uid);
    draft = toDraft(profile, goal ?? null, weightKg);
    editing = true;
  } else {
    draft = { ...withGoals(readDraft() ?? {}), ...(profile && { age: profile.age, acceptedDemo: true, ageFromSignup: true }) };
  }
}

// ---- כתובות ----
const path = () => location.hash.replace(/^#\/?/, "");
const go = (to) => { location.hash = `#/${to}`; };
const redirect = (to) => { history.replaceState(null, "", `#/${to}`); return render(); };
function back(to) {
  if (visited.at(-2) === to) history.back();
  else redirect(to);
}

let shown = 0;
function show(screen, tab) {
  root.replaceChildren(screen, ...(tab === undefined ? [] : [tabs.nav(tab)]));
  const title = root.querySelector("h1");
  document.title = `${title?.textContent.trim() || "כניסה"} | LiftN`;
  window.scrollTo(0, 0);
  // המיקוד עובר לכותרת המסך החדש, אבל לא נחטף בטעינה הראשונה
  if (shown++) title?.focus({ preventScroll: true });
}

const waiting = () => el("main", { class: "page items-center justify-center min-h-dvh" }, logo("small", 12), el("p", { role: "status" }, "טוענים…"));
const failed = () => el("main", { class: "page" }, logo("small", 9), el("h1", { tabindex: "-1" }, "הנתונים לא נטענו"),
  el("p", {}, "כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."),
  el("button", { class: "btn", type: "button", onclick: () => enter(user) }, "ניסיון נוסף"),
  el("button", { class: "btn-text", type: "button", onclick: () => signOut(auth) }, "יציאה"));

let renders = 0;
async function render() {
  const turn = ++renders, [first, second] = path().split("/");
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

  if (!profile?.onboarded && first !== "start") return redirect("start");
  if (first === "start") {
    try { await openDraft(); } catch { if (turn === renders) show(failed()); return; }
    if (turn !== renders) return; // בינתיים עברו למסך אחר
    const name = allowedStep(draft, second);
    if (name !== second) return redirect(`start/${name}`);
    remember();
    return show(step({
      name, draft, editing, show,
      go: (to) => go(`start/${to}`), back: (to) => back(`start/${to}`),
      update: (values) => { draft = { ...draft, ...values }; keepDraft(); return draft; },
      leave: () => { const wasEditing = editing; dropDraft(); return wasEditing ? redirect("settings") : signOut(auth); },
      finish: async () => {
        const skipped = allowedStep(draft, "coach");
        if (skipped !== "coach") return go(`start/${skipped}`);
        // הגובה השתנה, ואז קפצו לסוף דרך הכתובת: היעד נבדק שוב
        if (toRecords(draft).goal && targetProblem(draft)) return go("start/target");
        await saveAnswers(user.uid, toRecords(draft));
        profile = await loadProfile(user.uid).catch(() => toRecords(draft).profile);
        dropDraft();
        await redirect("today");
      },
    }));
  }

  dropDraft(); // יצאו מהשאלון באמצע עדכון: השינויים לא נשמרים
  remember();
  const context = { user, profile, setNotice: (text) => { notice = text; }, chooseCoach };
  if (first === "settings") return show(second === "delete" ? deleteAccount(context) : settings(context), null);
  if (!TAB_NAMES.includes(first)) return redirect("today");
  show(tabs[first](context), first);
}

function remember() {
  if (visited.at(-2) === path()) visited.pop();
  else if (visited.at(-1) !== path()) visited.push(path());
}

async function chooseCoach(coach) {
  await saveCoach(user.uid, coach);
  profile = { ...profile, coach };
  show(tabs.coaches({ profile, chooseCoach }), "coaches");
  document.getElementById("my-coach").focus();
}

// ההרשמה שומרת גיל ואישור לפני שהחשבון נוצר, ומבטלת אם היצירה נכשלה
function beginDraft(values) { draft = values; keepDraft(); return dropDraft; }

async function enter(next) {
  user = next;
  state = "loading";
  render();
  try {
    profile = await loadProfile(user.uid);
    if (user !== next) return;
    state = "ready";
  } catch { state = "failed"; }
  render();
}

window.addEventListener("hashchange", render);
onAuthStateChanged(auth, (next) => {
  if (next) return enter(next);
  if (user) { dropDraft(); visited.length = 0; history.replaceState(null, "", "#/welcome"); }
  user = profile = null;
  state = "guest";
  render();
});
document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
