// השער בין האתר ל-Gemini: זהות, קלט, מכסה, ורק אז פנייה (PRD 9.3).
import { DurableObject } from "cloudflare:workers";
import { askGemini } from "./gemini.js";
import { createTable, take } from "./quota.js";
import { verifiedUid } from "./token.js";

const MAX_CHARS = 500;
const MAX_BYTES = 8_000;
const STATUS = { USER_LIMIT: 429, TOTAL_LIMIT: 429, MINUTE_LIMIT: 429, GEMINI_QUOTA: 429, GEMINI_BUSY: 503, BLOCKED: 422 };

// המסלול החינמי של Gemini אסור למשתמשים באזור הכלכלי האירופי, בשווייץ ובבריטניה:
// https://ai.google.dev/gemini-api/terms
const OUTSIDE_EU = new Set(["IS", "LI", "NO", "CH", "GB"]);
const isForbiddenRegion = (cf) => cf?.isEUCountry === "1" || OUTSIDE_EU.has(cf?.country);

// מופע אחד לכולם. הוא גם סופר וגם פונה ל-Gemini, כדי שהפנייה תצא תמיד מאותו אזור.
export class Gate extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    createTable(ctx.storage.sql);
  }

  async send({ uid, message }) {
    const { env } = this;
    const quota = take(this.ctx.storage.sql, {
      uid,
      isTest: env.TEST_USERS.split(/[\s,]+/).includes(uid),
      limits: { user: env.USER_LIMIT, testUser: env.TEST_USER_LIMIT, total: env.TOTAL_LIMIT, minute: env.MINUTE_LIMIT },
      now: Date.now(),
    });
    if (!quota.ok) return quota;
    // גם פנייה שנכשלת אחרי הנקודה הזאת נספרת, כי ייתכן ש-Google ספרה אותה.
    const answer = await askGemini({ message, model: env.GEMINI_MODEL, apiKey: env.GEMINI_API_KEY });
    return { ...answer, remaining: quota.remaining, limit: quota.limit };
  }
}

async function readMessage(request) {
  // קוראים עד הגבול ולא סומכים על Content-Length.
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(await new Blob(chunks).text());
    // רק שדה אחד. כך האתר לא יכול לשלוח הוראות מערכת או מודל אחר.
    if (Object.keys(body).join() !== "message" || typeof body.message !== "string") return null;
    const message = body.message.trim();
    return message && message.length <= MAX_CHARS ? message : null;
  } catch {
    return null;
  }
}

async function handle(request, env) {
  if (isForbiddenRegion(request.cf)) return [451, { code: "REGION" }];
  const uid = await verifiedUid(request.headers.get("authorization"), env.FIREBASE_PROJECT_ID);
  if (!uid) return [401, { code: "SIGN_IN" }];
  const message = await readMessage(request);
  if (!message) return [400, { code: "BAD_MESSAGE" }];

  const gate = env.GATE.get(env.GATE.idFromName("global"), { locationHint: "weur" });
  const { ok, ...result } = await gate.send({ uid, message });
  return [ok ? 200 : STATUS[result.code] ?? 502, result];
}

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
    if (request.method !== "POST" || new URL(request.url).pathname !== "/message") {
      return Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
    }
    let status;
    let body;
    try {
      [status, body] = await handle(request, env);
    } catch {
      [status, body] = [503, { code: "SERVER" }];
    }
    return Response.json(body, { status, headers });
  },
};
