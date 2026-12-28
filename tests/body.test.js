import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { MeshoptDecoder } from "../app/vendor/three.js";
import { stepBody } from "../app/onboarding/body-steps.js";
import { MIN_BMI, MIN_GOAL_FAT, MUSCLE_PART, bmi, minWeight, bmiAt, checkGoal, checkToday, contradicts, estimateMuscle, maxLean, minFat, shapeFor } from "../app/avatar/body.js";

const file = gunzipSync(readFileSync(new URL("../app/avatar/model/body.glbz", import.meta.url)));
const grid = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12))).scenes[0].extras.bmi;
const person = (b, o = {}) => ({ height: 165, weight: b * 1.65 ** 2, fat: 28, muscle: null, ...o });

test("AVA-05: היום לא נחסם בגלל משקל או שומן", () => {
  for (const b of [14, 17, 18.4]) assert.equal(checkToday(person(b)), null);
  for (const b of [30, 40, 50, 60, 75]) assert.equal(checkToday(person(b, { fat: 55 })), null, `${b}`);
  assert.equal(checkToday(person(22, { fat: 9 })), null);
});

test("AVA-05: המטרה נחסמת מתחת ל-BMI 18, גם בגלל הגובה", () => {
  assert.deepEqual([MIN_BMI, MIN_GOAL_FAT], [18, 18]);
  assert.equal(checkGoal(person(17.9)), "low-bmi");
  assert.equal(checkGoal(person(18.0001)), null);
  // המשקל שכתוב בהסבר הוא באמת הנמוך ביותר שמתקבל
  for (let height = 140; height <= 200; height++) for (const [less, expected] of [[0, null], [.1, "low-bmi"]]) assert.equal(checkGoal({ height, weight: Math.round(10 * (minWeight(height) - less)) / 10, fat: 25, muscle: null }), expected, `${height}`);
  assert.equal(checkGoal({ height: 160, weight: 50, fat: 25, muscle: null }), null);
  assert.equal(checkGoal({ height: 170, weight: 50, fat: 25, muscle: null }), "low-bmi");
});

test("AVA-05: מי שכבר מתחת לגבול יכולה לשמור או לעלות, ורק ירידה נוספת נחסמת", () => {
  const today = { height: 172, weight: 50, fat: 15 }, goal = (o) => checkGoal({ ...today, muscle: null, ...o }, today);   // BMI 16.9
  for (const o of [{}, { weight: 50.1 }, { fat: 15.1 }, { weight: 52, fat: 17 }, { weight: 56, fat: 20 }]) assert.equal(goal(o), null, JSON.stringify(o));
  assert.equal(goal({ weight: 49.9 }), "low-bmi"); assert.equal(goal({ fat: 14.9 }), "low-fat");
  assert.deepEqual([minWeight(172, today), minFat(today)], [50, 15]);
  // מעל הגבולות, או כשלא ידוע מה היום: הגבולות הרגילים
  for (const known of [undefined, {}, { weight: 60, fat: 25 }]) {
    assert.deepEqual([minWeight(172, known), minFat(known)], [53.3, 18]);
    assert.equal(checkGoal({ ...today, fat: 25, muscle: null }, known), "low-bmi"); assert.equal(checkGoal({ ...today, weight: 56, muscle: null }, known), "low-fat");
  }
});

test("AVA-05: אחוז שומן נמוך נחסם רק במטרה, גם כשה-BMI תקין", () => {
  assert.equal(checkGoal(person(22, { fat: MIN_GOAL_FAT - 1 })), "low-fat");
  assert.equal(checkGoal(person(22, { fat: MIN_GOAL_FAT })), null);
});

test("מספרים שסותרים מתמטית מזוהים בשתי הדמויות", () => {
  const v = { height: 165, weight: 60, fat: 40, muscle: 37 };
  assert.equal(checkToday(v), "contradiction");
  assert.equal(checkGoal(v), "contradiction");
  assert.equal(contradicts({ ...v, muscle: 18 }), false);
});

test("ONB-04: בלי מסת שריר יש הערכה, והיא אף פעם לא סותרת", () => {
  for (const fat of [8, 30, 55]) { const v = person(24, { fat }); assert.equal(contradicts({ ...v, muscle: estimateMuscle(v) }), false); }
});

test("AVA-05: שילוב שלא קיים אצל בני אדם מזוהה, ושילוב אפשרי לא", () => {
  const bad = [[170, 105, 8, null], [160, 69, 19, 15], [160, 69, 19, 50], [165, 100, 20, null]];
  const fine = [[170, 105, 36, null], [170, 105, 45, 26], [160, 69, 19, 28], [165, 60, 12, 30], [175, 85, 22, 38], [168, 47, 14, 19], [160, 130, 52, null]];
  const v = ([height, weight, fat, muscle]) => ({ height, weight, fat, muscle });
  for (const x of bad) for (const f of [checkToday, checkGoal]) assert.ok(f(v(x)), `${x}`);
  for (const x of bad) assert.equal(checkToday(v(x)), "contradiction", `${x}`);
  for (const x of fine) assert.equal(checkToday(v(x)), null, `${x}`);
});

