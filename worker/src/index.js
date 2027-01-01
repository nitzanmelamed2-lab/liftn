// השער בין האתר ל-Gemini: זהות, קלט, חירום, מכסה, נתוני אימונים, ורק אז פנייה (PRD 9.3).
import { DurableObject } from "cloudflare:workers";
import { createDispatchTable, dispatch, takeDispatch } from "./dispatch.js";
import { TIMEOUT_MS, askGemini } from "./gemini.js";
import { MAX_BYTES, parseInput } from "./input.js";
import { FORMAT, INSTRUCTION, MAX_PHOTO, MAX_TOKENS, isCleanPhoto, parsePhotoReply, photoInput } from "./photo.js";
import { buildInput, buildInstruction } from "./prompt.js";
import { createTable, peek, take } from "./quota.js";
import { PAIN_NOTE, cautions, checkReply, emergencyReply, fixBreath, forgotToAsk, hasForeignLetters, isClumsy, needsGentle, needsPainNote, needsTraining, topicsOf } from "./safety.js";
import { verifiedUid } from "./token.js";
import { cautionOf, hasTargets, pretend, readTraining, summarize } from "./training.js";

const STATUS = { USER_LIMIT: 429, TOTAL_LIMIT: 429, MINUTE_LIMIT: 429, GEMINI_QUOTA: 429, GEMINI_BUSY: 503, BLOCKED: 422 };

// המסלול החינמי של Gemini אסור למשתמשים באזור הכלכלי האירופי, בשווייץ ובבריטניה:
// https://ai.google.dev/gemini-api/terms
const OUTSIDE_EU = new Set(["IS", "LI", "NO", "CH", "GB"]);
const isForbiddenRegion = (cf) => cf?.isEUCountry === "1" || OUTSIDE_EU.has(cf?.country);

const isTestUser = (uid, env) => env.TEST_USERS.split(/[\s,]+/).includes(uid);

