// בניית התוכנית וההיגיון של הרישום (WRK-01 עד WRK-05, WRK-08, WRK-09, SAF-05).
import assert from "node:assert/strict";
import { test } from "node:test";
import { painIn } from "../app/agent/limits.js";
import { EXERCISES, GROUPS } from "../app/workouts/exercises.js";
import { answersChanged, buildPlan, canStepUp, groupOf, MAX_MINUTES, missingAnswers, rebuildPlan, tooClose, weeklySets } from "../app/workouts/plan.js";
import {
  alternatives, applyChange, finishWorkout, hurts, isIncrease, PAIN_AREAS, PAIN_DAYS, painNow, previousSet, previousSets, setCount, startWorkout, swapIn, swapInPlan, weightChanges, weekDays,
} from "../app/workouts/log.js";
import { comingUp } from "../app/workouts/week.js";
import { equipment, focusOf } from "../app/workouts/facts.js";
import { addTime, clock, needsRest, partLeft, secondsLeft, startRest } from "../app/workouts/rest.js";

const some = { experience: "some", since: "2027-01-01" }, fresh = { ...some, experience: "new" };
const person = (extra) => ({ noTargets: false, pauseLoadChanges: false, workoutTypes: ["gym"], ...extra });
// "A: תרגיל 3×10/90 (לצד)"
const read = ({ plan }) => plan.sessions.map((s) => `${s.weekday} ${s.name} ${s.minutes}: ${s.exercises.map((e) => `${e.exerciseId} ${e.sets}x${e.reps}${e.unit === "seconds" ? "s" : ""}${e.perSide ? "/side" : ""} ${e.restSec}`).join(", ")}`);

test("דוגמה 1: יומיים, כל הגוף, ירידה במשקל", () => {
  const built = buildPlan(person({ days: [0, 3], gymDays: 2, goals: ["loss"] }), some);
  assert.deepEqual(read(built), [
    "0 כל הגוף, דגש על סקוואט 53: goblet-squat 3x10 90, dumbbell-bench-press 3x10 90, romanian-deadlift 3x10 90, seated-row 3x10 90, shoulder-press 3x10 90, dead-bug 3x8/side 60",
    "3 כל הגוף, דגש על ישבן 50: hip-thrust 3x10 90, lat-pulldown 3x10 90, bulgarian-split-squat 3x10/side 90, chest-press-machine 3x10 90, hip-abduction 3x12 60, plank 3x20s 60",
  ]);
  assert.deepEqual(weeklySets(built.plan.sessions), { quads: 6, chest: 6, hinge: 6, back: 6, shoulders: 3, core: 6, abduction: 3 });
  assert.deepEqual(built.notes, []);
});
test("דוגמה 2: שלושה ימים, מיקוד תחתון, כוח", () => {
  const built = buildPlan(person({ days: [0, 2, 4], gymDays: 3, gymFocus: "lower", goals: ["strength"] }), some);
  assert.deepEqual(read(built), [
    "0 פלג גוף תחתון, דגש על סקוואט 46: goblet-squat 4x8 120, hip-thrust 3x8 120, romanian-deadlift 3x8 120, hip-abduction 3x12 60, plank 2x20s 60",
    "2 פלג גוף עליון 51: dumbbell-bench-press 4x8 120, seated-row 3x8 120, shoulder-press 3x8 120, lat-pulldown 3x8 120, dead-bug 2x8/side 60",
    "4 פלג גוף תחתון, דגש על ישבן 50: hip-thrust 3x8 120, bulgarian-split-squat 4x8/side 120, leg-curl 3x12 60, lateral-band-walk 3x10/side 60, bird-dog 2x8/side 60",
  ]);
  assert.deepEqual(weeklySets(built.plan.sessions), { quads: 8, hinge: 12, abduction: 6, core: 6, chest: 4, back: 6, shoulders: 3 });
});
test("דוגמה 3: ארבעה ימים, משולב, עלייה במשקל", () => {
  const built = buildPlan(person({ days: [0, 1, 3, 4], gymDays: 4, gymFocus: "both", goals: ["gain"] }), some);
  assert.deepEqual(read(built), [
    "0 פלג גוף תחתון, דגש על סקוואט 39: goblet-squat 3x10 90, hip-thrust 3x10 90, romanian-deadlift 3x10 90, hip-abduction 3x12 60, plank 2x20s 60",
    "1 פלג גוף עליון 43: dumbbell-bench-press 3x10 90, seated-row 3x10 90, shoulder-press 3x10 90, lat-pulldown 3x10 90, dead-bug 2x8/side 60",
    "3 פלג גוף תחתון, דגש על ישבן 44: hip-thrust 3x10 90, bulgarian-split-squat 3x10/side 90, leg-curl 3x12 60, lateral-band-walk 3x10/side 60, bird-dog 2x8/side 60",
    "4 פלג גוף עליון 41: lat-pulldown 3x10 90, chest-press-machine 3x10 90, dumbbell-row 3x10/side 90, lateral-raise 3x12 60, plank 2x20s 60",
  ]);
  assert.deepEqual(weeklySets(built.plan.sessions), { quads: 6, hinge: 12, abduction: 6, core: 8, chest: 6, back: 12, shoulders: 6 });
});

