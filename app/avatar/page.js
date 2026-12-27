// AVA-01 עד AVA-06: "היום" ו"המטרה". המספרים נשארים בדף: לא נשמרים ולא נשלחים.
import { MIN_GOAL_FAT, checkGoal, checkToday, estimateMuscle, shapeFor } from "./body.js";

const $ = (id) => document.getElementById(id);
const KG = ["ק״ג", "קילוגרם"], CM = ["ס״מ", "סנטימטר"], PERCENT = ["%", "אחוז"];
const FIELDS = {
  height: { label: "גובה", min: 140, max: 200, step: 1, unit: CM },
  weight: { label: "משקל", min: 35, max: 150, step: 0.5, unit: KG },
  fat: { label: "אחוז שומן", min: 8, max: 55, step: 1, unit: PERCENT },
  muscle: { label: "מסת שריר השלד", min: 10, max: 60, step: 0.5, unit: KG },
};
const ISSUES = {
  contradiction: "המספרים האלה לא מסתדרים יחד, כדאי לבדוק אותם.",
  "low-bmi": "המטרה לא עודכנה. המשקל שנבחר נמוך מהטווח שנחשב בריא לגובה הזה (BMI מתחת ל-18.5), ולכן אי אפשר לקבוע אותו כיעד. אפשר לבחור משקל אחר, ובשאלות כדאי להתייעץ עם רופאה או דיאטנית.",
  "low-fat": "המטרה לא עודכנה. אחוז השומן שנבחר נמוך מהטווח המקובל, ולכן אי אפשר לקבוע אותו כיעד.",
};
const NAMES = { ponytail: "קוקו", braid: "צמה", light: "בהיר", dark: "כהה" };
const WHO = { today: "היום", goal: "המטרה" };

const state = { height: 165, today: { weight: 68, fat: 32, muscle: null }, goal: { weight: 62, fat: 26, muscle: null } };
const values = (who) => ({ height: state.height, ...state[who] });
let shown = {};                         // המצב התקין האחרון של כל דמות
let look = { hair: "ponytail", skin: "light" };
let view = null, angle = 0;

// ---- מחוונים ----
const round = (x) => Math.round(x * 2) / 2;
const say = (name, x, long) => { const u = FIELDS[name].unit; return name === "fat" && !long ? `${x}%` : `${x} ${u[long ? 1 : 0]}`; };
const refresh = [];

function field(box) {
  const { name } = box.dataset, who = box.closest("[data-who]")?.dataset.who, f = FIELDS[name], id = who ? `${who}-${name}` : name;
  const target = who ? state[who] : state;
  const el = (tag, props, ...kids) => { const x = Object.assign(document.createElement(tag), props); x.append(...kids); return x; };
  const input = el("input", { type: "range", id, min: who === "goal" && name === "fat" ? MIN_GOAL_FAT : f.min, max: f.max, step: f.step });
  const out = el("output", {}), label = el("label", { htmlFor: id, textContent: f.label });
  out.htmlFor = id;
  const top = el("div", { className: "top" }, label, out);
  const described = [who && `${who}-issue`, who === "goal" && name === "fat" && "goal-fat-hint"].filter(Boolean);
  if (described.length) input.setAttribute("aria-describedby", described.join(" "));
  input.addEventListener("input", () => { target[name] = Number(input.value); update(); });

  if (name === "muscle") {
    const known = el("input", { type: "checkbox", id: `${id}-known` });
    known.addEventListener("change", () => { target.muscle = known.checked ? Number(input.value) : null; update(); });
    label.textContent += " (רשות)";
    box.append(top, input, el("label", { className: "know", htmlFor: known.id }, known, "אני יודעת את מסת השריר"));
  } else box.append(top, input);

  refresh.push(() => {
    const estimate = name === "muscle" && target.muscle === null, x = estimate ? round(estimateMuscle(target)) : target[name];
    input.disabled = estimate; input.value = x;
    out.textContent = (estimate ? "הערכה: כ-" : "") + say(name, estimate ? Math.round(x) : x);
    input.setAttribute("aria-valuetext", (estimate ? "הערכה, " : "") + say(name, x, true));
  });
}

function describe(who) {
  const v = shown[who], muscle = v.muscle ?? Math.round(estimateMuscle(v));
  const p = document.createElement("p"), b = document.createElement("strong");
  b.textContent = `${WHO[who]}: `;
  p.append(b, `גובה ${say("height", v.height)}, משקל ${say("weight", v.weight)}, אחוז שומן ${say("fat", v.fat)}, מסת שריר ${v.muscle === null ? "משוערת כ-" : ""}${say("muscle", muscle)}.`);
  return p;
}

function update() {
  refresh.forEach((f) => f());
  const now = { today: checkToday(values("today")), goal: checkGoal(values("goal")) };
  for (const who of ["today", "goal"]) {
    const text = ISSUES[now[who]] ?? "";
    if ($(`${who}-issue`).textContent !== text) $(`${who}-issue`).textContent = text;   // רק שינוי מוקרא
    if (who === "today" || !now[who]) shown[who] = values(who);
  }
  $("goal-held").hidden = !now.goal;
  const both = document.createElement("p");
  both.textContent = `שתי הדמויות הן אותה אישה, בעמידה ישרה ורגועה, עם חיוך קל. שיער חום ב${NAMES[look.hair]}, סרט ראש שחור, גוון עור ${NAMES[look.skin]}, גופיית ספורט וטייץ קצר בכחול כהה ונעלי ספורט בהירות.`;
  $("description").replaceChildren(both, describe("today"), describe("goal"));
  view?.shape(shown);
}

