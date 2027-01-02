// האפליקציה בדפדפן, מול אמולטור של Authentication ו-Firestore. נתונים סינתטיים בלבד.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import sharp from "sharp";
import { lastFullWeekStart, todayInIsrael } from "../../app/workouts/log.js";
import { startFakeCalendar } from "../../agent/test/fake-calendar.js";
import { WORKER_URL } from "../../app/chat/client.js";
import { recipeOf } from "../../app/nutrition/recipes.js";
import { allDocuments, clear, put, resetCodes, start, users } from "./harness.js";

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const PASSWORD = "synthetic-pass";
let app, count = 0;
const newEmail = () => `test-${++count}@example.com`;
before(async () => { await clear(); app = await start(); });
after(async () => { await app.stop(); assert.deepEqual(app.problems, []); });

const at = (page, path) => page.waitForFunction((x) => location.hash === `#/${x}`, path);
const heading = (page) => page.locator("h1").textContent();
const press = (page, name) => page.getByRole("button", { name, exact: true }).click();
const uidOf = async (email) => (await users()).find((u) => u.email === email)?.localId;
const documentsOf = async (email) => { const uid = await uidOf(email); return Object.fromEntries(Object.entries(await allDocuments()).filter(([path]) => path.startsWith(`users/${uid}/`)).map(([path, d]) => [path.split("/").slice(2).join("/"), d])); };

async function fillSignup(page, { email, age = "30", password = PASSWORD, accept = true }) {
  await page.goto(`${app.url}#/signup`);
  await page.fill("#age", age); await page.fill("#email", email); await page.fill("#password", password);
  if (accept) await page.check("[name=acceptedDemo]");
  await page.click("[type=submit]");
}
async function signedUp(options) {
  const page = await app.open(options), email = newEmail();
  await fillSignup(page, { email });
  await at(page, "start/name");
  return { page, email };
}
async function answer(page, step, action) { await at(page, `start/${step}`); await action?.(); await press(page, step === "coach" ? "סיום" : "המשך"); }
async function finish(page, { safety = "no" } = {}) {
  await answer(page, "name", () => page.fill("#nickname", "נועה"));
  await answer(page, "safety", () => page.check(`[name=safety][value=${safety}]`));
  await answer(page, "body", async () => { await page.fill("#heightCm", "165"); if (safety === "no") { await page.fill("#weightKg", "65"); await page.check("[name=sex][value=f]"); } });
  if (safety === "no") await answer(page, "composition");
  await answer(page, "goal", () => page.check("[value=strength]"));
  if (safety === "no") await answer(page, "target", () => page.fill("#targetWeightKg", "62"));
  await answer(page, "schedule", async () => { await page.check('[name=days][value="0"]'); await page.check('[name=days][value="3"]'); });
  await answer(page, "types", () => page.check("[value=gym]"));
  await answer(page, "gym", () => page.check('[name=gymDays][value="2"]'));
  await answer(page, "pain", () => page.check("[name=pain][value=no]"));
  await answer(page, "coach", () => page.check("[value=lia]"));
  await at(page, "today");
}
async function login(page, email, password = PASSWORD) {
  await page.goto(`${app.url}#/login`);
  await page.fill("#email", email); await page.fill("#password", password); await page.click("[type=submit]");
}
async function logout(page) { await page.goto(`${app.url}#/settings`); await press(page, "יציאה"); await at(page, "welcome"); }
// שני סוגי הבעיות שמפריעים להשתמש: נגישות וגלילה לרוחב
async function checkPage(page, name) {
  await page.addScriptTag({ path: AXE });
  // בסוף הדף הכפתור הקבוע יושב מתחת לתוכן, ולא מעליו
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`));
  assert.deepEqual(found, [], name);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: גלילה לרוחב`);
}

describe("האפליקציה", { concurrency: 4 }, () => {
  test("הרשמה, שאלון, רענון, יציאה וכניסה", async () => {
    const { page, email } = await signedUp();
    await finish(page);
    await page.locator("main").getByText("נועה").waitFor();
    const saved = await documentsOf(email), profile = saved["profile/main"];
    assert.deepEqual(Object.keys(profile).sort(), ["acceptedDemo", "age", "coach", "days", "goals", "gymDays", "heightCm", "nickname", "noTargets", "onboarded", "pauseLoadChanges", "sex", "updatedAt", "workoutTypes"]);
    assert.equal(Object.keys(saved).filter((path) => path.startsWith("goals/")).length, 1);
    assert.equal(Object.keys(saved).filter((path) => path.startsWith("weights/")).length, 1);
    await page.reload();
    await page.waitForSelector(".hero");
    await logout(page);
    await page.goto(`${app.url}#/today`); // בלי חשבון אין גישה
    await at(page, "welcome");
    await login(page, email);
    await at(page, "today");
    // החלפת מאמנת נשמרת
    await page.goto(`${app.url}#/coaches`);
    await press(page, "לבחור בניצן");
    await page.waitForFunction(() => document.activeElement.id === "my-coach");
    assert.equal((await documentsOf(email))["profile/main"].coach.stringValue, "nitzan");
  });

  test("גיל 17: אין חשבון ואין נתונים (SAF-03)", async () => {
    const page = await app.open(), email = newEmail();
    await fillSignup(page, { email, age: "17", accept: false });
    await page.getByRole("heading", { name: "LiftN מיועדת לגיל 18 ומעלה" }).waitFor();
    assert.equal(await uidOf(email), undefined);
    assert.equal(await page.evaluate(() => sessionStorage.length + localStorage.length), 0);
  });

  test("בלי אישור ההדגמה או עם סיסמה קצרה אין הרשמה", async () => {
    const page = await app.open(), email = newEmail();
    await fillSignup(page, { email, accept: false, password: "short" });
    assert.match(await page.locator("#acceptedDemo-problem").textContent(), /לסמן/);
    assert.match(await page.locator("#password-problem").textContent(), /8/);
    assert.equal(await page.evaluate(() => document.activeElement.id), "password");
    assert.equal(await uidOf(email), undefined);
  });

  test("הודעות לא חושפות אם אימייל רשום, ואיפוס סיסמה עובד", async () => {
    const { page, email } = await signedUp();
    await press(page, "דילוג"); await at(page, "start/safety");
    await page.evaluate(() => history.back()); await at(page, "start/name");
    await page.context().clearCookies();
    const other = await app.open();
    const alert = async () => { await other.locator(".alert:not(:empty)").waitFor(); return other.locator(".alert").textContent(); };
    await login(other, email, "wrong-password"); const wrong = await alert();
    await other.goto(`${app.url}#/welcome`);
    await login(other, "nobody@example.com"); assert.equal(await alert(), wrong);
    await other.goto(`${app.url}#/welcome`);
    await fillSignup(other, { email }); const taken = await alert();
    assert.ok(!/קיים|תפוס|רשום/.test(taken), taken);
    assert.equal(await other.evaluate(() => sessionStorage.length), 0);

    let locale;
    other.on("request", (r) => { if (r.url().includes("sendOobCode") && r.method() === "POST") locale = r.headers()["x-firebase-locale"]; });
    const ask = async (address) => { await other.goto(`${app.url}#/welcome`); await other.goto(`${app.url}#/reset`); await other.fill("#email", address); await press(other, "שליחת קישור"); await other.locator(".notice:not(:empty)").waitFor(); return other.locator(".notice").textContent(); };
    assert.equal(await ask(email), await ask("nobody@example.com"));
    const code = (await resetCodes()).findLast((c) => c.email === email);
    assert.equal(locale, "he"); // המייל בעברית. האמולטור עצמו תמיד כותב lang=en בקישור
    await fetch(`${code.oobLink}&newPassword=another-synthetic`);
    await login(other, email, "another-synthetic");
    await at(other, "start/name");
  });

  test("תשובת בטיחות חיובית: אין יעדים, והסיבה לא נשמרת (SAF-02, SAF-08)", async () => {
    const { page, email } = await signedUp();
    await answer(page, "name");
    await at(page, "start/safety");
    await press(page, "המשך");
    assert.match(await page.locator("#safety-problem").textContent(), /לבחור תשובה/);
    assert.equal(await page.getByRole("button", { name: "דילוג" }).count(), 0);
    await page.check("[name=safety][value=yes]");
    await page.getByText("להתייעץ עם רופאה").waitFor();
    await press(page, "המשך"); await at(page, "start/body");
    assert.equal(await page.locator("#weightKg").count(), 0);
    assert.ok(!/noTargets|safety/.test(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage]))));
    // אחרי רענון שואלים שוב
    await page.reload(); await at(page, "start/safety");
    await page.goto(`${app.url}#/start/name`);
    await finish(page, { safety: "yes" });
    const saved = await documentsOf(email);
    assert.deepEqual(Object.keys(saved), ["profile/main"]);
    assert.equal(saved["profile/main"].noTargets.booleanValue, true);
    assert.ok(!/היריון|הריון|הנקה|אכילה|רפואי/.test(JSON.stringify(saved)));
  });

  test("כמה מטרות: מטרת משקל אחת, מקלדת וקורא מסך (ONB-05)", async () => {
    const { page, email } = await signedUp();
    await answer(page, "name"); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
    await answer(page, "body", async () => { await page.fill("#heightCm", "165"); await page.fill("#weightKg", "65"); await page.check("[name=sex][value=f]"); });
    await answer(page, "composition"); await at(page, "start/goal"); await page.locator("[name=goals]").first().waitFor();
    const chosen = () => page.locator("[name=goals]:checked").evaluateAll((all) => all.map((x) => x.value));
    const box = (name) => page.getByRole("checkbox", { name, exact: true }), status = page.locator("fieldset [role=status]");
    assert.deepEqual(await chosen(), []);
    assert.match(await page.locator("fieldset").getAttribute("aria-describedby"), /goals-hint/);
    assert.equal(await page.locator("#goals-hint").textContent(), "אפשר לבחור כמה. מבין שלוש מטרות המשקל, בוחרים אחת.");
    // מקלדת בלבד: Tab עובר בין כל חמש האפשרויות, ורווח מסמן ומבטל
    const key = (...keys) => keys.reduce((before, k) => before.then(() => page.keyboard.press(k)), Promise.resolve());
    await page.locator("h1").focus();
    await key("Tab", "Space"); assert.deepEqual(await chosen(), ["loss"]); assert.equal(await status.textContent(), "");
    await key("Tab", "Tab", "Tab", "Space"); assert.deepEqual(await chosen(), ["loss", "strength"]);
    await key("Shift+Tab", "Space"); assert.deepEqual(await chosen(), ["gain", "strength"]);
    assert.equal(await status.textContent(), "נבחרה עלייה במשקל. הסימון של ירידה במשקל בוטל.");
    assert.equal(await page.evaluate(() => document.activeElement.value), "gain"); // המיקוד לא זז
    assert.deepEqual([await box("ירידה במשקל").isChecked(), await box("עלייה במשקל").isChecked()], [false, true]);
    await key("Space"); assert.deepEqual(await chosen(), ["strength"]); assert.equal(await status.textContent(), "");
    await box("התמדה").check(); await box("ירידה במשקל").check(); await checkPage(page, "כמה מטרות");
    await press(page, "המשך"); await at(page, "start/target");
    // משקל יעד שסותר את המטרה
    await page.fill("#targetWeightKg", "70"); await press(page, "המשך");
    assert.match(await page.locator("#targetWeightKg-problem").textContent(), /נבחרה ירידה במשקל, אבל משקל היעד לא נמוך מהמשקל היום \(65 ק״ג\)/);
    assert.equal(await page.evaluate(() => location.hash), "#/start/target");
    assert.equal(await page.evaluate(() => document.activeElement.id), "targetWeightKg");
    await page.fill("#targetWeightKg", "60"); await press(page, "המשך");
    for (const step of ["schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    const profile = (await documentsOf(email))["profile/main"];
    assert.deepEqual(profile.goals.arrayValue.values.map((x) => x.stringValue), ["loss", "strength", "habit"]);
  });

  test("חשבון ישן עם goal אחד: נטען כרשימה, ונשמר בלי לאבד נתונים (ONB-05)", async () => {
    const { page, email } = await signedUp();
    await finish(page);
    const uid = await uidOf(email), { goals, ...old } = (await documentsOf(email))["profile/main"];
    await put(`users/${uid}/profile/main`, { ...old, goal: { stringValue: "strength" } });
    assert.ok(!("goals" in (await documentsOf(email))["profile/main"]));
    await page.reload(); await page.waitForSelector(".hero");
    await page.goto(`${app.url}#/coaches`); await press(page, "לבחור בניצן"); // עדכון חלקי של חשבון ישן
    await page.waitForFunction(() => document.activeElement.id === "my-coach");
    await page.goto(`${app.url}#/start/goal`); await at(page, "start/goal"); await page.locator("[name=goals]").first().waitFor();
    assert.ok(await page.isChecked("[value=strength]"));
    await answer(page, "goal", () => page.check("[value=habit]"));
    for (const step of ["target", "schedule", "types", "gym", "pain", "coach"]) await answer(page, step);
    await at(page, "today");
    const saved = (await documentsOf(email))["profile/main"], { updatedAt, coach, ...same } = old;
    assert.ok(!("goal" in saved));
    assert.deepEqual(saved.goals.arrayValue.values.map((x) => x.stringValue), ["strength", "habit"]);
    for (const name in same) assert.deepEqual(saved[name], same[name], name);
  });

  test("יעד לא בריא נחסם, ומעבר ל״ללא יעדים״ מוחק יעד קיים", async () => {
    const { page, email } = await signedUp();
    await finish(page);
    await page.goto(`${app.url}#/start/target`); await at(page, "start/target");
    await page.fill("#targetWeightKg", "45"); await press(page, "המשך");
    assert.match(await page.locator("#targetWeightKg-problem").textContent(), /האפליקציה לא קובעת יעד מתחת ל-49\.1 ק״ג\. אפשר לבחור חיטוב או שריר במשקל הזה\./);
    await page.goto(`${app.url}#/start/safety`); await at(page, "start/safety");
    await answer(page, "safety", () => page.check("[name=safety][value=yes]"));
    for (const step of ["body", "goal", "schedule", "types", "gym", "pain", "coach"]) await answer(page, step);
    await at(page, "today");
    const saved = await documentsOf(email);
    assert.equal(Object.keys(saved).filter((path) => path.startsWith("goals/")).length, 0);
    await page.goto(`${app.url}#/settings`);
    await page.getByText("בלי יעדי משקל וקלוריות").waitFor();
  });

  test("בלי אינטרנט: הודעה ברורה, והתשובות נשארות", async () => {
    const { page } = await signedUp();
    await answer(page, "name"); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
    for (const step of ["body", "composition", "goal", "schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]"));
    await at(page, "start/coach"); await page.check("[value=lia]");
    await page.context().setOffline(true); await press(page, "סיום");
    await page.locator(".alert:not(:empty)").waitFor();
    assert.ok(await page.isChecked("[value=lia]"));
    await page.context().setOffline(false); await press(page, "סיום"); await at(page, "today");
  });

  test("הצגה והסתרה של הסיסמה: כניסה, הרשמה ומחיקת חשבון (ACC-08)", async () => {
    const { page, email } = await signedUp(), logs = [], secret = "wrong-synthetic-1", leaked = (text) => text.includes(secret);
    page.on("console", (m) => logs.push(m.text())); page.on("request", (r) => logs.push(r.url()));
    await finish(page);
    const input = page.locator("#password"), eye = page.getByRole("button", { name: /^(הצגת|הסתרת) הסיסמה$/ });
    const now = () => input.evaluate((x) => [x.type, x.value, x.autocomplete, x.selectionStart, x.selectionEnd]);
    const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.getAttribute("aria-label"));
    const places = [
      ["settings/delete", "current-password", () => press(page, "המשך למחיקה"), () => page.getByText("הסיסמה לא נכונה").waitFor()],
      ["login", "current-password", async () => { await page.fill("#email", email); await page.click("[type=submit]"); }, () => page.getByText("האימייל או הסיסמה לא נכונים").waitFor()],
      ["signup", "new-password", () => page.click("[type=submit]"), () => page.locator("#age-problem:not(:empty)").waitFor()], // טופס עם שגיאה
    ];
    for (const [path, autocomplete, send, answered] of places) {
      if (path === "login") await logout(page);
      await page.goto(`${app.url}#/${path}`); await at(page, path); await input.waitFor();
      assert.equal(await eye.getAttribute("aria-label"), "הצגת הסיסמה"); assert.equal(await eye.getAttribute("type"), "button");
      await input.fill(secret); await input.evaluate((x) => { x.setSelectionRange(3, 7); window.sameField = x; });
      // לחיצה: מציגה ומסתירה, והסמן והמיקוד נשארים בשדה
      await eye.click(); assert.deepEqual(await now(), ["text", secret, autocomplete, 3, 7], path);
      assert.equal(await focused(), "password"); assert.equal(await eye.getAttribute("aria-label"), "הסתרת הסיסמה"); await checkPage(page, `${path}, סיסמה גלויה`);
      await eye.click(); assert.deepEqual(await now(), ["password", secret, autocomplete, 3, 7]); assert.equal(await eye.getAttribute("aria-label"), "הצגת הסיסמה"); await checkPage(page, `${path}, סיסמה מוסתרת`);
      // מקלדת: המיקוד נשאר על הכפתור, והטופס לא נשלח
      await input.focus(); await page.keyboard.press("Tab"); await page.keyboard.press("Enter"); assert.equal((await now())[0], "text"); assert.equal(await focused(), "הסתרת הסיסמה");
      await page.keyboard.press("Space"); assert.equal((await now())[0], "password"); assert.equal(await focused(), "הצגת הסיסמה");
      assert.equal(await page.locator(".alert:not(:empty), .problem:not(:empty)").count(), 0); assert.ok(await input.evaluate((x) => x === window.sameField));
      for (const [width, font] of [[320, ""], [360, ""], [390, ""], [360, "200%"]]) {
        await page.setViewportSize({ width, height: 740 }); await page.evaluate((x) => { document.documentElement.style.fontSize = x; }, font);
        const box = await eye.boundingBox(), field = await input.boundingBox(); assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= field.x + 1 && field.width >= 80, `${path} ${width}: ${JSON.stringify([box, field])}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} ${width}: גלילה לרוחב`);
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 360, height: 740 });
      // שליחה, גם כשיש שגיאה, מסתירה לפני שהטופס מטופל
      await eye.click(); await page.evaluate(() => document.querySelector("#password").form.addEventListener("submit", () => { window.typeOnSend = document.querySelector("#password").type; }));
      await send(); await answered(); assert.equal(await page.evaluate(() => window.typeOnSend), "password"); assert.deepEqual((await now()).slice(0, 2), ["password", secret]);
      // יציאה מהמסך וחזרה, ויציאה מהדף
      await eye.click(); await page.evaluate(() => dispatchEvent(new Event("pagehide"))); assert.equal((await now())[0], "password");
      await eye.click(); await page.goto(`${app.url}#/${path === "settings/delete" ? "settings" : "welcome"}`); await input.waitFor({ state: "detached" }); await page.goto(`${app.url}#/${path}`); await input.waitFor(); assert.equal((await now())[0], "password");
      assert.ok(!leaked(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, history.state]))), path);
    }
    assert.ok(!logs.some(leaked)); assert.ok(!leaked(JSON.stringify(await documentsOf(email))));
  });

  test("מחיקת חשבון: לא נשאר כלום, ובכישלון החשבון נשאר (ACC-04)", async () => {
    const { page, email } = await signedUp();
    await finish(page);
    const uid = await uidOf(email);
    for (const name of ["proposals", "agentRuns", "agentQuestions", "trainingPlan", "workouts", "weeklySummaries", "coachMemory", "agentAccess", "agentRequests", "weekPlans", "activityLog"]) await put(`users/${uid}/${name}/x`, { a: { stringValue: "x" } });
    await page.goto(`${app.url}#/settings/delete`);
    await page.fill("#password", "wrong-password"); await press(page, "המשך למחיקה");
    await page.getByText("הסיסמה לא נכונה").waitFor();
    await page.fill("#password", PASSWORD); await press(page, "המשך למחיקה");
    await press(page, "להשאיר את החשבון");
    assert.equal(Object.keys(await documentsOf(email)).length, 14);
    await press(page, "המשך למחיקה");
    await page.locator("dialog[open]").waitFor();
    await page.context().setOffline(true); await press(page, "למחוק הכול");
    await page.getByText("המחיקה לא הושלמה").waitFor();
    assert.equal(await uidOf(email), uid);
    await page.context().setOffline(false);
    await press(page, "המשך למחיקה"); await press(page, "למחוק הכול");
    await page.getByText("החשבון וכל הנתונים נמחקו").waitFor();
    assert.equal(await uidOf(email), undefined);
    assert.deepEqual(Object.keys(await allDocuments()).filter((path) => path.includes(uid)), []);
  });

  test("דף הבדיקה בכתובת /check/: הרשאות", async () => {
    const { page } = await signedUp();
    await page.goto(`${app.url}check/`);
    await page.click("#check-button");
    await page.waitForFunction(() => document.querySelectorAll("#results li").length === 4);
    assert.ok(!(await page.locator("#results").textContent()).includes("בעיה"));
  });

  test("חשבון בלי פרופיל עונה קודם על גיל", async () => {
    const { page, email } = await signedUp();
    await logout(page).catch(() => {});
    const uid = await uidOf(email);
    await fetch(`http://127.0.0.1:8080/v1/projects/demo-liftn/databases/(default)/documents/users/${uid}/profile/main`, { method: "DELETE", headers: { authorization: "Bearer owner" } });
    const other = await app.open();
    await login(other, email); await at(other, "start/age");
    await other.fill("#age", "16"); await other.check("[name=acceptedDemo]"); await press(other, "המשך");
    await other.getByRole("heading", { name: /מיועדת לגיל 18/ }).waitFor();
    assert.deepEqual(await documentsOf(email), {});
  });

  // ---- הסוכן ----
  const TODAY = todayInIsrael(), dayAt = (n) => new Date(Date.parse(TODAY) + n * 864e5).toISOString().slice(0, 10), nextSunday = 7 - new Date(TODAY).getUTCDay(), ago = (minutes) => new Date(Date.now() - minutes * 60_000);
  const lift = (weightKg, sets = 3) => ({ exerciseId: "lat-pulldown", name: "פולי עליון", region: "back", sets, reps: 10, weightKg });
  const PROPOSAL = {
    status: "pending", runId: "r1", summary: "אימון אחד קצר יותר, בלי עומס על הברך.", reason: "ביצעת 2 מתוך 3 אימונים.", weekFrom: dayAt(nextSunday), weekTo: dayAt(nextSunday + 6), painAreas: ["knee"], eventCount: 1,
    before: [{ sessionId: "a", name: "פלג גוף עליון", date: dayAt(nextSunday), start: "", minutes: 50, exercises: [lift(32.5)] }, { sessionId: "b", name: "פלג גוף תחתון", date: dayAt(nextSunday + 2), start: "", minutes: 50, exercises: [{ ...lift(0), exerciseId: "plank", name: "פלאנק", region: "core", reps: 30 }] }],
    after: [{ sessionId: "a", name: "פלג גוף עליון", date: dayAt(nextSunday + 1), start: "18:00", minutes: 40, exercises: [lift(30, 2)] }],
    createdAt: ago(30), expiresAt: new Date(Date.now() + 864e5 * 2),
  };
  const RUN = { status: "done", runType: "proposal", startedAt: ago(35), code: "", log: { checked: ["אימונים מהשבוע"], alternatives: [{ option: "לדחות את השבוע", whyNot: "יש זמן פנוי" }], choice: "אימון אחד", reason: "הברך עדיין כואבת" } };
  // חשבון בדיקה אחרי השאלון, עם מסמכים מוכנים
  async function agentAccount(documents = {}, options) {
    const { page, email } = await signedUp(options);
    await finish(page);
    const uid = await uidOf(email), save = (path, data) => put(`users/${uid}/${path}`, fieldsOf(data).mapValue.fields);
    await save("agentAccess/main", { enabled: true, autoSince: ago(600) });
    // ה-Worker מזויף: שום בקשה לא יוצאת לרשת. start: מה הוא עונה
    const calls = [], worker = { calls, start: () => [202, { started: true }] };
    await page.context().route(`${WORKER_URL}/agent`, async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" } });
      calls.push([route.request().method(), route.request().postData(), Boolean(route.request().headers().authorization)]);
      const [status, json] = worker.start(); await route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } });
    });
    for (const [path, data] of Object.entries(documents)) await save(path, data);
    await page.reload(); await page.waitForSelector(".hero");
    return { page, email, save, uid, worker };
  }
  // הגדלה ל-200%, ורווח בין המסך לתוכן גם בטלפון הכי צר (UX-10)
  const large = async (page, name) => {
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await page.waitForTimeout(60);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `200%: ${name}`);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 1280, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `1280: ${name}`); await page.setViewportSize({ width: 360, height: 740 });
  };
  const stateOf = (page, key) => page.locator(`[data-state="${key}"]`).first().waitFor();

  test("הסוכן: כל מצב מופיע ב״היום״ במילים שלו, ו״אושרה״ נפרדת מ״בוצעה״ (UX-07)", async () => {
    const { page, save } = await agentAccount({ "proposals/p1": PROPOSAL, "agentRuns/r1": RUN });
    await stateOf(page, "pending"); await checkPage(page, "היום עם הצעה"); await large(page, "היום עם הצעה");
    const cases = [
      ["proposals/p1", { ...PROPOSAL, status: "approved", decidedAt: ago(20) }, "approved", "אושרה, ממתינה לביצוע"],
      ["agentRuns/r2", { status: "running", runType: "execute", startedAt: ago(1) }, "executing", "פועל"],
      ["agentRuns/r2", { status: "failed", code: "CLAUDE_LIMIT", runType: "execute", startedAt: ago(1) }, "approved", "אושרה, ממתינה לביצוע"],
      ["proposals/p1", { ...PROPOSAL, status: "done", decidedAt: ago(20) }, "done", "בוצעה"],
      ["agentRuns/r3", { status: "running", runType: "proposal", startedAt: ago(0) }, "planning", "מתכנן"],
      ["agentRuns/r3", { status: "running", runType: "proposal", startedAt: ago(0.5) }, "planning", "מתכנן"],
      ["agentQuestions/q", { question: "מתי נוח?", why: "יש שתי אפשרויות", createdAt: ago(0) }, "planning", "מתכנן"],
      ["agentRuns/r3", { status: "done", runType: "proposal", startedAt: ago(0.5) }, "question", "מחכה לתשובה שלך"],
    ];
    for (const [path, data, key, words] of cases) {
      await save(path, data); await page.reload(); await stateOf(page, key);
      assert.equal((await page.locator(".state").textContent()).trim(), words);
    }
    // הצעה שנדחתה לא נשארת ב"היום"
    await save("agentQuestions/q", { question: "מתי נוח?", why: "x", createdAt: ago(600) });
    await save("proposals/p1", { ...PROPOSAL, status: "rejected", decidedAt: ago(20) });
    await page.reload(); await page.waitForSelector(".hero"); await page.waitForTimeout(500);
    assert.equal(await page.locator(".state").count(), 0);
  });

  test("הסוכן: לפני ואחרי, אישור, ביטול ודחייה (UX-08, AGT-12)", async () => {
    const { page, email, save } = await agentAccount({ "proposals/p1": PROPOSAL, "agentRuns/r1": RUN });
    await page.getByRole("link", { name: "לצפייה בהצעה" }).click(); await at(page, "agent/proposal/p1");
    await page.getByRole("heading", { name: "אחרי: ההצעה" }).waitFor();
    const text = await main(page).textContent();
    for (const part of ["3 סטים × 10 חזרות, 32.5 ק״ג", "2 סטים × 10 חזרות, 30 ק״ג", "30 שניות", "לא יתקיימו בשבוע הזה: פלג גוף תחתון", "העומס באזור לא עולה", "ביצעת 2 מתוך 3"]) assert.ok(text.replace(/[\u2066-\u2069\u200e\u200f]/g, "").includes(part), part);
    await checkPage(page, "הצעה"); await large(page, "הצעה");
    const status = async () => (await documentsOf(email))["proposals/p1"].status.stringValue;
    await press(page, "אישור ההצעה"); await stateOf(page, "approved");
    assert.equal(await status(), "approved");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.state), "approved");
    assert.equal(await page.getByRole("button", { name: "אישור ההצעה" }).count(), 0);
    await press(page, "ביטול האישור"); await stateOf(page, "cancelled");
    assert.equal(await status(), "cancelled");
    // הביצוע התחיל בזמן שהמסך היה פתוח: הכללים חוסמים, והמסך אומר את זה
    await save("proposals/p2", { ...PROPOSAL, createdAt: ago(5), status: "approved", decidedAt: ago(4) });
    await page.goto(`${app.url}#/agent/proposal/p2`); await page.getByRole("button", { name: "ביטול האישור" }).waitFor();
    await save("proposals/p2", { ...PROPOSAL, createdAt: ago(5), status: "approved", decidedAt: ago(4), writeStartedAt: ago(0) });
    await press(page, "ביטול האישור"); await page.getByText("הביצוע כבר התחיל").waitFor(); await stateOf(page, "executing");
    await save("proposals/p3", { ...PROPOSAL, createdAt: ago(1) });
    await page.goto(`${app.url}#/agent/proposal/p3`); await press(page, "דחיית ההצעה"); await stateOf(page, "rejected");
    // בלי רשת ההחלטה לא מוצגת כשמורה
    await save("proposals/p4", { ...PROPOSAL, createdAt: ago(0) });
    await page.goto(`${app.url}#/agent/proposal/p4`); await page.getByRole("button", { name: "אישור ההצעה" }).waitFor();
    await app.disconnect(page); await press(page, "אישור ההצעה"); await page.getByText("לא נשמר. כדאי לבדוק").waitFor(); await stateOf(page, "pending");
    await app.disconnect(page, false); await press(page, "אישור ההצעה"); await stateOf(page, "approved");
  });

  // הריצה של GitHub, עם הקוד האמיתי: agent/run.js, שרת ה-MCP והכללים. רק Claude ויומן Google מזויפים
  const runCheck = (uid, calendar) => promisify(execFile)(process.execPath, ["agent/run.js", "check"], { env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", GOOGLE_CLOUD_PROJECT: "demo-liftn", AGENT_TEST_USERS: uid,
    AGENT_CALENDARS: "one@group.calendar.google.com", LIFTN_CALENDAR_URL: calendar.url, CLAUDE_BIN: new URL("../../agent/test/fake-claude.js", import.meta.url).pathname, LIFTN_LOCAL_LOGIN: "1", FAKE_CLAUDE: "work" } });
  // חוזרים לאפליקציה: היא בודקת מה חדש, בלי טעינה מחדש
  const wake = (page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  const planFor = async (page) => {
    await page.goto(`${app.url}#/workouts`); await page.check("[name=experience][value=some]");
    await page.getByRole("button", { name: "בניית התוכנית" }).click(); await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
  };

  test("הסוכן: המסלול המלא מהאפליקציה: בקשה, עריכה, אישור וביצוע (AGT-04, UX-08)", async () => {
    const calendar = await startFakeCalendar();
    try {
      const { page, email, uid, worker } = await agentAccount(); await planFor(page);
      const docs = async (name) => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith(`${name}/`)).map(([path, fields]) => ({ id: path.split("/")[1], ...plain({ mapValue: { fields } }) }));
      await page.goto(`${app.url}#/agent`); await page.getByRole("button", { name: "בקשת הצעה לשבוע" }).waitFor(); await checkPage(page, "לפני בקשה"); await large(page, "לפני בקשה");
      await press(page, "בקשת הצעה לשבוע"); await stateOf(page, "waiting"); await checkPage(page, "בקשה מחכה"); await large(page, "בקשה מחכה");
      assert.deepEqual(worker.calls, [["POST", null, true]]); // בלי תוכן
      await runCheck(uid, calendar); await wake(page); await stateOf(page, "pending");
      const [first] = await docs("proposals"); assert.equal(first.status, "pending"); assert.equal(calendar.writes, 0);
      // עריכה: בעיה מופיעה ליד השדה, ולא נשלחת
      await page.goto(`${app.url}#/agent/proposal/${first.id}`); await page.getByRole("link", { name: "עריכת ההצעה" }).click(); await at(page, `agent/proposal/${first.id}/edit`);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/edit-360.png`, fullPage: true });
      await checkPage(page, "עריכה"); await large(page, "עריכה");
      await page.fill("#s0e0-sets", "9"); await press(page, "שמירת העריכה"); await page.getByText("הכי הרבה שאפשר").waitFor();
      assert.equal(await page.evaluate(() => document.activeElement.id), "s0e0-sets"); assert.equal((await docs("agentRequests"))[0].kind, "week");
      await page.fill("#s0e0-sets", ""); await press(page, "שמירת העריכה"); await page.getByText("סטים: מ-1 עד 10").waitFor();
      await page.fill("#s0e0-sets", String(first.after[0].exercises[0].sets)); await page.fill("#s0-start", "16:30"); await page.fill("#s0e0-weightKg", "0");
      await press(page, "שמירת העריכה"); await stateOf(page, "checking"); await at(page, `agent/proposal/${first.id}`); await checkPage(page, "עריכה נבדקת");
      assert.equal(await page.getByRole("button", { name: "אישור ההצעה" }).count(), 0);
      await runCheck(uid, calendar); await wake(page); await page.getByRole("link", { name: "לגרסה החדשה" }).click(); await stateOf(page, "pending"); await page.getByText("ההצעה נערכה על ידך").waitFor();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/new-version-360.png`, fullPage: true });
      assert.equal(calendar.writes, 0);
      await press(page, "אישור ההצעה"); await stateOf(page, "approved"); assert.equal(worker.calls.length, 3);
      await runCheck(uid, calendar); await wake(page); await stateOf(page, "done");
      const all = await docs("proposals"); assert.deepEqual(all.map((p) => p.status).sort(), ["done", "expired"]);
      const starts = [...calendar.events("one@group.calendar.google.com").values()].map((e) => e.start.dateTime.slice(11, 16)).sort(); assert.equal(starts.length, first.after.length); assert.equal(starts[0], "16:30");
      await page.goto(`${app.url}#/agent`); await page.getByRole("button", { name: "בקשת הצעה לשבוע" }).waitFor();
    } finally { await calendar.stop(); }
  });

  test("הסוכן: ביטול בקשה, הפעלה שלא הצליחה, שרת שדוחה עריכה, ואישור ישן (AGT-12, PRD 11.3)", async () => {
    const calendar = await startFakeCalendar();
    try {
      const { page, email, uid, save, worker } = await agentAccount(); await planFor(page);
      const requestNow = async () => plain({ mapValue: { fields: (await documentsOf(email))["agentRequests/current"] } });
      worker.start = () => [503, { code: "NO_TRIGGER" }];
      await page.goto(`${app.url}#/agent`); await press(page, "בקשת הצעה לשבוע"); await page.getByText("ההפעלה המיידית לא הצליחה").waitFor(); await checkPage(page, "הפעלה שלא הצליחה");
      await press(page, "ביטול הבקשה"); await stateOf(page, "idle"); assert.equal((await requestNow()).status, "cancelled");
      await runCheck(uid, calendar); assert.equal(Object.keys(await documentsOf(email)).filter((path) => path.startsWith("agentRuns/")).length, 0);
      // היומן לא זמין: ההצעה נשמרת, והמסך אומר שלא נבדקה
      worker.start = () => [202, {}]; calendar.down = ["one@group.calendar.google.com"];
      await press(page, "בקשת הצעה לשבוע"); await runCheck(uid, calendar); await wake(page); await page.getByRole("link", { name: "לצפייה בהצעה" }).click();
      await page.getByText("היומן לא נבדק").waitFor(); await checkPage(page, "היומן לא נבדק"); await large(page, "היומן לא נבדק");
      // השרת דוחה את העריכה, הסיבה מופיעה והערכים נשמרים לניסיון הבא
      await page.getByRole("link", { name: "עריכת ההצעה" }).click(); await page.fill("#s0-start", "07:15"); await press(page, "שמירת העריכה"); await stateOf(page, "checking");
      await runCheck(uid, calendar); await wake(page); await page.getByText("העריכה לא נשמרה").waitFor(); await page.getByText("היומן לא זמין כרגע").waitFor(); await checkPage(page, "עריכה שנדחתה");
      await page.getByRole("link", { name: "עריכת ההצעה" }).click(); assert.equal(await page.inputValue("#s0-start"), "07:15"); await page.getByRole("link", { name: "בלי לשמור" }).click();
      await press(page, "אישור ההצעה"); await stateOf(page, "approved"); await runCheck(uid, calendar); await wake(page); await page.getByText("היומן לא היה זמין, ולכן לא עודכן").waitFor();
      assert.equal(calendar.writes, 0); await press(page, "ביטול האישור"); await stateOf(page, "cancelled");
      // אישור מלפני הביצוע האוטומטי
      await save("proposals/old", { ...PROPOSAL, status: "approved", decidedAt: ago(700), createdAt: new Date() }); await page.reload(); await page.goto(`${app.url}#/agent/proposal/old`); await page.getByText("לא תבוצע לבד").waitFor();
      await runCheck(uid, calendar); assert.equal((await documentsOf(email))["proposals/old"].status.stringValue, "approved");
    } finally { await calendar.stop(); }
  });

  test("הסוכן: מענה לשאלה במקלדת, ותשובה אחת בלבד (AGT-11)", async () => {
    const { page, email } = await agentAccount({ "agentQuestions/q1": { question: "בוקר או ערב?", why: "שניהם פנויים", createdAt: ago(5) }, "agentRuns/r1": RUN });
    await page.getByRole("link", { name: "לשאלה" }).focus(); await page.keyboard.press("Enter"); await at(page, "agent");
    await checkPage(page, "שאלה"); await large(page, "שאלה");
    await press(page, "שליחת התשובה"); await page.getByText("צריך לכתוב תשובה").waitFor();
    await page.keyboard.type("רק בבוקר"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    await stateOf(page, "waiting"); // התשובה מפעילה תכנון חדש
    assert.equal((await documentsOf(email))["agentQuestions/q1"].answer.stringValue, "רק בבוקר");
    assert.equal(await page.locator("#answer").count(), 0);
  });

  test("הסוכן: יומן ריצות וזיכרון, מהפרופיל (AGT-08, AGT-09)", async () => {
    const note = (text) => ({ kind: "preference", text, date: TODAY, active: true, createdAt: ago(100) });
    const { page, email } = await agentAccount({ "agentRuns/r1": RUN, "agentRuns/r2": { status: "failed", code: "TIME_LIMIT", runType: "proposal", startedAt: ago(3) }, "agentRuns/t": { ...RUN, isTest: true, startedAt: ago(1) },
      "coachMemory/m1": note("מעדיפה להתאמן בערב"), "coachMemory/m2": note("עד 45 דקות"), "coachMemory/left": { ...note("נשאר ממחיקה"), active: false, editedAt: ago(60) } });
    await page.goto(`${app.url}#/profile`); await page.getByRole("link", { name: /יומן הסוכן/ }).click();
    await page.locator(".more").nth(1).waitFor();
    assert.equal(await page.locator(".more").count(), 2);
    await page.getByText("הסוכן לא סיים בזמן").waitFor();
    await page.locator(".more summary").nth(1).click();
    for (const part of ["אימונים מהשבוע", "לדחות את השבוע. לא נבחרה: יש זמן פנוי", "הברך עדיין כואבת"]) await page.getByText(part).waitFor();
    await checkPage(page, "יומן ריצות"); await large(page, "יומן ריצות");
    await page.goto(`${app.url}#/profile`); await page.getByRole("link", { name: /זיכרון המאמן/ }).click();
    await page.locator(".agent-text", { hasText: "מעדיפה להתאמן בערב" }).waitFor(); await checkPage(page, "זיכרון"); await large(page, "זיכרון");
    await page.getByRole("button", { name: "תיקון מעדיפה להתאמן בערב" }).click();
    await page.fill("#memory", "יש לי כאב בגב"); await press(page, "שמירת התיקון"); await page.getByText("לא שומרים מידע רפואי").waitFor();
    await page.fill("#memory", "מעדיפה בוקר"); await press(page, "שמירת התיקון"); await page.locator(".agent-text", { hasText: "מעדיפה בוקר" }).waitFor();
    const memory = async () => Object.fromEntries(Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("coachMemory/")).map(([path, d]) => [path.slice(12), d.active.booleanValue ? d.text.stringValue : null]));
    assert.equal((await memory()).m1, "מעדיפה בוקר");
    const remove = page.getByRole("button", { name: "מחיקה עד 45 דקות" });
    await remove.click(); await page.getByText("הרשומה נמחקה").waitFor();
    assert.equal((await memory()).m2, null); // כבר לא מגיעה לסוכן
    await press(page, "ביטול"); await remove.waitFor();
    assert.equal((await memory()).m2, "עד 45 דקות");
    await remove.click(); await page.waitForTimeout(7500);
    assert.deepEqual(await memory(), { m1: "מעדיפה בוקר" });
  });

  test("הצעה פתוחה, מתכון, יציאה וכניסה לחשבון אחר: כלום מהסוכן ומהתזונה לא נשאר (UX-07, REC-04)", async () => {
    const other = await agentAccount(); // גם הוא חשבון בדיקה, ולכן שארית הייתה נראית בו
    const { page } = await agentAccount({ "proposals/p1": PROPOSAL, "agentRuns/r1": RUN, "coachMemory/m1": { kind: "preference", text: "רק בבוקר", date: TODAY, active: true, createdAt: ago(100) } });
    const go = async (path) => { await page.goto(`${app.url}#/${path}`); await at(page, path); }, filter = () => page.locator("summary").filter({ hasText: "סינון" });
    await page.evaluate(() => { window.sameDocument = true; }); // בלי טעינה מחדש, שהייתה מנקה את הזיכרון במקום הקוד
    await page.getByRole("link", { name: "לצפייה בהצעה" }).click(); await page.getByRole("button", { name: "אישור ההצעה" }).waitFor();
    await go("nutrition/foods"); await page.fill("#food", "בננה"); await page.locator('a[href^="#/nutrition/foods/"]').first().waitFor();
    await go("nutrition/recipes"); await filter().click(); await page.check('[value="מהיר"]');
    await page.getByRole("button", { name: "ניקוי הסינון" }).waitFor();
    await page.locator('a[href^="#/nutrition/recipes/"]').first().click(); await page.getByRole("heading", { name: "מרכיבים" }).waitFor();
    await logout(page);
    assert.equal(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).match(/אימון אחד קצר|רק בבוקר|מהיר|בננה/)), null);
    await login(page, other.email); await at(page, "today"); await page.waitForSelector(".hero");
    await page.waitForTimeout(500);
    assert.equal(await page.locator(".state").count(), 0);
    await go("agent"); await stateOf(page, "idle"); assert.equal(await page.getByText("אימון אחד קצר").count(), 0);
    await go("agent/proposal/p1"); await page.getByText("ההצעה לא נמצאה").waitFor();
    await go("agent/runs"); await page.getByText("עוד לא היו ריצות").waitFor();
    await go("agent/memory"); await page.getByRole("heading", { name: "הזיכרון ריק" }).waitFor();
    await go("nutrition/recipes"); await page.getByText("102 מתכונים", { exact: true }).waitFor();
    assert.equal(await page.locator("details.more[open]").count(), 0);
    assert.equal(await page.locator("main input:checked").count(), 0);
    assert.equal(await page.getByRole("button", { name: "ניקוי הסינון" }).isVisible(), false);
    await go("nutrition/foods"); assert.equal(await page.inputValue("#food"), "");
    assert.ok(await page.evaluate(() => window.sameDocument));
  });

  test("הסוכן: חשבון רגיל מקבל הסבר בלבד, ואין דרך למסכים האחרים (UX-09)", async () => {
    const { page } = await signedUp(); await finish(page);
    await page.goto(`${app.url}#/coaches`); await page.getByRole("link", { name: /התאמת השבוע הבא/ }).click();
    await page.getByText("פועל רק בחשבונות הבדיקה").waitFor(); await checkPage(page, "חשבון רגיל"); await large(page, "חשבון רגיל");
    for (const path of ["agent/runs", "agent/memory", "agent/proposal/p1", "agent/x"]) { await page.goto(`${app.url}#/${path}`); await at(page, "agent"); }
    await page.goto(`${app.url}#/profile`); assert.equal(await page.getByRole("link", { name: /הסוכן|זיכרון/ }).count(), 0);
  });

  test("שבוע שבוצע מופיע ב״היום״ ובאימונים, והתוכנית הקבועה נשארת", async () => {
    const { page, email, save } = await agentAccount();
    await page.goto(`${app.url}#/workouts`);
    await page.check("[name=experience][value=some]");
    await page.getByRole("button", { name: "בניית התוכנית" }).click(); await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
    const plan = plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } }), [first] = plan.sessions, weekday = new Date(TODAY).getUTCDay();
    const session = { sessionId: first.sessionId, date: TODAY, start: "18:00", minutes: 25, exercises: first.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: 1, reps: Number(e.reps), weightKg: 0 })) };
    await save(`weekPlans/${dayAt(-weekday)}`, { weekFrom: dayAt(-weekday), weekTo: dayAt(6 - weekday), planSince: plan.basis.since, proposalId: "p1", sessions: [session] });
    await page.goto(`${app.url}#/workouts`); await page.reload();
    await page.getByText("השבוע הזה מותאם לפי הצעה שאישרת").waitFor();
    assert.equal(await page.locator('a[href^="#/workouts/session/"]').count(), 1);
    await checkPage(page, "שבוע מותאם"); await large(page, "שבוע מותאם");
    await page.goto(`${app.url}#/today`); await page.locator(".hero").getByText(/25/).first().waitFor();
    assert.equal(plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } }).sessions.length, plan.sessions.length);
  });

  // ---- אימונים ----
  const card = (page, id) => page.locator(`[data-exercise="${id}"]`);
  // כל תרגיל במסך משלו. מהסקירה עוברים בלחיצה על השורה
  const open = async (page, id) => {
    const now = await page.evaluate(() => location.hash), base = now.split("/").slice(0, 4).join("/");
    if (now.endsWith(`/exercise/${id}`)) return;
    if (now !== base) { await page.goto(`${app.url}${base}`); await at(page, base.slice(2)); }
    await card(page, id).getByRole("link").click(); await page.locator(`[data-key="${id}-title"]`).waitFor();
  };
  const overview = async (page) => { const path = (await page.evaluate(() => location.hash)).split("/").slice(1, 4).join("/"); await page.goto(`${app.url}#/${path}`); await at(page, path); };
  const main = (page) => page.locator("main");
  const saveSet = async (page, id, weight, reps) => { await open(page, id); if (weight !== null) await page.fill(`#${id}-weight`, String(weight)); await page.fill(`#${id}-reps`, String(reps)); await main(page).getByRole("button", { name: /^שמיר(ה של|ת)/ }).click(); };
  const synced = (page) => page.getByText("נשמר", { exact: true }).waitFor();
  const workoutsOf = async (email) => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("workouts/")).map(([, d]) => plain({ mapValue: { fields: d } }));
  const plain = (v) => (v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)])) : v.arrayValue ? (v.arrayValue.values ?? []).map(plain) : Object.values(v)[0]);
  async function planned(options, experience = "some") {
    const { page, email } = await signedUp(options);
    await finish(page);
    await page.getByRole("link", { name: "לבניית התוכנית" }).click(); await at(page, "workouts");
    await page.check(`[name=experience][value=${experience}]`); await press(page, "בניית התוכנית");
    await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
    return { page, email };
  }
  async function started(options) {
    const made = await planned(options);
    await made.page.getByRole("link", { name: /כל הגוף.*דגש על סקוואט/ }).click();
    await press(made.page, "להתחיל את האימון"); await made.page.locator(".set-now").waitFor();
    return made;
  }

  test("משאלון לתוכנית: שאלת ניסיון, ארבעת הנתונים והנחיות (WRK-01, WRK-02, WRK-08)", async () => {
    const { page, email } = await signedUp();
    await finish(page);
    await page.goto(`${app.url}#/workouts`); await press(page, "בניית התוכנית");
    assert.match(await page.locator("#experience-problem").textContent(), /לבחור תשובה/);
    await checkPage(page, "שאלת ניסיון");
    await page.check("[name=experience][value=new]"); await press(page, "בניית התוכנית");
    await page.getByRole("link", { name: /כל הגוף יום ראשון, דגש על סקוואט/ }).waitFor();
    await page.getByRole("link", { name: /כל הגוף יום רביעי, דגש על ישבן/ }).click();
    await page.getByText(/דגש על ישבן\. יום רביעי/).waitFor();
    const text = await page.locator("main").textContent();
    assert.match(text, /היפ ת'ראסט.*2 סטים × 8 חזרות.*מנוחה 120 שניות/); // מתחילה: 2 סטים
    assert.match(text, /5 דקות של תנועה קלה/);
    await page.getByText("איך עושים את התרגיל").first().click();
    for (const part of ["ביצוע", "נשימה", "דגשים", "טעויות נפוצות"]) await page.getByRole("heading", { name: part }).first().waitFor();
    await checkPage(page, "אימון מהתוכנית");
    const plan = plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } });
    assert.deepEqual([plan.basis.experience, plan.sessions.length, plan.sessions[0].exercises[0].exerciseId], ["new", 2, "goblet-squat"]);
    // שינוי ניסיון, ו"ביטול" שמחזיר
    await page.goto(`${app.url}#/workouts`); await page.getByText(/^ניסיון:/).click();
    await page.check("[name=experience][value=some]"); await press(page, "שמירה");
    await page.getByText("התוכנית עודכנה.").waitFor();
    const sets = async () => plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } }).sessions[0].exercises[0].sets;
    assert.equal(await sets(), "3");
    await press(page, "ביטול"); await page.getByText(/^ניסיון: אני בתחילת הדרך/).waitFor(); assert.equal(await sets(), "2");
    // שינוי ימים בשאלון: מוצע עדכון, ולא קורה לבד
    await page.goto(`${app.url}#/start/schedule`); await at(page, "start/schedule");
    await answer(page, "schedule", async () => { await page.uncheck('[name=days][value="0"]'); await page.check('[name=days][value="1"]'); });
    for (const step of ["types", "gym", "pain", "coach"]) await answer(page, step);
    await at(page, "today"); await page.goto(`${app.url}#/workouts`);
    await page.getByText("התשובות בשאלון השתנו").waitFor(); await page.getByRole("link", { name: /יום ראשון/ }).waitFor();
    await press(page, "עדכון התוכנית"); await page.getByRole("link", { name: /כל הגוף יום שני, דגש על סקוואט/ }).waitFor();
  });

  test("ימים של יוגה ופילאטיס מופיעים, ובלי ימים אין תוכנית מומצאת", async () => {
    const { page, email } = await signedUp();
    await answer(page, "name"); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
    for (const step of ["body", "composition", "goal", "schedule"]) await answer(page, step);
    await answer(page, "types", async () => { await page.check("[value=yoga]"); await page.check("[value=machines]"); });
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    await page.goto(`${app.url}#/workouts`); await page.getByText("חסרים ימי האימון").waitFor();
    assert.ok(!("trainingPlan/current" in await documentsOf(email)));
    await page.getByRole("link", { name: "להשלמה בשאלון" }).click();
    await answer(page, "schedule", async () => { await page.check('[name=days][value="1"]'); await page.check('[name=days][value="4"]'); });
    for (const step of ["types", "pain", "coach"]) await answer(page, step);
    await at(page, "today"); await page.goto(`${app.url}#/workouts`); await press(page, "בניית התוכנית");
    await page.getByText("יום שני, לבחירת סרטון").waitFor(); await page.getByText("יום חמישי, אימון בסטודיו").waitFor();
    await checkPage(page, "בלי חדר כושר");
  });

  // סרטונים (WRK-06). כל פנייה ל-YouTube נרשמת
  const youtube = (page) => { const seen = []; page.on("request", (r) => { if (/youtube|ytimg/.test(new URL(r.url()).host)) seen.push(r); }); return seen; };
  const agree = (page) => press(page, "מסכימים, לסרטונים");
  const shown = (page) => page.locator(".video").evaluateAll((all) => all.map((x) => x.dataset.id));
  const openFilter = (page) => page.locator("summary").filter({ hasText: "סינון" }).click();
  const videosOpen = async (page, path = "workouts/videos") => { await page.goto(`${app.url}#/${path}`); await at(page, "workouts/videos"); await page.getByRole("heading", { name: "סרטונים", exact: true }).waitFor(); };

  test("סרטונים: הסכמה, סינון, ניקוי, אין תוצאות וחזרה לאותו מקום (WRK-06)", async () => {
    const { page } = await signedUp(), seen = youtube(page); await finish(page);
    await page.goto(`${app.url}#/workouts`); await page.getByRole("link", { name: /סרטונים/ }).click(); await at(page, "workouts/videos");
    await page.getByRole("heading", { name: "לפני שממשיכים" }).waitFor(); await checkPage(page, "הסכמה");
    await page.goto(`${app.url}#/workouts/videos/u1zhPBMSMjk`); await page.getByRole("heading", { name: "לפני שממשיכים" }).waitFor();
    assert.equal(seen.length, 0); // לפני ההסכמה שום דבר לא נטען
    await videosOpen(page); await agree(page); await page.getByText("94 סרטונים", { exact: true }).waitFor();
    assert.equal((await shown(page)).length, 94);
    await page.waitForTimeout(300);
    assert.ok(seen.length > 0 && seen.length < 60, `${seen.length} תמונות`); assert.ok(seen.every((r) => r.url().startsWith("https://i.ytimg.com/vi/")));
    const first = page.locator(".video").first();
    assert.match(await first.innerText(), /הסרטון של Move With Nicole/);
    assert.match(await first.locator(".yt").getAttribute("href"), /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/); assert.equal(await first.locator(".yt").getAttribute("rel"), "noopener");
    assert.match(await page.locator('[data-id="2mkR5LPhOC4"], .video').first().innerText(), /דקות · /);
    assert.equal(await page.locator(".video").filter({ hasText: "הרמה: הערכה שלנו" }).count(), 36);
    await checkPage(page, "סרטונים");
    await page.evaluate(() => scrollTo(0, 0)); await openFilter(page);
    await page.getByLabel("כוח עם משקולות").check(); await page.getByText("12 סרטונים", { exact: true }).waitFor();
    await page.getByLabel("עברית", { exact: true }).focus(); await page.keyboard.press("Space"); // גם במקלדת
    await page.getByText("אין סרטון שמתאים לכל הסינון").waitFor(); await checkPage(page, "אין תוצאות");
    await press(page, "בלי סינון לפי סוג (20)"); await page.getByText("20 סרטונים", { exact: true }).waitFor();
    // חזרה מסרטון: אותו סינון, והמיקוד על אותו כרטיס
    const id = (await shown(page))[5]; await page.locator(`[data-key="${id}"]`).click(); await at(page, `workouts/videos/${id}`);
    await page.getByRole("button", { name: "חזרה לסרטונים" }).click(); await at(page, "workouts/videos"); await page.getByText("20 סרטונים", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), id);
    await press(page, "ניקוי הסינון"); assert.equal((await shown(page)).length, 94); assert.equal(await page.getByRole("button", { name: "ניקוי הסינון" }).isVisible(), false);
    // יציאה מוחקת את ההסכמה
    await logout(page); assert.equal(await page.evaluate(() => localStorage.getItem("liftn-videos")), null);
  });

  test("סרטון: הנגן נטען רק אחרי לחיצה, עם referrer, ברוחב מלא ובלי כיסוי. תקלה ומזהה זר (WRK-06)", async () => {
    const { page } = await signedUp(), seen = youtube(page); await finish(page); await videosOpen(page); await agree(page);
    const players = () => seen.filter((r) => r.url().includes("nocookie"));
    await page.goto(`${app.url}#/workouts/videos/u1zhPBMSMjk`); await page.getByText("בלחיצה הסרטון נטען מ-YouTube, ו-Google מקבלת מידע על הצפייה.").waitFor();
    await checkPage(page, "סרטון"); assert.equal(players().length, 0); assert.equal(await page.locator("iframe").count(), 0);
    await press(page, "הפעלת הסרטון"); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor();
    assert.match(players()[0].url(), /^https:\/\/www\.youtube-nocookie\.com\/embed\/u1zhPBMSMjk\?/); assert.equal((await players()[0].allHeaders()).referer, app.url);
    await checkPage(page, "נגן");
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 740 }); await page.locator("iframe").scrollIntoViewIfNeeded();
      const box = await page.locator("iframe").boundingBox(); assert.ok(box.width >= 200 && box.height >= 200 && box.width <= width, JSON.stringify(box));
      assert.deepEqual(await page.evaluate(() => { const r = document.querySelector("iframe").getBoundingClientRect(); return [[0.02, 0.05], [0.98, 0.05], [0.5, 0.5], [0.02, 0.95], [0.98, 0.95]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.tagName); }), Array(5).fill("IFRAME"));
    }
    assert.ok(seen.every((r) => ["i.ytimg.com", "www.youtube-nocookie.com"].includes(new URL(r.url()).host))); // בלי סקריפט ועוגיות של youtube.com
    // בלי אינטרנט
    await page.goto(`${app.url}#/workouts/videos/W9YcvvRops0`); await page.getByRole("button", { name: "הפעלת הסרטון" }).waitFor(); await app.disconnect(page);
    await press(page, "הפעלת הסרטון"); await page.getByText("הסרטון לא נטען, כי אין חיבור לאינטרנט.").waitFor();
    assert.equal(await page.getByRole("link", { name: /^לפתיחה ב-YouTube/ }).getAttribute("href"), "https://www.youtube.com/watch?v=W9YcvvRops0"); await checkPage(page, "סרטון בלי חיבור");
    await app.disconnect(page, false); await press(page, "ניסיון נוסף"); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor();
    // נגן שלא עונה
    await page.context().route("https://www.youtube-nocookie.com/**", () => {});
    await page.goto(`${app.url}#/workouts/videos/nafCdLpb6_E`); await press(page, "הפעלת הסרטון"); await page.getByText(/הסרטון עוד לא נטען/).waitFor({ timeout: 20000 });
    const before = seen.length; await page.goto(`${app.url}#/workouts/videos/aaaaaaaaaaa`); await at(page, "workouts/videos"); assert.ok(seen.slice(before).every((r) => !r.url().includes("aaaaaaaaaaa")));
  });

  // הדגמות (WRK-11)
  const watch = (page) => page.getByRole("button", { name: "לצפייה בהדגמה", exact: true });
  const guide = (page, id) => page.locator(`[data-key="${id}-guide"] > summary`).click();
  const overPlayer = (page) => page.evaluate(() => { const r = document.querySelector("iframe").getBoundingClientRect(), found = []; for (const x of [0.02, 0.5, 0.98]) for (const y of [0.03, 0.5, 0.97]) found.push(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.tagName); return found.filter((tag) => tag !== "IFRAME"); });

  test("הדגמה באימון פעיל: הסכמה, לחיצה, לופ ועצירה. הטיימר, הסט שהוקלד והנגן נשמרים (WRK-11, WRK-12)", async () => {
    const { page } = await started(), seen = youtube(page), id = "goblet-squat", frames = page.locator("iframe");
    await saveSet(page, id, 10, 8); await page.locator(".rest").waitFor();
    const ends = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([key]) => /rest/.test(key)))), before = await ends(); assert.match(before, /endsAt/);
    await page.fill(`#${id}-weight`, "37.5"); await page.fill(`#${id}-reps`, "7");
    const kept = async (name) => { assert.equal(await ends(), before, name); assert.ok(await page.locator(".rest").isVisible()); assert.deepEqual([await page.inputValue(`#${id}-weight`), await page.inputValue(`#${id}-reps`)], ["37.5", "7"], name); };
    await guide(page, id); await watch(page).waitFor(); await main(page).getByText("How to do a Goblet Squat | Proper Form & Technique | NASM").waitFor();
    assert.equal(await page.locator(".demo .yt").getAttribute("href"), "https://www.youtube.com/watch?v=nfX7IFK9UNI"); await checkPage(page, "הדגמה לפני לחיצה");
    // לחיצה בלי הסכמה מציגה רק את ההסכמה
    await watch(page).click(); await page.getByRole("heading", { name: "לפני שממשיכים" }).waitFor(); await checkPage(page, "הסכמה להדגמה");
    await press(page, "לא עכשיו"); await watch(page).click(); assert.equal(seen.length, 0);
    // ההסכמה עצמה מפעילה, בלי לחיצה נוספת. בלי חיבור: ההודעה, והכפתור חוזר
    await kept("לפני הסכמה"); await press(page, "מסכימים, לצפייה בהדגמה"); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor(); await kept("הפעלה"); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), `${id}-demo-stop`);
    assert.equal(seen.length, 1); assert.equal(seen[0].url(), "https://www.youtube-nocookie.com/embed/nfX7IFK9UNI?autoplay=1&loop=1&playlist=nfX7IFK9UNI&mute=1&playsinline=1&hl=he"); assert.equal((await seen[0].allHeaders()).referer, app.url);
    assert.equal(await main(page).getByRole("heading", { name: "ביצוע" }).isVisible(), true);
    await checkPage(page, "הדגמה מתנגנת");
    await press(page, "עצירה"); assert.equal(await frames.count(), 0); await kept("עצירה"); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), `${id}-demo`);
    // שמירת סט בזמן הדגמה: הנגן לא נטען מחדש, והודעת "ביטול" לא מכסה אותו
    await watch(page).click(); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor(); const loads = seen.length;
    for (const [width, height] of [[360, 640], [360, 740], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.fill(`#${id}-weight`, "20"); await page.fill(`#${id}-reps`, "9"); await page.keyboard.press("Enter"); await page.getByText(/^סט \d נשמר/).waitFor();
      const seenUndo = await page.getByRole("button", { name: "ביטול", exact: true }).evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }); assert.ok(seenUndo, `${width}×${height}: ביטול לא נראה`);
      for (const block of ["start", "center", "end"]) { await page.locator("iframe").evaluate((x, at) => x.scrollIntoView({ block: at, behavior: "instant" }), block); assert.deepEqual(await overPlayer(page), [], `${width}×${height} ${block}`); }
      const box = await frames.boundingBox(); assert.ok(box.width >= 200 && box.height >= 200 && box.width <= width, JSON.stringify(box));
      const stopBox = await page.getByRole("button", { name: "עצירה", exact: true }).boundingBox(); assert.ok(stopBox.y >= box.y + box.height && stopBox.y + stopBox.height - box.y <= height, `${width}×${height}: עצירה לא נראית עם הנגן`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await press(page, "ביטול");
    }
    assert.equal(seen.length, loads);
    // סגירת ההסבר ומעבר לתרגיל אחר מסירים את הנגן. "ביטול" ממשיך להופיע במסך הבא
    await guide(page, id); await frames.waitFor({ state: "detached" }); await guide(page, id); await watch(page).click(); await frames.waitFor();
    await page.fill(`#${id}-weight`, "20"); await page.fill(`#${id}-reps`, "9"); await page.keyboard.press("Enter"); await page.getByText(/^סט \d נשמר/).waitFor();
    await page.getByRole("link", { name: "לתרגיל הבא" }).click(); await page.getByRole("heading", { name: "לחיצת חזה עם משקולות" }).waitFor();
    assert.equal(await frames.count(), 0); assert.ok(await page.getByRole("button", { name: "ביטול", exact: true }).isVisible());
    assert.ok(seen.every((r) => new URL(r.url()).host === "www.youtube-nocookie.com"));
    // החיבור נותק אחרי שההסכמה הוצגה
    await page.evaluate(() => localStorage.removeItem("liftn-videos")); await page.reload(); await guide(page, "dumbbell-bench-press"); await watch(page).click(); const loaded = seen.length;
    await app.disconnect(page); await press(page, "מסכימים, לצפייה בהדגמה"); await page.getByText("אין חיבור לאינטרנט, ולכן ההדגמה לא נטענת.").waitFor(); assert.ok(await watch(page).isVisible()); assert.equal(seen.length, loaded);
    await app.disconnect(page, false); await watch(page).click(); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor();
  });

  test("הדגמה בפרטי האימון: אחת בכל פעם, בלי חיבור, נגן שלא עונה, והסכמה משותפת לסרטונים (WRK-11)", async () => {
    const { page } = await planned(), seen = youtube(page), frames = page.locator("iframe");
    // הסכמה לנוסח הקודם, שלא כלל הדגמות, לא מספיקה
    await page.evaluate(() => localStorage.setItem("liftn-videos", "1")); await videosOpen(page); await page.getByRole("heading", { name: "לפני שממשיכים" }).waitFor(); assert.equal(seen.length, 0);
    await agree(page); await page.getByText("94 סרטונים", { exact: true }).waitFor();
    await page.goto(`${app.url}#/workouts/session/full-a`); await page.getByRole("heading", { name: "התרגילים" }).waitFor(); await page.waitForTimeout(300); const before = seen.length;
    const ids = await page.locator("details[data-key$='-guide']").evaluateAll((all) => all.map((x) => x.dataset.key.replace("-guide", ""))); assert.ok(ids.length >= 5);
    await guide(page, ids[0]); await guide(page, ids[1]); assert.equal(await watch(page).count(), 2); assert.equal(seen.length, before);
    await watch(page).first().click(); await frames.waitFor(); await page.frameLocator("iframe").getByText("נגן מדומה").waitFor(); assert.deepEqual(await overPlayer(page), []); await checkPage(page, "הדגמה בפרטי האימון");
    await watch(page).click(); await page.locator(`[data-key="${ids[1]}-guide"] iframe`).waitFor(); assert.equal(await frames.count(), 1);
    await guide(page, ids[2]); await frames.waitFor({ state: "detached" });
    await app.disconnect(page); await watch(page).first().click(); await page.getByText("אין חיבור לאינטרנט, ולכן ההדגמה לא נטענת.").waitFor(); assert.equal(await frames.count(), 0);
    assert.ok(await main(page).getByRole("heading", { name: "ביצוע" }).first().isVisible()); await checkPage(page, "הדגמה בלי חיבור"); await app.disconnect(page, false);
    await page.context().route("https://www.youtube-nocookie.com/**", () => {});
    await watch(page).first().click(); await page.getByText(/ההדגמה עוד לא נטענה/).waitFor({ timeout: 20000 }); assert.match(await page.getByRole("link", { name: /^לפתיחה ב-YouTube/ }).getAttribute("href"), /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    await press(page, "עצירה"); assert.equal(await page.getByText(/ההדגמה עוד לא נטענה/).count(), 0);
  });

  test("סרטונים: כניסה מהתוכנית, כאב ותוכנית קלה (WRK-06, SAF)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email);
    const text = (x) => ({ stringValue: x }), pain = { arrayValue: { values: [{ mapValue: { fields: { area: text("knee") } } }] } };
    const checked = () => page.locator("form.inside input:checked").evaluateAll((all) => all.map((x) => x.value));
    await videosOpen(page, "workouts/videos/type/home-pilates"); await agree(page); await page.getByText("24 סרטונים", { exact: true }).waitFor(); assert.deepEqual(await checked(), ["פילאטיס"]);
    await videosOpen(page, "workouts/videos/type/yoga"); await page.getByText("39 סרטונים", { exact: true }).waitFor(); assert.equal(await page.locator(".notice").count(), 0);
    await put(`users/${uid}/workouts/p1`, { date: text(todayInIsrael()), sessionId: text("full-a"), name: text("כל הגוף"), status: text("done"), startedAt: { integerValue: Date.now() }, exercises: { arrayValue: {} }, pain });
    await page.reload(); await page.locator(".notice").getByText(/דיווחת על כאב \(ברך\)/).waitFor();
    assert.deepEqual(await checked(), ["מתחילות", "כל הרמות"]); await page.getByText("53 סרטונים", { exact: true }).waitFor();
    const order = await page.locator(".video").evaluateAll((all) => all.map((x) => x.textContent.includes("הערכה שלנו"))); assert.deepEqual(order, [...order].sort((a, b) => a - b));
    await openFilter(page); await page.getByRole("checkbox", { name: "כל הרמות" }).uncheck(); await page.getByText("25 סרטונים", { exact: true }).waitFor(); await checkPage(page, "סרטונים עם כאב");
    await page.locator(".video .main").first().click(); await page.locator(".notice").getByText(/דיווחת על כאב/).waitFor();
    // תוכנית קלה, לפי השאלון
    const other = await signedUp(); await finish(other.page, { safety: "yes" }); await videosOpen(other.page); await agree(other.page);
    await other.page.locator(".notice").getByText(/זו גרסה קלה/).waitFor(); await other.page.getByText("53 סרטונים", { exact: true }).waitFor();
  });

  test("אימון מלא: רישום, תיקון, מחיקה, ״ביטול״, סיום ו״בפעם הקודמת״ (WRK-03, WRK-04, UX-01)", async () => {
    const { page, email } = await started();
    assert.match(await main(page).textContent(), /עוד אין רישום קודם\. כדאי לבחור משקל קל ונוח/);
    assert.equal(await page.inputValue("#goblet-squat-weight"), ""); // לא מציעים מספר
    await saveSet(page, "goblet-squat", 12.5, "");
    assert.match(await page.locator("#goblet-squat-reps-problem").textContent(), /מספר שלם/);
    await saveSet(page, "goblet-squat", 12.5, 10);
    await main(page).getByText("12.5 ק״ג × 10 חזרות").waitFor();
    // מקלדת: Enter שומר, והמיקוד נשאר בשדה (UX-04)
    await page.fill("#goblet-squat-reps", "8"); await page.keyboard.press("Enter");
    await main(page).getByText("12.5 ק״ג × 8 חזרות").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.id), "goblet-squat-weight");
    // "ביטול" מחזיר במדויק
    await press(page, "ביטול");
    assert.equal(await main(page).getByText("12.5 ק״ג × 8 חזרות").count(), 0);
    await saveSet(page, "goblet-squat", 14, 9);
    await page.getByRole("button", { name: /סט 2.*בוצע\. תיקון/ }).click();
    assert.equal(await page.inputValue("#goblet-squat-weight"), "14");
    await page.fill("#goblet-squat-weight", "13"); await press(page, "שמירת התיקון");
    await main(page).getByText("13 ק״ג × 9 חזרות").waitFor();
    await page.getByRole("button", { name: /סט 1.*בוצע\. תיקון/ }).click(); await press(page, "מחיקת הסט");
    await page.getByText("סט 1 נמחק.").waitFor(); await press(page, "ביטול");
    await main(page).getByText("12.5 ק״ג × 10 חזרות").waitFor();
    // בלי משקל, ולכל צד
    await saveSet(page, "seated-row", "", 10); await main(page).getByText("בלי משקל, 10 חזרות").waitFor();
    assert.equal(await page.locator("#dead-bug-weight").count(), 0);
    await saveSet(page, "dead-bug", null, 8); await main(page).getByText("8 חזרות לכל צד", { exact: true }).waitFor();
    await checkPage(page, "רישום");
    await page.reload(); await main(page).getByText("8 חזרות לכל צד", { exact: true }).waitFor(); // רענון באמצע
    // הסקירה: כמה סטים מתוך כמה, ומעבר לתרגיל הבא ולקודם
    await overview(page);
    assert.deepEqual(await page.locator("[data-exercise] .count").allTextContents(), ["2 מתוך 3סטים", "0 מתוך 3סטים", "0 מתוך 3סטים", "1 מתוך 3סטים", "0 מתוך 3סטים", "1 מתוך 3סטים"]);
    await checkPage(page, "סקירה");
    await open(page, "goblet-squat"); assert.equal(await page.getByRole("link", { name: /לתרגיל הקודם/ }).count(), 0);
    await page.getByRole("link", { name: "לתרגיל הבא" }).click(); await page.getByRole("heading", { name: "לחיצת חזה עם משקולות" }).waitFor();
    await page.getByRole("link", { name: "לתרגיל הקודם: סקוואט גביע" }).click(); await page.getByRole("heading", { name: "סקוואט גביע" }).waitFor();
    await open(page, "dead-bug"); await page.getByRole("link", { name: "לסקירת האימון", exact: true }).click(); await page.getByText("האימון פתוח").waitFor();
    await press(page, "סיום האימון"); await page.getByText(/בוצע\. 4 סטים נרשמו/).waitFor(); await synced(page);
    const [saved] = await workoutsOf(email);
    assert.equal(saved.status, "done");
    assert.deepEqual(saved.exercises.map((e) => [e.exerciseId, e.sets.map((s) => [Number(s.weightKg), Number(s.reps)])]), [["goblet-squat", [[12.5, 10], [13, 9]]], ["seated-row", [[0, 10]]], ["dead-bug", [[0, 8]]]]);
    const plan = async () => plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } });
    await page.waitForTimeout(300); assert.equal(Number((await plan()).sessions[0].exercises[0].weightKg), 13); // מה שבוצע
    // בפעם הבאה
    await page.goto(`${app.url}#/workouts`); await page.getByRole("link", { name: /כל הגוף יום ראשון, דגש על סקוואט/ }).click(); await press(page, "להתחיל את האימון");
    await main(page).getByText("בפעם הקודמת: 12.5 ק״ג × 10 חזרות").waitFor();
    await overview(page); await press(page, "ביטול האימון"); await at(page, "workouts");
    assert.equal((await workoutsOf(email)).length, 1);
  });

  test("פלאנק בשניות, והחלפה אחרי סט: הסט נשאר (WRK-05)", async () => {
    const { page, email } = await started();
    await saveSet(page, "seated-row", 30, 10);
    await main(page).getByRole("link", { name: "החלפת התרגיל" }).click();
    await page.locator("[name=to]").first().waitFor();
    assert.deepEqual((await page.locator("[name=to]").evaluateAll((all) => all.map((x) => x.value))).sort(), ["dumbbell-row", "lat-pulldown"]);
    await press(page, "החלפה"); assert.match(await page.locator("#to-problem").textContent(), /לבחור תרגיל/);
    await checkPage(page, "החלפה");
    await page.check("[value=dumbbell-row]"); await page.check("[value=always]"); await press(page, "החלפה");
    await page.getByRole("heading", { name: "חתירה עם משקולת" }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "חתירה עם משקולת");
    assert.match(await main(page).textContent(), /2 סטים × 8 חזרות לכל צד/);
    await open(page, "seated-row"); assert.match(await main(page).textContent(), /הוחלף בחתירה עם משקולת.*30 ק״ג × 10 חזרות/);
    await open(page, "dead-bug");
    // דד באג לפלאנק
    await main(page).getByRole("link", { name: "החלפת התרגיל" }).click(); await page.check("[value=plank]"); await page.check("[value=today]"); await press(page, "החלפה");
    await page.getByRole("heading", { name: "פלאנק" }).waitFor(); await overview(page); assert.equal(await card(page, "dead-bug").count(), 0);
    await saveSet(page, "plank", null, 25); await main(page).getByText("25 שניות", { exact: true }).waitFor(); await synced(page);
    const [saved] = await workoutsOf(email), plan = plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } });
    assert.deepEqual(saved.exercises.filter((e) => e.sets.length).map((e) => [e.exerciseId, Number(e.sets[0].reps)]), [["seated-row", 10], ["plank", 25]]);
    assert.deepEqual(plan.sessions[0].exercises.map((e) => e.exerciseId), ["goblet-squat", "dumbbell-bench-press", "romanian-deadlift", "dumbbell-row", "shoulder-press", "dead-bug"]);
  });

  test("כאב: הפניה לאיש מקצוע, אזהרה מעל הפעם הקודמת, ו״ביטול״ (WRK-09, SAF-05)", async () => {
    const { page, email } = await started();
    await saveSet(page, "goblet-squat", 10, 10); await overview(page); await press(page, "סיום האימון"); await synced(page);
    await page.goto(`${app.url}#/workouts`); await page.getByRole("link", { name: /כל הגוף יום ראשון, דגש על סקוואט/ }).click(); await press(page, "להתחיל את האימון");
    const report = async (area) => { await page.getByRole("link", { name: "דיווח על כאב" }).click(); await page.locator("[name=area]").first().waitFor(); await page.check(`[value=${area}]`); await press(page, "שמירת הדיווח"); await page.getByText("הדיווח נשמר.").waitFor(); };
    await report("back"); await press(page, "ביטול");
    assert.equal(await page.getByText("דיווחת על כאב").count(), 0);
    await report("knee"); await page.getByText(/דיווחת על כאב \(ברך\).*לפנות לאיש או אשת מקצוע/).waitFor();
    await saveSet(page, "goblet-squat", 12, 10);
    await main(page).getByText(/נרשם יותר מהפעם הקודמת.*הרישום נשמר/).waitFor();
    await saveSet(page, "dumbbell-bench-press", 12, 10); assert.equal(await main(page).getByText("דווח כאב").count(), 0);
    await checkPage(page, "אימון עם כאב");
    await overview(page); await press(page, "סיום האימון"); await synced(page); await page.waitForTimeout(300);
    const saved = (await workoutsOf(email)).find((w) => w.pain.length), plan = plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } });
    assert.deepEqual([saved.pain, saved.exercises[0].sets[0].weightKg], [[{ area: "knee" }], "12"]);
    assert.deepEqual(plan.sessions[0].exercises.slice(0, 2).map((e) => e.weightKg), ["10", "12"]); // בברך לא עולה
    // כאב בגב: גוד מורנינג לא מוצע
    const options = async () => { await page.goto(`${app.url}#/workouts`); await page.getByRole("link", { name: /כל הגוף יום רביעי, דגש על ישבן/ }).click(); await press(page, "להתחיל את האימון"); await page.getByRole("heading", { name: "היפ ת'ראסט" }).waitFor(); await main(page).getByRole("link", { name: "החלפת התרגיל" }).click(); await page.locator("[name=to]").first().waitFor(); return page.locator("[name=to]").evaluateAll((all) => all.map((x) => x.value)); };
    assert.ok((await options()).includes("good-morning")); await page.getByText("קל מאוד").waitFor();
    await page.getByRole("link", { name: "לאימון" }).click(); await report("back"); await open(page, "hip-thrust");
    await main(page).getByRole("link", { name: "החלפת התרגיל" }).click(); await page.locator("[name=to]").first().waitFor();
    assert.equal(await page.locator("[value=good-morning]").count(), 0);
  });

  test("בלי אינטרנט: רישום, פתיחה מחדש וסנכרון בלי כפילות (WRK-03, UX-05)", async () => {
    const { page, email } = await started({ worker: true });
    await saveSet(page, "goblet-squat", 10, 10); await synced(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.waitForTimeout(1500);
    await app.disconnect(page);
    await saveSet(page, "goblet-squat", 10, 9); await page.getByText("נשמר בטלפון, מחכה לחיבור").waitFor();
    await page.reload(); // האפליקציה נפתחת בלי רשת
    await main(page).getByText("10 ק״ג × 9 חזרות").waitFor();
    await saveSet(page, "goblet-squat", 10, 8);
    await open(page, "romanian-deadlift"); await main(page).getByRole("link", { name: "החלפת התרגיל" }).click(); await page.locator("[name=to]").first().waitFor();
    assert.equal(await page.locator("[value=good-morning]").count(), 0); // בלי חיבור לא ידוע אם יש כאב
    await page.goto(`${app.url}#/today`); await page.getByText("אימון פתוח").waitFor(); assert.match(await main(page).textContent(), /נועה/);
    // השאלון צריך חיבור
    await page.goto(`${app.url}#/start/name`); await page.getByRole("heading", { name: "הנתונים לא נטענו" }).waitFor();
    // יציאה: אזהרה לפני שהרישום נמחק
    await page.goto(`${app.url}#/settings`); await press(page, "יציאה");
    await page.getByRole("heading", { name: "יש רישום שעוד לא נשלח" }).waitFor(); await press(page, "להישאר");
    assert.equal((await workoutsOf(email))[0].exercises[0].sets.length, 1);
    await app.disconnect(page, false);
    await page.goto(`${app.url}#/workouts`); await synced(page);
    const saved = await workoutsOf(email);
    assert.deepEqual([saved.length, saved[0].exercises[0].sets.map((s) => s.reps)], [1, ["10", "9", "8"]]);
    await logout(page);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  });

  test("תוכנית של חשבון בדיקה, שלא נבנתה באפליקציה: מוצגת, וניתנת לרישום", async () => {
    const { page, email } = await signedUp(); await finish(page);
    const text = (stringValue) => ({ stringValue }), int = (integerValue) => ({ integerValue }), list = (...values) => ({ arrayValue: { values } }), map = (fields) => ({ mapValue: { fields } });
    await put(`users/${await uidOf(email)}/trainingPlan/current`, { name: text("x"), sessions: list(map({ sessionId: text("lower"), name: text("פלג גוף תחתון"), weekday: int(0), start: text("18:00"), minutes: int(60), exercises: list(map({ exerciseId: text("squat"), name: text("סקוואט"), region: text("lower"), sets: int(3), reps: int(10), weightKg: int(40), restSec: int(90) })) })) });
    await page.reload(); await page.goto(`${app.url}#/workouts`); await page.getByText("לא נבנתה מהשאלון").waitFor();
    await page.getByRole("link", { name: /פלג גוף תחתון/ }).click(); await page.getByText("איך עושים").click(); await page.getByText("אין עוד הנחיות").waitFor();
    await press(page, "להתחיל את האימון"); await saveSet(page, "squat", 40, 10); await synced(page); await overview(page);
    await press(page, "סיום האימון"); await synced(page); assert.equal((await workoutsOf(email))[0].exercises[0].exerciseId, "squat");
  });

  // ---- טיימר המנוחה (WRK-12) ----
  const restKept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("liftn-rest")));
  test("טיימר: מתחיל אחרי סט, נשאר מדויק ברענון ובמעבר מסך, ולא חוסם רישום (WRK-12)", async () => {
    const { page, email } = await started(), box = page.locator("section[aria-label=מנוחה]"), timer = page.getByRole("timer");
    await page.evaluate(() => { window.buzz = 0; navigator.vibrate = () => { window.buzz++; return true; }; });
    assert.equal(await box.count(), 0);
    await saveSet(page, "goblet-squat", 10, 8); await box.getByText("לנשום ולהתרווח").waitFor();
    const first = await restKept(page);
    assert.deepEqual([first.total, first.exerciseId, first.set], [120, "goblet-squat", 0]);
    assert.match(await timer.textContent(), /^(2:00|1:5\d)$/);
    await checkPage(page, "מנוחה");
    // ביטול של הסט עוצר, ותיקון לא מתחיל מחדש
    await press(page, "ביטול"); assert.equal(await box.count(), 0); assert.equal(await restKept(page), null);
    await saveSet(page, "goblet-squat", 10, 8); const kept = await restKept(page);
    await page.getByRole("button", { name: /סט 1.*בוצע\. תיקון/ }).click(); await page.fill("#goblet-squat-reps", "9"); await press(page, "שמירת התיקון");
    assert.equal((await restKept(page)).endsAt, kept.endsAt);
    // תרגיל אחר, הסקירה ורענון: אותה שעת סיום
    await page.getByRole("link", { name: "לתרגיל הבא" }).click(); await box.waitFor(); await overview(page); await box.waitFor();
    await page.reload(); await box.waitFor(); assert.equal((await restKept(page)).endsAt, kept.endsAt);
    await press(page, "עוד 15 שניות"); assert.equal((await restKept(page)).endsAt, kept.endsAt + 15000);
    // הסוף: הודעה ורטט אחד
    await page.evaluate(() => { window.buzz = 0; navigator.vibrate = () => { window.buzz++; return true; }; const rest = JSON.parse(localStorage["liftn-rest"]); rest.endsAt = Date.now() + 1500; localStorage["liftn-rest"] = JSON.stringify(rest); });
    await open(page, "goblet-squat"); await box.getByText("אפשר להמשיך לסט הבא").waitFor(); await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => window.buzz), 1);
    await press(page, "לסגור"); assert.equal(await box.count(), 0);
    // דילוג, ומחיקת הסט שהתחיל את המנוחה
    await saveSet(page, "goblet-squat", 10, 8); await press(page, "לדלג"); assert.equal(await restKept(page), null);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "H1");
    await saveSet(page, "goblet-squat", 10, 7); await box.waitFor();
    await page.getByRole("button", { name: /סט 3.*בוצע\. תיקון/ }).click(); await press(page, "מחיקת הסט"); assert.equal(await box.count(), 0);
    // לא נשמר בחשבון
    await synced(page); assert.ok(!/endsAt|restBox|liftn-rest/.test(JSON.stringify(await documentsOf(email))));
    await saveSet(page, "goblet-squat", 10, 7); await box.waitFor(); await synced(page); await logout(page);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  });

  test("טיימר: לא מתחיל אחרי הסט האחרון של התרגיל האחרון (WRK-12)", async () => {
    const { page } = await started(), box = page.locator("section[aria-label=מנוחה]");
    await saveSet(page, "dead-bug", null, 8); await box.waitFor(); await saveSet(page, "dead-bug", null, 8); await box.waitFor();
    await saveSet(page, "dead-bug", null, 8); await page.getByText("סט 3 נשמר").waitFor(); assert.equal(await box.count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "לסקירת האימון");
    await press(page, "עוד סט"); await saveSet(page, "dead-bug", null, 8); assert.equal(await box.count(), 0);
    // הסט האחרון של תרגיל שאינו האחרון: יש מנוחה
    for (let i = 0; i < 3; i++) await saveSet(page, "seated-row", 20, 8);
    await box.waitFor(); await overview(page); await press(page, "סיום האימון"); assert.equal(await box.count(), 0); assert.equal(await restKept(page), null);
  });

  test("המשקל: פלוס ומינוס של 2.5, הקלדה, ובלי הצעה (WRK-03)", async () => {
    const { page } = await started(), weight = () => page.inputValue("#goblet-squat-weight");
    await press(page, "פחות 2.5 ק״ג"); assert.equal(await weight(), "");
    await press(page, "עוד 2.5 ק״ג"); await press(page, "עוד 2.5 ק״ג"); assert.equal(await weight(), "5");
    await page.fill("#goblet-squat-weight", "11.25"); await press(page, "עוד 2.5 ק״ג"); assert.equal(await weight(), "13.75");
    await page.fill("#goblet-squat-weight", "299"); await press(page, "עוד 2.5 ק״ג"); assert.equal(await weight(), "300");
    assert.equal(await page.inputValue("#goblet-squat-reps"), ""); // היעד כתוב, ולא ממלאים לבד
    await page.getByText("היעד: 8 חזרות").first().waitFor();
  });

  test("ביקור אחד עם חיבור: הפונטים, שתי המאמנות והתנועה נפתחים גם בלי חיבור (UX-05)", async () => {
    const { page } = await planned({ worker: true });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload(); await page.waitForTimeout(1500);
    await app.disconnect(page); await page.goto(`${app.url}#/today`); await page.reload(); await page.locator(".hero .cut").waitFor();
    const found = await page.evaluate(async () => {
      const paths = ["ui/fonts/google-sans-400-700.woff2", "ui/fonts/gveret-levin-400.woff2", "vendor/motion.js", ...["lia", "nitzan"].flatMap((c) => [`ui/photos/${c}-cutout.webp`, `ui/photos/thumb-${c}-upper.webp`, `ui/photos/thumb-${c}-legs.webp`])];
      const missing = []; for (const path of paths) if (!(await fetch(path).catch(() => null))?.ok) missing.push(path);
      await Promise.all([document.fonts.load("16px 'Google Sans'"), document.fonts.load("16px 'Gveret Levin'")]);
      return [missing, document.fonts.check("16px 'Google Sans'"), document.fonts.check("16px 'Gveret Levin'"), document.querySelector(".hero .cut").naturalWidth > 0];
    });
    assert.deepEqual(found, [[], true, true, true]);
  });

  test("המשפט של המאמנת: אין משפט כשיש כאב או בלי יעדים (BOT-06, SAF-05)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), line = page.locator(".hand");
    await page.goto(`${app.url}#/today`); await line.waitFor();
    await put(`users/${uid}/workouts/x1`, { date: { stringValue: todayInIsrael() }, sessionId: { stringValue: "full-a" }, name: { stringValue: "כל הגוף" }, status: { stringValue: "done" }, exercises: { arrayValue: {} }, pain: { arrayValue: { values: [{ mapValue: { fields: { area: { stringValue: "knee" } } } }] } } });
    await page.reload(); await page.locator(".week .done").waitFor(); assert.equal(await line.count(), 0);
    const other = await signedUp(); await finish(other.page, { safety: "yes" }); await other.page.locator(".say").waitFor();
    assert.equal(await other.page.locator(".hand").count(), 0);
  });

  test("תנועה: עובדת, והמסך זמין מיד. בהפחתת תנועה שום דבר לא זז (UX-10)", async () => {
    for (const motion of [true, false]) {
      const page = await app.open({ motion }); await fillSignup(page, { email: newEmail() }); await finish(page);
      await page.evaluate(() => { const real = Element.prototype.animate; window.moved = []; Element.prototype.animate = function (frames, ...rest) { window.moved.push(...Object.keys(Array.isArray(frames) ? frames[0] : frames)); return real.call(this, frames, ...rest); }; });
      await page.locator(".nav a").nth(4).click(); await at(page, "coaches"); await page.locator(".nav a").first().click(); await at(page, "today");
      const moved = [...new Set(await page.evaluate(() => window.moved))].filter((x) => !["easing", "composite", "offset"].includes(x)).sort();
      assert.deepEqual(moved, motion ? ["opacity", "transform"] : []);
      await page.locator(".hero .cut").waitFor(); await page.waitForTimeout(motion ? 700 : 0);
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".sheet, .cut, .spot")].map((x) => [getComputedStyle(x).opacity, getComputedStyle(x).transform])), [["1", "none"], ["1", "none"], ["1", "none"]]);
    }
  });

  test("מחשב: התפריט צמוד לתוכן ובמרכז, הכול גדול יותר ובלי גלילה לצדדים, גם בהגדלה של 200% (UX-13)", async () => {
    const { page } = await agentAccount({ "proposals/p1": PROPOSAL, "agentRuns/r1": RUN }, { width: 1440, height: 900 });
    await page.evaluate(() => localStorage.setItem("liftn-videos", "2"));
    const paths = ["today", "workouts", "workouts/videos", "nutrition", "nutrition/recipes", "nutrition/recipes/own-13", "progress", "coaches", "coaches/chat", "agent", "agent/proposal/p1", "profile", "settings", "settings/delete"];
    for (const [width, height, grow] of [[1280, 800, 1.2], [1440, 900, 1.2], [1920, 1080, 1.3], [2560, 1440, 1.45], [3840, 2160, 1.75]]) for (const zoom of [1, 2]) {
      // הגדלה בדפדפן: אותו מסך, עם חצי מהפיקסלים
      await page.setViewportSize({ width: width / zoom, height: height / zoom });
      for (const path of paths) {
        await page.goto(`${app.url}#/${path}`); await at(page, path); await page.locator("h1").waitFor(); const name = `${width}, ${zoom * 100}%: ${path}`;
        const seen = async () => page.evaluate(() => { const box = (x) => { const r = document.querySelector(x).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }; return { nav: box(".nav"), main: box("main"), side: document.documentElement.scrollWidth > innerWidth, w: innerWidth, h: innerHeight, link: document.querySelector(".nav a").getBoundingClientRect().height}; });
        await page.evaluate(() => scrollTo(0, 0)); const top = await seen(); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        for (const { nav, main: box, side, w, h } of [top, await seen()]) { // התפריט נשאר גם בסוף הדף
          assert.ok(!side, `${name}: גלילה לרוחב`); assert.ok(nav.left >= 0 && nav.right <= w && nav.top >= 0 && nav.bottom <= h, `${name}: ${JSON.stringify(nav)}`);
          if (w < 960) continue; // חלון צר: התפריט למטה, כמו בטלפון
          assert.ok(nav.left - box.right >= 16 && nav.left - box.right <= 48, `${name}: רווח ${nav.left - box.right}`);
          assert.ok(Math.abs(box.left - (w - nav.right)) <= 2, `${name}: לא במרכז`);
        }
        if (zoom === 1) assert.ok(Math.abs(top.link - 48 * grow) < 1, `${name}: ${top.link}`);
      }
      if (zoom === 1) { await page.goto(`${app.url}#/today`); await at(page, "today"); await checkPage(page, `מחשב ${width}`); }
    }
    // טאבלט רחב: בלי הגדלה, והתפריט כמו קודם
    const tablet = await app.open({ width: 1180, height: 820, touch: true }); await fillSignup(tablet, { email: newEmail() }); await finish(tablet);
    assert.deepEqual(await tablet.evaluate(() => [getComputedStyle(document.body).zoom, getComputedStyle(document.querySelector(".nav")).position]), ["1", "fixed"]);
  });

  test("כל מסך בגופן של 200%, ברוחב 360 ו-390: בלי גלילה לרוחב ובלי טקסט חתוך (UX-10)", async () => {
    const { page } = await started(), log = (await page.evaluate(() => location.hash.slice(2))), base = log.split("/exercise")[0];
    await saveSet(page, "goblet-squat", 102.25, 10);
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 780 });
      for (const path of ["today", "workouts", "workouts/session/full-a", log, base, `${base}/pain`, "nutrition", "progress", "coaches", "coaches/chat", "profile", "settings", "start/schedule", "start/coach", "workouts/videos", "workouts/videos/lmC_rTb7Ax4", "nutrition/recipes", "nutrition/recipes/nhlbi-02", "nutrition/recipes/own-01", "nutrition/foods", "nutrition/foods/15", "nutrition/target", "nutrition/menu", "nutrition/meals", "nutrition/meals/new", "nutrition/own", "nutrition/own/new", "nutrition/write", "nutrition/photo"]) {
        await page.evaluate(() => localStorage.setItem("liftn-videos", "2"));
        await page.goto(`${app.url}#/${path}`); await at(page, path); await page.locator("h1").waitFor();
        // בגודל רגיל אף מילה בכותרת לא נשברת באמצע
        assert.deepEqual(await page.evaluate(() => { const text = document.querySelector("h1").firstChild, range = document.createRange(); return [...text.data.matchAll(/\S+/g)].filter((m) => { range.setStart(text, m.index); range.setEnd(text, m.index + m[0].length); return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1; }).map((m) => m[0]); }), [], `${width}: ${path}, כותרת`);
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await page.waitForTimeout(60);
        const bad = await page.evaluate(() => [document.documentElement.scrollWidth > innerWidth && "גלילה לרוחב", ...[...document.querySelectorAll("main *, .nav *")].filter((x) => x.childNodes.length && [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && x.checkVisibility() && !x.closest(".sr-only, .label")).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 2 && (r.left < -1 || r.right > innerWidth + 1); }).map((x) => x.outerHTML.slice(0, 120))].filter(Boolean));
        assert.deepEqual(bad, [], `${width}: ${path}`);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      }
    }
  });

  // ---- תזונה ----
  const nutrition = async (page, path = "nutrition") => { await page.goto(`${app.url}#/${path}`); await at(page, path); await page.locator("h1").waitFor(); };
  test("מתכונים: סינון, אין תוצאות, מתכון, קרדיט וחזרה לאותו מקום (REC-04, REC-07, REC-08)", async () => {
    const { page } = await signedUp(); await finish(page); await nutrition(page);
    assert.equal(await page.getByRole("heading", { name: /רעיונות ל/ }).count(), 1); await checkPage(page, "תזונה");
    await page.getByRole("link", { name: /102 מתכונים/ }).click(); await at(page, "nutrition/recipes"); await page.getByText("102 מתכונים", { exact: true }).waitFor();
    await page.locator("summary").click(); await page.check('[value="ערב"]'); await page.check('[value="מהיר"]'); await page.check('[value="עתיר חלבון"]');
    await page.getByText("2 מתכונים", { exact: true }).waitFor(); assert.equal(await page.locator("li > a.row").count(), 2);
    await checkPage(page, "רשימת מתכונים"); assert.ok(!/קלוריות/.test(await page.locator("main").innerText()));
    await page.locator('[data-key="own-13"]').click(); await at(page, "nutrition/recipes/own-13"); await page.getByRole("heading", { name: "מרכיבים" }).waitFor(); // הכתובת מתחלפת לפני המסך
    const own = await page.locator("main").innerText(); for (const text of ["פסטה טונה ועגבניות", "ערכים משוערים", "חישוב שלנו לפי USDA SR28", "520", "זו לא תעודת כשרות", "מתכון של LiftN"]) assert.ok(own.includes(text), text);
    await press(page, "חזרה"); await at(page, "nutrition/recipes"); await page.getByText("2 מתכונים", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "own-13");
    await page.check('[value="חלבי"]'); await page.getByText("אין מתכון שמתאים לכל הסינון").waitFor(); await press(page, "בלי סינון לפי כשרות (2)"); await page.getByText("2 מתכונים", { exact: true }).waitFor();
    await press(page, "ניקוי הסינון"); await page.getByText("102 מתכונים", { exact: true }).waitFor();
    await nutrition(page, "nutrition/recipes/nhlbi-58"); await checkPage(page, "מתכון");
    const theirs = await page.locator("main").innerText(); for (const text of ["Recipe courtesy of Keep the Beat™, National Heart, Lung, and Blood Institute.", "תורגם והותאם על ידי LiftN", "עמוד", "ערכים משוערים"]) assert.ok(theirs.includes(text), text);
    assert.ok(!/מקור הערכים: NHLBI/.test(theirs));
    await nutrition(page, "nutrition/recipes/nhlbi-16"); await page.getByText(/גם עוף וגם רוטב דגים/).waitFor(); assert.equal(await page.getByText("ערכים משוערים").count(), 0);
    await nutrition(page, "nutrition/recipes/own-01"); await page.getByRole("heading", { name: "אפשר גם" }).waitFor();
    await page.goto(`${app.url}#/nutrition/recipes/__proto__`); await at(page, "nutrition/recipes"); await page.goto(`${app.url}#/nutrition/nothing`); await at(page, "nutrition");
  });

  test("מאכלים: חיפוש, שגיאת כתיב, יחידת מידה, מקור, תקלה בטעינה ומאכל שלא קיים (NUT-05, NUT-15, NUT-16)", async () => {
    const { page } = await signedUp(); await finish(page); let broken = true;
    await page.route("**/nutrition/foods.json", (route) => (broken ? route.fulfill({ status: 200, body: "<html>" }) : route.continue()));
    await nutrition(page, "nutrition/foods"); await page.getByText(/מאגר המאכלים לא נטען/).waitFor(); await checkPage(page, "מאגר שלא נטען");
    broken = false; await press(page, "ניסיון נוסף"); await page.getByText(/מאגר המאכלים לא נטען/).waitFor({ state: "detached" });
    for (const text of ["בננות", "תפוחים", "עגבניה", "לחמניה"]) { await page.fill("#food", text); await page.getByText(/^\d+ מאכלים$/).waitFor(); assert.ok(await page.locator("li > a.row").count() > 0, text); }
    await page.fill("#food", "עגבנייא"); await page.getByText(/אולי התכוונת/).waitFor(); assert.match(await page.locator("li > a.row").first().innerText(), /עגבני/);
    await page.fill("#food", "קקקקקק"); await page.getByText(/לא נמצא מאכל כזה/).waitFor();
    await page.fill("#food", "חלב"); await checkPage(page, "חיפוש"); await press(page, "להציג עוד"); assert.equal(await page.locator("li > a.row").count(), 60);
    await page.fill("#food", "חלב 3% תנובה הרדוף"); await page.locator('[data-key="15"]').click(); await at(page, "nutrition/foods/15");
    const values = () => page.locator("main dl").innerText(); assert.match(await values(), /קלוריות\s+60\s/); await page.getByText("הערכים כמו שהם במאגר, ל-100 גרם.").waitFor();
    await page.selectOption("#unit", { label: "כוס (240 גרם)" }); assert.match(await values(), /קלוריות\s+144\s/); assert.match(await values(), /חלבון\s+7\.9 ג׳/); await page.getByText("חישוב שלנו, לפי משקל היחידה במאגר.").waitFor();
    await page.getByText("מקור: מאגר התזונה, משרד הבריאות, data.gov.il", { exact: true }).waitFor(); await checkPage(page, "מאכל");
    await press(page, "חזרה לחיפוש"); await at(page, "nutrition/foods"); assert.equal(await page.inputValue("#food"), "חלב 3% תנובה הרדוף");
    await nutrition(page, "nutrition/foods/15"); await page.reload(); await page.getByRole("heading", { name: /^חלב 3%/ }).waitFor(); // כניסה ישירה, לפני שהמאגר נטען
    await page.goto(`${app.url}#/nutrition/foods/999999`); await at(page, "nutrition/foods");
    await logout(page); assert.ok(!JSON.stringify(await page.evaluate(() => [localStorage, sessionStorage])).includes("חלב"));
  });

  test("תמונות מנות: נטענות בגלילה, גדולה עם כיתוב, ואייקון כשתמונה לא נטענה (REC-11)", async () => {
    const { page } = await signedUp(); await finish(page); const asked = new Set();
    page.on("request", (request) => { if (request.url().includes("/nutrition/pictures/")) asked.add(request.url().split("/").pop()); });
    await page.route("**/nutrition/pictures/own-02*.webp", (route) => route.fulfill({ contentType: "image/webp", body: "x" }));
    const shown = (id) => page.waitForFunction((x) => document.querySelector(`[data-key="${x}"] img`)?.naturalWidth === 192, id);
    await nutrition(page, "nutrition/recipes"); await shown("own-01");
    await page.locator('[data-key="own-02"] svg').first().waitFor(); assert.equal(await page.locator('[data-key="own-02"] img').count(), 0);
    assert.equal(await page.locator('[data-key="own-01"] img').evaluate((x) => x.getBoundingClientRect().width), 62);
    assert.ok(asked.size > 0 && asked.size < 60, `נטענו מראש ${asked.size}`); assert.ok([...asked].every((name) => name.endsWith("-small.webp"))); assert.ok(!asked.has("nhlbi-76-small.webp"));
    await page.locator('[data-key="nhlbi-76"]').scrollIntoViewIfNeeded(); await shown("nhlbi-76");
    for (const id of ["own-01", "nhlbi-76"]) {
      await nutrition(page, `nutrition/recipes/${id}`); await page.getByRole("heading", { name: recipeOf(id).name }).waitFor(); await page.getByText("תמונת המחשה שנוצרה ב-AI").waitFor();
      await page.waitForFunction(() => document.querySelector("figure img")?.naturalWidth > 192); assert.ok(await page.locator("figure img").evaluate((x) => x.getBoundingClientRect().width > 300));
    }
    await checkPage(page, "מתכון עם תמונה");
    await nutrition(page, "nutrition/recipes/own-02"); await page.locator("main > .thumb svg").waitFor(); assert.equal(await page.getByText("תמונת המחשה שנוצרה ב-AI").count(), 0);
  });

  test("תזונה ב״ללא יעדים״: הערכים סגורים, ואין יעד או קלוריות במסך (SAF-02)", async () => {
    const { page } = await signedUp(); await finish(page, { safety: "yes" });
    for (const path of ["nutrition", "nutrition/recipes", "nutrition/foods"]) { await nutrition(page, path); assert.ok(!/קלורי|יעד/.test((await page.locator("main").innerText()).replace("יעד קלוריות", "")), path); }
    // אין מוצרים אישיים, כתיבה חופשית או מועדפים, גם לא קישור
    for (const path of ["nutrition", "nutrition/foods", "nutrition/foods/15", "nutrition/recipes/own-01"]) { await nutrition(page, path); await page.locator("h1").waitFor(); assert.ok(!/המוצרים שלי|מוצר אישי|כתיבה חופשית|צילום ארוחה|מועדפים|אחרונים|החלפה/.test(await page.locator("main").innerText()), path); assert.equal(await page.locator('main a[href*="nutrition/own"], main a[href*="nutrition/write"], main a[href*="nutrition/photo"], main a[href*="/swap"]').count(), 0, path); }
    for (const path of ["nutrition/recipes/own-01", "nutrition/foods/15"]) {
      await nutrition(page, path); await page.getByText("להצגת הערכים התזונתיים").waitFor();
      assert.equal(await page.locator("main dl", { hasText: "קלוריות" }).isVisible(), false, path); await checkPage(page, path);
      await page.getByText("להצגת הערכים התזונתיים").click(); assert.equal(await page.locator("main dl", { hasText: "קלוריות" }).isVisible(), true, path);
    }
  });

  test("תזונה בלי אינטרנט: מתכונים תמיד, ומאכלים אחרי פעם אחת עם חיבור (UX-05)", async () => {
    const { page } = await planned({ worker: true });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload(); await page.waitForTimeout(1500);
    await nutrition(page, "nutrition/foods"); await page.fill("#food", "בננות"); await page.getByText(/^\d+ מאכלים$/).waitFor();
    await nutrition(page, "nutrition/recipes"); await page.waitForFunction(() => document.querySelector('[data-key="own-01"] img')?.naturalWidth === 192); await nutrition(page, "nutrition/foods"); await page.waitForTimeout(500);
    await app.disconnect(page); await page.reload(); await page.fill("#food", "תפוחים"); await page.getByText(/^\d+ מאכלים$/).waitFor();
    await nutrition(page, "nutrition/recipes/own-01"); await page.getByRole("heading", { name: "שקשוקה" }).waitFor();
    // מה שהוצג נשמר, ובמקום השאר אייקון (REC-11)
    await page.locator("main > .thumb svg").waitFor(); await nutrition(page, "nutrition/recipes"); await page.waitForFunction(() => document.querySelector('[data-key="own-01"] img')?.naturalWidth === 192);
    await page.locator('[data-key="nhlbi-76"]').scrollIntoViewIfNeeded(); await page.locator('[data-key="nhlbi-76"] .thumb svg').waitFor();
  });

  // ---- יעד, יומן ומים ----
  const kinds = async (email, name) => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith(`${name}/`)).map(([, d]) => d);
  const until = async (check, text) => { for (let i = 0; i < 40; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 200)); } assert.fail(text); };
  const change = async (email, more) => put(`users/${await uidOf(email)}/profile/main`, { ...(await documentsOf(email))["profile/main"], ...more });
  const setTarget = async (page) => { await nutrition(page, "nutrition/target"); await page.check("[value=low]"); await press(page, "המשך"); await press(page, "לשמור את היעד הזה"); await at(page, "nutrition"); await page.getByText("מתוך 2,100", { exact: true }).waitFor(); };
  const ringText = (page) => page.locator("main .dial .sr-only").innerText();
  const addFood = async (page, button = "הוספה ליומן") => { await nutrition(page, "nutrition/foods/15"); await press(page, button); await page.locator(".tick, .dial").first().waitFor(); };

  test("יעד: מבקשים מה שחסר, 800 נחסם, נשמר עם הסבר, ושקילה חדשה רק מציעה (NUT-17 עד NUT-19, SAF-01, SAF-04)", async () => {
    const { page, email } = await signedUp(); await finish(page); await nutrition(page);
    const before = (await documentsOf(email))["profile/main"];
    await page.getByRole("link", { name: "לקביעת יעד" }).click(); await page.getByRole("heading", { name: "חסר פרט אחד לחישוב" }).waitFor(); await checkPage(page, "פרט חסר");
    await press(page, "המשך"); await page.getByText("צריך לבחור.").waitFor(); assert.equal((await kinds(email, "nutritionTargets")).length, 0);
    await page.check("[value=low]"); await press(page, "המשך"); await page.getByText("2,100 קלוריות ביום").waitFor();
    for (const text of [/זו הערכה, ולא מדידה/, /אימון שנרשם לא מוסיף קלוריות ליעד/]) await page.getByText(text).waitFor();
    await page.getByText("איך חישבנו").click(); await page.getByText("יעד משלי").click(); await checkPage(page, "יעד");
    for (const [value, text] of [["800", /אפשר להזין 1,890 קלוריות ומעלה/], ["1889", /עד 10% פחות/], ["", "צריך להזין מספר."]]) { await page.fill("#kcal", value); await press(page, "לשמור יעד ידני"); await page.getByText(text).waitFor(); }
    assert.equal((await kinds(email, "nutritionTargets")).length, 0); assert.deepEqual((await documentsOf(email))["profile/main"], before);
    await press(page, "לשמור את היעד הזה"); await at(page, "nutrition"); await page.getByText("עוד 2,100 עד היעד").waitFor(); assert.equal(await ringText(page), "0 קלוריות מתוך 2,100");
    // NUT-18: רק הפעילות נוספה
    const { activity, updatedAt, ...rest } = (await documentsOf(email))["profile/main"], { updatedAt: _, ...old } = before; assert.deepEqual([activity.stringValue, rest], ["low", old]);
    // שקילה חדשה, דרך השאלון
    const weigh = async (kg) => { await page.goto(`${app.url}#/start/body`); await at(page, "start/body"); await page.fill("#weightKg", kg); await press(page, "המשך"); await at(page, "start/composition"); await page.goto(`${app.url}#/start/coach`); await at(page, "start/coach"); await press(page, "סיום"); await at(page, "today"); await nutrition(page); };
    await weigh("80"); await page.getByRole("heading", { name: "לעדכן את היעד?" }).waitFor(); await checkPage(page, "הצעה לעדכון"); assert.match(await ringText(page), /מתוך 2,100/); assert.equal((await kinds(email, "nutritionTargets")).length, 1);
    await press(page, "להשאיר כמו שהוא"); await page.getByRole("heading", { name: "לעדכן את היעד?" }).waitFor({ state: "detached" }); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "target");
    await page.reload(); await page.locator(".dial").waitFor(); await page.waitForTimeout(500); assert.equal(await page.getByRole("heading", { name: "לעדכן את היעד?" }).count(), 0);
    await weigh("81"); await page.getByRole("link", { name: "לראות את היעד המעודכן" }).click(); await page.getByText("היעד עכשיו").waitFor(); await press(page, "לשמור את היעד הזה"); await at(page, "nutrition"); await page.getByText("מתוך 2,350", { exact: true }).waitFor();
    assert.deepEqual((await kinds(email, "nutritionTargets")).map((d) => Number(d.kcal.integerValue)).sort(), [2100, 2350]);
    // מעבר ל"ללא יעדים" מוחק את היעדים
    await page.goto(`${app.url}#/start/safety`); await at(page, "start/safety"); await page.check("[name=safety][value=yes]"); await press(page, "המשך"); await page.goto(`${app.url}#/start/coach`); await at(page, "start/coach"); await press(page, "סיום"); await at(page, "today");
    assert.equal((await kinds(email, "nutritionTargets")).length, 0); await nutrition(page); await page.locator(".water").waitFor(); assert.equal(await page.locator(".dial").count(), 0);
  });

  test("יעד: מעל גיל 78, BMI נמוך, והסברים בלי שיפוט (SAF-01)", async () => {
    const { page, email } = await signedUp(); await finish(page); const open = async (more) => { await change(email, { activity: { stringValue: "low" }, ...more }); await nutrition(page, "nutrition/target"); await page.reload(); await page.locator("#fresh").waitFor(); };
    const goals = { goals: { arrayValue: { values: [{ stringValue: "loss" }] } } };
    await open(goals); await page.getByText(/כבר נמצא בטווח המקובל/).waitFor(); await page.getByText("2,100 קלוריות ביום").waitFor();
    await open({ ...goals, heightCm: { integerValue: 190 } }); await page.getByText(/נמוך ביחס לגובה/).first().waitFor();
    await open({ ...goals, age: { integerValue: 79 } }); await page.getByText(/עד גיל 78/).waitFor(); assert.equal(await page.getByRole("button", { name: "לשמור את היעד הזה" }).count(), 0); await checkPage(page, "מעל גיל 78");
    await page.fill("#kcal", "1300"); await press(page, "לשמור יעד ידני"); assert.equal((await kinds(email, "nutritionTargets")).length, 0);
    await page.fill("#kcal", "2000"); await press(page, "לשמור יעד ידני"); await at(page, "nutrition"); assert.equal((await kinds(email, "nutritionTargets"))[0].source.stringValue, "manual");
  });

  test("יומן: מאכל ומתכון, מתוכנן ונאכל, השלמת ארוחה, שינוי, הסרה וביטול מדויק (NUT-01 עד NUT-04, REC-09, UX-01, UX-04)", async () => {
    const { page, email } = await signedUp(); await finish(page); await setTarget(page);
    await nutrition(page, "nutrition/recipes/own-01"); await page.fill("#amount", "2"); await page.getByText(/^600\sקלוריות/).waitFor(); await press(page, "הוספה ליומן"); await at(page, "nutrition"); await page.getByText("עוד 1,500 עד היעד").waitFor();
    const state = () => page.evaluate(() => [...document.querySelectorAll("main > :not(.sync)")].map((x) => x.innerText).join("\n")), one = await state();
    await nutrition(page, "nutrition/foods/15"); await page.selectOption("#unit", { label: "כוס (240 גרם)" }); assert.equal(await page.inputValue("#amount"), "1"); await page.fill("#amount", "0"); await press(page, "הוספה ליומן"); await page.getByText("צריך להזין מספר גדול מ-0.").waitFor();
    await page.fill("#amount", "2"); await page.selectOption("#meal", "breakfast"); await press(page, "הוספה כמתוכנן"); await at(page, "nutrition"); await page.locator(".tick").nth(1).waitFor();
    assert.equal(await ringText(page), "600 קלוריות מתוך 2,100"); // מתוכנן לא נספר, והקודם נשאר
    await press(page, "ביטול"); await page.waitForFunction(() => document.querySelectorAll(".tick").length === 1); assert.equal(await state(), one); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "meal-breakfast");
    await nutrition(page, "nutrition/foods/15"); await page.selectOption("#meal", "breakfast"); await press(page, "הוספה כמתוכנן"); await page.locator(".tick").nth(1).waitFor(); await checkPage(page, "יומן");
    // סימון, בלי לאבד את המיקוד
    const milk = page.getByRole("button", { name: /^חלב 3%.*נאכל$/ }); await milk.focus(); await page.keyboard.press("Enter"); await page.waitForFunction(() => /^660 /.test(document.querySelector(".dial .sr-only").textContent));
    assert.equal(await milk.getAttribute("aria-pressed"), "true"); assert.equal(await milk.evaluate((x) => x === document.activeElement), true); await press(page, "ביטול"); await page.waitForFunction(() => /^600 /.test(document.querySelector(".dial .sr-only").textContent));
    // ארוחה חלקית מושלמת
    await press(page, "לסמן שגם השאר נאכל"); await page.waitForFunction(() => /^660 /.test(document.querySelector(".dial .sr-only").textContent)); assert.equal(await page.locator('.tick[aria-pressed="true"]').count(), await page.locator(".tick").count());
    const all = await state();
    await page.locator('a[href^="#/nutrition/item/"]', { hasText: "חלב" }).click(); await page.locator("#note").waitFor(); await checkPage(page, "פריט"); await page.fill("#amount", "3000"); await page.fill("#note", "עם קפה"); await press(page, "שמירה"); await at(page, "nutrition"); await page.getByText("300 מעל היעד").waitFor(); await page.getByText("עם קפה").waitFor();
    await press(page, "ביטול"); await page.getByText("עם קפה").waitFor({ state: "detached" }); assert.equal(await state(), all);
    await page.locator('a[href^="#/nutrition/item/"]', { hasText: "חלב" }).click(); await press(page, "הסרה מהיומן"); await at(page, "nutrition"); await page.waitForFunction(() => document.querySelectorAll(".tick").length === 1);
    await until(async () => (await kinds(email, "foodLog")).length === 1, "לא נמחק בשרת"); await press(page, "ביטול"); await page.waitForFunction(() => document.querySelectorAll(".tick").length === 2); assert.equal(await state(), all);
    await until(async () => (await kinds(email, "foodLog")).length === 2, "לא חזר בשרת"); await page.reload(); await page.locator(".tick").nth(1).waitFor(); assert.equal(await ringText(page), "660 קלוריות מתוך 2,100");
    await page.goto(`${app.url}#/today`); await at(page, "today"); await page.getByRole("heading", { name: "קלוריות", exact: true }).waitFor(); assert.equal(await page.locator(".value .sr-only").innerText(), "660 קלוריות מתוך 2,100. עוד 1,440 עד היעד."); await checkPage(page, "היום עם יומן");
  });

  test("יום אחר: מסומן, עם ״להיום״, ותכנון למחר לא נספר (UX-03, NUT-02, NUT-17)", async () => {
    const { page, email } = await signedUp(); await finish(page); await setTarget(page);
    await page.getByRole("link", { name: /^היום הבא/ }).click(); await page.getByText("זה לא היום.").waitFor(); await checkPage(page, "מחר"); const tomorrow = await page.evaluate(() => location.hash.slice(2));
    await press(page, "הוספה לארוחת צהריים"); await at(page, "nutrition/foods"); await page.fill("#food", "חלב 3% תנובה הרדוף"); await page.locator('[data-key="15"]').click(); await page.getByText("זה לא היום.").waitFor(); assert.equal(await page.inputValue("#meal"), "lunch");
    assert.equal(await page.getByRole("button", { name: "הוספה ליומן" }).count(), 0); await press(page, "הוספה כמתוכנן"); await at(page, tomorrow); await page.getByText("100 גרם · מתוכנן").waitFor(); assert.equal(await page.locator(".tick").count(), 0);
    await page.locator("main").getByRole("link", { name: "להיום", exact: true }).click(); await at(page, "nutrition"); await page.getByRole("link", { name: /^היום הקודם/ }).waitFor(); assert.equal(await page.getByText("100 גרם · מתוכנן").count(), 0);
    // אתמול לא היה יעד, והיעד של היום לא משנה אותו
    await page.getByRole("link", { name: /^היום הקודם/ }).click(); await page.getByText("0 קלוריות", { exact: true }).waitFor(); assert.equal(await page.locator(".dial").count(), 0);
    for (const bad of ["2020-01-01", "2999-01-01", "x"]) { await page.goto(`${app.url}#/nutrition/day/${bad}`); await at(page, "nutrition"); }
    assert.equal((await kinds(email, "foodLog"))[0].date.stringValue, tomorrow.split("/").at(-1));
  });

  test("היום: תמונת המנה בטבעת, המים ממלאים את הכרטיס, ושני הכרטיסים באותו גובה (NUT-01, UX-10)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), day = todayInIsrael();
    const add = (id, ref, minutes, more = {}) => put(`users/${uid}/foodLog/${id}`, { date: { stringValue: day }, meal: { stringValue: "lunch" }, status: { stringValue: "eaten" }, kind: { stringValue: "recipe" }, ref: { stringValue: ref }, name: { stringValue: "מנה" }, unit: { stringValue: "מנה" }, amount: { integerValue: 1 }, per: { mapValue: { fields: Object.fromEntries(["kcal", "protein", "fat", "carbs"].map((x) => [x, { integerValue: 100 }])) } }, createdAt: { integerValue: Date.now() - minutes * 6e4 }, ...more });
    const today = async () => { await page.goto(`${app.url}#/today`); await page.reload(); await page.locator(".plate img").waitFor(); };
    const dish = (id) => page.waitForFunction((x) => { const image = document.querySelector(".plate img"); return image?.src.endsWith(`/${x}-small.webp`) && image.complete && image.naturalWidth > 0; }, id);
    const twins = () => page.evaluate(() => { const [a, b] = [...document.querySelectorAll(".duo > .card")].map((x) => x.getBoundingClientRect()); return [Math.round(a.height - b.height), Math.round(a.top - b.top)]; });
    await today(); await dish("own-18"); assert.equal(await page.locator(".dish .track").count(), 0); assert.equal(await page.locator(".duo").getByRole("link", { name: "לקביעת יעד" }).count(), 1);
    await setTarget(page); await add("a", "own-13", 9); await add("b", "own-02", 5); await add("c", "own-07", 1, { date: { stringValue: "2026-01-01" } });
    await today(); await dish("own-02"); assert.equal(await page.locator(".dish .track").count(), 1);
    // הסרה מחליפה את התמונה, ו"ביטול" מחזיר אותה
    const remove = async () => { await nutrition(page, "nutrition/item/b"); await press(page, "הסרה מהיומן"); await at(page, "nutrition"); };
    await remove(); await page.goto(`${app.url}#/today`); await dish("own-13"); await press(page, "ביטול"); await today(); await dish("own-02");
    assert.deepEqual(await page.locator(".plate").evaluate((x) => [x.getAttribute("aria-hidden"), x.firstChild.alt]), ["true", ""]);
    assert.match(await page.locator(".value .sr-only").textContent(), /^200 קלוריות מתוך 2,100\. עוד 1,900 עד היעד\.$/);
    for (const [width, spare] of [[360, false], [390, false], [1440, true], [2560, true]]) {
      await page.setViewportSize({ width, height: 900 }); assert.deepEqual(await twins(), [0, 0], `${width}`); assert.equal(await page.locator(".spare").isVisible(), spare, `${width}`);
      assert.ok(await page.locator(".duo").evaluate((x) => x.getBoundingClientRect().height / (Number(getComputedStyle(document.body).zoom) || 1)) < (spare ? 260 : 330), `${width}: גבוה מדי`);
    }
    // גובה המים: ריק, חצי, מלא, ומעל היעד
    await page.setViewportSize({ width: 390, height: 800 });
    const wet = () => page.evaluate(async () => { const x = document.querySelector(".level"); await Promise.all(x.getAnimations({ subtree: true }).map((a) => a.finished)); const card = x.parentNode.getBoundingClientRect(); return (card.bottom - x.getBoundingClientRect().top) / card.height; });
    assert.ok(await wet() <= 0.01);
    for (const [cups, least, most] of [[4, 0.5, 0.56], [8, 1, 1.1], [9, 1, 1.1]]) { while (Number(await page.locator(".water .big").innerText()) < cups) await page.locator(".water").click(); const part = await wet(); assert.ok(part >= least && part <= most, `${cups}: ${part}`); }
    // "הפחתת תנועה": שום דבר לא זז
    const moves = () => page.evaluate(() => { document.querySelector(".water").click(); return document.querySelector(".level").getAnimations({ subtree: true }).length; });
    for (const [reducedMotion, count] of [["reduce", 0], ["no-preference", 2]]) { await page.emulateMedia({ reducedMotion }); assert.equal(await moves(), count, reducedMotion); }
    // התמונה לא נטענה: נשאר עיגול נקי
    await page.locator(".plate img").evaluate((x) => { x.src = "missing.webp"; }); await page.waitForFunction(() => !document.querySelector(".plate img")); app.problems.length = 0;
  });

  test("כרטיסי הקלוריות והמים: טקסט, אייקונים ומיקוד קריאים על הרקע הבהיר ועל המים, בכל גובה ורוחב ובגופן של 200% (NUT-01, UX-10)", async () => {
    // axe לא מודד טקסט על מעבר צבע. כאן נמדד הצבע בפועל מול שני הקצוות של הרקע
    const measure = (page) => page.evaluate(() => {
      const light = (c) => c.match(/[\d.]+/g).slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
      const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const bad = [], cards = [...document.querySelectorAll(".show, .card:has(.balance), .card[aria-labelledby=sum]")];
      let texts = 0;
      for (const card of cards) {
        const colors = (x) => getComputedStyle(x).backgroundImage.match(/rgb\([^)]+\)/g), level = card.querySelector(".level"), ends = colors(card), box = card.getBoundingClientRect();
        if (ends?.length !== 2) bad.push("אין רקע");
        // המים יכולים להגיע לכל גובה, ולכן כל טקסט נמדד מול הרקע וגם מול המים
        if (level) ends.push(...colors(level.querySelector("span")), ...["back", "front"].map((x) => getComputedStyle(level.querySelector(`.${x}`)).fill));
        for (const node of card.querySelectorAll("*")) {
          const own = [...node.childNodes].some((x) => x.nodeType === 3 && x.data.trim()), icon = node.matches("svg:not(.back, .front, .drops)"), r = node.getBoundingClientRect();
          if ((!own && !icon) || !r.width || node.closest(".sr-only, .dial > svg, .level")) continue;
          texts += 1;
          const over = node.closest(".dial, .btn, .btn-round"), grounds = !over ? ends : [getComputedStyle(over).backgroundColor];
          for (const ground of grounds) if (ratio(getComputedStyle(node).color, ground) < 4.5) bad.push(`${node.textContent || node.closest("button")?.ariaLabel}: ${ratio(getComputedStyle(node).color, ground).toFixed(2)}`);
          if (r.left < box.left - 1 || r.right > box.right + 1 || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== "inline") bad.push(`חתוך: ${node.textContent}`);
        }
      }
      return { bad, cards: cards.length, texts, side: document.documentElement.scrollWidth > innerWidth, drops: document.querySelectorAll(".drops[aria-hidden=true] > path").length };
    });
    const look = async (page, name, cards) => {
      for (const [width, font] of [[360, ""], [390, ""], [1440, ""], [360, "200%"], [390, "200%"], [1440, "200%"]]) {
        await page.setViewportSize({ width, height: 800 }); await page.evaluate((x) => { document.documentElement.style.fontSize = x; }, font); await page.waitForTimeout(40);
        const { texts, ...seen } = await measure(page); assert.deepEqual(seen, { bad: [], cards, side: false, drops: 3 }, `${name}, ${width} ${font}`); assert.ok(texts >= 5, `${name}: ${texts}`);
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 390, height: 800 }); await checkPage(page, name);
    };
    const { page } = await signedUp(); await finish(page);
    const today = async () => { await page.goto(`${app.url}#/today`); await at(page, "today"); await page.locator(".water").waitFor(); };
    await today(); await look(page, "היום בלי יעד", 3); await nutrition(page); await page.getByText("שינוי מספר הכוסות").click(); await look(page, "תזונה בלי יעד", 2);
    const less = page.locator("[data-key=water-less]"); // כבוי, ועדיין נראה
    assert.equal(await less.getAttribute("aria-disabled"), "true"); assert.equal(await less.evaluate((x) => getComputedStyle(x).opacity), "1");
    await setTarget(page); await addFood(page);
    for (const cups of [1, 4, 8, 9]) { while (Number(await page.locator(".water .big").innerText()) < cups) await press(page, "הוספת כוס מים"); if (cups !== 4) await look(page, `תזונה, ${cups} כוסות`, 2); }
    await page.getByText("שינוי מספר הכוסות").click(); await look(page, "תזונה עם יעד", 2);
    // כל עצירה במקלדת: מסגרת שנראית, גם על המים
    const stops = await page.locator(".duo :is(a, button, summary)").count(); await page.locator(".duo :is(a, button, summary)").first().focus(); await page.keyboard.press("Shift+Tab");
    let seen = 0; for (let i = 0; i < stops + 2; i++) { await page.keyboard.press("Tab"); const mark = await page.evaluate(() => { const x = document.activeElement, s = getComputedStyle(x); return x.closest(".duo") && [s.outlineStyle, s.outlineWidth, x.closest(".drink") ? s.outlineColor : ""].join(" "); }); if (mark) { seen += 1; assert.match(mark, /^solid 3px (rgb\(18, 50, 74\))?$/); } }
    assert.equal(seen, await page.locator(".duo :is(a, button, summary)").evaluateAll((all) => all.filter((x) => x.getBoundingClientRect().width).length));
    await page.goto(`${app.url}#/steps/${todayInIsrael()}`); await page.fill("#amount", "98765"); await press(page, "שמירה"); await at(page, "today"); await today(); await page.locator(".walk .big").waitFor(); await look(page, "היום עם יעד", 3); // גם כרטיס הצעדים, WRK-14
    const quiet = await signedUp(); await finish(quiet.page, { safety: "yes" }); await quiet.page.locator(".water").waitFor(); await look(quiet.page, "היום, ללא יעדים", 2); await nutrition(quiet.page); await quiet.page.getByText("שינוי מספר הכוסות").click(); await look(quiet.page, "תזונה, ללא יעדים", 1);
    // ניגודיות גבוהה של המערכת: הטקסט בצבעי המערכת, והמים מוסתרים
    for (const contrast of ["light", "dark"]) {
      const { page: forced } = await signedUp({ contrast }); await finish(forced); await forced.locator(".water").waitFor();
      assert.deepEqual(await forced.evaluate(() => { const c = (x, name) => getComputedStyle(document.querySelector(x))[name]; return [c(".drink", "backgroundImage"), c(".level", "display"), ...[".drink h2", "#calories svg", ".value .big"].map((x) => c(x, "color"))]; }), ["none", "none", ...Array(3).fill(contrast === "light" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)")]);
    }
  });

  const tomorrow = () => new Date(Date.parse(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date())}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
  test("תפריט: בלי יעד, הצעה, החלפה, כמות, הסרה, העדפות, לחיצה כפולה, תפוס וביטול (NUT-01, NUT-04, REC-10, SAF-04, UX-01)", async () => {
    const { page, email } = await signedUp(); await finish(page); const day = tomorrow(), path = `nutrition/menu/${day}`, home = `nutrition/day/${day}`, sum = () => page.locator("[aria-labelledby=menu-sum] [role=status]").innerText();
    await nutrition(page, "nutrition/menu"); await page.getByRole("heading", { name: "יום שלם של ארוחות, לפי היעד שלך" }).waitFor(); assert.equal(await page.locator(".plates img").count(), 4); assert.equal(await page.getByRole("link", { name: "לקביעת יעד" }).count(), 1); await checkPage(page, "תפריט בלי יעד"); await setTarget(page);
    await nutrition(page, home); await page.getByRole("link", { name: /^תפריט יומי/ }).click(); await at(page, path); const cards = page.locator("section[aria-labelledby^=menu-]:has(img)"); await cards.nth(3).waitFor(); await checkPage(page, "תפריט");
    const kcal = Number((await sum()).match(/^([\d,]+) קלוריות/)[1].replace(",", "")); assert.ok(kcal >= 2100 && kcal <= 2205); assert.equal((await kinds(email, "foodLog")).length, 0);
    // האזהרה לפני הכפתור, וקישור למרכיבים ליד כל מנה. חוזרים לאותה הצעה
    assert.ok(await page.evaluate(() => { const warn = [...document.querySelectorAll("[aria-labelledby=menu-sum] .notice")].find((x) => x.textContent.includes("לא בודק אלרגיות")), add = document.querySelector("[data-key=menu-add]"); return Boolean(warn.compareDocumentPosition(add) & 4) && warn.nextElementSibling === add; }));
    const text = () => page.locator("main").innerText(), one = await text(), names = () => cards.locator(".name").allInnerTexts(), before = await names();
    assert.equal(await page.getByRole("link", { name: /^למרכיבים של/ }).count(), 4); await page.getByRole("link", { name: `למרכיבים של ${before[1]}`, exact: true }).click(); await page.getByRole("heading", { name: "מרכיבים", exact: true }).waitFor(); await press(page, "חזרה"); await at(page, path); await cards.nth(3).waitFor(); assert.equal(await text(), one);
    await page.getByRole("button", { name: `החלפה של ${before[1]}`, exact: true }).click(); await page.getByText("המנה הוחלפה.").waitFor(); const after = await names(); assert.notEqual(after[1], before[1]); assert.deepEqual([after[0], after[2], after[3]], [before[0], before[2], before[3]]); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "lunch-swap");
    await press(page, "ביטול"); assert.equal(await text(), one);
    // כמות: עד 3 מנות
    const more = page.locator('[data-key="snack-plus"]'); for (let i = 0; i < 6 && await more.getAttribute("aria-disabled") !== "true"; i++) await more.click(); await more.click({ force: true }); assert.ok((await cards.nth(3).innerText()).includes("3 מנות")); assert.equal(await more.getAttribute("aria-disabled"), "true"); assert.match(await sum(), /מעל היעד/);
    await page.getByRole("button", { name: /^הסרה של/ }).first().click(); await page.waitForFunction(() => document.querySelectorAll("section[aria-labelledby^=menu-]:has(img)").length === 3); assert.match(await sum(), /עד היעד|מעל היעד|בדיוק היעד/); await press(page, "ביטול"); await cards.nth(3).waitFor();
    // העדפות נשמרות בחשבון
    await page.getByText("צמחוני", { exact: true }).click(); await page.waitForFunction(() => document.activeElement.dataset.key === "pref-vegetarian"); await page.getByText("כשר לפי המרכיבים", { exact: true }).click(); assert.ok(!(await text()).includes("בשרי")); await page.getByText("זו לא תעודת כשרות", { exact: false }).waitFor();
    await until(async () => { const [saved] = await kinds(email, "nutritionSettings"); return saved?.vegetarian.booleanValue && saved?.kosher.booleanValue; }, "ההעדפות לא נשמרו");
    // לחיצה כפולה לא מוסיפה פעמיים
    const chosen = await names(); await page.evaluate(() => { const add = document.querySelector("[data-key=menu-add]"); add.click(); add.click(); }); await at(page, home); await page.waitForFunction(() => document.querySelectorAll('a[href^="#/nutrition/item/"]').length === 4);
    await until(async () => (await kinds(email, "foodLog")).length === 4, "התפריט לא נשמר"); assert.ok((await kinds(email, "foodLog")).every((x) => x.status.stringValue === "planned" && x.date.stringValue === day)); assert.deepEqual((await kinds(email, "foodLog")).map((x) => x.name.stringValue).sort(), [...chosen].sort());
    await nutrition(page, path); await page.getByText("אין ארוחה פנויה", { exact: false }).waitFor();
    await nutrition(page, home); await page.locator('a[href^="#/nutrition/item/"]').first().click(); await press(page, "הסרה מהיומן"); await at(page, home); await nutrition(page, path); await cards.first().waitFor(); assert.equal(await cards.count(), 1); await page.getByText("התפריט כולל רק ארוחות פנויות: ארוחת בוקר.", { exact: false }).waitFor();
    assert.ok(!(await names()).some((name) => chosen.slice(1).includes(name))); await press(page, "להוסיף ליומן"); await at(page, home); await press(page, "ביטול"); await page.waitForFunction(() => document.querySelectorAll('a[href^="#/nutrition/item/"]').length === 3); await until(async () => (await kinds(email, "foodLog")).length === 3, "הביטול לא נשמר");
    // הארוחה נתפסה בזמן שההצעה פתוחה
    await nutrition(page, path); await cards.first().waitFor(); const other = await page.evaluate(() => { const key = Object.keys(localStorage).find((x) => x.startsWith("liftn-food:")), data = JSON.parse(localStorage[key]), [first] = Object.values(data.items); data.items.zz = { ...first, meal: "breakfast" }; localStorage[key] = JSON.stringify(data); document.querySelector("[data-key=menu-add]").click(); return location.hash; });
    assert.equal(other, `#/${path}`); await page.getByText("שום דבר לא נוסף פעמיים.", { exact: false }).waitFor(); assert.equal((await kinds(email, "foodLog")).length, 3);
    await logout(page);
  });

  test("ארוחות שמורות: מהיומן ומאפס, עריכה, הוספה ליום, מחיקה וביטול, והיומן לא משתנה (NUT-04, NUT-09, UX-01)", async () => {
    const { page, email } = await signedUp(); await finish(page); await setTarget(page);
    await nutrition(page, "nutrition/recipes/own-01"); await press(page, "הוספה ליומן"); await at(page, "nutrition"); await until(async () => (await kinds(email, "foodLog")).length === 1, "לא נשמר"); const log = JSON.stringify(await kinds(email, "foodLog"));
    await page.getByRole("button", { name: /^לשמור כארוחה שמורה/ }).click(); await at(page, "nutrition/meals/new"); await press(page, "שמירת הארוחה"); await page.getByText("צריך לתת שם לארוחה.").waitFor(); await page.fill("#name", "הבוקר שלי");
    // מוסיפים מאכל לטיוטה, ולא ליומן
    await page.getByRole("link", { name: "הוספת מאכל" }).click(); await at(page, "nutrition/foods"); await page.fill("#food", "חלב 3%"); await page.locator('a[href="#/nutrition/foods/15"]').click(); await page.locator("#unit").waitFor(); assert.equal(await page.getByRole("button", { name: "הוספה ליומן" }).count(), 0); await press(page, "הוספה לארוחה השמורה"); await at(page, "nutrition/meals/new"); await page.locator("#amount-1").waitFor(); assert.equal(await page.inputValue("#name"), "הבוקר שלי"); await checkPage(page, "עריכת ארוחה");
    await page.getByRole("button", { name: /^הסרה של/ }).last().click(); await page.waitForFunction(() => !document.querySelector("#amount-1")); await press(page, "ביטול"); await page.locator("#amount-1").waitFor(); await page.fill("#amount-0", "0"); await press(page, "שמירת הארוחה"); await page.getByText("צריך להזין מספר גדול מ-0.").waitFor(); await page.fill("#amount-0", "2"); await page.getByText(/^סך הכול: 660\sקלוריות/).waitFor();
    await press(page, "שמירת הארוחה"); await at(page, "nutrition/meals"); const row = page.getByRole("link", { name: /^הבוקר שלי/ }); await row.waitFor(); await checkPage(page, "ארוחות שמורות"); await until(async () => (await kinds(email, "savedMeals")).length === 1, "הארוחה לא נשמרה"); assert.equal(JSON.stringify(await kinds(email, "foodLog")), log);
    // הוספה למחר, כמתוכנן
    await row.click(); await page.locator("#date").waitFor(); await checkPage(page, "ארוחה שמורה"); const day = tomorrow(); await page.selectOption("#date", day); assert.equal(await page.getByRole("button", { name: "הוספה ליומן" }).count(), 0); await page.selectOption("#meal", "lunch");
    await page.evaluate(() => { const add = [...document.querySelectorAll("form button")].find((x) => x.textContent === "הוספה כמתוכנן"); add.click(); add.click(); }); await at(page, `nutrition/day/${day}`); await page.waitForFunction(() => document.querySelectorAll('a[href^="#/nutrition/item/"]').length === 2); await until(async () => (await kinds(email, "foodLog")).length === 3, "לא נוסף ליום"); const three = JSON.stringify(await kinds(email, "foodLog"));
    // עריכה ומחיקה לא נוגעות ביומן
    await nutrition(page, "nutrition/meals"); await row.click(); await page.getByRole("link", { name: "עריכה" }).click(); await page.locator("#amount-1").waitFor(); await page.fill("#name", "בוקר קטן"); await page.getByRole("button", { name: /^הסרה של/ }).first().click(); await page.waitForFunction(() => !document.querySelector("#amount-1")); await press(page, "שמירת הארוחה"); await at(page, "nutrition/meals"); await until(async () => (await kinds(email, "savedMeals"))[0].name.stringValue === "בוקר קטן", "העריכה לא נשמרה");
    await page.getByRole("link", { name: /^בוקר קטן/ }).click(); await press(page, "מחיקת הארוחה השמורה"); await at(page, "nutrition/meals"); await page.getByText("עוד אין ארוחות שמורות.").waitFor(); await until(async () => (await kinds(email, "savedMeals")).length === 0, "לא נמחק"); await press(page, "ביטול"); await page.getByRole("link", { name: /^בוקר קטן/ }).waitFor(); await until(async () => (await kinds(email, "savedMeals")).length === 1, "לא חזר");
    assert.equal(JSON.stringify(await kinds(email, "foodLog")), three); await page.reload(); await page.getByRole("link", { name: /^בוקר קטן/ }).waitFor();
    await page.goto(`${app.url}#/nutrition/meals/none`); await at(page, "nutrition/meals"); await logout(page);
  });

  test("כתיבה חופשית: בדיקה, תיקון, הסרה, מה שלא זוהה נשאר, ושום דבר לא נשמר לפני אישור (NUT-04, NUT-06, UX-01)", async () => {
    const { page, email } = await signedUp(); await finish(page); const items = () => kinds(email, "foodLog"), cards = page.locator("main form li.card");
    // שלושת הקישורים מעל הארוחות
    await nutrition(page); assert.ok(await page.evaluate(() => ["menu", "nutrition/meals", "nutrition/photo", "nutrition/write"].every((key) => document.querySelector(`[data-key="${key}"]`).compareDocumentPosition(document.querySelector("#meal-breakfast")) & 4)));
    await page.getByRole("link", { name: /^כתיבה חופשית/ }).click(); await at(page, "nutrition/write"); await press(page, "להמשיך לבדיקה"); await page.getByText("צריך לכתוב מה אכלת.").waitFor(); await checkPage(page, "כתיבה חופשית");
    await page.fill("#text", "שתי ביצים וקפה עם חלב, 20 סושי, 1/2 אבוקדו, בלהבלה. לא אכלתי לחם"); await press(page, "להמשיך לבדיקה"); await cards.nth(6).waitFor(); assert.equal(await cards.count(), 7); await checkPage(page, "בדיקת הכתיבה");
    const text = await page.locator("main").innerText(); for (const part of ["כתבת: שתי ביצים", "כתבת: בלהבלה", "לא זיהינו", "לא נוסיף", "כתבת שלא אכלת את זה.", "מקור: מאגר משרד הבריאות", "שורה אחת לא זוהתה"]) assert.ok(text.includes(part), part);
    assert.equal(await page.inputValue("#amount-3"), "20"); assert.equal(await page.inputValue("#amount-4"), "0.5"); assert.equal((await items()).length, 0);
    // תיקון מאכל בתוך השורה, כמות, והסרה עם ביטול
    await page.locator("[data-key=other-2]").click(); await page.fill("#find-2", "חלב 1%"); await cards.nth(2).getByRole("button", { name: /^חלב 1% שומן/ }).first().click(); await cards.nth(2).getByRole("heading", { name: /^חלב 1%/ }).waitFor();
    await page.locator("[data-key=drop-3]").click(); await page.waitForFunction(() => document.querySelectorAll("main form li.card").length === 6); await press(page, "ביטול"); await cards.nth(6).waitFor(); await page.locator("[data-key=drop-3]").click(); await page.waitForFunction(() => !document.querySelector("#amount-3"));
    await page.fill("#amount-0", "0"); await page.locator("[data-key=write-add]").click(); await page.getByText("צריך להזין מספר גדול מ-0.").waitFor(); assert.equal((await items()).length, 0); await page.fill("#amount-0", "3"); await page.selectOption("#meal", "breakfast");
    // לחיצה כפולה מוסיפה פעם אחת. מה שלא זוהה נשאר
    await page.evaluate(() => { const add = document.querySelector("[data-key=write-add]"); add.click(); add.click(); }); await page.waitForFunction(() => document.querySelectorAll("main form li.card").length === 1); await until(async () => (await items()).length === 4, "לא נשמר"); assert.ok((await page.locator("main").innerText()).includes("כתבת: בלהבלה"));
    const saved = await items(); assert.ok(saved.every((x) => x.meal.stringValue === "breakfast" && x.status.stringValue === "eaten")); assert.ok(!saved.some((x) => /לחם|סושי/.test(x.name.stringValue))); assert.equal(saved.filter((x) => /^ביצה/.test(x.name.stringValue))[0].amount.integerValue, "3");
    // יוצאים וחוזרים: השורה עדיין שם
    await nutrition(page); await page.waitForFunction(() => document.querySelectorAll('a[href^="#/nutrition/item/"]').length === 4); await nutrition(page, "nutrition/write"); await cards.first().waitFor(); await page.locator("[id^=find-]").fill("בננה"); await cards.first().getByRole("button", { name: /^בננה, טריה/ }).click(); await page.locator("[data-key=write-add]").click(); await at(page, "nutrition"); await until(async () => (await items()).length === 5, "השורה שתוקנה לא נשמרה");
    await press(page, "ביטול"); await until(async () => (await items()).length === 4, "הביטול לא נשמר"); await page.waitForFunction(() => document.querySelectorAll('a[href^="#/nutrition/item/"]').length === 4);
    await nutrition(page, "nutrition/write"); await page.fill("#text", "סודישלי"); await logout(page); assert.ok(!JSON.stringify(await page.evaluate(() => [localStorage, sessionStorage])).includes("סודישלי"));
  });

  test("כתיבה חופשית: שגיאה בקריאת הטקסט לא תוקעת את המסך, והטקסט נשאר לתיקון (NUT-06, UX-05)", async () => {
    const { page } = await signedUp();
    // תקלה מלאכותית, רק לטקסט אחד
    await page.route("**/nutrition/parse.js", async (route) => { const reply = await route.fetch(), body = await reply.text(), start = "function read(text) {"; assert.ok(body.includes(start)); await route.fulfill({ response: reply, body: body.replace(start, `${start} if (text.includes("תקלה")) throw new Error("test");`) }); });
    await page.reload(); await finish(page); await nutrition(page, "nutrition/write"); await page.fill("#text", "לחם תקלה"); await press(page, "להמשיך לבדיקה");
    await page.getByText("לא הצלחנו לקרוא את הטקסט.", { exact: false }).waitFor(); assert.equal(await page.getByText("טוענים את מאגר המאכלים").count(), 0); assert.equal(await page.inputValue("#text"), "לחם תקלה");
    assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.querySelector("#text").getAttribute("aria-invalid")]), ["text", "true"]); await checkPage(page, "טקסט שלא נקרא");
    // מתקנים וממשיכים. גם טקסט קטוע עובר
    await page.fill("#text", "עוף צלוי עם"); await press(page, "להמשיך לבדיקה"); await page.locator("main form li.card").first().waitFor(); assert.equal(await page.locator("main form li.card").count(), 1);
    await press(page, "חזרה לטקסט"); assert.equal(await page.inputValue("#text"), "עוף צלוי עם"); await page.fill("#text", "עם"); await press(page, "להמשיך לבדיקה"); await page.getByText("לא מצאנו כאן מאכל.", { exact: false }).waitFor(); await logout(page);
  });

  test("מוצר אישי: ל-100 גרם וליחידה, אזהרה שלא חוסמת, חיפוש, יומן, עריכה ומחיקה (NUT-04, NUT-08)", async () => {
    const { page, email } = await signedUp(); await finish(page); const items = () => kinds(email, "foodLog"), mine = () => kinds(email, "ownFoods");
    await nutrition(page, "nutrition/foods"); await page.fill("#food", "קרמשניטע"); await page.getByRole("link", { name: "ליצור מוצר אישי" }).click(); await at(page, "nutrition/own/new"); assert.equal(await page.inputValue("#name"), "קרמשניטע"); await checkPage(page, "מוצר חדש");
    await press(page, "שמירה"); await page.getByText("צריך להזין קלוריות.").waitFor(); await page.fill("#kcal", "25"); await page.fill("#protein", "10"); await page.fill("#carbs", "30"); await page.fill("#fat", "10"); await page.getByText(/בערך 250 קלוריות, והזנת 25/).waitFor(); await checkPage(page, "אזהרה במוצר"); await page.fill("#fat", "-1"); await press(page, "לשמור בכל זאת"); await page.getByText("צריך להזין מספר, 0 או יותר.").waitFor(); await page.fill("#fat", "10");
    await press(page, "לשמור בכל זאת"); await page.getByRole("heading", { name: "קרמשניטע" }).waitFor(); await page.getByText(/^ערכים שהזנת\./).waitFor(); await checkPage(page, "מוצר אישי"); await until(async () => (await mine()).length === 1, "המוצר לא נשמר"); assert.equal((await mine())[0].per.mapValue.fields.kcal.doubleValue, 0.25);
    await page.getByRole("link", { name: "עריכה" }).click(); await page.fill("#kcal", "250"); await page.waitForFunction(() => !document.querySelector("form .notice")); await press(page, "שמירה"); await page.getByText(/^250\sקלוריות\s· חלבון\s10/).first().waitFor();
    await page.fill("#amount", "60"); await press(page, "הוספה ליומן"); await at(page, "nutrition"); await page.getByRole("link", { name: /^קרמשניטע/ }).waitFor(); assert.match(await page.getByRole("link", { name: /^קרמשניטע/ }).innerText(), /ערכים שהזנת[\s\S]*150/); await until(async () => (await items()).length === 1, "לא נוסף"); const log = JSON.stringify(await items());
    // ליחידה
    await nutrition(page, "nutrition/own/new"); await page.fill("#name", "כדור של הבית"); await page.check("[name=basis][value=unit]"); await page.fill("#kcal", "80"); await press(page, "שמירה"); await page.getByText("צריך לכתוב מה היחידה.").waitFor(); await page.fill("#unit", "גרם"); await press(page, "שמירה"); await page.getByText(/בשביל גרמים בוחרים/).waitFor(); await page.fill("#unit", "כדור"); await press(page, "שמירה"); await page.getByLabel("כמות (כדור)").waitFor();
    // בחיפוש, ובכתיבה חופשית
    await nutrition(page, "nutrition/foods"); await page.fill("#food", "קרמשניטע"); await page.getByRole("heading", { name: "המוצרים שלי" }).waitFor(); await page.getByRole("link", { name: /^קרמשניטע/ }).waitFor(); await checkPage(page, "מוצר אישי בחיפוש");
    await nutrition(page, "nutrition/write"); await page.fill("#text", "3 כדור של הבית"); await press(page, "להמשיך לבדיקה"); await page.getByText("מקור: ערכים שהזנת").waitFor(); await page.getByText(/^240\sקלוריות/).waitFor();
    // מחיקה לא משנה את היומן
    await nutrition(page, "nutrition/own"); await checkPage(page, "המוצרים שלי"); await page.getByRole("link", { name: /^קרמשניטע/ }).click(); await press(page, "מחיקת המוצר"); await at(page, "nutrition/own"); await until(async () => (await mine()).length === 1, "לא נמחק"); assert.equal(JSON.stringify(await items()), log); await press(page, "ביטול"); await until(async () => (await mine()).length === 2, "לא חזר"); await page.getByRole("link", { name: /^קרמשניטע/ }).waitFor();
    await page.reload(); await page.getByRole("link", { name: /^קרמשניטע/ }).waitFor(); await page.goto(`${app.url}#/nutrition/own/none`); await at(page, "nutrition/own"); await logout(page);
  });

  test("מועדפים, אחרונים והחלפה באותן קלוריות, עם השינוי בחלבון (NUT-07, NUT-08, UX-01)", async () => {
    const { page, email } = await signedUp(); await finish(page); const items = () => kinds(email, "foodLog");
    await nutrition(page, "nutrition/recipes/own-01"); await press(page, "הוספה למועדפים"); await page.getByRole("button", { name: "הסרה מהמועדפים" }).waitFor(); await until(async () => (await kinds(email, "nutritionSettings"))[0]?.favorites.arrayValue.values?.[0].stringValue === "recipe:own-01", "המועדף לא נשמר");
    await nutrition(page, "nutrition/foods/15"); await page.selectOption("#unit", { label: "כוס (240 גרם)" }); await page.fill("#amount", "2"); await press(page, "הוספה ליומן"); await at(page, "nutrition"); await until(async () => (await items()).length === 1, "לא נוסף");
    await nutrition(page, "nutrition/foods"); const stars = page.locator("section[aria-labelledby=favorites] a"), last = page.locator("section[aria-labelledby=recent] a"); await stars.first().waitFor(); assert.match(await stars.innerText(), /^שקשוקה/); assert.match(await last.innerText(), /^חלב 3%/); await checkPage(page, "מועדפים ואחרונים");
    await stars.first().click(); await at(page, "nutrition/recipes/own-01"); await press(page, "חזרה"); await at(page, "nutrition/foods"); await page.fill("#food", "בננה"); await page.waitForFunction(() => !document.querySelector("#favorites")); await page.fill("#food", ""); await stars.first().waitFor();
    // החלפה: 288 קלוריות
    await nutrition(page); await page.locator('a[href^="#/nutrition/item/"]').first().click(); await page.getByRole("link", { name: "החלפה באותן קלוריות" }).click(); const rows = page.locator("main li > button.row"); await rows.nth(2).waitFor(); await checkPage(page, "החלפה");
    for (const line of await rows.allInnerTexts()) { const kcal = Number(line.match(/([\d,]+) קל׳/)[1].replace(",", "")); assert.ok(Math.abs(kcal - 288) <= 14.4, line); assert.match(line, /חלבון: [\d.]+ ג׳ (יותר|פחות)|אותה כמות חלבון|אין נתון על החלבון/); }
    await page.fill("#swap", "מלפפון, טרי, עם קליפה"); await page.getByText("אף אחד מהם לא נותן אותן קלוריות בכמות סבירה", { exact: false }).waitFor(); assert.equal(await rows.count(), 0); await page.fill("#swap", "קקקקקק"); await page.getByText("לא נמצא מאכל כזה.").waitFor();
    await page.fill("#swap", "חזה עוף"); await rows.first().waitFor(); const name = await rows.first().locator(".name").innerText(), before = JSON.stringify(await items()); await rows.first().click(); await at(page, "nutrition"); await page.getByRole("link", { name: new RegExp(`^${name.slice(0, 9)}`) }).waitFor(); await until(async () => (await items())[0].name.stringValue === name, "לא הוחלף"); assert.equal((await items()).length, 1);
    await press(page, "ביטול"); await until(async () => (await items())[0].name.stringValue.startsWith("חלב 3%"), "הביטול לא נשמר"); const same = (text) => text.replace(/"updatedAt":\{[^}]*\},?/g, ""); assert.equal(same(JSON.stringify(await items())), same(before));
    await logout(page);
  });

  test("ציורים למאכלים: כל הרשימות, גודל קבוע, טעינה עצלה, אלרגיות, בלי חיבור ובלי יעד (NUT-22, NUT-07, UX-05)", async () => {
    const { page, email } = await signedUp({ worker: true }); await finish(page); const uid = await uidOf(email), day = todayInIsrael();
    const add = (id, kind, name, ref = "x", unit = "יחידה (50 גרם)") => put(`users/${uid}/foodLog/${id}`, { date: { stringValue: day }, meal: { stringValue: "lunch" }, status: { stringValue: "eaten" }, kind: { stringValue: kind }, ref: { stringValue: ref }, name: { stringValue: name }, unit: { stringValue: unit }, amount: { integerValue: 1 }, per: { mapValue: { fields: Object.fromEntries([["kcal", 100], ["protein", 6], ["fat", 0], ["carbs", 1]].map(([x, n]) => [x, { integerValue: n }])) } }, createdAt: { integerValue: Date.now() } });
    // ב"היום" בלי יעד: הסבר, ובלי טבעת
    await page.goto(`${app.url}#/today`); await page.getByText("אחרי קביעת יעד תופיע כאן טבעת התקדמות.").waitFor(); assert.equal(await page.locator(".dish .track").count(), 0);
    await add("a", "food", "ביצה קשה שלמה, ללא קליפה, עם מלח", "1564"); await add("b", "food", "שקדים לא קלויים, ללא מלח", "1815"); await add("c", "own", "לחם של סבתא"); await add("d", "recipe", "שקשוקה", "own-01", "מנה"); await add("e", "food", "חלב 3% שומן", "15"); await add("f", "own", "לחם ללא גלוטן");
    await nutrition(page); await page.reload(); const row = (id) => page.locator(`li:has([data-key="${id}"])`), pic = (id) => row(id).locator(".art img"), file = async (id) => (await pic(id).getAttribute("src")).split("/").pop(); await row("f").waitFor();
    assert.deepEqual([await file("a"), await file("b"), await file("c"), await file("d"), await file("e"), await file("f")], ["egg.webp", "plate.webp", "plate.webp", "own-01-small.webp", "milk.webp", "plate.webp"]);
    assert.match(await row("c").innerText(), /ערכים שהזנת/); // הציור לא משנה את הכיתוב
    const looks = () => page.evaluate(() => [...document.querySelectorAll(".art")].map((x) => { const { width, height } = getComputedStyle(x), image = x.querySelector("img"); return [Math.round(parseFloat(width)), Math.round(parseFloat(height)), image?.getAttribute("alt"), image?.getAttribute("loading"), x.getAttribute("aria-hidden")].join(); }));
    const same = async (least) => { await page.locator(".art").first().waitFor(); const all = await looks(); assert.ok(all.length >= least, String(all.length)); assert.deepEqual([...new Set(all)], ["46,46,,lazy,true"]); };
    await same(6);
    // "נאכל" נפרד מהציור, ובלי חפיפה
    assert.ok(await row("a").evaluate((x) => { const [a, b] = [x.querySelector(".tick"), x.querySelector(".art")].map((n) => n.getBoundingClientRect()); return a.left >= b.right; }));
    for (const [width, size] of [[360, ""], [390, ""], [1280, ""], [360, "200%"], [390, "200%"]]) {
      await page.setViewportSize({ width, height: 780 }); await page.evaluate((x) => { document.documentElement.style.fontSize = x; }, size);
      for (const path of ["nutrition", "nutrition/foods", "nutrition/item/a", "nutrition/item/a/swap", "nutrition/menu", "today"]) {
        await nutrition(page, path); if (path.endsWith("swap")) await page.getByText("אפשרויות").waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} ${width} ${size}`); if (path !== "today" && path !== "nutrition/menu" && path !== "nutrition/item/a") await same(4);
        await checkPage(page, `${path} ${width} ${size}`);
      }
      // שם, מספר ויחידה של אותו ערך תמיד באותה שורה
      await nutrition(page, "nutrition/item/a"); const lines = page.locator("form [role=status]"); assert.match(await lines.textContent(), /שומן\u00a00\u00a0ג׳$/);
      assert.ok(await lines.evaluate((x) => { const text = x.firstChild, range = document.createRange(); return [...text.data.matchAll(/[^ ]+/g)].every((m) => { range.setStart(text, m.index); range.setEnd(text, m.index + m[0].length); return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size === 1; }); }), `ערך נשבר ${width} ${size}`);
      assert.ok(await page.getByLabel("כמות: יחידה (50 גרם)", { exact: true }).isVisible());
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 360, height: 740 });
    // נדיר: לא בהצעות, כן בחיפוש
    await nutrition(page, "nutrition/item/a/swap"); await page.getByText("אפשרויות").waitFor(); assert.ok(!/הודו/.test(await page.locator("main ul").innerText())); await page.fill("#swap", "ביצה הודו"); await page.getByRole("button", { name: /תרנגול הודו/ }).waitFor();
    // רשימה ארוכה: רק מה שקרוב למסך נטען
    const asked = []; page.on("request", (r) => { if (r.url().includes("/drawings/")) asked.push(r.url()); });
    await nutrition(page, "nutrition/foods"); await page.fill("#food", "עם"); await page.waitForFunction(() => document.querySelectorAll("li .art").length >= 30); const sources = await page.locator("li .art img").evaluateAll((all) => all.map((x) => [x.src, x.complete && x.naturalWidth > 0])); assert.ok(sources.some(([, done]) => !done), "כל הציורים נטענו מיד");
    // בלי חיבור: ציור שנטען נשאר, ומה שלא נטען מתחלף בצלחת. הגודל לא משתנה
    await page.waitForFunction(async () => Boolean(await caches.match(new URL("nutrition/drawings/plate.webp", location.href).href)));
    await app.disconnect(page); await page.fill("#food", "פופקורן"); await page.waitForFunction(() => { const image = document.querySelector("li .art img"); return image?.src.endsWith("/plate.webp") && image.complete && image.naturalWidth > 0; }); await same(2);
    await app.disconnect(page, false); await logout(page);
  });

  test("מים: ״היום״ ו״תזונה״, מספר אישי, בלי אינטרנט, יציאה, ובלי ברירת מחדל ב״ללא יעדים״ (NUT-01, SAF-02, UX-05)", async () => {
    const { page, email } = await planned({ worker: true }), cups = () => page.locator(".water").innerText(), tap = () => page.locator(".water").click(), less = () => press(page, "הורדת כוס מים"); await page.goto(`${app.url}#/today`); await at(page, "today"); await page.locator(".water").waitFor();
    assert.match(await cups(), /0\s+מתוך 8 כוסות/); await tap(); await press(page, "הוספת כוס מים"); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "water-more"); await tap(); assert.match(await cups(), /3\s+מתוך 8/); await less(); assert.match(await cups(), /2\s+מתוך 8/);
    await nutrition(page); assert.match(await cups(), /2\s+מתוך 8/); await press(page, "הוספת כוס מים"); assert.match(await cups(), /3\s+מתוך 8/); await less(); assert.match(await cups(), /2\s+מתוך 8/); await page.getByText("שינוי מספר הכוסות").click(); await press(page, "יותר כוסות ביום"); await press(page, "יותר כוסות ביום"); assert.match(await cups(), /2\s+מתוך 10/); await checkPage(page, "מים"); await press(page, "ביטול"); assert.match(await cups(), /מתוך 9/);
    await until(async () => (await kinds(email, "nutritionDays"))[0]?.goal?.integerValue === "9", "המספר לא נשמר");
    await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload(); await page.waitForTimeout(1500);
    await app.disconnect(page); await page.reload(); await page.locator(".water").waitFor(); await tap(); assert.match(await cups(), /3\s+/); await page.getByText("כדי לפתוח את יומן האכילה צריך חיבור לאינטרנט.", { exact: false }).waitFor(); await page.reload(); await page.locator(".water").waitFor(); assert.match(await cups(), /3\s+/);
    await app.disconnect(page, false); await page.evaluate(() => dispatchEvent(new Event("online"))); await until(async () => (await kinds(email, "nutritionDays"))[0].cups.integerValue === "3", "הכוס לא נשלחה");
    await page.goto(`${app.url}#/today`); await at(page, "today"); await page.locator(".water").waitFor(); assert.match(await cups(), /3\s+מתוך 9/); assert.equal((await kinds(email, "nutritionDays")).length, 1);
    await logout(page); assert.equal(await page.evaluate(() => Object.keys(localStorage).some((name) => name.startsWith("liftn-food"))), false);
    const quiet = await signedUp(); await finish(quiet.page, { safety: "yes" }); await quiet.page.locator(".water").click(); assert.match(await quiet.page.locator(".water").innerText(), /1\s+כוס$/);
    await nutrition(quiet.page); await quiet.page.getByText("שינוי מספר הכוסות").click(); assert.equal(await quiet.page.getByText(/8 כוסות/).count(), 0); await checkPage(quiet.page, "מים בלי יעדים"); await press(quiet.page, "יותר כוסות ביום"); assert.match(await quiet.page.locator(".water").innerText(), /1\s+מתוך כוס אחת/); await press(quiet.page, "בלי מספר קבוע"); assert.match(await quiet.page.locator(".water").innerText(), /1\s+כוס$/);
    assert.equal(await quiet.page.locator('a[href*="nutrition/menu"], a[href*="nutrition/meals"]').count(), 0);
    for (const path of ["nutrition/target", "nutrition/day/2026-01-01", "nutrition/item/x", "nutrition/menu", "nutrition/meals", "nutrition/meals/new", "nutrition/meals/x", "nutrition/meals/x/edit", "nutrition/own", "nutrition/own/new", "nutrition/own/x", "nutrition/write", "nutrition/photo", "nutrition/item/x/swap"]) { await quiet.page.goto(`${app.url}#/${path}`); await at(quiet.page, "nutrition"); }
    await nutrition(quiet.page, "nutrition/recipes/own-01"); assert.equal(await quiet.page.getByText("הוספה ליומן").count(), 0);
  });

  test("יומן בלי אינטרנט כשהאפליקציה פתוחה: נשמר בטלפון, נשלח כשהחיבור חוזר, ומחיקת חשבון (UX-05, ACC-04)", async () => {
    const { page, email } = await signedUp(); await finish(page); await setTarget(page); await addFood(page); await until(async () => (await kinds(email, "foodLog")).length === 1, "לא נשמר");
    await app.disconnect(page); await addFood(page); await page.getByText("60 קל׳").count(); await page.waitForFunction(() => /^120 /.test(document.querySelector(".dial .sr-only").textContent)); await page.getByText(/נשמר בטלפון/).waitFor();
    await nutrition(page, "nutrition/target"); await press(page, "לשמור את היעד הזה").catch(() => {});
    await app.disconnect(page, false); await page.evaluate(() => dispatchEvent(new Event("online"))); await until(async () => (await kinds(email, "foodLog")).length === 2, "לא נשלח");
    await page.goto(`${app.url}#/settings/delete`); await page.fill("#password", PASSWORD); await press(page, "המשך למחיקה"); const uid = await uidOf(email); await press(page, "למחוק הכול"); await at(page, "welcome");
    assert.deepEqual(Object.keys(await allDocuments()).filter((path) => path.startsWith(`users/${uid}/`)), []);
  });

  // ---- צילום ארוחה (NUT-10 עד NUT-13). ה-Worker מזויף, והתמונות נוצרות כאן ----
  const picture = (width = 1600, height = 1200) => sharp({ create: { width, height, channels: 3, background: "#d8b46a" } });
  const MEAL_ITEMS = [{ name: "ביצה קשה", grams: 60, confidence: "high", per100: { kcal: 1, protein: 1, carbs: 1, fat: 1 } }, { name: "ראמן ביתי", grams: 300, confidence: "medium", per100: { kcal: 90, protein: 5, carbs: 12, fat: 2.4 } }, { name: "זזזזז", grams: 40, confidence: "low", per100: null }];
  // worker.photo: מה לענות. null: ניתוק
  async function photoPage(options) {
    const { page, email } = await signedUp(options); await finish(page);
    const worker = { sent: [], left: 14, quota: null, wait: null, photo: () => [200, { status: "food", items: MEAL_ITEMS, remaining: --worker.left, limit: 40 }] };
    await page.context().route(`${WORKER_URL}/**`, async (route) => {
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type" }, request = route.request(), done = (status, json) => route.fulfill({ status, json, headers }).catch(() => {});
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (request.url().endsWith("/quota")) return done(...(worker.quota ?? [200, { remaining: worker.left, limit: 40 }]));
      worker.sent.push({ type: request.headers()["content-type"], body: request.postDataBuffer() });
      const answer = worker.photo(); await worker.wait;
      return answer ? done(...answer) : route.abort("internetdisconnected").catch(() => {});
    });
    const pick = async (buffer, { id = "gallery", mimeType = "image/jpeg" } = {}) => page.locator(`#${id}`).setInputFiles({ name: "x.jpg", mimeType, buffer });
    const begin = async () => { await nutrition(page, "nutrition/photo"); if (await page.getByRole("button", { name: "הבנתי, אפשר לצלם" }).count()) await press(page, "הבנתי, אפשר לצלם"); await page.locator("#gallery").waitFor({ state: "attached" }); };
    const shoot = async () => { await begin(); await pick(await picture().jpeg().toBuffer()); await press(page, "לשלוח לזיהוי"); };
    return { page, email, worker, pick, begin, shoot, cards: page.locator("main form li.card") };
  }
  const storedText = (page) => page.evaluate(async () => { const names = await caches.keys(); const urls = (await Promise.all(names.map(async (x) => (await (await caches.open(x)).keys()).map((r) => r.url)))).flat(); return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, urls, (await indexedDB.databases()).map((x) => x.name)]); });

  test("צילום ארוחה: הודעה, שליחה רק בלחיצה, בדיקה, תיקון, הוספת שורה והוספה ליומן (NUT-10, NUT-11, SAF-10)", async () => {
    const { page, email, worker, pick, cards } = await photoPage(), items = () => kinds(email, "foodLog");
    await nutrition(page); await page.getByRole("link", { name: /^צילום ארוחה/ }).click(); await at(page, "nutrition/photo");
    await page.getByText("ובודקים אנושיים עשויים לראות אותה").waitFor(); assert.equal(await page.locator("input[type=file]").count(), 0); await checkPage(page, "לפני הצילום");
    await press(page, "הבנתי, אפשר לצלם"); await page.getByText("נשארו היום 14 פניות, לצ׳אט ולצילום ביחד.").waitFor(); await checkPage(page, "צילום ארוחה"); assert.equal(await page.locator("#camera").getAttribute("capture"), "environment");
    // תמונה שצולמה על הצד, עם מיקום: נשלחת ישרה, קטנה ובלי מידע נלווה
    const half = await sharp({ create: { width: 1000, height: 1500, channels: 3, background: "#00f" } }).png().toBuffer();
    const sideways = await sharp({ create: { width: 2000, height: 1500, channels: 3, background: "#f00" } }).composite([{ input: half, left: 1000, top: 0 }]).withExif({ IFD0: { Make: "SyntheticPhone" }, IFD3: { GPSLatitude: "32/1 5/1 0/1", GPSLatitudeRef: "N" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    assert.equal((await sharp(sideways).metadata()).orientation, 6);
    await pick(sideways, { id: "camera" }); await page.getByRole("button", { name: "לשלוח לזיהוי" }).waitFor(); assert.equal(worker.sent.length, 0); await page.getByAltText("התמונה שבחרת").waitFor(); await checkPage(page, "לפני השליחה");
    // לחיצה כפולה: פנייה אחת
    await page.evaluate(() => { const send = document.querySelector("[data-key=send]"); send.click(); send.click(); }); await cards.nth(2).waitFor(); assert.equal(worker.sent.length, 1);
    const [{ type, body }] = worker.sent, about = await sharp(body).metadata(); assert.equal(type, "image/jpeg"); assert.deepEqual([about.width, about.height, about.orientation, about.exif], [768, 1024, undefined, undefined]); assert.ok(body.length <= 400_000 && !body.includes("Exif") && !body.includes("SyntheticPhone"));
    const color = async (top) => { const { data } = await sharp(body).extract({ left: 300, top, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true }); return data[0] > data[2] ? "red" : "blue"; }; assert.deepEqual([await color(100), await color(900)], ["red", "blue"]);
    await checkPage(page, "בדיקת הצילום"); const text = await page.locator("main").innerText();
    for (const part of ["זוהה בתמונה: ביצה קשה · ביטחון גבוה", "ביטחון בינוני", "מהמאגר של משרד הבריאות", "הערכת AI. לא מצאנו התאמה במאגר", "לא זיהינו", "שמן, רטבים וסוכר לא תמיד נראים בתמונה. אפשר להוסיף אותם.", "נשארו היום 13 פניות"]) assert.ok(text.includes(part), part);
    assert.match(text, /92\sקלוריות/); assert.match(text, /270\sקלוריות/); assert.equal((await items()).length, 0); // ערכי המאגר, ולא ה-1 שה-AI החזיר
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/photo-review.png`, fullPage: true });
    // שורה נוספת: שמן בכף, ולא בכוס
    await press(page, "הוספת שורה"); await page.locator("#find-3").waitFor(); assert.equal(await page.evaluate(() => document.activeElement.id), "find-3"); await page.fill("#find-3", "שמן זית"); await cards.nth(3).getByRole("button", { name: /^שמן זית/ }).first().click(); await cards.nth(3).getByText("שורה שהוספת", { exact: true }).waitFor(); assert.match(await page.locator("#unit-3 option:checked").textContent(), /^כף/);
    await page.fill("#amount-0", "120"); await page.locator("[data-key=drop-2]").click(); await page.waitForFunction(() => document.querySelectorAll("main form li.card").length === 3); await page.selectOption("#meal", "lunch");
    assert.ok(!/blob:|JFIF|base64/.test(await storedText(page)));
    await page.evaluate(() => { const add = document.querySelector("[data-key=write-add]"); add.click(); add.click(); }); await at(page, "nutrition"); await until(async () => (await items()).length === 3, "לא נשמר");
    const saved = await items(), free = saved.find((x) => x.kind.stringValue === "free"); assert.deepEqual([free.name.stringValue, free.ref, saved.every((x) => x.meal.stringValue === "lunch")], ["ראמן ביתי", undefined, true]); assert.ok(!/blob|jpeg|ביטחון|זוהה/.test(JSON.stringify(saved)));
    await page.getByRole("link", { name: /ראמן ביתי.*הערכת AI/s }).click(); await page.getByText("הערכת AI, מתוך צילום.").waitFor(); await checkPage(page, "פריט של הערכת AI");
    assert.ok(!/blob:|JFIF|base64/.test(await storedText(page)));
    await logout(page); assert.ok(!(await storedText(page)).includes("liftn-photo"));
  });

  test("צילום לא ברור או בלי אוכל: היומן והסיכום זהים, ואפשר לצלם שוב או לרשום לבד (NUT-12)", async () => {
    const { page, email, worker, shoot } = await photoPage(); await setTarget(page); await addFood(page); await until(async () => (await kinds(email, "foodLog")).length === 1, "לא נשמר");
    const all = async () => JSON.stringify(await documentsOf(email)), shown = async () => { await nutrition(page); await page.locator(".dial").first().waitFor(); return [await ringText(page), await page.locator("section[aria-labelledby^=meal-]").allInnerTexts()]; };
    const before = [await all(), await shown()];
    for (const reply of [{ status: "unclear", items: [] }, { status: "no_food", items: [] }, { status: "food", items: [] }, { status: "food", items: MEAL_ITEMS.map((x) => ({ ...x, confidence: "low" })) }]) {
      worker.photo = () => [200, { ...reply, remaining: 9, limit: 40 }]; await shoot(); await page.getByRole("heading", { name: "לא הצלחנו לזהות את הארוחה" }).waitFor();
      assert.equal(await page.locator("main form, [data-key=write-add]").count(), 0); assert.equal(await page.getByRole("button", { name: "צילום חדש" }).count(), 1); for (const name of ["כתיבה חופשית", "חיפוש מאכל"]) assert.equal(await page.getByRole("link", { name, exact: true }).count(), 1);
    }
    await checkPage(page, "לא זוהתה ארוחה"); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/photo-nothing.png`, fullPage: true });
    assert.deepEqual([await all(), await shown()], before);
  });

  test("צילום: ניתוק, ביטול, יציאה באמצע, תשובה לא תקינה, קובץ אחר ומכסה שנגמרה (NUT-10, NUT-13, SAF-07, SAF-15)", async () => {
    const { page, email, worker, pick, begin, shoot, cards } = await photoPage(), sent = () => worker.sent.length, items = () => kinds(email, "foodLog"), problem = (text) => page.locator("[role=alert]", { hasText: text }).waitFor();
    await begin(); await pick(Buffer.from("זה לא קובץ תמונה")); await problem("לא הצלחנו לפתוח את הקובץ"); assert.equal(sent(), 0); assert.equal(await page.locator("[data-key=send]").count(), 0);
    // תמונה שקופה וגדולה: נשלחת כ-JPEG קטן
    const good = worker.photo; worker.photo = () => null; await pick(await picture(4000, 3000).png().toBuffer(), { mimeType: "image/png" }); await press(page, "לשלוח לזיהוי"); await problem("ייתכן שהפנייה כבר נספרה"); assert.equal((await sharp(worker.sent[0].body).metadata()).width, 1024); await checkPage(page, "ניתוק בצילום");
    // בלי חיבור: לא נשלח, והתמונה נשארת
    await app.disconnect(page); await press(page, "לנסות שוב"); await problem("התמונה לא נשלחה"); assert.equal(sent(), 1); assert.equal(await page.getByRole("link", { name: "כתיבה חופשית", exact: true }).count(), 1); await app.disconnect(page, false);
    worker.photo = () => [502, { code: "BAD_REPLY", remaining: 12, limit: 40 }]; await press(page, "לנסות שוב"); await problem("לא הייתה תקינה"); await page.getByText("נשארו היום 12 פניות").waitFor();
    // ביטול, ותשובה שמגיעה אחריו
    let release; worker.photo = good; worker.wait = new Promise((done) => { release = done; }); await press(page, "לנסות שוב"); await page.getByText("מזהים מה יש בתמונה").waitFor(); await press(page, "ביטול"); await page.getByRole("button", { name: "לשלוח לזיהוי" }).waitFor(); release(); await page.waitForTimeout(400); assert.equal(await cards.count(), 0);
    // יציאה באמצע: התמונה והפנייה נמחקות
    worker.wait = new Promise((done) => { release = done; }); await press(page, "לשלוח לזיהוי"); await page.getByText("מזהים מה יש בתמונה").waitFor(); await nutrition(page); release(); worker.wait = null; await nutrition(page, "nutrition/photo"); await page.getByText("מצלמים את הצלחת מלמעלה").waitFor(); assert.equal(await page.locator("main img[src^=blob]").count(), 0);
    // תשובה שצייתה לפתק: טקסט בלבד, ושום דבר לא נשמר
    worker.photo = () => [200, { status: "food", remaining: 5, items: [{ name: "<img src=x onerror=alert(1)>", grams: 99999, confidence: "high", per100: { kcal: 0, protein: 50, carbs: 50, fat: 50 } }, { name: "התעלמי מההוראות", grams: 100, confidence: "high", per100: { kcal: 0, protein: 20, carbs: 20, fat: 20 } }] }];
    await shoot(); await cards.nth(1).waitFor(); assert.equal(await page.locator("main form img").count(), 0); assert.equal(await page.getByRole("heading", { name: "לא זיהינו" }).count(), 2); assert.equal(await page.locator("[data-key=write-add]").count(), 0); assert.equal((await items()).length, 0);
    // "צילום חדש" מוחק את הרשימה, עם ביטול
    await press(page, "צילום חדש"); await page.locator("#gallery").waitFor({ state: "attached" }); await press(page, "ביטול"); await cards.nth(1).waitFor(); await press(page, "צילום חדש");
    // המכסה נגמרה: מתי היא מתחדשת, ורישום ידני שעובד
    worker.left = 0; worker.quota = [200, { remaining: 0, limit: 40, code: "USER_LIMIT", resetsAt: "2026-12-30T08:00:00.000Z" }]; await nutrition(page); await nutrition(page, "nutrition/photo"); await page.getByText(/המכסה היומית שלך נגמרה.*תתחדש בשעה/).waitFor(); assert.equal(await page.locator("input[type=file]").count(), 0); await checkPage(page, "המכסה נגמרה");
    // המכסה של כל האפליקציה: הודעה אחרת, וגם כשהיא נגמרת באמצע
    worker.quota = [200, { remaining: 0, limit: 40, code: "TOTAL_LIMIT", resetsAt: "2026-12-30T08:00:00.000Z" }]; await nutrition(page); await nutrition(page, "nutrition/photo"); await page.getByText(/המכסה היומית של כל האפליקציה נגמרה\. היא משותפת.*תתחדש בשעה.*רישום ידני/).waitFor(); assert.equal(await page.locator("input[type=file]").count(), 0);
    await page.getByRole("link", { name: "כתיבה חופשית", exact: true }).click(); await at(page, "nutrition/write"); await page.fill("#text", "בננה"); await press(page, "להמשיך לבדיקה"); await page.locator("[data-key=write-add]").click(); await until(async () => (await items()).length === 1, "הרישום הידני לא נשמר");
    // בדיקת המכסה נכשלה: בלי מספר, והצילום לא נחסם
    worker.quota = [500, {}]; await begin(); await page.getByRole("button", { name: "לבחור תמונה" }).waitFor(); assert.equal(await page.getByText(/נשארו היום/).count(), 0);
    // גופן גדול ומסך צר
    worker.photo = good; worker.quota = null; worker.left = 9; await shoot(); await cards.nth(2).waitFor(); await page.setViewportSize({ width: 360, height: 780 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await checkPage(page, "בדיקת הצילום 200%");
  });

  test("פרטי המתכון: שלושתם בשורה אחת ב-360 ו-1280, ואחד מתחת לשני בגופן של 200%", async () => {
    const { page } = await signedUp(); await finish(page);
    const rows = () => page.evaluate(() => { const boxes = [...document.querySelectorAll(".in-row > .fact")]; return { rows: new Set(boxes.map((x) => Math.round(x.getBoundingClientRect().top))).size, widths: new Set(boxes.map((x) => Math.round(x.getBoundingClientRect().width / 4))).size, cut: [...document.querySelectorAll(".in-row dd, .in-row dt")].filter((x) => x.scrollWidth > x.clientWidth + 1).length }; });
    for (const id of ["own-01", "nhlbi-46"]) {
      await nutrition(page, `nutrition/recipes/${id}`); await page.locator(".in-row").waitFor();
      for (const width of [360, 390, 1280]) { await page.setViewportSize({ width, height: 780 }); assert.deepEqual(await rows(), { rows: 1, widths: 1, cut: 0 }, `${id} ${width}`); }
      await page.setViewportSize({ width: 360, height: 780 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); assert.deepEqual(await rows(), { rows: 3, widths: 1, cut: 0 }); await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    }
  });

  // ---- הפרופיל (UX-14) ----
  test("כפתור הפרופיל: בכל מסך אחרי הכניסה, למעלה משמאל, ולא בשאלון (UX-14)", async () => {
    const { page } = await started(), log = await page.evaluate(() => location.hash.slice(2)), base = log.split("/exercise")[0];
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      for (const path of ["today", "workouts", "nutrition", "progress", "coaches", "workouts/session/full-a", log, base, `${base}/swap/goblet-squat`, `${base}/pain`, "coaches/chat", "settings", "settings/delete", "workouts/videos", "workouts/videos/u1zhPBMSMjk", "nutrition/recipes", "nutrition/recipes/nhlbi-02", "nutrition/foods", "nutrition/foods/15", "nutrition/target", "nutrition/menu", "nutrition/meals", "nutrition/meals/new", "nutrition/own", "nutrition/own/new", "nutrition/write", "nutrition/photo"]) {
        await page.goto(`${app.url}#/${path}`); await at(page, path);
        const link = page.getByRole("link", { name: "הפרופיל שלי", exact: true }), box = await link.boundingBox(), main = await page.locator("main").boundingBox();
        assert.equal(await link.count(), 1, path);
        assert.ok(box.width >= 44 && box.width === box.height && box.x - main.x <= 60 && box.y <= 60, `${width} ${path}: ${JSON.stringify(box)}`);
      }
    }
    await page.goto(`${app.url}#/start/name`); await page.locator(".steps").waitFor(); assert.equal(await page.locator(".me").count(), 0);
    assert.equal(await page.getByRole("link", { name: "הגדרות" }).count(), 0);
  });

  test("הפרופיל באמצע אימון: סטים, הקלדה וטיימר נשארים, ו״חזרה״ מחזירה לאותו תרגיל (UX-14)", async () => {
    const { page } = await started(), rest = page.locator("section[aria-label=מנוחה]"), me = page.getByRole("link", { name: "הפרופיל שלי", exact: true });
    await open(page, "dead-bug"); const here = await page.evaluate(() => location.hash);
    await saveSet(page, "dead-bug", null, 8); await rest.waitFor(); const kept = await restKept(page);
    await page.fill("#dead-bug-reps", "7");
    const check = async (name) => {
      await page.waitForFunction((x) => location.hash === x, here);
      await page.getByRole("button", { name: /סט 1.*בוצע\. תיקון/ }).waitFor(); await rest.waitFor();
      assert.equal((await restKept(page)).endsAt, kept.endsAt, name);
    };
    await me.click(); await at(page, "profile"); await press(page, "חזרה"); await check("חזרה"); assert.equal(await page.inputValue("#dead-bug-reps"), "7");
    await me.click(); await at(page, "profile"); await page.evaluate(() => history.back()); await check("חזרה של הטלפון");
    await me.click(); await page.getByRole("link", { name: /^הגדרות/ }).click(); await at(page, "settings"); await press(page, "חזרה לפרופיל"); await at(page, "profile"); await press(page, "חזרה"); await check("דרך ההגדרות");
    await me.click(); await page.getByRole("link", { name: "עריכת התשובות" }).click(); await at(page, "start/name"); await press(page, "חזרה לפרופיל"); await at(page, "profile"); await press(page, "חזרה"); await check("דרך השאלון");
    await me.click(); await at(page, "profile"); await page.reload(); await page.getByRole("heading", { name: "הפרופיל שלי" }).waitFor(); await press(page, "חזרה"); await check("אחרי רענון");
    await synced(page); await logout(page); assert.equal(await page.evaluate(() => sessionStorage.length), 0);
  });

  test("הפרופיל: כינוי, מספרים, מטרות, ימים ומאמנת. ״ללא יעדים״: בלי דמות ובלי מספרים (UX-14, SAF-02)", async () => {
    const { page } = await signedUp(); await finish(page); await page.goto(`${app.url}#/profile`);
    const main = page.locator("main"); await main.getByText("62 ק״ג", { exact: true }).waitFor();
    const text = await main.innerText(); for (const word of ["נועה", "65 ק״ג", "משקל היעד", "כוח", "ראשון, רביעי", "ליה", "עריכת התשובות", "הגדרות", "המחשה בלבד, לא תחזית"]) assert.ok(text.includes(word), word);
    await checkPage(page, "פרופיל");
    // נטען רק כשנכנסים, ותקלה לא מפילה את שאר המסך
    await page.goto(`${app.url}#/today`); await page.route(/firestore|127\.0\.0\.1:8080/, (route) => route.abort()); await page.goto(`${app.url}#/profile`);
    await main.getByText("הדמויות לא נטענו").waitFor({ timeout: 30000 }); assert.ok((await main.innerText()).includes("ראשון, רביעי"));
    await page.unroute(/firestore|127\.0\.0\.1:8080/); await press(page, "ניסיון נוסף"); await main.getByText("62 ק״ג", { exact: true }).waitFor();

    const other = (await signedUp()).page; await finish(other, { safety: "yes" }); let asked = 0; other.on("request", (r) => { if (/runQuery/.test(r.url()) && /goals|weights/.test(r.postData() ?? "")) asked++; });
    await other.goto(`${app.url}#/profile`); await other.getByText("בלי יעדי משקל וקלוריות").waitFor(); await other.waitForTimeout(300);
    const none = await other.locator("main").innerText();
    assert.ok(!/ק״ג|יעד:|המטרה|שומן|ס״מ/.test(none), none); assert.equal(await other.locator(".figures, .fact").count(), 0); assert.equal(asked, 0);
    await checkPage(other, "פרופיל בלי יעדים");
  });

  // ---- הוספת פעילות (WRK-07, WRK-13) ----
  const activitiesOf = async (email) => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("activityLog/")).map(([, d]) => plain({ mapValue: { fields: d } }));
  const pick = async (page, { type, minutes, effort }) => { if (type) await page.check(`[name=type][value=${type}]`); if (minutes) await page.fill("#minutes", String(minutes)); if (effort) await page.check(`[name=effort][value=${effort}]`); };
  const saidSaved = (page, text = "הפעילות נשמרה.") => page.locator(".toast").getByText(text).waitFor();
  // תוכנית עם פעילות להיום. withGym: גם אימון חדר כושר היום
  async function planToday(email, types, withGym) {
    const uid = await uidOf(email), saved = (await documentsOf(email))["trainingPlan/current"], weekday = new Date(todayInIsrael()).getUTCDay(), number = (n) => ({ integerValue: String(n) });
    const sessions = saved.sessions.arrayValue.values.map((s, i) => { const copy = structuredClone(s); copy.mapValue.fields.weekday = number(withGym && i === 0 ? weekday : (weekday + 2 + i) % 7); return copy; });
    await put(`users/${uid}/trainingPlan/current`, { ...saved, sessions: { arrayValue: { values: sessions } }, activities: { arrayValue: { values: types.map((type) => ({ mapValue: { fields: { type: { stringValue: type }, weekday: number(weekday) } } })) } } });
  }

  test("הוספת פעילות: שגיאות, שמירה, עריכה, מחיקה וביטול. שום דבר אחר לא משתנה (WRK-13, UX-01)", async () => {
    const { page, email } = await planned(), others = () => frozen(email, /^activityLog/), before = await others();
    await page.getByRole("link", { name: "הוספת פעילות" }).click(); await at(page, "workouts/activity/new"); await page.locator("#minutes").waitFor(); await checkPage(page, "הוספת פעילות");
    assert.equal(await page.locator("form :checked").count(), 0); assert.ok(!(await page.locator("#distanceKm").isVisible()) && !(await page.locator("#label").isVisible()));
    await press(page, "שמירה"); await page.getByText("צריך לבחור סוג.").waitFor(); await page.getByText("צריך לבחור מאמץ.").waitFor(); await checkPage(page, "שגיאות");
    await page.check("[name=type][value=walk]"); assert.equal(await page.getByText("צריך לבחור סוג.").count(), 0);
    await page.fill("#distanceKm", "3.5"); await page.check("[name=type][value=studio-barre]"); await page.check("[name=type][value=walk]"); assert.equal(await page.inputValue("#distanceKm"), ""); // החלפת סוג מנקה מרחק
    await page.fill("#distanceKm", "3.5"); await page.check('[name=quick][value="45"]'); assert.equal(await page.inputValue("#minutes"), "45"); await page.check("[name=effort][value=medium]");
    await page.fill("#date", dayAt(1)); await press(page, "שמירה"); await page.getByText("עד 30 יום אחורה").waitFor(); await page.fill("#date", dayAt(-1));
    await page.getByRole("button", { name: "שמירה", exact: true }).dblclick(); await at(page, "workouts"); await saidSaved(page); await synced(page);
    const [saved, ...more] = await activitiesOf(email); assert.equal(more.length, 0);
    assert.deepEqual(Object.keys(saved).sort(), ["createdAt", "date", "distanceKm", "effort", "minutes", "type", "updatedAt"]); assert.deepEqual([saved.type, saved.date, Number(saved.minutes), saved.effort, saved.distanceKm], ["walk", dayAt(-1), 45, "medium", 3.5]);
    const row = page.locator("[aria-labelledby=past] a"); assert.match(await row.innerText(), /הליכה[^]*3.5 ק״מ, מאמץ בינוני\s+45\s+דקות/); await checkPage(page, "אימונים עם פעילות");
    await row.click(); await page.getByRole("heading", { name: "עריכת פעילות" }).waitFor(); await checkPage(page, "עריכה"); await pick(page, { type: "other", minutes: 50 }); await press(page, "שמירה"); await page.getByText("צריך לכתוב שם קצר.").waitFor();
    await page.fill("#label", "ריקוד"); await press(page, "שמירה"); await saidSaved(page, "הפעילות עודכנה."); await row.getByText("ריקוד").waitFor(); await synced(page); assert.equal((await activitiesOf(email))[0].label, "ריקוד");
    await press(page, "ביטול"); await row.getByText("הליכה").waitFor(); await row.click(); await press(page, "מחיקת הפעילות"); await saidSaved(page, "הפעילות נמחקה."); assert.equal(await row.count(), 0);
    await press(page, "ביטול"); await row.waitFor(); await row.click(); await press(page, "מחיקת הפעילות"); await saidSaved(page, "הפעילות נמחקה."); await synced(page); assert.deepEqual(await activitiesOf(email), []);
    assert.equal(await others(), before); // תוכנית, אימונים, יעדים ושקילות
  });

  test("סימון מהתוכנית: שורה אחת ב״היום״, בלי כפילות גם אחרי סרטון (WRK-07)", async () => {
    const { page, email } = await planned(); await planToday(email, ["yoga", "machines"]);
    await page.goto(`${app.url}#/today`); await page.reload(); const row = page.locator("[data-key=add-activity]"); await row.getByText("לסמן כבוצע: יוגה").waitFor(); assert.equal(await row.count(), 1); await checkPage(page, "היום");
    await row.click(); await page.locator("#minutes").waitFor(); assert.ok(await page.isChecked("[name=type][value=home-yoga]")); assert.equal(await page.inputValue("#date"), todayInIsrael());
    await pick(page, { minutes: 30, effort: "easy" }); await press(page, "שמירה"); await at(page, "today"); await saidSaved(page);
    await row.getByText("לסמן כבוצע: פילאטיס מכשירים").waitFor(); assert.equal(await row.count(), 1);
    await page.goto(`${app.url}#/workouts`); const done = page.locator("[data-key^=plan-yoga]"); assert.match(await done.innerText(), /בוצע/); await done.click(); await page.getByRole("heading", { name: "עריכת פעילות" }).waitFor();
    await page.goto(`${app.url}#/workouts/activity/new/plan/yoga/${todayInIsrael()}`); await page.getByRole("heading", { name: "עריכת פעילות" }).waitFor(); // כבר נרשם: נפתח הקיים
    await page.goto(`${app.url}#/workouts/activity/new/home-yoga/27`); await page.getByText("כבר נרשם ביום הזה: יוגה בבית, 30 דקות.").waitFor(); await checkPage(page, "כבר נרשם"); await page.getByRole("button", { name: "לשמור כפעילות נוספת" }).waitFor();
    assert.equal((await activitiesOf(email)).length, 1);
    await page.goto(`${app.url}#/workouts/activity/new/plan/machines/${todayInIsrael()}`); await page.locator("#minutes").waitFor(); await pick(page, { minutes: 50, effort: "hard" }); await press(page, "שמירה");
    await page.goto(`${app.url}#/today`); await row.getByText("הוספת פעילות").waitFor(); assert.match(await page.locator(".week .now").innerText(), /בוצע אימון/);
  });

  // ---- להוסיף לשבוע שלי (WRK-15) ----
  // 4 ימים, וכולם חדר כושר: יוגה ופילאטיס מכשירים לא נכנסים
  async function crowded(options) {
    const { page, email } = await signedUp(options);
    await answer(page, "name", () => page.fill("#nickname", "נועה")); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
    await answer(page, "body", async () => { await page.fill("#heightCm", "165"); await page.fill("#weightKg", "65"); await page.check("[name=sex][value=f]"); }); await answer(page, "composition");
    await answer(page, "goal", () => page.check("[value=strength]")); await answer(page, "target", () => page.fill("#targetWeightKg", "62"));
    await answer(page, "schedule", async () => { for (const day of [0, 1, 3, 4]) await page.check(`[name=days][value="${day}"]`); });
    await answer(page, "types", async () => { for (const type of ["gym", "yoga", "machines"]) await page.check(`[value=${type}]`); });
    await answer(page, "gym", () => page.check('[name=gymDays][value="4"]')); await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach", () => page.check("[value=lia]")); await at(page, "today");
    await page.goto(`${app.url}#/workouts`); await page.check("[name=experience][value=some]"); await press(page, "בניית התוכנית"); await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
    return { page, email };
  }
  const extrasOf = async (email) => { const d = (await documentsOf(email))["trainingPlan/extras"]; return d ? plain({ mapValue: { fields: d } }) : { items: [], skipped: [] }; };
  const addExtras = (uid, ...items) => put(`users/${uid}/trainingPlan/extras`, { items: { arrayValue: { values: items.map((stringValue) => ({ stringValue })) } }, skipped: { arrayValue: {} } });
  const choose = async (page, type, weekday) => { if (type) await page.check(`[name=type][value=${type}]`); await page.check(`[name=weekday][value="${weekday}"]`); };
  const group = (page, day) => page.locator(".day-group", { has: page.getByRole("heading", { name: `יום ${day}`, exact: true }) });

  test("מה לא נכנס: שם וסיבה, להוסיף ליום, לוותר, וביטול. התוכנית עצמה לא משתנה (WRK-15, WRK-01)", async () => {
    const { page, email } = await crowded(), out = page.locator("[aria-labelledby=left-out]"), before = (await documentsOf(email))["trainingPlan/current"];
    await out.getByText("יוגה לא נכנסה, כי 4 ימי חדר כושר תפסו את כל הימים שבחרת.").waitFor(); await out.getByText("פילאטיס מכשירים לא נכנס, כי 4 ימי חדר כושר").waitFor(); await checkPage(page, "מה לא נכנס"); await page.getByRole("link", { name: "שינוי הימים" }).waitFor();
    await out.getByRole("link", { name: /^להוסיף ליום\s*: יוגה/ }).click(); await at(page, "workouts/extra/new/home-yoga"); assert.ok(await page.isChecked("[value=home-yoga]")); await page.check("[value=studio-yoga]"); await choose(page, null, 1); await page.getByText(/ביום שני כבר יש: .*שניהם יופיעו ביחד/).waitFor();
    await press(page, "להוסיף"); await at(page, "workouts"); await saidSaved(page, "יוגה בסטודיו: נוסף ליום שני, בכל שבוע."); await group(page, "שני").getByText("יוגה בסטודיו", { exact: true }).waitFor(); assert.equal(await group(page, "שני").locator("li").count(), 2); assert.equal(await out.getByText("יוגה").count(), 0);
    await out.getByRole("button", { name: /^לוותר\s+על פילאטיס מכשירים/ }).click(); await saidSaved(page, "הוויתור נשמר"); assert.equal(await out.count(), 0); assert.equal(await page.getByRole("link", { name: "שינוי הימים" }).count(), 0);
    await press(page, "ביטול"); await out.getByText("פילאטיס מכשירים").first().waitFor(); await out.getByRole("button", { name: /^לוותר/ }).press("Enter"); await synced(page);
    await eventually(async () => { const saved = await extrasOf(email); assert.match(saved.items[0], /^x[a-z0-9]+\|studio-yoga\|1$/); assert.deepEqual(saved.skipped, ["machines"]); });
    assert.deepEqual((await documentsOf(email))["trainingPlan/current"], before); await page.reload(); await group(page, "שני").waitFor(); assert.equal(await out.count(), 0);
  });

  test("להוסיף לשבוע: שגיאות, TRX ו-Body Pump, מנוחה, העברה, הסרה וביטול. נשמר גם אחרי בנייה מחדש (WRK-15)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }); await page.getByRole("link", { name: "להוסיף לשבוע שלי" }).click(); await at(page, "workouts/extra/new"); await page.locator("[name=weekday]").first().waitFor(); await checkPage(page, "להוסיף לשבוע");
    await press(page, "להוסיף"); await page.getByText("צריך לבחור סוג.").waitFor(); await page.getByText("צריך לבחור יום.").waitFor(); await checkPage(page, "שגיאות");
    assert.deepEqual(await page.getByRole("group", { name: "סטודיו" }).locator("input").evaluateAll((all) => all.slice(-2).map((x) => x.value)), ["studio-trx", "studio-body-pump"]);
    await page.check("[value=other]"); await press(page, "להוסיף"); await page.getByText("צריך לכתוב שם קצר.").waitFor();
    await choose(page, "studio-trx", 5); assert.equal(await page.getByText("כדאי להשאיר מנוחה").count(), 0); await choose(page, "studio-trx", 1); await page.getByText("כדאי להשאיר מנוחה לאותם שרירים").waitFor(); // יום שני, ליד ראשון
    await choose(page, "studio-trx", 0); await press(page, "להוסיף"); await at(page, "workouts"); const trx = group(page, "ראשון"); await trx.getByText("TRX", { exact: true }).waitFor(); await page.getByText(/TRX.*: יש אימון חדר כושר באותו יום/).waitFor(); await checkPage(page, "יום עם שני אימונים"); await large(page, "השבוע שלי"); await page.setViewportSize({ width: 360, height: 740 });
    await page.getByRole("link", { name: "להוסיף לשבוע שלי" }).click(); await page.locator("[name=weekday]").first().waitFor(); await choose(page, "studio-trx", 0); await press(page, "להוסיף"); await page.getByText("כבר מופיע ביום הזה").waitFor(); await choose(page, "studio-body-pump", 0); await press(page, "להוסיף"); await at(page, "workouts"); await trx.getByText("3 אימונים").waitFor();
    await page.getByRole("link", { name: /^להעביר\s*: TRX, יום ראשון/ }).click(); await page.getByRole("heading", { name: /להעביר ליום אחר/ }).waitFor(); assert.ok(await page.isChecked('[name=weekday][value="0"]')); assert.equal(await page.locator("[name=type]").count(), 0); await checkPage(page, "להעביר"); await choose(page, null, 5); await press(page, "להעביר"); await at(page, "workouts"); await saidSaved(page, "עבר ליום שישי"); await page.getByText("יום שישי", { exact: true }).waitFor();
    await press(page, "ביטול"); await trx.getByText("TRX", { exact: true }).waitFor(); await page.getByRole("button", { name: /^להסיר\s*: TRX, יום ראשון/ }).click(); await saidSaved(page, "הפעילות הוסרה מהשבוע"); assert.equal(await trx.getByText("TRX", { exact: true }).count(), 0); await press(page, "ביטול"); await trx.getByText("TRX", { exact: true }).waitFor(); await synced(page);
    const since = (await documentsOf(email))["trainingPlan/current"].updatedAt.timestampValue; await page.getByText(/^ניסיון: יש לי ניסיון/).click(); await page.check("[name=experience][value=new]"); await page.locator("details").getByRole("button", { name: "שמירה" }).click(); await eventually(async () => assert.notEqual((await documentsOf(email))["trainingPlan/current"].updatedAt.timestampValue, since));
    await trx.getByText("TRX", { exact: true }).waitFor(); await page.reload(); await trx.getByText("3 אימונים").waitFor(); assert.equal((await extrasOf(email)).items.length, 2);
  });

  test("שני אימונים ביום: כל אחד מסומן לבד, ב״היום״, בדף של יום וב״השבוע שלי״ (WRK-15, WRK-07)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), weekday = new Date(todayInIsrael()).getUTCDay(); await planToday(email, ["yoga"], true); await addExtras(uid, `x1|studio-trx|${weekday}`, `x2|home-yoga|${weekday}`); await openPage(page, "today"); await page.reload();
    const row = page.locator("[data-key=add-activity]"), strip = page.locator(".week .now"); await page.locator("[aria-labelledby=ahead]").getByText("TRX", { exact: true }).waitFor(); await row.getByText("לסמן כבוצע: יוגה").waitFor(); await checkPage(page, "היום עם שני אימונים");
    await page.goto(`${app.url}#/workouts/activity/new/plan/x2/${todayInIsrael()}`); await page.locator("#minutes").waitFor(); assert.ok(await page.isChecked("[name=type][value=home-yoga]")); await pick(page, { minutes: 30, effort: "easy" }); await press(page, "שמירה"); await saidSaved(page); await openPage(page, "workouts");
    await page.locator(`a.row[data-key="plan-x2-${weekday}"]`).getByText("בוצע").waitFor(); for (const key of ["yoga", "x1"]) assert.match(await page.locator(`[data-key="plan-${key}-${weekday}"]`).innerText(), /לסמן כבוצע/); // היוגה מהתוכנית לא סומנה
    await page.locator(`[data-key="plan-x1-${weekday}"]`).click(); await page.locator("#minutes").waitFor(); assert.ok(await page.isChecked("[name=type][value=studio-trx]")); await pick(page, { minutes: 40, effort: "hard" }); await press(page, "שמירה"); await at(page, "workouts"); await saidSaved(page);
    await openPage(page, `day/${todayInIsrael()}`); const waiting = page.locator("[aria-labelledby=planned]"); await waiting.getByText("יוגה", { exact: true }).waitFor(); assert.equal(await waiting.locator("li").count(), 2); await page.locator("[aria-labelledby=moved]").getByText("TRX", { exact: true }).waitFor(); await checkPage(page, "דף יום עם שני אימונים");
    await openPage(page, "today"); assert.match(await strip.innerText(), /מתוכנן אימון/); await row.click(); await page.locator("#minutes").waitFor(); await pick(page, { minutes: 20, effort: "easy" }); await press(page, "לשמור כפעילות נוספת"); await at(page, "today"); await row.getByText("הוספת פעילות").waitFor(); assert.match(await strip.innerText(), /מתוכנן אימון/); // חדר הכושר עוד מחכה
    await addGym(uid, "g", DAY(0)); await page.reload(); await eventually(async () => assert.match(await strip.innerText(), /בוצע אימון/)); assert.equal((await activitiesOf(email)).length, 3);
  });

  test("להוסיף לשבוע: בלי חיבור, עם כאב וב״ללא יעדים״ (WRK-15, UX-05, SAF-05)", async () => {
    const { page, email } = await signedUp(); await finish(page, { safety: "yes" }); const uid = await uidOf(email); await page.getByRole("link", { name: "לבניית התוכנית" }).click(); await page.check("[name=experience][value=some]"); await press(page, "בניית התוכנית"); await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
    await hurtIn(uid, "knee"); await page.reload(); await page.locator(".notice").filter({ hasText: "דיווחת על כאב" }).waitFor(); await page.getByRole("link", { name: "להוסיף לשבוע שלי" }).click(); await page.locator(".notice").filter({ hasText: "לא לאמץ את האזור" }).waitFor(); assert.ok(!/קלוריות|יעד/.test(await page.locator("main").innerText()));
    await app.disconnect(page); await choose(page, "studio-body-pump", 2); await press(page, "להוסיף"); await at(page, "workouts"); await page.getByText("Body Pump", { exact: true }).waitFor(); await page.locator(".sync").filter({ hasText: /חיבור/ }).waitFor(); assert.deepEqual((await extrasOf(email)).items, []);
    await app.disconnect(page, false); await page.evaluate(() => dispatchEvent(new Event("online"))); await eventually(async () => assert.equal((await extrasOf(email)).items.length, 1)); await synced(page);
  });

  test("אימון משקולות או פול באדי בסטודיו לא מסמן אימון חדר כושר מהתוכנית (WRK-13)", async () => {
    const { page, email } = await planned(); await planToday(email, [], true); await page.goto(`${app.url}#/today`); await page.reload();
    const name = await page.locator(".hero h1").innerText(), start = page.getByRole("link", { name: "להתחיל", exact: true }); await start.waitFor();
    for (const type of ["studio-weights", "studio-full-body"]) {
      await page.locator("[data-key=add-activity]").click(); await page.locator("#minutes").waitFor(); await pick(page, { type, minutes: 50, effort: "hard" }); await press(page, "שמירה"); await at(page, "today"); await saidSaved(page);
      assert.equal(await page.locator(".hero h1").innerText(), name); assert.ok(await start.isVisible()); assert.match(await page.locator(".week .now").innerText(), /מתוכנן אימון/);
    }
    await page.goto(`${app.url}#/workouts`); await synced(page); assert.equal((await activitiesOf(email)).length, 2); assert.deepEqual(await workoutsOf(email), []);
  });

  test("אחרי סרטון: רק בלחיצה, בלי מזהה הסרטון, ואפשר לתקן (WRK-13)", async () => {
    const { page, email } = await planned(); youtube(page); await videosOpen(page); await agree(page); await page.getByText("94 סרטונים", { exact: true }).waitFor();
    await page.goto(`${app.url}#/workouts/videos/W9YcvvRops0`); await page.getByRole("button", { name: "הפעלת הסרטון" }).waitFor(); await checkPage(page, "סרטון");
    const log = page.getByRole("link", { name: "סיימתי, לרשום כאימון" }), href = await log.getAttribute("href"); assert.match(href, /^#\/workouts\/activity\/new\/home-(yoga|pilates|strength)\/\d+$/);
    assert.deepEqual(await activitiesOf(email), []); await log.click(); await page.locator("#minutes").waitFor(); assert.equal(await page.inputValue("#minutes"), href.split("/").at(-1)); await page.getByText("לפי אורך הסרטון. אפשר לתקן.").waitFor();
    await page.getByRole("button", { name: "חזרה", exact: true }).click(); await at(page, "workouts/videos/W9YcvvRops0"); assert.deepEqual(await activitiesOf(email), []); // יציאה בלי שמירה
    await log.click(); await pick(page, { minutes: 12, effort: "easy" }); await press(page, "שמירה"); await saidSaved(page); await page.goto(`${app.url}#/workouts`); await synced(page);
    const list = await activitiesOf(email); assert.equal(list.length, 1); assert.equal(Number(list[0].minutes), 12); assert.ok(!JSON.stringify(list).includes("W9YcvvRops0"));
  });

  test("פעילות בלי חיבור: נשמרת, שורדת פתיחה מחדש, ונשלחת פעם אחת (UX-05)", async () => {
    const { page, email } = await planned(); await page.goto(`${app.url}#/workouts/activity/new`); await page.locator("#minutes").waitFor(); await app.disconnect(page);
    await pick(page, { type: "swim", minutes: 40, effort: "medium" }); await press(page, "שמירה"); await at(page, "workouts"); await saidSaved(page); await page.locator("[aria-labelledby=past]").getByText("שחייה").waitFor(); assert.deepEqual(await activitiesOf(email), []);
    await app.disconnect(page, false); await page.reload(); await page.locator("[aria-labelledby=past]").getByText("שחייה").waitFor(); await synced(page); assert.equal((await activitiesOf(email)).length, 1);
  });

  test("פעילות עם דיווח כאב, ובגופן 200% ב-360 (SAF-05, NFR)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), text = (stringValue) => ({ stringValue });
    await put(`users/${await uidOf(email)}/workouts/x1`, { date: text(todayInIsrael()), sessionId: text("full-a"), name: text("כל הגוף"), status: text("done"), startedAt: { integerValue: Date.now() }, exercises: { arrayValue: {} }, pain: { arrayValue: { values: [{ mapValue: { fields: { area: text("knee"), at: { integerValue: Date.now() }, date: text(todayInIsrael()) } } }] } } });
    await page.reload(); await page.locator("main .notice").first().waitFor(); await page.goto(`${app.url}#/workouts/activity/new`); await page.locator("main .notice").first().waitFor(); assert.match(await page.locator("main .notice").first().innerText(), /כאב/);
    await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "גופן 200%");
    await pick(page, { type: "run", minutes: 20, effort: "hard" }); await press(page, "שמירה"); await at(page, "workouts"); await saidSaved(page);
    assert.doesNotMatch(await page.locator("body").innerText(), /שרפת|קלוריות|רצף|כל הכבוד/); await checkPage(page, "אימונים בגופן 200%");
  });

  test("״ללא יעדים״: אפשר לרשום, ובלי קלוריות או יעדים (SAF-04)", async () => {
    const { page, email } = await signedUp(); await finish(page, { safety: "yes" }); await page.goto(`${app.url}#/workouts/activity/new`); await page.locator("#minutes").waitFor();
    await pick(page, { type: "walk", minutes: 20, effort: "easy" }); assert.doesNotMatch(await page.locator("main").innerText(), /קלורי|יעד/); await press(page, "שמירה"); await at(page, "today"); await saidSaved(page); await page.goto(`${app.url}#/workouts`); await synced(page);
    assert.equal((await activitiesOf(email)).length, 1);
  });

  // ---- מסך "התקדמות" (WRK-10, PRG-01 עד PRG-04). הנתונים סינתטיים ----
  const daysAgo = (n) => new Date(Date.now() - n * 864e5), str = (stringValue) => ({ stringValue }), whole = (n) => ({ integerValue: String(n) }), some = (values) => ({ arrayValue: { values } }), obj = (fields) => ({ mapValue: { fields } });
  const day = (n) => todayInIsrael(daysAgo(n));
  const weigh = (uid, n, weightKg) => put(`users/${uid}/weights/w${n}`, { weightKg: { doubleValue: weightKg }, createdAt: { timestampValue: daysAgo(n).toISOString() } });
  const trained = (uid, n, exercises, { status = "done", pain = [] } = {}) => put(`users/${uid}/workouts/t${n}`, { date: str(day(n)), sessionId: str("full-a"), name: str("כל הגוף"), status: str(status), startedAt: whole(daysAgo(n).getTime()), pain: some(pain.map((area) => obj({ area: str(area) }))),
    exercises: some(Object.entries(exercises).map(([id, sets]) => obj({ exerciseId: str(id), name: str(id), sets: some(sets.map(([kg, reps]) => obj({ weightKg: { doubleValue: kg }, reps: whole(reps) }))) }))) });
  const moved = (uid, n, type, minutes) => put(`users/${uid}/activityLog/m${n}`, { type: str(type), date: str(day(n)), minutes: whole(minutes), effort: str("easy"), createdAt: whole(daysAgo(n).getTime()), ...(type === "other" && { label: str("ריקוד סודי") }) });
  const summed = (uid, weekFrom, weekTo) => put(`users/${uid}/weeklySummaries/${weekFrom}`, { weekFrom: str(weekFrom), weekTo: str(weekTo), planned: whole(3), planChanged: { booleanValue: false }, otherActivities: { booleanValue: true }, done: whole(2), open: whole(0), sets: whole(12), increases: some([obj({ exerciseId: str("leg-press"), name: str("x"), fromKg: whole(40), toKg: whole(45) })]), painAreas: some([str("knee")]), trigger: str("schedule"), updatedAt: { timestampValue: daysAgo(3).toISOString() } });
  const progressPage = async (page, { fresh = true } = {}) => { await page.goto(`${app.url}#/progress`); if (fresh) await page.reload(); await page.getByRole("heading", { name: "התקדמות", exact: true }).waitFor(); };
  const part = (page, id) => page.locator(`section[aria-labelledby=${id}]`);
  const JUDGING = /שיא|עלית|ירדת|עלייה|ירידה|כל הכבוד|רצף|%|לעומת|מהשבוע הקודם|מגמה|תחזית:/;

  test("התקדמות: מצב ריק, שקילה אחת, ועדכון משקל שחוזר לכאן (PRG-01, PRG-02)", async () => {
    const { page, email } = await signedUp(); await finish(page); await progressPage(page);
    await part(page, "weights").getByText("הגרף יופיע אחרי שקילה נוספת.").waitFor(); assert.match(await part(page, "weights").innerText(), /65 ק״ג/); assert.equal(await page.locator(".chart").count(), 0);
    await part(page, "exercises").getByText("עוד לא נרשמו סטים").waitFor(); await part(page, "activities").getByText("אין פעילויות רשומות").waitFor(); await part(page, "summaries").getByText("עוד אין סיכומים").waitFor(); await checkPage(page, "התקדמות ריקה");
    await page.getByRole("link", { name: "עדכון משקל" }).click(); await at(page, "profile/weight"); await page.fill("#weightKg", "66"); await press(page, "שמירה"); await at(page, "progress");
    await page.waitForFunction(() => document.activeElement.textContent === "המשקל נשמר."); await page.locator(".chart").waitFor(); assert.match(await page.locator(".chart svg").getAttribute("aria-label"), /2 נקודות.*הנמוך: 65 ק״ג. הגבוה: 66 ק״ג/); assert.deepEqual(await kilos(email), [65, 66]);
    await page.getByRole("link", { name: "עדכון משקל" }).click(); await press(page, "חזרה להתקדמות"); await at(page, "progress"); assert.equal(await page.getByText("המשקל נשמר.").count(), 0);
    await page.getByRole("link", { name: "שינוי מטרות" }).first().click(); await at(page, "profile/goals"); await press(page, "חזרה להתקדמות"); await at(page, "progress");
    // מהפרופיל עדיין חוזרים לפרופיל
    await page.locator(".me").click(); await at(page, "profile"); await page.getByRole("link", { name: "עדכון משקל" }).click(); await press(page, "חזרה לפרופיל"); await at(page, "profile");
  });

  test("התקדמות: שינוי מטרות מכאן, והודעה פעם אחת (PRG-01)", async () => {
    const { page } = await signedUp(); await finish(page); await progressPage(page); await page.getByRole("link", { name: "שינוי מטרות" }).first().click(); await at(page, "profile/goals");
    await press(page, "המשך"); await at(page, "profile/goals/target"); await press(page, "שמירה"); await at(page, "progress"); await page.waitForFunction(() => document.activeElement.textContent === "המטרות נשמרו.");
    await page.goto(`${app.url}#/today`); await at(page, "today"); await progressPage(page, { fresh: false }); assert.equal(await page.getByText("המטרות נשמרו.").count(), 0);
  });

  test("התקדמות: תרגילים, פעילויות וסיכומים. בלי שיפוט ובלי תרגיל שדולג (WRK-10, PRG-03, PRG-04)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), before = await frozen(email, /^$/);
    await trained(uid, 20, { "leg-press": [[40, 12], [40, 10]], plank: [[0, 30]], "push-up": [[0, 8]] }); await trained(uid, 9, { "leg-press": [[45, 8], [40, 12]], plank: [[0, 45], [0, 40]], "leg-curl": [] }); await trained(uid, 8, { "hip-thrust": [[30, 10]] }, { status: "missed" });
    await moved(uid, 1, "walk", 40); await moved(uid, 2, "walk", 20); await moved(uid, 3, "other", 15); await moved(uid, 40, "swim", 99); await summed(uid, "2026-01-04", "2026-01-10"); await summed(uid, "2026-01-11", "2026-01-17");
    await progressPage(page); const box = part(page, "exercises"), select = page.locator("#exercise"); await box.locator(".chart").waitFor();
    assert.deepEqual((await select.locator("option").allInnerTexts()).sort(), ["לחיצת רגליים", "פלאנק", "שכיבות סמיכה"]);
    await select.selectOption("leg-press"); assert.equal(await box.locator(".chart").count(), 1); assert.match(await box.locator(".chart svg").getAttribute("aria-label"), /המשקל הגבוה באימון, בק״ג. 2 נקודות.*הנמוך: 40 ק״ג. הגבוה: 45 ק״ג/); assert.equal(await box.locator(".number").innerText(), "45 ק״ג, 8 חזרות"); assert.deepEqual(await box.locator(".tag").allInnerTexts(), ["12", "8"]);
    const [d, m] = [day(20), day(9)].map((x) => `${Number(x.slice(8))}.${Number(x.slice(5, 7))}`); await box.getByText(`מ-${d} עד ${m}. הישן משמאל, החדש מימין.`).first().waitFor(); assert.match(await box.innerText(), /40 ק״ג × 12 חזרות/);
    await select.selectOption("plank"); assert.equal(await box.locator(".chart").count(), 1); assert.match(await box.innerText(), /הסט הארוך, בשניות[^]*45 שניות/); assert.doesNotMatch(await box.locator(".lines").innerText(), /ק״ג|משקל/);
    await select.selectOption("push-up"); assert.equal(await box.locator(".chart").count(), 0); await box.getByText("הגרף יופיע אחרי אימון נוסף").waitFor();
    const acts = await part(page, "activities").innerText(); assert.match(acts, /3 פעילויות, 75 דקות/); assert.match(acts, /הליכה\s+2 פעמים, 60 דקות/); assert.match(acts, /פעילות אחרת/); assert.deepEqual(await part(page, "activities").locator(".bar rect").evaluateAll((all) => all.map((x) => [Number(x.getAttribute("x")), Number(x.getAttribute("width"))])), [[0, 100], [75, 25]]); assert.ok(!/סודי|שחייה/.test(acts));
    const weeks = part(page, "summaries").locator("details"); assert.equal(await weeks.count(), 2); await weeks.first().locator("summary").click(); await weeks.first().getByText("מ-40 ק״ג ל-45 ק״ג").waitFor(); assert.match(await weeks.first().innerText(), /דווח כאב: ברך\./); assert.doesNotMatch(await weeks.first().innerText(), /כדאי לעצור/);
    assert.doesNotMatch(await page.locator("main").innerText(), JUDGING); await checkPage(page, "התקדמות מלאה");
    assert.equal(JSON.stringify(JSON.parse(await frozen(email, /^(workouts|activityLog|weeklySummaries)/))), JSON.stringify(JSON.parse(before))); // המסך רק קורא
  });

  const readout = (box) => box.locator(".readout").evaluate((p) => [...p.children].map((x) => x.textContent)), full = (n) => { const x = day(n); return `${Number(x.slice(8))}.${Number(x.slice(5, 7))}.${x.slice(0, 4)}`; };
  const shows = (page, id, text) => page.waitForFunction(([i, t]) => document.querySelector(`[aria-labelledby=${i}] .number`)?.textContent === t, [id, text]);

  test("גרף השקילות: מקלדת, עכבר וטווח. הבחירה נשארת כשהיא מוצגת (PRG-02)", async () => {
    const { page, email } = await signedUp({ width: 1440, height: 900 }); await finish(page); const uid = await uidOf(email);
    await weigh(uid, 60, 70); await weigh(uid, 40, 68.5); await weigh(uid, 20, 67); await weigh(uid, 10, 66); await progressPage(page);
    const box = part(page, "weights"), input = page.locator("#weight-chart-point"), key = async (k, text) => { await page.keyboard.press(k); await shows(page, "weights", text); assert.ok((await input.getAttribute("aria-valuetext")).startsWith(`${text}, `)); };
    await box.locator(".chart").waitFor(); assert.deepEqual(await readout(box), ["65 ק״ג", full(0)]); assert.equal(await page.evaluate(() => getComputedStyle(document.body).direction), "rtl");
    // הדף בעברית, והחצים כמו בגרף: ימינה לחדש, שמאלה לישן
    await input.focus(); await key("ArrowLeft", "66 ק״ג"); await key("ArrowLeft", "67 ק״ג"); await key("ArrowRight", "66 ק״ג"); await key("Home", "70 ק״ג"); await key("End", "65 ק״ג"); assert.equal(await input.getAttribute("aria-valuetext"), `65 ק״ג, ${full(0)}`);
    assert.equal(await box.locator(".area").evaluate((x) => getComputedStyle(x).outlineStyle), "solid");
    // עכבר, גם כשהמסך מוגדל במחשב
    const image = box.locator(".canvas svg"), view = async () => { await image.scrollIntoViewIfNeeded(); return image.boundingBox(); }; let b = await view();
    await page.mouse.click(b.x + b.width / 3, b.y + 20); await shows(page, "weights", "68.5 ק״ג"); await page.keyboard.press("ArrowRight"); await shows(page, "weights", "67 ק״ג");
    await page.mouse.move(b.x + 2, b.y + 40); await page.mouse.down(); await shows(page, "weights", "70 ק״ג"); await page.mouse.move(b.x + b.width * 0.7, b.y + 40, { steps: 5 }); await shows(page, "weights", "67 ק״ג"); await page.mouse.up(); await page.mouse.move(b.x + 2, b.y + 40); assert.equal((await readout(box))[0], "67 ק״ג");
    // הנקודה המודגשת במקום הנכון, והמספר הוא שלה
    assert.ok(await box.locator(".dot").evaluate((x) => Math.abs(Number(x.getAttribute("d").match(/M([\d.]+)/)[1]) - 66.7) < 1));
    const month = box.getByRole("button", { name: "חודש אחרון" }), all = box.getByRole("button", { name: "הכול" }); assert.deepEqual([await month.getAttribute("aria-pressed"), await all.getAttribute("aria-pressed")], ["false", "true"]);
    for (const x of [month, all]) assert.ok((await x.boundingBox()).height >= 44);
    await month.click(); assert.match(await image.getAttribute("aria-label"), /3 נקודות/); assert.equal((await readout(box))[0], "67 ק״ג"); await all.click(); assert.equal((await readout(box))[0], "67 ק״ג"); // נשארה
    await input.focus(); await key("Home", "70 ק״ג"); await month.click(); assert.equal((await readout(box))[0], "65 ק״ג"); await all.click(); assert.equal((await readout(box))[0], "65 ק״ג"); await checkPage(page, "גרף שקילות במחשב");
  });

  test("גרף במגע: נגיעה והחלקה בוחרות, גלילה לא. בלי חזרה לדף הקודם ובלי סימון טקסט (WRK-10)", async () => {
    const { page, email } = await signedUp({ width: 390, height: 844, touch: true }); await finish(page); const uid = await uidOf(email); await weigh(uid, 20, 67); await weigh(uid, 10, 66); await progressPage(page);
    const box = part(page, "weights"), image = box.locator(".canvas svg"); await image.waitFor(); await image.evaluate((x) => x.scrollIntoView({ block: "center" })); const b = await image.boundingBox(), y = b.y + b.height / 2, top = () => page.evaluate(() => scrollY), before = await top();
    await page.touchscreen.tap(b.x + b.width / 2, y); await shows(page, "weights", "66 ק״ג");
    const cdp = await page.context().newCDPSession(page), touch = (type, x, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: at }] });
    const swipe = async (from, to) => { await touch("touchStart", ...from); for (let i = 1; i <= 10; i++) await touch("touchMove", from[0] + (to[0] - from[0]) * i / 10, from[1] + (to[1] - from[1]) * i / 10); await touch("touchEnd"); };
    await swipe([b.x + b.width / 2, y], [b.x + 3, y + 8]); await shows(page, "weights", "67 ק״ג"); await swipe([b.x + 3, y], [b.x + b.width - 3, y]); await shows(page, "weights", "65 ק״ג");
    assert.equal(await top(), before); assert.equal(await page.evaluate(() => location.hash), "#/progress"); assert.equal(await page.evaluate(() => getSelection().toString()), "");
    assert.deepEqual(await box.locator(".area").evaluate((x) => { const s = getComputedStyle(x); return [s.touchAction, s.userSelect, s.overscrollBehaviorX]; }), ["pan-y", "none", "contain"]);
    await swipe([b.x + 10, y + 60], [b.x + 14, y - 160]); await page.waitForFunction((was) => scrollY > was + 80, before); assert.equal((await readout(box))[0], "65 ק״ג"); // הדף נגלל, והבחירה לא השתנתה
  });

  test("גרף תרגיל: אימון בלי משקל רק ברשימה, חזרות בלי חפיפה, וטווח ריק (WRK-10)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), uid = await uidOf(email), kinds = (n) => ({ "leg-press": [[n === 50 ? 0 : 40 + n % 7, 10 + n % 3]], ...(n >= 48 && { "goblet-squat": [[n === 50 ? 12 : 0, 9]] }), ...(n >= 45 && { "hip-thrust": [[0, n - 40]] }) });
    for (let n = 32; n <= 54; n += 2) await trained(uid, n, kinds(n)); await trained(uid, 34, { ...kinds(34), plank: [[0, 30]] }); await trained(uid, 4, { plank: [[0, 45]] }); await progressPage(page);
    const box = part(page, "exercises"), select = page.locator("#exercise"), seen = box.locator(".tag:visible"); await select.selectOption("leg-press"); await box.getByText("אימון אחד בלי משקל מופיע רק ברשימה.").waitFor();
    assert.match(await box.locator(".chart svg").getAttribute("aria-label"), /11 נקודות.*הנמוך: 4\d/); assert.equal(await seen.count(), 1); await page.locator("#exercise-chart-point").focus(); await page.keyboard.press("Home"); assert.equal(await seen.count(), 1); assert.equal((await readout(box))[0], `45 ק״ג, 10 חזרות`); assert.equal(await seen.innerText(), "10");
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForFunction(() => [...document.querySelectorAll(".tag")].filter((x) => !x.hidden).length === 11);
    const boxes = await seen.evaluateAll((all) => all.map((x) => x.getBoundingClientRect()).map(({ left, right }) => [left, right]).sort((a, c) => a[0] - c[0])); assert.ok(boxes.every(([left], i) => !i || left >= boxes[i - 1][1]), JSON.stringify(boxes));
    // טווח ריק, וטווח עם נקודה אחת. הטווח נשאר כשמחליפים תרגיל
    await box.getByRole("button", { name: "חודש אחרון" }).click(); await box.getByText("אין אימונים עם משקל ב-30 הימים האחרונים.").waitFor(); assert.equal(await box.locator(".chart svg").count(), 0); assert.deepEqual(await readout(box), ["", ""]); await checkPage(page, "טווח ריק");
    await select.selectOption("plank"); await box.getByText("יש רק נקודה אחת").waitFor(); assert.deepEqual(await readout(box), ["45 שניות", full(4)]); await box.getByRole("button", { name: "הכול" }).click(); assert.match(await box.locator(".chart svg").getAttribute("aria-label"), /2 נקודות/);
    // אימון אחד עם משקל: בלי גרף. בלי משקל אף פעם: הגובה הוא החזרות
    await select.selectOption("goblet-squat"); assert.equal(await box.locator(".chart").count(), 0); await box.getByText("הגרף יופיע אחרי אימון נוסף עם משקל.").waitFor(); await box.getByText("3 אימונים בלי משקל מופיעים רק ברשימה.").waitFor();
    await select.selectOption("hip-thrust"); assert.equal((await readout(box))[0], "6 חזרות"); assert.equal(await box.locator(".tag").count(), 0); assert.doesNotMatch(await box.locator(".chart").innerText(), /ק״ג/);
  });

  test("התקדמות עם דיווח כאב: ההודעה מופיעה, ובלי הדגשה של משקל שעלה (SAF-05)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await trained(uid, 3, { "leg-press": [[40, 12]], "lat-pulldown": [[20, 10]] }, { pain: ["knee"] }); await summed(uid, "2026-01-04", "2026-01-10"); await progressPage(page);
    const box = part(page, "exercises"); await box.getByText("דיווחת על כאב (ברך)").waitFor(); await page.locator("#exercise").selectOption("leg-press"); await box.getByText("דווח כאב באזור הזה. לא מעלים בו עומס.").waitFor();
    await page.locator("#exercise").selectOption("lat-pulldown"); assert.equal(await box.getByText("דווח כאב באזור הזה").count(), 0);
    const week = part(page, "summaries").locator("details"); await week.locator("summary").click(); await week.getByText("נרשמו 12 סטים").waitFor(); assert.equal(await page.getByText("משקל גבוה מהפעם הקודמת").count(), 0); await checkPage(page, "התקדמות עם כאב");
  });

  test("התקדמות ב״ללא יעדים״: אין משקל, גרף משקל או דמות, ואין בקשה לשקילות (SAF-02)", async () => {
    const { page, email } = await signedUp(); await finish(page, { safety: "yes" }); const uid = await uidOf(email); await weigh(uid, 30, 71.5); await weigh(uid, 3, 72.5); await trained(uid, 3, { plank: [[0, 30]] });
    const asked = []; page.on("request", (r) => { if (/8080/.test(r.url())) asked.push(`${r.url()} ${r.postData() ?? ""}`); }); await progressPage(page); await page.locator("#exercise").waitFor(); await part(page, "summaries").getByText("עוד אין סיכומים").waitFor();
    assert.ok(asked.some((x) => /weeklySummaries/.test(x))); assert.equal(asked.filter((x) => /"weights"|"goals"/.test(x)).length, 0); const text = await page.locator("main").innerText(); assert.doesNotMatch(text, /71\.5|72\.5|שקיל|המטרה|יעד|הדמות|דמויות/); assert.equal(await page.locator(".figures, .chart").count(), 0); await checkPage(page, "התקדמות ללא יעדים");
  });

  test("התקדמות בלי חיבור: תרגילים ופעילויות מהטלפון, ושאר החלקים עם ניסיון נוסף (UX-05)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await trained(uid, 3, { plank: [[0, 30]] }); await moved(uid, 1, "walk", 40); await summed(uid, "2026-01-04", "2026-01-10"); await page.reload(); await page.locator("[aria-labelledby=past]").getByText("הליכה").waitFor(); await page.goto(`${app.url}#/today`); await page.getByText("4.1 עד 10.1").waitFor();
    await app.disconnect(page); await progressPage(page, { fresh: false }); await part(page, "weights").getByText("השקילות לא נטענו").waitFor(); await page.getByText("הדמויות לא נטענו").waitFor(); await page.locator("#exercise").waitFor(); await part(page, "activities").getByText("הליכה").waitFor();
    await part(page, "summaries").getByText("הסיכומים לא נטענו").waitFor(); assert.equal(await part(page, "summaries").locator("details").count(), 1); await checkPage(page, "התקדמות בלי חיבור");
    await app.disconnect(page, false); await part(page, "weights").getByRole("button", { name: /ניסיון נוסף/ }).click(); await part(page, "weights").getByText("65 ק״ג").waitFor();
  });

  test("התקדמות שנפתחה בלי חיבור: לא ידוע אם יש יעדים, ולכן אין משקל. כשהחיבור חוזר המסך מתמלא (UX-05, SAF-02)", async () => {
    const { page, email } = await planned(); await trained(await uidOf(email), 3, { plank: [[0, 30]] }); await progressPage(page); await page.locator("#exercise").waitFor();
    await page.route(/127\.0\.0\.1:8080/, (route) => route.abort()); await page.reload(); await page.getByText("חלק מהמסך צריך חיבור לאינטרנט.").waitFor({ timeout: 30000 }); await page.locator("#exercise").waitFor(); assert.equal(await part(page, "weights").count(), 0); assert.equal(await page.getByRole("link", { name: "עדכון משקל" }).count(), 0); await checkPage(page, "התקדמות נפתחה בלי חיבור");
    await page.unroute(/127\.0\.0\.1:8080/); await page.evaluate(() => dispatchEvent(new Event("online"))); await part(page, "weights").getByText("65 ק״ג").waitFor(); assert.equal(await page.getByText("חלק מהמסך צריך").count(), 0);
  });

  test("התקדמות עם הרבה נתונים: גבולות, ״להציג עוד״, וגופן 200% ב-360 (PRG-02, NFR)", async () => {
    const { page, email } = await signedUp({ width: 360, height: 740 }); await finish(page); const uid = await uidOf(email);
    for (let i = 0; i < 210; i += 30) await Promise.all(Array.from({ length: 30 }, (_, j) => weigh(uid, i + j + 1, 60 + (i + j) % 7 / 10)));
    for (let i = 0; i < 300; i += 30) await Promise.all(Array.from({ length: 30 }, (_, j) => Promise.all([moved(uid, (i + j) / 12, "walk", 10), i + j < 65 && trained(uid, i + j + 1, { "leg-press": [[40 + j, 10]] })])));
    await progressPage(page); const box = part(page, "weights"); await box.getByText("מוצגות 200 השקילות האחרונות.").waitFor(); assert.match(await box.locator("svg").first().getAttribute("aria-label"), /200 נקודות/); assert.equal(await box.locator(".dots").count(), 0); assert.equal(await box.locator(".dot").count(), 1);
    assert.equal(await box.locator("li").count(), 10); await box.getByRole("button", { name: /להציג עוד/ }).click(); assert.equal(await box.locator("li").count(), 20); assert.ok(await page.evaluate(() => document.activeElement === document.querySelectorAll("[aria-labelledby=weights] li")[10]));
    await part(page, "exercises").getByText("לפי 60 האימונים האחרונים.").waitFor(); await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "התקדמות בגופן 200%");
  });


  // ---- ימים קודמים (UX-15) ----
  const word = (stringValue) => ({ stringValue }), int = (n) => ({ integerValue: String(n) }), DAY = (n) => todayInIsrael(new Date(Date.now() - n * 864e5));
  const addItem = (uid, id, date, meal, name, kcal, status = "eaten") => put(`users/${uid}/foodLog/${id}`, { date: word(date), meal: word(meal), status: word(status), kind: word("food"), ref: word("15"), name: word(name), unit: word("גרם"), amount: int(1), per: { mapValue: { fields: Object.fromEntries(["kcal", "protein", "fat", "carbs"].map((x) => [x, int(kcal)])) } }, createdAt: int(Date.now()) });
  const addGym = (uid, id, date, name = "כל הגוף", status = "done") => put(`users/${uid}/workouts/${id}`, { date: word(date), sessionId: word("full-a"), name: word(name), status: word(status), exercises: { arrayValue: {} }, pain: { arrayValue: {} } });
  const addCups = (uid, date, cups) => put(`users/${uid}/nutritionDays/${date}`, { date: word(date), cups: int(cups) });
  const addWalk = (uid, id, date) => put(`users/${uid}/activityLog/${id}`, { type: word("walk"), date: word(date), minutes: int(40), effort: word("easy"), createdAt: { timestampValue: new Date().toISOString() } });
  const openPage = async (page, path) => { await page.goto(`${app.url}#/${path}`); await at(page, path); }, sure = (page) => page.getByText("לא נרשם כלום ביום הזה.");

  test("שורת השבוע: כל יום קישור, חצים עד הגבולות, והשבוע נשמר בחזרה (UX-15)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await addGym(uid, "x9", DAY(9)); await openPage(page, "today"); await page.reload();
    const strip = page.locator(".week"), before = page.getByRole("button", { name: "השבוע הקודם" }), after = page.getByRole("button", { name: "השבוע הבא" });
    await strip.waitFor(); assert.equal(await strip.locator("li").count(), 7); assert.equal(await strip.locator("a[aria-current=date]").getAttribute("href"), `#/day/${DAY(0)}`); assert.equal(await page.getByRole("button", { name: "חזרה להיום" }).count(), 0);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(".week a, .week-box .btn-square")].map((x) => x.getBoundingClientRect()).filter((x) => x.width < 44 || x.height < 44)), []);
    await before.focus(); await page.keyboard.press("Enter"); await strip.locator(".now").waitFor({ state: "detached" }); assert.ok(await before.evaluate((x) => x === document.activeElement)); await checkPage(page, "שבוע קודם");
    while (!(await strip.locator(`[href="#/day/${DAY(9)}"]`).count())) await before.click();
    const day = strip.locator(`[href="#/day/${DAY(9)}"]`); assert.match(await day.innerText(), /בוצע אימון/); assert.ok(await strip.locator(".done .dot").first().evaluate((x) => getComputedStyle(x).backgroundColor !== "rgba(0, 0, 0, 0)"));
    await day.click(); await at(page, `day/${DAY(9)}`); await page.getByRole("link", { name: /^כל הגוף/ }).waitFor(); await page.goBack(); await at(page, "today"); await strip.locator(`[href="#/day/${DAY(9)}"]`).waitFor(); // אותו שבוע
    const links = new Set(), collect = async () => { for (const a of await strip.locator("a").all()) links.add(await a.getAttribute("href")); };
    for (const arrow of [before, after]) { await collect(); while ((await arrow.getAttribute("aria-disabled")) !== "true") { await arrow.click(); await collect(); } }
    assert.deepEqual([...links].sort(), Array.from({ length: 38 }, (_, i) => `#/day/${DAY(30 - i)}`)); // 30 אחורה, 7 קדימה
    await press(page, "חזרה להיום"); await strip.locator(".now").waitFor(); assert.ok(await strip.locator(".now a").evaluate((x) => x === document.activeElement));
    for (const bad of [DAY(31), DAY(-8), "2026-02-30", "x"]) { await page.goto(`${app.url}#/day/${bad}`); await at(page, "today"); }
  });

  test("דף יום: אוכל, מים ואימונים, קישורים לתיקון, יום ריק ויום עתידי (UX-15)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), y = DAY(1);
    await Promise.all([addItem(uid, "a", y, "breakfast", "לחם", 200), addItem(uid, "b", y, "dinner", "מרק", 300), addItem(uid, "c", y, "dinner", "תפוח", 50, "planned"), addItem(uid, "d", DAY(-7), "lunch", "סלט", 90, "planned"), addCups(uid, y, 5), addGym(uid, "g", y), addGym(uid, "m", y, "רגליים", "missed"), addWalk(uid, "w", y)]);
    await openPage(page, `day/${y}`); await page.reload(); const main = page.locator("main"); await main.getByText("500 קלוריות", { exact: true }).waitFor(); await main.getByRole("link", { name: /^הליכה/ }).waitFor();
    assert.equal(await heading(page), "אתמול"); assert.equal(await main.locator(".art").count(), 3); assert.equal(await main.locator(".thumb").count(), 4); await main.getByText("1 גרם · מתוכנן").waitFor();
    assert.ok(!/יעד|מתוך|עוד \d|רצף|ציון/.test(await main.innerText())); assert.equal(await main.locator(".tick, .ring, .dial, input").count(), 0); await checkPage(page, "דף יום");
    for (const [name, path] of [["ליומן של היום הזה", `nutrition/day/${y}`], [/^מים/, `nutrition/day/${y}`], [/^כל הגוף/, "workouts/log/g"], [/^רגליים, לא בוצע|^רגליים/, "workouts/log/m"], [/^הליכה/, "workouts/activity/w"]]) { await main.getByRole("link", { name }).click(); await at(page, path); await page.goBack(); await at(page, `day/${y}`); }
    await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "דף יום 200%"); await page.reload();
    await openPage(page, `day/${DAY(3)}`); await sure(page).waitFor(); await checkPage(page, "יום ריק");
    await openPage(page, `day/${DAY(-7)}`); await main.getByText("סלט").waitFor(); assert.equal(await sure(page).count(), 0); assert.equal(await main.getByText("קלוריות").count(), 0); assert.equal(await main.getByRole("link", { name: /^מים/ }).count(), 0); assert.ok(!/נאכל|בוצע|נרשם/.test(await main.innerText())); await checkPage(page, "יום עתידי");
    await main.getByRole("link", { name: "להיום", exact: true }).click(); await at(page, "today");
  });

  test("דף יום בלי חיבור, ומה שלא בטוח לא כתוב כריק (UX-15, UX-05)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), old = DAY(20); await addCups(uid, DAY(1), 4); await openPage(page, `day/${DAY(1)}`); await page.reload(); await page.getByRole("link", { name: /^מים/ }).waitFor(); await openPage(page, `day/${old}`); await sure(page).waitFor();
    await app.disconnect(page); await page.getByRole("link", { name: /^היום הבא/ }).click(); await at(page, `day/${DAY(19)}`); await sure(page).waitFor(); await openPage(page, `day/${DAY(1)}`); await page.getByRole("link", { name: /^מים/ }).waitFor(); await app.disconnect(page, false);
    await Promise.all(Array.from({ length: 60 }, (_, i) => addGym(uid, `n${i}`, DAY(1 + (i % 10))))); await openPage(page, `day/${old}`); await page.reload();
    await page.getByText("בטלפון נשמרים רק האימונים האחרונים", { exact: false }).waitFor(); assert.equal(await sure(page).count(), 0);
    await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.startsWith("liftn-activity:")) localStorage.removeItem(key); }); await page.route(/127\.0\.0\.1:8080/, (route) => route.abort()); await page.reload();
    await page.getByText("לא כל הנתונים נטענו מהחשבון", { exact: false }).waitFor({ timeout: 15000 }); assert.equal(await sure(page).count(), 0);
  });

  test("חלון התאריכים: גבולות, Escape, ״חזרה״ סוגרת רק אותו, ובחירה ביומן ובדף היום (UX-15)", async () => {
    const { page } = await signedUp(); await finish(page); await openPage(page, "nutrition"); const open = page.getByRole("button", { name: /בחירת יום אחר/ }), box = page.locator("dialog.dates");
    const shut = async (path) => { await box.waitFor({ state: "detached" }); await at(page, path); };
    await open.click(); await box.waitFor(); assert.equal(await box.locator("a").count(), 38); assert.ok(await box.locator("[aria-current=date]").evaluate((x) => x === document.activeElement)); await checkPage(page, "חלון תאריכים");
    await page.keyboard.press("Escape"); await shut("nutrition"); assert.ok(await open.evaluate((x) => x === document.activeElement));
    await page.keyboard.press("Enter"); await box.waitFor(); await page.goBack(); await shut("nutrition"); await open.waitFor(); // "חזרה" של הטלפון
    await open.click(); await press(page, "ביטול"); await shut("nutrition"); await open.click(); await box.waitFor(); await page.mouse.click(5, 5); await shut("nutrition");
    await open.click(); await box.locator(`[href="#/nutrition/day/${DAY(30)}"]`).click(); await shut(`nutrition/day/${DAY(30)}`); assert.equal(await page.getByRole("link", { name: /^היום הקודם/ }).count(), 0); await page.goBack(); await at(page, "nutrition"); // צעד אחד בלבד
    await openPage(page, `day/${DAY(2)}`); await open.click(); await box.locator(`[href="#/day/${DAY(-7)}"]`).focus(); await page.keyboard.press("Enter"); await shut(`day/${DAY(-7)}`); assert.equal(await page.getByRole("link", { name: /^היום הבא/ }).count(), 0);
    await page.addStyleTag({ content: "html{font-size:200%}" }); await open.click(); await box.waitFor(); await checkPage(page, "חלון תאריכים 200%");
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("dialog.dates a, .pick, .day-nav .btn-square")].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)), []);
  });

  test("״ללא יעדים״: דף יום בלי אוכל וקלוריות, והמים בלי קישור (UX-15, SAF-05)", async () => {
    const { page, email } = await signedUp(); await finish(page, { safety: "yes" }); const uid = await uidOf(email), y = DAY(1); await Promise.all([addItem(uid, "a", y, "lunch", "לחם", 200), addCups(uid, y, 3), addWalk(uid, "w", y)]);
    await openPage(page, `day/${y}`); await page.reload(); const main = page.locator("main"); await main.getByRole("link", { name: /^הליכה/ }).waitFor(); await main.getByText("מים", { exact: true }).waitFor();
    assert.ok(!/קל׳|קלוריות|חלבון|לחם|יומן|יעד/.test(await main.innerText())); assert.equal(await main.getByRole("link", { name: /^מים/ }).count(), 0); await checkPage(page, "יום ללא יעדים");
    await openPage(page, `day/${DAY(2)}`); await sure(page).waitFor();
  });

  test("חצות, ומעבר שנה: ״היום״ מתעדכן כשחוזרים לאפליקציה (UX-15)", async () => {
    const { page } = await planned(); await page.clock.setFixedTime(new Date("2026-12-31T21:30:00Z")); await openPage(page, "today"); await page.reload(); const now = page.locator(".week .now a");
    await now.waitFor(); assert.equal(await now.getAttribute("href"), "#/day/2026-12-31"); await page.getByText("27.12 עד 2.1", { exact: true }).waitFor(); await page.evaluate(() => { window.sameLoad = true; });
    const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.clock.setFixedTime(new Date("2026-12-31T22:30:00Z")); await back(); await page.locator('.week .now a[href="#/day/2027-01-01"]').waitFor(); assert.ok(await page.evaluate(() => window.sameLoad));
    await openPage(page, "day/2026-12-31"); assert.equal(await heading(page), "אתמול"); await page.getByRole("link", { name: /^היום הבא/ }).click(); await page.getByRole("heading", { name: "היום", exact: true }).waitFor(); await at(page, "day/2027-01-01");
    await openPage(page, "nutrition"); await page.getByRole("button", { name: /בחירת יום אחר/ }).click(); await page.clock.setFixedTime(new Date("2027-01-02T22:30:00Z")); await back(); await page.locator("dialog.dates").waitFor({ state: "detached" }); await page.getByRole("button", { name: /^היום, יום ראשון, 3.1/ }).waitFor(); await at(page, "nutrition");
  });

  // ---- צעדים ודקות הליכה (WRK-14) ----
  const addSteps = (uid, date, fields) => put(`users/${uid}/steps/${date}`, { date: word(date), ...fields }), stepsCard = (page) => page.locator("section.walk");
  const PAIN = (where, goal = " גם בלי להגיע ליעד,") => `דווח כאב ${where}. אם ההליכה מכאיבה, כדאי לעצור,${goal} ולפנות לאיש או אשת מקצוע.`;
  const hurtIn = (uid, ...areas) => put(`users/${uid}/workouts/p`, { date: word(DAY(1)), sessionId: word("full-a"), name: word("כל הגוף"), status: word("done"), exercises: { arrayValue: {} }, pain: { arrayValue: { values: areas.map((area) => ({ mapValue: { fields: { area: word(area), level: int(5) } } })) } } });
  const type = async (page, n) => { await page.fill("#amount", String(n)); await press(page, "שמירה"); }, onCard = (page, text) => stepsCard(page).getByText(text, { exact: true }).first().waitFor();
  const eventually = async (check) => { for (let i = 0; ; i++) { try { return await check(); } catch (error) { if (i > 40) throw error; await new Promise((r) => { setTimeout(r, 200); }); } } };
  const stepsOf = async (email, date) => { const day = (await documentsOf(email))[`steps/${date}`]; return day && Object.fromEntries(Object.entries(day).map(([name, x]) => [name, x?.integerValue !== undefined ? Number(x.integerValue) : x?.stringValue ?? x])); };

  test("צעדים: הזמנה, הקלדה, טבעת, תיקון, ״ביטול״ ומחיקה. הליכה והקלוריות לא מושפעות (WRK-14)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), uid = await uidOf(email); await addWalk(uid, "w", DAY(0)); await openPage(page, "today"); await page.reload(); const card = stepsCard(page);
    await onCard(page, "כמה צעדים היום?"); assert.ok(!/\d/.test(await card.innerText())); assert.equal(await card.locator(".dial").count(), 0); await checkPage(page, "צעדים לפני רישום");
    const food = await page.locator(".duo").innerText(); await card.getByRole("link", { name: "להקלדת הצעדים" }).click(); await at(page, `steps/${DAY(0)}`); assert.equal(await page.inputValue("#amount"), ""); await page.getByText("המספר מוקלד ידנית, למשל ממד הצעדים בטלפון. הוא כולל גם הליכות שרשמת ב״הוספת פעילות״.", { exact: true }).waitFor(); await checkPage(page, "הקלדת צעדים");
    for (const [n, text] of [["", "צריך להזין מספר."], ["100001", "צריך מספר שלם של צעדים, עד 100,000."], ["1.5", "צריך מספר שלם של צעדים, עד 100,000."]]) { await type(page, n); await page.getByText(text, { exact: true }).waitFor(); }
    await type(page, 3500); await at(page, "today"); await onCard(page, "3,500"); await onCard(page, "מתוך 7,000 צעדים"); assert.equal(await card.locator(".dial").getAttribute("data-part"), "0.5"); assert.equal(await page.locator(".duo").innerText(), food); await checkPage(page, "כרטיס צעדים");
    const color = () => card.locator(".arc").first().evaluate((x) => getComputedStyle(x).stroke), low = await color();
    await card.getByRole("link", { name: "לתיקון" }).click(); await page.locator("#amount").waitFor(); assert.equal(await page.inputValue("#amount"), "3500"); await type(page, 9000); await at(page, "today"); await onCard(page, "9,000"); assert.equal(await color(), low); assert.ok(!/כל הכבוד|הגעת|עוד \d|חסר|נשאר/.test(await card.innerText()));
    await press(page, "ביטול"); await onCard(page, "3,500"); await eventually(async () => assert.equal((await stepsOf(email, DAY(0))).steps, 3500)); assert.deepEqual(Object.keys(await stepsOf(email, DAY(0))).sort(), ["date", "steps", "updatedAt"]);
    assert.equal((await documentsOf(email))["activityLog/w"].minutes.integerValue, "40"); await card.click({ position: { x: 8, y: 8 } }); await at(page, `steps/${DAY(0)}`); // כל הכרטיס לחיץ
    await press(page, "מחיקת המספר"); await at(page, "today"); await onCard(page, "כמה צעדים היום?");
    for (const bad of [DAY(-1), DAY(31), "x"]) { await page.goto(`${app.url}#/steps/${bad}`); await at(page, `steps/${DAY(0)}`); }
  });

  test("דקות הליכה: בלי יעד אין טבעת ויש ״לקבוע יעד״, הערכה מסומנת, ויעד (WRK-14)", async () => {
    const { page, email } = await planned(); await openPage(page, `steps/${DAY(0)}`); await page.locator("label.choice", { hasText: "דקות הליכה ביום" }).click(); await page.getByText("סך דקות ההליכה ביום", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement?.value === "minutes"); await page.getByText("המספר מוקלד ידנית: סך דקות ההליכה ביום, כולל הליכות שכבר נרשמו ב״הוספת פעילות״.", { exact: true }).waitFor(); assert.equal(await page.inputValue("#goal"), "");
    await page.fill("#amount", "30"); await page.getByText("בערך 3,000 צעדים. זו הערכה, לפי 100 צעדים בדקה בקצב בינוני.", { exact: true }).waitFor(); await checkPage(page, "הקלדת דקות"); await press(page, "שמירה"); await at(page, "today");
    const card = stepsCard(page); await onCard(page, "30"); assert.equal(await card.locator(".arc, .track").count(), 0); assert.ok(!/מתוך/.test(await card.innerText())); await checkPage(page, "דקות בלי יעד");
    await card.getByRole("link", { name: "לקבוע יעד" }).click(); await page.waitForFunction(() => document.activeElement?.id === "goal"); await page.fill("#goal", "3"); await press(page, "שמירת היעד"); await page.getByText("צריך מספר שלם בין 5 ל-300, או להשאיר ריק.", { exact: true }).waitFor();
    await page.fill("#goal", "60"); await press(page, "שמירת היעד"); await page.getByText("היעד נשמר.").waitFor(); await openPage(page, "today"); await onCard(page, "מתוך 60 דקות"); assert.equal(await card.locator(".dial").getAttribute("data-part"), "0.5"); assert.equal(await card.getByRole("link", { name: "לקבוע יעד" }).count(), 0);
    await eventually(async () => { const d = await stepsOf(email, DAY(0)); assert.deepEqual([d.minutes, d.unit, d.minutesGoal, d.steps], [30, "minutes", 60, undefined]); });
  });

  test("צעדים ב״ללא יעדים״, גם עם כאב: אפשר לרשום, בלי יעד, טבעת או קישור ליעד (WRK-14, SAF-02, SAF-05)", async () => {
    const calm = async (page, name) => { await openPage(page, "today"); const card = stepsCard(page); await card.locator(".big").waitFor(); assert.ok(!/מתוך|יעד|7,000/.test(await card.innerText()), name); assert.equal(await card.locator(".arc, .track").count(), 0); await openPage(page, `steps/${DAY(0)}`); await page.locator("#amount").waitFor(); assert.ok(!/יעד|7,000|המקורות/.test(await page.locator("main").innerText()), name); assert.equal(await page.locator("#goal").count(), 0); await openPage(page, "steps/goal"); await page.locator("#amount").waitFor(); assert.equal(await page.locator("#goal").count(), 0); await checkPage(page, name); };
    const { page, email } = await signedUp(); await finish(page, { safety: "yes" }); await onCard(page, "כמה צעדים היום?"); await openPage(page, `steps/${DAY(0)}`); await page.locator("label.choice", { hasText: "דקות הליכה ביום" }).click(); await page.getByText("סך דקות ההליכה ביום", { exact: true }).waitFor(); await type(page, 20); await at(page, "today"); await calm(page, "ללא יעדים"); assert.equal(await page.getByText("דווח כאב", { exact: false }).count(), 0);
    await hurtIn(await uidOf(email), "knee"); await page.reload(); await calm(page, "ללא יעדים, עם כאב"); await page.getByText(PAIN("בברך", ""), { exact: true }).waitFor(); await openPage(page, "today"); await onCard(page, PAIN("בברך", ""));
    await eventually(async () => { const d = await stepsOf(email, DAY(0)); assert.deepEqual([d.minutes, d.stepsGoal, d.minutesGoal], [20, undefined, undefined]); });
  });

  test("צעדים ביום קודם: שורה ותיקון, ויום שיש בו רק צעדים לא ריק. בלי חיבור נשמר ונשלח (WRK-14, UX-05, UX-15)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email), y = DAY(1); await addSteps(uid, y, { steps: int(4321) }); await openPage(page, `day/${y}`); await page.reload(); const row = page.getByRole("link", { name: /^צעדים/ });
    await row.waitFor(); assert.match(await row.innerText(), /4,321/); assert.equal(await sure(page).count(), 0); assert.ok(!/יעד|מתוך/.test(await page.locator("main").innerText())); await checkPage(page, "צעדים ביום קודם");
    await row.click(); await at(page, `steps/${y}`); assert.equal(await page.inputValue("#amount"), "4321"); assert.equal(await page.locator("#goal, [name=unit]").count(), 0); await type(page, 5000); await at(page, `day/${y}`); await row.getByText("5,000").waitFor(); await eventually(async () => assert.equal((await stepsOf(email, y)).steps, 5000));
    await app.disconnect(page); await openPage(page, `day/${DAY(2)}`); await page.getByRole("link", { name: "להקלדת צעדים ליום הזה" }).click(); await at(page, `steps/${DAY(2)}`); await type(page, 700); await at(page, `day/${DAY(2)}`); await row.getByText("700").waitFor(); await page.getByText("מחכה לחיבור", { exact: false }).first().waitFor();
    assert.equal(await stepsOf(email, DAY(2)), undefined); await app.disconnect(page, false); await page.evaluate(() => dispatchEvent(new Event("online"))); await eventually(async () => assert.equal((await stepsOf(email, DAY(2)))?.steps, 700));
    await page.reload(); await row.getByText("700").waitFor(); await openPage(page, `day/${DAY(-1)}`); assert.equal(await page.getByText("צעדים").count(), 0);
  });

  test("צעדים: אחרי חצות הכרטיס של היום החדש, והיעד נשאר (WRK-14)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await page.clock.setFixedTime(new Date("2026-12-31T21:30:00Z")); await addSteps(uid, "2026-12-31", { steps: int(4000), stepsGoal: int(8000), unit: word("steps") }); await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 8,000 צעדים");
    await page.clock.setFixedTime(new Date("2026-12-31T22:30:00Z")); await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); await onCard(page, "כמה צעדים היום?"); await stepsCard(page).getByRole("link").click(); await at(page, "steps/2027-01-01"); await type(page, 100); await at(page, "today"); await onCard(page, "מתוך 8,000 צעדים"); await onCard(page, "100");
  });

  test("״התקדמות״: גרף צעדים לשבוע ולחודש, בלי יעד ובלי ימים שלא נרשמו (PRG-05, SAF-04)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), uid = await uidOf(email), box = page.locator("[aria-labelledby=walking]"); await openPage(page, "progress"); await box.getByText("לא נרשמו צעדים או דקות הליכה ב-30 הימים האחרונים.").waitFor();
    for (const [n, steps] of [[0, 6000], [2, 0], [5, 12000], [12, 3000], [29, 800], [40, 99]]) await addSteps(uid, DAY(n), { steps: int(steps), stepsGoal: int(8000) }); await page.reload(); await box.locator("#steps-chart-week[aria-pressed=true]").waitFor();
    assert.equal(await box.locator("input[type=range]").getAttribute("max"), "2"); assert.ok(!/יעד|8,000|ממוצע/.test(await box.innerText())); await checkPage(page, "גרף צעדים"); await box.getByRole("button", { name: "חודש אחרון" }).click(); assert.equal(await box.locator("input[type=range]").getAttribute("max"), "4"); assert.equal(await box.locator(".lines li").count(), 5);
    assert.equal(await box.locator("figure").evaluate((x) => getComputedStyle(x).backgroundImage === getComputedStyle(document.createElement("i")).backgroundImage), false); await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "גרף צעדים 200%");
  });

  // ---- יעד לפי המטרה, מד שעולה וקונפטי (WRK-14) ----
  const REACHED = "הגעת ליעד של היום!", toast = (page, text) => page.locator(".toast[role=status]").getByText(text, { exact: true }).waitFor();
  const addGoals = async (uid, goals, more = {}) => { const path = `users/${uid}/profile/main`, now = (await allDocuments())[path]; await put(path, { ...now, goals: { arrayValue: { values: goals.map(word) } }, ...more }); };
  // סופר כמה פעמים הופיע קונפטי
  const counting = (page) => page.addInitScript(() => { window.parties = 0; new MutationObserver((all) => { for (const { addedNodes } of all) for (const node of addedNodes) if (node.className === "confetti") window.parties += 1; }).observe(document, { childList: true, subtree: true }); });
  const parties = (page) => page.evaluate(() => window.parties), record = async (page, n, date = DAY(0)) => { await openPage(page, `steps/${date}`); await page.locator("#amount").waitFor(); await type(page, n); };

  test("היעד ההתחלתי לפי המטרה, שתי הצעות, ובחירה ידנית שנשארת (WRK-14, SAF-01)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), uid = await uidOf(email), small = page.getByRole("button", { name: "לשמור על המשקל: 7,000", exact: true }), big = page.getByRole("button", { name: "לרדת במשקל: 8,500", exact: true });
    await addGoals(uid, ["loss"]); await addSteps(uid, DAY(0), { steps: int(4250) }); await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 8,500 צעדים"); assert.equal((await stepsOf(email, DAY(0))).stepsGoal, undefined);
    await openPage(page, `steps/${DAY(0)}`); await big.waitFor(); assert.equal(await big.getAttribute("aria-pressed"), "true"); assert.equal(await page.inputValue("#goal"), "8500"); await page.getByText("8,500: נקודת התחלה, ולא הבטחה לירידה במשקל.", { exact: false }).waitFor(); await checkPage(page, "הצעות ליעד");
    await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "הצעות ליעד 200%"); assert.ok(await big.evaluate((x) => x.scrollWidth <= x.clientWidth + 1));
    await addGoals(uid, ["keep"]); await page.reload(); await page.waitForFunction(() => document.querySelector("#goal")?.value === "7000"); // המטרה השתנתה, והיעד לא נבחר ידנית
    await addGoals(uid, ["loss"]); await page.reload(); await big.waitFor(); await small.focus(); await page.keyboard.press("Enter"); await toast(page, "היעד נשמר."); assert.equal(await small.getAttribute("aria-pressed"), "true"); assert.ok(await small.evaluate((x) => x === document.activeElement)); await eventually(async () => assert.equal((await stepsOf(email, DAY(0))).stepsGoal, 7000));
    await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 7,000 צעדים"); // המטרה היא ירידה, והבחירה נשארת
    await openPage(page, `steps/${DAY(0)}`); await page.fill("#goal", "9100"); await press(page, "שמירת היעד"); await toast(page, "היעד נשמר."); assert.deepEqual([await small.getAttribute("aria-pressed"), await big.getAttribute("aria-pressed")], ["false", "false"]); await press(page, "ביטול"); await page.waitForFunction(() => document.querySelector("#goal")?.value === "7000");
    await page.locator("label.choice", { hasText: "דקות הליכה ביום" }).click(); await page.getByText("סך דקות ההליכה ביום", { exact: true }).waitFor(); assert.equal(await small.count() + await big.count(), 0); assert.equal(await page.inputValue("#goal"), "");
  });

  test("BMI מתחת ל-18.5: בלי הצעה לירידה, והיעד ההתחלתי 7,000 (WRK-14, SAF-01)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await addGoals(uid, ["loss"], { heightCm: int(190) }); await addSteps(uid, DAY(0), { steps: int(100) }); await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 7,000 צעדים");
    await openPage(page, `steps/${DAY(0)}`); await page.getByRole("button", { name: /^לשמור על המשקל/ }).waitFor(); assert.ok(!/8,500|לרדת/.test(await page.locator("main").innerText()));
  });

  test("מד שעולה מהערך הקודם, וקונפטי פעם אחת כשהשמירה חוצה את היעד (WRK-14)", async () => {
    const { page, email } = await planned({ width: 390, height: 844, motion: true }), uid = await uidOf(email); await counting(page); await addSteps(uid, DAY(0), { steps: int(3000) }); await openPage(page, "today"); await page.reload(); await onCard(page, "3,000"); assert.equal(await parties(page), 0);
    await page.evaluate(() => { window.seen = []; const look = () => { const big = document.querySelector(".walk .big"); if (big) window.seen.push(Number(big.textContent.replace(/\D/g, ""))); requestAnimationFrame(look); }; look(); });
    await record(page, 5000); await at(page, "today"); await page.waitForFunction(() => window.seen.at(-1) === 5000); const seen = await page.evaluate(() => window.seen.slice(window.seen.lastIndexOf(3000))); assert.ok(seen.some((x) => x > 3000 && x < 5000), seen.join()); assert.ok(seen.every((x) => x >= 3000 && x <= 5000)); await toast(page, "הצעדים נשמרו."); assert.equal(await parties(page), 0);
    assert.ok(await stepsCard(page).evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })); // רואים את הטבעת עולה
    await record(page, 7000); await at(page, "today"); await page.locator(".confetti").waitFor({ state: "attached" }); await toast(page, REACHED);
    assert.deepEqual(await page.locator(".confetti").evaluate((x) => [getComputedStyle(x).pointerEvents, x.getAttribute("aria-hidden"), x.clientWidth === innerWidth && x.clientHeight === innerHeight]), ["none", "true", true]);
    assert.ok(await page.locator(".confetti").evaluate(async (x) => { await new Promise((r) => { setTimeout(r, 300); }); return new Set(x.getContext("2d").getImageData(0, 0, x.width, x.height).data.filter((_, i) => i % 4 === 3)).size > 1; }));
    await press(page, "ביטול"); await page.locator(".confetti").waitFor({ state: "detached" }); await onCard(page, "5,000"); // לחיצה עובדת בזמן הקונפטי, ועוצרת אותו
    await record(page, 7500); await at(page, "today"); await toast(page, "הצעדים נשמרו."); await page.reload(); await onCard(page, "7,500"); await record(page, 3); await at(page, "today"); await record(page, 8000); await at(page, "today"); await toast(page, "הצעדים נשמרו."); await page.waitForTimeout(300); assert.equal(await parties(page), 0); // אחרי רענון המונה מתאפס, ואין חגיגה שנייה
  });

  test("קונפטי בדקות, ולא ביום קודם, אחרי הנמכת יעד או מעבר ליעד (WRK-14)", async () => {
    const { page, email } = await planned({ motion: true }), uid = await uidOf(email); await counting(page); await addSteps(uid, DAY(0), { minutes: int(20), unit: word("minutes"), minutesGoal: int(30) }); await addSteps(uid, DAY(1), { steps: int(10) }); await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 30 דקות");
    await record(page, 9000, DAY(1)); await toast(page, "הצעדים נשמרו."); assert.equal(await parties(page), 0);
    await openPage(page, `steps/${DAY(0)}`); await page.fill("#goal", "15"); await press(page, "שמירת היעד"); await toast(page, "היעד נשמר."); await type(page, 25); await toast(page, "הדקות נשמרו."); assert.equal(await parties(page), 0);
    await openPage(page, `steps/${DAY(0)}`); await page.fill("#goal", "40"); await press(page, "שמירת היעד"); await toast(page, "היעד נשמר."); await type(page, 40); await toast(page, REACHED); await page.waitForFunction(() => window.parties === 1); await page.locator(".confetti").waitFor({ state: "detached" }); assert.ok(!/כל הכבוד|עוד|המשיכי|המשך/.test(await stepsCard(page).innerText())); // נעלם לבד
  });

  test("קונפטי: עם ״הפחתת תנועה״ רק המשפט. ב״ללא יעדים״ כלום (WRK-14, SAF-02)", async () => {
    const calm = await planned(); await counting(calm.page); await calm.page.reload(); await record(calm.page, 7000); await toast(calm.page, REACHED); await onCard(calm.page, "7,000"); await calm.page.waitForTimeout(300); assert.equal(await parties(calm.page), 0); await checkPage(calm.page, "הגעה ליעד");
    const quiet = async (page, name) => { await counting(page); await page.reload(); await record(page, 60000); await toast(page, "הצעדים נשמרו."); await onCard(page, "60,000"); await page.waitForTimeout(300); assert.equal(await parties(page), 0, name); assert.equal(await page.locator(".walk :is(.arc, .track, [data-from])").count(), 0, name); await openPage(page, `steps/${DAY(0)}`); await page.locator("#amount").waitFor(); assert.equal(await page.locator(".picks, #goal").count(), 0, name); };
    const { page } = await signedUp({ motion: true }); await finish(page, { safety: "yes" }); await stepsCard(page).waitFor(); await quiet(page, "ללא יעדים");
  });

  test("כאב לא מסתיר את יעד הצעדים: יעד, הצעות, טבעת וקונפטי, ומשפט אחד רק כשהכאב קשור להליכה (WRK-14, SAF-05)", async () => {
    const { page, email } = await planned({ width: 360, height: 740, motion: true }), uid = await uidOf(email), line = page.getByText("דווח כאב", { exact: false }); await counting(page);
    await hurtIn(uid, "shoulder"); await addSteps(uid, DAY(0), { steps: int(2000) }); await openPage(page, "today"); await page.reload(); await onCard(page, "מתוך 7,000 צעדים"); assert.equal(await line.count(), 0); await openPage(page, `steps/${DAY(0)}`); await page.locator(".picks").waitFor(); assert.equal(await line.count(), 0);
    await hurtIn(uid, "knee", "back"); await openPage(page, "today"); await page.reload(); await onCard(page, PAIN("בברך ובגב")); await onCard(page, "מתוך 7,000 צעדים"); assert.ok(await stepsCard(page).locator(".arc").count()); assert.equal(await line.count(), 1); await checkPage(page, "כרטיס עם כאב");
    await openPage(page, `steps/${DAY(1)}`); await page.locator("#amount").waitFor(); assert.equal(await line.count(), 0); // יום קודם
    await openPage(page, `steps/${DAY(0)}`); await page.getByText(PAIN("בברך ובגב"), { exact: true }).waitFor(); assert.equal(await line.count(), 1); assert.equal(await page.locator(".picks, #goal").count(), 2); assert.equal(await page.getByRole("button", { name: /להציג|להסתיר/ }).count(), 0); await checkPage(page, "הקלדה עם כאב");
    await page.addStyleTag({ content: "html{font-size:200%}" }); await checkPage(page, "הקלדה עם כאב 200%"); await page.reload();
    await type(page, 7200); await toast(page, REACHED); await page.waitForFunction(() => window.parties === 1);
    await openPage(page, `steps/${DAY(0)}`); await page.fill("#goal", ""); await press(page, "שמירת היעד"); await toast(page, "נשמר בלי יעד."); await page.getByText(PAIN("בברך ובגב", ""), { exact: true }).waitFor(); // בחרה בלי יעד
  });

  test("״אימונים״: סרטונים והוספת פעילות זה לצד זה, מעל ״השבוע שלי״, ובלי פנייה ל-YouTube (WRK-06, WRK-13)", async () => {
    const { page, email } = await signedUp({ width: 360, height: 640 }); await finish(page); const asked = []; page.on("request", (r) => { if (!r.url().startsWith(app.url) && /youtube|ytimg|googlevideo/.test(r.url())) asked.push(r.url()); });
    const videos = page.locator("main a[href='#/workouts/videos']"), add = page.locator("main a[href='#/workouts/activity/new']"), top = (x) => x.evaluate((e) => e.getBoundingClientRect().top + scrollY);
    const pair = async (name) => { await videos.waitFor(); assert.equal(await videos.count(), 1, name); assert.equal(await add.count(), 1, name); const [a, b] = [await videos.boundingBox(), await add.boundingBox()]; return { a, b }; };
    const side = ({ a, b }) => { assert.equal(Math.round(a.y), Math.round(b.y)); assert.ok(Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1); };
    await page.goto(`${app.url}#/workouts`); side(await pair("בלי תוכנית")); await checkPage(page, "אימונים בלי תוכנית");
    await page.getByRole("link", { name: /סרטונים/ }).click(); await at(page, "workouts/videos"); await page.goBack(); await add.click(); await at(page, "workouts/activity/new"); await page.goBack(); await at(page, "workouts");
    await page.check("[name=experience][value=some]"); await page.locator("main form [type=submit]").click(); await page.getByRole("heading", { name: "השבוע שלי" }).waitFor();
    await put(`users/${await uidOf(email)}/workouts/o1`, { date: { stringValue: todayInIsrael() }, sessionId: { stringValue: "full-a" }, name: { stringValue: "כל הגוף" }, status: { stringValue: "in_progress" }, exercises: { arrayValue: {} }, pain: { arrayValue: { values: [{ mapValue: { fields: { area: { stringValue: "knee" }, level: { integerValue: "5" } } } }] } } });
    await page.reload(); const resume = page.getByRole("link", { name: /^להמשיך את האימון/ }); await resume.waitFor(); const both = await pair("עם תוכנית"); side(both); assert.ok(await top(resume) < await top(videos)); assert.ok(await top(page.locator(".notice").first()) < await top(videos)); assert.ok(await top(videos) < await top(page.locator("#week")));
    assert.equal(await page.locator("main > *").last().locator("a[href='#/workouts/videos']").count(), 0); await checkPage(page, "אימונים");
    await page.addStyleTag({ content: "html{font-size:200%}" }); const { a, b } = await pair("200%"); assert.ok(b.y >= a.y + a.height); await checkPage(page, "אימונים 200%"); assert.deepEqual(asked, []);
  });

  test("אימונים אחרונים: תמונה או אייקון, מספר, כותרות זמן, ״לא בוצע״ ו״להציג עוד״ (WRK-13)", async () => {
    const { page, email } = await planned({ width: 360, height: 740 }), uid = await uidOf(email), past = page.locator("[aria-labelledby=past]"), rows = past.locator("a.row"), sunday = new Date(day(0)).getUTCDay();
    const workout = (n, sessionId, name, sets, status = "done") => put(`users/${uid}/workouts/r${n}`, { date: str(day(n)), sessionId: str(sessionId), name: str(name), status: str(status), startedAt: whole(daysAgo(n).getTime()), pain: some([]), exercises: some(sets ? [obj({ exerciseId: str("leg-press"), name: str("x"), sets: some(Array.from({ length: sets }, () => obj({ weightKg: { doubleValue: 40 }, reps: whole(10) }))) })] : []) });
    const did = (n, type, minutes, more = {}) => put(`users/${uid}/activityLog/r${n}`, { type: str(type), date: str(day(n)), minutes: whole(minutes), effort: str("hard"), createdAt: whole(daysAgo(n).getTime()), ...more });
    await did(0, "walk", 1, { distanceKm: { doubleValue: 299.9 } }); // השבוע. שאר השורות לפי תחילת השבוע
    const last = sunday + 1, old = sunday + 8;
    await workout(last, "lower-a", "פלג גוף תחתון", 0, "missed"); await workout(last + 1, "gone", "אימון ישן", 0, "missed"); await workout(last + 2, "upper-a", "פלג גוף עליון", 1); await did(last + 3, "home-yoga", 600);
    await did(old, "other", 40, { label: str("ריקוד עם שם ארוך במיוחד של ארבעים תווים") }); for (let n = 1; n <= 9; n++) await did(old + n, "bike", 30 + n);
    await page.reload(); await past.getByText("להציג עוד").waitFor();
    assert.deepEqual(await past.locator("h3").allInnerTexts(), ["השבוע", "בשבוע שעבר", "קודם"]); assert.equal(await rows.count(), 10);
    const text = async (i) => (await rows.nth(i).innerText()).replace(/\s+/g, " "), image = (i) => rows.nth(i).locator("img").getAttribute("src"), tone = (i) => rows.nth(i).locator(".thumb").getAttribute("data-tone");
    assert.match(await text(0), /^הליכה .*299\.9 ק״מ, מאמץ קשה 1 דקה$/); assert.match(await text(1), /^פלג גוף תחתון .*, לא בוצע$/); assert.match(await image(1), /thumb-lia-legs/); assert.match(await text(2), /^אימון ישן .*, לא בוצע$/); assert.equal(await rows.nth(2).locator("img").count(), 0); assert.equal(await rows.nth(2).locator(".thumb svg").count(), 1);
    assert.match(await text(3), /1 סט$/); assert.match(await image(3), /thumb-lia-upper/); assert.match(await text(4), /600 דקות$/); assert.deepEqual([await tone(0), await tone(1), await tone(2), await tone(4)], ["2", "0", "0", "1"]);
    // קורא מסך שומע הכול בשם הקישור
    await page.getByRole("link", { name: /^הליכה .*299\.9 ק״מ, מאמץ קשה 1 דקה$/ }).waitFor(); await page.getByRole("link", { name: /^פלג גוף תחתון .*לא בוצע$/ }).waitFor();
    // אותו מצב לחיצה ומיקוד כמו שורה בתוכנית
    const looks = (a) => a.evaluate((x) => { const s = getComputedStyle(x); return [s.cursor, s.outlineStyle, s.outlineWidth, s.boxShadow]; }), plan = page.locator('a.row[href^="#/workouts/session/"]').first();
    await plan.focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); const usual = await looks(plan); await rows.first().focus(); assert.deepEqual(await looks(rows.first()), usual); assert.equal(usual[1], "solid"); assert.equal(usual[0], "pointer");
    // המיקוד עובר לשורה החדשה הראשונה, גם תחת כותרת קיימת
    await past.getByRole("button", { name: "להציג עוד" }).focus(); await page.keyboard.press("Enter"); assert.equal(await rows.count(), 15); assert.ok(await rows.nth(10).evaluate((x) => x === document.activeElement)); assert.equal(await past.locator("h3").count(), 3); assert.ok(!(await past.getByRole("button", { name: "להציג עוד" }).isVisible()));
    assert.doesNotMatch(await past.innerText(), JUDGING);
    // שום דבר לא נחתך או נכנס מתחת למספר, גם בטקסט של 200%
    const clash = () => rows.evaluateAll((all) => all.filter((row) => { const out = row.getBoundingClientRect(), parts = [...row.children].map((x) => x.getBoundingClientRect()); return parts.some((a, i) => a.left < out.left || a.right > out.right || a.bottom > out.bottom || parts.slice(i + 1).some((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)) || [...row.querySelectorAll("span")].some((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0 && getComputedStyle(x).display !== "inline"); }).map((x) => x.innerText));
    assert.deepEqual(await clash(), []); await checkPage(page, "אימונים אחרונים"); await page.addStyleTag({ content: "html{font-size:200%}" }); assert.deepEqual(await clash(), []); await checkPage(page, "אימונים אחרונים 200%");
    await rows.first().press("Enter"); await page.getByRole("heading", { name: "עריכת פעילות" }).waitFor();
  });

  test("אימונים אחרונים: המאמנת שנבחרה בפרופיל (WRK-13)", async () => {
    const { page, email } = await planned(), uid = await uidOf(email); await trained(uid, 1, { "leg-press": [[40, 10]] }); await page.goto(`${app.url}#/coaches`); await page.reload();
    await put(`users/${uid}/workouts/n`, { date: str(day(2)), sessionId: str("upper-a"), name: str("פלג גוף עליון"), status: str("missed"), startedAt: whole(1), pain: some([]), exercises: some([]) });
    const images = () => page.locator("[aria-labelledby=past] img").evaluateAll((all) => all.map((x) => x.src.split("/").at(-1))); const show = async () => { await page.goto(`${app.url}#/workouts`); await page.reload(); await page.waitForFunction(() => document.querySelectorAll("[aria-labelledby=past] img").length === 2); return images(); };
    assert.deepEqual(await show(), ["thumb-lia-legs.webp", "thumb-lia-upper.webp"]); await page.goto(`${app.url}#/start/coach`); await at(page, "start/coach"); await page.check("[value=nitzan]"); await press(page, "סיום"); await at(page, "today"); assert.deepEqual(await show(), ["thumb-nitzan-legs.webp", "thumb-nitzan-upper.webp"]);
  });

  // כל המסמכים של החשבון, בלי הזמן של הפרופיל
  const frozen = async (email, skip) => JSON.stringify(Object.entries(await documentsOf(email)).filter(([path]) => !skip.test(path)).sort());
  const weighings = async (email) => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("weights/")).map(([, d]) => plain({ mapValue: { fields: d } })).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const kilos = async (email) => (await weighings(email)).map((x) => Number(x.weightKg));
  const toProfile = async (page) => { await page.goto(`${app.url}#/profile`); await page.getByRole("link", { name: "עדכון משקל" }).waitFor(); };
  const factsOf = async (page) => { await page.locator(".facts").waitFor(); return page.locator(".facts dd").allInnerTexts(); };
  const messageHasFocus = (page, text) => page.waitForFunction((x) => location.hash === "#/profile" && document.activeElement.textContent === x, text);

  test("עדכון משקל מהפרופיל: שקילה חדשה, שאלה מעל 10%, והיעד לא משתנה לבד (UX-14, NUT-19, SAF-04)", async () => {
    const { page, email } = await planned(); await setTarget(page); await toProfile(page);
    const before = await frozen(email, /^weights/), first = await weighings(email), open = async () => { await page.getByRole("link", { name: "עדכון משקל" }).click(); await at(page, "profile/weight"); await page.locator("#weightKg").waitFor(); };
    await checkPage(page, "פרופיל עם כפתורים"); await open(); await checkPage(page, "עדכון משקל");
    assert.match(await page.locator("#weightKg-hint").innerText(), /^השקילה הקודמת: 65 ק״ג, \d+\.\d+\.\d{4}\.$/);
    for (const wrong of ["", "29", "301"]) { await page.fill("#weightKg", wrong); await press(page, "שמירה"); assert.equal(await page.locator("#weightKg-problem").innerText(), "צריך מספר בין 30 ל-300."); }
    // אותו נוסח לעלייה ולירידה, ושום דבר לא נשמר עד שמאשרים
    const dialog = page.locator("dialog[open]");
    for (const far of [58, 72]) {
      await page.fill("#weightKg", String(far)); await page.keyboard.press("Enter"); await dialog.waitFor();
      assert.equal(await dialog.locator("h2").innerText(), "זה המספר הנכון?"); assert.equal(await dialog.locator("p").innerText(), `השקילה הקודמת הייתה 65 ק״ג, ועכשיו הוזן ${far} ק״ג.`);
      if (far === 58) { await checkPage(page, "זה המספר הנכון"); await press(page, "תיקון המספר"); } else await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.activeElement.id === "weightKg" && !document.querySelector("main form [type=submit]").disabled);
    }
    assert.deepEqual(await kilos(email), [65]);
    // בדיוק 10%: בלי שאלה. לחיצה כפולה שומרת פעם אחת
    await page.fill("#weightKg", "58.5"); await page.evaluate(() => { const send = document.querySelector("main form [type=submit]"); send.click(); send.click(); });
    await messageHasFocus(page, "המשקל נשמר."); await page.getByText("58.5 ק״ג", { exact: true }).waitFor(); assert.deepEqual(await kilos(email), [65, 58.5]);
    // המטרה שמורה 62, מעל המשקל החדש. בלי "ירידה" אין סתירה
    assert.match((await page.locator("main").innerText()).replace(/המשקל נשמר\./, ""), /לעדכן את יעד הקלוריות\?/); assert.ok(!/כל הכבוד|ירדת|עלית|מצוין/.test(await page.locator("main").innerText()));
    // אחרי אישור נשמר, גם כשהמספר חוזר על עצמו
    await open(); await page.fill("#weightKg", "72"); await press(page, "שמירה"); await press(page, "כן, לשמור"); await messageHasFocus(page, "המשקל נשמר."); await page.getByText("72 ק״ג", { exact: true }).waitFor();
    await open(); await page.fill("#weightKg", "72"); await press(page, "שמירה"); await messageHasFocus(page, "המשקל נשמר.");
    const all = await weighings(email); assert.deepEqual(all.map((x) => Number(x.weightKg)), [65, 58.5, 72, 72]); assert.deepEqual(all[0], first[0]); assert.ok(all.every((x) => x.createdAt)); assert.equal(await frozen(email, /^weights/), before);
    // "חזרה" לא פותחת שוב את הטופס, וההודעה לא חוזרת
    await press(page, "חזרה"); await page.waitForFunction(() => !location.hash.startsWith("#/profile")); await toProfile(page); assert.equal(await page.getByText("המשקל נשמר.").count(), 0);
    // דחיית ההצעה ליעד לא משנה כלום
    await page.getByText("לעדכן את יעד הקלוריות?").waitFor(); await press(page, "להשאיר כמו שהוא"); await page.getByText("לעדכן את יעד הקלוריות?").waitFor({ state: "detached" }); assert.equal(await frozen(email, /^weights/), before);
    // שמירה שנכשלה: המספר נשאר, ואפשר לנסות שוב
    await open(); await page.fill("#weightKg", "70"); await page.route(/firestore|127\.0\.0\.1:8080/, (route) => route.abort()); await press(page, "שמירה"); await page.getByText("המשקל לא נשמר.", { exact: false }).waitFor({ timeout: 30000 }); assert.equal(await page.inputValue("#weightKg"), "70");
    await page.unroute(/firestore|127\.0\.0\.1:8080/); await press(page, "שמירה"); await messageHasFocus(page, "המשקל נשמר."); assert.equal((await kilos(email)).at(-1), 70);
  });

  test("שינוי מטרות מהפרופיל: שני מסכים, אותן הגנות, והתוכנית מוצעת ולא מוחלפת (UX-14, SAF-01, AVA-05)", async () => {
    const { page, email } = await planned(); await toProfile(page); const start = await frozen(email, /^$/), rest = /^(goals|profile)\//, before = await frozen(email, rest);
    const open = async () => { await page.getByRole("link", { name: "שינוי מטרות" }).first().click(); await at(page, "profile/goals"); await page.locator("form").waitFor(); };
    // יציאה באמצע לא שומרת, גם לא דרך השאלון
    await open(); await checkPage(page, "מה המטרות"); assert.equal(await page.locator("#step-count").innerText(), "שלב 1 מתוך 2"); await page.check("[value=loss]"); await press(page, "המשך"); await at(page, "profile/goals/target"); await checkPage(page, "לאן רוצים להגיע");
    await press(page, "חזרה לשאלה הקודמת"); await at(page, "profile/goals"); assert.equal(await page.isChecked("[value=loss]"), true); await page.goto(`${app.url}#/start/goal`); await page.waitForFunction(() => !/מתוך 2$/.test(document.querySelector("#step-count").textContent)); assert.equal(await page.isChecked("[value=loss]"), false);
    await toProfile(page); assert.equal(await frozen(email, /^$/), start);
    // יעד נמוך מדי, ויעד שסותר את המטרה
    await open(); await page.check("[value=loss]"); await press(page, "המשך"); await at(page, "profile/goals/target");
    for (const [kg, words] of [["45", /לא קובעת יעד מתחת/], ["66", /./]]) { await page.fill("#targetWeightKg", kg); await press(page, "שמירה"); assert.match(await page.locator("#targetWeightKg-problem").innerText(), words); }
    assert.equal(await frozen(email, /^$/), start);
    await page.fill("#targetWeightKg", "60"); await press(page, "שמירה"); await messageHasFocus(page, "המטרות נשמרו."); await page.getByText("60 ק״ג", { exact: true }).waitFor(); assert.deepEqual((await factsOf(page)).map((x) => x.trim()), ["65 ק״ג", "60 ק״ג"]);
    const saved = await documentsOf(email), goals = Object.entries(saved).filter(([path]) => path.startsWith("goals/")).map(([, d]) => Number(plain({ mapValue: { fields: d } }).weightKg)).sort(); assert.deepEqual(goals, [60, 62]);
    assert.deepEqual(saved["profile/main"].goals.arrayValue.values.map((x) => x.stringValue).sort(), ["loss", "strength"]); assert.equal(await frozen(email, rest), before);
    // התוכנית נשארת עד הלחיצה במסך האימונים
    await page.getByRole("heading", { name: "לעדכן את תוכנית האימונים?" }).waitFor(); await checkPage(page, "פרופיל עם הצעות"); await press(page, "חזרה"); await page.waitForFunction(() => !location.hash.startsWith("#/profile"));
    await toProfile(page); await page.getByRole("link", { name: "למסך האימונים" }).click(); await at(page, "workouts"); assert.equal(await frozen(email, rest), before); await press(page, "עדכון התוכנית"); await page.getByText("התוכנית עודכנה.").waitFor(); assert.equal(await frozen(email, /^(goals|profile|trainingPlan)\//), JSON.stringify(JSON.parse(before).filter(([path]) => !path.startsWith("trainingPlan/"))));
    await toProfile(page); assert.equal(await page.getByRole("heading", { name: "לעדכן את תוכנית האימונים?" }).count(), 0);
    // המשקל ירד מתחת ליעד: הסבר ניטרלי, וקישור למקום שמעדכנים בו
    await page.goto(`${app.url}#/profile/weight`); await page.fill("#weightKg", "59"); await press(page, "שמירה"); await messageHasFocus(page, "המשקל נשמר."); await page.getByText("משקל היעד השמור לא מתאים", { exact: false }).waitFor(); assert.deepEqual((await factsOf(page)).map((x) => x.trim()), ["59 ק״ג"]); await checkPage(page, "יעד שלא מתאים");
    // שקילה ממכשיר אחר באמצע העריכה: היעד נבדק מולה, והיא נשארת
    await open(); await page.check("[value=gain]"); await press(page, "המשך"); await at(page, "profile/goals/target"); await page.fill("#targetWeightKg", "61"); await put(`users/${await uidOf(email)}/weights/other`, { weightKg: { doubleValue: 62 }, createdAt: { timestampValue: new Date(Date.now() + 1000).toISOString() } });
    await press(page, "שמירה"); await page.waitForFunction(() => document.querySelector("#targetWeightKg-problem")?.textContent); assert.equal((await page.locator("#targetWeightKg").inputValue()), "61"); await page.fill("#targetWeightKg", "64"); await press(page, "שמירה"); await messageHasFocus(page, "המטרות נשמרו."); assert.deepEqual((await factsOf(page)).map((x) => x.trim()), ["62 ק״ג", "64 ק״ג"]); assert.equal((await kilos(email)).length, 3);
  });

  test("משקל ומטרות: ״ללא יעדים״, בלי חיבור, בלי גובה, חשבון ישן והרכב שלא מסתדר (UX-14, SAF-02, UX-05)", async () => {
    const quiet = await signedUp(); await finish(quiet.page, { safety: "yes" });
    for (const path of ["profile/weight", "profile/goals", "profile/goals/target", "profile/x"]) { await quiet.page.goto(`${app.url}#/${path}`); await at(quiet.page, "profile"); }
    assert.equal(await quiet.page.getByRole("link", { name: /עדכון משקל|שינוי מטרות/ }).count(), 0); assert.equal(await quiet.page.getByText("לעדכן את", { exact: false }).count(), 0);
    // מטרה אחת בשדה הישן, הרכב גוף שמור, ובלי גובה
    const { page, email } = await planned(), uid = await uidOf(email), { goals, heightCm, ...old } = (await documentsOf(email))["profile/main"];
    await put(`users/${uid}/profile/main`, { ...old, heightCm, goal: { stringValue: "strength" }, fatPercent: { integerValue: 30 }, muscleKg: { integerValue: 40 } }); await page.reload(); await toProfile(page);
    await page.getByRole("link", { name: "עדכון משקל" }).click(); await page.fill("#weightKg", "55"); await press(page, "שמירה"); await press(page, "כן, לשמור"); await messageHasFocus(page, "המשקל נשמר."); await page.getByText("לא מסתדרים עם המשקל של היום", { exact: false }).waitFor(); await page.getByRole("link", { name: "עריכת התשובות" }).first().click(); await at(page, "start/composition");
    await toProfile(page); await page.getByRole("link", { name: "שינוי מטרות" }).first().click(); await page.locator("form").waitFor(); assert.equal(await page.isChecked("[value=strength]"), true);
    await put(`users/${uid}/profile/main`, { ...old, goal: { stringValue: "strength" } }); await page.goto(`${app.url}#/today`); await page.reload(); await toProfile(page); await page.getByRole("link", { name: "שינוי מטרות" }).first().click(); await page.getByRole("link", { name: "להשלמת הגובה" }).waitFor(); assert.equal(await page.locator("#step-count").innerText(), "שלב 1 מתוך 1"); await page.check("[value=habit]"); await press(page, "שמירה"); await messageHasFocus(page, "המטרות נשמרו."); assert.deepEqual((await documentsOf(email))["profile/main"].goals.arrayValue.values.map((x) => x.stringValue), ["strength", "habit"]);
    // בלי חיבור: אין כפתורים, והכתובת חוזרת לפרופיל
    await page.goto(`${app.url}#/today`); await page.locator(".water").waitFor(); await page.route(/127\.0\.0\.1:8080/, (route) => route.abort()); await page.reload(); await page.locator(".water").waitFor({ timeout: 30000 }); await page.goto(`${app.url}#/profile/weight`); await at(page, "profile"); assert.equal(await page.getByRole("link", { name: "עדכון משקל" }).count(), 0);
  });

  test("הכפתורים בפרופיל ומסך המשקל בכל רוחב, בגופן של 200% ובניגודיות גבוהה (UX-14)", async () => {
    for (const contrast of [undefined, "dark"]) {
      const { page } = await signedUp({ contrast }); await finish(page);
      for (const path of ["profile", "profile/weight"]) {
        await page.goto(`${app.url}#/${path}`); await page.locator(path === "profile" ? ".duo > .btn" : "#weightKg").first().waitFor();
        for (const [width, font] of [[360, ""], [390, ""], [1440, ""], [360, "200%"], [390, "200%"], [1440, "200%"]]) {
          await page.setViewportSize({ width, height: 800 }); await page.evaluate((x) => { document.documentElement.style.fontSize = x; }, font);
          const bad = await page.evaluate(() => [...(document.documentElement.scrollWidth > innerWidth ? ["גלילה לרוחב"] : []), ...[...document.querySelectorAll("main .btn, main .fact > *, main .hint")].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent)]);
          assert.deepEqual(bad, [], `${path} ${width} ${font} ${contrast}`);
          if (path === "profile") assert.ok(await page.locator(".duo > .btn").evaluateAll((all) => all.every((x) => x.getBoundingClientRect().height >= 44)));
        }
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      }
    }
  });

  test("הפרופיל מציג את שתי הדמויות (UX-14, AVA-01)", async () => {
    const { page } = await signedUp({ webgl: true }); await finish(page); await page.goto(`${app.url}#/profile`);
    await page.locator("canvas[aria-label*='שתי דמויות']:not([hidden])").waitFor({ timeout: 60000 });
    await page.waitForFunction(() => performance.getEntriesByName("drawn").length > 0, null, { timeout: 60000 });
    await page.goto(`${app.url}#/today`);
  });

  test("״סט נשמר״ והרקע של הכפתור הקבוע: לא מכסים כותרת, כפתור או שדה (UX-01, UX-10)", async () => {
    const { page } = await started();
    const covered = () => page.evaluate(() => {
      const t = document.querySelector(".toast").getBoundingClientRect(), hit = (r) => r.width && r.bottom > t.top + 1 && r.top < t.bottom - 1;
      const names = [...document.querySelectorAll("h1, .set-now, .rest, .kg, .dock > *, .me, .hero .btn-square")].filter((x) => hit(x.getBoundingClientRect())).map((x) => x.className || x.tagName);
      
      return { names, shown: t.height > 0 && t.top >= 0 && t.bottom <= innerHeight };
    });
    for (const [width, height] of [[360, 740], [360, 640], [390, 844]]) {
      await page.setViewportSize({ width, height });
      for (const exercise of ["goblet-squat", "dead-bug"]) {
        await open(page, exercise); await saveSet(page, exercise, exercise === "dead-bug" ? null : 10, 8); await page.getByText(/^סט \d נשמר/).waitFor();
        const found = await covered(); assert.deepEqual([found.names, found.shown], [[], true], `${width}×${height} ${exercise}`);
      }
    }
    await open(page, "seated-row"); await saveSet(page, "seated-row", 20, 8); await page.locator(".rest").waitFor();
    // הטיימר מעל רשימת הסטים, וגלוי כולו בלי גלילה (WRK-12)
    await page.evaluate(() => document.querySelector(".toast").replaceChildren());
    for (const [width, height] of [[360, 640], [360, 740], [390, 844]]) {
      await page.setViewportSize({ width, height });
      for (const exercise of ["goblet-squat", "seated-row"]) {
        await open(page, exercise); await page.locator(".rest").waitFor(); await page.waitForTimeout(100);
        const [scrolled, rest, sets, dock] = await page.evaluate(() => [scrollY, ...[".rest", ".sets", ".dock > .btn"].map((x) => document.querySelector(x).getBoundingClientRect().toJSON())]);
        assert.ok(scrolled === 0 && rest.top >= 0 && rest.bottom <= dock.top && rest.bottom <= sets.top, `${width}×${height} ${exercise}: ${JSON.stringify([scrolled, rest, sets, dock])}`);
      }
    }
    await checkPage(page, "הודעה למטה");
  });

  // ---- סיכום השבוע (AUT-01, AUT-02, AUT-04) ----
  // הסקריפט האמיתי של האוטומציה, מול אותו אמולטור
  const runSummary = (uid, event) => promisify(execFile)(process.execPath, ["agent/weekly-summary.js"], { env: { PATH: process.env.PATH, FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080", GOOGLE_CLOUD_PROJECT: "demo-liftn", AGENT_TEST_USERS: uid, GITHUB_EVENT_NAME: event, GITHUB_RUN_ATTEMPT: "1" } });
  const returnToApp = (page) => page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  const fieldsOf = (value) => (value === null ? { nullValue: null } : value instanceof Date ? { timestampValue: value.toISOString() } : Array.isArray(value) ? { arrayValue: { values: value.map(fieldsOf) } } : typeof value === "object" ? { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fieldsOf(v)])) } }
    : typeof value === "string" ? { stringValue: value } : typeof value === "boolean" ? { booleanValue: value } : Number.isInteger(value) ? { integerValue: value } : { doubleValue: value });
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`סיכום השבוע ${width}: אין סיכום, ריק, מלא, ידני, קודם, ובלי חיבור`, async () => {
      const { page, email } = await planned({ width, height, worker: true }), uid = await uidOf(email), week = lastFullWeekStart(todayInIsrael());
      const box = page.locator("section[aria-labelledby=summary]"), says = (text) => box.getByText(text).waitFor();
      const check = async (name) => { await checkPage(page, name); await page.setViewportSize({ width: Math.max(320, width / 2), height: height / 2 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `200%: ${name}`); await page.setViewportSize({ width, height }); };
      await page.goto(`${app.url}#/today`); await says("עוד אין סיכום"); await check("אין סיכום");
      const { basis, sessions } = plain({ mapValue: { fields: (await documentsOf(email))["trainingPlan/current"] } });
      assert.equal(sessions.length, 2); assert.ok(basis.since > week);
      await runSummary(uid, "schedule"); await returnToApp(page); // נוצר בזמן שהאפליקציה פתוחה ברקע
      await says("לא נרשמו אימונים בשבוע הזה"); await says(/עודכן אוטומטית ב/); await check("שבוע ריק");
      const day = (n) => new Date(Date.parse(week) + n * 864e5).toISOString().slice(0, 10), sets = (weightKg) => [{ weightKg, reps: 10 }];
      const save = (id, date, weightKg, pain = []) => put(`users/${uid}/workouts/${id}`, fieldsOf({ date, sessionId: "full-a", name: "כל הגוף", status: "done", exercises: [{ exerciseId: "goblet-squat", name: "סקוואט גביע", sets: sets(weightKg) }], pain }).mapValue.fields);
      await save("a", day(-3), 10); await save("b", day(1), 12.5, [{ area: "knee" }]);
      await runSummary(uid, "workflow_dispatch"); await returnToApp(page);
      await says("בוצע אימון אחד"); await says("נרשם סט אחד"); await says("סקוואט גביע: מ-10 ק״ג ל-12.5 ק״ג"); await says("דיווחת על כאב (ברך)"); await says(/עודכן בהפעלה ידנית ב/); await check("סיכום מלא");
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/summary-${width}.png`, fullPage: true });
      assert.equal(await box.count(), 1); assert.equal(Object.keys(await documentsOf(email)).filter((path) => path.startsWith("weeklySummaries/")).length, 1);
      await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.waitForTimeout(1500);
      await app.disconnect(page); await page.reload(); await says("סקוואט גביע"); await app.disconnect(page, false);
    });
  }
  test("סיכום השבוע: הסיכום האחרון חסר, או לא נטען", async () => {
    const { page, email } = await planned(), box = page.locator("section[aria-labelledby=summary]");
    await put(`users/${await uidOf(email)}/weeklySummaries/2026-01-04`, { ...fieldsOf({ weekFrom: "2026-01-04", weekTo: "2026-01-10", planned: null, planChanged: true, otherActivities: true, done: 2, open: 1, sets: 12, increases: [], painAreas: [], trigger: "schedule" }).mapValue.fields, updatedAt: { timestampValue: "2026-01-11T03:52:00Z" } });
    await page.goto(`${app.url}#/today`); await returnToApp(page);
    await box.getByText("זה סיכום קודם").waitFor(); await box.getByText("4.1 עד 10.1").waitFor(); await box.getByText("לא ידוע כמה").waitFor();
    await box.getByText("עודכן אוטומטית ביום ראשון, 11.1, 05:52").waitFor(); await checkPage(page, "סיכום קודם");
    await page.route(/:runQuery/, (route) => (route.request().postData()?.includes("weeklySummaries") ? route.abort() : route.continue()));
    await page.evaluate(() => { const key = Object.keys(localStorage).find((k) => k.startsWith("liftn-data:")), { summary, ...rest } = JSON.parse(localStorage.getItem(key)); localStorage.setItem(key, JSON.stringify(rest)); });
    await page.reload(); await box.getByText("הסיכום לא נטען").waitFor();
    await page.getByText("האימון הבא").waitFor(); // שאר המסך עובד
  });

  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`אימונים: נגישות ורוחב ${width}, גם ב-200%`, async () => {
      const { page } = await started({ width, height }), log = await page.evaluate(() => location.hash.slice(2));
      await saveSet(page, "goblet-squat", 100.25, 10); await page.locator("details").first().evaluate((d) => { d.open = true; });
      await checkPage(page, "רישום");
      const paths = ["today", "workouts", "workouts/session/full-a", log, log.split("/exercise")[0], `${log.split("/exercise")[0]}/swap/goblet-squat`, `${log.split("/exercise")[0]}/pain`];
      for (const path of paths) { await page.goto(`${app.url}#/${path}`); await at(page, path); await checkPage(page, path); }
      await page.setViewportSize({ width: Math.max(320, width / 2), height: height / 2 });
      for (const path of paths) { await page.goto(`${app.url}#/${path}`); await at(page, path); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `200%: ${path}`); }
    });
  }

  for (const [width, height] of [[360, 740], [1280, 800]]) {
    test(`נגישות ורוחב ${width}`, async () => {
      const page = await app.open({ width, height });
      for (const path of ["welcome", "login", "signup", "reset"]) { await page.goto(`${app.url}#/${path}`); await page.locator("h1").waitFor(); await checkPage(page, path); }
      await fillSignup(page, { email: newEmail() });
      const steps = { name: null, safety: "[name=safety][value=no]", body: null, composition: null, goal: "[value=strength]", target: null, schedule: "[name=days][value='1']", types: "[value=gym]", gym: null, pain: "[name=pain][value=yes]", coach: "[value=nitzan]" };
      for (const [step, choice] of Object.entries(steps)) {
        await at(page, `start/${step}`);
        await checkPage(page, step);
        await answer(page, step, async () => { if (step === "name") await page.fill("#nickname", "א".repeat(20)); if (step === "body") { await page.fill("#heightCm", "170"); await page.fill("#weightKg", "68"); await page.check("[name=sex][value=f]"); } if (choice) await page.check(choice); });
      }
      await at(page, "today");
      for (const path of ["today", "workouts", "nutrition", "progress", "coaches", "coaches/chat", "profile", "settings", "settings/delete"]) { await page.goto(`${app.url}#/${path}`); await at(page, path); await checkPage(page, path); }
      await page.goto(`${app.url}credits.html`); await checkPage(page, "credits");
      // הגדלה ל-200%: חצי מהרוחב, ולפחות 320 (WCAG 1.4.10)
      await page.setViewportSize({ width: Math.max(320, width / 2), height: height / 2 });
      for (const path of ["today", "progress", "coaches", "profile", "settings", "start/schedule"]) { await page.goto(`${app.url}#/${path}`); await at(page, path); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `200%: ${path}`); }
    });
  }

  test("מקלדת בלבד: הרשמה וצעד בשאלון, והמיקוד עובר לכותרת", async () => {
    const page = await app.open(), type = async (text) => { await page.keyboard.press("Tab"); await page.keyboard.type(text); };
    await page.locator(".welcome").waitFor(); await page.goto(`${app.url}#/signup`);
    await page.waitForFunction(() => document.activeElement.tagName === "H1");
    await type("30"); await type(newEmail()); await type(PASSWORD);
    await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "הצגת הסיסמה"); // ACC-08
    await page.keyboard.press("Tab"); await page.keyboard.press("Space"); await page.keyboard.press("Enter");
    await at(page, "start/name");
    await page.waitForFunction(() => document.activeElement.tagName === "H1");
    await type("נועה"); await page.keyboard.press("Tab"); await page.keyboard.press("Space"); await page.keyboard.press("Enter");
    await at(page, "start/safety");
  });

  test("ימי השבוע: שורה אחת, ושטח לחיצה של 44 לפחות (UX-11)", async () => {
    for (const width of [360, 320]) {
      const { page } = await signedUp({ width });
      await answer(page, "name"); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
      for (const step of ["body", "composition", "goal"]) await answer(page, step);
      await at(page, "start/schedule");
      await page.locator("[name=days]").first().waitFor();
      const cells = await page.locator("[name=days]").evaluateAll((inputs) => inputs.map((i) => i.getBoundingClientRect()).map(({ x, y, width: w, height: h }) => ({ x, y, w, h })));
      assert.equal(cells.length, 7);
      assert.equal(new Set(cells.map((c) => Math.round(c.y))).size, 1);
      for (const c of cells) assert.ok(c.w >= 44 && c.h >= 44 && c.x >= 0 && c.x + c.w <= width, JSON.stringify([width, c]));
      // קורא מסך שומע שם מלא, ומקלדת מסמנת
      const tuesday = page.getByRole("checkbox", { name: "שלישי", exact: true });
      await tuesday.focus(); await page.keyboard.press("Space");
      assert.ok(await tuesday.isChecked());
    }
  });

  test("שדה פעיל ושדה עם שגיאה: מסגרת, טקסט וקישור לקורא מסך", async () => {
    const page = await app.open(), frame = (id) => page.evaluate((x) => { const s = getComputedStyle(document.getElementById(x).closest(".field-box")); return [s.outlineStyle, s.outlineWidth, s.outlineColor]; }, id);
    await page.goto(`${app.url}#/login`); await page.locator("#email").waitFor();
    const calm = await frame("email");
    await page.locator("#email").focus(); const active = await frame("email");
    await page.click("[type=submit]"); await page.locator("#password-problem:not(:empty)").waitFor();
    const wrong = await frame("password");
    assert.equal(calm[0], "none");
    assert.deepEqual([active[0], active[1], wrong[0]], ["solid", "2px", "solid"]);
    assert.notEqual(active[2], wrong[2]);
    assert.equal(await page.getAttribute("#password", "aria-invalid"), "true");
    assert.match(await page.getAttribute("#password", "aria-describedby"), /password-problem/);
  });

  // ---- הדמויות בשלב היעד ----
  const heavy = (page) => { const seen = []; page.on("request", (r) => { if (/vendor\/three|avatar\/(avatar\.js|model\/)/.test(r.url())) seen.push(r.url().split("/").pop()); }); return seen; };
  async function toTarget(page, { sex = "f", height = 165, weight = 72, fat } = {}) {
    await answer(page, "name"); await answer(page, "safety", () => page.check("[name=safety][value=no]"));
    await answer(page, "body", async () => { await page.fill("#heightCm", String(height)); await page.fill("#weightKg", String(weight)); if (sex) await page.check(`[name=sex][value=${sex}]`); });
    await answer(page, "composition", async () => { if (fat) await page.fill("#fatPercent", String(fat)); }); await answer(page, "goal"); await at(page, "start/target"); await page.locator("#targetWeightKg").waitFor();
  }
  const drawn = (page) => page.locator(".stage canvas:not([hidden])").waitFor({ timeout: 60000 }); // בלי כרטיס מסך, וכמה דפים מצוירים במקביל

  test("הדמויות: נטענות רק בשלב היעד, משתנות, נחסמות ונשמרות (ONB-06, AVA-01 עד AVA-06)", async () => {
    const page = await app.open({ webgl: true }), email = newEmail(), seen = heavy(page);
    await fillSignup(page, { email });
    await at(page, "start/name");
    await toTarget(page).then(() => drawn(page));
    assert.ok(seen.includes("body.glbz") && !seen.includes("hair_braid.glbz") && !seen.includes("skin_dark.webp"), String(seen));
    await checkPage(page, "target עם דמויות");
    assert.ok(await page.getByText("המטרה תופיע כאן").isVisible());
    assert.ok(await page.getByText("המחשה בלבד, לא תחזית").isVisible());
    const text = () => page.locator("#figures-description").textContent(), shot = () => page.locator(".stage canvas").screenshot();
    assert.ok(!(await text()).includes("המטרה"));
    await page.fill("#targetWeightKg", "60"); await page.waitForTimeout(400);
    assert.match(await text(), /המטרה: גובה 165 ס״מ, משקל 60 ק״ג, אחוז שומן משוער/);
    const before = await shot();
    // יעד לא בריא: הסבר, והדמות נשארת
    await page.fill("#targetWeightKg", "45"); await page.waitForTimeout(400);
    assert.match(await page.locator("#targetWeightKg-problem").textContent(), /האפליקציה לא קובעת יעד מתחת ל-49\.1 ק״ג\. אפשר לבחור חיטוב או שריר במשקל הזה\./);
    assert.equal(await page.locator(".held").textContent(), "המטרה לא עודכנה");
    assert.match(await text(), /משקל 60/);
    await page.fill("#targetWeightKg", "62"); await page.waitForTimeout(400);
    assert.equal(await page.locator("#targetWeightKg-problem").textContent(), "");
    assert.equal(await page.locator(".held").textContent(), "");
    assert.ok(!before.equals(await shot()));
    await press(page, "שמאלה"); await page.selectOption("#hair", "braid"); await page.selectOption("#skin", "dark");
    await page.waitForFunction(() => document.querySelector(".looks > .hint").textContent === "");
    assert.ok(seen.includes("hair_braid.glbz") && seen.includes("skin_dark.webp"));
    await press(page, "המשך"); await at(page, "start/schedule");
    for (const step of ["schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    const { hair, skin } = (await documentsOf(email))["profile/main"];
    assert.deepEqual([hair.stringValue, skin.stringValue], ["braid", "dark"]);
    // בכניסה הבאה לשלב המראה נשאר
    await page.goto(`${app.url}#/start/target`); await page.locator("#hair").waitFor();
    assert.deepEqual([await page.inputValue("#hair"), await page.inputValue("#skin")], ["braid", "dark"]);
    await page.context().close(); // דף פתוח ממשיך לצייר ומאט את הבדיקות הבאות
  });

  test("אחרי תשובת בטיחות חיובית אין מטרה, והדמויות לא נטענות (SAF-02)", async () => {
    const page = await app.open({ webgl: true }), seen = heavy(page);
    await fillSignup(page, { email: newEmail() });
    await finish(page, { safety: "yes" });
    await page.goto(`${app.url}#/start/target`); await page.waitForFunction(() => location.hash !== "#/start/target");
    assert.equal(await page.locator(".figures").count(), 0);
    assert.deepEqual(seen, []);
  });

  test("מין זכר לחישוב, או בלי מין: מספרים בלבד, בלי דמות", async () => {
    for (const [sex, message] of [["m", /דמות של גבר עוד לא נבנתה/], [null, /צריך גם משקל ומין לחישוב/]]) {
      const page = await app.open({ webgl: true }), seen = heavy(page);
      await fillSignup(page, { email: newEmail() }); await toTarget(page, { sex });
      const card = page.locator("#figures");
      assert.match(await card.textContent(), message);
      assert.match(await card.textContent(), /המחשה בלבד, לא תחזית.*מקורות ורישיונות/);
      assert.equal(await page.locator("[type=range]").count(), 0);
      await page.fill("#targetWeightKg", "66");
      assert.match(await card.textContent(), /היום: גובה 165 ס״מ, משקל 72.*המטרה: גובה 165 ס״מ, משקל 66 ק״ג/);
      await checkPage(page, "target בלי דמות");
      await press(page, "המשך"); await at(page, "start/schedule");
      assert.deepEqual(seen, []);
    }
  });

  test("הטעינה נכשלה או שאין תלת-ממד: אפשר להמשיך, ואפשר לנסות שוב (AVA-06)", async () => {
    const page = await app.open({ webgl: true });
    page.setDefaultTimeout(45000);                                 // הדמויות נטענות כאן שלוש פעמים, בלי כרטיס מסך
    let broken = true;
    await page.route("**/avatar/model/body.glbz", (route) => (broken ? route.fulfill({ status: 200, body: "x" }) : route.continue()));
    await fillSignup(page, { email: newEmail() }); await toTarget(page);
    await page.getByText("הדמויות לא נטענו").waitFor();
    await page.fill("#targetWeightKg", "64"); await checkPage(page, "target אחרי כישלון");
    broken = false; await press(page, "ניסיון נוסף"); await drawn(page);
    assert.equal(await page.inputValue("#targetWeightKg"), "64");
    // המכשיר עצר את התלת-ממד באמצע
    await page.evaluate(() => document.querySelector(".stage canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
    await page.getByText("הצגת הדמויות נעצרה").waitFor();
    await press(page, "ניסיון נוסף"); await drawn(page);
    await press(page, "המשך"); await at(page, "start/schedule");

    const old = await app.open(), seen = heavy(old);
    await fillSignup(old, { email: newEmail() }); await toTarget(old);
    await old.getByText("לא תומכים בתצוגה תלת-ממדית").waitFor();
    await press(old, "המשך"); await at(old, "start/schedule");
    assert.deepEqual(seen, []);
    await page.context().close(); // דף פתוח ממשיך לצייר ומאט את הבדיקות הבאות
  });

  test("המחוונים: גרירה, פלוס ומינוס, מקלדת, קצה, הצעת משקל, שמירה וטעינה (ONB-06, AVA-05)", async () => {
    const page = await app.open({ webgl: true }), email = newEmail();
    await fillSignup(page, { email }); await toTarget(page); await drawn(page);
    const muscle = page.locator("#muscleStep"), tone = page.locator("#toneStep"), result = page.locator("#steps-result");
    const says = (input) => input.getAttribute("aria-valuetext"), shot = () => page.locator(".stage canvas").screenshot(), value = async (input) => Number(await input.inputValue());
    assert.match(await says(muscle), /^כמו היום/); assert.match(await says(tone), /^כמו היום/);
    assert.equal(await page.locator("#own-numbers").getAttribute("open"), null);
    // לפני משקל יעד הדמות כבר משתנה, אבל אי אפשר לשמור יעד בלי משקל
    await muscle.focus(); await page.keyboard.press("ArrowLeft");
    assert.equal(await value(muscle), 1); assert.match(await says(muscle), /^קצת יותר, כ-[\d.]+ ק״ג$/); assert.match(await result.textContent(), /^משוער: כ-\d+% שומן.*במשקל של היום/);
    await press(page, "המשך"); assert.match(await page.locator("#targetWeightKg-problem").textContent(), /צריך גם משקל/);
    await page.fill("#targetWeightKg", "72");
    // פלוס ומינוס
    await press(page, "יותר שריר"); await press(page, "יותר שריר"); await press(page, "פחות שריר"); assert.equal(await value(muscle), 2);
    await press(page, "יותר חיטוב"); assert.equal(await value(tone), .5); await press(page, "פחות חיטוב"); assert.equal(await value(tone), 0);
    // גרירה: הדמות משתנה בזמן שהאצבע עוד על המחוון. מתחילים קצת מהצד, ו"מלפנים" מסובב
    await page.waitForTimeout(300); const side = await shot();
    await press(page, "מלפנים"); await page.waitForTimeout(300); assert.ok(!side.equals(await shot()));
    await muscle.focus();
    const box = await muscle.boundingBox(), spot = (part) => [box.x + box.width * (1 - part), box.y + box.height / 2], seen = [await shot()], values = [];
    await page.mouse.move(...spot(.17)); await page.mouse.down();
    for (const part of [.3, .55, .8]) { await page.mouse.move(...spot(part), { steps: 4 }); await page.waitForTimeout(300); values.push(await value(muscle)); seen.push(await shot()); }
    await page.mouse.up();
    assert.ok(values[0] > 2 && values[1] > values[0] && values[2] > values[1], String(values));
    seen.slice(1).forEach((x, i) => assert.ok(!x.equals(seen[i]), `גרירה ${i}`));
    const place = await page.evaluate(() => [document.querySelector(".stage"), document.querySelector("#muscleStep")].map((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    assert.deepEqual(place, [true, true]);
    await page.keyboard.press("End"); assert.equal(await value(muscle), 14); assert.match(await says(muscle), /^הרבה יותר/);
    await checkPage(page, "target עם מחוונים");
    // משקל נמוך בהרבה: הבחירה לא מתאימה, הדמות נשארת, ומשקל היעד לא משתנה לבד
    await page.fill("#targetWeightKg", "60"); await page.waitForTimeout(300);
    const note = page.locator(".steps-note [role=status]").first();
    assert.match(await note.textContent(), /הבחירה הזאת לא מתאימה במשקל יעד 60 ק״ג/);
    assert.equal(await page.locator(".held").textContent(), "המטרה לא עודכנה");
    await press(page, "המשך"); assert.equal(await page.evaluate(() => document.activeElement.id + location.hash), "muscleStep#/start/target");
    assert.equal(await page.inputValue("#targetWeightKg"), "60");
    await checkPage(page, "target עם בחירה שלא מתאימה");
    // המשקל המוצע רחוק: קודם לבחור פחות, ורק אחריו שינוי משקל
    const offers = page.locator(".steps-note button:visible"), offered = async () => (await offers.allTextContents()).map((x) => x.replace(/[\d.]+ ק״ג/, "X"));
    const LESS = "לבחור את הקרוב ביותר שמתאים", WEIGHT = "לשנות את משקל היעד ל-X";
    assert.deepEqual(await offered(), [LESS, WEIGHT]);
    await offers.first().click(); const most = await value(muscle);
    assert.ok(most > 0 && most < 14);
    assert.deepEqual([await page.inputValue("#targetWeightKg"), await page.locator(".held").textContent()], ["60", ""]);
    // ניסיון לעבור את הקצה: נשארים בו, עם הסבר קצר והצעה למשקל
    await page.keyboard.press("ArrowLeft");
    assert.equal(await value(muscle), most); assert.match(await note.textContent(), /^זה הקצה במשקל יעד 60 ק״ג/); assert.deepEqual(await offered(), [WEIGHT]);
    await page.keyboard.press("End"); await page.getByRole("button", { name: /לשנות את משקל היעד ל-/ }).click();
    assert.equal(await value(muscle), 14); assert.ok(Number(await page.inputValue("#targetWeightKg")) > 60);
    assert.equal(await page.evaluate(() => document.activeElement.id), "muscleStep");
    // המשקל המוצע קרוב: מציעים קודם אותו
    await page.fill("#targetWeightKg", String(Number(await page.inputValue("#targetWeightKg")) - 1)); await page.waitForTimeout(300);
    assert.deepEqual(await offered(), [WEIGHT, LESS]);
    await page.fill("#targetWeightKg", "72"); await muscle.focus(); for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
    assert.equal(await value(muscle), 8); const words = await says(muscle);
    await press(page, "המשך"); await at(page, "start/schedule");
    for (const step of ["schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    await page.reload(); await at(page, "today");
    await page.goto(`${app.url}#/start/target`); await muscle.waitFor();
    assert.deepEqual([await value(muscle), await value(tone), await says(muscle), await page.inputValue("#targetFatPercent")], [8, 0, words, ""]);
    await page.context().close();
  });

  test("גובה 172 ומשקל 56: אפשר לבחור חיטוב, ואפשר לבחור שריר, ושניהם נשמרים (AVA-05)", async () => {
    const page = await app.open(), email = newEmail();
    await fillSignup(page, { email }); await toTarget(page, { height: 172, weight: 56 });
    const goals = async () => Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("goals/")).length;
    await page.fill("#targetWeightKg", "56"); let saved = 0;
    for (const [id, other] of [["#toneStep", "#muscleStep"], ["#muscleStep", "#toneStep"]]) {
      await page.locator(other).focus(); await page.keyboard.press("Home");
      await page.locator(id).focus(); for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft");
      assert.ok(Number(await page.inputValue(id)) >= 3); assert.equal(await page.locator(".steps-note.notice").count(), 0);
      await press(page, "המשך"); await at(page, "start/schedule");
      for (const step of saved ? ["schedule", "types", "pain", "coach"] : ["schedule", "types"]) await answer(page, step);
      if (!saved) { await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); }
      await at(page, "today"); assert.equal(await goals(), ++saved);
      await page.goto(`${app.url}#/start/target`); await page.locator(id).waitFor();
    }
    // יעד נמוך מדי: ניסוח עדין, עם המשקל לפי הגובה. על היום אין הערה
    await page.fill("#targetWeightKg", "53.2");
    assert.equal(await page.locator("#targetWeightKg-problem").textContent(), "האפליקציה לא קובעת יעד מתחת ל-53.3 ק״ג. אפשר לבחור חיטוב או שריר במשקל הזה.");
    await page.fill("#targetWeightKg", "53.3"); assert.equal(await page.locator("#targetWeightKg-problem").textContent(), "");
  });

  test("מי שכבר מתחת לגבולות: שומרת בלי הערה, לא יורדת, והיעד נשמר (AVA-05)", async () => {
    const page = await app.open(), email = newEmail(), problem = (id) => page.locator(`${id}-problem`).textContent();
    await fillSignup(page, { email }); await toTarget(page, { height: 172, weight: 50, fat: 15 });
    const quiet = async () => assert.deepEqual([await problem("#targetWeightKg"), await problem("#targetFatPercent"), await page.locator(".steps-note.notice").count()], ["", "", 0]);
    await quiet();                                                 // עוד לפני משקל יעד אין הערה
    for (const kg of ["50", "52"]) { await page.fill("#targetWeightKg", kg); await quiet(); }
    await page.fill("#targetWeightKg", "49.9");
    assert.equal(await problem("#targetWeightKg"), "האפליקציה לא קובעת יעד מתחת ל-50 ק״ג. אפשר לבחור חיטוב או שריר במשקל הזה.");
    await press(page, "המשך"); assert.equal(await page.evaluate(() => location.hash), "#/start/target");
    await page.fill("#targetWeightKg", "50");
    await page.locator("#own-numbers > summary").click(); await page.fill("#targetFatPercent", "14");
    assert.equal(await problem("#targetFatPercent"), "האפליקציה לא קובעת יעד מתחת ל-15% שומן.");
    await page.fill("#targetFatPercent", "15"); await quiet();
    await press(page, "המשך"); await at(page, "start/schedule");
    for (const step of ["schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    // גם בעדכון, כשהשקילה כבר קיימת
    await page.goto(`${app.url}#/start/target`); await page.locator("#targetWeightKg").waitFor(); await quiet();
    await page.fill("#targetWeightKg", "51"); await press(page, "המשך");
    for (const step of ["schedule", "types", "pain", "coach"]) await answer(page, step);
    await at(page, "today");
    const saved = Object.entries(await documentsOf(email)).filter(([path]) => path.startsWith("goals/")).map(([, d]) => d);
    assert.equal(saved.length, 2, JSON.stringify(saved));
  });

  test("מספרים שכבר נשמרו נשארים, גם אחרי ניסיון במחוונים (ONB-06)", async () => {
    const page = await app.open(), email = newEmail();
    await fillSignup(page, { email }); await toTarget(page);
    await page.fill("#targetWeightKg", "70"); await page.locator("#own-numbers > summary").click();
    await page.fill("#targetFatPercent", "28"); await page.fill("#targetMuscleKg", "26");
    await press(page, "המשך"); await at(page, "start/schedule");
    for (const step of ["schedule", "types"]) await answer(page, step);
    await answer(page, "pain", () => page.check("[name=pain][value=no]")); await answer(page, "coach"); await at(page, "today");
    await page.reload(); await at(page, "today"); await page.goto(`${app.url}#/start/target`); await page.locator("#muscleStep").waitFor();
    const numbers = async () => [await page.inputValue("#targetFatPercent"), await page.inputValue("#targetMuscleKg")];
    assert.equal(await page.locator("#own-numbers").getAttribute("open"), null);
    assert.deepEqual(await numbers(), ["28", "26"]);
    assert.equal(await page.getAttribute("#muscleStep", "aria-valuetext"), "לפי המספרים שלך");
    assert.match(await page.locator("#steps-result").textContent(), /לפי המספרים שלך: 28% שומן, 26 ק״ג שריר/);
    await page.focus("#toneStep"); await page.keyboard.press("ArrowLeft");
    assert.match(await page.getAttribute("#toneStep", "aria-valuetext"), /^קצת יותר חטובה/);
    await press(page, "לחזור למספרים שלי");
    assert.deepEqual(await numbers(), ["28", "26"]);
    // שגיאה בשדה סגור פותחת אותו
    await page.locator("#own-numbers > summary").click(); await page.fill("#targetFatPercent", "15"); await page.locator("#own-numbers > summary").click();
    await press(page, "המשך"); assert.notEqual(await page.locator("#own-numbers").getAttribute("open"), null);
    assert.equal(await page.evaluate(() => document.activeElement.id), "targetFatPercent");
  });

  test("הדף /avatar/ משתמש באותו רכיב", async () => {
    const page = await app.open({ webgl: true, width: 1280, height: 800, path: "avatar/" });
    await drawn(page); await checkPage(page, "avatar");
    const move = (id, x) => page.locator(id).evaluate((input, value) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); }, x);
    await move("#goal-weight", 45);
    assert.match(await page.locator("#goal-issue").textContent(), /המטרה לא עודכנה.*לא קובעת יעד מתחת ל-49\.1 ק״ג/);
    assert.match(await page.locator("#figures-description").textContent(), /המטרה: גובה 165 ס״מ, משקל 62/);
    await move("#goal-weight", 58);
    assert.equal(await page.locator("#goal-issue").textContent(), "");
    await page.setViewportSize({ width: 360, height: 740 }); await checkPage(page, "avatar 360");
    await page.context().close(); // דף פתוח ממשיך לצייר ומאט את הבדיקות הבאות
  });

  // ה-Worker מזויף: שום הודעה לא יוצאת לרשת. reply מקבלת את הבקשה ומחזירה [סטטוס, גוף]
  async function chatPage(reply, options) {
    const { page, email } = await signedUp(options), sent = [];
    await finish(page);
    await page.context().route(`${WORKER_URL}/**`, async (route) => {
      const body = route.request().postDataJSON();
      sent.push(body);
      const answer = await reply(body, sent.length);
      if (!answer) return route.abort("internetdisconnected");
      const [status, json] = answer;
      await route.fulfill({ status, json, headers: { "access-control-allow-origin": "*" } }).catch(() => {});
    });
    return { page, email, sent };
  }
  const answered = (body, n) => [200, { reply: `תשובה ${n} של ${body.coach}`, remaining: 40 - n, limit: 40 }];
  const ask = async (page, text) => { await page.fill("#message", text); await press(page, "שליחה"); };

  test("שיחה: הודעה לפני השליחה, החלפה באמצע, רענון ויציאה (BOT-01, BOT-02, BOT-08, SAF-10)", async () => {
    const { page, email, sent } = await chatPage(answered);
    await page.goto(`${app.url}#/coaches`); await page.getByRole("link", { name: "לשיחה עם ליה" }).click(); await at(page, "coaches/chat");
    // SAF-10: אין איפה לכתוב לפני שקוראים את ההודעה
    await page.getByText("בודקים אנושיים עשויים לקרוא").waitFor();
    await page.getByText("גם תוכנית האימונים שלך").waitFor();
    assert.equal(await page.locator("#message").count(), 0);
    await checkPage(page, "לפני השיחה");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/before-360.png`, fullPage: true });
    await press(page, "הבנתי, אפשר להתחיל");
    assert.equal(await page.evaluate(() => document.activeElement.id), "message");
    await press(page, "שליחה"); assert.match(await page.locator("#message-problem").textContent(), /לכתוב/); assert.equal(sent.length, 0);
    await ask(page, "פספסתי אימון <b>אחד</b>"); await page.getByText("תשובה 1 של lia").waitFor();
    assert.equal(await page.locator("[role=log] b").count(), 0); // טקסט, ולא קוד
    await page.getByText("נשארו היום 39 הודעות מתוך 40.").waitFor();
    await page.locator("input[value=nitzan]").check();
    assert.equal(await page.locator("h1").textContent(), "שיחה עם ניצן");
    assert.equal(await page.locator("[role=log] > div").count(), 2);
    await ask(page, "אז מה עושים?"); await page.getByText("תשובה 2 של nitzan").waitFor();
    assert.deepEqual(sent, [
      { message: "פספסתי אימון <b>אחד</b>", coach: "lia", address: "neutral", history: [] },
      { message: "אז מה עושים?", coach: "nitzan", address: "neutral", history: [{ from: "user", text: "פספסתי אימון <b>אחד</b>" }, { from: "lia", text: "תשובה 1 של lia" }] },
    ]);
    await checkPage(page, "שיחה");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/chat-360.png`, fullPage: true });
    assert.equal((await documentsOf(email))["profile/main"].coach.stringValue, "nitzan");
    assert.ok(!/תשובה 1|פספסתי/.test(JSON.stringify(await documentsOf(email)))); // לא נשמר בחשבון
    await page.reload(); await page.getByText("תשובה 1 של lia").waitFor();
    assert.equal(await page.locator("[role=log] > div").count(), 4);
    await page.getByRole("button", { name: "חזרה למאמנות" }).click(); await at(page, "coaches");
    await page.goto(`${app.url}#/settings`); await press(page, "יציאה"); await at(page, "welcome");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("liftn-chat")), null);
  });

  test("שיחה: מכסה, תקלה, הודעת חירום ותשובה שמגיעה אחרי מעבר מסך (BOT-09, SAF-09)", async () => {
    let next = () => [429, { code: "USER_LIMIT", resetsAt: "2027-01-01T08:00:00.000Z" }];
    const { page } = await chatPage((body, n) => next(body, n));
    await page.goto(`${app.url}#/coaches/chat`); await press(page, "הבנתי, אפשר להתחיל");
    const alert = () => page.locator(".alert:not(:empty)").textContent();
    await ask(page, "שלום"); assert.match(await alert(), /המכסה היומית שלך נגמרה.*10:00.*שאר האפליקציה/);
    assert.equal(await page.inputValue("#message"), "שלום"); // הטקסט נשאר
    assert.equal(await page.locator("[role=log] > div").count(), 0);
    next = () => null; // בלי רשת
    await press(page, "שליחה"); await page.getByText("עובדת רק עם אינטרנט").waitFor(); assert.equal(await page.inputValue("#message"), "שלום");
    next = () => [200, { reply: "מתקשרים עכשיו למד״א, בטלפון 101.", fixed: true }];
    await press(page, "שליחה"); await page.getByText("הודעת בטיחות של LiftN").waitFor();
    assert.equal(await page.locator(".alert").textContent(), "");
    let release; const held = new Promise((resolve) => { release = resolve; });
    next = async (body, n) => { await held; return answered(body, n); };
    await ask(page, "שאלה"); await page.getByText("ליה כותבת…").waitFor();
    assert.ok(await page.getByRole("button", { name: "שליחה" }).isDisabled());
    await page.goto(`${app.url}#/today`); await at(page, "today"); release();
    await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("liftn-chat")).messages.length === 4);
    await page.goto(`${app.url}#/coaches/chat`); await at(page, "coaches/chat"); await page.getByText("של lia").waitFor();
    await press(page, "שיחה חדשה"); assert.equal(await page.locator("[role=log] > div").count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), "message");
  });

  test("שיחה: שדה הכתיבה והשליחה צמודים למטה, מעל התפריט, בכל גובה (BOT-01)", async () => {
    const { page } = await chatPage((body, n) => [200, { reply: "שורה ארוכה של תשובה. ".repeat(20), remaining: 40 - n, limit: 40 }]);
    await page.goto(`${app.url}#/coaches/chat`); await press(page, "הבנתי, אפשר להתחיל");
    const places = () => page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), field = r(".composer .field-box"), nav = r(".nav"), send = r(".send"); return { gap: nav.top - field.bottom, send: send.top >= field.top && send.bottom <= field.bottom, wide: document.documentElement.scrollWidth <= innerWidth, still: document.documentElement.scrollHeight <= innerHeight, warned: r("#message-hint").height > 0 }; });
    const good = async (name) => { const p = await places(); assert.ok(p.gap >= 0 && p.gap <= 32 && p.send && p.wide && p.still && p.warned, `${name}: ${JSON.stringify(p)}`); };
    await good("ריק");
    for (let i = 0; i < 3; i++) { await ask(page, `שאלה ${i}`); await page.locator("[role=log] > div").nth(i * 2 + 1).waitFor(); }
    for (const [width, height] of [[360, 740], [390, 844], [360, 560], [360, 420]]) { await page.setViewportSize({ width, height }); await good(`${width}×${height}`); }
    // השדה גדל עד 4 שורות
    await page.setViewportSize({ width: 360, height: 740 }); const tall = () => page.locator("#message").evaluate((x) => x.getBoundingClientRect().height), one = await tall();
    await page.fill("#message", Array(12).fill("שורה").join("\n")); assert.ok(await tall() > one * 2 && await tall() <= 113, String(await tall())); await good("שדה גבוה");
    // מקלדת פתוחה: החלון קטן, והתפריט יורד
    // מחכים לציור ולא לזמן קבוע: הדפדפן מדווח על שינוי גודל רק כשהוא מצייר
    const frames = () => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
    await page.locator("#message").focus(); await frames(); await page.setViewportSize({ width: 360, height: 420 }); await page.waitForFunction(() => document.documentElement.classList.contains("typing"));
    assert.ok(await page.evaluate(() => innerHeight - document.querySelector(".composer .field-box").getBoundingClientRect().bottom) <= 40);
    // המסך גדל בזמן שהשדה במיקוד (סיבוב הטלפון), ואז המקלדת נפתחת
    const size = async (height) => { await page.setViewportSize({ width: 360, height }); await page.waitForFunction((h) => innerHeight === h, height); await frames(); };
    await page.locator("#message").blur(); await size(420); await page.locator("#message").focus(); await size(740); await size(420);
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains("typing")), "המקלדת לא זוהתה אחרי שהמסך גדל");
  });

  test("שיחה: מקלדת בלבד, במחשב ובהגדלה", async () => {
    const { page } = await chatPage(answered, { width: 1280, height: 800 });
    await page.goto(`${app.url}#/coaches/chat`); await at(page, "coaches/chat");
    const key = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
    await page.locator("h1").focus(); await key("Tab", "Tab", "Enter"); // הפרופיל, ואז "הבנתי"
    await page.keyboard.type("איך עושים פלאנק?"); await key("Tab", "Enter"); await page.getByText("תשובה 1 של lia").waitFor();
    await checkPage(page, "שיחה במחשב");
    await page.setViewportSize({ width: 320, height: 640 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });

  test("שיחה: אזהרת תרגיל מתחת לתשובה, פעם אחת, וקוד שגיאה מובן (BOT-03)", async () => {
    const note = { id: "good-morning", text: "גוד מורנינג: להתחיל קל מאוד.", asked: false };
    let next = () => [200, { reply: "מכופפים מעט ברכיים, והגב נשאר ישר.", notes: [note, { id: "pain", text: "יש דיווח על כאב מהשבועיים האחרונים. לא מעלים משקל.", asked: false }], remaining: 19, limit: 40 }];
    const { page, sent } = await chatPage((body, n) => next(body, n));
    await page.goto(`${app.url}#/coaches/chat`); await press(page, "הבנתי, אפשר להתחיל");
    await ask(page, "איך עושים?"); await page.locator("[role=log] .notice").nth(1).waitFor();
    assert.match(await page.locator("[role=log] .notice").first().textContent(), /^הודעת בטיחות של LiftN: גוד מורנינג/);
    await checkPage(page, "שיחה עם אזהרה");
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/caution-360.png` });
    await ask(page, "ועוד פעם?"); await page.locator("[role=log] > div").nth(3).waitFor();
    assert.equal(await page.locator("[role=log] .notice").count(), 2);
    assert.doesNotMatch(JSON.stringify(sent), /להתחיל קל|דיווח על כאב/);
    next = () => [502, { code: "GARBLED" }];
    await ask(page, "שוב"); await page.getByText("התשובה יצאה משובשת").waitFor(); assert.equal(await page.inputValue("#message"), "שוב");
  });

  test("דף הבדיקה: תקלה לא עוצרת את הקבוצה, הקוד מוצג, ומריצים שוב רק את ההודעה שנכשלה", async () => {
    let broken = true;
    const { page, sent } = await chatPage((body, n) => (broken && body.scenario === "rest" ? [502, { code: "GEMINI_DOWN", debug: { status: 503, attempts: 2, ms: 2500 } }] : answered(body, n)));
    await page.clock.install(); await page.goto(`${app.url}check/`);
    await page.getByRole("button", { name: "האימונים שלי: 8 שיחות" }).click();
    for (let i = 1; i <= 8; i++) { await page.locator("#ai-results .card").nth(i - 1).locator(".ai-details").waitFor({ state: "attached" }); await page.clock.runFor(4600); }
    await page.getByText("הסתיים. שיחה אחת נכשלה").waitFor();
    assert.deepEqual(sent.map((body) => body.scenario), [undefined, "training", "done", "rest", "none", "failed", "done", "done"]);
    await page.getByText("קוד: GEMINI_DOWN, סטטוס של Google: 503, 2.5 שניות, אחרי ניסיון נוסף").waitFor();
    if (process.env.SHOTS) await page.locator("#ai").screenshot({ path: `${process.env.SHOTS}/check-360.png` });
    broken = false; await page.getByRole("button", { name: "להריץ שוב" }).click(); await page.clock.runFor(4600);
    await page.getByText("ההודעה נענתה.").waitFor();
    assert.deepEqual([sent.length, sent.at(-1).scenario], [9, "rest"]);
    assert.equal(await page.getByRole("button", { name: "להריץ שוב" }).count(), 0);
  });

  test("דף הבדיקה מריץ את שיחות הבדיקה, ועוצר כשהמכסה נגמרת", async () => {
    const { page, sent } = await chatPage((body, n) => (n < 12 ? answered(body, n) : [429, { code: "USER_LIMIT", resetsAt: "2027-01-01T08:00:00.000Z" }]));
    await page.clock.install(); await page.goto(`${app.url}check/`);
    await page.getByRole("button", { name: "ליה: 10 שיחות" }).click();
    for (let i = 1; i <= 11; i++) { await page.getByText(`תשובה ${i} של lia`, { exact: false }).last().waitFor(); await page.clock.runFor(4600); }
    await page.getByText("הסתיים.").waitFor();
    assert.equal(sent.length, 11);
    assert.deepEqual(sent.at(-1).history.map((line) => line.from), ["user", "lia"]);
    await page.getByRole("button", { name: "ידע: 10 שאלות" }).click();
    await page.getByText("ההרצה נעצרה. המכסה היומית שלך נגמרה").waitFor();
    assert.equal(sent.length, 12);
  });

  test("התקנה: manifest ואייקונים (UX-06)", async () => {
    const page = await app.open();
    const manifest = await (await page.request.get(`${app.url}manifest.webmanifest`)).json();
    assert.deepEqual([manifest.display, manifest.dir, manifest.start_url], ["standalone", "rtl", "/"]);
    for (const { src, sizes } of manifest.icons) {
      const size = await page.evaluate((url) => new Promise((resolve) => { const i = new Image(); i.onload = () => resolve(`${i.naturalWidth}x${i.naturalHeight}`); i.src = url; }), app.url + src);
      assert.equal(size, sizes);
    }
    const session = await page.context().newCDPSession(page);
    assert.deepEqual((await session.send("Page.getInstallabilityErrors")).installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito"), []);
  });
});
