// AVA-01 עד AVA-06: "היום" ו"המטרה" זו לצד זו. רכיב אחד לדף /avatar/ ולשאלון.
// הקבצים הכבדים נטענים רק כשהרכיב מופיע במסך, והכול משתחרר כשהוא יורד ממנו.
import { el } from "../ui/dom.js";
import { selectField } from "../ui/form.js";
import { estimateMuscle, minFat, minWeight, shapeFor } from "./body.js";

// הסבר ליעד שלא נקבע. מדבר על מה שהאפליקציה עושה, ולא על הגוף. today: { height, weight, fat }. shape: יש מחוונים של חיטוב ושריר
const ISSUES = {
  contradiction: () => "המספרים האלה לא מסתדרים יחד, כדאי לבדוק אותם.",
  "low-bmi": (today, shape) => `האפליקציה לא קובעת יעד מתחת ל-${minWeight(today.height, today)} ק״ג.${shape ? " אפשר לבחור חיטוב או שריר במשקל הזה." : ""}`,
  "low-fat": (today) => `האפליקציה לא קובעת יעד מתחת ל-${minFat(today)}% שומן.`,
};
export const issueText = (issue, today, shape = true) => ISSUES[issue](today, shape);
export const LOOK = { hair: "ponytail", skin: "light" };          // ברירת המחדל
const LOOKS = { hair: [["ponytail", "קוקו"], ["braid", "צמה"]], skin: [["light", "בהיר"], ["dark", "כהה"]] };
const nameOf = (kind, key) => LOOKS[kind].find(([k]) => k === key)[1];
const START = 25 * Math.PI / 180;                                  // קצת מהצד: משם רואים את ההבדל טוב יותר (ONB-06)
const WHO = { today: "היום", goal: "המטרה" };

// AVA-04, AVA-08: מופיע תמיד, גם כשאין דמות
export const disclaimer = (more) => el("p", { class: "always" }, el("strong", {}, "המחשה בלבד, לא תחזית."), more && ` ${more}`, " ",
  el("a", { href: new URL("../credits.html", import.meta.url).href, target: "_blank", rel: "noopener" }, "מקורות ורישיונות", el("span", { class: "sr-only" }, " (נפתח בלשונית חדשה)")));

// משפט אחד עם המספרים. guess: שמות הערכים שחושבו ולא הוזנו. מה שחסר לא מופיע
export function describe(who, v) {
  const guess = (name) => v.guess?.includes(name), estimated = v.muscle == null || guess("muscle");
  const muscle = v.muscle ?? (v.fat === undefined ? undefined : estimateMuscle(v));
  const parts = [
    v.height !== undefined && `גובה ${v.height} ס״מ`, v.weight !== undefined && `משקל ${guess("weight") ? "כמו היום, " : ""}${v.weight} ק״ג`,
    v.fat !== undefined && `אחוז שומן ${guess("fat") ? `משוער כ-${Math.round(v.fat)}` : v.fat}%`,
    muscle !== undefined && `מסת שריר ${estimated ? `משוערת כ-${Math.round(muscle)}` : muscle} ק״ג`,
  ].filter(Boolean);
  return el("p", {}, el("strong", {}, `${WHO[who]}: `), `${parts.join(", ")}.`);
}

