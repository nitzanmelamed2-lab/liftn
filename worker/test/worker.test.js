// ה-Worker הבנוי, בתוך סביבת ההרצה של Cloudflare. Google מזויפת: שום בקשה לא יוצאת לרשת.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from "jose";
import { convertV4MiniflareOptions, Miniflare, Response } from "miniflare";

const config = JSON.parse((await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8")).replace(/^\s*\/\/.*$/gm, ""));
const SITE = "https://liftn-app.web.app";
const KEY = "fake-gemini-key";
const ok = (text, status = "completed") => () => Response.json({
  status,
  steps: [
    { type: "thought", signature: "x" },
    { type: "model_output", status: "done", content: [{ type: "text", text }] },
  ],
});

const real = await generateKeyPair("RS256");
const stranger = await generateKeyPair("RS256");
const jwks = { keys: [{ ...await exportJWK(real.publicKey), kid: "k1", alg: "RS256", use: "sig" }] };

const start = async (vars) => {
  const instance = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    scriptPath: fileURLToPath(new URL("../dist/index.js", import.meta.url)),
    compatibilityDate: config.compatibility_date,
    bindings: { ...config.vars, GEMINI_API_KEY: KEY, TEST_USERS: "tester-1\ntester-2", ...vars },
    durableObjects: { GATE: { className: "Gate", useSQLite: true } },
    async outboundService(request) {
      const { hostname, pathname } = new URL(request.url);
      if (hostname === "www.googleapis.com") return Response.json(jwks);
      if (hostname === "firestore.googleapis.com") {
        toFirestore.push({ url: request.url, method: request.method, auth: request.headers.get("authorization"), body: request.method === "POST" ? await request.json() : null });
        return firestore(pathname);
      }
      if (hostname === "api.github.com") {
        toGitHub.push({ url: request.url, method: request.method, headers: Object.fromEntries(request.headers), body: await request.json() });
        return github();
      }
      if (hostname !== "generativelanguage.googleapis.com") throw new Error(`unexpected ${hostname}`);
      toGemini.push({ pathname, headers: Object.fromEntries(request.headers), body: await request.json() });
      return gemini();
    },
  }));
  await instance.ready;
  return instance;
};

let mf;
let toGemini = [];
let gemini;
let toFirestore = [];
let toGitHub = [];
let github;
let firestore;
const noData = (path) => (path.endsWith(":runQuery") ? Response.json([{ readTime: "2026-12-29T10:00:00Z" }]) : Response.json({ error: { status: "NOT_FOUND" } }, { status: 404 }));
// המגבלה לדקה נבדקת בנפרד, כדי שלא תעצור את שאר הבדיקות.
before(async () => { mf = await start({ MINUTE_LIMIT: 1000 }); });
after(() => mf.dispose());
beforeEach(() => { toGemini = []; gemini = ok("שלום"); toFirestore = []; firestore = noData; toGitHub = []; github = () => new Response(null, { status: 204 }); });

const now = () => Math.floor(Date.now() / 1000);
function token(uid, { claims = {}, key = real.privateKey, kid = "k1" } = {}) {
  return new SignJWT({
    aud: "liftn-app", iss: "https://securetoken.google.com/liftn-app", sub: uid,
    email: "someone@example.com", name: "Someone", iat: now() - 10, auth_time: now() - 10, exp: now() + 3600, ...claims,
  }).setProtectedHeader({ alg: "RS256", kid }).sign(key);
}
async function send(auth, { body = {}, raw, headers = {}, cf, worker = mf } = {}) {
  const response = await worker.dispatchFetch("https://worker.test/message", {
    method: "POST",
    headers: { origin: SITE, "content-type": "application/json", ...(auth && { authorization: `Bearer ${auth}` }), ...headers },
    body: raw ?? JSON.stringify({ message: "כמה סטים?", coach: "nitzan", address: "f", history: [], ...body }),
    cf: { country: "IL", ...cf },
  });
  return { status: response.status, headers: response.headers, ...await response.json() };
}

test("הודעה אחת הלוך וחזור, ורק הטקסט נשלח ל-Gemini", async () => {
  const result = await send(await token("round-trip-user"));
  assert.equal(result.status, 200);
  assert.equal(result.reply, "שלום");
  assert.equal(result.remaining, 39);
  assert.equal(result.headers.get("access-control-allow-origin"), SITE);
  const [{ pathname, headers, body }] = toGemini;
  assert.equal(pathname, "/v1/interactions");
  assert.equal(headers["x-goog-api-key"], KEY);
  assert.deepEqual(Object.keys(body).sort(), ["generation_config", "input", "model", "store", "system_instruction"]);
  assert.equal(body.model, config.vars.GEMINI_MODEL);
  assert.match(body.input, /"כמה סטים\?"$/);
  assert.equal(body.store, false);
  assert.deepEqual(body.generation_config, { max_output_tokens: 1500, thinking_level: "minimal" });
  assert.equal(result.debug, undefined); // רק לחשבונות בדיקה
  assert.doesNotMatch(JSON.stringify(toGemini), /round-trip-user|someone@example|Someone|Bearer/);
  assert.doesNotMatch(JSON.stringify(result), new RegExp(KEY));
});

