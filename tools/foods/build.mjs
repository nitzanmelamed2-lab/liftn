// בונה את app/nutrition/foods.json מ"צמרת", מאגר התזונה של משרד הבריאות (NUT-14, NUT-16). שום ערך לא משתנה, וערך חסר נשאר null.
// node tools/foods/build.mjs          מוריד ובונה מחדש, עם 30 שורות מקור לבדיקה
// node tools/foods/build.mjs --check  מוריד ומשווה את כל המאכלים לקובץ השמור, בלי לשנות
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://data.gov.il/api/3/action", DATASET = "nutrition-database";
const TABLES = { foods: "c3cb0630-0650-46c1-a068-82d575c094b2", units: "98fb46fe-e8de-4067-94d2-b0a8ea4269da", weights: "755d28c0-75f7-40e1-9c8c-ecdd106f9b2d" };
const FIELDS = ["Code", "shmmitzrach", "food_energy", "protein", "total_fat", "carbohydrates", "total_dietary_fiber"]; // הסדר בקובץ שנוצר
const GRAMS = ["700", "2000"]; // "גרמים" ו"קילוגרם" הם לא גודל מנה
const SAMPLE = 30;
const FILE = new URL("../../app/nutrition/foods.json", import.meta.url), FIXTURE = new URL("../../tests/fixtures/foods-source.json", import.meta.url);

async function call(path) {
  const response = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const { success, result } = await response.json();
  if (!success) throw new Error(`${path}: התשובה לא תקינה`);
  return result;
}
async function table(id) {
  const { records, total } = await call(`datastore_search?resource_id=${id}&limit=32000`);
  if (records.length !== total) throw new Error(`${id}: התקבלו ${records.length} שורות מתוך ${total}`);
  return records.map(({ _id, ...row }) => row);
}

// השורות מהמקור למאכלים שלנו: [קוד, שם, קלוריות, חלבון, שומן, פחמימות, סיבים, [[יחידה, גרמים], ...]]
export function convert({ foods, units, weights }) {
  const names = new Map(units.map((u) => [u.smlmida, u.shmmida])), sizes = new Map();
  for (const { mmitzrach, mida, mishkal } of weights) {
    if (GRAMS.includes(mida)) continue;
    const grams = Number(mishkal);
    if (!names.has(mida) || !(grams > 0)) throw new Error(`יחידה לא תקינה: ${mmitzrach}, ${mida}`);
    if (!sizes.has(mmitzrach)) sizes.set(mmitzrach, []);
    sizes.get(mmitzrach).push([names.get(mida), grams]);
  }
  return foods.map((row) => [...FIELDS.map((key) => {
    if (row[key] === undefined) throw new Error(`השדה ${key} חסר במקור`);
    return row[key];
  }), sizes.get(String(row.Code)) ?? []]);
}

async function main() {
  const info = await call(`package_show?id=${DATASET}`), source = {};
  for (const [name, id] of Object.entries(TABLES)) source[name] = await table(id);
  const foods = convert(source);
  if (process.argv.includes("--check")) {
    const saved = JSON.parse(readFileSync(FILE, "utf8")).foods, now = new Map(foods.map((f) => [f[0], JSON.stringify(f)]));
    const different = saved.filter((f) => now.get(f[0]) !== JSON.stringify(f)).map((f) => f[0]);
    console.log(`בקובץ ${saved.length} מאכלים, במקור ${foods.length}. שונים: ${different.length}${different.length ? `, קודים: ${different.slice(0, 20).join(", ")}` : ""}`);
    if (different.length || saved.length !== foods.length) process.exitCode = 1;
    return;
  }
  const about = {
    name: "מאגר התזונה הלאומי הישראלי (צמרת), משרד הבריאות", url: `https://data.gov.il/he/datasets/ministry-health/${DATASET}`, downloaded: new Date().toISOString().slice(0, 10),
    // updated: מתי משרד הבריאות עדכן את הטבלה. sha256: של השורות כפי שהתקבלו
    tables: Object.entries(TABLES).map(([name, id]) => ({ id, updated: info.resources.find((r) => r.id === id).last_modified.slice(0, 10), rows: source[name].length, sha256: createHash("sha256").update(JSON.stringify(source[name])).digest("hex") })),
  };
  writeFileSync(FILE, `{"source":${JSON.stringify(about)},\n"foods":[\n${foods.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`);
  // מדגם קבוע, במרווחים שווים על פני כל המאגר
  const sample = Array.from({ length: SAMPLE }, (_, i) => source.foods[Math.floor((i + 0.5) * source.foods.length / SAMPLE)]), codes = sample.map((f) => String(f.Code));
  writeFileSync(FIXTURE, `${JSON.stringify({ foods: sample.map((row) => Object.fromEntries(FIELDS.map((key) => [key, row[key]]))), units: source.units, weights: source.weights.filter((w) => codes.includes(w.mmitzrach)) }, null, 1)}\n`);
  console.log(`נשמרו ${foods.length} מאכלים ו-${SAMPLE} שורות לבדיקה`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
