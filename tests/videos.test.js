// WRK-06, WRK-11: הרשימה המאושרת, הכתובות, הסינון והבדיקה מול YouTube (בלי רשת).
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { CAUTIOUS, GROUPS, createFilter, matching, timeOf, ways } from "../app/workouts/video-filter.js";
import { DEMOS } from "../app/workouts/demos.js";
import { EXERCISES } from "../app/workouts/exercises.js";
import { VIDEOS, demoOf, demoUrl, imageUrl, playerUrl, videoOf, watchUrl } from "../app/workouts/videos.js";
import { ALL, checkAll, checkVideo, report } from "../tools/videos/check.mjs";

const APP = new URL("../app/", import.meta.url).pathname;
const VALUES = {
  type: ["פילאטיס", "יוגה", "כוח עם משקולות", "כוח בלי משקולות"], level: ["מתחילות", "כל הרמות", "בינוני", "מתקדם"],
  area: ["כל הגוף", "בטן וליבה", "פלג גוף עליון", "ישבן ורגליים", "גב", "ירכיים וגמישות"], language: ["אנגלית", "עברית", "בלי דיבור"],
};

test("94 סרטונים, בלי כפילויות, בלי שדה חסר ועם ערכים מוכרים בלבד", () => {
  assert.equal(VIDEOS.length, 94);
  assert.equal(new Set(VIDEOS.map((v) => v.youtubeId)).size, 94);
  for (const video of VIDEOS) {
    assert.deepEqual(Object.keys(video), ["youtubeId", "title", "original", "minutes", "type", "level", "area", "equipment", "language", "channel", "levelEstimated"]);
    assert.match(video.youtubeId, /^[\w-]{11}$/);
    for (const key of ["title", "original", "equipment", "channel"]) assert.ok(video[key].trim() === video[key] && video[key], `${video.youtubeId}: ${key}`);
    assert.ok(Number.isInteger(video.minutes) && video.minutes > 0, video.youtubeId);
    assert.equal(typeof video.levelEstimated, "boolean");
    for (const [key, allowed] of Object.entries(VALUES)) assert.ok(allowed.includes(video[key]), `${video.youtubeId}: ${key}`);
  }
});

test("כל כתובת נבנית רק ממזהה שברשימה", () => {
  for (const { youtubeId: id } of VIDEOS) {
    assert.equal(watchUrl(id), `https://www.youtube.com/watch?v=${id}`);
    assert.equal(new URL(playerUrl(id)).origin + new URL(playerUrl(id)).pathname, `https://www.youtube-nocookie.com/embed/${id}`);
    assert.equal(imageUrl(id), `https://i.ytimg.com/vi/${id}/mqdefault.jpg`);
  }
  for (const id of ["aaaaaaaaaaa", "", undefined, "__proto__", `${VIDEOS[0].youtubeId}?x=1`]) {
    assert.equal(videoOf(id), null);
    for (const build of [watchUrl, playerUrl, imageUrl]) assert.throws(() => build(id), /המאושרת/);
  }
});

test("הדגמות: סרטון אחד לכל אחד מ-24 התרגילים, בלופ ובלי קול, ומחוץ ל-94 סרטוני האימון (WRK-11)", () => {
  assert.deepEqual(Object.keys(DEMOS).sort(), Object.keys(EXERCISES).sort());
  assert.equal(new Set(Object.values(DEMOS).map((d) => d.youtubeId)).size, 24);
  for (const [exerciseId, video] of Object.entries(DEMOS)) {
    const id = video.youtubeId, url = new URL(demoUrl(exerciseId));
    assert.match(id, /^[\w-]{11}$/); assert.ok(video.channel && video.original); assert.equal(demoOf(exerciseId), video);
    assert.equal(url.origin + url.pathname, `https://www.youtube-nocookie.com/embed/${id}`);
    assert.deepEqual(Object.fromEntries(url.searchParams), { autoplay: "1", loop: "1", playlist: id, mute: "1", playsinline: "1", hl: "he" });
    assert.equal(watchUrl(id), `https://www.youtube.com/watch?v=${id}`);
    // לא ברשימה, לא בסינון, ובלי מסך או תמונה של סרטון אימון
    assert.equal(videoOf(id), null); for (const build of [playerUrl, imageUrl]) assert.throws(() => build(id), /המאושרת/);
  }
  for (const id of ["aaa", "", undefined, "__proto__", "constructor", DEMOS.plank.youtubeId]) { assert.equal(demoOf(id), null); assert.throws(() => demoUrl(id), /המאושרת/); }
});

test("אין קישור לסרטון או לתמונה במקום אחר באפליקציה, וכל הערוצים במקורות", async () => {
  for (const file of await readdir(APP, { recursive: true })) {
    if (!/\.(js|html|css)$/.test(file) || file.startsWith("vendor") || file === join("workouts", "videos.js")) continue;
    assert.doesNotMatch(await readFile(join(APP, file), "utf8"), /youtube\.com\/(watch|embed|shorts)|youtu\.be|youtube-nocookie\.com\/|ytimg\.com|iframe_api/, file);
  }
  const credits = await readFile(join(APP, "credits.html"), "utf8");
  const listed = [...credits.matchAll(/<bdi>([^<]+)<\/bdi><\/a>/g)].map((m) => m[1]);
  assert.deepEqual(new Set(listed), new Set(ALL.map((v) => v.channel)));
  assert.match(credits, /לא קשורים ל-LiftN/);
});