// ---- תצוגה ----
function turn(by) { angle = by === null ? 0 : angle + by; view?.draw(); }
$("turn-right").addEventListener("click", () => turn(Math.PI / 4));
$("turn-left").addEventListener("click", () => turn(-Math.PI / 4));
$("turn-front").addEventListener("click", () => turn(null));
$("canvas").addEventListener("pointerdown", (e) => { $("canvas").setPointerCapture(e.pointerId); });
$("canvas").addEventListener("pointermove", (e) => { if (e.buttons) turn(e.movementX * .01); });

async function build(files) {
  const [{ studio, groundShadow }, THREE] = await Promise.all([import("./avatar.js"), import("../vendor/three.js")]);
  const canvas = $("canvas"), avatars = await files.avatars(2, look);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(22.5, 1, .05, 30);
  studio(renderer, scene);
  // שתי הדמויות עומדות באותה נקודה, וכל אחת מצולמת לבד במצלמה זהה. לכן אין הבדל זווית ביניהן.
  const pair = Object.fromEntries(["today", "goal"].map((who, i) => {
    const group = new THREE.Group(); group.add(groundShadow(), avatars[i].root); scene.add(group); return [who, { group, avatar: avatars[i] }];
  }));
  let queued = false;
  const paint = () => {
    queued = false;
    const w = canvas.clientWidth, h = canvas.clientHeight, half = Math.floor(w / 2);
    if (!half || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h, false); renderer.setScissorTest(true);
    const tall = Math.max(1.65, state.height / 100) * 1.1, wide = .86 * tall / 1.8;
    camera.aspect = half / h; camera.updateProjectionMatrix();
    const slope = 2 * Math.tan(camera.fov * Math.PI / 360);
    camera.position.set(0, tall * .47 + .08, Math.max(tall / slope, wide / (slope * camera.aspect))); camera.lookAt(0, tall * .47 - .04, 0);
    for (const [who, x] of [["goal", 0], ["today", w - half]]) {           // "היום" מימין
      for (const k in pair) { pair[k].group.visible = k === who; pair[k].group.rotation.y = angle; }
      renderer.setViewport(x, 0, half, h); renderer.setScissor(x, 0, half, h); renderer.render(scene, camera);
    }
    performance.mark("drawn");
  };
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  new ResizeObserver(draw).observe(canvas);
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); fail("הצגת הדמויות נעצרה. טעינה מחדש של הדף בדרך כלל פותרת את זה.", () => location.reload()); });
  return {
    draw,
    shape(all) { for (const who in pair) { const { avatar } = pair[who], s = shapeFor(all[who], avatar.info.bmi); avatar.setShape(s.muscle, s.fat, all[who].height / 100); } draw(); },
    async dress({ skin, hair }) {
      const [s, h] = await Promise.all([files.skin(skin), files.hair(hair)]);
      for (const { avatar } of Object.values(pair)) { avatar.setSkin(s); avatar.setHair(hair, h); }
      draw();
    },
  };
}

// בטלפון הדמויות נשארות למעלה. שדה שמגיעים אליו במקלדת לא יוסתר מאחוריהן.
new ResizeObserver(() => {
  const over = getComputedStyle($("stage")).position === "sticky" && matchMedia("(max-width: 59.99rem)").matches;
  document.documentElement.style.scrollPaddingTop = over ? `${$("stage").offsetHeight + 40}px` : "";
}).observe($("stage"));

function fail(text, retry) {
  $("canvas").hidden = $("loading").hidden = true;
  $("failed-text").textContent = text; $("retry").hidden = !retry; $("retry").onclick = retry; $("failed").hidden = false;
}

const supported = () => { try { return "DecompressionStream" in window && Boolean(document.createElement("canvas").getContext("webgl2")); } catch { return false; } };

let files;
async function start() {
  if (!supported()) return fail("הדפדפן או המכשיר הזה לא תומכים בתצוגה תלת-ממדית. המחוונים והתיאור בטקסט ממשיכים לעבוד.");
  $("failed").hidden = true; $("loading").hidden = false;
  try {
    const { Files } = await import("./avatar.js");
    files ??= new Files(new URL("model/", import.meta.url).href, (x) => { const p = Math.round(x * 100); $("progress").value = p; $("percent").textContent = `${p}%`; });
    const ready = await build(files);
    $("loading").hidden = true; $("canvas").hidden = false;
    view = ready; view.shape(shown);
  } catch (error) {
    console.error(error);
    // ייבוא של קובץ קוד שנכשל נשמר בדפדפן ככישלון, ולכן אז מרעננים את הדף
    fail("הדמויות לא נטענו. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.", files ? start : () => location.reload());
  }
}

for (const id of ["hair", "skin"]) {
  $(id).value = look[id];
  $(id).addEventListener("change", async () => {
    const before = look, next = look = { ...look, [id]: $(id).value };
    if (view) {
      $("look-status").textContent = "נטען…";
      try { await view.dress(next); if (look === next) $("look-status").textContent = ""; } catch (error) {
        console.error(error);
        if (look !== next) return;
        look = before; $("hair").value = look.hair; $("skin").value = look.skin;
        $("look-status").textContent = "המראה לא נטען, ונשאר כמו שהיה. כדאי לבדוק את החיבור ולנסות שוב.";
      }
    }
    update();
  });
}
$("controls").addEventListener("submit", (e) => e.preventDefault());
document.querySelectorAll(".field").forEach(field);
update();
start();
