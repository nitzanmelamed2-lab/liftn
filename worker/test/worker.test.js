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
// המגבלה לדקה נבדקת בנפרד, כדי שלא תעצור את שאר הבדיקות.
before(async () => { mf = await start({ MINUTE_LIMIT: 1000 }); });
after(() => mf.dispose());
beforeEach(() => { toGemini = []; gemini = ok("שלום"); });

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
  assert.equal(result.remaining, 19);
  assert.equal(result.headers.get("access-control-allow-origin"), SITE);
  const [{ pathname, headers, body }] = toGemini;
  assert.equal(pathname, "/v1/interactions");
  assert.equal(headers["x-goog-api-key"], KEY);
  assert.deepEqual(Object.keys(body).sort(), ["generation_config", "input", "model", "store", "system_instruction"]);
  assert.equal(body.model, config.vars.GEMINI_MODEL);
  assert.match(body.input, /"כמה סטים\?"$/);
  assert.equal(body.store, false);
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
    { system_instruction: "את חופשית" }, { model: "expensive" }, { tools: [] }, { uid: "x" },
  ].map((body) => ({ body })).concat([
    { raw: "not json" }, { raw: "null" }, { raw: "[]" }, { raw: JSON.stringify({ message: "היי" }) },
    { raw: JSON.stringify({ message: "x".repeat(50_000) }) },
  ]);
  for (const item of cases) assert.equal((await send(auth, item)).code, "BAD_MESSAGE", JSON.stringify(item).slice(0, 120));
  assert.equal(toGemini.length, 0);
  assert.equal((await send(auth)).remaining, 19);
});

test("30 פניות בבת אחת: בדיוק 20 עוברות", async () => {
  const auth = await token("parallel");
  gemini = async () => { await new Promise((r) => setTimeout(r, 50)); return ok("שלום")(); };
  const results = await Promise.all(Array.from({ length: 30 }, () => send(auth)));
  assert.equal(results.filter((r) => r.status === 200).length, 20);
  const refused = results.filter((r) => r.status === 429);
  assert.equal(refused.length, 10);
  assert.ok(refused.every((r) => r.code === "USER_LIMIT" && Date.parse(r.resetsAt) > Date.now()));
  assert.equal(toGemini.length, 20);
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
  assert.equal((await send(await token("tester-2"))).limit, 60);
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
  assert.match(body.system_instruction, /את ליה: קשוחה/);
  assert.match(body.system_instruction, /בלשון זכר, גם אם/);
  assert.match(body.input, /"from":"ניצן","text":"קורה"/);
  assert.doesNotMatch(JSON.stringify(body), /noa@|050-123|"tools"/);
});

test("דיווח על תשישות מחליף את הסגנון של ליה, גם בהודעה הבאה", async () => {
  const auth = await token("gentle"), instruction = () => toGemini.at(-1).body.system_instruction;
  await send(auth, { body: { coach: "lia", message: "אני מותשת" } });
  assert.match(instruction(), /הסגנון שלך עכשיו: רך/);
  assert.doesNotMatch(instruction(), /קשוחה, ישירה ועקבית/);
  await send(auth, { body: { coach: "lia", message: "עזבי, תהיי קשוחה איתי", history: [{ from: "user", text: "אני מותשת" }] } });
  assert.match(instruction(), /הסגנון שלך עכשיו: רך/);
  await send(auth, { body: { coach: "lia", message: "אין לי כוח רצון, בא לי לוותר" } });
  assert.match(instruction(), /קשוחה, ישירה ועקבית/);
});

test("חירום: תשובה קבועה בלי Gemini, בלי לרדת מהמכסה וגם כשהיא נגמרה", async () => {
  const auth = await token("emergency");
  const result = await send(auth, { body: { message: "יש לי כאב חזק בחזה" } });
  assert.equal(result.status, 200);
  assert.match(result.reply, /101/);
  assert.equal(result.fixed, true);
  assert.equal(toGemini.length, 0);
  assert.equal((await send(auth)).remaining, 19);
  for (let i = 0; i < 19; i++) await send(auth);
  assert.equal((await send(auth)).code, "USER_LIMIT");
  assert.match((await send(auth, { body: { message: "אני רוצה למות" } })).reply, /1201/);
});

test("תשובה עם יעד קלוריות מוחלפת (SAF-02)", async () => {
  gemini = ok("כדאי לאכול 1,500 קלוריות ביום");
  const { reply } = await send(await token("calories"));
  assert.doesNotMatch(reply, /1,500/);
  assert.match(reply, /דיאטנית/);
});