// הזמן הכולל להודעה. האתר מחכה 40 שניות (app/chat/client.js).
const TOTAL_MS = 32_000;
const MIN_RETRY_MS = 5000;
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// מופע אחד לכולם. הוא גם סופר וגם פונה ל-Gemini, כדי שהפנייה תצא תמיד מאותו אזור.
export class Gate extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    createTable(ctx.storage.sql);
    createDispatchTable(ctx.storage.sql);
  }

  takeDispatch(uid) {
    const { env } = this;
    return takeDispatch(this.ctx.storage.sql, { uid, now: Date.now(), limits: { daily: env.AGENT_DAILY_LIMIT, gapSeconds: env.AGENT_GAP_SECONDS } });
  }

  usage(uid) {
    const { env } = this;
    return { uid, isTest: isTestUser(uid, env), limits: { user: env.USER_LIMIT, testUser: env.TEST_USER_LIMIT, regular: env.REGULAR_LIMIT, total: env.TOTAL_LIMIT, minute: env.MINUTE_LIMIT }, now: Date.now() };
  }
  take(uid, isRetry) { return take(this.ctx.storage.sql, { ...this.usage(uid), isRetry }); }
  peek(uid) { return peek(this.ctx.storage.sql, this.usage(uid)); }

  // check: מה לא תקין בתשובה שהגיעה, או undefined.
  // CLUMSY (ניסוח שגוי) ו-NO_TIME (ליה לא שאלה מתי) הם לא תקלה: אם גם הניסיון הנוסף לא טוב ממנו, מוצגת התשובה הראשונה.
  // תשובה תקינה בלי שאלה עדיפה על ניסוח שגוי.
  // ניסיון נוסף אחד לכל היותר: תשובה לא תקינה, או תקלה רגעית של Google (5xx). אחרי פסק זמן אין עוד ניסיון.
  async ask(uid, request, deadline, check) {
    const started = Date.now();
    let kept = null;
    for (let attempt = 1; ; attempt++) {
      let answer = await askGemini({ ...request, timeoutMs: Math.min(TIMEOUT_MS, deadline - Date.now()) });
      const bad = answer.ok && check(answer);
      if (bad === "NO_TIME" && kept?.bad !== "NO_TIME") kept = { bad, answer };
      if (bad === "CLUMSY") kept ??= { bad, answer };
      if (bad) answer = { ok: false, code: bad, debug: answer.debug };
      answer.debug = { ...answer.debug, attempts: attempt, ms: Date.now() - started };
      const result = answer.ok || !kept ? answer : { ...kept.answer, debug: answer.debug };
      const wait = answer.code === "GEMINI_DOWN" ? 1000 + Math.random() * 500 : 0;
      if (attempt === 2 || !["GARBLED", "CLUMSY", "NO_TIME", "BAD_REPLY", "GEMINI_DOWN"].includes(answer.code)) return result;
      if (deadline - Date.now() - wait < MIN_RETRY_MS) return result;
      if (!this.take(uid, true).ok) return result;
      await pause(wait);
    }
  }

  // token: רק לקריאה מ-Firestore. לא נשמר ולא נשלח ל-Gemini.
  async send({ uid, token, chat }) {
    const { env } = this, deadline = Date.now() + TOTAL_MS;
    const quota = this.take(uid, false);
    if (!quota.ok) return quota;
    const training = chat.scenario ? pretend(chat.scenario) : await readTraining({ uid, token, projectId: env.FIREBASE_PROJECT_ID });
    const { hasPain, isCareful } = cautionOf(training), isGentle = needsGentle(chat);
    // גם פנייה שנכשלת אחרי הנקודה הזאת נספרת, כי ייתכן ש-Google ספרה אותה.
    const { debug, ...answer } = await this.ask(uid, {
      instruction: buildInstruction({ ...chat, isGentle, isCareful, ...topicsOf(chat) }),
      input: buildInput(chat, needsTraining(chat) ? summarize(training) : null), model: env.GEMINI_MODEL, apiKey: env.GEMINI_API_KEY,
    }, deadline, ({ reply }) => (hasForeignLetters(reply) ? "GARBLED" : isClumsy(chat, reply) ? "CLUMSY" : !isGentle && !isCareful && forgotToAsk(chat, reply) && "NO_TIME"));
    if (answer.ok) {
      answer.reply = checkReply(isGentle ? fixBreath(answer.reply) : answer.reply);
      answer.notes = [...cautions(chat.message, answer.reply), ...(hasPain && needsPainNote(chat.message, answer.reply) ? [PAIN_NOTE] : [])];
    }
    return { ...answer, remaining: quota.remaining, limit: quota.limit, ...(isTestUser(uid, env) && { debug }) };
  }

  // תמונה אחת, מאותה מכסה של השיחה. היא נשארת רק בזיכרון של הבקשה הזאת
  async sendPhoto({ uid, photo }) {
    const { env } = this, deadline = Date.now() + TOTAL_MS;
    const quota = this.take(uid, false);
    if (!quota.ok) return quota;
    const { debug, reply, cut, ...answer } = await this.ask(uid, {
      instruction: INSTRUCTION, input: photoInput(photo), format: FORMAT, maxTokens: MAX_TOKENS, model: env.GEMINI_MODEL, apiKey: env.GEMINI_API_KEY,
    }, deadline, (found) => (found.cut || !parsePhotoReply(found.reply)) && "BAD_REPLY");
    return { ...answer, ...(answer.ok && parsePhotoReply(reply)), remaining: quota.remaining, limit: quota.limit, ...(isTestUser(uid, env) && { debug }) };
  }
}

// קוראים עד הגבול ולא סומכים על Content-Length. null: גדול מדי
async function readBody(request, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks);
}
async function readInput(request) {
  const body = await readBody(request, MAX_BYTES);
  try {
    return body && parseInput(JSON.parse(await body.text()));
  } catch {
    return null;
  }
}

const gateOf = (env) => env.GATE.get(env.GATE.idFromName("global"), { locationHint: "weur" });

