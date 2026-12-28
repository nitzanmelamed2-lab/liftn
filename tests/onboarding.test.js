// ההיגיון של השאלון (ONB-01 עד ONB-11), בלי מסך.
import assert from "node:assert/strict";
import { checkGoal } from "../app/avatar/body.js";
import { MUSCLE_STEPS, TONE_STEPS, stepBody, suggestWeight } from "../app/onboarding/body-steps.js";
import { test } from "node:test";
import { allowedStep, canTargetFat, compositionProblem, estimates, forStorage, goalConflict, goalOptions, keepRange, stepsFor, targetProblem, toDraft, toRecords, avatarBodies, canUseSteps, stepIssue } from "../app/onboarding/flow.js";
import { loginError, resetError, signupError } from "../app/account/errors.js";

const DRAFT = {
  age: 30, acceptedDemo: true, ageFromSignup: true, nickname: "נועה", address: "f", noTargets: false, heightCm: 165, weightKg: 65, sex: "f",
  goals: ["loss"], targetWeightKg: 60, days: [0, 2], workoutTypes: ["gym"], gymDays: 2, gymFocus: "both", pauseLoadChanges: false, coach: "lia",
};

test("הצעדים לפי התשובות", () => {
  assert.deepEqual(stepsFor(DRAFT), ["name", "safety", "body", "composition", "goal", "target", "schedule", "types", "gym", "pain", "coach"]);
  assert.deepEqual(stepsFor({ ...DRAFT, noTargets: true, workoutTypes: ["yoga"] }), ["name", "safety", "body", "goal", "schedule", "types", "pain", "coach"]);
  assert.equal(stepsFor({ ...DRAFT, ageFromSignup: undefined })[0], "age");
  assert.ok(!stepsFor({ ...DRAFT, heightCm: undefined }).includes("target"));
});

test("אי אפשר לדלג על גיל, בטיחות וכאב, גם לא דרך הכתובת", () => {
  assert.equal(allowedStep({}, "coach"), "age");
  assert.equal(allowedStep({ ageFromSignup: true }, undefined), "name");
  assert.equal(allowedStep({ ageFromSignup: true }, "goal"), "safety");
  assert.equal(allowedStep({ ...DRAFT, pauseLoadChanges: undefined }, "coach"), "pain");
  assert.equal(allowedStep({ ...DRAFT, noTargets: true }, "target"), "name");
  assert.equal(allowedStep(DRAFT, "coach"), "coach");
});

test("ללא יעדים: רק כוח והתמדה, ולא נשמר שום נתון משקל (SAF-02)", () => {
  assert.deepEqual(goalOptions({ noTargets: true }).map(([key]) => key), ["strength", "habit"]);
  assert.equal(goalOptions({ noTargets: false }).length, 5);
  const saved = toRecords({ ...DRAFT, noTargets: true, fatPercent: 30, muscleKg: 20, targetFatPercent: 25 });
  assert.equal(saved.goal, null);
  assert.equal(saved.weightKg, undefined);
  for (const key of ["goal", "goals", "sex", "fatPercent", "muscleKg", "weightKg"]) assert.ok(!(key in saved.profile), key);
  assert.deepEqual(toRecords({ ...DRAFT, noTargets: true, goals: ["loss", "strength", "habit"] }).profile.goals, ["strength", "habit"]);
});

test("מה נשמר: בלי שדות ריקים ובלי שאריות מחדר הכושר", () => {
  const { profile, goal, weightKg } = toRecords({ ...DRAFT, workoutTypes: ["yoga"], nickname: undefined });
  for (const key of ["gymDays", "gymFocus", "nickname", "targetWeightKg", "ageFromSignup"]) assert.ok(!(key in profile), key);
  assert.deepEqual([goal, weightKg], [{ weightKg: 60 }, 65]);
  assert.deepEqual(toRecords({ ...DRAFT, workoutTypes: [] }).profile.workoutTypes, undefined);
  // עדכון של פרופיל קיים בלי שינוי שומר בדיוק אותו דבר
  const first = toRecords(DRAFT);
  assert.deepEqual(toRecords(toDraft(first.profile, first.goal, first.weightKg)), first);
});