// כל הבדיקות הבאות עוברות על שילובים אפשריים בלבד, ב-BMI של 19 עד 33
const BMIS = Array.from({ length: 15 }, (_, i) => 19 + i);
const possible = (v) => !contradicts(v);
// ידוע: בגוף שרירי בצורה קיצונית (muscle מעל 1.1) הדמות כמעט בתקרה, ולא רואים שם הבדל. בודקים שם רק כיוון. PROCESS.md, שלב 0 חלק 8
const least = (s) => (s.muscle > 1.1 ? 0 : s.muscle > .93 ? .015 : .03);
const change = (a, b) => Math.hypot(a.muscle - b.muscle, a.fat - b.fat);
const looks = (a, b) => Math.hypot(a.strong - b.strong, a.trim - b.trim);   // 1 = כל הצורה. 0.55 הוא כ-1.5 ס"מ בנקודה שזזה הכי הרבה, ורק בגוף עם מעט מאוד שריר

test("AVA-02: בכל משקל, כל 5% שומן משנים את הדמות בכיוון הנכון", () => {
  for (const b of BMIS) for (let fat = 8; fat <= 50; fat++) {
    const v = person(b, { fat }), w = { ...v, fat: fat + 5 };
    if (!possible(v)) continue;
    const s = shapeFor(v, grid), t = shapeFor(w, grid);
    assert.ok(t.muscle < s.muscle && t.tone <= s.tone, `כיוון ${b} ${fat}`);
    assert.ok(change(s, t) > least(s), `אין הבדל ${b} ${fat} ${change(s, t)}`);
  }
});

test("AVA-02: בכל משקל, כל 2 ק\"ג שריר משנים את הדמות בכיוון הנכון", () => {
  for (const b of BMIS) for (let fat = 15; fat <= 50; fat += 5) for (let muscle = 10; muscle < 58; muscle++) {
    const v = person(b, { fat, muscle }), w = { ...v, muscle: muscle + 2 };
    if (!possible(v) || !possible(w)) continue;
    const s = shapeFor(v, grid), t = shapeFor(w, grid);
    assert.ok(t.muscle > s.muscle && t.tone >= s.tone, `כיוון ${b} ${fat} ${muscle}`);
    assert.ok(Math.hypot(change(s, t), looks(s, t)) > least(s), `אין הבדל ${b} ${fat} ${muscle} ${change(s, t)}`);
  }
});

test("AVA-02: צעד אחד של מחוון לא מקפיץ את הדמות", () => {
  for (const b of BMIS) for (let fat = 8; fat <= 54; fat++) {
    const v = person(b, { fat }), e = estimateMuscle(v), s = shapeFor(v, grid);
    for (const w of [{ ...v, fat: fat + 1 }, { ...v, muscle: e + .5 }, { ...v, weight: v.weight + .5 }]) {
      const t = shapeFor(w, grid);
      assert.ok(change(s, t) < .2 && looks(s, t) < .55, `${JSON.stringify(w)} ${change(s, t)} ${looks(s, t)}`);
    }
  }
});

test("AVA-02: הדוגמאות של ליה וניצן כבר לא נותנות אותה דמות", () => {
  const a = (fat) => shapeFor({ height: 170, weight: 105, fat, muscle: null }, grid);
  const b = (muscle) => shapeFor({ height: 160, weight: 69, fat: 19, muscle }, grid);
  assert.ok(change(a(8), a(36)) > .3 && a(8).muscle > a(36).muscle);
  assert.ok(change(b(15), b(50)) > .3 && b(50).muscle > b(15).muscle);
});

test("AVA-02: נפח הדמות נשאר קרוב למשקל", () => {
  let max = 0;
  for (const b of BMIS) for (let fat = 8; fat <= 55; fat++) {
    const v = person(b, { fat }); if (!possible(v)) continue;
    const s = shapeFor(v, grid); max = Math.max(max, Math.abs(bmiAt(grid, s.muscle, s.fat) / b - 1));
  }
  assert.ok(max < .11, `${max}`);
});

test("AVA-02: מבני הגוף שאושרו מתקבלים מהמספרים", () => {
  const near = (v, m) => { const s = shapeFor(v, grid); assert.ok(Math.abs(s.muscle - m) < .12, JSON.stringify(s)); };
  near(person(23.4, { fat: 28 }), .15);
  near(person(19.2, { fat: 20 }), .3);
  // ONB-06: מעט שומן בלי תוספת שריר הוא גוף חטוב, ולא זרועות גדולות. הגוף השרירי מתקבל כשיש גם יותר שריר
  const lean = person(21.3, { fat: 18.6 }), strong = { ...lean, muscle: estimateMuscle(lean) * 1.1 };
  near(lean, .4); near(strong, .88);
  assert.ok(shapeFor(lean, grid).trim > .6 && shapeFor(strong, grid).strong > .8);
});