async function handle(request, env) {
  if (isForbiddenRegion(request.cf)) return [451, { code: "REGION" }];
  const authorization = request.headers.get("authorization");
  const uid = await verifiedUid(authorization, env.FIREBASE_PROJECT_ID);
  if (!uid) return [401, { code: "SIGN_IN" }];
  const chat = await readInput(request);
  // נתונים מומצאים לדף הבדיקה: רק לחשבונות בדיקה
  if (!chat || (chat.scenario && !isTestUser(uid, env))) return [400, { code: "BAD_MESSAGE" }];
  // תשובת חירום קבועה: לא מחכה ל-Gemini, ולא נעצרת כשהמכסה נגמרה.
  const reply = emergencyReply(chat.message);
  if (reply) return [200, { reply, fixed: true }];

  const { ok, ...result } = await gateOf(env).send({ uid, token: authorization.slice("Bearer ".length), chat });
  return [ok ? 200 : STATUS[result.code] ?? 502, result];
}

// "יש משהו חדש בשביל הסוכן". הבקשה עצמה כבר ב-Firestore, ולכן גוף הפנייה לא נקרא בכלל.
async function handleAgent(request, env) {
  const uid = await verifiedUid(request.headers.get("authorization"), env.FIREBASE_PROJECT_ID);
  if (!uid) return [401, { code: "SIGN_IN" }];
  if (!isTestUser(uid, env)) return [403, { code: "NOT_TEST_USER" }];
  // אין טוקן: הצ׳ט ממשיך לעבוד, והריצה המתוזמנת מטפלת בבקשה.
  const token = env.AGENT_DISPATCH_TOKEN?.trim();
  if (!token) return [503, { code: "NO_TRIGGER" }];
  const { ok, ...refused } = await gateOf(env).takeDispatch(uid);
  if (!ok) return [429, refused];
  return await dispatch(token) ? [202, { started: true }] : [502, { code: "TRIGGER_FAILED" }];
}

async function handlePhoto(request, env) {
  if (isForbiddenRegion(request.cf)) return [451, { code: "REGION" }];
  const authorization = request.headers.get("authorization");
  const uid = await verifiedUid(authorization, env.FIREBASE_PROJECT_ID);
  if (!uid) return [401, { code: "SIGN_IN" }];
  if (request.headers.get("content-type") !== "image/jpeg") return [400, { code: "BAD_PHOTO" }];
  const body = await readBody(request, MAX_PHOTO);
  if (!body) return [413, { code: "BIG_PHOTO" }];
  const photo = new Uint8Array(await body.arrayBuffer());
  if (!isCleanPhoto(photo)) return [400, { code: "BAD_PHOTO" }];
  // SAF-02, לפני המכסה ולפני Google. כשלא יודעים, לא שולחים
  const allowed = await hasTargets({ uid, token: authorization.slice("Bearer ".length), projectId: env.FIREBASE_PROJECT_ID });
  if (!allowed) return allowed === null ? [503, { code: "NO_PROFILE" }] : [403, { code: "NO_TARGETS" }];
  const { ok, ...result } = await gateOf(env).sendPhoto({ uid, photo });
  return [ok ? 200 : STATUS[result.code] ?? 502, result];
}

// כמה פניות נשארו היום, לשיחה ולצילום ביחד. לא נספר ולא פונה ל-Gemini
async function handleQuota(request, env) {
  const uid = await verifiedUid(request.headers.get("authorization"), env.FIREBASE_PROJECT_ID);
  return uid ? [200, await gateOf(env).peek(uid)] : [401, { code: "SIGN_IN" }];
}

const ROUTES = { "/message": handle, "/photo": handlePhoto, "/quota": handleQuota, "/agent": handleAgent };

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin");
    const headers = { vary: "origin", "cache-control": "no-store" };
    if (env.ALLOWED_ORIGINS.includes(origin)) headers["access-control-allow-origin"] = origin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          "access-control-allow-methods": "POST",
          "access-control-allow-headers": "authorization, content-type",
          "access-control-max-age": "3600",
        },
      });
    }
    const { pathname } = new URL(request.url);
    if (request.method !== "POST" || !Object.hasOwn(ROUTES, pathname)) {
      return Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
    }
    let status;
    let body;
    try {
      [status, body] = await ROUTES[pathname](request, env);
    } catch {
      [status, body] = [503, { code: "SERVER" }];
    }
    return Response.json(body, { status, headers });
  },
};
