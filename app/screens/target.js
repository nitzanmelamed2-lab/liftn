// מסך היעד (NUT-17 עד NUT-19, SAF-01, SAF-04). היעד משתנה רק בלחיצה כאן.
import { el } from "../ui/dom.js";
import { busy, choices, numberField, readNumber, showProblems } from "../ui/form.js";
import { LIMITS, inRange } from "../onboarding/flow.js";
import { todayInIsrael } from "../workouts/log.js";
import { ACTIVITY, FLOOR, MAX_AGE, calculate, lowest, manual, missingFor } from "../nutrition/target.js";

const text = (n) => n.toLocaleString("he-IL");
const floorText = (d) => text(FLOOR[d.sex]);
const PRO = "דיאטנית או רופאה";
const NOTES = {
  floor: (d) => `החישוב יצא נמוך מ-${floorText(d)} קלוריות, ולכן היעד עלה ל-${floorText(d)}. זה היעד הנמוך ביותר באפליקציה. יעד נמוך יותר קובעים רק עם ${PRO}.`,
  "in-range": () => `בחרת ירידה במשקל. המשקל שלך היום כבר נמצא בטווח המקובל לגובה, ולכן היעד מתאים לשמירה, בלי גירעון. לתוכנית אחרת כדאי להתייעץ עם ${PRO}.`,
  "low-bmi": () => `המשקל שלך היום נמוך ביחס לגובה, ולכן היעד לא יורד מתחת למה שמתאים לשמירה. כדאי להתייעץ עם ${PRO}.`,
};
const PROBLEMS = {
  number: () => "צריך להזין מספר.",
  high: () => "המספר גבוה מאוד. כדאי לבדוק אותו.",
  floor: (d, min) => `אפשר להזין ${text(min)} קלוריות ומעלה. יעד נמוך יותר קובעים רק עם ${PRO}.`,
  "low-bmi": (d, min) => `המשקל שלך היום נמוך ביחס לגובה, ולכן אפשר להזין ${text(min)} קלוריות ומעלה, כמו בשמירה על המשקל. כדאי להתייעץ עם ${PRO}.`,
  ten: (d, min) => `לפי המשקל והגובה שלך אפשר להזין ${text(min)} קלוריות ומעלה: עד 10% פחות מההערכה לשמירה על המשקל. לתוכנית אחרת כדאי להתייעץ עם ${PRO}.`,
};
const macroList = ({ protein, carbs, fat }) => el("dl", { class: "stack !gap-1.5" }, [["חלבון", protein], ["פחמימות", carbs], ["שומן", fat]].map(([name, grams]) => el("div", { class: "flex justify-between gap-4" }, el("dt", {}, name), el("dd", { class: "font-strong" }, `${grams} ג׳`))));
const SOURCES = [["Mifflin 1990", "https://pubmed.ncbi.nlm.nih.gov/2305711/"], ["FAO/WHO/UNU", "https://www.fao.org/4/y5686e/y5686e07.htm"], ["AHA/ACC/TOS 2013", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889/"], ["National Academies", "https://nap.nationalacademies.org/read/11537/chapter/7"]];
const how = (d) => el("details", { class: "card !py-1" }, el("summary", {}, "איך חישבנו"), el("div", { class: "stack !gap-2 pb-3" },
  el("p", {}, "קודם מעריכים כמה הגוף צורך במנוחה, לפי המין לחישוב, הגיל, הגובה והמשקל (נוסחת Mifflin-St Jeor)."),
  el("p", {}, `אחר כך מכפילים בפעילות של יום רגיל, בלי האימונים: ${ACTIVITY[d.activity]}.`),
  el("p", {}, "בירידה במשקל, כשהמשקל מעל הטווח המקובל לגובה: 500 קלוריות פחות. בעלייה: 360 קלוריות יותר."),
  el("p", {}, "הכמויות של חלבון, שומן ופחמימות הן כלליות. הן לא מתאימות למחלת כליות."),
  el("ul", { class: "list-disc ps-5" }, SOURCES.map(([name, href]) => el("li", {}, el("a", { class: "inline-block py-1", href, target: "_blank", rel: "noopener", lang: "en" }, el("bdi", {}, name), el("span", { class: "sr-only", lang: "he" }, " (נפתח בלשונית חדשה)"))))),
  el("p", {}, el("a", { href: "credits.html#nutrition" }, "כל המקורות"))));

// ---- מה שחסר לנוסחה. שואלים, ולא מנחשים ----
const ASK = {
  sex: (value) => choices({ name: "sex", legend: "מין לחישוב", hint: "הנוסחה שונה לנשים ולגברים.", options: [["f", "נקבה", "gender-female"], ["m", "זכר", "gender-male"]], value }),
  heightCm: (value) => numberField({ name: "heightCm", icon: "ruler", label: "גובה בס״מ", value }),
  weightKg: (value) => numberField({ name: "weightKg", icon: "scales", label: "משקל היום בק״ג", value }),
  activity: (value) => choices({ name: "activity", legend: "כמה פעילות יש ביום רגיל?", hint: "בלי האימונים.", options: [["low", "רוב היום בישיבה", "armchair"], ["medium", "הולכים ועומדים לא מעט", "person-simple-walk"], ["high", "יום פעיל או עבודה פיזית", "person-simple-run"]], value }),
};
function askForm(names, done) {
  const form = el("form", { class: "stack", novalidate: true, onsubmit: (event) => {
    event.preventDefault();
    const values = {}, problems = {};
    for (const name of names) {
      if (LIMITS[name]) {
        const x = readNumber(form, name), [min, max] = LIMITS[name];
        if (x === undefined || !inRange(name, x)) problems[name] = `צריך מספר בין ${min} ל-${max}.`; else values[name] = x;
      } else { const picked = form.querySelector(`[name=${name}]:checked`)?.value; if (picked) values[name] = picked; else problems[name] = "צריך לבחור."; }
    }
    if (showProblems(form, problems)) done(values);
  } }, names.map((name) => ASK[name]()), el("button", { class: "btn", type: "submit" }, "המשך"));
  return form;
}

// saveTarget: main.js. מחזירה הבטחה
export function targetScreen(frame, { profile, food, saveTarget, back }) {
  const place = el("div", { class: "stack" });
  let extra = {};
  const current = food.target(todayInIsrael());
  const head = current && el("section", { class: "card stack !gap-2", "aria-labelledby": "now" }, el("h2", { id: "now" }, "היעד עכשיו"), el("p", { class: "text-heading font-strong" }, `${text(current.kcal)} קלוריות ביום`), macroList(current),
    el("p", { class: "hint" }, `${current.source === "manual" ? "יעד ידני" : "יעד מחושב"}, מ-${Number(current.from.slice(8))}.${Number(current.from.slice(5, 7))}.`));

  const alertNode = () => el("p", { class: "alert", role: "alert" });
  async function save(button, alert, source, { kcal, protein, fat, carbs }) {
    alert.textContent = "";
    try { await busy(button, () => saveTarget({ missing: extra, target: { source, kcal, protein, fat, carbs } })); } catch {
      alert.textContent = "היעד לא נשמר. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.";
      return;
    }
    if (place.isConnected) back("nutrition", "target");
  }

  function show() {
    const known = { ...profile, weightKg: food.weight()?.weightKg, ...extra }, missing = missingFor(known);
    if (missing.length) return place.replaceChildren(el("section", { class: "card stack", "aria-labelledby": "missing" }, el("h2", { id: "missing", tabindex: "-1" }, missing.length === 1 ? "חסר פרט אחד לחישוב" : "חסרים פרטים לחישוב"), el("p", {}, missing.length === 1 ? "הוא יישמר בפרופיל רק אחרי שמירת היעד." : "הם יישמרו בפרופיל רק אחרי שמירת היעד."), askForm(missing, (values) => { extra = { ...extra, ...values }; show(); place.querySelector("h2")?.focus(); })));
    const fresh = calculate(known), alert = alertNode(), same = fresh && current?.source === "calculated" && current.kcal === fresh.kcal && current.weightId === food.weight()?.id;
    const button = el("button", { class: "btn", type: "button", onclick: () => save(button, alert, "calculated", fresh) }, "לשמור את היעד הזה");
    const offer = fresh ? el("section", { class: "card stack", "aria-labelledby": "fresh" }, el("h2", { id: "fresh", tabindex: "-1" }, current ? "היעד לפי הפרטים היום" : "היעד המחושב"),
      el("p", { class: "text-title font-title" }, `${text(fresh.kcal)} קלוריות ביום`), macroList(fresh),
      fresh.notes.map((note) => el("p", { class: "notice" }, NOTES[note](known))),
      el("p", {}, "זו הערכה, ולא מדידה. הנוסחה יכולה לטעות בכ-10%, וזה לא ייעוץ רפואי או תזונתי."),
      el("p", { class: "hint" }, "אימון שנרשם לא מוסיף קלוריות ליעד."),
      same ? el("p", { class: "font-strong" }, "זה כבר היעד שלך.") : [button, el("p", { class: "hint" }, "היעד יחול מהיום. הימים הקודמים לא ישתנו.")], alert)
      : el("section", { class: "card stack", "aria-labelledby": "fresh" }, el("h2", { id: "fresh", tabindex: "-1" }, "בלי יעד מחושב"), el("p", {}, `הנוסחה נבדקה על אנשים עד גיל ${MAX_AGE}, ולכן אנחנו לא מחשבות יעד מעל הגיל הזה. כדאי לקבוע את היעד עם ${PRO}. אפשר להזין כאן יעד שקיבלת.`));

    const alert2 = alertNode(), { kcal: min } = lowest(known), send = el("button", { class: "btn btn-outline", type: "submit" }, "לשמור יעד ידני"), preview = el("div", { role: "status" });
    const form = el("form", { class: "stack pb-3", novalidate: true, oninput: () => { const { target } = manual(readNumber(form, "kcal"), known); preview.replaceChildren(...(target ? [macroList(target)] : [])); }, onsubmit: (event) => {
      event.preventDefault();
      const { target, problem, min: least } = manual(readNumber(form, "kcal") ?? NaN, known);
      if (showProblems(form, problem ? { kcal: PROBLEMS[problem](known, least) } : {})) save(send, alert2, "manual", target);
    } }, numberField({ name: "kcal", icon: "target", label: "קלוריות ביום", hint: `אפשר מ-${text(min)} ומעלה.` }), preview, el("p", { class: "hint" }, "גם יעד ידני הוא הערכה. חלבון, פחמימות ושומן מחושבים ממנו."), alert2, send);
    place.replaceChildren(offer, el("details", { class: "card !py-1", open: !fresh }, el("summary", { "data-key": "manual" }, "יעד משלי"), form), how(known));
  }
  async function load() {
    if (food.weight() !== undefined) return show();
    place.replaceChildren(el("p", { role: "status" }, "טוענים את הפרטים…"));
    await food.refresh({ food: true }).catch(() => {});
    if (food.weight() !== undefined) return show();
    place.replaceChildren(el("div", { class: "alert stack", role: "alert" }, el("p", {}, "הפרטים לא נטענו. לקביעת יעד צריך חיבור לאינטרנט."), el("button", { class: "btn btn-light", type: "button", onclick: load }, "ניסיון נוסף")));
  }
  load();
  return frame("היעד היומי", head, place, el("p", { class: "hint" }, "השתנו המשקל, המטרה או הפעילות? ", el("a", { href: "#/start/name" }, "עדכון בשאלון"), "."));
}