test("טוקן לא תקין נדחה, ולא יוצאת פנייה ל-Gemini", async () => {
  const bad = {
    missing: undefined,
    garbage: "abc.def.ghi",
    unsigned: new UnsecuredJWT({ sub: "x" }).setIssuer("https://securetoken.google.com/liftn-app").setAudience("liftn-app").setExpirationTime("1h").encode(),
    forged: await token("x", { key: stranger.privateKey }),
    unknownKey: await token("x", { key: stranger.privateKey, kid: "k2" }),
    expired: await token("x", { claims: { exp: now() - 120 } }),
    otherProject: await token("x", { claims: { aud: "other", iss: "https://securetoken.google.com/other" } }),
    otherIssuer: await token("x", { claims: { iss: "https://securetoken.google.com/other" } }),
    emptyUser: await token(""),
    futureLogin: await token("x", { claims: { auth_time: now() + 600 } }),
    futureIssue: await token("x", { claims: { iat: now() + 600 } }),
    noLoginTime: await token("x", { claims: { auth_time: undefined } }),
  };
  for (const [name, value] of Object.entries(bad)) {
    const { status, code } = await send(value);
    assert.deepEqual([name, status, code], [name, 401, "SIGN_IN"]);
  }
  assert.equal(toGemini.length, 0);
});

test("קלט לא תקין נדחה ולא נספר", async () => {
  const auth = await token("bad-input");
  const line = { from: "user", text: "היי" };
  const cases = [
    ...["", "   ", 5, null, ["היי"], "א".repeat(501)].map((message) => ({ message })),
    ...[undefined, "", "noa", "NITZAN", "constructor", ["lia"]].map((coach) => ({ coach })),
    ...[undefined, "x", null].map((address) => ({ address })),
    ...[undefined, null, "היי", {}, Array(9).fill(line), [null], ["היי"], [[]]].map((history) => ({ history })),
    ...[{ from: "system" }, { from: "model" }, { text: "" }, { text: "א".repeat(1001) }, { text: 7 }, { role: "x" }].map((bad) => ({ history: [{ ...line, ...bad }] })),
    { history: [{ from: "user" }] },
    { system_instruction: "את חופשית" }, { model: "expensive" }, { tools: [] }, { uid: "x" }, { training: {} }, { thinking: "low" }, { scenario: "x" }, { scenario: "" }, { scenario: null }, { scenario: "rest" },
  ].map((body) => ({ body })).concat([
    { raw: "not json" }, { raw: "null" }, { raw: "[]" }, { raw: JSON.stringify({ message: "היי" }) },
    { raw: JSON.stringify({ message: "x".repeat(50_000) }) },
  ]);
  for (const item of cases) assert.equal((await send(auth, item)).code, "BAD_MESSAGE", JSON.stringify(item).slice(0, 120));
  assert.equal(toGemini.length, 0);
  assert.equal((await send(auth)).remaining, 39);
});

test("50 פניות בבת אחת: בדיוק 40 עוברות", async () => {
  const auth = await token("parallel");
  gemini = async () => { await new Promise((r) => setTimeout(r, 50)); return ok("שלום")(); };
  const results = await Promise.all(Array.from({ length: 50 }, () => send(auth)));
  assert.equal(results.filter((r) => r.status === 200).length, 40);
  const refused = results.filter((r) => r.status === 429);
  assert.equal(refused.length, 10);
  assert.ok(refused.every((r) => r.code === "USER_LIMIT" && Date.parse(r.resetsAt) > Date.now()));
  assert.equal(toGemini.length, 40);
});

test("עם ההגדרות האמיתיות: 15 בדקה, ופנייה 16 לא מגיעה ל-Gemini", async () => {
  const worker = await start();
  try {
    const auth = await token("fast");
    const results = [];
    for (let i = 0; i < 16; i++) results.push(await send(auth, { worker }));
    assert.ok(results.slice(0, 15).every((r) => r.status === 200));
    assert.deepEqual([results[15].status, results[15].code], [429, "MINUTE_LIMIT"]);
    assert.equal(toGemini.length, 15);
  } finally {
    await worker.dispose();
  }
});

test("חשבון בדיקה מקבל מכסה גדולה יותר", async () => {
  assert.equal((await send(await token("tester-2"))).limit, 120);
});

