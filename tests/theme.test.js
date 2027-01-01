// העיצוב מוגדר במקום אחד, והניגודיות עומדת ב-WCAG AA גם אחרי שינוי צבע (UX-10).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";

const read = (path) => readFileSync(path, "utf8");
const tokens = Object.fromEntries([...read("app/theme.css").matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6});/g)].map((m) => [m[1], m[2]]));
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (rgb) => rgb.map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const between = (a, b) => contrast(channels(tokens[a]), channels(tokens[b]));

test("צבעים וגופנים מוגדרים רק ב-theme.css", () => {
  const files = ["app/index.html", "app/credits.html", "app/avatar/index.html", "app/avatar/page.css", "app/avatar/page.js", "app/avatar/viewer.js", "tools/ui/ui.css", ...readdirSync("app").filter((f) => f.endsWith(".js")).map((f) => `app/${f}`),
    ...["ui", "account", "onboarding", "screens", "workouts", "nutrition", "chat", "progress"].flatMap((dir) => readdirSync(`app/${dir}`).filter((f) => f.endsWith(".js")).map((f) => `app/${dir}/${f}`))];
  for (const file of files) {
    const found = read(file).match(/#[0-9a-f]{3,8}(?=["';,\s)])|\brgba?\(|\bhsla?\(|\boklch\(|font-family|font:\s/gi);
    assert.equal(found, null, `${file}: ${found}`);
  }
});

// בכל מעבר צבע נבדקים שני הקצוות
const PAPER = ["bg", "surface", "field", "pink-from", "pink-to", "lilac-from", "lilac-to", "week-from", "week-to", "note", "done"];
const SHEETS = ["details-1", "details-2", "details-3", "exercise-1", "exercise-2", "exercise-3", "lia-card-1", "lia-card-2", "nitzan-card-1", "nitzan-card-2", "rose-from", "rose-to"];
const DARK = ["fill-from", "fill-to", "fill-soft", "lia-1", "lia-2", "lia-3", "nitzan-1", "nitzan-2", "nitzan-3"];
const WATER = ["water-card-from", "water-card-to", "water-back", "water-from", "water-to"];
const check = (pairs, least) => { for (const [mark, under] of pairs) assert.ok(between(mark, under) >= least, `${mark} על ${under}: ${between(mark, under).toFixed(2)}`); };

test("ניגודיות של טקסט: 4.5 לפחות", () => {
  check([
    ...[...PAPER, ...SHEETS].flatMap((under) => [["text", under], ["text-muted", under]]),
    ...PAPER.map((under) => ["action", under]), ...DARK.map((under) => ["on-dark", under]),
    ["on-light", "light-from"], ["on-light", "light-to"], ["on-light", "surface"], ["text", "studio"],
    ...["bg", "surface", "field", "pink-from", "pink-to"].map((under) => ["error", under]),
    ...WATER.map((under) => ["on-water", under]), ["on-water", "field"], ["on-off", "off"],
    ...["chart-from", "chart-to"].flatMap((under) => [["text", under], ["chart-muted", under]]), ["on-dark", "chart-line"],
    ...["thumb-peach-1", "thumb-peach-2"].flatMap((under) => ["text", "text-muted", "error"].map((mark) => [mark, under])),
  ], 4.5);
});

test("ניגודיות של מסגרות וסימנים: 3 לפחות", () => {
  check([
    ...["bg", "surface", "field", "pink-from", "pink-to", "lilac-from", "rose-from"].map((under) => ["outline", under]),
    ...["bg", "surface", "done", "pink-from", "week-from", "ring-track"].map((under) => ["action", under]),
    ["ring-dark", "fill-from"], ["ring-dark", "fill-to"], ["ring-dark", "ring-dark-track"], ["on-dark", "action"], ["text", "bg"], ["text", "done"],
    ["drop-edge", "water-card-from"], ["drop-edge", "water-card-to"], ["drop-edge", "water-from"],
    ["chart-line", "chart-from"], ["chart-line", "chart-to"], ["chart-muted", "chart-to"],
    ["action", "thumb-peach-1"], ["action", "thumb-peach-2"], ["chart-line", "thumb-peach-1"], ["chart-line", "thumb-peach-2"],
  ], 3);
});

test("הקבצים שנוצרים מהעיצוב מעודכנים", () => {
  execFileSync(process.execPath, ["tools/ui/build.mjs", "--check"], { stdio: "pipe" });
});

test("אייקון maskable: שום דבר לא נחתך", async () => {
  // Android מבטיח עיגול שרדיוסו 40% מהרוחב. הסימן בהיר, והרקע תמיד כהה ממנו
  const { data, info } = await sharp("app/ui/brand/icon-maskable-512.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  let far = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 3] > 175) far = Math.max(far, Math.hypot(x - 255.5, y - 255.5));
  assert.ok(far > 100 && far <= 0.4 * info.width, `המרחק הגדול ביותר מהמרכז: ${far.toFixed(0)}`);
});