test("AVA-02: מחוץ לטווח הדמות נשארת בקצה, והתנועה חלקה", () => {
  const big = shapeFor(person(50, { fat: 45 }), grid);
  assert.ok(big.fat > 1 && big.fat <= grid.fat[1]);
  let last;
  for (let w = 40; w <= 120; w += .5) {
    const s = shapeFor({ height: 165, weight: w, fat: 26, muscle: null }, grid);
    if (last) assert.ok(Math.abs(s.muscle - last.muscle) < .12 && Math.abs(s.fat - last.fat) < .12, `${w}`);
    last = s;
  }
});

test("AVA-02: יותר שריר באותו משקל נותן דמות שרירית יותר", () => {
  const v = person(21.3, { fat: 25 }), e = estimateMuscle(v);
  assert.ok(shapeFor({ ...v, muscle: e * 1.1 }, grid).muscle > shapeFor(v, grid).muscle);
  assert.ok(bmi(v) > 21);
});

test("ONB-06: שרירים ממלאים כתפיים וירכיים, חיטוב מצר מותן, והפנים והזרועות לא גדלים", async () => {
  await MeshoptDecoder.ready;
  const looks = gunzipSync(readFileSync(new URL("../app/avatar/model/looks.binz", import.meta.url))), from = 4 + looks.readUInt32LE(0), head = JSON.parse(looks.subarray(4, from));
  const len = file.readUInt32LE(12), G = JSON.parse(file.subarray(20, 20 + len)), info = G.scenes[0].extras;
  const x = G.bufferViews[G.accessors[G.meshes.find((m) => m.name === "body").primitives[0].attributes.POSITION].bufferView].extensions.EXT_meshopt_compression;
  const raw = new Uint8Array(x.count * x.byteStride), at = 28 + len + x.byteOffset; MeshoptDecoder.decodeGltfBuffer(raw, x.count, x.byteStride, file.subarray(at, at + x.byteLength), x.mode, x.filter);
  const p = new Float32Array(raw.buffer), move = (name) => { const at = from + head.meshes.body.looks[head.names.indexOf(name)].position; return (i) => looks.readInt16LE(at + i * 2) / 32767; };
  assert.equal(head.meshes.body.count, x.count); assert.equal(head.joints[0].length, info.bones.length * 3);
  // כמה הרוחב של אזור משתנה, במ"מ
  const wider = (name, where) => { const d = move(name), w = (add) => { let lo = 9, hi = -9; for (let i = 0; i < x.count; i++) if (where(p[i * 3], p[i * 3 + 1])) { const v = p[i * 3] + (add ? d(i * 3) : 0); lo = Math.min(lo, v); hi = Math.max(hi, v); } return (hi - lo) * 1000; }; return w(true) - w(false); };
  const waist = (a, y) => y > .18 && y < .22 && Math.abs(a) < .17, shoulders = (a, y) => y > .4 && y < .5, arm = (a, y) => a > .2 && y > .28 && y < .32;
  assert.ok(wider("strong", shoulders) > 5 && wider("strong", waist) <= 0);
  assert.ok(wider("trim", waist) < -20 && wider("trim", arm) <= .5 && wider("trim", shoulders) <= .5);
  for (const name of head.names) { const d = move(name); for (let i = 0; i < x.count; i++) if (p[i * 3 + 1] > .64) assert.equal(Math.abs(d(i * 3)) + Math.abs(d(i * 3 + 1)) + Math.abs(d(i * 3 + 2)), 0, name); }
});

test("ONB-06: כל צעד שונה מהקודם, והצעדים לא מתערבבים", () => {
  for (const [weight, fat] of [[60, 28], [60, 32], [72, 33], [72, 37], [85, 39]]) {
    const today = { height: 165, weight, fat }, shape = (m, t) => shapeFor(stepBody(today, weight, [0, 4.5, 8, 14][m], [0, 4, 8][t]), grid);
    for (let m = 1; m < 4; m++) assert.ok(shape(m, 0).strong - shape(m - 1, 0).strong > .18, `שרירים ${weight} ${m}`);
    for (let t = 1; t < 3; t++) {
      assert.ok(shape(0, t).trim - shape(0, t - 1).trim > .25, `חיטוב ${weight} ${t}`);
      assert.ok(shape(0, t).strong < .1 && shape(0, t).muscle < .5, `זרועות ${weight} ${t}`);
    }
  }
});

test("AVA-08: כל קישור ברשימת הרישיונות מופיע גם במסך הקרדיטים", () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8"), page = read("../app/credits.html");
  for (const [, url] of read("../app/avatar/LICENSES.md").matchAll(/\]\((https[^)]+)\)/g)) assert.ok(page.includes(url), url);
});