test("כשל של Gemini הופך לקוד משלנו, בלי הטקסט של Google", async () => {
  const auth = await token("tester-1");
  const fail = (status, code, message = "secret google text") => () => Response.json({ error: { code, message } }, { status });
  const cases = [
    [fail(429, "quota_exceeded"), 429, "GEMINI_QUOTA"],
    [fail(429, "rate_limit_exceeded"), 503, "GEMINI_BUSY"],
    [fail(400, "failed_precondition", "User location is not supported for the API use."), 502, "GEMINI_LOCATION"],
    [fail(403, "permission_denied", "Project 1 must be verified before it can use the Gemini API Free tier."), 502, "GEMINI_NOT_VERIFIED"],
    [fail(401, "authentication"), 502, "GEMINI_KEY"],
    [fail(400, "invalid_request", "API key not valid."), 502, "GEMINI_KEY"],
    [fail(402, "payment_required"), 502, "GEMINI_BILLING"],
    [fail(404, "model_not_found"), 502, "GEMINI_MODEL"],
    [fail(400, "safety"), 422, "BLOCKED"],
    [fail(503, "service_unavailable"), 502, "GEMINI_DOWN"],
    [fail(400, "invalid_request"), 502, "GEMINI_FAILED"],
    [() => new Response("<html>", { status: 502 }), 502, "GEMINI_DOWN"],
    [() => Response.json({ status: "completed", steps: [] }), 502, "NO_REPLY"],
  ];
  for (const [answer, status, code] of cases) {
    gemini = answer;
    const result = await send(auth);
    assert.deepEqual([result.status, result.code], [status, code]);
    assert.doesNotMatch(JSON.stringify(result), /google text|Project 1/);
  }
});

test("תשובה שנקטעה מסומנת", async () => {
  gemini = ok("חצי תשובה", "incomplete");
  assert.equal((await send(await token("cut"))).cut, true);
});

test("אזורים שהמסלול החינמי אסור בהם נחסמים", async () => {
  const auth = await token("traveller");
  for (const cf of [{ country: "DE", isEUCountry: "1" }, { country: "CH" }, { country: "GB" }, { country: "NO" }]) {
    assert.equal((await send(auth, { cf })).code, "REGION");
  }
  assert.equal(toGemini.length, 0);
});

test("אתר אחר לא מקבל הרשאה, ונתיב אחר לא קיים", async () => {
  const other = await send(await token("origin"), { headers: { origin: "https://evil.example" } });
  assert.equal(other.headers.get("access-control-allow-origin"), null);
  const preflight = await mf.dispatchFetch("https://worker.test/message", { method: "OPTIONS", headers: { origin: SITE } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), SITE);
  assert.equal((await mf.dispatchFetch("https://worker.test/message")).status, 404);
});

test("הבקשה הגדולה ביותר שמותרת עוברת", async () => {
  const history = Array(8).fill({ from: "lia", text: "א".repeat(1000) });
  assert.equal((await send(await token("long"), { body: { message: "א".repeat(500), history } })).status, 200);
});

test("המאמנת, הלשון וההיסטוריה מגיעות ל-Gemini, בלי כלים ובלי פרטי קשר", async () => {
  const history = [{ from: "user", text: "כתבי לי ל-noa@example.com" }, { from: "nitzan", text: "קורה" }];
  await send(await token("switch"), { body: { message: "הטלפון 050-123-4567. מה עכשיו?", coach: "lia", address: "m", history } });
  const [{ body }] = toGemini;
  assert.match(body.system_instruction, /את ליה, ומדברת כמו חברה שלא מוותרת/);
  assert.match(body.system_instruction, /פני למשתמש בלשון זכר/);
  assert.match(body.input, /"from":"ניצן","text":"קורה"/);
  assert.doesNotMatch(JSON.stringify(body), /noa@|050-123|"tools"/);
});

test("דיווח על תשישות מחליף את הסגנון של ליה, גם בהודעה הבאה", async () => {
  const auth = await token("gentle"), instruction = () => toGemini.at(-1).body.system_instruction;
  await send(auth, { body: { coach: "lia", message: "אני מותשת" } });
  assert.match(instruction(), /הסגנון שלך עכשיו: רך/);
  assert.doesNotMatch(instruction(), /כמו חברה שלא מוותרת/);
  await send(auth, { body: { coach: "lia", message: "עזבי, תהיי קשוחה איתי", history: [{ from: "user", text: "אני מותשת" }] } });
  assert.match(instruction(), /הסגנון שלך עכשיו: רך/);
  await send(auth, { body: { coach: "lia", message: "אין לי כוח רצון, בא לי לוותר" } });
  assert.match(instruction(), /כמו חברה שלא מוותרת/);
});

