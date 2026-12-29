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
    ...["ui", "account", "onboarding", "screens", "workouts", "chat"].flatMap((dir) => readdirSync(`app/${dir}`).filter((f) => f.endsWith(".js")).map((f) => `app/${dir}/${f}`))];
  for (const file of files) {
    const found = read(file).match(/#[0-9a-f]{3,8}(?=["';,\s)])|\brgba?\(|\bhsla?\(|\boklch\(|font-family|font:\s/gi);
    assert.equal(found, null, `${file}: ${found}`);
  }
});

test("ניגודיות של טקסט: 4.5 לפחות", () => {
  const pairs = [
    ...["bg", "surface", "soft", "calm", "box-from", "box-to"].flatMap((under) => [["text", under], ["text-muted", under]]),
    ...["bg", "surface", "soft", "box-from", "box-to"].map((under) => ["action", under]), // לא על calm: שם 4.16
    ["on-action", "fill-from"], ["on-action", "fill-to"], ["on-dark", "deep"], ["deep", "surface"], ["error", "surface"], ["error", "bg"], ["text", "studio"],
  ];
  for (const [text, under] of pairs) assert.ok(between(text, under) >= 4.5, `${text} על ${under}: ${between(text, under).toFixed(2)}`);
});

test("ניגודיות של מסגרות וסימנים: 3 לפחות", () => {
  for (const [mark, under] of [["outline", "bg"], ["outline", "surface"], ["action", "bg"], ["outline", "box-to"], ["accent", "surface"], ["text", "bg"], ["error", "bg"], ["action", "badge"], ["on-action", "fill-badge"], ["fill-from", "box-to"]]) {
    assert.ok(between(mark, under) >= 3, `${mark} על ${under}: ${between(mark, under).toFixed(2)}`);
  }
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