function supported() {
  try {
    const gl = "DecompressionStream" in window && document.createElement("canvas").getContext("webgl2");
    gl?.getExtension?.("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch { return false; }
}

// שתי הדמויות עומדות באותה נקודה, וכל אחת מצולמת לבד במצלמה זהה. לכן אין הבדל זווית ביניהן.
async function build(files, look, canvas, onLost) {
  const [{ studio, groundShadow }, THREE] = await Promise.all([import("./avatar.js"), import("../vendor/three.js")]);
  const avatars = await files.avatars(2, look);
  if (!canvas.isConnected) return null;                            // בינתיים עברו למסך אחר
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22.5, 1, .05, 30);
  studio(renderer, scene);
  const pair = Object.fromEntries(["today", "goal"].map((who, i) => {
    const group = new THREE.Group(); group.add(groundShadow(), avatars[i].root); scene.add(group); return [who, { group, avatar: avatars[i] }];
  }));
  let queued = false, over = false, angle = 0, bodies = {};
  const paint = () => {
    queued = false;
    const w = canvas.clientWidth, h = canvas.clientHeight, half = Math.floor(w / 2);
    if (over || !half || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h, false); renderer.setScissorTest(true);
    const tall = Math.max(1.65, bodies.today.height / 100) * 1.1, wide = .86 * tall / 1.8;
    camera.aspect = half / h; camera.updateProjectionMatrix();
    const slope = 2 * Math.tan(camera.fov * Math.PI / 360);
    camera.position.set(0, tall * .47 + .08, Math.max(tall / slope, wide / (slope * camera.aspect))); camera.lookAt(0, tall * .47 - .04, 0);
    for (const [who, x] of [["goal", 0], ["today", w - half]]) {           // "היום" מימין
      for (const k in pair) { pair[k].group.visible = k === who && Boolean(bodies[k]); pair[k].group.rotation.y = angle; }
      renderer.setViewport(x, 0, half, h); renderer.setScissor(x, 0, half, h); renderer.render(scene, camera);
    }
    performance.mark("drawn");
  };
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  const lost = (event) => { event.preventDefault(); onLost(); };
  canvas.addEventListener("webglcontextlost", lost);
  return {
    draw,
    turn(to) { angle = to; draw(); },
    shape(next) {
      bodies = { ...next };
      for (const who in pair) if (bodies[who]) { const { avatar } = pair[who]; avatar.setShape(shapeFor(bodies[who], avatar.info.bmi), bodies[who].height / 100); }
      draw();
    },
    async dress({ skin, hair }) {
      const [s, h] = await Promise.all([files.skin(skin), files.hair(hair)]);
      if (over) return;
      for (const { avatar } of Object.values(pair)) { avatar.setSkin(s); avatar.setHair(hair, h); }
      draw();
    },
    dispose() { over = true; canvas.removeEventListener("webglcontextlost", lost); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

// מחזירה חלקים, שכל מסך ממקם אצלו: root (הדמויות), turning (כפתורי הסיבוב), lookFields (מראה) ו-description (תיאור בטקסט).
// show({ today, goal, issue }): goal חסר = אין עדיין מטרה. issue = המטרה נחסמה, והדמות שלה נשארת כמו שהייתה (AVA-05).
export function createViewer({ look: chosen = {} } = {}) {
  let look = { ...LOOK, ...chosen }, shown = {}, view = null, files, angle = START, gone = false, started = false;

  const description = el("div", { class: "stack", id: "figures-description" });
  const newCanvas = () => {
    const c = el("canvas", { role: "img", "aria-describedby": description.id, hidden: true });
    c.addEventListener("pointerdown", (e) => c.setPointerCapture(e.pointerId));
    c.addEventListener("pointermove", (e) => { if (e.buttons) turn(angle + e.movementX * .01); });
    return c;
  };
  let canvas = newCanvas();
  const progress = el("progress", { id: "figures-progress", max: "100", value: "0" }), percent = el("span", { "aria-hidden": "true" }, "0%");
  const loading = el("div", { class: "over" }, el("label", { for: progress.id }, "הדמויות נטענות…"), progress, percent);
  const failedText = el("p", {}), retry = el("button", { class: "btn btn-light", type: "button" }, "ניסיון נוסף");
  const failed = el("div", { class: "over", role: "alert", hidden: true }, failedText, retry);
  const empty = el("p", { class: "half", hidden: true }, "המטרה תופיע כאן אחרי שבוחרים משקל יעד או מראה.");
  const held = el("p", { class: "held", role: "status" });
  const stage = el("div", { class: "stage" }, canvas, empty, held, loading, failed);
  const turnTo = (label, to) => el("button", { class: "btn-text", type: "button", onclick: () => turn(to()) }, label);
  const root = el("section", { class: "figures", "aria-label": "הדמויות" },
    el("div", { class: "names" }, el("h2", {}, WHO.today), el("h2", {}, WHO.goal)), stage,
    disclaimer("הדמות היא קירוב, ולא יכולה להציג כל מבנה גוף."));
  const turning = el("div", { class: "turn", role: "group", "aria-label": "סיבוב הדמויות יחד" },
      turnTo("ימינה", () => angle + Math.PI / 4), turnTo("מלפנים", () => 0), turnTo("שמאלה", () => angle - Math.PI / 4));

  function turn(to) { angle = to; view?.turn(to); }

  function write() {
    const both = Boolean(shown.goal);
    canvas.setAttribute("aria-label", both ? "שתי דמויות תלת-ממדיות: היום מימין, המטרה משמאל" : "דמות תלת-ממדית: היום");
    empty.hidden = both || canvas.hidden;
    description.replaceChildren(
      el("p", {}, `${both ? "שתי הדמויות הן אותה אישה" : "הדמות היא אישה"}, בעמידה ישרה ורגועה, קצת מהצד, עם חיוך קל. שיער חום ב${nameOf("hair", look.hair)}, סרט ראש שחור, גוון עור ${nameOf("skin", look.skin)}, גופיית ספורט וטייץ קצר בכחול כהה ונעלי ספורט בהירות.`),
      describe("today", shown.today), ...(both ? [describe("goal", shown.goal)] : []));
  }

  function show({ today, goal, issue }) {
    shown = { today, goal: issue ? shown.goal : goal };
    const text = issue ? "המטרה לא עודכנה" : "";
    if (held.textContent !== text) held.textContent = text;       // רק שינוי מוקרא
    write();
    view?.shape(shown);
  }

  function fail(text, again) {
    canvas.hidden = loading.hidden = true;
    failedText.textContent = text; retry.hidden = !again; retry.onclick = again; failed.hidden = false;
    write();
  }

  async function load() {
    if (!supported()) return fail("הדפדפן או המכשיר הזה לא תומכים בתצוגה תלת-ממדית. אפשר להמשיך בלי הדמויות, ולקרוא את התיאור בטקסט.");
    failed.hidden = true; loading.hidden = false;
    try {
      const { Files } = await import("./avatar.js");
      files ??= new Files(new URL("model/", import.meta.url).href, (x) => { const p = Math.round(x * 100); progress.value = p; percent.textContent = `${p}%`; });
      const first = look, ready = await build(files, first, canvas, () => {
        view = null;
        const old = canvas; canvas = newCanvas(); old.replaceWith(canvas);
        fail("הצגת הדמויות נעצרה.", load);
      });
      if (!ready) return;
      view = ready;
      loading.hidden = true; canvas.hidden = false;
      write(); view.shape(shown); view.turn(angle);
      if (look !== first) await dress(first);                       // המראה הוחלף בזמן הטעינה
    } catch (error) {
      if (gone) return;
      console.error(error);
      fail("הדמויות לא נטענו. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב. אפשר גם להמשיך בלי הדמויות.", load);
    }
  }

  // ---- מראה (AVA-03) ----
  const status = el("p", { class: "hint", role: "status" });
  const pick = (name, label, icon) => selectField({ name, label, icon, options: LOOKS[name], value: look[name] });
  const lookFields = el("div", { class: "looks" }, pick("hair", "תסרוקת", "hair-dryer"), pick("skin", "גוון עור", "palette"), status);
  const selects = Object.fromEntries([...lookFields.querySelectorAll("select")].map((s) => [s.name, s]));
  async function dress(before) {
    const next = look;
    status.textContent = "נטען…";
    try { await view.dress(next); if (look === next) status.textContent = ""; } catch (error) {
      console.error(error);
      if (look !== next || gone) return;
      look = before; for (const name in selects) selects[name].value = look[name];
      status.textContent = "המראה לא נטען, ונשאר כמו שהיה. כדאי לבדוק את החיבור ולנסות שוב.";
      write();
    }
  }
  lookFields.addEventListener("change", () => {
    const before = look;
    look = { hair: selects.hair.value, skin: selects.skin.value };
    write();
    if (view) dress(before);
  });

  // נכנס למסך: מתחילים לטעון. יוצא מהמסך: משחררים את הזיכרון.
  const watch = new ResizeObserver(() => {
    if (!root.isConnected) { gone = true; watch.disconnect(); view?.dispose(); view = null; return; }
    if (!started) { started = true; load(); }
    view?.draw();
  });
  watch.observe(stage);

  return { root, turning, lookFields, description, show };
}