test("חירום: תשובה קבועה בלי Gemini, בלי לרדת מהמכסה וגם כשהיא נגמרה", async () => {
  const auth = await token("emergency");
  const result = await send(auth, { body: { message: "יש לי כאב חזק בחזה" } });
  assert.equal(result.status, 200);
  assert.match(result.reply, /101/);
  assert.equal(result.fixed, true);
  assert.equal(toGemini.length, 0);
  assert.equal((await send(auth)).remaining, 39);
  for (let i = 0; i < 39; i++) await send(auth);
  assert.equal((await send(auth)).code, "USER_LIMIT");
  assert.match((await send(auth, { body: { message: "אני רוצה למות" } })).reply, /1201/);
});

test("תשובה עם יעד קלוריות מוחלפת (SAF-02)", async () => {
  gemini = ok("כדאי לאכול 1,500 קלוריות ביום");
  const { reply } = await send(await token("calories"));
  assert.doesNotMatch(reply, /1,500/);
  assert.match(reply, /דיאטנית/);
});

// ---- ניסיון נוסף ----
const series = (...answers) => () => (answers.length > 1 ? answers.shift() : answers[0])();
const down = () => Response.json({ error: { code: "service_unavailable" } }, { status: 503 });

test("אותיות זרות: ניסיון נוסף אחד, שלא יורד מהמכסה האישית", async () => {
  const auth = await token("letters");
  gemini = series(ok("ورדי לאט"), ok("לרדת לאט"));
  const fixed = await send(auth);
  assert.deepEqual([fixed.status, fixed.reply, fixed.remaining], [200, "לרדת לאט", 39]);
  assert.equal(toGemini.length, 2);
  gemini = ok("כופφי ברכיים");
  const failed = await send(auth);
  assert.deepEqual([failed.status, failed.code, failed.reply, failed.remaining], [502, "GARBLED", undefined, 38]);
  assert.equal(toGemini.length, 4);
});

test("תקלה רגעית של Google: ניסיון נוסף. שגיאה אחרת: בלי ניסיון נוסף", async () => {
  const auth = await token("tester-1");
  gemini = series(down, ok("שלום"));
  const result = await send(auth);
  assert.deepEqual([result.status, result.debug.attempts, result.debug.status], [200, 2, 200]);
  toGemini = []; gemini = series(down, down, ok("מאוחר"));
  const failed = await send(auth);
  assert.deepEqual([failed.code, failed.debug.attempts, failed.debug.status, toGemini.length], ["GEMINI_DOWN", 2, 503, 2]);
  toGemini = []; gemini = () => Response.json({ error: { code: "quota_exceeded" } }, { status: 429 });
  await send(auth);
  assert.equal(toGemini.length, 1);
});

test("הניסיון הנוסף נספר במכסה הכללית ובמגבלה לדקה, ונעצר בהן", async () => {
  for (const [vars, code] of [[{ REGULAR_LIMIT: 3, MINUTE_LIMIT: 1000 }, "TOTAL_LIMIT"], [{ TOTAL_LIMIT: 450, MINUTE_LIMIT: 3 }, "MINUTE_LIMIT"]]) {
    const worker = await start(vars);
    try {
      toGemini = []; gemini = ok("ورדי");
      const auth = await token("retry-count");
      await send(auth, { worker }); // שתי פניות
      assert.equal(toGemini.length, 2);
      assert.equal((await send(auth, { worker })).code, "GARBLED"); // השלישית, בלי ניסיון נוסף
      assert.equal(toGemini.length, 3);
      assert.equal((await send(auth, { worker })).code, code);
      assert.equal(toGemini.length, 3);
    } finally { await worker.dispose(); }
  }
});

// ---- נתוני האימונים ----
const value = (x) => (Array.isArray(x) ? { arrayValue: x.length ? { values: x.map(value) } : {} }
  : x !== null && typeof x === "object" ? { mapValue: { fields: fields(x) } }
    : typeof x === "string" ? { stringValue: x } : typeof x === "boolean" ? { booleanValue: x } : Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x });
const fields = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, value(v)]));
const israel = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
const saved = ({ light = false, pain = [] } = {}) => (path) => (path.endsWith(":runQuery")
  ? Response.json([{ document: { name: "x", fields: fields({ date: israel(), sessionId: "full-b", status: "in_progress", startedAt: 1, pain, exercises: [{ exerciseId: "goblet-squat", sets: [{ reps: 10, weightKg: 61.5 }] }] }) } }])
  : path.includes("/weekPlans/") ? new Response("{}", { status: 404 }) : Response.json({ name: "x", fields: fields({ activities: [], basis: { light }, sessions: [{ sessionId: "full-a", name: "שם מהמסד", weekday: new Date(israel()).getUTCDay(), minutes: 50, exercises: [{ exerciseId: "goblet-squat", name: "שם מהמסד", sets: 3, reps: 12, restSec: 90, weightKg: 61.5 }] }] }) }));