test("כל שילוב של תשובות: ימים, סדר, מנוחה, נפח ומשך", () => {
  const order = ["big", "focused", "core"], types = [["gym"], ["gym", "yoga"], ["gym", "machines", "home-pilates", "yoga"], ["yoga"]];
  let checked = 0;
  for (let mask = 1; mask < 128; mask++) {
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d));
    for (const workoutTypes of types) for (const gymDays of [undefined, 1, 2, 3, 4, 5, 6, 7]) for (const gymFocus of [undefined, "lower", "upper"]) for (const goals of [undefined, ["loss"], ["strength", "gain"], ["habit"]]) for (const mode of ["some", "new", "light"]) {
      const profile = person({ days, workoutTypes, gymDays, gymFocus, goals, noTargets: mode === "light" });
      const { plan: { sessions, activities }, notes } = buildPlan(profile, mode === "new" ? fresh : some), label = JSON.stringify([days, workoutTypes, gymDays, gymFocus, goals, mode]);
      const used = [...sessions, ...activities].map((x) => x.weekday);
      assert.ok(used.every((d) => days.includes(d)) && new Set(used).size === used.length, label);
      if (workoutTypes.length > 1 || !workoutTypes.includes("gym")) assert.equal(used.length, days.length, label);
      if (gymDays && workoutTypes.includes("gym")) assert.equal(sessions.length, Math.min(gymDays, days.length), label);
      assert.equal(new Set(sessions.map((s) => s.sessionId)).size, sessions.length, label);
      // לפחות 48 שעות לאותה קבוצה, או הודעה. נבדק כאן שוב, בלי הפונקציה של האפליקציה
      const muscles = (day) => new Set(sessions.filter((s) => s.weekday === day).flatMap((s) => s.exercises.map((e) => groupOf(e.exerciseId))).filter((g) => g !== "core"));
      const clash = days.some((d) => [...muscles(d)].some((g) => muscles((d + 1) % 7).has(g)));
      assert.equal(notes.includes("rest"), clash, label);
      if (clash) assert.equal(sessions.length, 7, `${label}: יש דרך לשמור על מנוחה`);
      assert.ok(sessions.every((s) => !/[A-Za-z]/.test(s.name)), label); // בלי A ו-B במסך
      for (const { exercises, minutes } of sessions) {
        const kinds = exercises.map((e) => order.indexOf(EXERCISES[e.exerciseId].kind));
        assert.deepEqual(kinds, [...kinds].sort(), label);
        assert.equal(new Set(exercises.map((e) => e.exerciseId)).size, exercises.length, label);
        assert.ok(exercises.length >= 5 && exercises.length <= 6 && minutes <= MAX_MINUTES && minutes >= 15, `${label}: ${minutes}`);
        for (const e of exercises) {
          assert.ok(e.weightKg === 0 && e.sets >= 2 && e.sets <= 4 && e.restSec >= 60 && e.region === EXERCISES[e.exerciseId].region, label);
          assert.ok(e.exerciseId !== "good-morning", label);
          if (mode !== "some") assert.equal(e.sets, 2, label);
        }
      }
      const totals = weeklySets(sessions);
      if (sessions.length > 1 && mode === "some") for (const g of ["quads", "hinge", "chest", "back"]) assert.ok(totals[g] >= 4 && (totals[g] <= 12 || sessions.length > 4), `${label}: ${g} ${totals[g]}`);
      if (sessions.length > 1 && mode === "some" && gymFocus) for (const g of gymFocus === "lower" ? ["quads", "hinge"] : ["chest", "back"]) assert.ok(totals[g] >= 8 || (notes.includes("few-focus") && sessions.length === 2 && days.some((d) => days.includes((d + 1) % 7))), `${label}: ${g} ${totals[g]}`);
      assert.equal(notes.includes("few-sets"), sessions.length > 0 && ["quads", "hinge", "chest", "back"].some((g) => (totals[g] ?? 0) < 4), label);
      checked++;
    }
  }
  assert.ok(checked > 10000);
});