test("יעד לא בריא נחסם (SAF-01, AVA-05)", () => {
  assert.equal(targetProblem(DRAFT), null);
  assert.equal(targetProblem({ ...DRAFT, targetWeightKg: 50 }), "low-bmi");
  assert.equal(targetProblem({ ...DRAFT, targetFatPercent: 15 }), "low-fat");
  assert.equal(targetProblem({ ...DRAFT, targetFatPercent: 60, targetMuscleKg: 40 }), "contradiction");
  for (const sex of ["m", undefined]) {
    assert.equal(canTargetFat({ sex }), false);
    assert.equal(targetProblem({ ...DRAFT, sex, targetWeightKg: 50 }), "low-bmi");
    // יעד שומן שהוזן לפני שהמין השתנה לא נשמר
    assert.deepEqual(toRecords({ ...DRAFT, sex, targetFatPercent: 25 }).goal, { weightKg: 60 });
  }
});

test("הערכות מחושבות רק כשיש ממה, ולא נשמרות", () => {
  assert.deepEqual(estimates({ age: 30, sex: "f", heightCm: 165, weightKg: 65 }), { fat: 30, muscle: 23 });
  assert.deepEqual(estimates({ age: 30, heightCm: 165, weightKg: 65 }), { fat: undefined, muscle: undefined });
  assert.ok(!("fatPercent" in toRecords(DRAFT).profile));
  assert.equal(compositionProblem({ weightKg: 60, fatPercent: 60, muscleKg: 30 }), "contradiction");
  assert.equal(compositionProblem({ weightKg: 60, fatPercent: 30 }), null);
  const lean = { weightKg: 90, fatPercent: 10, heightCm: 165 };
  assert.equal(compositionProblem({ ...lean, sex: "f" }), "contradiction");
  assert.equal(compositionProblem({ ...lean, sex: "m" }), null);
});

test("תשובות על בריאות לא נכתבות בדפדפן", () => {
  const stored = forStorage({ ...DRAFT, noTargets: true, pauseLoadChanges: true });
  assert.ok(!("noTargets" in stored) && !("pauseLoadChanges" in stored));
  assert.equal(stored.nickname, "נועה");
});

test("הודעות השגיאה לא חושפות אם אימייל רשום", () => {
  const same = (message, codes) => assert.equal(new Set(codes.map((code) => message({ code: `auth/${code}` }))).size, 1);
  same(loginError, ["user-not-found", "wrong-password", "invalid-credential", "user-disabled", "invalid-email"]);
  same(signupError, ["email-already-in-use", "invalid-email", "operation-not-allowed", "internal-error"]);
  assert.equal(resetError({ code: "auth/user-not-found" }), null);
});

test("הדמויות: מתי הן מופיעות, ומה מוערך (ONB-06, SAF-02)", () => {
  const d = { age: 30, sex: "f", heightCm: 165, weightKg: 68 };
  assert.deepEqual(avatarBodies({ ...d, targetWeightKg: 60, noTargets: true }), { none: "no-targets" });
  assert.equal(avatarBodies({ ...d, sex: "m" }).none, "male");
  assert.equal(avatarBodies({ ...d, sex: undefined }).none, "details");
  assert.equal(avatarBodies({ ...d, weightKg: undefined }).none, "details");
  // בלי משקל יעד אין מטרה, גם אם הוזן אחוז שומן
  assert.equal(avatarBodies({ ...d, targetFatPercent: 25 }).goal, undefined);
  const { today, goal, issue, none } = avatarBodies({ ...d, targetWeightKg: 60 });
  assert.deepEqual([none, issue, today.fat, goal.fat, goal.weight, goal.height], [undefined, null, 31, 27, 60, 165]);
  assert.deepEqual(goal.guess, ["fat", "muscle"]);
  assert.deepEqual(avatarBodies({ ...d, targetWeightKg: 60, targetFatPercent: 24, targetMuscleKg: 23 }).goal, { height: 165, weight: 60, fat: 24, muscle: 23, guess: [] });
  // הערכה אף פעם לא יורדת מתחת לגבול של AVA-05
  assert.equal(avatarBodies({ ...d, fatPercent: 18, targetWeightKg: 52 }).goal.fat, 21);
  assert.equal(avatarBodies({ ...d, targetWeightKg: 50 }).issue, "low-bmi");
  assert.equal(avatarBodies({ ...d, targetWeightKg: 60, targetFatPercent: 20 }).issue, "low-fat");
  // מי ששרירית היום נשארת שרירית באותה מידה
  const strong = avatarBodies({ ...d, fatPercent: 25, muscleKg: 30, targetWeightKg: 68 });
  assert.ok(Math.abs(strong.goal.muscle - 30) < .01);
});

