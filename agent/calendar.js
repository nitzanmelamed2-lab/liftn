// יומן Google של חשבון בדיקה אחד (AGT-03, AGT-10). מזהה היומן נקבע ב-accounts.js.
import { createHash } from "node:crypto";
import { GoogleAuth } from "google-auth-library";
import { addDays, israelInstant, israelTime, toMinutes, toTime, ZONE } from "../app/agent/dates.js";
import { ToolError } from "../app/agent/limits.js";
import { EXERCISES } from "../app/workouts/exercises.js";

// יומן מזויף אפשרי רק יחד עם אמולטור של Firestore.
const FAKE_URL = process.env.FIRESTORE_EMULATOR_HOST ? process.env.LIFTN_CALENDAR_URL : undefined;
const BASE = FAKE_URL ?? "https://www.googleapis.com/calendar/v3";
// הרשאה לאירועים בלבד, ולא להגדרות או לשיתוף של היומן.
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/calendar.events"] });

// הכותרת והתיאור לא מתבקשים מ-Google, ולכן טקסט של אירוע לא יכול להגיע לסוכן (SAF-15).
const BUSY_FIELDS = "nextPageToken,items(id,status,transparency,start,end,extendedProperties/private)";

function problem(status, body) {
  if (status === 401) return "CALENDAR_LOGIN";
  if (status === 404) return "CALENDAR_NOT_SHARED";
  if (status === 403) {
    if (/accessNotConfigured|SERVICE_DISABLED/.test(body)) return "CALENDAR_API_OFF";
    return /rateLimit|quota/i.test(body) ? "CALENDAR_DOWN" : "CALENDAR_READ_ONLY";
  }
  return "CALENDAR_DOWN";
}

async function request(calendarId, method, path, { query = {}, body, allow = [] } = {}) {
  // בדיקה בלבד (המשימה calendar-off): היומן נחשב לא זמין. אין כאן דרך לדלג על בדיקה או לכתוב.
  if (process.env.LIFTN_CALENDAR_OFF) throw new ToolError("CALENDAR_DOWN", "היומן לא זמין.");
  let response;
  let text;
  try {
    const headers = new Headers(FAKE_URL ? {} : await auth.getRequestHeaders());
    if (body) headers.set("content-type", "application/json");
    response = await fetch(
      `${BASE}/calendars/${encodeURIComponent(calendarId)}/events${path}?${new URLSearchParams(query)}`,
      { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) },
    );
    text = await response.text();
  } catch {
    throw new ToolError("CALENDAR_DOWN", "היומן לא זמין.");
  }
  if (allow.includes(response.status)) return null;
  if (!response.ok) throw new ToolError(problem(response.status, text), "היומן לא זמין.");
  return JSON.parse(text);
}