test("סינון: כמה ערכים בקבוצה, וכל הקבוצות יחד", () => {
  assert.equal(matching({}).length, 94);
  for (const [key, , , options] of GROUPS) assert.equal(options.reduce((sum, option) => sum + matching({ [key]: [option] }).length, 0), 94, key);
  assert.equal(matching({ type: ["יוגה", "פילאטיס"] }).length, 63);
  assert.ok(matching({ type: ["יוגה"], language: ["עברית"] }).every((v) => v.type === "יוגה" && v.language === "עברית"));
  assert.deepEqual([15, 16, 25, 26, 35, 36].map((minutes) => timeOf({ minutes })), ["עד 15 דקות", "16 עד 25 דקות", "16 עד 25 דקות", "26 עד 35 דקות", "26 עד 35 דקות", "36 דקות ומעלה"]);
});

test("אין תוצאות: מוצעות רק הסרות שמחזירות סרטונים", () => {
  const filter = { type: ["כוח עם משקולות"], language: ["עברית"] };
  assert.equal(matching(filter).length, 0);
  assert.deepEqual(ways(filter).map(({ key, count }) => [key, count]), [["type", 20], ["language", 12]]);
  assert.deepEqual(ways({ ...filter, equipment: ["טבעת פילאטיס"] }), []);
});

test("זהירות: מתחילות וכל הרמות, קודם רמה לפי הכותרת, ואפשר לשנות (SAF)", () => {
  const found = matching({ level: CAUTIOUS }, { careful: true }), first = found.findIndex((v) => v.levelEstimated);
  assert.equal(found.length, 53);
  assert.ok(first > 0 && found.slice(first).every((v) => v.levelEstimated));
  const state = createFilter();
  state.set("type", ["יוגה"]); state.care(true);
  assert.deepEqual(state.get(), { type: ["יוגה"], level: CAUTIOUS });
  state.set("level", ["מתקדם"]); state.care(true);
  assert.deepEqual(state.get().level, ["מתקדם"]); // שינוי ידני נשאר
  state.start("פילאטיס"); assert.deepEqual(state.get(), { type: ["פילאטיס"], level: CAUTIOUS });
  state.care(false); state.start("יוגה"); assert.deepEqual(state.get(), { type: ["יוגה"] });
  state.care(true); assert.deepEqual(state.get().level, CAUTIOUS); // דיווח חדש מפעיל שוב
});

test("בדיקת YouTube: כל תשובה מקבלת תוצאה, ותקלת רשת היא לא ״לא קיים״", async () => {
  const video = VIDEOS[0], pause = async () => {};
  const body = { author_name: ` ${video.channel}  `, title: video.original, html: `<iframe src="https://www.youtube.com/embed/${video.youtubeId}?feature=oembed">` };
  const run = async (...answers) => { let calls = 0; const got = await checkVideo(video, { pause, fetch: async () => { const a = answers[Math.min(calls++, answers.length - 1)]; if (a instanceof Error) throw a; return typeof a === "number" ? new Response("", { status: a }) : Response.json(a); } }); return [got.result, calls]; };
  assert.deepEqual(await run(body), ["ok", 1]);
  for (const [status, result] of [[400, "missing"], [404, "missing"], [401, "blocked"], [403, "blocked"]]) assert.deepEqual(await run(status), [result, 1]);
  for (const problem of [429, 500, new Error("רשת")]) assert.deepEqual(await run(problem), ["unchecked", 3]);
  assert.deepEqual(await run(503, body), ["ok", 2]);
  assert.deepEqual(await run({ ...body, author_name: "אחר" }), ["channel", 1]);
  assert.deepEqual(await run({ ...body, title: "אחר" }), ["title", 1]);
  assert.deepEqual(await run({ ...body, html: "" }), ["blocked", 1]);
});

test("הדוח: רק מה שדורש טיפול, וטקסט מ-YouTube לא שובר את הטבלה", async () => {
  const pause = async () => {}, all = await checkAll(ALL, { pause, fetch: async () => new Response("", { status: 404 }) });
  assert.deepEqual(all.map((x) => x.video), ALL); assert.equal(ALL.length, 118); assert.ok(ALL.every((v) => v.title));
  const text = report([{ video: VIDEOS[0], result: "ok", note: "" }, { video: VIDEOS[1], result: "title", note: "a | <b> [x](http://y)" }]);
  assert.match(text, /נבדקו 2\. תקינים: 1\. לטיפול: 1\./);
  assert.ok(!text.includes(VIDEOS[0].youtubeId) && text.includes(VIDEOS[1].youtubeId));
  assert.doesNotMatch(text, /<b>|\[x\]/);
  const check = await readFile(new URL("../.github/workflows/check-videos.yml", import.meta.url), "utf8");
  assert.match(check, /permissions:\n {2}contents: read\n/); assert.doesNotMatch(check, /secrets\.|: write|schedule|pull_request/);
});