test("הימים מתפזרים, וסוגים שלא נכנסו מוזכרים", () => {
  const build = (extra) => buildPlan(person(extra), some);
  assert.deepEqual(build({ days: [0, 1, 2, 3], gymDays: 2 }).plan.sessions.map((s) => s.weekday), [0, 3]);
  assert.deepEqual(build({ days: [0, 2, 4], workoutTypes: ["gym", "yoga", "machines"], gymDays: 2 }).notes, ["types-left-out"]);
  assert.deepEqual(build({ days: [0, 2, 4], workoutTypes: ["gym", "yoga"], gymDays: 2 }).plan.activities.length, 1);
  assert.deepEqual(build({ days: [0], gymDays: 3 }).notes, ["gym-days", "few-sets"]);
  assert.deepEqual(missingAnswers({}), ["schedule", "types"]);
  assert.deepEqual(missingAnswers({ days: [1], workoutTypes: ["yoga"] }), []);
});

test("שינוי בשאלון: מוצע עדכון, והמשקלים וההחלפות נשארים", () => {
  const before = person({ days: [0, 3], gymDays: 2, goals: ["loss"] });
  let { plan } = buildPlan(before, fresh);
  assert.ok(!answersChanged(plan, before));
  assert.ok(!answersChanged(plan, { ...before, days: [3, 0], coach: "lia" }));
  const after = { ...before, days: [1, 4] };
  assert.ok(answersChanged(plan, after));
  assert.ok(answersChanged(plan, { ...before, pauseLoadChanges: true }));
  plan = applyChange(plan, { type: "weight", exerciseId: "goblet-squat", weightKg: 12 });
  plan = swapInPlan(plan, "full-a", "dumbbell-bench-press", "bench-press", 30);
  const next = rebuildPlan(plan, after, some);
  const [first] = next.sessions;
  assert.deepEqual([first.weekday, first.exercises[0].weightKg, first.exercises[0].sets], [1, 12, 3]);
  assert.deepEqual([first.exercises[1].exerciseId, first.exercises[1].weightKg, first.exercises[1].sets], ["bench-press", 30, 3]);
  // תוכנית שלא נבנתה באפליקציה, כמו בחשבונות הבדיקה של הסוכן
  assert.ok(rebuildPlan({ sessions: [{ sessionId: "x", exercises: [{ exerciseId: "squat", weightKg: 40 }] }] }, before, some).sessions.length);
});

test("מתחילה: הצעה ל-3 סטים רק אחרי שבועיים, בלי כאב ובלי ״ללא יעדים״", () => {
  const profile = person({ days: [0, 3], gymDays: 2, goals: ["loss"] }), { plan } = buildPlan(profile, fresh);
  assert.equal(canStepUp(plan, profile, "2027-01-14", false), false);
  assert.equal(canStepUp(plan, profile, "2027-01-15", false), true);
  assert.equal(canStepUp(plan, profile, "2027-01-15", true), false);
  for (const extra of [{ noTargets: true }, { pauseLoadChanges: true }, { pauseLoadChanges: undefined }, { goals: ["habit"] }]) assert.equal(canStepUp(plan, { ...profile, ...extra }, "2027-02-15", false), false);
  assert.equal(canStepUp(buildPlan(profile, some).plan, profile, "2027-02-15", false), false);
});

