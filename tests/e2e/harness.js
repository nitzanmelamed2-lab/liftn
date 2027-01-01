// כלים לבדיקות הדפדפן: שרת לקובצי app/, אמולטורים, ודפדפן Playwright שמותקן בסביבה.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = new URL("../../", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".json": "application/json", ".txt": "text/plain" };
export const PROJECT = "demo-liftn";
const AUTH = "http://127.0.0.1:9099", STORE = "http://127.0.0.1:8080";

export async function start() {
  const server = createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(join(ROOT, "app", path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const problems = []; // שגיאות בדף. הבדיקה בסוף מוודאת שאין
  const offline = new Set(); // הקשרים שנותקו בכוונה
  return {
    url, browser, problems,
    async disconnect(page, off = true) { if (off) offline.add(page.context()); await page.context().setOffline(off); },
    // בלי webgl: כמו מכשיר בלי תלת-ממד. כך רוב הבדיקות מהירות, והשאלון נבדק גם בלי דמויות
    async open({ width = 360, height = 740, scale = 1, path = "", webgl = false, worker = false, motion = false, touch = false, contrast } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, ...(contrast && { forcedColors: "active", colorScheme: contrast }), reducedMotion: motion ? "no-preference" : "reduce", locale: "he-IL", timezoneId: "Asia/Jerusalem", serviceWorkers: worker ? "allow" : "block" });
      // אותם קבצים ש-gstatic מגיש, מתוך חבילת firebase באותה גרסה
      await context.route("https://www.gstatic.com/firebasejs/**", async (route) => {
        const file = new URL(route.request().url()).pathname.split("/").pop();
        await route.fulfill({ contentType: "text/javascript", body: await readFile(join(ROOT, "node_modules/firebase", file)) });
      });
      // YouTube מדומה: תמונה ודף נגן. אף בדיקה לא פונה ל-YouTube האמיתי
      await context.route("https://i.ytimg.com/**", (route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180"><rect width="320" height="180" fill="#777"/></svg>' }));
      await context.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: '<!doctype html><html lang="he"><title>נגן מדומה</title><body>נגן מדומה' }));
      if (!webgl) await context.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith("webgl") ? null : real.call(this, kind, ...rest); }; });
      const page = await context.newPage();
      page.setDefaultTimeout(webgl ? 20000 : 8000); // הציור בלי כרטיס מסך איטי, וכמה דפים מצוירים במקביל
      page.on("pageerror", (error) => problems.push(String(error)));
      page.on("requestfailed", (r) => { if (r.url().startsWith(url)) if (!offline.has(context)) problems.push(`${r.url()} ${r.failure().errorText}`); });
      page.on("response", (r) => { if (r.url().startsWith(url) && r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
      await page.goto(url + path);
      return page;
    },
    async stop() { await browser.close(); server.close(); },
  };
}

// ---- גישת מנהל לאמולטור, רק כדי לבדוק מה נשמר ----
const admin = { headers: { authorization: "Bearer owner" } };
export const users = async () => (await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, { method: "POST", headers: { ...admin.headers, "content-type": "application/json" }, body: "{}" })).json()).userInfo ?? [];
export const resetCodes = async () => (await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json()).oobCodes;
export async function clear() {
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
  await fetch(`${STORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}
// כל המסמכים בבסיס הנתונים, כטקסט: { נתיב: שדות }. under: רק מתחת לנתיב הזה, כי קריאה של כל החשבונות לוקחת כמה שניות
export async function allDocuments(under = "") {
  const found = {}, base = `projects/${PROJECT}/databases/(default)/documents`;
  async function walk(parent) {
    const { collectionIds = [] } = await (await fetch(`${STORE}/v1/${parent}:listCollectionIds`, { method: "POST", ...admin, body: "{}" })).json();
    for (const id of collectionIds) {
      const { documents = [] } = await (await fetch(`${STORE}/v1/${parent}/${id}?showMissing=true&pageSize=300`, admin)).json();
      for (const d of documents) { if (d.fields) found[d.name.split("/documents/")[1]] = d.fields; await walk(d.name); }
    }
  }
  await walk(base + under);
  return found;
}
export const put = (path, fields) => fetch(`${STORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { method: "PATCH", ...admin, body: JSON.stringify({ fields }) });