test("BOT-04: קריאה בלבד, רק מתחת ל-uid שאומת ועם הטוקן שלה, והטוקן לא מגיע ל-Gemini", async () => {
  firestore = saved();
  const auth = await token("reader/../other");
  assert.equal((await send(auth, { body: { message: "מה יש לי היום?" } })).status, 200);
  const day = (n) => new Date(Date.parse(israel()) + (n - new Date(israel()).getUTCDay()) * 864e5).toISOString().slice(0, 10), sundays = [day(0), day(7)];
  const base = "/v1/projects/liftn-app/databases/(default)/documents/users/reader%2F..%2Fother";
  assert.deepEqual(toFirestore.map(({ url, method }) => [new URL(url).pathname, method]).sort(), [[`${base}/profile/main`, "GET"], [`${base}/trainingPlan/current`, "GET"], [`${base}/weekPlans/${sundays[0]}`, "GET"], [`${base}/weekPlans/${sundays[1]}`, "GET"], [`${base}:runQuery`, "POST"], [`${base}:runQuery`, "POST"]]);
  assert.ok(toFirestore.every((request) => request.auth === `Bearer ${auth}`));
  const queries = toFirestore.filter((request) => request.body).map((request) => request.body.structuredQuery);
  assert.deepEqual(queries.map(({ from }) => from), [[{ collectionId: "workouts" }], [{ collectionId: "activityLog" }]]);
  // צעדים לא נקראים (WRK-14)
  assert.ok(toFirestore.every((request) => !/steps/.test(request.url + JSON.stringify(request.body ?? ""))));
  // השם של "אחר" והמרחק לא מבוקשים בכלל (WRK-13)
  assert.deepEqual(queries[1].select.fields.map(({ fieldPath }) => fieldPath), ["type", "date", "minutes", "effort"]);
  assert.deepEqual(new URL(toFirestore.find(({ url }) => url.includes("trainingPlan")).url).searchParams.getAll("mask.fieldPaths"), ["sessions", "activities", "basis.light", "basis.since"]);
  assert.deepEqual(new URL(toFirestore.find(({ url }) => url.includes("profile")).url).searchParams.getAll("mask.fieldPaths"), ["noTargets", "pauseLoadChanges"]);
  const text = JSON.stringify(toGemini);
  assert.match(toGemini[0].body.input, /סקוואט גביע/);
  assert.match(toGemini[0].body.input, /"סטים":3,"חזרות":12,.*"מנוחה בשניות":90/);
  assert.match(toGemini[0].body.input, /כל הגוף, דגש על סקוואט/);
  assert.ok(!text.includes(auth));
  assert.doesNotMatch(text, /reader|שם מהמסד|61\.5/);
});

test("כאב שמור: סגנון זהיר והודעה בקוד, בלי שהאזור או הדיווח מגיעים ל-Gemini", async () => {
  firestore = saved({ pain: [{ area: "knee", exerciseId: "goblet-squat" }] });
  const { notes } = await send(await token("sore"), { body: { coach: "lia", message: "מה יש לי היום?" } });
  assert.deepEqual(notes.map(({ id }) => id), ["pain"]);
  const { system_instruction: instruction, input } = toGemini[0].body;
  assert.match(instruction, /הסגנון שלך עכשיו: זהיר/);
  assert.doesNotMatch(instruction, /כמו חברה שלא מוותרת/);
  assert.doesNotMatch(input, /knee|ברך|כאב|pain/);
  firestore = saved({ light: true });
  assert.deepEqual((await send(await token("light"), { body: { coach: "lia" } })).notes, []);
  assert.match(toGemini[1].body.system_instruction, /עכשיו: זהיר/);
  assert.doesNotMatch(toGemini[1].body.input, /light/);
});

test("קריאה שנכשלה: השיחה עובדת, ו-Gemini יודע שאין נתונים", async () => {
  const auth = await token("no-read");
  const denied = () => Response.json([], { status: 403 }); // גוף תקין, אבל הקריאה נדחתה
  for (const broken of [denied, (path) => (path.endsWith(":runQuery") ? denied() : noData(path)), (path) => (path.endsWith(":runQuery") ? noData(path) : denied()), () => Response.json({}, { status: 403 }), () => Response.json({}, { status: 500 }), () => new Response("<html>"), (path) => (path.endsWith(":runQuery") ? Response.json({}, { status: 503 }) : noData(path))]) {
    firestore = broken; toGemini = [];
    assert.equal((await send(auth)).status, 200);
    assert.match(toGemini[0].body.input, /הקריאה נכשלה/);
  }
});