// ---- הנחיות ----
test("24 תרגילים, ולכל אחד שלושת חלקי ההנחיה ומקור (WRK-08)", () => {
  assert.equal(Object.keys(EXERCISES).length, 24);
  for (const [id, e] of Object.entries(EXERCISES)) {
    assert.ok(e.name && GROUPS[e.group] && ["lower", "upper", "core"].includes(e.region) && ["big", "focused", "core"].includes(e.kind), id);
    for (const part of [e.how, e.cues, e.mistakes]) assert.ok(part.length === 3 && part.every((line) => line.length > 5), id);
    assert.ok(e.sources.length && e.sources.every(([name, url]) => name && url.startsWith("https://")), id);
  }
  for (const [id, e] of Object.entries(EXERCISES)) assert.match(e.breath, /^(נושפים|שואפים|נושמים) .+\. לא עוצרים נשימה\.$/, id);
  // רק אלה עוד מחכים לקריאת המקור [לאימות]
  assert.deepEqual(Object.keys(EXERCISES).filter((id) => EXERCISES[id].unread), ["hip-abduction", "barbell-shoulder-press", "shoulder-press-machine"]);
  assert.match(EXERCISES["good-morning"].caution, /קל מאוד/);
});

// ---- כאב והחלפה ----
const TODAY = "2027-01-10", calm = { areas: [], regions: [] }, well = { pauseLoadChanges: false };
const done = (id, date, exerciseId, sets, pain = []) => ({ id, date, status: "done", exercises: [{ exerciseId, sets }], pain });
const set = (weightKg, reps) => ({ weightKg, reps });

test("אזורי הכאב, הפלגים והימים זהים לסוכן", () => {
  for (const area of [...Object.keys(PAIN_AREAS), "unknown"]) {
    const workouts = [done("w", TODAY, "plank", [], [{ area }])];
    assert.deepEqual(painNow(workouts, TODAY), painIn(workouts), area);
  }
  assert.equal(PAIN_DAYS, 14);
  const old = (date) => painNow([done("w", date, "plank", [], [{ area: "knee" }])], TODAY).areas.length;
  assert.deepEqual([old("2026-12-27"), old("2026-12-26")], [1, 0]);
  assert.ok(hurts({ exerciseId: "goblet-squat" }, painNow([done("w", TODAY, "x", [], [{ area: "knee" }])], TODAY)));
  assert.ok(!hurts({ exerciseId: "plank" }, painNow([done("w", TODAY, "x", [], [{ area: "knee" }])], TODAY)));
});

test("חלופות: אותה קבוצה, לא מהאימון, ואף פעם לא גוד מורנינג בכאב בגב (WRK-05)", () => {
  for (const [id, { group }] of Object.entries(EXERCISES)) {
    const options = alternatives(id, [id], { pain: calm, profile: well });
    assert.ok(options.length >= 2 && options.length <= 3 && options.every((o) => o !== id && groupOf(o) === group), id);
  }
  const hinge = (extra) => alternatives("romanian-deadlift", ["romanian-deadlift", "hip-thrust"], { pain: calm, profile: well, ...extra });
  assert.deepEqual(hinge(), ["good-morning", "leg-curl"]);
  assert.deepEqual(hinge({ pain: { areas: ["back"], regions: [] } }), ["leg-curl"]);
  assert.deepEqual(hinge({ profile: { pauseLoadChanges: true } }), ["leg-curl"]);
  assert.deepEqual(hinge({ profile: {} }), ["leg-curl"]); // בלי חיבור התשובה לא ידועה
  assert.deepEqual(alternatives("seated-row", ["seated-row", "lat-pulldown"], { pain: calm, profile: well }), ["dumbbell-row"]); // פחות מ-2
  assert.deepEqual(alternatives("squat", [], { pain: calm, profile: well }), []); // רק בנתוני הבדיקה של הסוכן
});