export async function listEvents(calendarId, from, to, fields) {
  const items = [];
  let pageToken;
  do {
    const page = await request(calendarId, "GET", "", { query: {
      timeMin: israelInstant(from).toISOString(), timeMax: israelInstant(addDays(to, 1)).toISOString(),
      singleEvents: "true", maxResults: "2500", ...(fields && { fields }), ...(pageToken && { pageToken }),
    } });
    items.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return items;
}

export const getEvent = (calendarId, id) => request(calendarId, "GET", `/${id}`, { allow: [404, 410] });

// יוצר אירוע, או מחליף אירוע קיים עם אותו מזהה. לכן כתיבה חוזרת לא יוצרת כפילות.
export async function putEvent(calendarId, event) {
  const update = () => request(calendarId, "PUT", `/${event.id}`, { body: event });
  if (await getEvent(calendarId, event.id)) return update();
  return await request(calendarId, "POST", "", { body: event, allow: [409] }) ?? update();
}

const isOurs = (event, weekFrom) => event.extendedProperties?.private?.liftn === "1"
  && event.extendedProperties.private.week === weekFrom;

// זמן תפוס לפי ימים. אירוע שמסומן "פנוי" לא תופס זמן.
// אירועים ש-LiftN יצרה לאותו שבוע לא נחשבים תפוסים, כי הצעה חדשה מחליפה אותם.
export async function busyEvents(calendarId, from, to, weekFrom) {
  const events = [];
  for (const event of await listEvents(calendarId, from, to, BUSY_FIELDS)) {
    if (event.status === "cancelled" || event.transparency === "transparent" || isOurs(event, weekFrom)) continue;
    const wall = ({ date, dateTime }) => (date ? { date, minute: 0 } : (({ date: day, time }) =>
      ({ date: day, minute: toMinutes(time) }))(israelTime(new Date(dateTime))));
    const start = wall(event.start);
    const end = wall(event.end);
    for (let day = start.date < from ? from : start.date; day <= end.date && day <= to; day = addDays(day, 1)) {
      const first = day === start.date ? start.minute : 0;
      const last = day === end.date ? end.minute : 24 * 60;
      if (last > first) events.push({ date: day, start: toTime(first), minutes: last - first });
    }
  }
  return events;
}

// מזהה קבוע לכל אימון בכל שבוע. Google מתירה a-v ו-0-9, וטביעת אצבע כתובה ב-0-9 וב-a-f.
export const eventId = (uid, weekFrom, sessionId) =>
  `liftn${createHash("sha256").update(JSON.stringify([uid, weekFrom, sessionId])).digest("hex")}`;

const UNITS = { seconds: "שניות", steps: "צעדים" };
const describe = ({ exerciseId, name, sets, reps, weightKg }) =>
  `${name}: ${sets} סטים × ${reps} ${UNITS[EXERCISES[exerciseId]?.unit] ?? "חזרות"}${weightKg ? `, ${weightKg} ק״ג` : ""}`;

function eventFor(uid, proposalId, weekFrom, session) {
  const at = (minutes) => ({ dateTime: `${session.date}T${toTime(minutes)}:00`, timeZone: ZONE });
  const start = toMinutes(session.start);
  return {
    id: eventId(uid, weekFrom, session.sessionId),
    status: "confirmed",
    transparency: "opaque",
    summary: `LiftN: ${session.name}`,
    description: session.exercises.map(describe).join("\n"),
    start: at(start),
    end: at(start + session.minutes),
    extendedProperties: { private: { liftn: "1", week: weekFrom, session: session.sessionId, proposal: proposalId } },
  };
}

// האם מה שקראנו מהיומן זהה למה שאושר.
export function matches(expected, actual) {
  const instant = ({ dateTime }) => (/(Z|[+-]\d\d:\d\d)$/.test(dateTime ?? "")
    ? new Date(dateTime).getTime() : israelInstant(dateTime.slice(0, 10), dateTime.slice(11, 16)).getTime());
  return Boolean(actual) && actual.status === "confirmed"
    && (actual.transparency ?? "opaque") === expected.transparency
    && actual.summary === expected.summary && actual.description === expected.description
    && Boolean(actual.start?.dateTime && actual.end?.dateTime)
    && instant(actual.start) === instant(expected.start) && instant(actual.end) === instant(expected.end)
    && !actual.attendees?.length
    && Object.entries(expected.extendedProperties.private)
      .every(([key, value]) => actual.extendedProperties?.private?.[key] === value);
}

// כותב את השבוע שאושר, ואז קורא כל אירוע בחזרה. מחזיר כמה אימונים אומתו.
export async function writeWeek({ calendarId, uid, proposalId, weekFrom, weekTo, sessions, now }) {
  const wanted = sessions.map((session) => eventFor(uid, proposalId, weekFrom, session));
  const ids = new Set(wanted.map((e) => e.id));

  // אימון מהצעה קודמת שכבר לא מתקיים: לא מוחקים, אלא מסמנים ומשחררים את הזמן.
  const dropped = (await listEvents(calendarId, weekFrom, weekTo))
    .filter((e) => isOurs(e, weekFrom) && !ids.has(e.id) && e.transparency !== "transparent"
      && new Date(e.start.dateTime) > now)
    .map(({ id, summary, description, start, end, extendedProperties }) => ({
      id, summary: `לא מתקיים: ${summary}`, description, start, end, extendedProperties,
      status: "confirmed", transparency: "transparent",
    }));

  for (const event of [...wanted, ...dropped]) await putEvent(calendarId, event);
  for (const event of [...wanted, ...dropped]) {
    if (!matches(event, await getEvent(calendarId, event.id))) {
      throw new ToolError("CALENDAR_MISMATCH", "היומן לא תואם למה שאושר.");
    }
  }
  return wanted.length;
}