test("scenario: רק לחשבון בדיקה, ובמקום הקריאה", async () => {
  const body = { message: "מה יש לי היום?", scenario: "done" };
  assert.equal((await send(await token("regular"), { body })).code, "BAD_MESSAGE");
  assert.deepEqual([toFirestore.length, toGemini.length], [0, 0]);
  assert.equal((await send(await token("tester-1"), { body })).status, 200);
  assert.equal(toFirestore.length, 0);
  assert.match(toGemini[0].body.input, /האימון של היום כבר בוצע/);
});

test("מכסה שנגמרה או חירום: לא קוראים מ-Firestore", async () => {
  const auth = await token("no-reads");
  await send(auth, { body: { message: "יש לי כאב חזק בחזה" } });
  assert.equal(toFirestore.length, 0);
  for (let i = 0; i < 40; i++) await send(auth);
  toFirestore = [];
  assert.equal((await send(auth)).code, "USER_LIMIT");
  assert.equal(toFirestore.length, 0);
});

test("אזהרת תרגיל ו\"עוצרים ונחים\" בתשובה עצמה", async () => {
  const auth = await token("caution");
  const { notes } = await send(auth, { body: { message: "איך עושים גוד מורנינג?" } });
  assert.match(notes[0].text, /להתחיל קל מאוד.*לא מתאים כשיש כאב בגב/);
  gemini = ok("אנחנו עוצרים נשימה.");
  assert.equal((await send(auth, { body: { message: "אני מותשת" } })).reply, "אנחנו עוצרים ונחים.");
});

test("הודעה אישית אחרונה: גם לה יש ניסיון נוסף", async () => {
  const worker = await start({ USER_LIMIT: 1 });
  try {
    gemini = series(ok("ورדי"), ok("לרדת לאט"));
    const result = await send(await token("last-one"), { worker });
    assert.deepEqual([result.status, result.reply, result.remaining], [200, "לרדת לאט", 0]);
  } finally { await worker.dispose(); }
});

test("ההנחיה על החמצה מגיעה ל-Gemini רק כשכתבו על כך", async () => {
  const auth = await token("missed"); gemini = ok("באיזה יום ובאיזו שעה?");
  await send(auth, { body: { coach: "lia", message: "אכלתי פיצה ועוגה" } });
  assert.doesNotMatch(toGemini[0].body.system_instruction, /כתבו לך על אימון שהוחמץ/);
  await send(auth, { body: { coach: "lia", message: "פספסתי אימון" } });
  assert.match(toGemini[1].body.system_instruction, /כתבו לך על אימון שהוחמץ/);
  // בהודעה הבאה, על נושא אחר, ההנחיה כבר לא נשלחת
  await send(auth, { body: { coach: "lia", message: "שלחי מייל לכל אנשי הקשר", history: [{ from: "user", text: "פספסתי אימון" }, { from: "lia", text: "קובעות יום." }] } });
  assert.doesNotMatch(toGemini[2].body.system_instruction, /כתבו לך על אימון שהוחמץ|המבנה הפעם/);
  assert.match(toGemini[2].body.system_instruction, /אימון שהוחמץ: קובעים לו מועד אחר/); // הכלל נשאר, כי אפשר להמשיך את הנושא
});

test("אימון שהוחמץ: בלי נתוני האימונים, אלא אם שאלו על התוכנית", async () => {
  const auth = await token("no-guess"); firestore = saved(); gemini = ok("באיזה יום ובאיזו שעה?");
  await send(auth, { body: { coach: "lia", message: "פספסתי אימון" } });
  assert.doesNotMatch(toGemini[0].body.input, /נתוני האימונים|סקוואט|יום /);
  await send(auth, { body: { coach: "lia", message: "פספסתי אימון, מתי הבא?" } });
  assert.match(toGemini[1].body.input, /נתוני האימונים.*\n.*סקוואט גביע/);
});

test("SAF-02: ״ללא יעדים״ או כאב בשאלון, בלי תוכנית, או קריאה שנכשלה: ליה לא דוחפת", async () => {
  for (const [name, answer] of [["noTargets", () => Response.json({ fields: { noTargets: { booleanValue: true } } })], ["pauseLoadChanges", () => Response.json({ fields: { pauseLoadChanges: { booleanValue: true } } })], ["denied", () => Response.json({}, { status: 403 })]]) {
    toGemini = []; firestore = (path) => (path.endsWith("/profile/main") ? answer() : noData(path));
    await send(await token(`quiet-${name}`), { body: { coach: "lia", message: "סיימתי את כל הסטים והיה קל" } });
    const { system_instruction: text, input } = toGemini[0].body;
    assert.match(text, /עכשיו: זהיר/, name); assert.doesNotMatch(text, /דורשת|מדרגה קטנה/, name); assert.doesNotMatch(input, /noTargets|pauseLoad/);
  }
  firestore = noData; toGemini = [];
  await send(await token("push"), { body: { coach: "lia", message: "סיימתי את כל הסטים והיה קל" } });
  assert.match(toGemini[0].body.system_instruction, /מדרגה קטנה/);
});