const { plan: PLAN } = buildPlan(person({ days: [0, 3], gymDays: 2, goals: ["loss"] }), some);
const begin = (random = "a") => startWorkout(PLAN.sessions[0], { today: TODAY, now: 5, random });
const record = (workout, exerciseId, ...sets) => ({ ...workout, exercises: workout.exercises.map((e) => (e.exerciseId === exerciseId ? { ...e, sets } : e)) });

test("החלפה: סטים שנרשמו נשארים (WRK-05)", () => {
  const workout = record(begin(), "goblet-squat", set(12, 10));
  const swapped = swapIn(workout, "goblet-squat", "leg-press");
  assert.deepEqual(swapped.exercises.slice(0, 2).map((e) => [e.exerciseId, e.sets.length, e.replacedBy, e.target.sets]), [["goblet-squat", 1, "leg-press", 3], ["leg-press", 0, undefined, 2]]);
  assert.equal(setCount(swapped), 1);
  // בלי סטים: מתחלף במקום
  assert.deepEqual(swapIn(begin(), "goblet-squat", "leg-press").exercises.map((e) => e.exerciseId)[0], "leg-press");
  assert.equal(swapIn(begin(), "goblet-squat", "leg-press").exercises.length, 6);
  // דד באג לפלאנק: מחזרות לשניות
  assert.deepEqual(swapIn(begin(), "dead-bug", "plank").exercises.at(-1).target, { sets: 3, reps: 20, restSec: 60 });
  // קבוע: פעם אחת גם אם נשלח פעמיים
  const once = swapInPlan(PLAN, "full-a", "goblet-squat", "leg-press", 50);
  assert.deepEqual(swapInPlan(once, "full-a", "goblet-squat", "leg-press", 50), once);
  assert.equal(once.sessions[0].exercises[0].weightKg, 50);
});

test("בפעם הקודמת: מהאימון האחרון שנרשם, ולא מהאימון הזה (WRK-04)", () => {
  const workouts = [done("old", "2027-01-01", "goblet-squat", [set(10, 10)]), done("last", "2027-01-05", "goblet-squat", [set(14, 10), set(14, 8)]), done("empty", "2027-01-07", "goblet-squat", [])];
  const now = record(begin(), "goblet-squat", set(16, 10));
  const previous = previousSets([...workouts, now], "goblet-squat", now);
  assert.equal(previous.date, "2027-01-05");
  assert.deepEqual([0, 1, 2].map((i) => previousSet(previous, i).reps), [10, 8, 8]);
  assert.equal(previousSets([...workouts, now], "leg-press", now), null);
  assert.equal(previousSets([...workouts, done("next", "2027-02-01", "goblet-squat", [set(30, 10)]), now], "goblet-squat", now).date, "2027-01-05");
});

test("כאב: אזהרה מעל הפעם הקודמת, והמשקל בתוכנית לא עולה (SAF-05)", () => {
  const previous = { sets: [set(14, 10)] };
  assert.deepEqual([set(14, 10), set(12, 10), set(14.5, 8), set(14, 11)].map((s) => isIncrease(s, previous)), [false, false, true, true]);
  assert.equal(isIncrease(set(90, 5), null), false);
  const plan = applyChange(PLAN, { type: "weight", exerciseId: "goblet-squat", weightKg: 14 });
  const knee = painNow([done("w", TODAY, "x", [], [{ area: "knee" }])], TODAY);
  const after = (kg, pain) => weightChanges(plan, record(begin(), "goblet-squat", set(kg, 10)), pain).map((c) => c.weightKg);
  assert.deepEqual([after(16, calm), after(16, knee), after(12, knee), after(14, calm)], [[16], [], [12], []]);
});

test("סיום: רק תרגילים שנרשמו, ואימון בלי סטים לא נחשב שבוצע", () => {
  const workout = finishWorkout(record(begin(), "plank", set(0, 20)));
  assert.equal(workout.status, "missed"); // פלאנק לא באימון הזה
  const real = finishWorkout(record(begin(), "dead-bug", set(0, 8)));
  assert.deepEqual([real.status, real.exercises.map((e) => e.exerciseId)], ["done", ["dead-bug"]]);
});