test("חשבון ישן עם goal אחד נטען כרשימה, בלי לאבד נתונים (ONB-05)", () => {
  const { goals, ...rest } = toRecords(DRAFT).profile;
  const draft = toDraft({ ...rest, goal: "loss" }, { weightKg: 60 }, 65);
  assert.deepEqual(draft.goals, ["loss"]);
  assert.ok(!("goal" in draft));
  assert.deepEqual(toRecords(draft), toRecords(DRAFT)); // כל השאר נשאר, ונשמר בשדה החדש
  assert.ok(!("goals" in toDraft(rest, null, 65)));     // לא נבחרה מטרה
});

test("משקל היעד לא סותר את מטרת המשקל (ONB-05, ONB-06)", () => {
  const check = (goals, targetWeightKg, weightKg = 65) => goalConflict({ goals, weightKg, targetWeightKg });
  for (const [goals, target, expected] of [
    [["loss"], 64.9, null], [["loss"], 65, "not-loss"], [["loss", "strength"], 70, "not-loss"],
    [["gain"], 65.1, null], [["gain"], 65, "not-gain"], [["habit", "gain"], 60, "not-gain"],
    [["keep"], 65, null], [["keep"], 63.1, null], [["keep"], 66.9, null], [["keep"], 63, "not-keep"], [["keep"], 67, "not-keep"],
    [["strength", "habit"], 80, null], [undefined, 80, null], [["loss"], undefined, null],
  ]) assert.equal(check(goals, target), expected, `${goals} ${target}`);
  assert.equal(goalConflict({ goals: ["loss"], targetWeightKg: 80 }), null); // בלי משקל נוכחי
  assert.deepEqual([keepRange(65), keepRange(100)], [[63.1, 66.9], [97, 103]]);
  // קודם הבריאות: יעד נמוך מדי נחסם כ-low-bmi
  assert.equal(targetProblem({ ...DRAFT, goals: ["gain"], targetWeightKg: 45 }), "low-bmi");
  assert.equal(targetProblem({ ...DRAFT, targetWeightKg: 70 }), "not-loss");
});

// ---- ONB-06: המחוונים ----
const TODAY = { height: 165, weight: 72, fat: 33 };
const STEPS_DRAFT = { ...DRAFT, sex: "f", heightCm: 165, weightKg: 72, fatPercent: 33, muscleKg: undefined, goals: [], targetWeightKg: 72, targetFatPercent: undefined, targetMuscleKg: undefined };

test("כל צעד שריר מוסיף שריר ומוריד אחוז שומן, וכל צעד חיטוב מוריד אחוז שומן", () => {
  const muscles = MUSCLE_STEPS.map((_, i) => stepBody(TODAY, 72, i, 0)), tones = TONE_STEPS.map((_, i) => stepBody(TODAY, 72, 0, i));
  for (const row of [muscles, tones]) row.slice(1).forEach((body, i) => assert.ok(!body.problem && body.fat < row[i].fat - 2 && body.muscle > row[i].muscle + 1, JSON.stringify(row)));
});