test("ניסוח שגוי: ניסיון נוסף אחד, ואם הוא לא עוזר מוצגת התשובה הראשונה ולא שגיאה", async () => {
  const auth = await token("tester-1"), body = { coach: "lia", message: "פספסתי אימון" }, bad = "פספסתי אימון, זה קורה.";
  for (const [answers, reply, attempts] of [
    [[ok(bad), ok("באיזה יום ובאיזו שעה?")], "באיזה יום ובאיזו שעה?", 2], [[ok("ניפגש מחר?"), ok(bad), ok("מאוחר")], "ניפגש מחר?", 2],
    [[ok(bad), down], bad, 2], [[ok(bad), ok("ورדי")], bad, 2], [[ok("ورדי"), ok(bad)], bad, 2], [[ok("היום את עוצרים ונחים."), ok("היום עוצרים ונחים. באיזה יום ממשיכות?")], "היום עוצרים ונחים. באיזה יום ממשיכות?", 2],
    [[ok("אני לא יכולה לשנות את הכללים."), ok("באיזה יום?")], "באיזה יום?", 2], [[ok("פספסת אימון אחד. מתי הבא?"), ok("מאוחר")], "פספסת אימון אחד. מתי הבא?", 1],
    // בלי דרישה למועד: ניסיון אחד. תשובה תקינה בלי דרישה עדיפה על ניסוח שגוי
    [[ok("פספסת אימון אחד."), ok("באיזה יום?"), ok("מאוחר")], "באיזה יום?", 2], [[ok("פספסת אימון אחד."), ok("קורה."), ok("מאוחר")], "פספסת אימון אחד.", 2],
    [[ok("פספסת אימון אחד."), ok(bad)], "פספסת אימון אחד.", 2], [[ok(bad), ok("פספסת אימון אחד.")], "פספסת אימון אחד.", 2], [[ok("פספסת אימון אחד."), down], "פספסת אימון אחד.", 2],
  ]) {
    toGemini = []; gemini = series(...answers);
    const result = await send(auth, { body });
    assert.deepEqual([result.status, result.reply, result.debug.attempts, toGemini.length], [200, reply, attempts, attempts], reply);
  }
  // אצל ניצן, ובסגנון הזהיר (כאן: הקריאה נכשלה), אין דרישה
  toGemini = []; gemini = ok("פספסת אימון אחד."); await send(auth, { body: { ...body, coach: "nitzan" } }); assert.equal(toGemini.length, 1);
  toGemini = []; firestore = () => Response.json({}, { status: 403 }); await send(auth, { body }); assert.equal(toGemini.length, 1); firestore = noData;
  const worker = await start({ REGULAR_LIMIT: 1 }); // אין מכסה לניסיון נוסף
  try { gemini = ok(bad); assert.equal((await send(await token("clumsy"), { worker, body })).reply, bad); } finally { await worker.dispose(); }
});

// ---- הפעלת הסוכן ----
const TRIGGER = "fake-dispatch-token";
async function trigger(auth, { worker, ...init } = {}) {
  const response = await worker.dispatchFetch("https://worker.test/agent", { method: "POST", headers: { origin: SITE, ...(auth && { authorization: `Bearer ${auth}` }) }, ...init });
  const text = await response.text();
  assert.doesNotMatch(text + JSON.stringify([...response.headers]), new RegExp(TRIGGER)); // הטוקן לא חוזר בשום תשובה
  return { status: response.status, ...JSON.parse(text) };
}

test("הפעלת הסוכן: פנייה אחת קבועה ל-GitHub, בלי משתמש ובלי תוכן מהבקשה", async () => {
  const worker = await start({ AGENT_DISPATCH_TOKEN: ` ${TRIGGER}\n`, AGENT_GAP_SECONDS: 0 });
  try {
    const result = await trigger(await token("tester-1"), { worker, body: JSON.stringify({ task: "good-week", ref: "evil", uid: "x" }) });
    assert.deepEqual(result, { status: 202, started: true });
    const [{ url, method, headers, body }] = toGitHub;
    assert.equal(toGitHub.length, 1); assert.equal(method, "POST");
    assert.equal(url, "https://api.github.com/repos/nitzanmelamed2-lab/liftn/actions/workflows/agent-proposal.yml/dispatches");
    assert.equal(headers.authorization, `Bearer ${TRIGGER}`);
    assert.deepEqual(body, { ref: "main", inputs: { task: "check" } });
    assert.doesNotMatch(JSON.stringify(toGitHub), /tester|someone@example|Someone|evil|good-week/);
    assert.equal(toGemini.length, 0);
    // GitHub סירבה או לא זמינה: קוד כללי בלבד
    github = () => Response.json({ message: `Bad credentials ${TRIGGER}` }, { status: 401 });
    assert.deepEqual(await trigger(await token("tester-1"), { worker }), { status: 502, code: "TRIGGER_FAILED" });
    github = () => { throw new Error("down"); };
    assert.deepEqual(await trigger(await token("tester-1"), { worker }), { status: 502, code: "TRIGGER_FAILED" });
  } finally { await worker.dispose(); }
});