test("האימון הבא", () => {
  const { plan } = buildPlan(person({ days: [0, 3], workoutTypes: ["gym", "yoga"], gymDays: 1 }), some); // 2027-01-10 יום ראשון
  assert.deepEqual([comingUp(plan, [], [], TODAY)[0].sessionId, comingUp(plan, [], [], TODAY)[0].in], ["full-a", 0]);
  assert.equal(comingUp(plan, [], [{ date: TODAY, status: "done", sessionId: "full-a" }], TODAY)[0].type, "yoga");
  assert.equal(comingUp({ sessions: [], activities: [] }, [], [], TODAY)[0], undefined);
});

test("טיימר המנוחה: לפי שעת הסיום (WRK-12)", () => {
  const rest = startRest({ workoutId: "w", exerciseId: "plank", set: 0, sec: 90 }, 1000);
  assert.deepEqual([secondsLeft(rest, 1000), secondsLeft(rest, 46_000), secondsLeft(rest, 500_000)], [90, 45, 0]);
  assert.deepEqual([partLeft(rest, 1000), partLeft(rest, 46_000), partLeft(rest, 91_000)], [1, 0.5, 0]);
  assert.equal(secondsLeft(addTime(rest, 46_000), 46_000), 60); assert.equal(secondsLeft(addTime(rest, 200_000), 200_000), 15);
  assert.deepEqual([clock(84), clock(5), clock(0)], ["1:24", "0:05", "0:00"]);
});
test("מנוחה: לא אחרי הסט האחרון של התרגיל האחרון, ולא כשאין זמן בתוכנית (WRK-12)", () => {
  const e = (exerciseId, done, more = {}) => ({ exerciseId, sets: Array(done).fill({}), target: { sets: 3, reps: 8, restSec: 90 }, ...more }), w = (...exercises) => ({ status: "in_progress", exercises });
  assert.equal(needsRest(w(e("a", 3), e("b", 0)), "a"), true);
  assert.equal(needsRest(w(e("a", 0), e("b", 2)), "b"), true);
  assert.equal(needsRest(w(e("a", 0), e("b", 3)), "b"), false);
  assert.equal(needsRest(w(e("a", 3), e("b", 3)), "a"), false); // הכול בוצע, לא לפי הסדר
  assert.equal(needsRest(w(e("a", 3), e("b", 1, { replacedBy: "c" })), "a"), false);
  assert.equal(needsRest(w(e("a", 1, { target: { sets: 3, reps: 8 } }), e("b", 0)), "a"), false);
  assert.equal(needsRest({ ...w(e("a", 1), e("b", 0)), status: "done" }, "a"), false);
});
test("ימי השבוע והאימונים הבאים", () => {
  const plan = { sessions: [{ sessionId: "a", weekday: 0 }, { sessionId: "b", weekday: 3 }], activities: [{ type: "yoga", weekday: 5 }] };
  const days = weekDays(plan, [{ date: "2026-12-27", status: "done", sessionId: "a" }], "2026-12-28");
  assert.deepEqual([days[0].date, days[6].date], ["2026-12-27", "2027-01-02"]);
  assert.deepEqual(days.map((d) => d.state), ["done", "", "", "planned", "", "planned", ""]);
  assert.equal(weekDays(plan, [], "2026-12-28")[0].state, ""); // עבר בלי רישום לא מסומן כפספוס
  assert.deepEqual(comingUp(plan, [], [], "2026-12-28").map((x) => x.in), [2, 4, 6]);
});
test("ציוד ומיקוד נגזרים מהתרגילים, ובלי ניחוש", () => {
  const of = (...ids) => ids.map((exerciseId) => ({ exerciseId }));
  assert.deepEqual([equipment(of("goblet-squat", "hip-thrust", "leg-curl")), focusOf(of("goblet-squat", "dead-bug"))], ["משקולות, מוט, מכונות", "רגליים וישבן"]);
  assert.deepEqual([equipment(of("plank")), focusOf(of("plank")), focusOf(of("bench-press", "seated-row"))], ["בלי ציוד", "בטן", "חזה, גב"]);
  assert.deepEqual([equipment(of("squat")), focusOf(of("goblet-squat", "squat"))], [null, null]);
});
