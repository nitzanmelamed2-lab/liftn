// בדיקת 94 סרטוני האימון ו-24 ההדגמות מול YouTube oEmbed (WRK-06, WRK-11). בלי מפתחות, ובלי לשנות את הרשימה: מה שנכשל מופיע בדוח.
import { appendFileSync } from "node:fs";
import { DEMOS } from "../../app/workouts/demos.js";
import { EXERCISES } from "../../app/workouts/exercises.js";
import { VIDEOS, watchUrl } from "../../app/workouts/videos.js";

export const ALL = [...VIDEOS, ...Object.entries(DEMOS).map(([id, demo]) => ({ ...demo, title: `הדגמה: ${EXERCISES[id].name}` }))];

const AT_ONCE = 6, TRIES = 3, TIMEOUT_MS = 15000;
const clean = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export const RESULTS = {
  ok: "תקין", missing: "לא קיים", blocked: "פרטי, או חסום להטמעה", channel: "שם הערוץ שונה", title: "השם המקורי השתנה", unchecked: "לא נבדק",
};

export async function checkVideo(video, { fetch: get = fetch, pause = wait } = {}) {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(video.youtubeId))}`;
  let reason = "";
  for (let turn = 1; turn <= TRIES; turn++) {
    try {
      const response = await get(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if ([400, 404].includes(response.status)) return { result: "missing", note: `קוד ${response.status}` };
      if ([401, 403].includes(response.status)) return { result: "blocked", note: `קוד ${response.status}` };
      if (response.ok) {
        const { author_name: channel, title, html } = await response.json();
        if (!String(html).includes(`/embed/${video.youtubeId}`)) return { result: "blocked", note: "אין קוד להטמעה" };
        if (clean(channel) !== clean(video.channel)) return { result: "channel", note: `ב-YouTube: ${clean(channel)}` };
        if (clean(title) !== clean(video.original)) return { result: "title", note: `ב-YouTube: ${clean(title)}` };
        return { result: "ok", note: "" };
      }
      reason = `קוד ${response.status}`;
    } catch (error) { reason = error.name === "TimeoutError" ? "אין תשובה" : "תקלת רשת"; }
    if (turn < TRIES) await pause(turn * 2000);
  }
  return { result: "unchecked", note: reason };
}

export async function checkAll(videos, options) {
  const found = [], queue = videos.entries();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (const [i, video] of queue) found[i] = { video, ...(await checkVideo(video, options)) }; }));
  return found;
}

// טקסט מ-YouTube נכנס לטבלה. בלי תווים שמשנים את מבנה הדוח
const cell = (text) => clean(text).replace(/[\\`*_[\]<>|#&@]/g, (c) => `&#${c.codePointAt(0)};`);
export function report(found) {
  const bad = found.filter(({ result }) => result !== "ok");
  const lines = ["# בדיקת הסרטונים", "", `נבדקו ${found.length}. תקינים: ${found.length - bad.length}. לטיפול: ${bad.length}.`, ""];
  if (bad.length) lines.push("הרשימה לא השתנתה. ליה וניצן מחליטות מה לעשות עם כל סרטון.", "", "| סרטון | ערוץ | תוצאה | פרטים | קישור |", "|---|---|---|---|---|",
    ...bad.map(({ video, result, note }) => `| ${cell(video.title)} | ${cell(video.channel)} | ${RESULTS[result]} | ${cell(note)} | ${watchUrl(video.youtubeId)} |`));
  return `${lines.join("\n")}\n`;
}

if (import.meta.main ?? process.argv[1] === new URL(import.meta.url).pathname) {
  const found = await checkAll(ALL), text = report(found);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (found.some(({ result }) => result !== "ok")) process.exitCode = 1; // הריצה אדומה, כדי שיראו שיש מה לבדוק
}
