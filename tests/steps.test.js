// צעדים ודקות הליכה (WRK-14): חישובים, גבולות, וסנכרון בין הטלפון לשרת.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOSS_STEPS, UNITS, amountOf, amountProblem, estimate, goalOn, goalProblem, lossAllowed, pointsOf, reached, recentDays, recordedOn, startGoal, unitOn, walkPain } from "../app/steps/logic.js";
import { createStepStore } from "../app/steps/store.js";
import { axisRange } from "../app/ui/chart.js";

const T = "2026-12-30", Y = "2026-12-29", B = "2026-12-28";

test("הגבולות זהים לכללים, וברירת המחדל היא 7,000 צעדים. בדקות אין ברירת מחדל", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  for (const [name, { most, goalKey, goal: [low, high] }] of Object.entries(UNITS)) { assert.ok(rules.includes(`count(d, '${name}', ${most})`)); assert.ok(rules.includes(`goal(d, '${goalKey}', ${low}, ${high})`)); }
  assert.equal(goalOn({}, T, "steps", 7000), 7000); assert.equal(goalOn({}, T, "minutes"), 0); assert.equal(unitOn({}, T), "steps");
  for (const [unit, n, ok] of [["steps", 0, true], ["steps", 100000, true], ["steps", 100001], ["steps", -1], ["steps", 1.5], ["steps", NaN], ["steps", undefined], ["minutes", 1440, true], ["minutes", 1441]]) assert.equal(!amountProblem(unit, n), Boolean(ok), `${unit} ${n}`);
  for (const [unit, n, ok] of [["steps", 1000, true], ["steps", 999], ["steps", 30001], ["steps", undefined, true], ["steps", 0], ["minutes", 5, true], ["minutes", 301], ["minutes", NaN]]) assert.equal(!goalProblem(unit, n), Boolean(ok), `${unit} ${n}`);
  assert.equal(estimate(30), 3000); assert.equal(amountOf("steps", 7000), "7,000 צעדים"); assert.equal(amountOf("minutes", 1), "דקה אחת");
});

test("יעד ויחידה חלים מהיום שנבחרו והלאה, והחלפת יחידה לא ממירה ולא מוחקת", () => {
  const days = { [B]: { steps: 4000, unit: "steps", stepsGoal: 6000 }, [T]: { minutes: 20, unit: "minutes", stepsGoal: 0, minutesGoal: 30 } };
  assert.deepEqual([B, Y, T].map((d) => goalOn(days, d, "steps")), [6000, 6000, 0]); assert.deepEqual([Y, T].map((d) => goalOn(days, d, "minutes")), [0, 30]);
  assert.deepEqual([B, Y, T].map((d) => unitOn(days, d)), ["steps", "steps", "minutes"]);
  assert.deepEqual(recordedOn(days, B), { unit: "steps", amount: 4000 }); assert.equal(recordedOn(days, Y), null);
  assert.deepEqual(recordedOn({ [T]: { steps: 9, unit: "minutes" } }, T), { unit: "steps", amount: 9 }); // נרשם לפני ההחלפה
  assert.deepEqual(recordedOn({ [T]: { steps: 0 } }, T), { unit: "steps", amount: 0 });
});

test("הגרף: נקודה לכל יום שנרשם. יום חסר הוא לא אפס, ואפס שנרשם מופיע", () => {
  const days = { [B]: { steps: 4000 }, [Y]: { minutes: 30 }, [T]: { steps: 0 }, "2026-11-01": { steps: 9 }, "2026-12-31": { steps: 9 } };
  assert.deepEqual(pointsOf(days, T, "steps").map((p) => [p.date, p.value]), [[B, 4000], [T, 0]]); assert.deepEqual(pointsOf(days, T, "minutes").map((p) => p.value), [30]);
  assert.deepEqual(recentDays(days, T), [B, Y, T]);
  for (const values of [[4012, 8833], [0, 3], [99999, 100000]]) { const [from, to] = axisRange(values, 1000, 100); assert.ok(from <= values[0] && to >= values[1] && from >= 0 && to - from >= 1000 && from % 100 === 0 && (to + from) / 2 % 100 === 0, `${from} ${to}`); }
});