test("צעד זמין אף פעם לא יוצא מהגבולות של AVA-05, ונשמר רק כשהוא זמין", () => {
  let ok = 0, blocked = 0;
  for (const heightCm of [150, 165, 180]) for (let kg = 45; kg <= 130; kg += 5) for (const change of [.75, .9, 1, 1.08]) for (const muscleStep of [0, 1, 2, 3]) for (const toneStep of [0, 1, 2]) {
    if (!muscleStep && !toneStep) continue;
    const d = { ...STEPS_DRAFT, heightCm, weightKg: kg, fatPercent: undefined, age: 30, targetWeightKg: Math.round(kg * change), muscleStep, toneStep };
    const { goal } = toRecords(d), issue = targetProblem(d);
    if (issue === "steps") { blocked++; assert.ok(goal.fatPercent === undefined && goal.muscleKg === undefined); continue; }
    if (issue || goal.fatPercent === undefined) continue;          // משקל לא בריא, או שאין הערכת שומן
    ok++; assert.equal(checkGoal({ height: heightCm, weight: goal.weightKg, fat: goal.fatPercent, muscle: goal.muscleKg }), null, JSON.stringify(goal));
  }
  assert.ok(ok > 200 && blocked > 200, `${ok} ${blocked}`);
});

test("הרבה יותר שריר עם ירידה גדולה לא אפשרי, ומשקל היעד המוצע כן, ומתאים למטרה", () => {
  const d = { ...STEPS_DRAFT, weightKg: 100, fatPercent: 46, targetWeightKg: 80, goals: ["loss"], muscleStep: 3, toneStep: 0 };
  const issue = stepIssue(d);
  assert.equal(issue.problem, "loss");
  assert.ok(issue.weight > 80 && issue.weight < 100, String(issue.weight));
  assert.equal(targetProblem({ ...d, targetWeightKg: issue.weight }), null);
  assert.equal(d.targetWeightKg, 80);
  // כשאין משקל קרוב שמתאים, לא מציעים כלום
  assert.equal(suggestWeight({ height: 165, weight: 55, fat: 23 }, 55, 3, 2), null);
});

test("המחוונים נשמרים כמספרים, חוזרים למחוונים, ומספרים שהוזנו נשארים מספרים", () => {
  const { profile, goal } = toRecords({ ...STEPS_DRAFT, muscleStep: 2, toneStep: 1 });
  assert.deepEqual(Object.keys(goal), ["weightKg", "fatPercent", "muscleKg"]);
  const back = toDraft(profile, goal, 72);
  assert.deepEqual([back.muscleStep, back.toneStep, back.targetFatPercent], [2, 1, undefined]);
  assert.deepEqual(toRecords(back).goal, goal);
  for (const own of [{ weightKg: 70, fatPercent: 28, muscleKg: 27 }, { weightKg: 70, fatPercent: 28 }]) {
    const draft = toDraft(profile, own, 72);
    assert.equal(draft.muscleStep, undefined); assert.deepEqual(toRecords(draft).goal, own);
  }
  // "כמו היום" בשני המחוונים: נשמר רק משקל
  assert.deepEqual(toRecords({ ...STEPS_DRAFT, muscleStep: 0, toneStep: 0, targetFatPercent: 25 }).goal, { weightKg: 72 });
});

test("מין זכר ותשובת בטיחות חיובית: אין מחוונים, ומה שנשאר בטיוטה לא משפיע", () => {
  const steps = { ...STEPS_DRAFT, muscleStep: 2, toneStep: 1 };
  assert.ok(canUseSteps(steps) && !canUseSteps({ ...steps, sex: "m" }) && !canUseSteps({ ...steps, noTargets: true }));
  assert.deepEqual(toRecords({ ...steps, sex: "m" }).goal, { weightKg: 72 });
  assert.equal(toRecords({ ...steps, noTargets: true }).goal, null);
});

test("הדמות משתנה גם לפני שהוזן משקל יעד, לפי המשקל של היום", () => {
  const { goal } = avatarBodies({ ...STEPS_DRAFT, targetWeightKg: undefined, muscleStep: 1, toneStep: 0 });
  assert.deepEqual([goal.weight, goal.guess], [72, ["weight", "fat", "muscle"]]);
});
