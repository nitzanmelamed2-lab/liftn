// npm run build:ui: יוצר את מה שנגזר מהעיצוב. מקורות: app/theme.css, app/ui/brand/ ו-tools/ui/ui.css.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildSync } from "esbuild";
import sharp from "sharp";

const root = new URL("../../", import.meta.url).pathname;
const read = (path) => (existsSync(root + path) ? readFileSync(root + path, "utf8") : "");

// --check: בדיקה בלבד, בלי לשנות קבצים
const check = process.argv.includes("--check");
const stale = [];
function save(path, content) {
  if (!check) return writeFileSync(root + path, content);
  if (read(path) !== content) stale.push(path);
}

const token = (name) => read("app/theme.css").match(new RegExp(`--${name}:\\s*([^;]+);`))[1];

// 1. CSS
save("app/ui.css", execFileSync(process.execPath, [`${root}node_modules/@tailwindcss/cli/dist/index.mjs`, "-i", "tools/ui/ui.css", "--minify"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));

// 2. אייקונים: רק אלה שבשימוש
const ICONS = ["house", "barbell", "sneaker-move", "sneaker-move-fill", "fork-knife", "chart-bar", "chats", "gear", "arrow-right", "caret-left", "check",
  "cake", "envelope-simple", "lock-simple", "user", "ruler", "scales", "percent", "target", "shield-check",
  "gender-female", "gender-male", "check-circle", "x-circle", "trend-down", "trend-up", "equals", "calendar-check",
  "armchair", "person-simple-walk", "person-simple-run", "person-simple-tai-chi", "house-line", "flower-lotus",
  "arrow-up", "arrow-down", "arrows-down-up", "caret-down", "hair-dryer", "palette",
  "timer", "repeat", "swap", "trash", "pencil-simple", "first-aid", "play", "cloud-check", "cloud-slash",
  "clock", "stack", "plus", "minus", "paper-plane-tilt", "funnel", "monitor-play",
  "question", "hourglass-medium", "list-checks", "brain", "warning-circle", "magic-wand",
  "magnifying-glass", "book-open", "users", "coffee", "bowl-food", "cooking-pot", "carrot", "cookie", "leaf", "eye", "eye-slash", "drop", "caret-right", "star", "camera", "image", "person-simple", "person-simple-bike", "person-simple-swim"];
const paths = ICONS.map((name) => {
  const svg = readFileSync(`${root}node_modules/@phosphor-icons/core/assets/${name.endsWith("-fill") ? "fill" : "regular"}/${name}.svg`, "utf8");
  return `  "${name}": "${svg.match(/<path d="([^"]+)"/)[1]}",`;
});
save("app/ui/icons.js", `// נוצר ב-npm run build:ui. Phosphor, רישיון MIT: icons-LICENSE.txt\nexport const ICONS = {\n${paths.join("\n")}\n};\n`);

// 3. Motion: רק הפונקציה animate, ארוזה לקובץ אחד במאגר
const motion = buildSync({ stdin: { contents: 'export { animate } from "motion/mini";', resolveDir: root }, bundle: true, minify: true, format: "esm", write: false, legalComments: "none" }).outputFiles[0].text;
save("app/vendor/motion.js", `// נוצר ב-npm run build:ui. Motion ${JSON.parse(read("node_modules/motion/package.json")).version}, רישיון MIT: motion-LICENSE.txt\n${motion}`);

// 4. התקנה למסך הבית
save("app/manifest.webmanifest", `${JSON.stringify({
  id: "/", name: "LiftN", short_name: "LiftN", lang: "he", dir: "rtl", start_url: "/", scope: "/", display: "standalone",
  description: "אימונים, תזונה והתקדמות. הדגמה לימודית.",
  background_color: token("bg"), theme_color: token("bg"),
  icons: [
    { src: "ui/brand/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "ui/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "ui/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
}, null, 2)}\n`);

if (check) {
  if (stale.length) { console.error(`לא מעודכן: ${stale.join(", ")}. מריצים npm run build:ui`); process.exit(1); }
} else {
  // הסימן לא משתנה. Android חותך את הקצוות לעיגול, ולכן שם הוא מוקטן ומרכזי על אותו רקע מלא.
  const icon = read("app/ui/brand/liftn-icon.svg");
  const square = icon.replace('rx="46"', 'rx="0"');
  const maskable = square.replace(/(<rect[^>]*\/>)([\s\S]*)<\/svg>/, '$1<g transform="translate(16 16) scale(.84)">$2</g></svg>');
  if (square === icon || maskable === square) throw new Error("liftn-icon.svg השתנה. צריך לעדכן את יצירת האייקונים");
  const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(`${root}app/ui/brand/${name}.png`);
  await Promise.all([png(icon, 192, "icon-192"), png(icon, 512, "icon-512"), png(square, 180, "apple-touch-icon"), png(maskable, 512, "icon-maskable-512")]);
}