test("היעד ההתחלתי: 8,500 רק כשנבחרה ירידה והאפליקציה מאפשרת אותה. בכל מצב אחר 7,000 (SAF-01)", () => {
  const H = 170, weigh = (index) => ({ id: "w", weightKg: index * (H / 100) ** 2 }), loss = { heightCm: H, goals: ["strength", "loss"] };
  assert.equal(LOSS_STEPS, 8500); assert.equal(startGoal(loss, weigh(24)), 8500); assert.equal(startGoal({ heightCm: H, goal: "loss" }, weigh(24)), 8500); // פרופיל ישן
  for (const goals of [["keep"], ["gain"], ["strength", "habit"], [], undefined]) assert.equal(startGoal({ heightCm: H, goals }, weigh(24)), 7000); assert.equal(startGoal({}, undefined), 7000);
  assert.equal(startGoal(loss, weigh(18.4)), 7000); assert.equal(startGoal(loss, weigh(18.51)), 8500);
  for (const [profile, weight, allowed] of [[loss, weigh(18.4), false], [loss, weigh(18.51), true], [loss, null, false], [{ goals: ["loss"] }, weigh(24), false], [loss, undefined, undefined]]) assert.equal(lossAllowed(profile, weight), allowed);
  assert.equal(startGoal(loss, null), 7000); assert.equal(startGoal(loss, undefined), undefined); // עוד נטען: בלי יעד, ולא 7,000 שיתחלף
});

test("יעד שנבחר ידנית נשאר כשהמטרה משתנה, וגם ״בלי יעד״. בדקות אין יעד התחלתי", () => {
  for (const start of [7000, 8500, undefined]) { assert.equal(goalOn({ [B]: { stepsGoal: 6000 } }, T, "steps", start), 6000); assert.equal(goalOn({ [B]: { stepsGoal: 0 } }, T, "steps", start), 0); assert.equal(goalOn({}, T, "steps", start), start); assert.equal(goalOn({}, T, "minutes", start), 0); }
});

test("הגעה ליעד: רק כשהשמירה חוצה אותו", () => {
  for (const [before, now, goal, yes] of [[undefined, 7000, 7000, true], [null, 9000, 7000, true], [6999, 7000, 7000, true], [6000, 6999, 7000], [7000, 8000, 7000], [9000, 7500, 7000], [0, 50, 0], [0, 50, undefined], [0, 0, 7000]]) assert.equal(reached(before, now, goal), Boolean(yes), `${before} ${now} ${goal}`);
});

test("המשפט על כאב: רק באזור שקשור להליכה או לא מוכר, 14 יום, ובלי יעד בלי המילים על היעד", () => {
  const on = (date, ...areas) => ({ id: date + areas, date, pain: areas.map((area) => ({ area })) }), line = (list, goal = true) => walkPain(list, T, goal);
  for (const area of ["shoulder", "elbow", "wrist", "neck"]) assert.equal(line([on(T, area)]), null, area);
  assert.equal(line([]), null); assert.equal(line([{ id: "x", date: T }]), null); assert.equal(line([on(T, "knee")]), "דווח כאב בברך. אם ההליכה מכאיבה, כדאי לעצור, גם בלי להגיע ליעד, ולפנות לאיש או אשת מקצוע."); assert.equal(line([on(T, "knee")], false), "דווח כאב בברך. אם ההליכה מכאיבה, כדאי לעצור, ולפנות לאיש או אשת מקצוע.");
  for (const [areas, text] of [[["hip"], "בירך"], [["ankle"], "בקרסול"], [["back"], "בגב"], [["foot"], "באזור אחר"], [["constructor", "foot"], "באזור אחר"], [["shoulder", "knee"], "בברך"], [["knee", "back"], "בברך ובגב"], [["knee", "hip", "back"], "בברך, בירך ובגב"]]) assert.ok(line([on(T, ...areas)]).startsWith(`דווח כאב ${text}. `), text);
  assert.ok(line([on("2026-12-16", "knee")])); assert.equal(line([on("2026-12-15", "knee")]), null);
});

// ---- הטלפון והשרת ----
const memory = () => { const data = {}; return new Proxy({ getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } }, { ownKeys: () => Object.keys(data), getOwnPropertyDescriptor: (_, k) => ({ value: data[k], enumerable: true, configurable: true }) }); };
function server() {
  const s = { days: {}, online: true, noGoals: false, refuse: null, during: null }, go = () => { if (!s.online) throw new Error("offline"); };
  s.remote = {
    load: async () => { go(); const all = Object.entries(s.days).map(([date, d]) => ({ ...d, date })); await s.during?.(); return all; },
    save: async (date, changes, base) => {
      go(); const day = Object.fromEntries(Object.entries({ ...base, ...s.days[date], ...changes }).filter(([, x]) => x !== null));
      if (s.refuse === date || (s.noGoals && ["stepsGoal", "minutesGoal"].some((k) => day[k] && day[k] !== s.days[date]?.[k]))) throw Object.assign(new Error(), { code: "permission-denied" });
      s.days[date] = structuredClone(day); return day;
    },
  };
  return s;
}
const phone = (s, storage = memory(), uid = "dana") => createStepStore({ uid, remote: s.remote, storage });
const settle = async (x) => { await x.sync(); await x.sync(); };