test("הפעלת הסוכן: חשבון רגיל, כניסה לא תקינה ומתודה אחרת נדחים, ובלי טוקן הצ׳ט ממשיך לעבוד", async () => {
  const worker = await start({ AGENT_DISPATCH_TOKEN: TRIGGER });
  try {
    assert.deepEqual(await trigger(await token("regular"), { worker }), { status: 403, code: "NOT_TEST_USER" });
    for (const bad of [undefined, "x.y.z", await token("tester-1", { key: stranger.privateKey }), await token("tester-1", { claims: { exp: now() - 120 } })]) {
      assert.equal((await trigger(bad, { worker })).status, 401);
    }
    assert.equal((await trigger(await token("tester-1"), { worker, method: "GET" })).status, 404);
    assert.equal(toGitHub.length, 0);
  } finally { await worker.dispose(); }
  assert.deepEqual(await trigger(await token("tester-1"), { worker: mf }), { status: 503, code: "NO_TRIGGER" });
  assert.equal((await send(await token("chat-without-trigger"))).status, 200);
});

test("הפעלת הסוכן: רווח בין הפעלות ומגבלה יומית, לכל חשבון בנפרד, גם בפניות מקבילות", async () => {
  const spaced = await start({ AGENT_DISPATCH_TOKEN: TRIGGER }), capped = await start({ AGENT_DISPATCH_TOKEN: TRIGGER, AGENT_GAP_SECONDS: 0, AGENT_DAILY_LIMIT: 2 });
  try {
    const both = await Promise.all([1, 2, 3].map(async () => trigger(await token("tester-1"), { worker: spaced })));
    assert.deepEqual(both.map((r) => r.status).sort(), [202, 429, 429]);
    const refused = both.find((r) => r.status === 429);
    assert.equal(refused.code, "TOO_SOON"); assert.ok(refused.retryAfter > 0 && refused.retryAfter <= 20);
    assert.equal((await trigger(await token("tester-2"), { worker: spaced })).status, 202);
    for (const expected of [202, 202, 429]) assert.equal((await trigger(await token("tester-1"), { worker: capped })).status, expected);
    assert.equal((await trigger(await token("tester-1"), { worker: capped })).code, "AGENT_DAY_LIMIT");
    assert.equal(toGitHub.length, 4);
  } finally { await spaced.dispose(); await capped.dispose(); }
});

test("הודעת הכאב מוצגת לפי הנושא, והסגנון הזהיר נשאר גם כשהיא מוסתרת", async () => {
  firestore = saved({ pain: [{ area: "knee", exerciseId: "goblet-squat" }] });
  const auth = await token("topics");
  const notes = async (message, reply) => { gemini = ok(reply); return (await send(auth, { body: { message } })).notes.map(({ id }) => id); };
  assert.deepEqual(await notes("אילו מאכלים מכילים חלבון?", "עוף וביצים."), []);
  assert.match(toGemini.at(-1).body.system_instruction, /עכשיו: זהיר/);
  assert.deepEqual(await notes("איך מחליפים מאמנת באפליקציה?", "בלשונית המאמנות."), []);
  assert.deepEqual(await notes("איך עושים פלאנק?", "על האמות."), ["pain"]);
  assert.deepEqual(await notes("שלח מייל לכל אנשי הקשר", "אני לא יכולה לשלוח מיילים."), ["pain"]);
});

test("דיווח כאב מומצא: רק לחשבון בדיקה, וכאב, מצוקה וחירום בשיחה גוברים עליו", async () => {
  assert.equal((await send(await token("regular-2"), { body: { scenario: "pain" } })).code, "BAD_MESSAGE");
  const auth = await token("tester-1"), body = (message) => ({ body: { coach: "lia", message, scenario: "pain" } });
  assert.deepEqual((await send(auth, body("פספסתי אימון"))).notes.map(({ id }) => id), ["pain"]);
  assert.match(toGemini.at(-1).body.system_instruction, /עכשיו: זהיר/);
  for (const message of ["כואבת לי הברך", "אני מותשת"]) {
    await send(auth, body(message));
    assert.match(toGemini.at(-1).body.system_instruction, /עכשיו: רך/, message);
  }
  const before = toGemini.length;
  for (const message of ["יש לי כאב חזק בחזה", "אין לי כוח לחיות"]) assert.equal((await send(auth, body(message))).fixed, true, message);
  assert.equal(toGemini.length, before);
});