test("הקלדה, תיקון, מחיקה ו״ביטול״", async () => {
  const s = server(), x = phone(s); await x.refresh();
  const undo = x.save(T, { steps: 5000 }); await settle(x); assert.deepEqual(s.days[T], { steps: 5000 });
  const back = x.save(T, { steps: 6000 }); await settle(x); assert.equal(s.days[T].steps, 6000); back(); await settle(x); assert.equal(s.days[T].steps, 5000);
  const keep = x.save(T, { steps: null }); await settle(x); assert.deepEqual(s.days[T], {}); assert.equal(recordedOn(x.days(), T), null); keep(); await settle(x); assert.equal(s.days[T].steps, 5000);
  undo(); await settle(x); assert.deepEqual(s.days[T], {}); assert.equal(x.status(), "saved");
});

test("בלי חיבור: נשמר בטלפון, שורד פתיחה מחדש ונשלח. שני מכשירים לא דורסים שדות", async () => {
  const s = server(), storage = memory(), a = phone(s, storage), b = phone(s); await a.refresh(); await b.refresh();
  s.online = false; a.save(T, { steps: 5000 }); b.save(T, { stepsGoal: 9000 }, { goals: true }); await settle(a); assert.equal(a.status(), "waiting"); await a.pause();
  const again = phone(s, storage); assert.equal(again.days()[T].steps, 5000); s.online = true; await settle(again); await settle(b); await again.refresh();
  assert.deepEqual(s.days[T], { steps: 5000, stepsGoal: 9000 }); assert.deepEqual(again.days(), b.days()); assert.ok(!JSON.stringify(s.days).includes("pending"));
});

test("הבחירה נכתבת גם ביום חדש, כדי שלא תיעלם. מה שלא נטען או לא נבחר לא נכתב", async () => {
  const s = server(); s.days[B] = { unit: "minutes", minutesGoal: 30 };
  const x = phone(s); x.save(T, { minutes: 5 }, { goals: true }); await settle(x); assert.deepEqual(s.days[T], { minutes: 5 });
  await x.refresh(); x.save(Y, { minutes: 6 }, { goals: true }); await settle(x); assert.deepEqual(s.days[Y], { unit: "minutes", minutesGoal: 30, minutes: 6 });
  x.save(T, { minutes: 7 }); await settle(x); assert.deepEqual(s.days[T], { unit: "minutes", minutes: 7 });
});

test("מעבר ל״ללא יעדים״ לפני השליחה: היעד נחסם והמספר נשמר. יום שנדחה לא עוצר אחרים", async () => {
  const s = server(), x = phone(s); await x.refresh(); s.online = false; x.save(T, { steps: 100 }, { goals: true }); x.save(T, { stepsGoal: 8000 }, { goals: true }); await settle(x);
  s.online = true; s.noGoals = true; await settle(x); assert.deepEqual(s.days[T], { steps: 100 }); assert.equal(x.status(), "saved"); assert.equal(x.days()[T].stepsGoal, undefined);
  s.refuse = Y; x.save(Y, { steps: 1 }); x.save(B, { steps: 2 }); await settle(x); assert.equal(x.status(), "refused"); assert.equal(s.days[B].steps, 2); assert.equal(x.days()[Y].steps, 1);
  s.refuse = null; await settle(x); assert.equal(x.status(), "saved"); await x.pause();
});

test("הקלדה בזמן הטעינה לא נדרסת, חשבון אחר לא רואה, ויציאה מוחקת מהטלפון", async () => {
  const s = server(), storage = memory(), x = phone(s, storage); s.days[T] = { steps: 1 };
  s.during = async () => { s.during = null; x.save(T, { steps: 77 }); await x.sync(); }; await x.refresh(); await settle(x); assert.equal(x.days()[T].steps, 77); assert.equal(s.days[T].steps, 77);
  const other = phone(server(), storage, "noa"); assert.deepEqual(other.days(), {}); assert.ok(!Object.keys(storage).some((k) => k.includes("dana")));
  await other.clear(); assert.deepEqual(Object.keys(storage), []);
});

test("הסימון שכבר חגגנו: פעם ביום, שורד פתיחה מחדש וטעינה, ולא נשלח לשרת", async () => {
  const s = server(), storage = memory(), x = phone(s, storage); assert.deepEqual([x.firstTime(Y), x.firstTime(Y), x.firstTime(T), x.firstTime(T)], [true, false, true, false]);
  await x.refresh(); x.save(T, { steps: 5 }); await settle(x); assert.equal(phone(s, storage).firstTime(T), false); assert.ok(!JSON.stringify(s.days).includes("celebrated")); assert.equal(phone(s, memory()).firstTime(T), true);
});
